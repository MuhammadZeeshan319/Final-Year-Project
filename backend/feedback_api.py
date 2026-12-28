"""
Complaints & feedback. Only logged-in students can send a report (their account name and email are used); it is
saved in the `feedback` table, every admin gets an email, and the student gets a confirmation. Admins read the reports on the
admin dashboard, change their status and reply; the reply is emailed to the sender and shown on their Feedback page.

  POST  /feedback                {kind, topic, message, rating?, page?} -> {id, status}   (log-in required)
  GET   /me/feedback             the logged-in student's own reports, newest first (with any admin reply)
  GET   /admin/feedback?status=&kind=   every report + counts (admins only)
  PATCH /admin/feedback/{id}     {status?, reply?}  (admins only; a reply is emailed to the sender)

Admins = EDUPATH_ADMIN_EMAILS. Notification emails go to EDUPATH_FEEDBACK_EMAILS if set, otherwise to the admins.
"""
import os
import time

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

import mailer
from admin_api import admin_emails, admin_user
from auth import current_user
from db import Feedback, User, aware, get_db, now

router = APIRouter(tags=["feedback"])

KINDS = {"complaint": "Complaint", "feedback": "Feedback", "problem": "Problem / bug", "suggestion": "Suggestion"}
TOPICS = {"field": "Field results", "careers": "Careers", "programs": "Programs", "skillgap": "Skill gap",
          "account": "Account & log-in", "other": "Other"}
STATUSES = {"new": "New", "in_progress": "In progress", "resolved": "Resolved"}
LIMIT, WINDOW = 5, 3600          # at most 5 reports per hour per student
_sent = {}                       # key -> [timestamps] (in memory; resets when the server restarts)


class FeedbackIn(BaseModel):
    kind: str = Field(..., pattern=f"^({'|'.join(KINDS)})$")
    topic: str = Field(..., pattern=f"^({'|'.join(TOPICS)})$")
    message: str = Field(..., min_length=10, max_length=1000)
    rating: int | None = Field(None, ge=1, le=5)
    page: str | None = Field(None, max_length=120)


class FeedbackUpdate(BaseModel):
    status: str | None = Field(None, pattern=f"^({'|'.join(STATUSES)})$")
    reply: str | None = Field(None, max_length=2000)


def _rate_limited(key):
    t = time.time()
    hits = [x for x in _sent.get(key, []) if t - x < WINDOW]
    _sent[key] = hits
    if len(hits) >= LIMIT:
        return True
    hits.append(t)
    return False


def _notify_to():
    extra = {e.strip().lower() for e in os.getenv("EDUPATH_FEEDBACK_EMAILS", "").split(",") if e.strip()}
    return sorted(extra or admin_emails())


def _send(email, subject, body):
    try:
        mailer.send_notice(email, subject, body)
    except Exception:  # noqa: BLE001 - a failed email must never lose the saved report
        pass


def _public(f: Feedback, admin=False):
    out = {"id": f.id, "kind": f.kind, "kind_label": KINDS.get(f.kind, f.kind), "topic": f.topic,
           "topic_label": TOPICS.get(f.topic, f.topic), "message": f.message, "rating": f.rating,
           "status": f.status, "status_label": STATUSES.get(f.status, f.status), "reply": f.admin_reply,
           "replied_at": aware(f.replied_at).isoformat() if f.replied_at else None,
           "created_at": aware(f.created_at).isoformat()}
    if admin:
        out.update(name=f.name, email=f.email, page=f.page, user_id=f.user_id, replied_by=f.replied_by,
                   updated_at=aware(f.updated_at).isoformat() if f.updated_at else None)
    return out


@router.post("/feedback")
def send_feedback(body: FeedbackIn, tasks: BackgroundTasks, user: User = Depends(current_user),
                  db: Session = Depends(get_db)):
    message = body.message.strip()
    if len(message) < 10:
        raise HTTPException(422, "Please write at least 10 characters.")
    name, email = user.name or user.email.split("@")[0], user.email
    if _rate_limited(f"user:{user.id}"):
        raise HTTPException(429, "You have sent several reports in the last hour. Please try again later.")

    f = Feedback(user_id=user.id, name=name[:80], email=email, kind=body.kind, topic=body.topic,
                 message=message, rating=body.rating if body.kind == "feedback" else None,
                 page=(body.page or "")[:120] or None, status="new")
    db.add(f); db.commit(); db.refresh(f)

    label = KINDS[f.kind]
    details = (f"{label} #{f.id} from {name} <{email}>\nTopic: {TOPICS[f.topic]}"
               + (f"\nRating: {f.rating}/5" if f.rating else "") + (f"\nPage: {f.page}" if f.page else "")
               + f"\n\n{message}\n\nReply from the admin dashboard: Admin > Feedback.")
    for admin in _notify_to():
        tasks.add_task(_send, admin, f"New {label.lower()} #{f.id} on Edu Path", details)
    tasks.add_task(_send, email, f"We received your {label.lower()} (#{f.id})",
                   f"Hi {name},\n\nThank you for contacting Edu Path. We received your {label.lower()} "
                   f"(#{f.id}) and will reply soon.\n\nYour message:\n{message}")
    return {"id": f.id, "status": f.status}


@router.get("/me/feedback")
def my_feedback(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Feedback).where(or_(Feedback.user_id == user.id, Feedback.email == user.email.lower()))
                      .order_by(Feedback.created_at.desc(), Feedback.id.desc()).limit(50)).all()
    return [_public(f) for f in rows]


@router.get("/admin/feedback")
def admin_list(status: str | None = None, kind: str | None = None, admin: User = Depends(admin_user),
               db: Session = Depends(get_db)):
    q = select(Feedback)
    if status in STATUSES:
        q = q.where(Feedback.status == status)
    if kind in KINDS:
        q = q.where(Feedback.kind == kind)
    rows = db.scalars(q.order_by(Feedback.created_at.desc(), Feedback.id.desc()).limit(500)).all()
    counts = dict(db.execute(select(Feedback.status, func.count()).group_by(Feedback.status)).all())
    return {"items": [_public(f, admin=True) for f in rows],
            "counts": {s: counts.get(s, 0) for s in STATUSES}, "total": sum(counts.values())}


@router.patch("/admin/feedback/{feedback_id}")
def admin_update(feedback_id: int, body: FeedbackUpdate, tasks: BackgroundTasks, admin: User = Depends(admin_user),
                 db: Session = Depends(get_db)):
    f = db.get(Feedback, feedback_id)
    if f is None:
        raise HTTPException(404, "Report not found.")
    reply = (body.reply or "").strip()
    if body.reply is not None and not reply:
        raise HTTPException(422, "The reply is empty.")
    if reply:
        f.admin_reply, f.replied_by, f.replied_at = reply, admin.email, now()
        f.status = body.status or "resolved"
        label = KINDS.get(f.kind, "message").lower()
        tasks.add_task(_send, f.email, f"Reply to your {label} (#{f.id})",
                       f"Hi {f.name},\n\nThe Edu Path team replied to your {label} (#{f.id}):\n\n{reply}\n\n"
                       f"Your message was:\n{f.message}")
    elif body.status:
        f.status = body.status
    else:
        raise HTTPException(422, "Nothing to change.")
    f.updated_at = now()
    db.commit()
    return _public(f, admin=True)
