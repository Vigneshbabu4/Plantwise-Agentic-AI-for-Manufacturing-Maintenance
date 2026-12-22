from ..services import data as live
from .data import *
from fastapi import APIRouter, Query
import json

router = APIRouter(prefix="/api")


@router.get("/models")
def models():
    path = ROOT / "models/evaluation.json"
    return json.loads(path.read_text()) if path.exists() else []


def parts(m):
    return [r for r in inventory if r["compatible_model"] == machine(m)["model"]]


def overlap(a, b, c, d):
    return a < d and c < b


def candidates(r, start, stop, busy):
    for t in tech:
        if (
            t["facility_id"] != r["facility_id"]
            or t["skill"] != r["equipment_type"]
            or not t["certification"]
            or t["valid_until"] < stop.date().isoformat()
            or t["shift_start_ist"] > start.strftime("%H:%M")
            or t["shift_end_ist"] < stop.strftime("%H:%M")
            or t["availability_as_of_dec20"] != "Available"
        ):
            continue
        if not any(overlap(start, stop, a, b) for a, b in busy[t["technician_id"]]):
            yield t


@router.get("/planning")
def planning(
    plant: str = "", cap: int | None = Query(None, ge=0), strategy: str = "priority"
):
    busy = defaultdict(list)
    for s in schedules:
        if s["technician_id"] and s["status"] != "Completed":
            a = datetime.fromisoformat(s["scheduled_start"])
            busy[s["technician_id"]].append(
                (a, a + timedelta(hours=s["duration_hours"]))
            )
    rows = []
    funds = {
        r["facility_id"]: r["remaining_inr"]
        for r in budgets
        if r["period_start"] <= live.LAST <= r["period_end"]
    }
    used = 0
    for r in sorted(
        [item for item in select(fleet(), plant) if item["schedule_id"]],
        key=lambda r: (
            r["work"] != "Overdue",
            r["cost_inr"] if strategy == "economy" else 0,
        ),
    ):
        mid = r["equipment_id"]
        p = r["facility_id"]
        day = max(
            r["next_service"],
            (date.fromisoformat(live.LAST) + timedelta(days=1)).isoformat(),
        )
        a = datetime.fromisoformat(day + "T08:00:00+05:30")
        b = a + timedelta(hours=r["duration_hours"])
        jobs = select(production, p, mid, "date", day, day)
        conflict = any(
            overlap(
                a,
                b,
                datetime.fromisoformat(j["scheduled_start"]),
                datetime.fromisoformat(j["scheduled_end"]),
            )
            for j in jobs
        )
        t = next(candidates(r, a, b, busy), None)
        cost = r["cost_inr"]
        balance = funds.get(p)
        short = max(0, cost - balance) if balance is not None else None
        included = (
            not short and balance is not None and (cap is None or used + cost <= cap)
        )
        if included:
            used += cost
            funds[p] -= cost
            if t:
                busy[t["technician_id"]].append((a, b))
        rows.append(
            dict(
                equipment_id=mid,
                facility_id=p,
                slot=a.isoformat(),
                duration_hours=r["duration_hours"],
                risk=r["risk"],
                work=r["work"],
                cost_inr=cost,
                proposal=(
                    "Within snapshot cap"
                    if included
                    else (
                        "Management review"
                        if r["work"] == "Overdue"
                        else "Funding review"
                    )
                ),
                shortfall_inr=(
                    max(short, max(0, used + cost - cap) if cap is not None else 0)
                    if short is not None
                    else None
                ),
                candidate=t["name"] if t and included else "Unconfirmed",
                production=(
                    "Conflict"
                    if conflict
                    else "Verify schedule" if not jobs else "No recorded overlap"
                ),
                reorder_alerts=sum(
                    x["facility_id"] == p and x["available"] <= x["reorder_level"]
                    for x in parts(mid)
                ),
                budget_period=(
                    "Covered"
                    if any(
                        x["facility_id"] == p
                        and x["period_start"] <= day <= x["period_end"]
                        for x in budgets
                    )
                    else "Verify future funding"
                ),
            )
        )
    return dict(rows=rows, total_inr=used)


@router.get("/finance")
def finance(plant: str = ""):
    def totals(rows):
        return {
            k: sum(x[k] for x in rows)
            for k in ("allocated_inr", "spent_inr", "committed_inr", "remaining_inr")
        }

    rows = select(budgets, plant)
    return dict(
        total=totals(rows),
        plants=[
            dict(facility_id=p, **totals(select(budgets, p)))
            for p in plants
            if not plant or plant == p
        ],
    )
