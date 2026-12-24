import io, zipfile
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.services import data as d
from backend.app.core import state
from backend.app.api import updates, review, routes


def test_release(monkeypatch, tmp_path):
    monkeypatch.setenv("PW_REQUIRE_ROLE_KEYS", "0")
    monkeypatch.setenv("USE_GEMINI", "0")
    monkeypatch.setattr(d, "working_path", tmp_path / "release.db")
    monkeypatch.setattr(state, "PATH", tmp_path / "work.db")
    with state.store() as db:
        db.execute("create table runs(id text, version text, state text)")
        db.execute("create table docs(id text, metadata text)")
    c = TestClient(app)
    files = {k: ",".join(cols) + "\n" for k, cols in updates.schema.items()}
    files[
        "sensor_observations"
    ] += "R_NEW,M001,S000,2027-01-30T15:00:00+05:30,Temperature,180,degC,Valid"
    files[
        "sensor_observations"
    ] += "\nRV_NEW,M001,S001,2027-01-30T15:00:00+05:30,Vibration,26,mm/s,Valid"
    files["equipment_master"] += "M031,PA,Motor,MX200,Test,2027-01-01,High,Idle"

    def send(confirm="", archive=False):
        data = [("files", (k + ".csv", v)) for k, v in files.items()]
        if archive:
            buf = io.BytesIO()
            with zipfile.ZipFile(buf, "w") as z:
                for k, v in files.items():
                    z.writestr(k + ".csv", v)
            data = [("files", ("files.zip", buf.getvalue()))]
        return c.post(
            "/api/updates/monthly/release",
            files=data,
            data=dict(month="2027-01", confirm=confirm),
        )

    try:
        c.post("/api/auth/login", json=dict(role="Maintenance Engineer"))
        assert send().status_code == 403
        assert (
            c.post(
                "/api/live/preview",
                files={"file": ("x.csv", "test")},
                data=dict(kind="Reading", plant="PA"),
            ).status_code
            == 403
        )
        c.post("/api/auth/login", json=dict(role="Administrator"))
        saved = files.pop("inventory")
        assert send().status_code == 422
        files["inventory"] = saved
        report = send(archive=True)
        assert report.is_success, report.text
        assert not d.working_path.exists()
        assert send("stale").status_code == 422
        result = send(report.json()["token"])
        assert result.is_success, result.text
        assert d.LAST == "2027-01-30" and d.machine("M031")["status"] == "Idle"
        assert send().status_code == 422
        plan = c.post("/api/chat", json={"text": "Plan upcoming maintenance"}).json()
        assert plan["as_of"] == "2027-01-30"
        assert any(
            r["machine"] == "M001" and "Temperature 180" in r["evidence"]
            for r in plan["plan"]
        )
        assert c.get("/api/chat/reminders").is_success
        assert d.baseline.cache_info().currsize > 0
        from backend.app.services import gemini

        monkeypatch.setattr(gemini, "enabled", lambda: True)

        def pick(instruction, body, schema):
            return [
                dict(machine=x["machine"], action=x["choices"][-1])
                for x in body["records"]
            ]

        monkeypatch.setattr(gemini, "generate", pick)
        response = c.post("/api/chat", json={"text": "Plan M001 next week"}).json()
        assert response["plan"][0]["agent"] and response["until"] == "2027-02-06"
        monkeypatch.setattr(
            gemini, "generate", lambda *a: [dict(machine="M001", action="Approve work")]
        )
        guarded = c.post("/api/chat", json={"text": "Plan M001"}).json()["plan"][0]
        assert not guarded.get("agent") and guarded["action"] != "Approve work"
        assert c.get("/api/dashboard/summary").is_success
    finally:
        d.db.dispose()
        monkeypatch.undo()
        d.refresh()
        review.snapshot.cache_clear()
        routes.quality.cache_clear()
