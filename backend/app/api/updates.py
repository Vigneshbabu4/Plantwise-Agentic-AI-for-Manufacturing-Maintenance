"""Monthly imports target a separate operational copy, never the raw snapshot."""

import csv, io, math, sqlite3, os, re
from threading import Lock
from tempfile import TemporaryDirectory
from datetime import date, datetime, time, timedelta
from contextlib import closing
from fastapi import APIRouter, Depends, UploadFile, HTTPException, Form
from fastapi.responses import Response
from ..core.state import actor, now
from ..services import data as d
from . import routes, review

router = APIRouter(prefix="/api/updates")
lock = Lock()
dates = {
    "sensor_observations": "timestamp",
    "maintenance_history": "start_time",
    "breakdown_records": "start_time",
    "production_records": "date",
    "inspection_reports": "inspection_date",
    "maintenance_schedules": "scheduled_start",
    "environmental_records": "timestamp",
    "maintenance_budgets": "period_start",
    "purchase_orders": "order_date",
    "inventory": "last_updated",
}
tables = ["equipment_master", "technicians", "suppliers", "spare_parts", *dates]
refs = {
    "equipment_id": "equipment_master",
    "supplier_id": "suppliers",
    "part_id": "spare_parts",
    "replaced_part_id": "spare_parts",
    "maintenance_id": "maintenance_history",
    "technician_id": "technicians",
    "inspector_id": "technicians",
}
nullable = {
    "maintenance_history": {"replaced_part_id"},
    "maintenance_schedules": {"technician_id"},
    "sensor_observations": {"value"},
}
schema = (
    {
        name: {x["name"]: x["type"] for x in d.query("pragma table_info(" + name + ")")}
        for name in tables
    }
    if not os.getenv("SOURCE_URL")
    else {}
)


def require(condition, msg):
    if not condition:
        raise HTTPException(422, msg)


@router.get("")
def catalog(user=Depends(actor)):
    history = []
    if d.working_path.exists() and d.query(
        "select name from sqlite_master where name='upload_log'"
    ):
        history = d.query("select * from upload_log order by rowid desc limit 25")
    return dict(
        tables={n: list(fields) for n, fields in schema.items()},
        dates=dates,
        history=history,
        can_edit=user[0]
        in ("Administrator", "Maintenance Manager", "Maintenance Engineer"),
    )


@router.get("/{table}/template")
def template(table: str):
    require(table in schema, "Unknown domain")
    return Response(
        ",".join(schema[table]) + "\r\n",
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{table}.csv"'},
    )


