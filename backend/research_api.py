"""
The after-career survey: builds Edu Path's own Pakistani dataset from real users.

When a student finishes the career questions of a field, the app asks a short required survey: what they are doing now
(school / college / university / graduate), which field they really study (or plan to), whether they would choose it
again, how right our recommendations felt, and consent for research use. The server adds a snapshot of the student's
own app answers (field questionnaire + model result, RIASEC interest test, career result) - nothing is typed twice.

  GET  /research/status           -> {done}                      (log-in required)
  POST /research/survey           -> {saved: true}               (log-in required; sending again updates the row)
  GET  /admin/research            -> totals + pilot accuracy + rows (admins only)
  GET  /admin/research.csv        -> consented rows only, anonymous (no name / email): the dataset for the report

Pilot accuracy = for university students and graduates who consented: was the field they really study the model's
#1 field / in its top 3, and the RIASEC test's #1 / top 3? (Students still at school only give their plan, which is not
a real outcome, so they are counted separately.)
"""
import csv
import io

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

import questionnaire as Q
from admin_api import admin_user
from auth import current_user
from db import Assessment, Journey, ResearchResponse, User, aware, get_db
from riasec import FIELD_PROFILE, ITEMS, TYPES

router = APIRouter(tags=["research"])

FIELDS = list(FIELD_PROFILE)                      # the 7 Edu Path fields
STAGES = {"school": "School (Matric / O Level)", "college": "College (FSc / ICS / I.Com / FA / A Level)",
          "university": "University", "graduate": "Graduated / working"}
PROVINCES = ["Punjab", "Sindh", "Khyber Pakhtunkhwa", "Balochistan", "Islamabad", "Gilgit-Baltistan",
             "Azad Kashmir", "Outside Pakistan"]
IN_FIELD = {"university", "graduate"}             # they have a real field (the label we want)


class SurveyIn(BaseModel):
    stage: str = Field(..., pattern=f"^({'|'.join(STAGES)})$")
    province: str | None = Field(None, max_length=40)
    actual_field: str | None = Field(None, max_length=60)
    program: str | None = Field(None, max_length=120)
    satisfaction: int | None = Field(None, ge=1, le=5)
    planned_field: str | None = Field(None, max_length=60)
    field_rating: int = Field(..., ge=1, le=5)
    career_rating: int = Field(..., ge=1, le=5)
    consent: bool
    career_field: str | None = Field(None, max_length=60)   # the field whose career result was just shown


def _latest(db: Session, user: User, kind: str):
    return db.scalar(select(Assessment).where(Assessment.user_id == user.id, Assessment.kind == kind)
                     .order_by(Assessment.created_at.desc(), Assessment.id.desc()))


def _snapshot(db: Session, user: User, career_field: str | None) -> dict:
    snap = {}
    f = _latest(db, user, "field")
    if f is not None:
        r = f.result or {}
        snap["field"] = {"answers": f.answers or {}, "all_fields": r.get("all_fields") or {},
                         "top_fields": [t.get("field") for t in r.get("top_fields") or []]}
    i = _latest(db, user, "interests")
    if i is not None:
        r = i.result or {}
        snap["interests"] = {"answers": i.answers or {}, "scores": r.get("scores"), "code": r.get("code"),
                             "field_fit": r.get("field_fit"), "top_fields": r.get("top_fields")}
    if career_field:
        j = db.scalar(select(Journey).where(Journey.user_id == user.id, Journey.field == career_field))
        if j is not None:
            snap["career"] = {"field": career_field, "answers": j.career_answers or {},
                              "careers": (j.career_result or {}).get("careers") or []}
    return snap


@router.get("/research/status")
def status(user: User = Depends(current_user), db: Session = Depends(get_db)):
    done = db.scalar(select(ResearchResponse.id).where(ResearchResponse.user_id == user.id)) is not None
    return {"done": done}


