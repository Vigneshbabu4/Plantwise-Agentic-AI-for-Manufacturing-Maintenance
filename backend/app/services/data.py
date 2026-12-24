from pathlib import Path
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from functools import lru_cache
import os, csv
from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from fastapi import HTTPException

ROOT = Path(__file__).resolve().parents[3]
load_dotenv(ROOT / ".env")
load_dotenv(ROOT / "database/roles.env")
source_path = ROOT / "database/manufacturing.db"
working_path = Path(os.getenv("PLANTWISE_DATA_DB") or ROOT / "database/operations.db")


def active_path():
    return working_path if working_path.exists() else source_path


def make_engine():
    return create_engine(
        os.getenv("SOURCE_URL") or "sqlite:///" + active_path().as_posix()
    )


db = make_engine()


def refresh():
    global db, first, last, FIRST, LAST
    old = db
    db = make_engine()
    old.dispose()
    first, last = query(
        "select min(timestamp) a,max(timestamp) b from sensor_observations"
    )[0].values()
    FIRST, LAST = first[:10], last[:10]
    load_records()
    series.cache_clear()
    fleet.cache_clear()
    baseline.cache_clear()


# The source database is preserved. Simulation edits use a private copy.


def query(sql, **args):
    with db.connect() as c:
        return [dict(r) for r in c.execute(text(sql), args).mappings()]


first, last = query(
    "select min(timestamp) a,max(timestamp) b from sensor_observations"
)[0].values()
FIRST, LAST = first[:10], last[:10]


def before(end, n):
    return (date.fromisoformat(end) - timedelta(days=n - 1)).isoformat()


@lru_cache(128)
def series(mid="", plant="", start=None, end=None):
    start, end = start or FIRST, end or LAST
    if start > end:
        raise HTTPException(422, "Invalid date range")
    width = 16 if start == end else 10
    sql = f"""select substr(timestamp,1,{width}) day,sensor_type,unit,
    round(cast(avg(case when quality_status='Valid' then value end) as numeric),2) reading,
    sum(case when quality_status='Valid' and value is not null then 0 else 1 end) gaps
    from sensor_observations join equipment_master using(equipment_id)
    where timestamp>=:a and timestamp<:b"""
    params = dict(a=start, b=end + "Z")
    if mid:
        sql += " and equipment_id=:m"
        params["m"] = mid
    if plant:
        sql += " and facility_id=:p"
        params["p"] = plant
    out = {}
    for r in query(sql + " group by 1,2,3 order by 1,2", **params):
        d = out.setdefault(r["day"], dict(day=r["day"], gaps=0))
        d[r["sensor_type"] + " (" + r["unit"] + ")"] = r["reading"]
        d["gaps"] += r["gaps"]
    return list(out.values())


def group(rows, key, value=None):
    sums = Counter()
    for r in rows:
        sums[r[key]] += r[value] if value else 1
    return [dict(label=k, value=v) for k, v in sorted(sums.items())]


def joined(fields, table, order):
    return query(
        f"select {fields},facility_id from {table} t join equipment_master using(equipment_id) order by {order} desc"
    )


tech = []
inventory = []
budgets = []
maintenance = []
breakdowns = []
production = []
schedules = []
inspections = []
orders = []
equipment = []
plants = []


def load_records():
    tech[:] = query("select * from technicians order by technician_id")
    inventory[:] = query(
        """select part_id,part_name,facility_id,compatible_model,on_hand_qty-reserved_qty available,
    reorder_level,on_hand_qty,reserved_qty,unit_cost_inr,supplier_name,lead_time_days,last_updated,
    coalesce((select sum(quantity) from purchase_orders o where o.part_id=i.part_id and o.facility_id=i.facility_id and o.status='Pending'),0) pending
    from inventory i join spare_parts using(part_id) join suppliers using(supplier_id) order by part_id,facility_id"""
    )
    budgets[:] = query(
        "select *,allocated_inr-spent_inr-committed_inr remaining_inr,round(100.0*spent_inr/nullif(allocated_inr,0),1) spent_pct from maintenance_budgets order by period_start desc"
    )

    maintenance[:] = joined("t.*", "maintenance_history", "start_time")
    breakdowns[:] = joined("t.*", "breakdown_records", "start_time")
    production[:] = joined("t.*", "production_records", "scheduled_start")
    schedules[:] = joined("t.*", "maintenance_schedules", "scheduled_start")
    inspections[:] = joined("t.*", "inspection_reports", "inspection_date")
    orders[:] = query("select * from purchase_orders order by order_date desc")
    equipment[:] = query("select * from equipment_master order by equipment_id")
    plants[:] = sorted({e["facility_id"] for e in equipment})


