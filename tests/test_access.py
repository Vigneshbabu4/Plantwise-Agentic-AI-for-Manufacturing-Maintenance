from fastapi.testclient import TestClient
import pytest
from backend.app.main import app


@pytest.mark.parametrize(
    "role,home,ok,blocked",
    [
        ("Administrator", "dashboard", "updates", None),
        ("Plant Manager", "plants", "approvals", "updates"),
        ("Maintenance Engineer", "investigate", "finance", "updates"),
        ("Technician", "tasks", "auth/tasks", "inventory"),
        ("Production Manager", "production", "inventory", "finance"),
    ],
)
def test_roles(role, home, ok, blocked, monkeypatch):
    monkeypatch.setenv("PW_REQUIRE_ROLE_KEYS", "0")
    c = TestClient(app)
    assert c.get("/api/snapshot").status_code == 200
    assert c.get("/api/machines").status_code == 401
    assert c.post("/api/auth/login", json={"role": "Fake"}).status_code == 422
    user = c.post("/api/auth/login", json={"role": role, "technician": "T001"}).json()
    assert user["home"] == home and home in user["pages"]
    r = c.get("/api/" + ok)
    assert r.status_code == 200
    if role == "Technician":
        assert all(x["technician_id"] == "T001" for x in r.json())
    if blocked:
        assert c.get("/api/" + blocked).status_code == 403
    c.post("/api/auth/logout")
    assert c.get("/api/" + ok).status_code == 401


def test_key_mode(monkeypatch):
    monkeypatch.setenv("PW_REQUIRE_ROLE_KEYS", "1")
    monkeypatch.setenv("PW_ADMINISTRATOR", "local-test")
    c = TestClient(app)
    assert c.post("/api/auth/login", json={"role": "Administrator"}).status_code == 403
    assert (
        c.post(
            "/api/auth/login", json={"role": "Administrator", "key": "local-test"}
        ).status_code
        == 200
    )
    assert c.get("/api/updates").status_code == 200
