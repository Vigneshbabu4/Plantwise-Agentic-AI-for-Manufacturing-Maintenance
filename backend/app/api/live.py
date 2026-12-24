"""Plantwise operational journal. All transitions are serialized in the workflow DB."""

import csv, io, json, re, zipfile
from datetime import datetime, timezone

from contextlib import contextmanager
from fastapi import APIRouter, HTTPException, Request, UploadFile, Form
from pydantic import BaseModel, Field
from ..core.access import ADMIN, MANAGER, ENGINEER, TECH, PROD, STOCK, FIN, pages
from ..core import accounts
from ..core.state import store, now
from ..services import data as d

router = APIRouter(prefix="/api/live")
domains = {
    "Reading": ([ENGINEER, TECH], "machine temperature_c vibration_mm_s"),
    "Inspection": ([ENGINEER, TECH], "machine findings"),
    "Production": ([PROD], "machine units downtime_hours shift"),
    "Stock": ([PROD], "part available"),
    "Supplier": ([PROD], "supplier contact"),
    "Expense": ([ENGINEER], "amount_inr description"),
    "Budget increase": ([ENGINEER], "amount_inr description"),
    "Purchase": ([PROD], "part quantity amount_inr supplier"),
    "Machine": ([], "machine model equipment_type"),
    "Repair": (
        [ENGINEER],
        "machine problem repair priority part quantity estimate_inr downtime_hours",
    ),
}
clearance = {
    STOCK: "Parts confirmed",
    FIN: "Budget cleared",
    PROD: "Downtime scheduled",
}
closed = {"Verified", "Rejected", "Posted", "Received"}
numeric = "temperature_c vibration_mm_s units downtime_hours available amount_inr quantity estimate_inr actual_inr hours used".split()


def check(ok, message, code=422):
    if not ok:
        raise HTTPException(code, message)


@contextmanager
def journal(write=False):
    with store() as db:
        db.execute(
            """CREATE TABLE IF NOT EXISTS live_items(
            id INTEGER PRIMARY KEY, payload TEXT NOT NULL)"""
        )
        db.execute(
            """CREATE TABLE IF NOT EXISTS live_log(
            item INTEGER, created TEXT, actor TEXT, role TEXT, action TEXT, note TEXT, snapshot TEXT)"""
        )
        db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
        yield db, [
            json.loads(r[0])
            for r in db.execute("SELECT payload FROM live_items ORDER BY id")
        ]


def actor(u):
    return u.get("employee") or u["technician"] or u["role"]


def save(db, x, u, action, note=""):
    if "id" not in x:
        x["id"] = db.execute("INSERT INTO live_items VALUES(NULL,'{}')").lastrowid
    x.update(updated=now(), version=x.get("version", 0) + 1)
    raw = json.dumps(x)
    db.execute("UPDATE live_items SET payload=? WHERE id=?", (raw, x["id"]))
    db.execute(
        "INSERT INTO live_log VALUES(?,?,?,?,?,?,?)",
        (x["id"], x["updated"], actor(u), u["role"], action, note, raw),
    )


def visible(x, u):
    role = u["role"]
    if u.get("plant") and x["plant"] != u["plant"]:
        return False
    if role in [ADMIN, MANAGER]:
        return True
    if role == TECH:
        return actor(u) == x["author"] or x.get("technician") == u["technician"]
    return (
        x["kind"]
        in {
            ENGINEER: [
                "Repair",
                "Reading",
                "Inspection",
                "Machine",
                "Stock",
                "Expense",
                "Budget increase",
                "Purchase",
            ],
            PROD: ["Production", "Repair", "Stock", "Supplier", "Purchase"],
        }[role]
    )


def catalog(rows, plant):
    machines = {
        e["equipment_id"]: e["model"] for e in d.equipment if e["facility_id"] == plant
    }
    machines.update(
        {
            x["machine"]: x["model"]
            for x in rows
            if x["plant"] == plant and x["kind"] == "Machine"
        }
    )
    return machines


