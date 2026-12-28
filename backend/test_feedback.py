"""
Tests for complaints & feedback (backend/feedback_api.py).
Run from the project root:  python -m pytest backend/test_feedback.py -q
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import os, tempfile  # noqa: E401,E402
os.environ["DATABASE_URL"] = f"sqlite:///{(Path(tempfile.mkdtemp()) / 'test.db').as_posix()}"  # never the real DB
from fastapi.testclient import TestClient  # noqa: E402
from backend.main import app  # noqa: E402
import feedback_api  # noqa: E402
import mailer  # noqa: E402

client = TestClient(app)
import uuid  # noqa: E402
_U = uuid.uuid4().hex[:8]
ADMIN, STUDENT = f"boss.{_U}@example.com", f"student.{_U}@example.com"   # unique: test files share one test DB


def _login(monkeypatch, email, codes):
    monkeypatch.setattr(mailer, "send_code", lambda e, code, purpose, minutes: codes.__setitem__((e, purpose), code))
    res = client.post("/auth/signup", json={"email": email, "password": "Secret#123", "name": "Ali Test"})
    assert res.status_code == 200, (res.status_code, res.text)
    reg = res.json()
    client.post("/auth/verify-email", json={"email": reg["email"], "code": codes[(reg["email"], "verify")]})
    return {"Authorization": "Bearer " + client.post("/auth/login", json={"email": email, "password": "Secret#123"}).json()["token"]}


def test_full_flow(monkeypatch):
    sent, codes = [], {}
    monkeypatch.setattr(mailer, "send_notice", lambda email, subject, body: sent.append((email, subject, body)))
    monkeypatch.setenv("EDUPATH_ADMIN_EMAILS", f"{ADMIN},second.admin@example.com")
    feedback_api._sent.clear()
    me, boss = _login(monkeypatch, STUDENT, codes), _login(monkeypatch, ADMIN, codes)

    # a logged-in student: name and email come from the account
    r = client.post("/feedback", headers=me, json={"kind": "complaint", "topic": "programs", "message": "The programs page did not load for me."})
    assert r.status_code == 200 and r.json()["status"] == "new"
    fid = r.json()["id"]
    to = sorted(e for e, _, _ in sent)
    assert to == sorted([ADMIN, "second.admin@example.com", STUDENT])          # both admins + a copy to the student
    admin_mail = next(b for e, _, b in sent if e == ADMIN)
    assert "Ali Test" in admin_mail and STUDENT in admin_mail and "programs page" in admin_mail

    # only admins can see the inbox
    assert client.get("/admin/feedback").status_code == 401
    assert client.get("/admin/feedback", headers=me).status_code == 403
    inbox = client.get("/admin/feedback", headers=boss).json()
    item = next(x for x in inbox["items"] if x["id"] == fid)
    assert item["name"] == "Ali Test" and item["email"] == STUDENT and inbox["counts"]["new"] >= 1

    # admin replies -> resolved, emailed to the student, visible on their Feedback page
    sent.clear()
    r = client.patch(f"/admin/feedback/{fid}", headers=boss, json={"reply": "Fixed now, please try again."})
    assert r.status_code == 200 and r.json()["status"] == "resolved" and r.json()["replied_by"] == ADMIN
    assert sent and sent[0][0] == STUDENT and "Fixed now" in sent[0][2]
    mine = client.get("/me/feedback", headers=me).json()
    assert mine[0]["id"] == fid and mine[0]["reply"] == "Fixed now, please try again." and "email" not in mine[0]

    # status-only change; students cannot change anything
    assert client.patch(f"/admin/feedback/{fid}", headers=boss, json={"status": "in_progress"}).json()["status"] == "in_progress"
    assert client.patch(f"/admin/feedback/{fid}", headers=me, json={"status": "resolved"}).status_code == 403
    assert client.patch(f"/admin/feedback/{fid}", headers=boss, json={}).status_code == 422
    assert client.patch("/admin/feedback/99999", headers=boss, json={"status": "new"}).status_code == 404


def test_login_required_and_validation(monkeypatch):
    monkeypatch.setattr(mailer, "send_notice", lambda *a: None)
    feedback_api._sent.clear()
    ok = {"kind": "suggestion", "topic": "other", "message": "Please add more universities in Karachi."}
    assert client.post("/feedback", json=ok).status_code == 401                              # visitors must log in
    assert client.post("/feedback", json=ok, headers={"Authorization": "Bearer fake"}).status_code == 401
    h = _login(monkeypatch, f"valid.{_U}@example.com", {})
    assert client.post("/feedback", json=ok, headers=h).status_code == 200
    assert client.post("/feedback", json={**ok, "message": "too short"}, headers=h).status_code == 422
    assert client.post("/feedback", json={**ok, "kind": "spam"}, headers=h).status_code == 422
    assert client.post("/feedback", json={**ok, "topic": "weather"}, headers=h).status_code == 422
    assert client.post("/feedback", json={**ok, "kind": "feedback", "rating": 9}, headers=h).status_code == 422


def test_rate_limit(monkeypatch):
    monkeypatch.setattr(mailer, "send_notice", lambda *a: None)
    feedback_api._sent.clear()
    h = _login(monkeypatch, f"fan.{_U}@example.com", {})
    body = {"kind": "feedback", "topic": "other", "message": "Nice website, thank you!", "rating": 5}
    codes = [client.post("/feedback", json=body, headers=h).status_code for _ in range(6)]
    assert codes[:5] == [200] * 5 and codes[5] == 429
