"""
Field recommendation model (XGBoost, model A): artefact integrity, encoding, output validity, expected behaviour,
explanations, and held-out accuracy against the figures reported in reports/05_final_eval.md.
"""
import itertools
import json
import random

import numpy as np
import pandas as pd
import pytest

import questionnaire as Q
from conftest import ROOT, top

QIDS = [q["id"] for q in Q.QUESTIONS]
OPTIONS = {q["id"]: [o for o, _ in q["options"]] for q in Q.QUESTIONS}
BASE = {"career_certain": "Very sure", "career_thought": "A lot",
        "education_plan": "Bachelor's degree (BS, BBA, BE, BSc)"}
ARCHETYPES = [  # a clear-cut student -> the field a counsellor would expect first
    ({"career": "Doctor, dentist, pharmacist, nurse or other health professional", "fav_subject": "Biology",
      "science_person": "Strongly agree", "inter_group": "FSc Pre-Medical"}, "Medical & Health"),
    ({"career": "Engineer", "fav_subject": "Physics", "math_person": "Strongly agree",
      "math_confident": "Strongly agree", "inter_group": "FSc Pre-Engineering"}, "Engineering & Tech"),
    ({"career": "Software developer, IT or data scientist", "fav_subject": "Computer Science",
      "math_person": "Agree", "inter_group": "ICS (Computer Science)"}, "CS & IT"),
    ({"career": "Accountant, banker or finance professional", "fav_subject": "Accounting / Commerce / Business",
      "inter_group": "I.Com (Commerce)"}, "Business"),
    ({"career": "Teacher or lecturer", "fav_subject": "English", "science_person": "Strongly disagree",
      "math_person": "Strongly disagree", "inter_group": "FA / Humanities / Arts"}, "Education/Humanities/Arts"),
    ({"career": "Lawyer or judge", "fav_subject": "Pakistan Studies / History",
      "inter_group": "FA / Humanities / Arts"}, "Social Sci/Law/Psych"),
    ({"career": "Artist, designer, media, journalist or sports", "fav_subject": "Art / Fine Arts",
      "inter_group": "FA / Humanities / Arts"}, "Education/Humanities/Arts"),
    ({"career": "Scientist (biology, chemistry, physics, environment)", "fav_subject": "Chemistry",
      "science_person": "Strongly agree", "inter_group": "FSc Pre-Medical"}, "Natural Sciences"),
]


def random_answers(rng, p_blank=0.2):
    return {qid: rng.choice(opts) for qid, opts in OPTIONS.items() if rng.random() > p_blank}


# ---------------- artefacts ----------------
def test_model_and_spec_agree(model, spec):
    assert model.get_booster().num_features() == len(spec["features"])
    assert len(spec["fields"]) == 7 and spec["fields"] == sorted(spec["fields"])
    assert list(model.classes_) == list(range(7))


def test_spec_matches_questionnaire_code(spec):
    """The shipped spec must be what src/questionnaire.py builds today, or the API encodes answers differently
    from how the model was trained."""
    fresh = Q.make_spec(Q.model_columns(True))
    assert fresh["columns"] == spec["columns"] and fresh["features"] == spec["features"]
    assert fresh["nominal"] == spec["nominal"]


def test_frontend_questions_match_code():
    assert json.load(open(ROOT / "models" / "questions.json")) == Q.questions_json()


# ---------------- encoding ----------------
@pytest.mark.parametrize("qid", QIDS)
def test_every_option_encodes(qid, spec):
    for opt in OPTIONS[qid]:
        row = Q.answers_to_hsls({qid: opt})
        X = Q.design_matrix(pd.DataFrame([row]), spec)
        assert X.shape == (1, len(spec["features"])) and np.isfinite(X[~np.isnan(X)]).all()


def test_unknown_option_is_rejected():
    with pytest.raises(ValueError):
        Q.answers_to_hsls({"career": "Astronaut"})