load_records()


def select(rows, p="", m="", key="", a=None, b=None):
    a, b = a or FIRST, b or LAST
    return [
        r
        for r in rows
        if (not p or r["facility_id"] == p)
        and (not m or r["equipment_id"] == m)
        and (not key or a <= r[key][:10] <= b)
    ]


@lru_cache(maxsize=64)
def baseline(mid, cutoff="9999"):
    import numpy as np
    from sklearn.ensemble import IsolationForest

    samples = query(
        """SELECT max(case when sensor_type='Temperature' then value end) t,
        max(case when sensor_type='Vibration' then value end) v FROM sensor_observations
        WHERE equipment_id=:mid and timestamp<:cutoff and quality_status='Valid' GROUP BY timestamp
        HAVING t is not null and v is not null ORDER BY timestamp DESC LIMIT 1500""",
        mid=mid,
        cutoff=cutoff,
    )
    if len(samples) < 50:
        return None
    a = np.array([[r["t"], r["v"]] for r in samples])
    model = IsolationForest(n_estimators=40, random_state=42, contamination=0.02).fit(a)
    return model, np.percentile(a, 99, axis=0)


def monthly_flags(mid, readings):
    # Compare the latest uploaded features with the pre-month reference only.
    if not working_path.exists() or os.getenv("SOURCE_URL"):
        return []
    if not query("select 1 from sqlite_master where name='monthly_inventory'"):
        return []
    import numpy as np

    flags = []
    for sensor in ("Temperature", "Vibration", "Pressure", "Current"):
        latest = next(
            (
                r
                for r in readings
                if r["sensor_type"] == sensor
                and r["quality_status"] == "Valid"
                and r["value"] is not None
            ),
            None,
        )
        if not latest:
            continue
        prior = query(
            """select value from sensor_observations where equipment_id=:mid and timestamp<:start and sensor_type=:sensor and quality_status='Valid' and value is not null order by timestamp desc limit 1000""",
            mid=mid,
            start=LAST[:7] + "-01",
            sensor=sensor,
        )
        if len(prior) < 50:
            continue
        values = np.array([r["value"] for r in prior])
        value = latest["value"]
        if value > np.percentile(values, 99) or value < np.percentile(values, 1):
            flags.append(f"{sensor} {value} {latest['unit']} outside prior 1–99% range")
    pair = {}
    for obs in readings:
        if obs["quality_status"] == "Valid" and obs["value"] is not None:
            pair.setdefault(obs["timestamp"], {})[obs["sensor_type"]] = obs["value"]
    both = next(
        (v for v in pair.values() if "Temperature" in v and "Vibration" in v), None
    )
    if both:
        trained = baseline(mid, LAST[:7] + "-01")
        if (
            trained
            and trained[0].predict([[both["Temperature"], both["Vibration"]]])[0] < 0
        ):
            flags.append(
                "Isolation Forest flagged the latest temperature and vibration pair"
            )
    return flags