def balances(rows, plant):
    stock = {
        i["part_id"]: i["available"] for i in d.inventory if i["facility_id"] == plant
    }
    budget = next(
        (b["remaining_inr"] for b in d.budgets if b["facility_id"] == plant), 0
    )
    for x in sorted(rows, key=lambda x: x["updated"]):
        if x["plant"] != plant:
            continue
        k, s = x["kind"], x["status"]
        if k == "Stock":
            stock[x["part"]] = x["available"]
        if k == "Budget increase" and s == "Posted":
            budget += x["amount_inr"]
        if k == "Expense" or (k == "Purchase" and s in ["Approved", "Received"]):
            budget -= x["amount_inr"]
        if k == "Purchase" and s == "Received":
            stock[x["part"]] += x["quantity"]
        if k == "Repair" and s == "Verified":
            budget -= x["actual_inr"]
            if x["part"]:
                stock[x["part"]] -= x["used"]
    for x in rows:
        if (
            x["plant"] == plant
            and x["kind"] == "Repair"
            and x["status"]
            in ["Approved", "Assigned", "In progress", "Waiting for parts", "Review"]
        ):
            budget -= x["estimate_inr"]
            if x["part"]:
                stock[x["part"]] -= x["quantity"]
    return budget, stock


def score(x):
    ref = d.baseline(x["machine"])
    if ref is None:
        return "Unassessed"
    model, high = ref
    values = [x["temperature_c"], x["vibration_mm_s"]]
    if any(a > b for a, b in zip(values, high)):
        return "High"
    return "Review" if model.predict([values])[0] < 0 else "Typical"


def normalize(fields, r):
    check(set(r) == set(fields), "Expected columns: " + ", ".join(fields))
    result = {}
    for key in fields:
        value = str(r[key] if r[key] != None else "").strip()
        check((value or key == "part") and len(value) <= 500, "Check " + key)
        if key in numeric:
            try:
                value = float(value)
                check(
                    (-273.15 if key == "temperature_c" else 0) <= value <= 1e9,
                    "Invalid " + key,
                )
                if key in ("quantity", "available", "units", "used"):
                    check(value.is_integer(), "Whole number required for " + key)
                    value = int(value)
                else:
                    value = round(value, 2)
            except ValueError:
                raise HTTPException(422, "Invalid " + key)
        result[key] = value
    return result


def choices(u, x):
    r = u["role"]

    def has(role):
        return r in [role, ADMIN]

    own = x["author"] == actor(u)
    k, s = x["kind"], x["status"]
    if s == "Clarification":
        return ["Resubmit"] if own else []
    if s == "Checks" and not own:
        return [
            a
            for role, a in clearance.items()
            if has(ENGINEER if role == FIN else PROD)
            and a not in x["checks"]
            and ((k == "Repair" and role != FIN) or (k == "Purchase" and role == FIN))
        ]
    if s == "Pending" and not own and has(MANAGER):
        return ["Approve", "Reject", "Clarify"]
    if s == "Approved":
        if k == "Purchase" and has(PROD):
            return ["Receive"]
        if k == "Repair" and has(ENGINEER):
            return ["Assign"]
    if s == "Review" and has(ENGINEER) and actor(u) != x["completed_by"]:
        return ["Verify", "Reopen"]
    if has(TECH) and (r == ADMIN or u["technician"] == x.get("technician")):
        if s in ("Assigned", "Waiting for parts"):
            return ["Start"]
        if s == "In progress":
            return ["Complete", "Wait for parts"]
    return []


