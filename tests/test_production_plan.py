from datetime import date,timedelta
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.core import state
from backend.app.services import data as d

def test_planning(tmp_path,monkeypatch):
    monkeypatch.setattr(state,"PATH",tmp_path/"test.db")
    monkeypatch.setenv("PW_REQUIRE_ROLE_KEYS","0")
    monkeypatch.setenv("USE_GEMINI","0")
    c=TestClient(app)
    url="/api/production/plans"
    def login(role):
        assert c.post("/api/auth/login",json=dict(role=role)).is_success
    login("Maintenance Engineer")
    day=str(date.fromisoformat(d.LAST)+timedelta(days=1))
    def draft(n):
        resp=c.post(url,json=dict(kind="CNC",goal="urgent order",units=n,start=day,end=day))
        assert resp.is_success,resp.text
        return resp.json()
    def approve(p):
        return c.post(url+"/"+str(p["id"])+"/approve")
    a=draft(40)
    assert a["status"]=="Pending",a
    assert sum(x["units"] for x in a["slots"])==40
    assert all(x["risk"]!="High" for x in a["slots"])
    assert approve(a).status_code==403
    b=draft(40)
    login("Plant Manager")
    assert approve(draft(1000000)).status_code==409
    assert approve(a).json()["status"]=="Approved"
    assert approve(a).status_code==409
    assert approve(b).status_code==409
    assert c.post(url+"/"+str(a["id"])+"/cancel").is_success
    assert approve(b).is_success
    login("Production Manager")
    assert any(x["status"]=="Approved" for x in c.get(url).json()["records"])