@lru_cache(1)
def fleet():
    rows = []
    for e in equipment:
        m = e["equipment_id"]
        s = min(
            (
                x
                for x in select(schedules, m=m)
                if x["status"] in ("Overdue", "Planned", "Pending", "Scheduled")
            ),
            key=lambda x: x["scheduled_start"],
            default={},
        )
        if s and s["scheduled_start"][:10] < LAST:
            s = dict(s, status="Overdue")
        h = select(maintenance, m=m)
        bd = select(breakdowns, m=m)
        readings = query(
            """select sensor_type,unit,value,quality_status,timestamp from sensor_observations
        where equipment_id=:m and timestamp>=:a order by timestamp desc""",
            m=m,
            a=before(LAST, 7),
        )
        samples = [x for x in readings if x["timestamp"][11:16] == "15:00"]

        def rising(k):
            v = [
                x["value"]
                for x in samples
                if x["sensor_type"] == k
                and x["quality_status"] == "Valid"
                and x["value"] is not None
            ]
            return len(v) == 7 and all(i > j for i, j in zip(v, v[1:]))

        rise = rising("Temperature") and rising("Vibration")
        gaps = max(0, 7 * 3 * 32 - len(readings)) + sum(
            x["quality_status"] != "Valid" or x["value"] is None for x in readings
        )
        overdue = s.get("status") == "Overdue"
        repeats = max(Counter(x["reported_cause"] for x in bd).values(), default=0)
        high = e["criticality"] == "High"
        factors = [
            label
            for condition, label in [
                (rise, "Both 15:00 trends rising for 7 days"),
                (overdue, "Overdue work"),
                (high, "High criticality"),
                (repeats >= 2, "Repeated reported cause"),
            ]
            if condition
        ]
        anomalies = monthly_flags(m, readings)
        factors.extend(anomalies)
        risk = (
            "High"
            if anomalies or overdue or rise or (high and repeats >= 2)
            else "Medium" if high or repeats >= 2 else "Low"
        )
        health = (
            "Review"
            if anomalies or overdue or rise
            else "Check data" if gaps else "Stable"
        )
        if (
            not any(
                x["quality_status"] == "Valid" and x["value"] is not None
                for x in readings
            )
            and risk != "High"
        ):
            risk = "Unassessed"
            factors.append("No recent sensor data")
        if not s:
            factors.append("No open schedule")
        latest = {
            x["sensor_type"]
            + " ("
            + x["unit"]
            + ")": x["value"] if x["quality_status"] == "Valid" else None
            for x in readings
            if x["timestamp"] == readings[0]["timestamp"]
        }
        rows.append(
            dict(
                **e,
                **latest,
                risk=risk,
                health=health,
                confidence=(
                    "No recent data"
                    if not readings
                    else f"{gaps} missing or flagged" if gaps else "Complete · 7d"
                ),
                factors=", ".join(factors) or "No priority flags",
                last_service=h[0]["start_time"][:10] if h else None,
                next_service=s.get("scheduled_start", "")[:10] or None,
                schedule_id=s.get("schedule_id"),
                work=s.get("status", "Unscheduled"),
                cost_inr=s.get("estimated_cost_inr"),
                duration_hours=s.get("duration_hours"),
                downtime_hours=sum(x["downtime_hours"] for x in bd),
                failures=len(bd),
                mean_breakdown_hours=(
                    round(sum(x["downtime_hours"] for x in bd) / len(bd), 2)
                    if bd
                    else None
                ),
                observed=readings[0]["timestamp"] if readings else None,
            )
        )
    return sorted(
        rows,
        key=lambda r: (
            ["High", "Medium", "Low", "Unassessed"].index(r["risk"]),
            r["health"] == "Stable",
            -r["downtime_hours"],
        ),
    )


def machine(mid):
    for r in fleet():
        if r["equipment_id"] == mid:
            return r
    raise HTTPException(404, "Unknown equipment")


def recurring(p="", m="", a=None, b=None):
    a, b = a or FIRST, b or LAST
    counts = Counter(
        (r["equipment_id"], r["reported_cause"])
        for r in select(breakdowns, p, m, "start_time", a, b)
    )
    return [
        dict(equipment_id=k[0], cause=k[1], events=v)
        for k, v in counts.most_common()
        if v > 1
    ]


def summary(p="", a=None, b=None):
    a, b = a or FIRST, b or LAST
    f = select(fleet(), p)
    h = select(maintenance, p, "", "start_time", a, b)
    d = select(breakdowns, p, "", "start_time", a, b)
    sch = [r for r in select(schedules, p) if r["status"] != "Completed"]
    attention = [r for r in f if r["health"] != "Stable" or r["risk"] == "High"]
    critical = [r for r in f if r["risk"] == "High"]
    return dict(
        metrics=[
            len(f),
            len(attention),
            len(critical),
            sum(x["work"] == "Overdue" for x in f),
            sum(x["downtime_hours"] for x in d),
            sum(x["cost_inr"] for x in h),
            sum(x["availability_as_of_dec20"] == "Available" for x in select(tech, p)),
            sum(x["available"] <= x["reorder_level"] for x in select(inventory, p)),
        ],
        health=group(f, "health"),
        risk=group(f, "risk"),
        downtime=group(d, "facility_id", "downtime_hours"),
        trend=series("", p, a, b),
        spending=group(
            [dict(month=x["start_time"][:7], **x) for x in h], "month", "cost_inr"
        ),
        failures=group(d, "equipment_id"),
        backlog=group(sch, "status"),
        queue=attention,
        recent=h[:8],
        critical=critical,
        upcoming=sorted(
            [r for r in sch if r["scheduled_start"][:10] > LAST],
            key=lambda r: r["scheduled_start"],
        )[:10],
    )