def test_skipped_questions_are_blank():
    """'I don't know yet' skips the two certainty questions, as in HSLS - their answers must not be used."""
    row = Q.answers_to_hsls({"career": "I don't know yet", "career_certain": "Very sure", "career_thought": "A lot"})
    assert np.isnan(row["S2OCC30CERTAIN"]) and np.isnan(row["S2OCC30THINK"])


# ---------------- output validity ----------------
def test_probabilities_are_valid_for_random_students(predict):
    rng = random.Random(0)
    for _ in range(300):
        p = np.array(list(predict(random_answers(rng)).values()))
        assert np.all((p >= 0) & (p <= 1)) and abs(p.sum() - 1) < 1e-5


def test_predictions_are_deterministic(predict):
    a = ARCHETYPES[0][0]
    assert predict(a) == predict(a)


def test_no_answers_gives_population_shares(predict, spec):
    """With nothing answered the model should fall back to how common each field is, not invent a preference."""
    p = predict({})
    assert top(p)[0] == "Medical & Health"  # largest field in HSLS (25%)
    assert max(p.values()) < 0.35


# ---------------- expected behaviour ----------------
@pytest.mark.parametrize("answers,field", ARCHETYPES, ids=[f for _, f in ARCHETYPES])
def test_clear_cut_students(predict, answers, field):
    p = predict({**BASE, **answers})
    assert top(p)[0] == field, f"top 3 were {top(p, 3)}"
    assert p[field] > 0.5


@pytest.mark.parametrize("career,field", [
    ("Doctor, dentist, pharmacist, nurse or other health professional", "Medical & Health"),
    ("Engineer", "Engineering & Tech"),
    ("Software developer, IT or data scientist", "CS & IT"),
    ("Accountant, banker or finance professional", "Business"),
    ("Lawyer or judge", "Social Sci/Law/Psych"),
])
def test_naming_a_career_raises_its_field(predict, career, field):
    """Metamorphic test: going from 'I don't know yet' to a career must raise that career's field."""
    rng = random.Random(1)
    for _ in range(30):
        a = random_answers(rng)
        before = predict({**a, "career": "I don't know yet"})[field]
        after = predict({**a, "career": career, "career_certain": "Very sure", "career_thought": "A lot"})[field]
        assert after > before


@pytest.mark.parametrize("other", ["FSc Pre-Engineering", "ICS (Computer Science)", "I.Com (Commerce)",
                                   "FA / Humanities / Arts"])
def test_premedical_group_raises_medical(predict, other):
    """Pre-Medical should make Medical & Health more likely than any other group does. A tree model does not
    guarantee this for every combination of answers (measured: 89-98% of random students, lowest for students who
    want arts/teaching careers - documented as a limitation in the ML technical report), so the test checks the
    share of students, and that it holds almost always for students who want a health career."""
    rng = random.Random(2)
    students = [random_answers(rng) for _ in range(300)]
    raised = [predict({**a, "inter_group": "FSc Pre-Medical"})["Medical & Health"]
              > predict({**a, "inter_group": other})["Medical & Health"] for a in students]
    assert np.mean(raised) >= 0.85
    health = [{**a, "career": "Doctor, dentist, pharmacist, nurse or other health professional"} for a in students]
    raised = [predict({**a, "inter_group": "FSc Pre-Medical"})["Medical & Health"]
              > predict({**a, "inter_group": other})["Medical & Health"] for a in health]
    assert np.mean(raised) >= 0.95


# ---------------- explanations (SHAP) ----------------
def test_shap_contributions_add_up_to_the_model_output(model, spec):
    """The 'reasons' shown to students are SHAP values; they must exactly explain the model's score."""
    import xgboost as xgb
    rng = random.Random(3)
    rows = [Q.answers_to_hsls(random_answers(rng)) for _ in range(50)]
    dm = xgb.DMatrix(Q.design_matrix(pd.DataFrame(rows), spec), missing=np.nan)
    booster = model.get_booster()
    contrib = booster.predict(dm, pred_contribs=True)  # (n, classes, features + bias)
    margin = booster.predict(dm, output_margin=True)    # (n, classes)
    assert np.allclose(contrib.sum(-1), margin, atol=1e-3)