def validate(table, row, month, keys):
    fields = schema[table]
    for k, t in fields.items():
        v = row[k]
        if not v:
            if k in nullable.get(table, set()):
                row[k] = None
                continue
            raise ValueError(k + " is required")
        if len(v) > 500:
            raise ValueError(k + " exceeds 500 characters")
        if t in ("INTEGER", "REAL"):
            try:
                num = int(v) if t == "INTEGER" else float(v)
            except ValueError:
                raise ValueError("Invalid number in " + k)
            if (
                not math.isfinite(num)
                or abs(num) > 10**12
                or num < 0
                and k not in ("ambient_temperature_c", "value")
                or k.endswith("_pct")
                and num > 100
            ):
                raise ValueError("Out of range " + k)
            row[k] = num
        if k in (
            "timestamp",
            "scheduled_start",
            "scheduled_end",
            "start_time",
            "end_time",
            "last_updated",
        ):
            dt = datetime.fromisoformat(v)
            if dt.utcoffset() != timedelta(hours=5, minutes=30):
                raise ValueError(k + " needs IST offset +05:30")
            row[k] = dt.isoformat(timespec="seconds")
        elif k.endswith("_date") or k in (
            "date",
            "period_start",
            "period_end",
            "expected_delivery",
            "valid_until",
        ):
            row[k] = date.fromisoformat(v).isoformat()
        elif k.endswith("_ist"):
            row[k] = time.fromisoformat(v).strftime("%H:%M")
        if k in refs and refs[k] != table and v not in keys[refs[k]]:
            raise ValueError("Unknown " + k + " " + v)
    if table in dates and row[dates[table]][:7] != month:
        raise ValueError("Record is outside " + month)
    if "facility_id" in row and row["facility_id"] not in d.plants:
        raise ValueError("Use an existing plant ID")
    for start, end in [
        ("scheduled_start", "scheduled_end"),
        ("start_time", "end_time"),
        ("period_start", "period_end"),
        ("order_date", "expected_delivery"),
    ]:
        if end in row and row[start] > row[end]:
            raise ValueError("End precedes start")
    if table == "equipment_master":
        if not re.fullmatch("M[0-9]{3}", row["equipment_id"]):
            raise ValueError("Use an ID like M031")
        if row["criticality"] not in ("High", "Medium", "Low"):
            raise ValueError("Invalid criticality")
    if table == "sensor_observations":
        if row["unit"] != {
            "Temperature": "degC",
            "Vibration": "mm/s",
            "Pressure": "bar",
            "Current": "A",
        }.get(row["sensor_type"]):
            raise ValueError("Check sensor type and unit")
        if row["quality_status"] not in ("Valid", "Suspect", "Communication failure"):
            raise ValueError("Invalid quality status")
    if table == "inventory" and row["reserved_qty"] > row["on_hand_qty"]:
        raise ValueError("Reserved exceeds stock")
    if table == "maintenance_budgets" and row["period_start"] > row["period_end"]:
        raise ValueError("Invalid period")
    if (
        table == "breakdown_records"
        and abs(
            (
                datetime.fromisoformat(row["end_time"])
                - datetime.fromisoformat(row["start_time"])
            ).total_seconds()
            / 3600
            - row["downtime_hours"]
        )
        > 0.01
    ):
        raise ValueError("Downtime must agree with start and end times")
    if table == "production_records" and row["scheduled_start"][:10] != row["date"]:
        raise ValueError("Production date and schedule must agree")
    if table == "maintenance_schedules" and (
        row["duration_hours"] <= 0
        or row["duration_hours"] > 8760
        or row["status"]
        not in ("Planned", "Pending", "Scheduled", "Overdue", "Completed", "Cancelled")
    ):
        raise ValueError("Check schedule duration and status")


