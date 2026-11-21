"""
Program recommendation (RAG): knowledge-base integrity, retrieval quality, and the guarantees of rag.recommend()
checked for EVERY career of EVERY field with EVERY intermediate group (LLM off - the rules path every student gets
when no LLM is available). LLM guardrails with fake model outputs are tested in backend/test_api.py.
"""
from importlib import import_module

import pytest

import careers as C
import rag
from career_bank import ANY, BANK, PROGRAMS

m06 = import_module("06_eval_retrieval")
CASES = [(f, cid) for f, b in BANK.items() for cid in b["careers"]]
STATUSES = {"eligible", "conditional", "not_usual", "below_marks", "unknown"}


# ---------------- knowledge base ----------------
def test_every_program_has_exactly_one_document():
    ids = [d["id"] for d in rag.DOCS]
    assert len(ids) == len(set(ids)) == len(PROGRAMS)
    assert set(ids) == set(PROGRAMS)


def test_documents_have_the_fields_the_llm_explains_from():
    for d in rag.DOCS:
        for key in ("name", "summary", "studies", "careers"):
            assert d.get(key), f"{d['id']}: missing {key}"
        assert d["field"] in BANK, d["id"]


def test_every_career_leads_to_existing_programs():
    for f, b in BANK.items():
        for cid, c in b["careers"].items():
            assert c["programs"], cid
            assert set(c["programs"]) <= set(PROGRAMS), cid


def test_every_program_has_a_sourced_entry_rule():
    for pid, p in PROGRAMS.items():
        assert 0 < p["min_pct"] <= 100, pid
        assert p["rule_basis"] in ("regulator", "university", "typical") and p["rule_source"], pid
        assert set(p["accepted"]) | set(p["conditional"]) <= set(ANY), pid
        assert p["accepted"], f"{pid}: no group can enter it"


# ---------------- retrieval quality (scripts/06_eval_retrieval.py) ----------------
@pytest.fixture(scope="module")
def retrieval():
    rows, _ = m06.evaluate()
    return m06.summarise(rows)


def test_hybrid_retrieval_finds_the_careers_programs(retrieval):
    assert retrieval["hybrid (app)"]["hit1"] == 1.0  # what the app uses: the top program always fits the career


def test_retrieval_from_answers_alone(retrieval):
    """Hardest setting: no career names in the query, only the student's answer texts.
    Random Hit@3 would be about 0.09 (3 of 48 documents)."""
    hard = retrieval["answers only (hard)"]
    assert hard["hit3"] >= 0.90 and hard["mrr"] >= 0.80, hard


def test_similarity_only_ranks_a_correct_program_first(retrieval):
    assert retrieval["similarity only"]["hit1"] >= 0.90


# ---------------- recommend(): guarantees for every career x every group ----------------
@pytest.fixture(scope="module")
def all_recommendations():
    out = []
    for field, cid in CASES:
        ans = m06.consistent_answers(field, cid)
        ranked = C.score(field, ans)
        for group in ANY + [None]:
            for marks in (None, 48, 85):
                rec = rag.recommend(field, ranked, ans, inter_group=group, marks=marks)
                out.append((field, cid, group, marks, ranked, rec))
    return out


def test_never_invents_programs(all_recommendations):
    for *_, rec in all_recommendations:
        for p in rec["programs"] + rec["alternatives"]:
            assert p["id"] in PROGRAMS and p["name"] == PROGRAMS[p["id"]]["name"]


def test_list_shape(all_recommendations):
    for field, cid, group, marks, ranked, rec in all_recommendations:
        progs = rec["programs"]
        assert 1 <= len(progs) <= rag.N_SHOW, (field, cid, group)
        assert [p["rank"] for p in progs] == list(range(1, len(progs) + 1))
        assert len({p["id"] for p in progs}) == len(progs), "duplicate program"
        assert {p["eligibility"] for p in progs} <= STATUSES


def test_eligibility_badge_matches_the_rules(all_recommendations):
    for field, cid, group, marks, ranked, rec in all_recommendations:
        for p in rec["programs"] + rec["alternatives"]:
            assert p["eligibility"] == C.eligibility(p["id"], group, marks)


def test_blocked_programs_shown_only_when_they_lead_to_the_students_careers(all_recommendations):
    """A program the student cannot normally enter may appear only to explain why a goal is blocked -
    never as a filler recommendation."""
    for field, cid, group, marks, ranked, rec in all_recommendations:
        own = {pid for r in ranked[:3] for pid in BANK[field]["careers"][r["id"]]["programs"]}
        for p in rec["programs"]:
            if p["eligibility"] in ("not_usual", "below_marks"):
                assert p["id"] in own, (field, cid, group, marks, p["id"])


def test_top_career_program_comes_first_when_open_to_the_student(all_recommendations):
    for field, cid, group, marks, ranked, rec in all_recommendations:
        first = rec["programs"][0]
        own = set(BANK[field]["careers"][ranked[0]["id"]]["programs"])
        if any(C.eligibility(pid, group, marks) not in ("not_usual", "below_marks") for pid in own):
            assert first["id"] in own or first["for_career"], (field, cid, group, marks)


def test_alternatives_and_notice_when_the_goal_is_blocked(all_recommendations):
    for field, cid, group, marks, ranked, rec in all_recommendations:
        for p in rec["alternatives"]:
            assert p["eligibility"] not in ("not_usual", "below_marks")
        if rec["alternatives"]:
            assert rec["notice"], (field, cid, group, marks)


def test_premedical_doctor_vs_ics_doctor():
    ans = m06.consistent_answers("Medical & Health", "doctor")
    ranked = C.score("Medical & Health", ans)
    ok = rag.recommend("Medical & Health", ranked, ans, inter_group="FSc Pre-Medical", marks=80)
    assert ok["programs"][0]["id"] == "mbbs" and ok["programs"][0]["eligibility"] == "eligible" and not ok["notice"]
    blocked = rag.recommend("Medical & Health", ranked, ans, inter_group="ICS (Computer Science)", marks=80)
    assert "MBBS" in blocked["notice"] or "Doctor" in blocked["notice"]
    assert blocked["alternatives"] and all(p["eligibility"] != "not_usual" for p in blocked["alternatives"])


def test_recommendation_is_deterministic():
    ans = m06.consistent_answers("CS & IT", "ai")
    ranked = C.score("CS & IT", ans)
    a = rag.recommend("CS & IT", ranked, ans, inter_group="ICS (Computer Science)", marks=70)
    b = rag.recommend("CS & IT", ranked, ans, inter_group="ICS (Computer Science)", marks=70)
    assert [p["id"] for p in a["programs"]] == [p["id"] for p in b["programs"]]


def test_reasons_never_claim_numbers_or_universities(all_recommendations):
    """Rule-based reasons must not state fees, marks or university names (those are not in the documents)."""
    import re
    bad = re.compile(r"\d+\s*%|\brs\.?\s*\d|\bfees?\b|\btuition|\buniversit", re.I)
    for *_, rec in all_recommendations:
        for p in rec["programs"]:
            assert not bad.search(p["reason"]), p["reason"]
