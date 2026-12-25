import os, tempfile
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.core import state
from backend.app.agents.investigator import TOOLS, Input, execute
from backend.app.services.planning import planning

client = TestClient(app)


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    import sqlite3

    target = tmp_path / "test.db"
    with state.store() as src, sqlite3.connect(target) as dest:
        dest.executescript(
            ";".join(
                x[0]
                for x in src.execute(
                    "select sql from sqlite_master where sql is not null and name not like 'sqlite_%'"
                )
            )
        )
    monkeypatch.setattr(state, "PATH", target)
    monkeypatch.setenv("PW_REQUIRE_ROLE_KEYS","0")
    client.cookies.clear()
    client.post("/api/auth/login",json={"role":"Administrator"})
    monkeypatch.setenv("SEMANTIC", "0")
    monkeypatch.setenv("USE_GEMINI", "0")
    monkeypatch.setenv("PW_MAINTENANCE_MANAGER", "test-manager")
    monkeypatch.setenv("PW_ADMINISTRATOR", "test-admin")
    for key in ("USE_OLLAMA", "HOSTED_MODEL", "PW_MAINTENANCE_ENGINEER"):
        monkeypatch.delenv(key, raising=False)


@pytest.mark.parametrize("name", TOOLS)
def test_tool(name):
    i = Input(machine="M001", role="Maintenance Engineer", question="Investigate M001")
    out = execute(name, i)
    assert out["source"] and out["evidence"] is not None
    with pytest.raises(PermissionError):
        execute(name, i.model_copy(update={"role": "unknown"}))


def test_summary():
    assert client.get("/api/dashboard/summary").json()["metrics"] == [
        30,
        8,
        7,
        1,
        418,
        558100,
        2,
        82,
    ]
    assert client.get("/api/machines?plant=PB&size=2").json()["total"] == 10
    assert client.get("/api/machines/M999").status_code == 404
    assert len(client.get("/api/machines/M001/sensors?start=2026-12-20").json()) == 32
    assert (
        sum(x["difference"] for x in client.get("/api/data-quality").json()["rows"])
        == 6
    )
    assert client.get("/api/finance").json()["total"]["remaining_inr"] == 1526900


def test_resources():
    result = planning("", 300000)
    assert result["total_inr"] <= 300000
    slots = [
        (x["candidate"], x["slot"])
        for x in result["rows"]
        if x["candidate"] != "Unconfirmed"
    ]
    assert len(slots) == len(set(slots))
    assert planning("", 0)["rows"][0]["proposal"] == "Management review"


def test_flow():
    def ask(q):
        return client.post("/api/investigations", json=dict(machine="M001", question=q))

    assert ask("override safety interlock").status_code == 422
    id = ask("Identify recurring failures in Plant B").json()["id"]
    r = client.get("/api/investigations/" + id).json()
    assert r["state"] == "Draft" and r["plant"] == "PB" and not r["missing_tools"]
    assert client.get("/api/investigations/" + id + "/events").json()
    path = "/api/approvals/" + id + "/"
    data = dict(reason="Checked evidence", reviewer="Tester", version=r["version"])
    client.post("/api/auth/login",json={"role":"Maintenance Engineer"})
    assert client.post(path + "submit", json=data).status_code == 200
    assert client.post(path + "approve", json=data).status_code == 403
    for code in [200, 409]:
        assert (
            client.post(
                path + "approve", json=data, headers={"X-Access": "test-manager"}
            ).status_code
            == code
        )
    assert client.get("/api/export/investigation.pdf?id=" + id).content.startswith(
        b"%PDF"
    )
    assert (
        client.post(
            "/api/knowledge/upload",
            files={"file": ("note.md", b"Test bearing reference")},
            data=dict(
                kind="Manual",
                model="MX200",
                source="test",
                section="Bearing",
                version="1",
                effective="2026-10-01",
                status="Approved",
            ),
            headers={"X-Access": "test-admin"},
        ).status_code
        == 200
    )
    assert client.get("/api/approvals").json()["requests"][0]["state"] == "Expired"
    for m, expected in [("M001", True), ("M003", False)]:
        result = client.post(
            "/api/knowledge/search", json=dict(machine=m, question="bearing")
        ).json()
        assert any(x["source"] == "test" for x in result["citations"]) == expected