@router.post("/{table}")
def update(
    table: str,
    file: UploadFile,
    month: str = Form(),
    apply: bool = Form(False),
    mode: str = Form("add"),
    user=Depends(actor),
):
    if user[0] not in ("Maintenance Manager", "Administrator", "Maintenance Engineer"):
        raise HTTPException(403, "Maintenance access required")
    require(table in schema and mode in ("add", "update"), "Unknown domain or mode")
    require(bool(re.fullmatch(r"[0-9]{4}-(0[1-9]|1[0-2])", month)), "Choose a month")
    raw = file.file.read(25_000_001)
    require(len(raw) <= 25_000_000, "Limit 25 MB per file")
    try:
        reader = csv.DictReader(io.StringIO(raw.decode("utf-8-sig")), strict=True)
        cols = list(schema[table])
        require(reader.fieldnames == cols, "Use the exact template headers in order")
        rows = []
        for i, row in enumerate(reader, 2):
            require(
                None not in row and None not in row.values(),
                f"Line {i} has the wrong number of columns",
            )
            rows.append({k: v.strip() for k, v in row.items()})
    except (UnicodeError, csv.Error):
        raise HTTPException(422, "Invalid UTF-8 CSV")
    require(0 < len(rows) <= 150000, "Provide between 1 and 150000 rows")
    with lock, TemporaryDirectory(dir=d.working_path.parent) as staging:
        path = d.working_path
        require(
            path.resolve() != d.source_path.resolve(),
            "Choose a separate database for edits",
        )
        initial = not path.exists()
        if initial:
            tmp = type(path)(staging) / "snapshot.db"
            with closing(sqlite3.connect(d.source_path)) as src, closing(
                sqlite3.connect(tmp)
            ) as dest:
                src.backup(dest)
            path = tmp
        with closing(sqlite3.connect(path)) as conn:
            conn.execute("begin immediate")
            keys = {}
            for name in set(refs.values()) | {table}:
                field = next(iter(schema[name]))
                keys[name] = {x[0] for x in conn.execute(f"select {field} from {name}")}
            seen = set()
            pk = cols[0]
            for i, r in enumerate(rows, 2):
                try:
                    validate(table, r, month, keys)
                except ValueError as err:
                    raise HTTPException(422, f"Line {i}: {err}")
                identity = r[pk]
                require(identity not in seen, f"Duplicate {pk} on line {i}")
                require(
                    (identity in keys[table]) == (mode == "update"),
                    (
                        f"Line {i}: {identity} already exists"
                        if mode == "add"
                        else f"Line {i}: {identity} does not exist"
                    ),
                )
                seen.add(identity)
            conn.execute(
                f"create unique index if not exists pw_{table}_id on {table}({pk})"
            )
            sql = f"insert into {table} ({','.join(cols)}) values ({','.join(':'+k for k in cols)})"
            if mode == "update":
                sql += f" on conflict({pk}) do update set " + ",".join(
                    f"{k}=excluded.{k}" for k in cols[1:]
                )
            try:
                conn.executemany(sql, rows)
                if table == "sensor_observations":
                    conflict = conn.execute(
                        "select sensor_id from sensor_observations group by sensor_id having count(distinct equipment_id)>1 or count(distinct sensor_type)>1 limit 1"
                    ).fetchone()
                    require(
                        not conflict,
                        "A sensor cannot belong to different machines or types",
                    )
                if table == "inventory":
                    require(
                        not conn.execute(
                            "select 1 from inventory group by facility_id,part_id having count(*)>1 limit 1"
                        ).fetchone(),
                        "Duplicate plant and part",
                    )
                if table == "maintenance_budgets":
                    require(
                        not conn.execute(
                            "select 1 from maintenance_budgets a join maintenance_budgets b on a.facility_id=b.facility_id and a.budget_id<b.budget_id and a.period_start<=b.period_end and b.period_start<=a.period_end limit 1"
                        ).fetchone(),
                        "Overlapping budget periods",
                    )
                if table == "maintenance_schedules":
                    require(
                        not conn.execute(
                            """select 1 from maintenance_schedules a join maintenance_schedules b
                        on a.schedule_id<b.schedule_id and a.technician_id=b.technician_id
                        where a.status not in ('Completed','Cancelled') and b.status not in ('Completed','Cancelled')
                        and julianday(a.scheduled_start)<julianday(b.scheduled_start)+b.duration_hours/24.0
                        and julianday(b.scheduled_start)<julianday(a.scheduled_start)+a.duration_hours/24.0 limit 1"""
                        ).fetchone(),
                        "Technician already booked",
                    )
            except sqlite3.IntegrityError:
                raise HTTPException(422, "Duplicate record or sensor timestamp")
            if apply:
                conn.execute(
                    "create table if not exists upload_log(created text,domain text,month text,mode text,records integer,role text)"
                )
                conn.execute(
                    "insert into upload_log values(?,?,?,?,?,?)",
                    (now(), table, month, mode, len(rows), user[0]),
                )
                conn.commit()
            else:
                conn.rollback()
        if apply:
            if initial:
                path.replace(d.working_path)
            d.refresh()
            review.snapshot.cache_clear()
            routes.quality.cache_clear()
            review.expire()
        return dict(count=len(rows), sample=rows[:3], saved=apply)


# A monthly release is one transaction. Parent tables precede dependent rows.
import hashlib, zipfile, json
from pathlib import Path
from ..core.state import version


