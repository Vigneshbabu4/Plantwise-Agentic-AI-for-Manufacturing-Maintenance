"""Fleet production proposals. Approval books simulated shifts only."""

from datetime import date, datetime, timedelta
from statistics import median
from collections import defaultdict
import json, re
from fastapi import APIRouter, Request, HTTPException
from pydantic import BaseModel, Field
from ..services import data as d, gemini
from ..core import state
from ..core.access import ADMIN, MANAGER
from .live import journal, actor, closed
from .updates import lock

router = APIRouter(prefix="/api/production/plans")


class Order(BaseModel):
    goal: str = Field(min_length=3, max_length=500)
    kind: str
    units: int = Field(gt=0, le=10000000)
    start: date
    end: date
    plant: str = ""


def require(ok, msg, status=422):
    if not ok:
        raise HTTPException(status, msg)


def plans(db):
    db.execute(
        "CREATE TABLE IF NOT EXISTS production_plans(id INTEGER PRIMARY KEY, payload TEXT)"
    )
    return [
        json.loads(r[0])
        for r in db.execute("select payload from production_plans order by id desc")
    ]


def strategy(goal):
    if gemini.enabled():
        try:
            choice = gemini.generate(
                "Select the production scheduling preference in this request. Use low risk first unless early completion is requested. Return only one allowed strategy.",
                {"request": goal},
                {
                    "type": "OBJECT",
                    "properties": {
                        "strategy": {
                            "type": "STRING",
                            "enum": ["Early finish", "Low risk first"],
                        }
                    },
                    "required": ["strategy"],
                },
            )["strategy"]
            if choice in ("Early finish", "Low risk first"):
                return choice, "Gemini"
        except Exception:
            pass
    return (
        "Early finish"
        if re.search("urgent|fast|early|earliest|soon|quick", goal, re.I)
        else "Low risk first"
    ), "Rules"


def allocate(order, method, rows, previous):
    require(
        order.start > date.fromisoformat(d.LAST)
        and 0 <= (order.end - order.start).days < 31,
        "Select 1–31 days after the last observation.",
    )
    require(not order.plant or order.plant in d.plants, "Unknown plant")
    machines = [
        m for m in d.select(d.fleet(), order.plant) if m["equipment_type"] == order.kind
    ]
    require(machines, "No equipment of this type at this plant.")
    occupied = {
        (s["machine"], s["day"])
        for p in previous
        if p["status"] == "Approved"
        for s in p["slots"]
    }
    repairs = {
        x["machine"]
        for x in rows
        if x["kind"] == "Repair" and x["status"] not in closed
    }
    readings = {x["machine"]: x["risk"] for x in rows if x["kind"] == "Reading"}
    rates = defaultdict(list)
    busy = defaultdict(list)
    for r in d.production:
        mid = r["equipment_id"]
        if (
            r["status"] == "Completed"
            and r["operating_hours"] > 0
            and r["date"] <= d.LAST
        ):
            rates[mid].append((r["date"], r["quantity"] / r["operating_hours"]))
        if r["status"] != "Cancelled":
            busy[mid].append(
                (
                    datetime.fromisoformat(r["scheduled_start"]),
                    datetime.fromisoformat(r["scheduled_end"]),
                )
            )
    for r in d.schedules:
        if r["status"] not in ("Completed", "Cancelled"):
            a = datetime.fromisoformat(r["scheduled_start"])
            busy[r["equipment_id"]].append(
                (a, a + timedelta(hours=r["duration_hours"]))
            )
    options = []
    excluded = []
    blocked = 0
    for m in machines:
        mid = m["equipment_id"]
        recent = sorted(rates[mid], reverse=True)[:30]
        capacity = int(8 * median(q for _, q in recent)) if recent else 0
        reason = next(
            (
                v
                for test, v in [
                    (mid in repairs, "Open repair"),
                    (m["status"] not in ("Running", "Idle"), m["status"]),
                    (
                        m["risk"] not in ("Low", "Medium"),
                        m["risk"] + " · " + m["factors"],
                    ),
                    (m["health"] != "Stable", "Check sensor data"),
                    (
                        readings.get(mid, "Typical") != "Typical",
                        "Live reading needs review",
                    ),
                    (capacity <= 0, "No usable throughput history"),
                ]
                if test
            ),
            None,
        )
        count = 0
        if not reason:
            for i in range((order.end - order.start).days + 1):
                day = (order.start + timedelta(days=i)).isoformat()
                a = datetime.fromisoformat(day + "T08:00:00+05:30")
                if (mid, day) in occupied or any(
                    a < y and x < a + timedelta(hours=8) for x, y in busy[mid]
                ):
                    blocked += 1
                    continue
                count += 1
                options.append(
                    dict(
                        day=day,
                        machine=mid,
                        plant=m["facility_id"],
                        risk=m["risk"],
                        capacity=capacity,
                        status=m["status"],
                    )
                )
        if not count:
            excluded.append(dict(machine=mid, reason=reason or "All shifts reserved"))

    def rank(s):
        key = (
            (s["day"], s["risk"]) if method == "Early finish" else (s["risk"], s["day"])
        )
        return (*key, -s["capacity"], s["machine"])

    remaining = order.units
    slots = []
    for s in sorted(options, key=rank):
        if not remaining:
            break
        n = min(s["capacity"], remaining)
        slots.append(dict(**s, units=n))
        remaining -= n
    return dict(
        slots=sorted(slots, key=lambda x: x["day"]),
        excluded=excluded,
        checked=len(machines),
        blocked=blocked,
        shortfall=remaining,
        as_of=d.LAST,
    )


