"""
Smoke tests for the Edu Path API.  Run from project root:  python -m pytest backend/test_api.py -q
(or simply: python backend/test_api.py)
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import os, tempfile  # noqa: E401,E402
from pathlib import Path as _P  # noqa: E402
os.environ["DATABASE_URL"] = f"sqlite:///{(_P(tempfile.mkdtemp()) / 'test.db').as_posix()}"  # never the real DB
from fastapi.testclient import TestClient  # noqa: E402
from backend.main import app  # noqa: E402

client = TestClient(app)

DOCTOR = {"career": "Doctor, dentist, pharmacist, nurse or other health professional",
          "career_certain": "Very sure", "career_thought": "A lot",
          "education_plan": "Professional degree (MBBS, BDS, Pharm-D, LLB) or PhD",
          "fav_subject": "Biology", "least_subject": "Mathematics", "science_person": "Strongly agree",
          "math_person": "Disagree", "science_useful": "Strongly agree", "math_useful": "Disagree",
          "math_confident": "Disagree", "inter_group": "FSc Pre-Medical"}


def test_health_and_questions():
    assert client.get("/health").json()["status"] == "ok"
    qs = client.get("/questions").json()
    assert len(qs) == 12 and all(q["options"] for q in qs)


def test_doctor_gets_medical_first():
    r = client.post("/predict-field", json={"answers": DOCTOR}).json()
    assert r["top_fields"][0]["field"] == "Medical & Health"
    assert abs(sum(r["all_fields"].values()) - 1) < 0.01
    assert r["unanswered_questions"] == []
    assert r["top_fields"][0]["reasons_for"], "expected at least one reason"


def test_undecided_skips_follow_up_questions():
    r = client.post("/predict-field", json={"answers": {"career": "I don't know yet",
                                                        "inter_group": "ICS (Computer Science)"}}).json()
    assert "career_certain" not in r["unanswered_questions"]
    assert "career_thought" not in r["unanswered_questions"]


def test_bad_input_rejected():
    assert client.post("/predict-field", json={"answers": {"career": "Astronaut"}}).status_code == 422
    assert client.post("/predict-field", json={"answers": {"shoe_size": "42"}}).status_code == 422


# ---------- career stage (hybrid adaptive questions) ----------
from types import SimpleNamespace  # noqa: E402
import llm  # noqa: E402  (importable because backend.main put backend/ on sys.path)
import rag  # noqa: E402

llm._provider = None  # tests never call a real model (Ollama/Claude); AI paths use _FakeLLM below


def _walk(field, prefer, inter_group="ICS (Computer Science)"):
    answers = {}
    for _ in range(8):
        r = client.post("/career/step", json={"field": field, "answers": answers, "inter_group": inter_group}).json()
        if r["done"]:
            return r
        q = r["question"]
        answers[q["id"]] = prefer.get(q["id"], q["options"][0])
    raise AssertionError("career flow did not finish")


def test_career_flow_rules_only():
    r = _walk("CS & IT", {"cs_excite": "Working with data and AI", "cs_maths": "I love it",
                          "cs_puzzle": "Making a program that learns", "cs_work": "Research and experiments",
                          "cs_side": "The logic behind the program"})
    assert r["result"]["careers"][0]["title"].startswith("AI")
    assert "programs" not in r["result"]          # programs are a separate step now
    assert 3 <= r["answered"] <= 5


def test_career_bad_input():
    assert client.post("/career/step", json={"field": "Astrology", "answers": {}}).status_code == 422
    assert client.post("/career/step", json={"field": "CS & IT", "answers": {"cs_maths": "meh"}}).status_code == 422


class _FakeLLM:
    """Stands in for the local/Claude provider so the hybrid paths are tested without a real model."""
    name, model, _why = "fake", "fake-model", "ready"

    def __init__(self, reply=None, boom=False):
        self.reply, self.boom = reply, boom

    def available(self):
        return True

    def structured(self, system, user, schema):
        if self.boom:
            raise RuntimeError("model crashed")
        return schema.model_validate(self.reply)


def _with_llm(fake, fn):
    old = llm._provider
    llm._provider = fake
    try:
        return fn()
    finally:
        llm._provider = old


def _second_question(fake):
    return _with_llm(fake, lambda: client.post("/career/step", json={
        "field": "CS & IT", "answers": {"cs_puzzle": "Making a program that learns"}}).json()["question"])


def test_llm_choice_used_when_valid():
    q = _second_question(_FakeLLM({"question_id": "cs_side",
                                   "question_text": "Do you care more about how apps look, or the logic inside them?"}))
    assert q["source"] == "llm" and q["id"] == "cs_side" and q["text"].startswith("Do you care")
    assert q["options"] == ["How an app looks and feels", "The logic behind the program", "How systems connect and stay safe"]


def test_llm_question_falls_back_to_rules():
    for fake in (_FakeLLM({"question_id": "cs_puzzle", "question_text": "Already answered question"}),
                 _FakeLLM({"question_id": "made_up", "question_text": "Invented question"}),
                 _FakeLLM(boom=True)):
        assert _second_question(fake)["source"] == "rules"


# ---------- program recommendation (RAG) ----------
AI_ANSWERS = {"cs_puzzle": "Making a program that learns", "cs_maths": "I love it", "cs_work": "Research and experiments"}


def _recommend(**kw):
    body = {"field": "CS & IT", "answers": AI_ANSWERS, "inter_group": "ICS (Computer Science)", **kw}
    return client.post("/programs/recommend", json=body).json()


def test_rag_retrieves_relevant_programs():
    r = _recommend()
    names = [p["name"] for p in r["programs"]]
    assert names[0] == "BS Artificial Intelligence"
    assert {"BS Computer Science", "BS Data Science"} <= set(names[:4])
    assert all(p["reason_source"] == "rules" for p in r["programs"])  # no LLM in tests by default
    assert r["retrieval"]["n_documents"] == len(rag.DOCS)


def test_rag_eligibility_filter():
    # ICS student who wants to treat patients: MBBS stays visible but is flagged, and a notice explains why
    r = client.post("/programs/recommend", json={"field": "Medical & Health", "inter_group": "ICS (Computer Science)",
                                                 "answers": {"med_part": "Diagnosing and treating patients"}}).json()
    mbbs = next(p for p in r["programs"] if p["name"] == "MBBS")
    assert mbbs["eligibility"] == "not_usual"
    assert r["notice"] and "FSc Pre-Medical" in r["notice"]


def test_unrelated_programs_never_recommended():
    # Pre-Medical student who loves architecture: engineering programs are flagged, NOT replaced by
    # unrelated programs (the bug that showed Pharm-D/Nursing to an architecture lover)
    r = client.post("/programs/recommend", json={"field": "Engineering & Tech", "inter_group": "FSc Pre-Medical",
                    "answers": {"eng_excite": "Buildings, bridges and roads", "eng_style": "Design beautiful spaces",
                                "eng_place": "In a design studio"}}).json()
    names = [p["name"] for p in r["programs"]]
    assert names[0] == "B.Arch (Architecture)" and r["programs"][0]["eligibility"] == "not_usual"
    assert not {"Pharm-D", "BS Nursing", "MBBS"} & set(names)
    assert r["notice"] and "Architect" in r["notice"]
    assert all(a["eligibility"] != "not_usual" for a in r["alternatives"])


def test_rag_free_text_changes_retrieval():
    r = _recommend(inter_group="FSc Pre-Medical", free_text="I love drawing cartoons and want to make video games")
    assert "BS Animation / Multimedia" in [p["name"] for p in r["programs"]]


def test_free_text_always_counts():
    # ICS student whose answers point to AI: CS programs fill the list, but their own words must still show up
    r = _recommend(free_text="I love drawing cartoons and want to make video games")
    last = r["programs"][-1]
    assert last["name"] in {"BS Animation / Multimedia", "BFA Fine Arts", "BS Graphic Design"}
    assert last["field"] == "Education/Humanities/Arts" and "what you wrote" in last["reason"]


def test_marks_eligibility():
    body = {"field": "Medical & Health", "inter_group": "FSc Pre-Medical",
            "answers": {"med_part": "Diagnosing and treating patients", "med_length": "I'm ready for it"}}
    ok = client.post("/programs/recommend", json={**body, "marks": 82}).json()
    low = client.post("/programs/recommend", json={**body, "marks": 55}).json()
    mbbs_ok = next(p for p in ok["programs"] if p["name"] == "MBBS")
    mbbs_low = next(p for p in low["programs"] if p["name"] == "MBBS")
    assert mbbs_ok["eligibility"] == "eligible" and mbbs_ok["min_pct"] == 60
    assert mbbs_low["eligibility"] == "below_marks"
    assert low["notice"] and "60%" in low["notice"] and "55%" in low["notice"]
    assert all(a["eligibility"] not in ("not_usual", "below_marks") for a in low["alternatives"])
    assert client.post("/programs/recommend", json={**body, "marks": 140}).status_code == 422


def test_skill_gap_prefilled_from_answers():
    r = client.post("/programs/recommend", json={"field": "CS & IT", "answers": AI_ANSWERS,
                    "profile": {"math_confident": "Agree", "fav_subject": "Computer Science"}}).json()
    skills = {s["name"]: s for s in r["careers"][0]["skills"]}
    assert r["careers"][0]["title"].startswith("AI") and len(skills) == 4
    assert skills["Maths"]["suggested"] and skills["Programming"]["suggested"]
    assert not skills["Statistics & probability"]["suggested"] and skills["Statistics & probability"]["tip"]


def test_skills_endpoint_covers_every_career():
    r = client.get("/skills").json()
    assert len(r["careers"]) == 43 and all(len(c["skills"]) == 4 and all(s["tip"] for s in c["skills"]) for c in r["careers"])


def test_program_questions_and_prefs():
    qs = client.get("/programs/questions").json()
    assert [q["id"] for q in qs] == ["years", "entry_test", "style", "priority", "after"]
    body = {"field": "Medical & Health", "inter_group": "FSc Pre-Medical",
            "answers": {"med_part": "Diagnosing and treating patients", "med_length": "I'm ready for it"}}
    base = {p["name"]: p for p in client.post("/programs/recommend", json=body).json()["programs"]}
    pref = client.post("/programs/recommend", json={**body, "prefs": {"years": "4 years", "entry_test": "I'd rather not"}}).json()
    by = {p["name"]: p for p in pref["programs"]}
    assert any("MDCAT" in n for n in by["MBBS"]["pref_notes"]) and any("5-year" in n for n in by["MBBS"]["pref_notes"])
    assert by["MBBS"]["score"] < base["MBBS"]["score"]                      # clashes lower the ranking
    assert by["BS Nursing"]["pref_notes"] == []                            # 4 years, no entry test
    bad = client.post("/programs/recommend", json={**body, "prefs": {"years": "10 years"}})
    assert bad.status_code == 422


def test_blocked_unrelated_programs_dropped():
    # FA student who wants to be a lawyer and wants to "help people": no Pre-Medical-only programs in the list
    r = client.post("/programs/recommend", json={"field": "Social Sci/Law/Psych", "inter_group": "FA / Humanities / Arts",
                    "answers": {"soc_interest": "Justice and people's rights", "soc_goal": "Practising law in court"},
                    "prefs": {"priority": "Helping people"}, "free_text": "I want to help women get justice"}).json()
    assert r["programs"][0]["name"] == "LLB (5 years)"
    assert all(p["eligibility"] not in ("not_usual", "below_marks") or p["for_career"] for p in r["programs"])


def test_llm_ranks_only_retrieved_programs():
    reply = {"ranking": [{"program_id": "bsds", "profile_fact": 3, "reason": "You love maths, and this program is all about data."},
                         {"program_id": "mbbs", "profile_fact": 0, "reason": "Not retrieved, must be dropped by validation."},
                         {"program_id": "bsai", "profile_fact": 1, "reason": "It teaches machine learning, matching your top career."}]}
    r = _with_llm(_FakeLLM(reply), _recommend)
    progs = r["programs"]
    assert [p["id"] for p in progs[:2]] == ["bsds", "bsai"] and progs[0]["reason_source"] == "llm"
    assert progs[1]["matches_answer"].startswith("Top career match")
    assert "mbbs" not in [p["id"] for p in progs]
    assert all(p["reason_source"] == "rules" for p in progs[2:])      # rest keep retrieval order


def test_llm_unsupported_claims_are_dropped():
    reply = {"ranking": [{"program_id": "bsse", "profile_fact": 0,   # cites no fact but invents a preference
                          "reason": "Your preference for building software in teams fits this program."},
                         {"program_id": "bscs", "profile_fact": 0,   # cites no fact, makes no claim -> allowed
                          "reason": "A broader option covering programming, algorithms and computer systems."}]}
    progs = {p["id"]: p for p in _with_llm(_FakeLLM(reply), _recommend)["programs"]}
    assert progs["bsse"]["reason_source"] == "rules"
    assert progs["bscs"]["reason_source"] == "llm" and progs["bscs"]["matches_answer"] is None


def test_llm_offtask_reasons_are_dropped():
    reply = {"ranking": [{"program_id": "bsds", "profile_fact": 1,
                          "reason": "BS Data Science does not match your career; BS Artificial Intelligence is more relevant."},
                         {"program_id": "bscs", "profile_fact": 0,
                          "reason": "You are not comfortable with maths, which this program needs."}]}
    progs = {p["id"]: p for p in _with_llm(_FakeLLM(reply), _recommend)["programs"]}
    assert progs["bsds"]["reason_source"] == "rules" and progs["bscs"]["reason_source"] == "rules"


def test_llm_ranking_failure_falls_back():
    r = _with_llm(_FakeLLM(boom=True), _recommend)
    assert r["programs"][0]["name"] == "BS Artificial Intelligence" and r["programs"][0]["reason_source"] == "rules"


# ---------- accounts & database ----------
import mailer  # noqa: E402

SENT = {}  # (email, purpose) -> last code "emailed"; no real email in tests
mailer.send_code = lambda email, code, purpose, minutes: SENT.__setitem__((email, purpose), code)
NOTICES = []
mailer.send_notice = lambda email, subject, body: NOTICES.append((email, subject))  # never a real email


def _register(email, password="Secret#123", name="Ali Khan"):
    return client.post("/auth/signup", json={"name": name, "email": email, "password": password})


def _signup(email="ali@example.com", password="Secret#123", name="Ali Khan"):
    """Full flow: sign up -> verify the emailed code -> log in. Returns the log-in response."""
    r = _register(email, password, name)
    if r.status_code != 200:
        return r
    assert client.post("/auth/verify-email", json={"email": r.json()["email"],
                                                   "code": SENT[(r.json()["email"], "verify")]}).status_code == 200
    return client.post("/auth/login", json={"email": email, "password": password})


def test_signup_sends_code_and_blocks_login_until_verified():
    r = _register("new@example.com")
    assert r.status_code == 200 and r.json()["verify"] and "token" not in r.json()
    code = SENT[("new@example.com", "verify")]
    assert len(code) == 6 and code.isdigit()
    assert client.post("/auth/login", json={"email": "new@example.com", "password": "Secret#123"}).status_code == 403
    code = SENT[("new@example.com", "verify")]  # logging in unverified sends a fresh code
    wrong = "000000" if code != "000000" else "111111"
    assert client.post("/auth/verify-email", json={"email": "new@example.com", "code": wrong}).status_code == 400
    assert client.post("/auth/verify-email", json={"email": "new@example.com", "code": code}).json()["verified"]
    r = client.post("/auth/login", json={"email": "new@example.com", "password": "Secret#123"})
    assert r.status_code == 200 and r.json()["user"]["email_verified"]


def test_codes_are_hashed_single_use_and_limited():
    import db as DB
    _register("codes@example.com")
    first = SENT[("codes@example.com", "verify")]
    assert client.post("/auth/send-code", json={"email": "codes@example.com"}).status_code == 200
    second = SENT[("codes@example.com", "verify")]
    with DB.SessionLocal() as s:
        assert all(first not in c.code_hash and second not in c.code_hash
                   for c in s.query(DB.EmailCode).filter_by(email="codes@example.com"))
    if first != second:  # an older code stops working once a new one is sent
        assert client.post("/auth/verify-email", json={"email": "codes@example.com", "code": first}).status_code == 400
    assert client.post("/auth/send-code", json={"email": "codes@example.com"}).status_code == 200
    assert client.post("/auth/send-code", json={"email": "codes@example.com"}).status_code == 429  # 3 per 15 min
    # 5 wrong tries lock the code
    _register("brute@example.com")
    good = SENT[("brute@example.com", "verify")]
    bad = [c for c in ("000001", "000002", "000003", "000004", "000005", "000006") if c != good][:5]
    codes = [client.post("/auth/verify-email", json={"email": "brute@example.com", "code": c}).status_code for c in bad]
    assert codes == [400, 400, 400, 400, 429]
    assert client.post("/auth/verify-email", json={"email": "brute@example.com", "code": good}).status_code == 400


def test_send_code_does_not_reveal_accounts():
    r = client.post("/auth/send-code", json={"email": "nobody@example.com", "purpose": "reset"})
    assert r.status_code == 200 and r.json()["sent"] and ("nobody@example.com", "reset") not in SENT


def test_password_reset():
    tok = _signup(email="reset@example.com").json()["token"]
    assert client.post("/auth/send-code", json={"email": "reset@example.com", "purpose": "reset"}).status_code == 200
    code = SENT[("reset@example.com", "reset")]
    body = {"email": "reset@example.com", "code": code}
    assert client.post("/auth/reset-password", json={**body, "new_password": "weakpass"}).status_code == 422
    assert client.post("/auth/reset-password", json={**body, "new_password": "NewSecret#456"}).json()["reset"]
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {tok}"}).status_code == 401  # logged out
    assert client.post("/auth/login", json={"email": "reset@example.com", "password": "Secret#123"}).status_code == 401
    assert client.post("/auth/login", json={"email": "reset@example.com", "password": "NewSecret#456"}).status_code == 200
    assert client.post("/auth/reset-password", json={**body, "new_password": "Other#7890"}).status_code == 400  # used


def test_signup_login_me_logout():
    r = _signup()
    assert r.status_code == 200 and r.json()["user"]["email"] == "ali@example.com"
    tok = client.post("/auth/login", json={"email": "ALI@example.com ", "password": "Secret#123"}).json()["token"]
    h = {"Authorization": f"Bearer {tok}"}
    assert client.get("/auth/me", headers=h).json()["name"] == "Ali Khan"
    client.post("/auth/logout", headers=h)
    assert client.get("/auth/me", headers=h).status_code == 401


def test_signup_validation_and_duplicates():
    assert _signup(email="dup@example.com").status_code == 200
    assert _signup(email="dup@example.com").status_code == 409
    assert _signup(email="not-an-email").status_code == 422
    assert _signup(email="weak@example.com", password="password1").status_code == 422  # no upper case / symbol
    assert _signup(email="weak2@example.com", password="Password1").status_code == 422  # no symbol
    assert _signup(email="short@example.com", password="A1#a").status_code == 422      # too short
    r = client.post("/auth/signup", json={"email": "noname@example.com", "password": "Secret#123"})  # email only
    assert r.status_code == 200
    client.post("/auth/verify-email", json={"email": "noname@example.com", "code": SENT[("noname@example.com", "verify")]})
    r = client.post("/auth/login", json={"email": "noname@example.com", "password": "Secret#123"})
    assert r.json()["user"]["name"] == "noname"
    assert _register("pending@example.com").status_code == 200
    assert _register("pending@example.com").status_code == 200  # unverified: may sign up again


def test_wrong_password_and_throttling():
    _signup(email="sara@example.com")
    for _ in range(5):
        assert client.post("/auth/login", json={"email": "sara@example.com", "password": "Wrong#999"}).status_code == 401
    assert client.post("/auth/login", json={"email": "sara@example.com", "password": "Secret#123"}).status_code == 429


def test_passwords_are_hashed_not_stored():
    import db as DB
    _signup(email="hash@example.com", password="Secret#123")
    with DB.SessionLocal() as s:
        u = s.query(DB.User).filter_by(email="hash@example.com").one()
        assert "Secret#123" not in u.password_hash and u.password_hash.startswith("pbkdf2_sha256$")


def test_state_saved_per_user_and_protected():
    h1 = {"Authorization": f"Bearer {_signup(email='u1@example.com').json()['token']}"}
    h2 = {"Authorization": f"Bearer {_signup(email='u2@example.com').json()['token']}"}
    assert client.put("/me/state", headers=h1, json={"items": {"ep_marks": 78, "ep_shortlist": ["BBA"]}}).status_code == 200
    assert client.get("/me/state", headers=h1).json() == {"ep_marks": 78, "ep_shortlist": ["BBA"]}
    assert client.get("/me/state", headers=h2).json() == {}                       # other users can't see it
    assert client.put("/me/state", headers=h1, json={"items": {"ep_token": "x"}}).status_code == 422
    client.put("/me/state", headers=h1, json={"items": {"ep_marks": None}})
    assert "ep_marks" not in client.get("/me/state", headers=h1).json()
    assert client.get("/me/state").status_code == 401


def test_predict_saves_history_only_when_logged_in():
    h = {"Authorization": f"Bearer {_signup(email='hist@example.com').json()['token']}"}
    assert "saved_to_account" not in client.post("/predict-field", json={"answers": DOCTOR}).json()
    assert client.post("/predict-field", headers=h, json={"answers": DOCTOR}).json()["saved_to_account"]
    hist = client.get("/me/assessments", headers=h).json()
    assert len(hist) == 1 and hist[0]["top_fields"][0]["field"] == "Medical & Health"


def test_every_activity_saved_to_history():
    h = {"Authorization": f"Bearer {_signup(email='acts@example.com').json()['token']}"}
    client.post("/predict-field", headers=h, json={"answers": DOCTOR})
    # career: the finished step is saved; asking again with the same answers updates it instead of adding a copy
    answers = {}
    for _ in range(8):
        r = client.post("/career/step", headers=h, json={"field": "CS & IT", "answers": answers}).json()
        if r["done"]:
            break
        answers[r["question"]["id"]] = r["question"]["options"][0]
    assert r["saved_to_account"]
    client.post("/career/step", headers=h, json={"field": "CS & IT", "answers": answers})
    body = {"field": "Medical & Health", "inter_group": "FSc Pre-Medical", "marks": 72,
            "answers": {"med_part": "Diagnosing and treating patients", "med_length": "I'm ready for it"}}
    assert client.post("/programs/recommend", headers=h, json=body).json()["saved_to_account"]
    gap = {"kind": "skillgap", "inputs": {"career_id": "doctor", "ratings": {}},
           "result": {"career": "Doctor", "career_id": "doctor", "readiness": 0.25, "todo": ["Biology"]}}
    assert client.post("/me/history", headers=h, json=gap).status_code == 200
    gap["result"]["readiness"] = 0.5  # re-rating the same career updates its entry
    client.post("/me/history", headers=h, json=gap)

    rows = client.get("/me/history", headers=h).json()
    assert [r["kind"] for r in rows] == ["skillgap", "programs", "career", "field"]
    assert rows[0]["readiness"] == 0.5 and rows[1]["programs"] and rows[1]["top_career"]
    assert rows[2]["careers"][0]["title"] and rows[3]["top_fields"][0]["field"] == "Medical & Health"
    assert [r["kind"] for r in client.get("/me/history?kind=programs", headers=h).json()] == ["programs"]
    full = client.get(f"/me/history/{rows[1]['id']}", headers=h).json()
    assert full["inputs"]["marks"] == 72 and full["result"]["programs"][0]["eligibility"]

    other = {"Authorization": f"Bearer {_signup(email='nosy@example.com').json()['token']}"}
    assert client.get(f"/me/history/{rows[1]['id']}", headers=other).status_code == 404   # private
    assert client.post("/me/history", headers=h, json={**gap, "kind": "career"}).status_code == 422  # API-only kind
    assert client.post("/me/history", json=gap).status_code == 401
    assert "saved_to_account" not in client.post("/programs/recommend", json=body).json()  # logged out: not saved


def test_profile_name_and_avatar():
    h = {"Authorization": f"Bearer {_signup(email='prof@example.com').json()['token']}"}
    assert client.patch("/auth/me", headers=h, json={"name": "  Sara   Khan "}).json()["name"] == "Sara Khan"
    assert client.patch("/auth/me", headers=h, json={"name": "   "}).status_code == 422
    assert client.patch("/auth/me", headers=h, json={"name": "<script>"}).status_code == 422
    import base64
    PNG_SIG = bytes.fromhex("89504e470d0a1a0a")  # PNG file signature
    png = "data:image/png;base64," + base64.b64encode(PNG_SIG + b"0" * 50).decode()
    assert client.put("/auth/me/avatar", headers=h, json={"image": png}).json()["avatar"] == png
    assert client.get("/auth/me", headers=h).json()["avatar"] == png
    fake = "data:image/png;base64," + base64.b64encode(b"<html>not an image").decode()
    assert client.put("/auth/me/avatar", headers=h, json={"image": fake}).status_code == 422
    assert client.put("/auth/me/avatar", headers=h, json={"image": "data:text/html;base64,AAAA"}).status_code == 422
    big = "data:image/png;base64," + base64.b64encode(PNG_SIG + b"0" * 210_000).decode()
    assert client.put("/auth/me/avatar", headers=h, json={"image": big}).status_code in (413, 422)
    assert client.put("/auth/me/avatar", headers=h, json={"image": None}).json()["avatar"] is None
    assert client.patch("/auth/me", json={"name": "x"}).status_code == 401


def test_password_change_needs_current_password_and_code():
    tok = _signup(email="chg@example.com").json()["token"]
    other = client.post("/auth/login", json={"email": "chg@example.com", "password": "Secret#123"}).json()["token"]
    h = {"Authorization": f"Bearer {tok}"}
    # a stolen session alone is not enough: no code is sent without the current password
    assert client.post("/auth/change-password/start", headers=h, json={"current_password": "Wrong#999"}).status_code == 401
    assert ("chg@example.com", "change") not in SENT
    assert client.post("/auth/change-password/start", headers=h, json={"current_password": "Secret#123"}).json()["sent"]
    code = SENT[("chg@example.com", "change")]
    body = {"current_password": "Secret#123", "code": code, "new_password": "NewSecret#456"}
    assert client.post("/auth/change-password", headers=h, json={**body, "current_password": "Wrong#999"}).status_code == 401
    assert client.post("/auth/change-password", headers=h, json={**body, "new_password": "Secret#123"}).status_code == 422
    assert client.post("/auth/change-password", headers=h, json={**body, "new_password": "weak"}).status_code == 422
    assert client.post("/auth/change-password", headers=h, json={**body, "code": "000000" if code != "000000" else "111111"}).status_code == 400
    assert client.post("/auth/change-password", headers=h, json=body).json()["changed"]
    assert client.get("/auth/me", headers=h).status_code == 200                                   # this device stays in
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {other}"}).status_code == 401  # others signed out
    assert client.post("/auth/login", json={"email": "chg@example.com", "password": "NewSecret#456"}).status_code == 200
    assert ("chg@example.com", "Your Edu Path password was changed") in NOTICES
    # 5 wrong current passwords lock password changes for this account
    for _ in range(5):
        client.post("/auth/change-password/start", headers=h, json={"current_password": "Nope#0000"})
    assert client.post("/auth/change-password/start", headers=h, json={"current_password": "NewSecret#456"}).status_code == 429


def test_each_field_is_its_own_journey():
    h = {"Authorization": f"Bearer {_signup(email='journey@example.com').json()['token']}"}
    client.post("/predict-field", headers=h, json={"answers": DOCTOR})

    def finish(field):
        answers = {}
        for _ in range(8):
            r = client.post("/career/step", headers=h, json={"field": field, "answers": answers}).json()
            # progress is saved after every step, not only at the end
            assert client.get(f"/me/journeys/{field}", headers=h).json()["career_answers"] == answers
            if r["done"]:
                return answers, r
            answers = {**answers, r["question"]["id"]: r["question"]["options"][0]}
        raise AssertionError("career flow did not finish")

    med_answers, med = finish("Medical & Health")
    cs_answers, _ = finish("CS & IT")
    j = client.get("/me/journeys/Medical & Health", headers=h).json()
    assert j["career_answers"] == med_answers and j["career_done"] and j["field_match"] > 0
    assert j["career"]["title"] == med["result"]["careers"][0]["title"] and j["program_result"] is None
    # programs: the full recommendation is stored with its inputs, per field
    body = {"field": "Medical & Health", "answers": med_answers, "inter_group": "FSc Pre-Medical", "marks": 80,
            "prefs": {"years": "Either is fine"}}
    shown = client.post("/programs/recommend", headers=h, json=body).json()
    j = client.get("/me/journeys/Medical & Health", headers=h).json()
    assert j["program_result"]["programs"] == shown["programs"] and j["program_inputs"]["marks"] == 80
    # the shortlist belongs to this field only
    picked = [shown["programs"][0]["name"]]
    assert client.put("/me/journeys/Medical & Health/shortlist", headers=h, json={"programs": picked * 2}).json()["shortlist"] == picked
    assert client.get("/me/journeys/CS & IT", headers=h).json()["shortlist"] == []
    assert client.put("/me/journeys/Business/shortlist", headers=h, json={"programs": picked}).status_code == 404
    # the second field stays separate
    cs = client.get("/me/journeys/CS & IT", headers=h).json()
    assert cs["career_answers"] == cs_answers and cs["program_result"] is None
    assert sorted(x["field"] for x in client.get("/me/journeys", headers=h).json()) == ["CS & IT", "Medical & Health"]
    # answering the field's career questions again (different answers) clears its old programs
    client.post("/career/step", headers=h, json={"field": "Medical & Health", "answers": {}})
    assert client.get("/me/journeys/Medical & Health", headers=h).json()["program_result"] is None
    # private to the account, and nothing is saved when logged out
    other = {"Authorization": f"Bearer {_signup(email='journey2@example.com').json()['token']}"}
    assert client.get("/me/journeys", headers=other).json() == []
    assert client.get("/me/journeys/CS & IT", headers=other).json() is None
    assert client.get("/me/journeys").status_code == 401


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn(); print("PASS", name)
    import json
    print(json.dumps(client.post("/predict-field", json={"answers": DOCTOR}).json()["top_fields"][0], indent=1))
