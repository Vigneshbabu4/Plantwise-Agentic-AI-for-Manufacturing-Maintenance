from ..services import data as live
from ..agents.investigator import *
from fastapi.responses import Response
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.utils import simpleSplit
import io
from functools import lru_cache
from ..services.data import query

router = APIRouter(prefix="/api")
team = "G. Vignesh Babu  |  P. Annapurna  |  M. Yatheesh Chandra"


@router.get("/snapshot")
@lru_cache(1)
def snapshot():
    """Public aggregate counts for the project introduction."""
    counts = query(
        "select count(*) as readings, count(distinct sensor_id) as sensors from sensor_observations"
    )[0]
    fleet_counts = query(
        "select count(*) as machines, count(distinct facility_id) as plants from equipment_master"
    )[0]
    return dict(**counts, **fleet_counts, first=live.FIRST, last=live.LAST, team=team)


class Review(BaseModel):
    reason: str = Field(min_length=3, max_length=500)
    version: str
    reviewer: str = Field(min_length=2, max_length=100)


@router.get("/profile")
def profile(user=Depends(actor)):
    return dict(role=user[0], name=user[1], team=team, gemini=gemini.enabled())


def expire():
    v = version()
    with store() as c:
        c.execute("begin immediate")
        for row in c.execute(
            "select id,version from runs where version<>? and state in ('Approved','Pending','Draft','Escalated','Revision requested')",
            (v,),
        ).fetchall():
            c.execute("update runs set state='Expired' where id=?", (row["id"],))
            c.execute(
                "insert into audit values(?,?,?,?,?,?,?)",
                (
                    row["id"],
                    "System",
                    "System",
                    "Expired",
                    "Evidence changed",
                    now(),
                    row["version"],
                ),
            )


@router.get("/approvals")
def approvals():
    expire()
    return dict(
        requests=fetch(
            "select id,machine,state,question,version,created from runs where state not in ('Failed','Running') order by created desc"
        ),
        audit=fetch("select * from audit order by rowid desc"),
    )


@router.post("/approvals/{id}/{action}")
def decide(id: str, action: str, body: Review, user=Depends(actor)):
    expire()
    role, name = user
    states = {
        "submit": "Pending",
        "approve": "Approved",
        "reject": "Rejected",
        "revise": "Revision requested",
        "escalate": "Escalated",
    }
    if action not in states:
        raise HTTPException(404, "Unknown decision")
    if not body.reason.strip() or not body.reviewer.strip():
        raise HTTPException(422, "Name and reason required")
    if role not in ["Administrator", "Maintenance Manager"] and not (
        action == "submit"
        and role == "Maintenance Engineer"
        or action in ("escalate", "revise")
        and role in ["Production Supervisor", "Procurement Reviewer"]
    ):
        raise HTTPException(403, "This role cannot make that decision")
    with store() as c:
        c.execute("begin immediate")
        r = c.execute("select * from runs where id=?", (id,)).fetchone()
        allowed = (
            ["Draft"]
            if action == "submit"
            else ["Pending"] if action == "escalate" else ["Pending", "Escalated"]
        )
        if (
            not r
            or r["state"] not in allowed
            or body.version != r["version"]
            or version() != body.version
        ):
            raise HTTPException(
                409,
                "Duplicate, stale or invalid transition. Refresh and reinvestigate.",
            )
        if action == "approve" and json.loads(r["report"]).get("missing_tools"):
            raise HTTPException(409, "Incomplete evidence. Request revision.")
        c.execute("update runs set state=? where id=?", (states[action], id))
        c.execute(
            "insert into audit values(?,?,?,?,?,?,?)",
            (id, body.reviewer, role, states[action], body.reason, now(), body.version),
        )
    return dict(state=states[action])


def flatten(value, key=""):
    if isinstance(value, dict):
        for k, v in value.items():
            yield from flatten(v, (key + " / " + k).strip(" /"))
    elif isinstance(value, list):
        for i, x in enumerate(value):
            yield from flatten(x, key + " " + str(i + 1))
        if not value:
            yield key, "No records"
    else:
        yield key, str(value)


@router.get("/export/{kind}.{fmt}")
def export(kind: str, fmt: str, id: str = "", plant: str = ""):
    expire()
    f = select(fleet(), plant)
    data = {
        "health": f,
        "risk": [
            {k: r[k] for k in ("equipment_id", "risk", "confidence", "factors")}
            for r in f
        ],
        "recurring": recurring(plant),
        "downtime": group(select(breakdowns, plant), "facility_id", "downtime_hours"),
        "expenditure": select(budgets, plant),
        "technicians": select(tech, plant),
        "shortages": [
            x for x in select(inventory, plant) if x["available"] <= x["reorder_level"]
        ],
    }
    if kind == "management":
        body = dict(finance=finance(plant), **data)
    elif kind == "investigation":
        body = dict(
            **investigation(id), reviews=fetch("select * from audit where id=?", id)
        )
    elif kind in data:
        body = data[kind]
    else:
        raise HTTPException(404, "Unknown report")
    rows = list(flatten(body, kind))
    headers = {"Content-Disposition": f'attachment; filename="Plantwise-{kind}.{fmt}"'}
    stamp = (
        "Historical simulation | " + live.LAST + " IST | INR | No operating clearance"
    )
    if fmt == "csv":
        out = io.StringIO()
        writer = csv.writer(out)
        writer.writerows([["Plantwise", team], ["Snapshot", stamp], ["Field", "Value"]])
        for row in rows:
            writer.writerow(
                [
                    "'" + x if x.lstrip().startswith(("=", "+", "-", "@")) else x
                    for x in row
                ]
            )
        return Response(
            out.getvalue().encode("utf-8-sig"), media_type="text/csv", headers=headers
        )
    if fmt != "pdf":
        raise HTTPException(422, "PDF or CSV only")
    out = io.BytesIO()
    pdf = Canvas(out, pagesize=(595, 842))

    def header():
        pdf.setFillColor("#102A43")
        pdf.rect(0, 770, 595, 72, fill=1, stroke=0)
        pdf.setFillColor("#F97316")
        pdf.rect(0, 766, 595, 4, fill=1, stroke=0)
        pdf.setFillColor("#FFFFFF")
        pdf.setFont("Helvetica-Bold", 16)
        pdf.drawString(30, 810, "Plantwise  /  " + kind.title())
        pdf.setFont("Helvetica", 9)
        pdf.drawString(30, 785, stamp)
        pdf.setFillColor("#102A43")
        pdf.drawString(30, 22, team)
        pdf.drawRightString(560, 22, str(pdf.getPageNumber()))
        return 744

    y = header()
    for key, val in rows:
        line = (
            (key.replace("_", " ") + "   |   " + val)
            .replace("₹", "INR ")
            .replace("→", "->")
        )
        for s in simpleSplit(line, "Helvetica", 9, 529):
            if y < 48:
                pdf.showPage()
                y = header()
            pdf.drawString(30, y, s)
            y -= 12
        y -= 4
    pdf.save()
    return Response(out.getvalue(), media_type="application/pdf", headers=headers)
