"""
The optional RIASEC interest test in the database: the student's current interest profile (interest_results).

    save(db, user, answers, result, assessment_id)  -> insert or update the student's one row
    get_for(db, user)                               -> the student's profile as a dict, or None
    backfill(con)                                   -> start-up: copy older results from assessments (kind="interests")
"""
from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Assessment, InterestResult, User


def _fill(row: InterestResult, answers: dict, result: dict, assessment_id: int | None):
    scores = result.get("scores") or {}
    row.r_score, row.i_score, row.a_score = (float(scores.get(t, 0)) for t in "RIA")
    row.s_score, row.e_score, row.c_score = (float(scores.get(t, 0)) for t in "SEC")
    row.holland_code = str(result.get("code") or "")[:3]
    row.top_field = str((result.get("top_fields") or [""])[0])[:60]
    row.field_fit = result.get("field_fit") or {}
    row.answers = dict(answers or {})
    row.assessment_id = assessment_id


def save(db: Session, user: User, answers: dict, result: dict, assessment_id: int | None = None) -> InterestResult:
    """Keep ONE current profile per student: update the row if it exists, else insert it."""
    row = db.scalar(select(InterestResult).where(InterestResult.user_id == user.id))
    if row is None:
        row = InterestResult(user_id=user.id)
        db.add(row)
    _fill(row, answers, result, assessment_id)
    db.commit()
    return row


def get_for(db: Session, user: User) -> dict | None:
    r = db.scalar(select(InterestResult).where(InterestResult.user_id == user.id))
    if r is None:
        return None
    return {"scores": {"R": r.r_score, "I": r.i_score, "A": r.a_score, "S": r.s_score, "E": r.e_score, "C": r.c_score},
            "code": r.holland_code, "top_field": r.top_field, "field_fit": r.field_fit,
            "updated_at": r.updated_at.isoformat() if r.updated_at else None}


def backfill(con) -> int:
    """For students who took the test before this table existed: copy their latest attempt in. Only inserts rows
    for students who have none yet, so running it on every start-up changes nothing the second time."""
    db = Session(bind=con)
    have = set(db.scalars(select(InterestResult.user_id)))
    rows = db.scalars(select(Assessment).where(Assessment.kind == "interests")
                      .order_by(Assessment.user_id, Assessment.created_at.desc(), Assessment.id.desc()))
    added, seen = 0, set()
    for a in rows:
        if a.user_id in seen or a.user_id in have:
            continue
        seen.add(a.user_id)
        res = a.result or {}
        if not res.get("scores") or len(str(res.get("code") or "")) != 3:
            continue  # not a complete result - skip rather than store something wrong
        row = InterestResult(user_id=a.user_id)
        _fill(row, a.answers, res, a.id)
        row.created_at = row.updated_at = a.created_at
        db.add(row)
        added += 1
    db.commit()  # joined to the start-up transaction: written when init_db's block commits
    db.close()
    return added
