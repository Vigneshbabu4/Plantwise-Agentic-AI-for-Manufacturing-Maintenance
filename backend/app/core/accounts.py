"""Named local accounts. The first administrator is enrolled from the terminal."""

import hashlib, secrets, re
from fastapi import HTTPException
from .state import store


def enabled():
    with store() as db:
        db.execute(
            """CREATE TABLE IF NOT EXISTS employees(
            employee TEXT PRIMARY KEY, role TEXT, plant TEXT, technician TEXT,
            salt BLOB, digest BLOB, active INTEGER DEFAULT 1)"""
        )
        return bool(db.execute("SELECT 1 FROM employees LIMIT 1").fetchone())


def digest(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 600000)


def create(employee, password, role, plant, technician="", first=False):
    from .access import pages, ADMIN, TECH, data_service as d

    enabled()
    if (
        not re.fullmatch(r"[A-Za-z0-9_-]{2,40}", employee)
        or not 12 <= len(password) <= 256
    ):
        raise HTTPException(
            422, "Use a 2–40 character employee ID and a 12–256 character password."
        )
    if role not in pages or (role != ADMIN and plant not in d.plants):
        raise HTTPException(422, "Choose a role and plant")
    if role == TECH and not any(
        t["technician_id"] == technician and t["facility_id"] == plant for t in d.tech
    ):
        raise HTTPException(422, "Choose a technician at this plant")
    salt = secrets.token_bytes(16)
    with store() as db:
        db.execute("BEGIN IMMEDIATE")
        if first and db.execute("SELECT 1 FROM employees").fetchone():
            raise HTTPException(409, "Administrator already enrolled")
        if db.execute(
            "SELECT 1 FROM employees WHERE employee=? OR (technician=? AND technician!='')",
            (employee.upper(), technician if role == TECH else ""),
        ).fetchone():
            raise HTTPException(409, "Employee or technician already registered")
        db.execute(
            "INSERT INTO employees VALUES(?,?,?,?,?,?,1)",
            (
                employee.upper(),
                role,
                "" if role == ADMIN else plant,
                technician if role == TECH else "",
                salt,
                digest(password, salt),
            ),
        )


def verify(employee, password, role):
    with store() as db:
        row = db.execute(
            "SELECT * FROM employees WHERE employee=? AND active=1", (employee.upper(),)
        ).fetchone()
    if (
        not row
        or not secrets.compare_digest(digest(password, row["salt"]), row["digest"])
        or role != row["role"]
    ):
        raise HTTPException(403, "Check your employee ID, password and role")
    return row