def unpack(files):
    payload = {}

    def include(name, stream):
        domain = Path(name).stem
        require(
            name.lower().endswith(".csv") and domain in schema,
            "Unexpected file: " + name,
        )
        require(domain not in payload, "Duplicate file for " + domain)
        raw = stream.read(25_000_001)
        require(
            len(raw) <= 25_000_000
            and sum(map(len, payload.values())) + len(raw) <= 100_000_000,
            "Limit 25 MB per CSV and 100 MB total",
        )
        payload[domain] = raw

    try:
        if len(files) == 1 and (files[0].filename or "").lower().endswith(".zip"):
            with zipfile.ZipFile(files[0].file) as archive:
                for info in archive.infolist():
                    if not info.is_dir():
                        with archive.open(info) as f:
                            include(info.filename, f)
        else:
            for f in files:
                include(f.filename or "", f.file)
    except (zipfile.BadZipFile, RuntimeError, EOFError):
        raise HTTPException(422, "Use an unencrypted ZIP containing the 14 CSV files")
    require(
        len(payload) == 14, "Missing: " + ", ".join(sorted(set(tables) - set(payload)))
    )
    return payload


def merge(conn, table, raw, month, keys):
    cols = list(schema[table])
    pk = cols[0]
    old = {r[0] for r in conn.execute(f"select {pk} from {table}")}
    seen = set()
    inventory_keys = set()
    count = 0
    line = 1
    try:
        csvfile = csv.DictReader(io.StringIO(raw.decode("utf-8-sig")), strict=True)
        if csvfile.fieldnames != cols:
            raise ValueError("Use the template headers in order")
        conn.execute(
            f"create unique index if not exists pw_{table}_id on {table}({pk})"
        )
        sql = f"insert into {table} ({','.join(cols)}) values ({','.join(':'+k for k in cols)})"
        mutable = table not in ("sensor_observations", "environmental_records")
        if mutable:
            sql += f" on conflict({pk}) do update set " + ",".join(
                f"{k}=excluded.{k}" for k in cols[1:]
            )
        pending = []
        for line, row in enumerate(csvfile, 2):
            if line > 150001 or None in row or None in row.values():
                raise ValueError("Check column count and 150,000 row limit")
            row = {k: v.strip() for k, v in row.items()}
            identity = row[pk]
            if identity in seen:
                raise ValueError("Repeated " + pk + " " + identity)
            seen.add(identity)
            existing = identity in old
            if existing and not mutable:
                raise ValueError("Use unique observation IDs")
            period = month
            if existing and table in dates and table != "inventory":
                dt = dates[table]
                prior = conn.execute(
                    f"select {dt} from {table} where {pk}=?", (identity,)
                ).fetchone()[0]
                if prior != row[dt]:
                    raise ValueError(
                        "Existing ID belongs to another date. Use stable unique IDs."
                    )
                period = prior[:7]
            if table == "maintenance_schedules" and row["scheduled_start"][:7] >= month:
                period = row["scheduled_start"][:7]
            validate(table, row, period, keys)
            if (
                table == "sensor_observations"
                and row["quality_status"] == "Valid"
                and row["value"] is None
            ):
                raise ValueError("Missing valid sensor value")
            if table == "inventory":
                pair = row["facility_id"], row["part_id"]
                if pair in inventory_keys:
                    raise ValueError("Duplicate plant and part")
                inventory_keys.add(pair)
                if (
                    existing
                    and conn.execute(
                        "select facility_id,part_id from inventory where inventory_id=?",
                        (identity,),
                    ).fetchone()
                    != pair
                ):
                    raise ValueError("Inventory ID belongs to another plant or part")
                conn.execute(
                    "delete from inventory where facility_id=? and part_id=? and inventory_id<>?",
                    (row["facility_id"], row["part_id"], identity),
                )
            if table in keys:
                keys[table].add(identity)
            pending.append(row)
            if len(pending) == 1000:
                conn.executemany(sql, pending)
                pending.clear()
            count += 1
        conn.executemany(sql, pending)
    except (
        ValueError,
        TypeError,
        UnicodeError,
        csv.Error,
        sqlite3.IntegrityError,
    ) as exc:
        raise HTTPException(422, f"{table}.csv near row {line}: {exc}")
    if table == "sensor_observations":
        require(count > 0, "Provide sensor observations for the reporting month")
    return dict(
        dataset=table, added=len(seen - old), updated=len(seen & old), rows=count
    )


