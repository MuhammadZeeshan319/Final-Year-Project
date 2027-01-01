"""
Edu Path tables. All are created automatically on startup (database.migrate.init_db).

  users          account: name, email (unique), salted PBKDF2 password hash, email_verified, avatar (small image),
                 auth_provider (password | google) and google_id (Google's account id, unique)
  email_codes    6-digit sign-up / password-reset / password-change codes: only a hash of the code, expiry, attempts
  auth_sessions  login sessions: SHA-256 of the session token (the raw token is never stored), expiry
  user_state     the student's progress as JSON per key, shared by every device of the account
                 (questionnaire answers in progress, field result, career answers per field, marks, skill ratings...)
  assessments    activity history: kind = field | interests | career | programs | skillgap | university
  interest_results  the student's CURRENT RIASEC interest profile (optional interest test): one row per account,
                 six type scores (0-1), the 3-letter Holland code, the best-fitting field, linked to the history row
                 in assessments it came from
  journeys       ONE ROW PER FIELD a student explores: its career answers and result, its program profile and
                 recommendation, and the programs shortlisted for it - a second field gets its own row
  feedback       complaints, feedback, problem reports and suggestions; status, the admin's reply
  research_responses  the after-career survey: what the student really studies, ratings, consent and a snapshot
                 of their answers (the Pakistani dataset)
"""
from datetime import datetime

from sqlalchemy import JSON, Boolean, CheckConstraint, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint, text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from .connection import now


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    email_verified: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    avatar: Mapped[str | None] = mapped_column(Text, nullable=True)  # data:image/...;base64 (resized, max ~200 KB)
    # how the account was made: "password" (email sign-up) or "google" (Continue with Google)
    auth_provider: Mapped[str] = mapped_column(String(20), default="password", server_default=text("'password'"))
    # Google's permanent account id ("sub"), set the first time the account signs in with Google
    google_id: Mapped[str | None] = mapped_column(String(64), nullable=True, unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class EmailCode(Base):
    __tablename__ = "email_codes"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(255), index=True)
    purpose: Mapped[str] = mapped_column(String(10))  # "verify" | "reset" | "change"
    code_hash: Mapped[str] = mapped_column(String(64))  # SHA-256 - the plain code is never stored
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    used: Mapped[bool] = mapped_column(Boolean, default=False)  # used, replaced by a newer code, or locked
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class AuthSession(Base):
    __tablename__ = "auth_sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class UserState(Base):
    __tablename__ = "user_state"
    __table_args__ = (UniqueConstraint("user_id", "key"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    key: Mapped[str] = mapped_column(String(64))
    value: Mapped[dict | list | str | int | float | None] = mapped_column(JSON, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)


class Assessment(Base):
    __tablename__ = "assessments"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(20), default="field")
    answers: Mapped[dict] = mapped_column(JSON)
    result: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Journey(Base):
    """field -> career -> programs for ONE field of ONE student."""
    __tablename__ = "journeys"
    __table_args__ = (UniqueConstraint("user_id", "field"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    field: Mapped[str] = mapped_column(String(60))
    field_match: Mapped[float | None] = mapped_column(Float, nullable=True)  # the model's fit for this field
    career_answers: Mapped[dict] = mapped_column(JSON, default=dict)   # career question id -> chosen option
    career_result: Mapped[dict | None] = mapped_column(JSON, nullable=True)   # top careers once finished
    program_inputs: Mapped[dict | None] = mapped_column(JSON, nullable=True)  # marks, preferences, own words
    program_result: Mapped[dict | None] = mapped_column(JSON, nullable=True)  # the full recommendation shown
    shortlist: Mapped[list | None] = mapped_column(JSON, nullable=True)  # programs the student saved for THIS field
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)


class Feedback(Base):
    """A complaint, feedback, problem report or suggestion. From a logged-in student (user_id set) or a visitor
    (user_id empty, email typed in). Admins read it on the admin dashboard and can reply; the reply is emailed."""
    __tablename__ = "feedback"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(80))
    email: Mapped[str] = mapped_column(String(255), index=True)
    kind: Mapped[str] = mapped_column(String(20))         # complaint | feedback | problem | suggestion
    topic: Mapped[str] = mapped_column(String(30))        # field | careers | programs | skillgap | account | other
    message: Mapped[str] = mapped_column(Text)
    rating: Mapped[int | None] = mapped_column(Integer, nullable=True)  # 1-5, feedback only
    page: Mapped[str | None] = mapped_column(String(120), nullable=True)  # the page it was sent from
    status: Mapped[str] = mapped_column(String(20), default="new", index=True)  # new | in_progress | resolved
    admin_reply: Mapped[str | None] = mapped_column(Text, nullable=True)
    replied_by: Mapped[str | None] = mapped_column(String(255), nullable=True)
    replied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)