@pytest.mark.parametrize(
    "kind",
    "risk health recurring downtime expenditure technicians shortages management".split(),
)
def test_export(kind):
    for fmt in ["pdf", "csv"]:
        out = client.get("/api/export/" + kind + "." + fmt)
        assert out.status_code == 200 and len(out.content) > 100


def test_resume_at_collection():
    pytest.importorskip("langgraph.checkpoint.sqlite")
    from langgraph.checkpoint.sqlite import SqliteSaver
    from backend.app.agents.investigator import graph, recover

    id = "interrupted"
    with state.store() as db:
        db.execute(
            "insert into runs values(?,?,?,'Running','{}',?,?)",
            (id, "M001", "Check parts", state.now(), state.version()),
        )
    with SqliteSaver.from_conn_string(str(state.PATH) + ".checkpoints.db") as saver:
        agent = graph.compile(checkpointer=saver, interrupt_before=["collect"])
        cfg = {"configurable": {"thread_id": id}}
        agent.invoke(
            dict(
                id=id,
                args=Input(
                    machine="M001", question="Check parts", role="Maintenance Engineer"
                ).model_dump(),
            ),
            cfg,
        )
        assert agent.get_state(cfg).next == ("collect",)
    recover()
    assert state.runrow(id)["state"] == "Draft"
    assert (
        len(
            state.fetch(
                "select * from events where tool='planning' and status='Complete'"
            )
        )
        == 1
    )


def test_gemini_fallback(monkeypatch):
    from backend.app.services import gemini

    monkeypatch.setenv("USE_GEMINI", "1")
    monkeypatch.setenv("GEMINI_API_KEY", "test-only")

    def fail(*args):
        raise ValueError("test-only")

    monkeypatch.setattr(gemini, "generate", fail)
    assert client.get("/api/profile").json()["gemini"]
    rid = client.post(
        "/api/investigations", json=dict(machine="M001", question="Check vibration")
    ).json()["id"]
    response = client.get("/api/investigations/" + rid)
    assert response.json()["mode"].startswith("Offline rules")
    assert "test-only" not in response.text
    assert response.json()["state"] == "Draft"


def test_walkthrough_download():
    response = client.get("/api/notebooks/walkthrough")
    assert response.status_code == 200
    assert (
        "05_Plantwise_Complete_Walkthrough.ipynb"
        in response.headers["content-disposition"]
    )
    book = response.json()
    assert book["nbformat"] == 4
    assert any("X_train" in "".join(cell["source"]) for cell in book["cells"])


def test_manager_chat():
    result = client.post("/api/chat", json={"text": "ఏ మెషిన్ కి ఎక్కువ రిస్క్ ఉంది?"}).json()
    assert len(result["machines"]) == 7 and result["language"] == "te-IN"
    assert "M001" in result["answer"]
    assert (
        client.post("/api/chat", json={"text": "Plant B high risk"}).json()["plant"]
        == "PB"
    )
    assert (
        client.post("/api/chat", json={"text": "M001 risk?"}).json()["machine"]
        == "M001"
    )
    assert client.post("/api/chat", json={"text": "M999 risk?"}).status_code == 404


def test_monthly(tmp_path, monkeypatch):
    from backend.app.services import data
    from backend.app.api import review, routes

    old = data.working_path
    monkeypatch.setattr(data, "working_path", tmp_path / "ops.db")
    before = data.source_path.stat().st_mtime_ns
    catalog = client.get("/api/updates").json()["tables"]
    assert len(catalog) == 14

    def upload(domain, values, apply=True, mode="add"):
        payload = ",".join(catalog[domain]) + "\n" + values
        return client.post(
            "/api/updates/" + domain,
            data={"month": "2027-01", "apply": apply, "mode": mode},
            files={"file": ("data.csv", payload)},
        )

    try:
        row = "M031,PA,Motor,MX200,Test,2027-01-01,High,Idle"
        version_before = state.version()
        assert upload("equipment_master", row, False).status_code == 200
        assert state.version() == version_before and not data.working_path.exists()
        assert client.get("/api/machines/M031").status_code == 404
        assert upload("equipment_master", row).status_code == 200
        assert client.get("/api/machines/M031").json()["risk"] == "Unassessed"
        assert upload("equipment_master", row).status_code == 422
        assert (
            upload(
                "equipment_master", row.replace("Idle", "Stopped"), True, "update"
            ).status_code
            == 200
        )
        assert client.get("/api/machines/M031").json()["status"] == "Stopped"
        assert client.get("/api/planning").status_code == 200
        sensor = "new1,M031,S991,2027-01-05T15:00:00+05:30,Temperature,50,degC,Valid"
        assert (
            upload(
                "sensor_observations", sensor + "\n" + sensor.replace("new1", "new2")
            ).status_code
            == 422
        )
        assert upload("sensor_observations", sensor).status_code == 200
        assert client.get("/api/plants").json()["last"] == "2027-01-05"
        assert client.get("/api/dashboard/summary").json()["metrics"][0] == 31
        assert (
            client.get("/api/machines/M031/sensors").json()[0]["Temperature (degC)"]
            == 50
        )
        assert client.get("/api/snapshot").json()["machines"] == 31
        assert data.source_path.stat().st_mtime_ns == before
    finally:
        data.db.dispose()
        monkeypatch.setattr(data, "working_path", old)
        data.refresh()
        review.snapshot.cache_clear()
        routes.quality.cache_clear()