def test_api_reasons_only_cite_answered_questions(client):
    a = {**BASE, **ARCHETYPES[2][0]}
    r = client.post("/predict-field", json={"answers": a}).json()
    assert r["top_fields"][0]["field"] == "CS & IT"
    for t in r["top_fields"]:
        for reason in t["reasons_for"] + t["reasons_against"]:
            assert reason["question"] in a and reason["answer"] == a[reason["question"]]
        assert all(x["effect"] > 0 for x in t["reasons_for"]) and all(x["effect"] < 0 for x in t["reasons_against"])


# ---------------- held-out accuracy (needs the dataset) ----------------
@pytest.mark.slow
def test_shipped_model_is_reproducible(hsls, model):
    """Retraining with scripts/05_final_model.py's settings must give the shipped model exactly."""
    from importlib import import_module
    h, X, y = hsls
    retrained = import_module("05_final_model").xgb().fit(X, y)
    assert np.abs(retrained.predict_proba(X) - model.predict_proba(X)).max() < 1e-6


@pytest.mark.slow
def test_held_out_accuracy_matches_report(hsls):
    """5-fold CV (one repeat of the step-5 protocol): must beat the baseline clearly and stay within the
    range reported in reports/05_final_eval.md (top-1 0.505 [0.487-0.527], top-3 0.798 [0.787-0.812])."""
    from importlib import import_module
    from sklearn.model_selection import StratifiedKFold
    m05 = import_module("05_final_model")
    h, X, y = hsls
    top1, top3, base1, base3 = [], [], [], []
    for tr, te in StratifiedKFold(5, shuffle=True, random_state=42).split(X, y):
        P = m05.xgb().fit(X[tr], y[tr]).predict_proba(X[te])
        s = m05.scores(P, list(range(7)), y[te])
        b = m05.baseline(y[tr], y[te])
        top1.append(s["top1"]); top3.append(s["top3"]); base1.append(b["top1"]); base3.append(b["top3"])
    assert 0.48 <= np.mean(top1) <= 0.53, np.mean(top1)
    assert 0.775 <= np.mean(top3) <= 0.82, np.mean(top3)
    assert np.mean(top1) > 1.8 * np.mean(base1) and np.mean(top3) > np.mean(base3) + 0.18


@pytest.mark.slow
def test_probabilities_are_calibrated(hsls):
    """When the model says 60% for its top field it should be right about 60% of the time (ECE < 0.05)."""
    from importlib import import_module
    from sklearn.model_selection import train_test_split
    h, X, y = hsls
    tr, te = train_test_split(np.arange(len(y)), test_size=0.25, stratify=y, random_state=42)
    P = import_module("05_final_model").xgb().fit(X[tr], y[tr]).predict_proba(X[te])
    err = import_module("08_model_performance").ece(P, y[te])[0]
    assert err < 0.05, err


@pytest.mark.slow
def test_every_field_is_learned(hsls):
    """No field may be ignored: every field's top-1 recall must beat a random guess (1/7 = 0.14).
    CS & IT (only 395 of 10,585 students) is the weakest field; see reports/08_model_performance.md."""
    from importlib import import_module
    from sklearn.model_selection import cross_val_predict, StratifiedKFold
    h, X, y = hsls
    P = cross_val_predict(import_module("05_final_model").xgb(), X, y,
                          cv=StratifiedKFold(5, shuffle=True, random_state=42), method="predict_proba")
    pred = P.argmax(1)
    for j in range(7):
        assert (pred[y == j] == j).mean() > 0.2, f"field {j} recall {(pred[y == j] == j).mean():.3f}"