def add(db, rows, u, kind, plant, records, source, edit=0):
    check(
        kind in domains and (u["role"] == ADMIN or u["role"] in domains[kind][0]),
        "Role cannot submit this record",
        403,
    )
    check(
        plant in d.plants and (not u.get("plant") or plant == u["plant"]),
        "Choose your assigned plant",
        403,
    )
    check(1 <= len(records) <= 250, "Submit 1–250 rows")
    fields = domains[kind][1].split()
    machines = catalog(rows, plant)
    budget, stock = balances(rows, plant)
    seen = set()
    out = []
    for raw in records:
        v = normalize(fields, raw)
        key = json.dumps(v, sort_keys=True)
        check(key not in seen, "Duplicate rows in upload")
        seen.add(key)
        mid = v.get("machine")
        if kind == "Machine":
            check(
                re.fullmatch("[A-Z0-9-]{2,25}", mid)
                and not any(mid in catalog(rows, p) for p in d.plants),
                "Use a unique uppercase machine ID",
            )
        elif mid:
            check(mid in machines, "Unknown machine at " + plant + ": " + mid)
            if u["role"] == TECH:
                check(
                    any(
                        x.get("machine") == mid
                        and x.get("technician") == u["technician"]
                        and x["status"] not in closed
                        for x in rows
                    )
                    or any(
                        t["equipment_id"] == mid
                        and t["technician_id"] == u["technician"]
                        and t["status"] not in ["Completed", "Cancelled"]
                        for t in d.schedules
                    ),
                    "Machine is not assigned to you",
                    403,
                )
        if v.get("part"):
            check(v["part"] in stock, "Unknown part at this plant")
        if kind == "Repair":
            check(v["priority"] in ["Routine", "High", "Critical"], "Choose a priority")
            check(
                bool(v["part"]) == bool(v["quantity"]),
                "Specify a part and quantity or leave part blank and quantity zero",
            )
            check(
                not any(
                    x["kind"] == "Repair"
                    and x["machine"] == mid
                    and x["status"] not in closed
                    for x in rows
                ),
                "An open repair already exists",
            )
        if kind == "Purchase":
            check(v["quantity"] > 0, "Quantity required")
        if "amount_inr" in v:
            check(v["amount_inr"] > 0, "Enter a positive amount")
        if kind == "Reading":
            v["risk"] = score(v)
        status = {
            "Purchase": "Checks",
            "Repair": "Checks",
            "Budget increase": "Pending",
        }.get(kind, "Posted")
        x = dict(
            v,
            kind=kind,
            plant=plant,
            author=actor(u),
            created=now(),
            source=source,
            status=status,
            checks=[],
        )
        if edit:
            old = next((a for a in rows if a["id"] == edit), None)
            check(
                len(records) == 1
                and old
                and old["kind"] == kind
                and old["plant"] == plant
                and not old["source"].startswith("Repair #")
                and kind
                in ["Reading", "Inspection", "Production", "Supplier", "Expense"]
                and (old["author"] == actor(u) or u["role"] == ADMIN),
                "Cannot edit this record",
                403,
            )
            check(old.get("machine") == mid, "Cannot change machine")
            x.update(
                id=edit,
                version=old["version"],
                created=old["created"],
                author=old["author"],
            )
            rows.remove(old)
        save(db, x, u, "Corrected" if edit else "Submitted", source)
        rows.append(x)
        out.append(x)
    balance, available = balances(rows, plant)
    check(
        balance >= min(0, budget)
        and all(n >= min(0, stock[p]) for p, n in available.items()),
        "Insufficient unreserved budget or parts",
    )
    return out


class Submission(BaseModel):
    kind: str
    plant: str
    records: list[dict] = Field(max_length=250)
    edit: int = 0
    version: int = 0
    source: str = "Manual"


@router.post("/submit")
def submit(body: Submission, request: Request):
    if request.state.user["role"] != ADMIN:
        check(
            body.source == "Manual" and len(body.records) == 1,
            "Only administrators can import files",
            403,
        )
    with journal(True) as (db, rows):
        if body.edit:
            check(
                any(
                    x["id"] == body.edit and x["version"] == body.version for x in rows
                ),
                "Record changed. Refresh first.",
                409,
            )
        if body.source == "Upload":
            for row in body.records:
                check(
                    not any(
                        x["kind"] == body.kind
                        and x["plant"] == body.plant
                        and all(x.get(k) == v for k, v in row.items())
                        for x in rows
                    ),
                    "This record was already uploaded",
                )
        return add(
            db,
            rows,
            request.state.user,
            body.kind,
            body.plant,
            body.records,
            "Upload" if body.source == "Upload" else "Manual",
            body.edit,
        )


