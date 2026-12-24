from fastapi.testclient import TestClient
import pytest
from backend.app.main import app
from backend.app.core import state, accounts
from backend.app.core.access import ADMIN, MANAGER, TECH, STOCK, FIN, PROD, ENGINEER


@pytest.fixture(autouse=True)
def isolate(tmp_path, monkeypatch):
    monkeypatch.setattr(state, "PATH", tmp_path / "sandbox.db")
    monkeypatch.setenv("PW_REQUIRE_ROLE_KEYS", "0")
    monkeypatch.setenv("USE_GEMINI", "0")


def login(role, tech="T001"):
    c = TestClient(app)
    assert c.post("/api/auth/login", json=dict(role=role, technician=tech)).is_success
    return c


def post(c, kind, record):
    return c.post(
        "/api/live/submit", json=dict(kind=kind, plant="PA", records=[record])
    )


def test_cycle():
    eng, stock, finance, production, mgr, tech, admin = map(
        login, [ENGINEER, PROD, ENGINEER, PROD, MANAGER, TECH, ADMIN]
    )

    def view(c):
        return c.get("/api/live?plant=PA").json()

    budget = view(mgr)["totals"][0]["available_inr"]
    assert post(tech, "Stock", dict(part="SP001", available=3)).status_code == 403
    assert post(stock, "Stock", dict(part="SP001", available=3)).is_success
    assert (
        post(
            eng, "Reading", dict(machine="M001", temperature_c=140, vibration_mm_s=22)
        ).json()[0]["risk"]
        == "High"
    )
    chat = mgr.post("/api/chat", json={"text": "తాజా రిస్క్ ఏ యంత్రానికి ఉంది?"}).json()
    assert "M001" in chat["answer"] and chat["language"] == "te-IN"
    repair = dict(
        machine="M001",
        problem="noise",
        repair="inspect",
        estimate_inr=500,
        priority="High",
        part="SP001",
        quantity=1,
        downtime_hours=2,
    )
    job = post(eng, "Repair", repair).json()[0]

    def action(c, a, code=200, photo="", **fields):
        nonlocal job
        r = c.post(
            "/api/live/items/" + str(job["id"]),
            json=dict(
                version=job["version"],
                action=a,
                photo=photo,
                fields=fields,
                note="Checked",
            ),
        )
        assert r.status_code == code, r.text
        if code == 200:
            job = r.json()

    action(mgr, "Approve", 403)
    action(stock, "Parts confirmed")
    action(finance, "Budget cleared", 403)
    action(production, "Downtime scheduled")
    action(mgr, "Approve")
    action(eng, "Assign", technician="T001")
    action(login(TECH, "T002"), "Start", 404)
    active = mgr.get("/api/chat/reminders").json()["plan"]
    assert any(
        x["machine"] == "M001" and x["active"] and x["approval"] == "Assigned"
        for x in active
    )
    action(tech, "Start")
    values = dict(temperature_c=52, vibration_mm_s=3)
    import io, base64
    from PIL import Image

    photo = io.BytesIO()
    Image.new("RGB", (20, 20)).save(photo, "PNG")
    action(
        tech,
        "Complete",
        hours=2,
        actual_inr=450,
        used=1,
        photo=base64.b64encode(photo.getvalue()).decode(),
        **values,
    )
    url = f"/api/live/items/{job['id']}/photo/{job['photos'][0]}"
    assert eng.get(url).headers["content-type"] == "image/jpeg"
    assert login(TECH, "T002").get(url).status_code == 404
    action(tech, "Verify", 403, **values)
    action(eng, "Verify", temperature_c=145, vibration_mm_s=23)
    assert job["status"] == "Assigned"
    action(tech, "Start")
    action(tech, "Complete", hours=2, actual_inr=450, used=1, **values)
    action(eng, "Verify", **values)
    assert job["status"] == "Verified", job
    assert view(mgr)["totals"][0]["available_inr"] == budget - 450
    assert view(stock)["parts"]["PA"]["SP001"] == 2
    assert post(
        admin, "Budget increase", dict(amount_inr=100, description="top up")
    ).is_success
    assert not view(admin)["jobs"][0]["actions"]


def test_upload():
    c = login(ADMIN)
    fields = dict(kind="Production", plant="PA")

    def preview(rows):
        return c.post(
            "/api/live/preview",
            data=fields,
            files={"file": ("data.csv", "machine,units,downtime_hours,shift\n" + rows)},
        )

    assert preview("M001,1,0,A\nBAD,3,0,B").status_code == 422
    rows = preview("M001,2,1,A").json()
    assert not c.get("/api/live").json()["items"]
    body = dict(**fields, records=rows, source="Upload")
    assert c.post("/api/live/submit", json=body).is_success
    assert c.post("/api/live/submit", json=body).status_code == 422


def test_employee():
    c = login(ADMIN)
    password = "example-only-123"
    accounts.create("boss", password, ADMIN, "", first=True)
    assert c.get("/api/live").status_code == 401
    assert c.post(
        "/api/auth/login", json=dict(role=ADMIN, employee="boss", key=password)
    ).is_success
    assert c.post(
        "/api/live/employees",
        json=dict(employee="prod", role=PROD, plant="PB", password=password),
    ).is_success
    assert (
        c.post(
            "/api/auth/login", json=dict(employee="prod", role=ADMIN, key=password)
        ).status_code
        == 403
    )
    assert c.post(
        "/api/auth/login", json=dict(employee="prod", role=PROD, key=password)
    ).is_success
    assert (
        post(
            c, "Production", dict(machine="M001", units=1, downtime_hours=0, shift="A")
        ).status_code
        == 403
    )
    assert c.get("/api/live").json()["plants"] == ["PB"]


def test_excel_preview():
    import io, openpyxl

    wb = openpyxl.Workbook()
    wb.active.append(["machine", "temperature_c", "vibration_mm_s"])
    wb.active.append(["M001", 62, 4])
    stream = io.BytesIO()
    wb.save(stream)
    c = login(ADMIN)
    result = c.post(
        "/api/live/preview",
        data=dict(kind="Reading", plant="PA"),
        files={"file": ("readings.xlsx", stream.getvalue())},
    )
    assert result.json() == [dict(machine="M001", temperature_c=62, vibration_mm_s=4)]
    assert not c.get("/api/live").json()["items"]


def test_purchase_and_budget():
    stock, finance, manager = map(login, [PROD, ENGINEER, MANAGER])

    def overview():
        return manager.get("/api/live?plant=PA").json()

    before = overview()["totals"][0]["available_inr"]

    def decide(c, job, a):
        result = c.post(
            "/api/live/items/" + str(job["id"]),
            json=dict(action=a, version=job["version"], note="Reviewed"),
        )
        assert result.is_success, result.text
        return result.json()

    job = post(
        finance, "Budget increase", dict(amount_inr=800, description="Extra parts")
    ).json()[0]
    job = decide(manager, job, "Clarify")
    job = decide(finance, job, "Resubmit")
    decide(manager, job, "Approve")
    job = post(
        stock,
        "Purchase",
        dict(part="SP001", quantity=2, amount_inr=600, supplier="Example"),
    ).json()[0]
    job = decide(finance, job, "Budget cleared")
    job = decide(manager, job, "Approve")
    decide(stock, job, "Receive")
    assert overview()["parts"]["PA"]["SP001"] == 2
    assert overview()["totals"][0]["available_inr"] == before + 200
