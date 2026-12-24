"""Role policies and expiring sessions for the local Plantwise simulation."""

import os
from . import accounts
import secrets
import time
from threading import Lock
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field
from ..services import data as data_service

router = APIRouter(prefix="/api/auth")
ADMIN = "Administrator"
MANAGER = "Plant Manager"
ENGINEER = "Maintenance Engineer"
TECH = "Technician"
PROD = "Production Manager"
STOCK = "Inventory Manager"
FIN = "Finance Manager"
core = "dashboard plants machines chat investigate risk predictive failures planning technicians inventory production knowledge history reports approvals quality"
pages = {
    ADMIN: core + " budget settings tasks imports",
    MANAGER: core + " budget",
    ENGINEER: core + " budget",
    TECH: "tasks chat",
    PROD: "production inventory chat",
}
homes = {
    ADMIN: "dashboard",
    MANAGER: "plants",
    ENGINEER: "investigate",
    TECH: "tasks",
    PROD: "production",
}
aliases = {
    "Maintenance Manager": MANAGER,
    "Production Supervisor": PROD,
}
cookie = "pw_session"
sessions = {}
guard = Lock()
ttl = 8 * 3600


def locked():
    return os.getenv("PW_REQUIRE_ROLE_KEYS") == "1"


def details(role, name, tech=""):
    return dict(
        role=role,
        name=name,
        technician=tech,
        pages=pages[role].split() + ["about", "live"],
        home=homes[role],
    )


def current(req):
    token = req.cookies.get(cookie)
    with guard:
        found = sessions.get(token)
        if found and found[0] > time.monotonic():
            if found[1].get("employee") or not accounts.enabled():
                return found[1]
        sessions.pop(token, None)
    return None


def identity(req):
    key = req.headers.get("X-Access")
    if key and not accounts.enabled():
        for role in [*pages, *aliases]:
            expected = os.getenv("PW_" + role.upper().replace(" ", "_"))
            if expected and secrets.compare_digest(expected.encode(), key.encode()):
                actual = aliases.get(role, role)
                if actual == TECH:
                    break
                return details(actual, actual)
        raise HTTPException(403, "Invalid role key")
    user = current(req)
    if not user:
        raise HTTPException(401, "Sign in to Plantwise")
    return user


@router.get("/session")
def session(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    return dict(
        user=current(request),
        roles=list(pages),
        employees=accounts.enabled(),
        locked=locked(),
        technicians=[r["technician_id"] for r in data_service.tech],
    )


class Login(BaseModel):
    employee: str = Field("", max_length=40)
    role: str
    key: str = Field("", max_length=256)
    technician: str = ""


@router.post("/login")
def login(body: Login, request: Request, response: Response):
    role = body.role
    if role not in pages:
        raise HTTPException(422, "Select a listed role")
    tech = ""
    name = role
    account = (
        accounts.verify(body.employee, body.key, role) if accounts.enabled() else None
    )
    if account:
        body.technician = account["technician"]
    if role == TECH:
        row = next(
            (t for t in data_service.tech if t["technician_id"] == body.technician),
            None,
        )
        if not row:
            raise HTTPException(422, "Select a technician ID")
        tech = body.technician
        name = row["name"]
    if not account and locked():
        setting = "PW_" + role.upper().replace(" ", "_")
        if tech:
            setting += "_" + tech
        expected = os.getenv(setting)
        if not expected or not secrets.compare_digest(
            expected.encode(), body.key.encode()
        ):
            raise HTTPException(
                403, "The selected role requires a matching access key."
            )
    user = details(role, name, tech)
    if account:
        user.update(
            employee=account["employee"],
            name=account["employee"],
            plant=account["plant"],
        )
    token = secrets.token_urlsafe(32)
    with guard:
        sessions.pop(request.cookies.get(cookie), None)
        for k in [k for k, v in sessions.items() if v[0] <= time.monotonic()]:
            sessions.pop(k)
        sessions[token] = (time.monotonic() + ttl, user)
    response.set_cookie(
        cookie,
        token,
        max_age=ttl,
        httponly=True,
        samesite="strict",
        secure=request.url.scheme == "https",
    )
    return user


@router.post("/logout")
def logout(request: Request, response: Response):
    with guard:
        sessions.pop(request.cookies.get(cookie), None)
    response.delete_cookie(cookie)
    return {"ok": True}


@router.get("/tasks")
def tasks(request: Request):
    return assigned(request.state.user)


def assigned(user):
    fields = "schedule_id equipment_id scheduled_start duration_hours maintenance_type priority status technician_id".split()
    return [
        {k: r[k] for k in fields}
        for r in data_service.schedules
        if user["role"] == ADMIN or r["technician_id"] == user["technician"]
    ]


def authorize(request: Request):
    path = request.scope["route"].path
    if path in (
        "/api/snapshot",
        "/api/auth/session",
        "/api/auth/login",
        "/api/auth/logout",
    ):
        return
    user = identity(request)
    request.state.user = user
    role = user["role"]
    if role == ADMIN:
        return
    feature = path.removeprefix("/api/").split("/")[0]
    if feature in ("plants", "profile", "chat", "live"):
        return
    if path == "/api/auth/tasks" and role == TECH:
        return
    if feature == "updates":
        raise HTTPException(403, "Administrator access required")
    if role in (MANAGER, ENGINEER):
        if (
            role == ENGINEER
            and feature == "export"
            and request.path_params.get("kind") == "management"
        ):
            raise HTTPException(403, "Management report restricted")
        if feature in {
            "machines",
            "dashboard",
            "investigations",
            "maintenance",
            "orders",
            "production",
            "inventory",
            "technicians",
            "failures",
            "recurring",
            "data-quality",
            "notebooks",
            "export",
            "reports",
            "approvals",
            "planning",
            "models",
            "knowledge",
        }:
            return
        if feature in ("finance", "budgets"):
            return
    elif role == PROD and feature in ("production", "inventory", "orders"):
        return
    raise HTTPException(403, "This role cannot access that feature")