@router.post("/preview")
def preview(
    request: Request, file: UploadFile, kind: str = Form(), plant: str = Form()
):
    check(
        request.state.user["role"] == ADMIN,
        "Only administrators can upload datasets",
        403,
    )
    raw = file.file.read(2000001)
    check(len(raw) <= 2000000, "Upload limit is 2 MB")
    try:
        if (file.filename or "").lower().endswith(".xlsx"):
            import openpyxl

            with zipfile.ZipFile(io.BytesIO(raw)) as z:
                check(
                    sum(i.file_size for i in z.infolist()) < 12000000,
                    "Workbook too large",
                )
            wb = openpyxl.load_workbook(
                io.BytesIO(raw), read_only=True, keep_links=False
            )
            try:
                check(
                    wb.active.max_column <= 20 and wb.active.max_row <= 251,
                    "Check workbook dimensions",
                )
                values = list(wb.active.values)
            finally:
                wb.close()
        else:
            values = list(csv.reader(io.StringIO(raw.decode("utf-8-sig"))))
        headers = values[0]
        check(len(set(headers)) == len(headers), "Duplicate headers")
        records = [
            dict(zip(headers, row, strict=True)) for row in values[1:] if any(row)
        ]
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(422, "Check CSV or XLSX format and column count")
    with journal(True) as (db, rows):
        validated = add(db, rows, request.state.user, kind, plant, records, "Upload")
        db.rollback()
        return [{k: v[k] for k in headers} for v in validated]


def photo_evidence(db, encoded):
    import base64
    from PIL import Image

    try:
        src = Image.open(
            io.BytesIO(base64.b64decode(encoded, validate=True)),
            formats=["JPEG", "PNG"],
        )
        check(src.width * src.height <= 16000000, "Choose an image under 16 megapixels")
        src.thumbnail((1200, 1200))
        out = io.BytesIO()
        src.convert("RGB").save(out, "JPEG", quality=85)
    except Exception:
        raise HTTPException(422, "Choose a valid JPEG or PNG up to 16 megapixels")
    db.execute(
        "CREATE TABLE IF NOT EXISTS repair_photos(id INTEGER PRIMARY KEY, jpeg BLOB)"
    )
    return db.execute(
        "INSERT INTO repair_photos(jpeg) VALUES(?)", (out.getvalue(),)
    ).lastrowid


@router.get("/items/{item}/photo/{photo}")
def photo(request: Request, item: int, photo: int):
    from fastapi.responses import Response

    with journal() as (db, rows):
        check(
            any(
                x["id"] == item
                and photo in x.get("photos", [])
                and visible(x, request.state.user)
                for x in rows
            ),
            "Photo unavailable",
            404,
        )
        image = db.execute(
            "SELECT jpeg FROM repair_photos WHERE id=?", (photo,)
        ).fetchone()
        return Response(
            image[0], media_type="image/jpeg", headers={"Cache-Control": "no-store"}
        )


class Decision(BaseModel):
    photo: str = Field("", max_length=2800000)
    action: str
    version: int
    note: str = Field(min_length=1, max_length=500)
    fields: dict = {}


@router.post("/items/{item}")
def act(item: int, body: Decision, request: Request):
    u = request.state.user
    with journal(True) as (db, rows):
        x = next((a for a in rows if a["id"] == item and visible(a, u)), None)
        check(x, "Record unavailable", 404)
        check(
            body.version == x["version"],
            "Request changed. Review the latest version.",
            409,
        )
        a = body.action
        check(a in choices(u, x), "You cannot perform this action", 403)
        check(body.note.strip(), "Enter a note")
        plant = x["plant"]
        budget, stock = balances(rows, plant)
        k = x["kind"]
        values = normalize(
            {
                "Assign": ["technician"],
                "Complete": [
                    "hours",
                    "used",
                    "actual_inr",
                    "temperature_c",
                    "vibration_mm_s",
                ],
                "Verify": ["temperature_c", "vibration_mm_s"],
            }.get(a, []),
            body.fields,
        )
        if a in clearance.values():
            if a == "Parts confirmed" and x["part"]:
                check(stock[x["part"]] >= x["quantity"], "Insufficient stock")
            if a == "Budget cleared":
                check(
                    budget >= x.get("estimate_inr", x.get("amount_inr")),
                    "Insufficient budget",
                )
            x["checks"].append(a)
            if (
                {"Parts confirmed", "Downtime scheduled"}
                if k == "Repair"
                else {"Budget cleared"}
            ).issubset(x["checks"]):
                x["status"] = "Pending"
        elif a == "Approve":
            x["status"] = "Posted" if k == "Budget increase" else "Approved"
        elif a == "Resubmit":
            x.update(
                checks=[], status="Pending" if k == "Budget increase" else "Checks"
            )
        elif a == "Assign":
            check(
                any(
                    t["technician_id"] == values["technician"]
                    and t["facility_id"] == plant
                    for t in d.tech
                ),
                "Choose a technician at this plant",
            )
            x.update(values, status="Assigned")
        elif a in ("Complete", "Verify"):
            if a == "Complete":
                check(
                    values["hours"] > 0 and values["used"] <= x["quantity"],
                    "Enter hours and parts within the approved quantity",
                )
                check(
                    values["actual_inr"] <= x["estimate_inr"],
                    "Cost exceeds authorization. Request a revised estimate.",
                )
                if body.photo:
                    x.setdefault("photos", []).append(photo_evidence(db, body.photo))
                x.update(values, status="Review", completed_by=actor(u))
            reading = add(
                db,
                rows,
                u,
                "Reading",
                plant,
                [
                    dict(
                        machine=x["machine"],
                        temperature_c=values["temperature_c"],
                        vibration_mm_s=values["vibration_mm_s"],
                    )
                ],
                "Repair #" + str(item),
            )[0]
            x["risk"] = reading["risk"]
            if a == "Verify":
                x["status"] = "Verified" if reading["risk"] == "Typical" else "Assigned"
                x["verification"] = values
                if x["status"] == "Assigned":
                    a = "Reopened after abnormal or unassessed readings"
        else:
            x["status"] = {
                "Reject": "Rejected",
                "Clarify": "Clarification",
                "Receive": "Received",
                "Start": "In progress",
                "Wait for parts": "Waiting for parts",
                "Reopen": "Assigned",
            }[a]
        x.update(last_note=body.note, updated=now())
        balance, available = balances(rows, plant)
        check(
            balance >= min(0, budget)
            and all(n >= min(0, stock[p]) for p, n in available.items()),
            "Insufficient unreserved budget or stock",
        )
        save(db, x, u, a, body.note)
        return x


