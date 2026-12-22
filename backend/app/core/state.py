from ..services.data import ROOT, os, HTTPException
from fastapi import Header
from contextlib import contextmanager
import sqlite3, json, secrets, hashlib
from datetime import datetime, timezone
from uuid import uuid4

PATH = os.getenv("WORKFLOW_DB") or ROOT / "database/workflows.db"


@contextmanager
def store():
    db = sqlite3.connect(PATH, timeout=10)
    db.row_factory = sqlite3.Row
    try:
        with db:
            yield db
    finally:
        db.close()


with store() as c:
    c.executescript(
        """
    create table if not exists runs(id text primary key,machine text,question text,state text,report text,created text,version text);
    create table if not exists events(id text,tool text,status text,created text,payload text);
    create index if not exists by_run on events(id);
    create table if not exists docs(id text primary key,metadata text,passages text);
    create table if not exists audit(id text,reviewer text,role text,state text,reason text,created text,version text);
    """
    )


def now():
    return datetime.now(timezone.utc).isoformat()


def fetch(sql, *args):
    with store() as db:
        return [dict(x) for x in db.execute(sql, args)]


def runrow(id):
    rows = fetch("select * from runs where id=?", id)
    if not rows:
        raise HTTPException(404, "Unknown investigation")
    return rows[0]


def actor(x_access: str = Header("")):
    for role in [
        "Administrator",
        "Maintenance Manager",
        "Production Supervisor",
        "Procurement Reviewer",
        "Maintenance Engineer",
    ]:
        name = role.upper().replace(" ", "_")
        token = os.getenv("PW_" + name)
        if token and secrets.compare_digest(token.encode(), x_access.encode()):
            return role, os.getenv("NAME_" + name, role)
    if x_access:
        raise HTTPException(403, "Invalid role key")
    if os.getenv("PW_MAINTENANCE_ENGINEER"):
        return "Viewer", "Local viewer"
    return "Maintenance Engineer", "Local engineer"


def version():
    from ..services.data import active_path

    path = active_path()
    stat = path.stat() if path.exists() else ROOT.stat()
    return hashlib.sha256(
        str(
            (
                stat.st_mtime_ns,
                stat.st_size,
                fetch("select id,metadata from docs order by id"),
                os.getenv("EVIDENCE_VERSION", "1"),
            )
        ).encode()
    ).hexdigest()[:16]
