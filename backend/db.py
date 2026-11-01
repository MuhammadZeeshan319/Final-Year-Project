"""
Edu Path database (SQLAlchemy 2).

PostgreSQL (as in the proposal): put DATABASE_URL in backend/.env (see .env.example and setup_postgres.sql), e.g.
    DATABASE_URL=postgresql+psycopg2://edupath:<password>@localhost:5432/edupath
Without DATABASE_URL it falls back to the SQLite file backend/data/edupath.db (zero setup; used by the tests).
Tables are created automatically on startup; init_db() also adds columns that older databases are missing.

Tables
  users         account: name, email (unique), salted PBKDF2 password hash, email_verified, avatar (small image)
  email_codes   6-digit sign-up / password-reset codes: only a hash of the code, expiry, attempts
  auth_sessions login sessions: SHA-256 of the session token (the raw token is never stored), expiry
  user_state    the student's saved progress as JSON per key (quiz result, shortlist, marks, skill ratings...)
  assessments   activity history per user: kind = field | career | programs | skillgap | university,
                answers = what the student entered, result = what Edu Path recommended
"""
import os
from datetime import datetime, timezone
from pathlib import Path

import config  # noqa: F401  (loads backend/.env before DATABASE_URL is read)
from sqlalchemy import (JSON, Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, create_engine,
                        inspect, text)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

DATA_DIR = Path(__file__).resolve().parent / "data"
DATA_DIR.mkdir(exist_ok=True)
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{(DATA_DIR / 'edupath.db').as_posix()}").strip()


def _normalise(url: str) -> str:
    """Accept cloud links as copied (e.g. from Neon): postgres:// -> postgresql+psycopg2://, and require SSL
    for any non-local server unless the link already says how (Neon refuses unencrypted connections)."""
    if url.startswith("postgres://"):
        url = "postgresql+psycopg2://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg2://" + url[len("postgresql://"):]
    if url.startswith("postgresql") and "sslmode=" not in url:
        host = url.split("@")[-1].split("/")[0].split(":")[0]
        if host not in ("localhost", "127.0.0.1", "::1"):
            url += ("&" if "?" in url else "?") + "sslmode=require"
    return url


DATABASE_URL = _normalise(DATABASE_URL)
IS_SQLITE = DATABASE_URL.startswith("sqlite")

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False} if IS_SQLITE else {"connect_timeout": 10},
    pool_pre_ping=True,  # test a connection before using it (cloud servers close idle ones)
    # Neon suspends an idle database after ~5 minutes and drops its connections: renew them before that
    **({} if IS_SQLITE else {"pool_recycle": 280, "pool_size": 5, "max_overflow": 5}),
)


def describe():
    """Where the app is connected, without the password (for logs and check_db.py)."""
    u = engine.url
    return "SQLite file" if IS_SQLITE else f"PostgreSQL {u.host}/{u.database} as {u.username}"
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def now():
    return datetime.now(timezone.utc)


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
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class EmailCode(Base):
    __tablename__ = "email_codes"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(255), index=True)
    purpose: Mapped[str] = mapped_column(String(10))  # "verify" | "reset"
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


def init_db():
    print(f"[db] using {describe()}", flush=True)
    Base.metadata.create_all(engine)
    # databases made before email verification existed: add the new columns (existing accounts start unverified)
    have = {c["name"] for c in inspect(engine).get_columns("users")}
    with engine.begin() as con:
        if "email_verified" not in have:
            con.execute(text("ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT false"))
        if "verified_at" not in have:
            con.execute(text(f"ALTER TABLE users ADD COLUMN verified_at "
                             f"{'TIMESTAMP WITH TIME ZONE' if engine.dialect.name == 'postgresql' else 'DATETIME'}"))
        if "avatar" not in have:
            con.execute(text("ALTER TABLE users ADD COLUMN avatar TEXT"))


def aware(dt):
    """SQLite gives back naive datetimes; treat them as UTC."""
    return dt if dt is None or dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
