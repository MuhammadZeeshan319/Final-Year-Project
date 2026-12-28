"""
Tests for the RIASEC interest test (backend/riasec.py) and the after-career survey (backend/research_api.py).
Run from the project root:  python -m pytest backend/test_research.py -q
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import os, tempfile  # noqa: E401,E402
os.environ["DATABASE_URL"] = f"sqlite:///{(Path(tempfile.mkdtemp()) / 'test.db').as_posix()}"  # never the real DB
import csv, io, uuid  # noqa: E401,E402
from fastapi.testclient import TestClient  # noqa: E402
from backend.main import app  # noqa: E402
import mailer  # noqa: E402
import riasec  # noqa: E402

client = TestClient(app)
_U = uuid.uuid4().hex[:8]
ADMIN, STUDENT = f"lead.{_U}@example.com", f"learner.{_U}@example.com"


def _login(monkeypatch, email, codes):
    monkeypatch.setattr(mailer, "send_code", lambda e, code, purpose, minutes: codes.__setitem__((e, purpose), code))
    reg = client.post("/auth/signup", json={"email": email, "password": "Secret#123", "name": "Sara Test"}).json()
    client.post("/auth/verify-email", json={"email": reg["email"], "code": codes[(reg["email"], "verify")]})
    return {"Authorization": "Bearer " + client.post("/auth/login", json={"email": email, "password": "Secret#123"}).json()["token"]}


def _answers(types_high):
    """5 for the given RIASEC types, 1 for the rest."""
    return {it["id"]: 5 if it["type"] in types_high else 1 for it in riasec.ITEMS}


def test_scoring():
    out = riasec.score(_answers("IRC"))
    assert out["code"] == "RIC"                     # ties keep R-I-A-S-E-C order
    assert out["scores"]["I"] == 1.0 and out["scores"]["A"] == 0.0
    assert out["top_fields"][0] in ("CS & IT", "Engineering & Tech")
    assert riasec.score(_answers("ES"))["top_fields"][0] in ("Business", "Social Sci/Law/Psych")
    assert riasec.score(_answers("AS"))["top_fields"][0] == "Education/Humanities/Arts"
    for f, p in riasec.FIELD_PROFILE.items():
        assert abs(sum(p.values()) - 1) < 1e-9, f


def test_questions_and_validation():
    q = client.get("/riasec/questions").json()
    assert len(q["items"]) == 18 and len(q["scale"]) == 5 and set(q["types"]) == set("RIASEC")
    full = _answers("I")
    assert client.post("/riasec/score", json={"answers": {**full, "x9": 3}}).status_code == 422   # unknown item
    part = dict(full); part.pop("r1")
    assert client.post("/riasec/score", json={"answers": part}).status_code == 422               # missing item
    assert client.post("/riasec/score", json={"answers": {**full, "r1": 6}}).status_code == 422   # out of range
    r = client.post("/riasec/score", json={"answers": full})
    assert r.status_code == 200 and "saved_to_account" not in r.json()                          # guest: not saved


def test_survey_flow(monkeypatch):
    codes = {}
    monkeypatch.setenv("EDUPATH_ADMIN_EMAILS", ADMIN)
    me, boss = _login(monkeypatch, STUDENT, codes), _login(monkeypatch, ADMIN, codes)

    # the student's app answers: field questionnaire + interest test (both saved to the account)
    qs = client.get("/questions").json()
    ans = {q["id"]: q["options"][0] for q in qs if not q.get("skip_if")}
    field = client.post("/predict-field", headers=me, json={"answers": ans}).json()
    assert client.post("/riasec/score", headers=me, json={"answers": _answers("IRC")}).json()["saved_to_account"]

    assert client.get("/research/status").status_code == 401
    assert client.get("/research/status", headers=me).json() == {"done": False}
    base = {"field_rating": 4, "career_rating": 5, "consent": True, "province": "Punjab", "career_field": "CS & IT"}
    # university student must give their field and satisfaction
    assert client.post("/research/survey", headers=me, json={**base, "stage": "university"}).status_code == 422
    assert client.post("/research/survey", headers=me, json={**base, "stage": "university", "actual_field": "CS & IT"}).status_code == 422
    assert client.post("/research/survey", headers=me, json={**base, "stage": "school"}).status_code == 422
    assert client.post("/research/survey", headers=me, json={**base, "stage": "school", "planned_field": "Mars"}).status_code == 422
    assert client.post("/research/survey", headers=me, json={**base, "province": "Texas", "stage": "school",
                                                              "planned_field": "Not decided"}).status_code == 422
    real = field["top_fields"][0]["field"]
    r = client.post("/research/survey", headers=me, json={**base, "stage": "university", "actual_field": real,
                                                          "program": "  BS Something  ", "satisfaction": 5})
    assert r.status_code == 200
    assert client.get("/research/status", headers=me).json() == {"done": True}

    # admins only; the pilot accuracy counts this student as a hit for the model's #1 field
    assert client.get("/admin/research", headers=me).status_code == 403
    a = client.get("/admin/research", headers=boss).json()
    row = next(x for x in a["rows"] if x["program"] == "BS Something")
    assert row["model_top"][0] == real and row["interest_code"] == "RIC"
    assert a["accuracy"]["model"]["n"] >= 1 and a["accuracy"]["model"]["top1"] is not None

    # sending again updates the same row (one per account); a school student keeps no university fields
    r = client.post("/research/survey", headers=me, json={**base, "stage": "college", "planned_field": "Business",
                                                          "program": "ignored", "satisfaction": 3})
    assert r.status_code == 200
    a2 = client.get("/admin/research", headers=boss).json()
    assert a2["total"] == a["total"]
    mine = [x for x in a2["rows"] if x["planned_field"] == "Business" and x["stage"] == "college"]
    assert mine and mine[0]["program"] is None and mine[0]["satisfaction"] is None and mine[0]["actual_field"] is None

    # CSV: anonymous (no email), consented rows only
    text = client.get("/admin/research.csv", headers=boss).text
    assert STUDENT not in text
    rows = list(csv.DictReader(io.StringIO(text.lstrip("﻿"))))
    assert any(x["planned_field"] == "Business" and x["riasec_code"] == "RIC" for x in rows)
    client.post("/research/survey", headers=me, json={**base, "consent": False, "stage": "college", "planned_field": "Business"})
    rows = list(csv.DictReader(io.StringIO(client.get("/admin/research.csv", headers=boss).text.lstrip("﻿"))))
    assert not any(x["planned_field"] == "Business" and x["riasec_code"] == "RIC" for x in rows)