class ResearchResponse(Base):
    """The short survey a student fills in after their career result (one row per account, updated if sent again).
    It records what the student is really studying (or plans to), how good our recommendations felt, and a snapshot
    of their app answers (field questionnaire, RIASEC interest test, career result) - the Pakistani dataset used to
    check and later retrain the field model. Only rows with consent = true may be used for research."""
    __tablename__ = "research_responses"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, unique=True, index=True)
    stage: Mapped[str] = mapped_column(String(20))                 # school | college | university | graduate
    province: Mapped[str | None] = mapped_column(String(40), nullable=True)
    actual_field: Mapped[str | None] = mapped_column(String(60), nullable=True)   # university / graduate: their field
    program: Mapped[str | None] = mapped_column(String(120), nullable=True)       # e.g. "BS Computer Science"
    satisfaction: Mapped[int | None] = mapped_column(Integer, nullable=True)      # 1-5: would choose this field again
    planned_field: Mapped[str | None] = mapped_column(String(60), nullable=True)  # school / college: the field they plan
    field_rating: Mapped[int] = mapped_column(Integer)             # 1-5: how right our field recommendation felt
    career_rating: Mapped[int] = mapped_column(Integer)            # 1-5: how useful the career result was
    consent: Mapped[bool] = mapped_column(Boolean, default=False)  # may be used (anonymously) for research
    snapshot: Mapped[dict] = mapped_column(JSON, default=dict)     # app answers + results at the time of the survey
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)



class InterestResult(Base):
    """The student's latest result of the optional RIASEC interest test (Holland's six interest types).
    One row per account (user_id is unique): taking the test again updates it. Every attempt is still kept as a
    history row in `assessments` (kind = "interests"); `assessment_id` points at the attempt this profile came from.
    The six scores are real columns (0-1, checked by the database) so they can be queried and compared directly."""
    __tablename__ = "interest_results"
    __table_args__ = (
        CheckConstraint("r_score BETWEEN 0 AND 1 AND i_score BETWEEN 0 AND 1 AND a_score BETWEEN 0 AND 1 AND "
                        "s_score BETWEEN 0 AND 1 AND e_score BETWEEN 0 AND 1 AND c_score BETWEEN 0 AND 1",
                        name="ck_interest_scores_0_1"),
        CheckConstraint("length(holland_code) = 3", name="ck_interest_code_len"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True, index=True)
    assessment_id: Mapped[int | None] = mapped_column(ForeignKey("assessments.id", ondelete="SET NULL"),
                                                      nullable=True, index=True)
    r_score: Mapped[float] = mapped_column(Float)   # Realistic     (hands-on)
    i_score: Mapped[float] = mapped_column(Float)   # Investigative (thinker)
    a_score: Mapped[float] = mapped_column(Float)   # Artistic      (creator)
    s_score: Mapped[float] = mapped_column(Float)   # Social        (helper)
    e_score: Mapped[float] = mapped_column(Float)   # Enterprising  (leader)
    c_score: Mapped[float] = mapped_column(Float)   # Conventional  (organiser)
    holland_code: Mapped[str] = mapped_column(String(3))         # the 3 highest types, e.g. "IRC"
    top_field: Mapped[str] = mapped_column(String(60))           # the field that fits these interests best
    field_fit: Mapped[dict] = mapped_column(JSON, default=dict)  # field -> fit 0-1 for all 7 fields
    answers: Mapped[dict] = mapped_column(JSON, default=dict)    # the 18 statements: item id -> 1..5
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)
