"""Security checks: headers, CORS, API docs off in production, body size limit, password hashing, data isolation.
Run:  python -m pytest backend/test_security.py -q     (uses a throwaway SQLite database, never the real one)
"""
import importlib
import os
import sys
import tempfile
from pathlib import Path

os.environ["DATABASE_URL"] = f"sqlite:///{(Path(tempfile.mkdtemp()) / 'test.db').as_posix()}"  # never the real DB
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient  # noqa: E402

from backend import main  # noqa: E402
from backend import auth as A  # noqa: E402  (same module object the app uses: backend/ is on sys.path)

client = TestClient(main.app)


def test_security_headers():
    r = client.get("/health")
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    assert "strict-origin" in r.headers["referrer-policy"]


def test_personal_data_not_cached():
    assert client.get("/me/state").headers["cache-control"] == "no-store"


def test_cors_allows_our_site_only():
    ok = client.get("/health", headers={"Origin": "https://edupath-ai-puce.vercel.app"})
    assert ok.headers.get("access-control-allow-origin") == "https://edupath-ai-puce.vercel.app"
    bad = client.get("/health", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in bad.headers


def test_body_size_limit():
    r = client.post("/auth/login", content=b"x" * (main.MAX_BODY + 1), headers={"Content-Type": "application/json"})
    assert r.status_code == 413


def test_docs_off_in_production(monkeypatch):
    monkeypatch.setenv("EDUPATH_ENV", "production")
    prod = importlib.reload(main)
    try:
        c = TestClient(prod.app)
        for path in ("/docs", "/redoc", "/openapi.json"):
            assert c.get(path).status_code == 404, path
        assert c.get("/health").headers.get("strict-transport-security")
    finally:
        monkeypatch.delenv("EDUPATH_ENV")
        importlib.reload(main)


def test_password_hash_strength_and_upgrade():
    h = A.hash_password("Str0ng!pass")
    assert h.startswith(f"pbkdf2_sha256${A.ITERATIONS}$") and A.ITERATIONS >= 600_000
    assert A.verify_password("Str0ng!pass", h) and not A.verify_password("wrong", h)
    assert A.needs_rehash("pbkdf2_sha256$200000$c2FsdA==$aGFzaA==") and not A.needs_rehash(h)


def test_admin_routes_need_admin():
    for path in ("/admin/check", "/admin/stats", "/admin/users", "/admin/users/1", "/admin/export.csv"):
        assert client.get(path).status_code == 401, path  # not logged in