@router.post("/monthly/release")
def release(
    files: list[UploadFile],
    month: str = Form(),
    confirm: str = Form(""),
    user=Depends(actor),
):
    require(
        user[0] == "Administrator" and len(schema) == 14,
        "Use an administrator account and local SQLite",
    )
    require(
        re.fullmatch(r"[0-9]{4}-(0[1-9]|1[0-2])", month), "Choose a reporting month"
    )
    payload = unpack(files)
    path = d.working_path
    require(
        path.resolve() != d.source_path.resolve(),
        "A separate operational database is required",
    )
    with lock, TemporaryDirectory(dir=path.parent) as folder:
        require(month > d.LAST[:7], "Choose a month after " + d.LAST[:7])
        token = hashlib.sha256(
            (version() + month).encode()
            + b"".join(hashlib.sha256(payload[k]).digest() for k in tables)
        ).hexdigest()
        require(
            not confirm or confirm == token, "Files or database changed. Preview again."
        )
        initial = not path.exists()
        target = Path(folder) / "release.db" if initial else path
        if initial:
            with closing(sqlite3.connect(d.source_path)) as src, closing(
                sqlite3.connect(target)
            ) as dest:
                src.backup(dest)
        with closing(sqlite3.connect(target)) as conn:
            conn.execute("begin immediate")
            keys = {
                t: {
                    x[0]
                    for x in conn.execute(f"select {next(iter(schema[t]))} from {t}")
                }
                for t in set(refs.values())
            }
            conn.execute(
                "create table if not exists monthly_inventory as select * from inventory where 0"
            )
            conn.execute("insert into monthly_inventory select * from inventory")
            results = [merge(conn, t, payload[t], month, keys) for t in tables]
            for sql, error in [
                (
                    "select 1 from inventory group by facility_id,part_id having count(*)>1",
                    "Duplicate inventory for the same plant and part",
                ),
                (
                    "select 1 from sensor_observations group by sensor_id having count(distinct equipment_id)>1 or count(distinct sensor_type)>1",
                    "Sensor assigned to conflicting machines or types",
                ),
                (
                    "select 1 from maintenance_budgets a join maintenance_budgets b on a.facility_id=b.facility_id and a.budget_id<b.budget_id and a.period_start<=b.period_end and b.period_start<=a.period_end",
                    "Overlapping budget periods",
                ),
                (
                    "select 1 from maintenance_schedules a join maintenance_schedules b on a.schedule_id<b.schedule_id and a.technician_id=b.technician_id where a.status not in ('Completed','Cancelled') and b.status not in ('Completed','Cancelled') and julianday(a.scheduled_start)<julianday(b.scheduled_start)+b.duration_hours/24.0 and julianday(b.scheduled_start)<julianday(a.scheduled_start)+a.duration_hours/24.0",
                    "Technician already booked",
                ),
                (
                    "select 1 from inspection_reports i join maintenance_history h using(maintenance_id) where i.equipment_id<>h.equipment_id",
                    "Inspection and maintenance machines differ",
                ),
            ]:
                require(not conn.execute(sql).fetchone(), error)
            if confirm:
                conn.execute(
                    "create table if not exists upload_log(created text,domain text,month text,mode text,records integer,role text)"
                )
                conn.execute(
                    "insert into upload_log values(?,?,?,?,?,?)",
                    (
                        now(),
                        "14 datasets",
                        month,
                        "Published",
                        sum(i["rows"] for i in results),
                        user[1],
                    ),
                )
                conn.commit()
            else:
                conn.rollback()
        if confirm:
            if initial:
                target.replace(path)
            d.refresh()

            review.snapshot.cache_clear()
            routes.quality.cache_clear()
            review.expire()
        return dict(token=token, rows=results, published=bool(confirm), month=month)
