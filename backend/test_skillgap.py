"""
Tests for the Skill Gap Analysis (backend/skillgap.py, backend/skill_catalog.py and the /skillgap endpoints).
Run from the project root:  python -m pytest backend/test_skillgap.py -q
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import os, tempfile  # noqa: E401,E402
os.environ["DATABASE_URL"] = f"sqlite:///{(Path(tempfile.mkdtemp()) / 'test.db').as_posix()}"  # never the real DB
from fastapi.testclient import TestClient  # noqa: E402
from backend.main import app  # noqa: E402
import llm  # noqa: E402
import mailer  # noqa: E402
import skillgap as SG  # noqa: E402
from skill_catalog import REQUIRE  # noqa: E402

client = TestClient(app)


# ---------------- matching ----------------
def test_matching_names_aliases_and_typos():
    assert SG.match_skill("C++") == SG.match_skill("cpp") == "cpp"
    assert SG.match_skill("c#") == "csharp" and SG.match_skill("JS") == "javascript" and SG.match_skill("R") == "r_lang"
    assert SG.match_skill("MS Excel") == "excel" and SG.match_skill("Power BI") == "data_viz"
    assert SG.match_skill("Pyhton") == "python" and SG.match_skill("comunication") == "communication"  # typos
    for unrelated in ("football", "cooking", "qwerty", "", "   "):
        assert SG.match_skill(unrelated) is None


def test_clean_skills_keeps_unknown_and_highest_duplicate():
    have, typed, unknown = SG.clean_skills([{"name": "python", "level": 1}, {"name": "Python", "level": 3},
                                            {"name": "blockchain", "level": 2}, {"name": "  ", "level": 1}])
    assert have == {"python": 3} and typed["python"] == "Python" and unknown == ["blockchain"]


# ---------------- scoring ----------------
def test_readiness_is_zero_without_skills_and_one_when_everything_met():
    assert SG.analyze("software", [], use_ai=False)["readiness"] == 0
    full = []
    for r in REQUIRE["software"]:
        sid = SG.GROUPS[r["skill"]]["members"][0] if r["skill"] in SG.GROUPS else r["skill"]
        full.append({"name": SG.SKILLS[sid]["name"], "level": 3})
    res = SG.analyze("software", full, use_ai=False)
    assert res["readiness"] == 1 and res["counts"]["missing"] == 0 and res["plan"] == [] and res["label"] == "Ready"


def test_any_of_requirement_and_partial_credit():
    res = SG.analyze("software", [{"name": "Java", "level": 1}], use_ai=False)
    lang = next(r for r in res["requirements"] if r["id"] == "prog_lang")
    assert lang["matched"] == "Java" and lang["status"] == "improve" and lang["required_label"] == "Intermediate"
    # Java at Beginner = half credit on a core (weight 3) requirement
    total = sum(SG.WEIGHT[r["importance"]] for r in res["requirements"])
    assert res["readiness"] == round(3 * 0.5 / total, 3)


def test_plan_orders_core_first_and_todo_matches():
    res = SG.analyze("software", [{"name": "Git", "level": 1}], use_ai=False)
    assert [p["phase"] for p in res["plan"]] == ["Start now", "Next", "Later"]
    assert all(i["name"] in res["todo"] for p in res["plan"] for i in p["items"])
    assert res["todo"][0] in {r["name"] for r in res["requirements"] if r["importance"] == "core"}


def test_extras_unknown_and_best_fit():
    res = SG.analyze("doctor", [{"name": "Python", "level": 3}, {"name": "SQL", "level": 2}, {"name": "kite flying", "level": 1}],
                     use_ai=False)
    assert res["readiness"] == 0 and res["unknown"] == ["kite flying"]
    assert {e["name"] for e in res["extras"]} == {"Python", "SQL & Databases"}
    assert res["best_fit"][0]["field"] == "CS & IT"  # programming skills fit a computing career best


def test_every_career_can_be_analysed():
    for cid in REQUIRE:
        res = SG.analyze(cid, [{"name": "Communication", "level": 2}], use_ai=False)
        assert 0 <= res["readiness"] <= 1 and res["requirements"] and res["summary"]


# ---------------- AI summary: used when valid, rejected otherwise ----------------
def test_ai_summary_used_or_rejected(monkeypatch):
    skills = [{"name": "C++", "level": 2}]
    pct = round(SG.analyze("software", skills, use_ai=False)["readiness"] * 100)
    good = f"You are {pct}% ready. Your C++ is a great start; next, practise data structures every week."
    monkeypatch.setattr(llm, "_ask", lambda *a: llm.SkillGapSummary(summary=good))
    res = SG.analyze("software", skills)
    assert res["summary_source"] == "ai" and res["summary"] == good
    for bad in ("You are 95% ready!", "Too short.", f"You are {pct}% ready. Visit https://example.com for a course today."):
        monkeypatch.setattr(llm, "_ask", lambda *a, b=bad: llm.SkillGapSummary(summary=b))
        res = SG.analyze("software", skills)
        assert res["summary_source"] == "rules" and str(pct) in res["summary"]
    monkeypatch.setattr(llm, "_ask", lambda *a: None)  # LLM off
    assert SG.analyze("software", skills)["summary_source"] == "rules"


# ---------------- endpoints ----------------
def test_options_endpoint():
    r = client.get("/skillgap/options").json()
    assert len(r["careers"]) == 43 and all(c["requirements"] for c in r["careers"]) and len(r["catalog"]) > 100


def test_analyze_endpoint_validation():
    ok = {"career_id": "software", "skills": [{"name": "Python", "level": 2}], "ai": False}
    assert client.post("/skillgap/analyze", json=ok).status_code == 200
    assert client.post("/skillgap/analyze", json={**ok, "career_id": "astronaut"}).status_code == 422
    assert client.post("/skillgap/analyze", json={**ok, "skills": [{"name": "Python", "level": 4}]}).status_code == 422
    assert client.post("/skillgap/analyze", json={**ok, "skills": [{"name": "<b>x", "level": 1}]}).status_code == 422
    assert client.post("/skillgap/analyze", json={**ok, "skills": [{"name": "x", "level": 1}] * 11}).status_code == 422


def test_analysis_saved_to_history_once_per_career(monkeypatch):
    SENT = {}  # catch the verification code here; no real email (patched only for this test)
    monkeypatch.setattr(mailer, "send_code", lambda email, code, purpose, minutes: SENT.__setitem__((email, purpose), code))
    email, pw = "skill.gap@example.com", "Secret#123"
    reg = client.post("/auth/signup", json={"email": email, "password": pw}).json()
    client.post("/auth/verify-email", json={"email": reg["email"], "code": SENT[(reg["email"], "verify")]})
    h = {"Authorization": "Bearer " + client.post("/auth/login", json={"email": email, "password": pw}).json()["token"]}
    body = {"career_id": "data", "skills": [{"name": "SQL", "level": 2}], "ai": False}
    assert client.post("/skillgap/analyze", json=body, headers=h).json()["saved_to_account"]
    client.post("/skillgap/analyze", json={**body, "skills": [{"name": "SQL", "level": 3}]}, headers=h)  # same career: updated
    client.post("/skillgap/analyze", json={**body, "save": False, "skills": [{"name": "Excel", "level": 3}]}, headers=h)  # live: not saved
    rows = client.get("/me/history?kind=skillgap", headers=h).json()
    assert len(rows) == 1 and rows[0]["career"] == "Data Scientist / Analyst" and rows[0]["todo"]
    assert client.put("/me/state", headers=h, json={"items": {"ep_myskills": [{"name": "SQL", "level": 3}]}}).status_code == 200
    assert client.get("/me/state", headers=h).json()["ep_myskills"] == [{"name": "SQL", "level": 3}]


# ---------------- start over (dashboard) ----------------
def test_reset_progress_deletes_only_own_data(monkeypatch):
    SENT = {}
    monkeypatch.setattr(mailer, "send_code", lambda email, code, purpose, minutes: SENT.__setitem__((email, purpose), code))

    def login(email):
        reg = client.post("/auth/signup", json={"email": email, "password": "Secret#123"}).json()
        client.post("/auth/verify-email", json={"email": reg["email"], "code": SENT[(reg["email"], "verify")]})
        return {"Authorization": "Bearer " + client.post("/auth/login", json={"email": email, "password": "Secret#123"}).json()["token"]}

    me, other = login("reset.me@example.com"), login("reset.other@example.com")
    for h in (me, other):
        client.put("/me/state", headers=h, json={"items": {"ep_myskills": [{"name": "SQL", "level": 2}]}})
        client.post("/skillgap/analyze", headers=h, json={"career_id": "data", "skills": [{"name": "SQL", "level": 2}], "ai": False})
    assert client.delete("/me/progress").status_code == 401                      # must be logged in
    r = client.delete("/me/progress", headers=me).json()
    assert r["reset"] and r["removed"]["progress"] >= 1 and r["removed"]["history"] >= 1
    assert client.get("/me/state", headers=me).json() == {} and client.get("/me/history", headers=me).json() == []
    assert client.get("/auth/me", headers=me).status_code == 200                 # account and log-in stay
    assert client.get("/me/state", headers=other).json()["ep_myskills"]           # another student's data untouched
    assert client.get("/me/history", headers=other).json()
