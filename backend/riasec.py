"""
RIASEC interest test (Holland's six interest types) - a second, research-backed signal next to the XGBoost field model.

  R Realistic      hands-on: tools, machines, building, outdoors
  I Investigative  solving problems, science, research
  A Artistic       creating: art, writing, music, design
  S Social         helping, teaching, caring for people
  E Enterprising   leading, persuading, business
  C Conventional   organising, numbers, records, rules

18 statements (3 per type), each rated 1-5 (1 = dislike ... 5 = love it). Items are written for Pakistani students in
plain English (own wording, in the style of the public-domain O*NET Interest Profiler / IPIP RIASEC markers).

Scores: each type = mean of its 3 items rescaled to 0-1. The Holland code = the 3 highest types (e.g. "IRC").
Field fit = sum over types of (field profile weight x student score), 0-1. The field profiles are the typical Holland
codes of degree programs in each field (e.g. CS ~ I-R-C, Business ~ E-C-S). This part is theory-based (Holland's
congruence), NOT trained on data - the app shows it next to the model's numbers and never mixes them silently.

  GET  /riasec/questions          -> the 18 items, the 1-5 scale and the six types
  POST /riasec/score {answers}    -> {scores, code, field_fit, top_fields}; logged in -> saved to the history
                                     (assessments) and as the current profile (interest_results)
"""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

import auth
from db import get_db, interests

router = APIRouter(tags=["interests"])

TYPES = {
    "R": {"name": "Realistic", "short": "Hands-on", "desc": "You like working with tools, machines and real, physical things."},
    "I": {"name": "Investigative", "short": "Thinker", "desc": "You like solving problems, asking why and finding out how things work."},
    "A": {"name": "Artistic", "short": "Creator", "desc": "You like creating: art, writing, music, design and new ideas."},
    "S": {"name": "Social", "short": "Helper", "desc": "You like helping, teaching and caring for other people."},
    "E": {"name": "Enterprising", "short": "Leader", "desc": "You like leading, persuading people and running things."},
    "C": {"name": "Conventional", "short": "Organiser", "desc": "You like order: numbers, records, clear rules and details."},
}

ITEMS = [
    {"id": "r1", "type": "R", "text": "Fix or build things with tools"},
    {"id": "i1", "type": "I", "text": "Solve a hard maths or science problem"},
    {"id": "a1", "type": "A", "text": "Draw, paint or design something"},
    {"id": "s1", "type": "S", "text": "Teach or explain something to others"},
    {"id": "e1", "type": "E", "text": "Lead a team or a group project"},
    {"id": "c1", "type": "C", "text": "Keep records and data neat and organised"},
    {"id": "r2", "type": "R", "text": "Work with machines, engines or electronics"},
    {"id": "i2", "type": "I", "text": "Do experiments in a science lab"},
    {"id": "a2", "type": "A", "text": "Write stories, poems or articles"},
    {"id": "s2", "type": "S", "text": "Help people with their problems"},
    {"id": "e2", "type": "E", "text": "Start and run my own business"},
    {"id": "c2", "type": "C", "text": "Work with numbers, accounts or spreadsheets"},
    {"id": "r3", "type": "R", "text": "Work outdoors, e.g. on a site, a farm or in the field"},
    {"id": "i3", "type": "I", "text": "Find out how and why things work"},
    {"id": "a3", "type": "A", "text": "Act, sing, play music or make videos"},
    {"id": "s3", "type": "S", "text": "Look after people who are sick or need care"},
    {"id": "e3", "type": "E", "text": "Convince people, sell something or win a debate"},
    {"id": "c3", "type": "C", "text": "Follow clear rules and check details carefully"},
]
ITEM_TYPE = {it["id"]: it["type"] for it in ITEMS}
SCALE = ["Dislike", "Not really", "Not sure", "Like", "Love it"]  # 1..5

# Typical Holland profile of the degree programs in each field (weights add up to 1).
FIELD_PROFILE = {
    "Medical & Health":          {"I": 0.40, "S": 0.35, "R": 0.25},
    "Engineering & Tech":        {"R": 0.45, "I": 0.40, "C": 0.15},
    "CS & IT":                   {"I": 0.45, "C": 0.30, "R": 0.25},
    "Business":                  {"E": 0.50, "C": 0.35, "S": 0.15},
    "Natural Sciences":          {"I": 0.60, "R": 0.30, "A": 0.10},
    "Social Sci/Law/Psych":      {"S": 0.40, "E": 0.30, "I": 0.20, "A": 0.10},
    "Education/Humanities/Arts": {"A": 0.50, "S": 0.40, "E": 0.10},
}


def score(answers: dict) -> dict:
    """answers: item id -> 1..5 (all 18 required). Returns scores 0-1 per type, the 3-letter code and field fits."""
    unknown = sorted(set(answers) - set(ITEM_TYPE))
    if unknown:
        raise ValueError(f"Unknown item id(s): {unknown}")
    missing = sorted(set(ITEM_TYPE) - set(answers))
    if missing:
        raise ValueError(f"Please answer every statement (missing: {', '.join(missing)})")
    bad = [k for k, v in answers.items() if not isinstance(v, int) or isinstance(v, bool) or not 1 <= v <= 5]
    if bad:
        raise ValueError(f"Answers must be 1-5 (bad: {', '.join(sorted(bad))})")
    sums = {t: 0 for t in TYPES}
    counts = {t: 0 for t in TYPES}
    for k, v in answers.items():
        t = ITEM_TYPE[k]
        sums[t] += (v - 1) / 4
        counts[t] += 1
    scores = {t: round(sums[t] / counts[t], 3) for t in TYPES}
    # ties keep the R-I-A-S-E-C order, so the code is stable
    code = "".join(sorted(TYPES, key=lambda t: -scores[t])[:3])
    fit = {f: round(sum(w * scores[t] for t, w in prof.items()), 3) for f, prof in FIELD_PROFILE.items()}
    top = sorted(fit, key=lambda f: -fit[f])
    return {"scores": scores, "code": code, "field_fit": fit, "top_fields": top[:3]}


class InterestsIn(BaseModel):
    answers: dict[str, int] = Field(..., description="item id -> 1..5")


@router.get("/riasec/questions")
def questions():
    return {"items": ITEMS, "scale": SCALE, "types": TYPES}


@router.post("/riasec/score")
def score_endpoint(body: InterestsIn, user=Depends(auth.optional_user), db: Session = Depends(get_db)):
    try:
        out = score(body.answers)
    except ValueError as e:
        raise HTTPException(422, str(e))
    if user is not None:  # keep it in the student's history (and for the research survey snapshot)
        row = auth.save_activity(db, user, "interests", dict(body.answers), out)
        interests.save(db, user, dict(body.answers), out, row.id)  # the current profile (interest_results)
        out["saved_to_account"] = True
    return out
