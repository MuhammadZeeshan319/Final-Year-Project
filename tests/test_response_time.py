"""
Response time budgets (in-process, LLM off). Budgets are about 5x the times measured on the development PC
(reports/08_model_performance.md) so the tests catch real slow-downs, not a busy laptop.
LLM calls are excluded: their time depends on the LLM server (see reports/07_rag_eval.md).
"""
import time

import pandas as pd
import pytest

import questionnaire as Q
from conftest import percentile_ms

RUNS = 40
STUDENT = {"career": "Software developer, IT or data scientist", "career_certain": "Fairly sure",
           "career_thought": "Somewhat", "education_plan": "Bachelor's degree (BS, BBA, BE, BSc)",
           "fav_subject": "Computer Science", "least_subject": "Biology", "science_person": "Disagree",
           "math_person": "Agree", "science_useful": "Disagree", "math_useful": "Agree",
           "math_confident": "Agree", "inter_group": "ICS (Computer Science)"}
CAREER = {"field": "CS & IT", "answers": {}, "inter_group": "ICS (Computer Science)", "profile": STUDENT}


def timings(fn, runs=RUNS):
    fn()  # warm-up (first call loads caches)
    out = []
    for _ in range(runs):
        t = time.perf_counter()
        fn()
        out.append(time.perf_counter() - t)
    return out


def check(r):
    assert r.status_code == 200, r.text


def test_model_inference_is_fast(model, spec):
    X = Q.design_matrix(pd.DataFrame([Q.answers_to_hsls(STUDENT)]), spec)
    t = timings(lambda: model.predict_proba(X))
    assert percentile_ms(t, 95) < 10


def test_predict_field_endpoint(client):
    t = timings(lambda: check(client.post("/predict-field", json={"answers": STUDENT})))
    assert percentile_ms(t, 95) < 150


def test_career_step_endpoint(client):
    t = timings(lambda: check(client.post("/career/step", json=CAREER)))
    assert percentile_ms(t, 95) < 50


@pytest.fixture(scope="module")
def finished_career(client):
    answers = {}
    while True:
        step = client.post("/career/step", json={**CAREER, "answers": answers}).json()
        if step["done"]:
            return {**CAREER, "answers": answers, "marks": 72}
        answers[step["question"]["id"]] = step["question"]["options"][0]


def test_program_recommendation_endpoint(client, finished_career):
    t = timings(lambda: check(client.post("/programs/recommend", json=finished_career)))
    assert percentile_ms(t, 95) < 60


def test_whole_journey_under_one_second(client, finished_career):
    """Questionnaire result + every career step + program list: what one student waits for in total."""
    def journey():
        check(client.post("/predict-field", json={"answers": STUDENT}))
        answers = {}
        while True:
            step = client.post("/career/step", json={**CAREER, "answers": answers}).json()
            if step["done"]:
                break
            answers[step["question"]["id"]] = step["question"]["options"][0]
        check(client.post("/programs/recommend", json={**CAREER, "answers": answers, "marks": 72}))
    t = timings(journey, runs=10)
    assert max(t) < 1.0