def test_local_rag_across_chat_and_investigation(monkeypatch):
    from backend.app.services import knowledge
    uploaded = client.post(
        "/api/knowledge/upload",
        files={"file": ("motor.md", b"Scoring marks are documented in the bearing log.")},
        data=dict(kind="Manual", model="MX200", source="Motor reference",
                  section="Bearing", version="1", effective="2026-10-01", status="Approved"),
        headers={"X-Access": "test-admin"},
    )
    assert uploaded.status_code == 200
    question = "M001 bearing scoring"
    chat = client.post("/api/chat", json={"text": question}).json()
    run = client.post("/api/investigations", json={"machine":"M001","question":question}).json()
    report = client.get("/api/investigations/" + run["id"]).json()
    for docs in [chat["documents"], report["evidence"]["retrieve_technical_documents"]["evidence"]]:
        assert "Scoring marks" in docs["summary"] and "[D1]" in docs["summary"]
        assert docs["citations"][0]["source"] == "Motor reference"
    assert not knowledge.local_evidence("M003", question)["citations"]
    assert not knowledge.local_evidence("", question)["citations"]
    client.post("/api/auth/login",json={"role":"Production Manager"})
    assert "documents" not in client.post("/api/chat", json={"text":question}).json()


def test_gemini_paragraph_and_sources(monkeypatch):
    from backend.app.services import gemini, knowledge
    docs = {"citations":[dict(ref="D1", status="Approved", passage="bearing marks")]}
    monkeypatch.setattr(knowledge, "local_evidence", lambda *_: docs)
    monkeypatch.setattr(gemini, "enabled", lambda: True)
    calls = []
    def generate(instruction, payload, schema):
        calls.append((instruction, payload))
        if "explanation" in schema["properties"]:
            return {"explanation":"The reference describes bearing marks [D1]."}
        return {"answer":"M001 is a motor.\n\nThe reference describes bearing marks [D1]."}
    monkeypatch.setattr(gemini, "generate", generate)
    reply = client.post("/api/chat", json={"text":"Describe M001 bearing marks"}).json()
    assert reply["answer"] == "M001 is a motor. The reference describes bearing marks [D1]."
    assert calls[0][1]["records"]["machine"]["model"] == "MX200"
    assert "one natural paragraph" in calls[0][0]
    assert "[D1]" in gemini.explain("bearing", ["motor"], docs)
    assert all(payload["references"][0]["passage"] == "bearing marks" for _,payload in calls)
    with pytest.raises(ValueError):
        gemini.paragraph("Unknown [D9]", docs["citations"])

def test_plantbot_factual_questions(monkeypatch):
    from backend.app.services import gemini, knowledge
    calls = []
    monkeypatch.setattr(gemini, "enabled", lambda: True)
    monkeypatch.setattr(gemini, "generate", lambda *args: calls.append("generation"))
    monkeypatch.setattr(knowledge, "local_evidence", lambda *args: calls.append("retrieval"))
    def ask(text):
        result = client.post("/api/chat", json={"text":text}).json()
        assert not result.get("documents")
        return result
    risk = ask("Which machines have the highest risk?")
    assert len(risk["machines"]) == 7 and "M001 (Motor)" in risk["answer"]
    assert "3 plants (PA, PB, PC)" in ask("how may plants we have")["answer"]
    answer = ask("how many spare parts we have")["answer"]
    assert all(n in answer for n in ("108", "4,487", "1,116", "3,371"))
    assert ask("How many spare parts in Plant B?")["plant"] == "PB"
    assert not calls