def view(u, plant=""):
    plant = u.get("plant") or plant
    check(not plant or plant in d.plants, "Unknown plant")
    role = u["role"]
    plants = [plant] if plant else d.plants
    with journal() as (db, rows):
        items = [x for x in rows if x["plant"] in plants and visible(x, u)]
        ids = {x["id"] for x in items}
        logs = [
            dict(r)
            for r in db.execute(
                "SELECT item,created,actor,role,action,note FROM live_log ORDER BY rowid DESC"
            )
            if r["item"] in ids
        ][:200]
        machines = {p: catalog(rows, p) for p in plants}
        totals = []
        parts = {}
        for p in plants:
            budget, stock = balances(rows, p)
            total = {"plant": p}
            if role in [ENGINEER, MANAGER, ADMIN]:
                total["available_inr"] = round(budget, 2)
            if role in [ADMIN, PROD, MANAGER]:
                total["units"] = sum(
                    x["units"]
                    for x in items
                    if x["kind"] == "Production" and x["plant"] == p
                )
            if role in [ADMIN, PROD, ENGINEER, MANAGER]:
                parts[p] = stock
            totals.append(total)
        latest = {}
        jobs = []
        for x in items:
            if x["kind"] == "Reading":
                latest[x["machine"]] = x
            if x["kind"] in ("Repair", "Purchase", "Budget increase"):
                jobs.append(dict(x, actions=choices(u, x)))
        return dict(
            items=items[::-1],
            jobs=jobs[::-1],
            latest=list(latest.values()),
            logs=logs,
            totals=totals,
            parts=parts,
            machines=machines,
            plants=plants,
            roles=list(pages),
            technicians=(
                {
                    p: [t["technician_id"] for t in d.tech if t["facility_id"] == p]
                    for p in plants
                }
                if role in [ADMIN, ENGINEER]
                else {}
            ),
            forms={
                k: fields.split()
                for k, (roles, fields) in domains.items()
                if role == ADMIN or role in roles
            },
            named=bool(u.get("employee")),
            actor=actor(u),
        )


@router.get("")
def overview(request: Request, plant: str = ""):
    return view(request.state.user, plant)


class Employee(BaseModel):
    employee: str
    password: str = Field(max_length=256)
    role: str
    plant: str
    technician: str = ""


@router.post("/employees")
def register(body: Employee, request: Request):
    u = request.state.user
    check(
        u["role"] == ADMIN and u.get("employee"),
        "Enroll a named administrator first",
        403,
    )
    accounts.create(**body.model_dump())
    return {"ok": True}
