"""
Admin dashboard API (backend/admin_api.py). Run from project root:  python -m pytest backend/test_admin.py -q
Reuses the sign-up helper and temporary database of backend/test_api.py.
"""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_api import DOCTOR, _signup, client  # noqa: E402  (temporary SQLite database, codes captured)

os.environ["EDUPATH_ADMIN_EMAILS"] = "boss@example.com, Second.Admin@example.com"


def _h(token):
    return {"Authorization": f"Bearer {token}"}


def _student(email):
    """A student who did the field questionnaire, one career flow and a shortlist."""
    t = _signup(email=email, name="Sara").json()["token"]
    client.post("/predict-field", headers=_h(t), json={"answers": DOCTOR})
    answers = {}
    while True:
        step = client.post("/career/step", headers=_h(t), json={"field": "Medical & Health", "answers": answers,
                                                               "inter_group": "FSc Pre-Medical", "profile": DOCTOR}).json()
        if step["done"]:
            break
        answers[step["question"]["id"]] = step["question"]["options"][0]
    client.post("/programs/recommend", headers=_h(t), json={"field": "Medical & Health", "answers": answers,
                                                           "inter_group": "FSc Pre-Medical", "marks": 80})
    client.put("/me/journeys/Medical & Health/shortlist", headers=_h(t), json={"programs": ["MBBS"]})
    return t, answers


def test_only_admins_get_in():
    t, _ = _student("plain.student@example.com")
    assert client.get("/admin/check").status_code == 401                 # not logged in
    assert client.get("/admin/users", headers=_h(t)).status_code == 403  # logged in, not an admin
    assert client.get("/admin/export.csv", headers=_h(t)).status_code == 403
    boss = _signup(email="boss@example.com", name="Boss").json()["token"]
    assert client.get("/admin/check", headers=_h(boss)).json()["admin"] is True
    second = _signup(email="second.admin@example.com", name="Two").json()["token"]  # case-insensitive match
    assert client.get("/admin/check", headers=_h(second)).status_code == 200


def test_users_list_shows_choices():
    _, answers = _student("sara.admin.test@example.com")
    boss = client.post("/auth/login", json={"email": "boss@example.com", "password": "Secret#123"}).json()["token"]
    rows = client.get("/admin/users", headers=_h(boss)).json()
    sara = next(r for r in rows if r["email"] == "sara.admin.test@example.com")
    assert sara["verified"] and sara["field"]["field"] == "Medical & Health"
    assert sara["careers"] and sara["careers"][0]["field"] == "Medical & Health" and sara["careers"][0]["shortlist"] == 1
    assert [r["email"] for r in client.get("/admin/users?q=sara.admin", headers=_h(boss)).json()] == ["sara.admin.test@example.com"]

    d = client.get(f"/admin/users/{sara['id']}", headers=_h(boss)).json()
    fq = d["field_questionnaires"][0]
    assert {"question": "Which job would you most like to have at age 30?", "answer": DOCTOR["career"]} in fq["answers"]
    j = d["journeys"][0]
    assert len(j["career_answers"]) == len(answers) and all(not a["question"].startswith("q") or " " in a["question"]
                                                           for a in j["career_answers"])  # texts, not ids
    assert j["careers"] and j["programs"] and j["shortlist"] == ["MBBS"]
    assert j["program_inputs"]["marks"] == 80
    assert {t["kind"] for t in d["timeline"]} >= {"field", "career", "programs"}
    assert client.get("/admin/users/999999", headers=_h(boss)).status_code == 404


def test_stats_and_csv():
    boss = client.post("/auth/login", json={"email": "boss@example.com", "password": "Secret#123"}).json()["token"]
    s = client.get("/admin/stats", headers=_h(boss)).json()
    assert s["users"] >= 3 and s["verified"] >= 3 and len(s["signups_per_day"]) == 14
    assert dict(s["top_fields"]).get("Medical & Health", 0) >= 1 and s["top_shortlisted"][0][0] == "MBBS"
    r = client.get("/admin/export.csv", headers=_h(boss))
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    assert "sara.admin.test@example.com" in r.text and r.text.lstrip("﻿").startswith("email,name,verified")
