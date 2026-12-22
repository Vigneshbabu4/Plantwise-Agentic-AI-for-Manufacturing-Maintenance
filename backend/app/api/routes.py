from ..services import data as live
from fastapi import APIRouter, Query
from fastapi.responses import FileResponse
from ..services.data import *

router = APIRouter(prefix="/api")


@router.get("/notebooks/walkthrough", response_class=FileResponse)
def walkthrough():
    """Download the Plantwise data and modelling notebook."""
    path = ROOT / "notebooks" / "05_Plantwise_Complete_Walkthrough.ipynb"
    if not path.is_file():
        raise HTTPException(404, "Walkthrough notebook is missing")
    return FileResponse(path, filename=path.name, media_type="application/x-ipynb+json")


@router.get("/plants")
def locations():
    return dict(plants=plants, first=live.FIRST, last=live.LAST, observed=live.last)


def window(start: date | None = None, end: date | None = None):
    start, end = start or live.FIRST, end or live.LAST
    if not live.FIRST <= str(start) <= str(end) <= live.LAST:
        raise HTTPException(422, "Choose dates within the historical period")
    return str(start), str(end)


from fastapi import Depends


@router.get("/dashboard/summary")
def dashboard(plant: str = "", span=Depends(window)):
    return summary(plant, *span)


@router.get("/machines/{mid}")
@router.get("/machines/{mid}/risk")
def profile(mid: str):
    return machine(mid)


@router.get("/machines/{mid}/sensors")
def readings(mid: str, span=Depends(window)):
    machine(mid)
    return series(mid, "", *span)


def register(path, source, key="", detail=False):
    def records(
        qmodel: str = "",
        mid: str = "",
        plant: str = "",
        q: str = Query("", max_length=150),
        sort: str = "",
        desc: bool = False,
        page: int = Query(1, ge=1),
        size: int = Query(12, ge=1, le=100),
        span=Depends(window),
    ):
        if mid:
            machine(mid)
        rows = select(source(), plant, mid if detail else "", key, *span)
        if qmodel:
            rows = [r for r in rows if r.get("compatible_model") == qmodel]
        if q:
            rows = [
                r
                for r in rows
                if q.casefold() in " ".join(map(str, r.values())).casefold()
            ]
        if sort:
            rows.sort(key=lambda r: (r.get(sort) is None, r.get(sort)), reverse=desc)
        return dict(total=len(rows), items=rows[(page - 1) * size : page * size])

    router.add_api_route("/" + path, records, methods=["GET"], name=path)


register("machines", fleet)
register("machines/{mid}/maintenance", lambda: maintenance, "start_time", True)
register("machines/{mid}/breakdowns", lambda: breakdowns, "start_time", True)
register("machines/{mid}/inspections", lambda: inspections, "inspection_date", True)
register("technicians", lambda: tech)
register("inventory", lambda: inventory)
register("orders", lambda: orders)
register("budgets", lambda: budgets)
register("production", lambda: production, "date")
register("maintenance/schedules", lambda: schedules)
register("failures", lambda: breakdowns, "start_time")


@router.get("/recurring")
def repeats(plant: str = "", span=Depends(window)):
    return recurring(plant, "", *span)


@router.get("/data-quality")
@lru_cache(1)
def quality():
    rows = []
    for f in sorted((ROOT / "data/raw").glob("*.csv")):
        if not f.stem.isidentifier():
            continue
        with f.open(encoding="utf-8-sig") as stream:
            raw = sum(1 for _ in stream) - 1
        count = query("select count(*) n from " + f.stem)[0]["n"]
        rows.append(
            dict(dataset=f.stem, original=raw, clean=count, difference=raw - count)
        )
    return dict(
        rows=rows,
        flags=query(
            "select * from sensor_observations where quality_status!='Valid' or value is null limit 100"
        ),
    )
