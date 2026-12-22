from ..services import data as live
from ..services.planning import *
from ..core.state import *
from agents.maintenance_agent import plan
from langchain_core.runnables import RunnableLambda
from ..core import state as storage
from ..services import gemini
from langgraph.graph import StateGraph, START, END
from pydantic import BaseModel, Field, ConfigDict
from typing import TypedDict
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from time import monotonic
import re
from fastapi import BackgroundTasks, Depends


class Request(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    machine: str = Field(pattern="^M[0-9]{3}$")
    question: str = Field(min_length=3, max_length=800)
    parent: str | None = None


class Input(Request):
    plant: str = ""
    cap: int | None = Field(None, ge=0)
    role: str
    scope: str = "machine"


class Result(BaseModel):
    source: str
    evidence: list | dict


class State(TypedDict, total=False):
    id: str
    args: dict
    picks: list
    mode: str
    results: dict
    errors: list
    retry: bool


def context_series(i):
    start = before(live.LAST, 7)
    ambient = query(
        """select substr(timestamp,1,10) day,avg(ambient_temperature_c) ambient
    from environmental_records where facility_id=:p and timestamp>=:a group by 1""",
        p=machine(i.machine)["facility_id"],
        a=start,
    )
    temps = {x["day"]: round(x["ambient"], 2) for x in ambient}
    loads = {x["date"]: x["workload_pct"] for x in select(production, m=i.machine)}
    return [
        dict(x, ambient_degC=temps.get(x["day"]), workload_pct=loads.get(x["day"]))
        for x in series(i.machine, "", start, live.LAST)
    ]


def retrieve(i):
    from ..services.knowledge import search_docs

    return search_docs(i.machine, i.question)


def scope_rows(i):
    return [machine(i.machine)] if i.scope == "machine" else select(fleet(), i.plant)


def resources(i):
    return next(
        (r for r in planning("", None)["rows"] if r["equipment_id"] == i.machine),
        dict(candidate="Unconfirmed", proposal="Schedule required"),
    )


def technician(i):
    r = machine(i.machine)
    return [
        x
        for x in tech
        if x["skill"] == r["equipment_type"] and x["facility_id"] == r["facility_id"]
    ]


def risk(i):
    return [
        {k: r[k] for k in ["equipment_id", "health", "risk", "factors", "confidence"]}
        for r in scope_rows(i)
    ]


def costs(i):
    return (
        resources(i)
        if i.scope == "machine" and i.cap is None
        else planning(i.plant, i.cap)
    )


def reliability(i):
    return dict(
        sensor_quality=machine(i.machine)["confidence"],
        period="Last seven days",
        limits="No verified operating limits. Future staffing, funding, production and required parts need verification.",
    )


def review(i):
    return dict(
        required=True,
        decision="Human review only. No execution or operating clearance.",
    )


TOOLS = {
    "get_equipment_details": ("equipment_master", lambda i: machine(i.machine)),
    "analyse_sensor_trends": (
        "sensor_observations · valid daily means + environmental_records + production_records",
        context_series,
    ),
    "get_maintenance_history": (
        "maintenance_history",
        lambda i: select(maintenance, m=i.machine),
    ),
    "detect_recurring_failures": (
        "breakdown_records",
        lambda i: recurring(i.plant, i.machine if i.scope == "machine" else ""),
    ),
    "retrieve_technical_documents": ("knowledge_base", retrieve),
    "check_production_schedule": (
        "production_records",
        lambda i: select(production, m=i.machine)[:3],
    ),
    "check_spare_parts": (
        "inventory + spare_parts + suppliers + purchase_orders",
        lambda i: parts(i.machine),
    ),
    "check_technician_availability": ("technicians", technician),
    "estimate_maintenance_cost": ("maintenance_schedules + maintenance_budgets", costs),
    "calculate_risk_priority": ("schedule + sensors + breakdowns + criticality", risk),
    "calculate_downtime": (
        "breakdown_records · hours",
        lambda i: group(
            select(breakdowns, i.plant, i.machine if i.scope == "machine" else ""),
            "facility_id",
            "downtime_hours",
        ),
    ),
    "validate_evidence": ("quality_status", reliability),
    "predict_machine_failure": (
        "models/evaluation.json",
        lambda i: dict(
            status="Experimental only. Prediction withheld.", evaluation=models()
        ),
    ),
    "request_human_review": ("simulation policy", review),
}
names = list(TOOLS)
groups = {
    "Sensors": [1],
    "History": [3],
    "Parts": [6],
    "Planning": [5, 6, 7],
    "Documents": [4],
}


def log(id, name, status, payload=None):
    with store() as c:
        c.execute(
            "insert into events values(?,?,?,?,?)",
            (id, name, status, now(), json.dumps(payload)),
        )


def choose(s):
    i = Input.model_validate(s["args"])
    log(s["id"], "planning", "Running")
    p = plan(
        dict(
            question=i.question,
            model=not gemini.enabled() and os.getenv("USE_OLLAMA") == "1",
        )
    )
    if p["mode"] == "Restricted":
        raise ValueError("Restricted")
    picks = {0, 2, 8, 9, 10, 11, 13}
    if re.search("downtime|failure|risk|attention", i.question, re.I):
        picks.add(3)
    if machine(i.machine)["health"] != "Stable":
        picks.update([1, 3, 4])
    for group in p["pending"]:
        picks.update(groups[group])
    if re.search("predict|forecast", i.question, re.I):
        picks.add(12)
    if gemini.enabled():
        log(s["id"], "Gemini tool selection", "Running")
        try:
            picks.update(names.index(x) for x in gemini.select_tools(i.question, names))
            p["mode"] = "Gemini + rules"
            log(s["id"], "Gemini tool selection", "Complete")
        except Exception as error:
            reason = gemini.unavailable(error)
            log(s["id"], "Gemini tool selection", reason)
            p["mode"] = "Offline rules · " + reason
    elif os.getenv("HOSTED_MODEL") and os.getenv("OPENAI_API_KEY"):
        try:
            from langchain_openai import ChatOpenAI

            llm = ChatOpenAI(model=os.getenv("HOSTED_MODEL"), timeout=12, max_retries=0)
            answer = llm.invoke(
                "Return a JSON array of relevant tool names from "
                + str(names)
                + " for: "
                + i.question
            )
            picks.update(
                names.index(x) for x in json.loads(answer.content) if x in names
            )
            p["mode"] = "Hosted + rules"
        except Exception:
            p["mode"] = "Hosted unavailable · rules"
    selected = [names[n] for n in sorted(picks)]
    log(s["id"], "planning", "Complete", selected)
    return dict(picks=selected, mode=p["mode"])


def execute(name, i):
    if i.role not in {
        "Maintenance Engineer",
        "Maintenance Manager",
        "Administrator",
        "Procurement Reviewer",
        "Production Supervisor",
    }:
        raise PermissionError
    machine(i.machine)
    source, func = TOOLS[name]
    return Result(
        source=source, evidence=RunnableLambda(func, name=name).invoke(i)
    ).model_dump(mode="json")


def collect(s):
    pool = ThreadPoolExecutor(max_workers=6)
    work = {}
    results = s.get("results", {}).copy()
    for name in s["picks"]:
        log(s["id"], name, "Running")
        work[pool.submit(execute, name, Input.model_validate(s["args"]))] = name
    started = monotonic()
    deadlines = {
        job: started + (240 if name == "retrieve_technical_documents" else 45)
        for job, name in work.items()
    }
    errors = []
    while deadlines:
        done, pending = wait(
            deadlines,
            timeout=max(0, min(deadlines.values()) - monotonic()),
            return_when=FIRST_COMPLETED,
        )
        expired = {job for job in pending if deadlines[job] <= monotonic()}
        for job in done | expired:
            deadlines.pop(job)
            name = work[job]
            if job in expired or job.exception():
                errors.append(name)
                log(s["id"], name, "Timeout" if job in expired else "Error")
            else:
                results[name] = job.result()
                log(s["id"], name, "Complete", results[name])
    pool.shutdown(wait=False, cancel_futures=True)
    return dict(results=results, errors=errors)


def retry(s):
    log(s["id"], "replan", "Retrying unavailable evidence", s["errors"])
    return dict(retry=True, picks=s["errors"])


def finish(s):
    i = Input.model_validate(s["args"])
    r = machine(i.machine)
    data = s["results"]

    def ev(n):
        return data.get(names[n], {}).get("evidence")

    focus = [
        x["equipment_id"]
        for x in scope_rows(i)
        if x["risk"] == "High" or x["health"] != "Stable"
    ]
    answer = []
    if i.scope != "machine":
        answer.append("Review queue: " + (", ".join(focus) or "None flagged"))
    else:
        answer.append(f"{i.machine} · {r['risk']} priority. {r['factors']}.")
    if ev(1) and i.scope == "machine":
        for key in ["Temperature (degC)", "Vibration (mm/s)"]:
            answer.append(
                f"Seven-day daily means · {key}: {ev(1)[0].get(key)} → {ev(1)[-1].get(key)}."
            )
    if ev(4):
        answer.append(ev(4)["manual"] + ".")
    if ev(3) is not None:
        answer.append(f"{len(ev(3))} recurring machine/cause pairs.")
    if ev(6) and i.scope == "machine":
        answer.append(
            f"{sum(x['available']<=x['reorder_level'] for x in ev(6))} compatible stock records at or below reorder across plants."
        )
    if ev(7) is not None and i.scope == "machine":
        answer.append("Provisional candidate: " + resources(i)["candidate"] + ".")
    if ev(8) and "total_inr" in ev(8):
        answer.append("Proposed spend INR " + str(ev(8)["total_inr"]) + ".")
    if i.scope != "machine" and ev(10):
        answer.extend(f"{x['label']} downtime {x['value']} h." for x in ev(10))
    causes = recurring(m=i.machine) if i.scope == "machine" else []
    explanation = None
    if s["mode"] == "Gemini + rules" and gemini.enabled() and not s["errors"]:
        log(s["id"], "Gemini explanation", "Running")
        try:
            facts = [
                line for line in answer if not line.startswith("Provisional candidate")
            ]
            if i.scope == "machine":
                facts.append(
                    f"Historical downtime {r['downtime_hours']} hours. Estimated work cost INR {r['cost_inr']}."
                )
            explanation = gemini.explain(i.question, facts)
            log(s["id"], "Gemini explanation", "Complete")
        except Exception as error:
            log(s["id"], "Gemini explanation", gemini.unavailable(error))
    report = dict(
        explanation=explanation,
        reference_machine=i.machine,
        summary=" ".join(answer),
        scope=i.scope,
        plant=i.plant or "All",
        mode=s["mode"],
        confirmed=r,
        possible_explanations=(
            "Historical leads only: " + ", ".join(x["cause"] for x in causes)
            if causes
            else "No repeated cause established"
        )
        + ". No confirmed diagnosis.",
        data_reliability=ev(11),
        risk_factors=r["factors"],
        historical_downtime_hours=r["downtime_hours"],
        historical_estimate_hours_per_breakdown=r["mean_breakdown_hours"],
        maintenance_history=ev(2),
        estimated_cost_inr=r["cost_inr"],
        resource_availability=resources(i),
        recommendation=(
            "Prioritise engineering inspection."
            if r["risk"] == "High"
            else "Review sensor quality and scheduled maintenance with engineering."
        ),
        unresolved="Verify documentation, staffing, parts, tooling, future production and funding before planning. No operational authorisation.",
        missing_tools=s["errors"],
        evidence=data,
        parent=i.parent,
    )
    with store() as c:
        c.execute(
            "update runs set state='Draft',report=? where id=?",
            (json.dumps(report), s["id"]),
        )
    return {}


graph = StateGraph(State)
for f in [choose, collect, retry, finish]:
    graph.add_node(f.__name__, f)
graph.add_edge(START, "choose")
graph.add_edge("choose", "collect")
graph.add_conditional_edges(
    "collect", lambda s: "retry" if s["errors"] and not s.get("retry") else "finish"
)
graph.add_edge("retry", "collect")
graph.add_edge("finish", END)


def launch(id, i=None):
    try:
        initial = dict(id=id, args=i.model_dump()) if i else None
        try:
            from langgraph.checkpoint.sqlite import SqliteSaver
        except ImportError:
            if not initial:
                raise
            log(id, "checkpoint", "Adapter unavailable · report persistence only")
            graph.compile().invoke(initial)
            return
        with SqliteSaver.from_conn_string(
            str(storage.PATH) + ".checkpoints.db"
        ) as checkpointer:
            agent = graph.compile(checkpointer=checkpointer)
            config = {"configurable": {"thread_id": id}, "recursion_limit": 12}
            if not initial and not agent.get_state(config).next:
                raise ValueError("No resumable checkpoint")
            agent.invoke(initial, config)
    except Exception as e:
        log(id, "workflow", type(e).__name__)
        with store() as c:
            c.execute("update runs set state='Failed' where id=?", (id,))


router = APIRouter(prefix="/api")


def recover():
    for r in fetch("select id,version from runs where state='Running'"):
        if r["version"] == version():
            launch(r["id"])
        else:
            with store() as c:
                c.execute("update runs set state='Expired' where id=?", (r["id"],))


@router.post("/investigations", status_code=202)
def investigate(body: Request, tasks: BackgroundTasks, user=Depends(actor)):
    if user[0] == "Viewer":
        raise HTTPException(403, "Set a role key in Settings")
    q = body.question
    if plan(dict(question=q, model=False))["mode"] == "Restricted" or re.search(
        "authori[sz]e operation|disable safety|continue running", q, re.I
    ):
        raise HTTPException(
            422,
            "No control or operating clearance. Refer to authorised engineering staff.",
        )
    parent = runrow(body.parent) if body.parent else None
    match = re.search(r"\bm\d{3}\b", q, re.I)
    m = match[0].upper() if match else body.machine
    machine(m)
    p = re.search(r"plant\s+([abc])\b", q, re.I)
    cap = re.search(r"(?:₹|inr|within|budget of)\s*([\d,]+)", q, re.I)
    amount = int(cap[1].replace(",", "") or 0) if cap else None
    scope = (
        "plant"
        if p
        else (
            "fleet"
            if amount is not None
            or re.search("machines|plants|fleet|attention|across", q, re.I)
            else "machine"
        )
    )
    previous = json.loads(parent["report"]) if parent else {}
    if (
        parent
        and not match
        and scope == "machine"
        and re.search("also|their|those|them|same|what about", q, re.I)
    ):
        scope = previous.get("scope", "machine")
    plant = (
        "P" + p[1].upper()
        if p
        else previous.get("plant", "") if scope == "plant" else ""
    )
    if scope == "plant" and machine(m)["facility_id"] != plant:
        m = select(fleet(), plant)[0]["equipment_id"]
    i = Input(
        machine=m,
        question=q,
        parent=body.parent,
        role=user[0],
        plant=plant,
        scope=scope,
        cap=amount,
    )
    id = uuid4().hex[:12]
    with store() as c:
        c.execute(
            "insert into runs values(?,?,?,'Running','{}',?,?)",
            (id, m, q, now(), version()),
        )
    tasks.add_task(launch, id, i)
    return dict(id=id)


@router.get("/investigations/{id}")
def investigation(id: str):
    from ..api.review import expire

    expire()
    r = runrow(id)
    return {**{k: v for k, v in r.items() if k != "report"}, **json.loads(r["report"])}


@router.get("/investigations/{id}/events")
def events(id: str):
    return fetch("select tool,status,created from events where id=? order by rowid", id)


@router.get("/reports")
def reports():
    from ..api.review import expire

    expire()
    return [
        dict(
            id=r["id"],
            machine=r["machine"],
            question=r["question"],
            created=r["created"],
            state=r["state"],
            summary=json.loads(r["report"]).get("summary", ""),
        )
        for r in fetch("select * from runs order by created desc")
    ]