@router.get("")
def listing(request: Request):
    user = request.state.user
    scope = user.get("plant", "")
    with journal() as (db, _):
        records = [p for p in plans(db) if not scope or p["order"]["plant"] == scope]
    if "knowledge" not in user.get("pages", []):
        for record in records:
            record.pop("documents", None)
    return dict(
        records=records,
        types=sorted({r["equipment_type"] for r in d.equipment}),
        plants=[scope] if scope else d.plants,
        scope=scope,
        last=d.LAST,
        can_approve=user["role"] in (ADMIN, MANAGER),
    )


@router.post("")
def propose(order: Order, request: Request):
    user = request.state.user
    require(
        not user.get("plant") or user["plant"] == order.plant,
        "Select your assigned plant",
        403,
    )
    require(len(order.goal.strip()) >= 3, "Describe the production work")
    method, source = strategy(order.goal)
    documents = None
    if "knowledge" in user.get("pages", []):
        from ..services.knowledge import local_evidence
        documents = local_evidence("", order.goal + " production schedule", order.kind)
        if documents["citations"] and gemini.enabled():
            try:
                note = gemini.explain(order.goal, ["Equipment category: " + order.kind], documents)
                if "[D" in note:
                    documents.update(summary=note, generation="Gemini")
            except Exception:
                pass  # Retain cited extracts. Document text cannot set allocation rules.
    with lock, journal(True) as (db, rows):
        prior = plans(db)
        result = allocate(order, method, rows, prior)
        p = dict(
            **result,
            documents=documents,
            id=(prior[0]["id"] + 1 if prior else 1),
            order=order.model_dump(mode="json"),
            method=method,
            source=source,
            status="Shortfall" if result["shortfall"] else "Pending",
            author=actor(user),
            created=state.now()
        )
        db.execute("insert into production_plans values(?,?)", (p["id"], json.dumps(p)))
        return p


@router.post("/{pid}/{decision}")
def decide(pid: int, decision: str, request: Request):
    user = request.state.user
    require(user["role"] in (ADMIN, MANAGER), "Manager approval required", 403)
    require(decision in ("approve", "reject", "cancel"), "Unknown action")
    with lock, journal(True) as (db, rows):
        prior = plans(db)
        p = next((p for p in prior if p["id"] == pid), None)
        require(
            p and (not user.get("plant") or user["plant"] == p["order"]["plant"]),
            "Plan unavailable",
            404,
        )
        require(
            p["status"] == ("Approved" if decision == "cancel" else "Pending"),
            "Plan already decided or incomplete",
            409,
        )
        if decision == "approve":
            fresh = allocate(Order(**p["order"]), p["method"], rows, prior)
            require(
                all(p[k] == v for k, v in fresh.items()),
                "Availability changed. Generate a new plan before approval.",
                409,
            )
        p.update(
            status={"approve": "Approved", "reject": "Rejected", "cancel": "Cancelled"}[
                decision
            ]
        )
        p.setdefault("decisions", []).append(
            dict(by=actor(user), at=state.now(), action=decision)
        )
        db.execute(
            "update production_plans set payload=? where id=?", (json.dumps(p), pid)
        )
        return p