@router.post("/research/survey")
def survey(body: SurveyIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if body.province is not None and body.province not in PROVINCES:
        raise HTTPException(422, "Please choose your province from the list.")
    if body.stage in IN_FIELD:
        if body.actual_field not in FIELDS + ["Other"]:
            raise HTTPException(422, "Please choose the field you study (or studied).")
        if body.satisfaction is None:
            raise HTTPException(422, "Please say if you would choose your field again.")
        planned = None
    else:
        if body.planned_field not in FIELDS + ["Not decided"]:
            raise HTTPException(422, "Please choose the field you plan to study.")
        planned = body.planned_field
    if body.career_field is not None and body.career_field not in FIELDS:
        raise HTTPException(422, "Unknown field.")
    row = db.scalar(select(ResearchResponse).where(ResearchResponse.user_id == user.id))
    if row is None:
        row = ResearchResponse(user_id=user.id)
        db.add(row)
    in_field = body.stage in IN_FIELD
    row.stage, row.province = body.stage, body.province
    row.actual_field = body.actual_field if in_field else None
    row.program = ((body.program or "").strip() or None) if in_field else None
    row.satisfaction = body.satisfaction if in_field else None
    row.planned_field = planned
    row.field_rating, row.career_rating, row.consent = body.field_rating, body.career_rating, body.consent
    row.snapshot = _snapshot(db, user, body.career_field)
    db.commit()
    return {"saved": True}


# ---------------- admin ----------------
def _hits(rows, key):
    """Of the rows with a real field in our 7: how often was it #1 / in the top 3 of `key` (field | interests)?"""
    n = top1 = top3 = 0
    for r in rows:
        top = ((r.snapshot or {}).get(key) or {}).get("top_fields") or []
        if r.actual_field in FIELDS and top:
            n += 1
            top1 += top[0] == r.actual_field
            top3 += r.actual_field in top[:3]
    return {"n": n, "top1": round(top1 / n, 3) if n else None, "top3": round(top3 / n, 3) if n else None}


def _mean(vals):
    vals = [v for v in vals if v is not None]
    return round(sum(vals) / len(vals), 2) if vals else None


@router.get("/admin/research")
def admin_research(admin: User = Depends(admin_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(ResearchResponse).order_by(ResearchResponse.created_at.desc())).all()
    ok = [r for r in rows if r.consent]
    labelled = [r for r in ok if r.stage in IN_FIELD]
    happy = [r for r in labelled if (r.satisfaction or 0) >= 4]   # would choose their field again
    by_stage = {s: sum(r.stage == s for r in rows) for s in STAGES}
    return {
        "total": len(rows), "consented": len(ok), "by_stage": by_stage,
        "avg_field_rating": _mean([r.field_rating for r in rows]), "avg_career_rating": _mean([r.career_rating for r in rows]),
        "accuracy": {"model": _hits(labelled, "field"), "interests": _hits(labelled, "interests"),
                     "model_happy": _hits(happy, "field"), "interests_happy": _hits(happy, "interests")},
        "rows": [{"id": r.id, "date": aware(r.created_at).isoformat(), "stage": r.stage, "province": r.province,
                  "actual_field": r.actual_field, "program": r.program, "satisfaction": r.satisfaction,
                  "planned_field": r.planned_field, "field_rating": r.field_rating, "career_rating": r.career_rating,
                  "consent": r.consent,
                  "model_top": ((r.snapshot or {}).get("field") or {}).get("top_fields") or [],
                  "interest_code": ((r.snapshot or {}).get("interests") or {}).get("code")} for r in rows],
    }


@router.get("/admin/research.csv")
def admin_research_csv(admin: User = Depends(admin_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(ResearchResponse).where(ResearchResponse.consent.is_(True))
                      .order_by(ResearchResponse.id)).all()
    qids = [q["id"] for q in Q.QUESTIONS]
    head = (["response_id", "date", "stage", "province", "actual_field", "program", "satisfaction", "planned_field",
             "field_rating", "career_rating", "model_top1", "model_top2", "model_top3"]
            + [f"p_{f}" for f in FIELDS] + [f"q_{q}" for q in qids]
            + [f"riasec_{t}" for t in TYPES] + ["riasec_code"] + [f"item_{it['id']}" for it in ITEMS]
            + [f"fit_{f}" for f in FIELDS] + ["career_field", "career_top1"])
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(head)
    for r in rows:  # anonymous: no user id, name or email
        s = r.snapshot or {}
        fd, it, cr = s.get("field") or {}, s.get("interests") or {}, s.get("career") or {}
        top = (fd.get("top_fields") or []) + ["", "", ""]
        w.writerow([r.id, aware(r.created_at).date().isoformat(), r.stage, r.province or "", r.actual_field or "",
                    r.program or "", r.satisfaction or "", r.planned_field or "", r.field_rating, r.career_rating,
                    *top[:3]]
                   + [(fd.get("all_fields") or {}).get(f, "") for f in FIELDS]
                   + [(fd.get("answers") or {}).get(q, "") for q in qids]
                   + [(it.get("scores") or {}).get(t, "") for t in TYPES] + [it.get("code") or ""]
                   + [(it.get("answers") or {}).get(x["id"], "") for x in ITEMS]
                   + [(it.get("field_fit") or {}).get(f, "") for f in FIELDS]
                   + [cr.get("field") or "", ((cr.get("careers") or [{}])[0] or {}).get("title", "")])
    return Response("﻿" + buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": 'attachment; filename="edupath-research-dataset.csv"'})
