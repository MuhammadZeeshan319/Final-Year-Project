"""
Email codes (backend/mailer.py): which route is used, and that the Brevo HTTPS route sends the right request.
Fake HTTP responses - no email is sent and no key is needed.
"""
import importlib.util

import pytest

from conftest import ROOT

# A private copy of the module: backend/test_api.py replaces mailer.send_code with a capture function, and that
# replacement must not leak into these tests (or the other way round).
_spec = importlib.util.spec_from_file_location("mailer_under_test", ROOT / "backend" / "mailer.py")
mailer = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(mailer)

ALL = ("EDUPATH_BREVO_API_KEY", "EDUPATH_MAIL_SENDER", "EDUPATH_SMTP_HOST", "EDUPATH_SMTP_USER", "EDUPATH_SMTP_PASSWORD")


class FakeResponse:
    def __init__(self, status, text=""):
        self.status_code, self.text = status, text


@pytest.fixture
def env(monkeypatch):
    for k in ALL:
        monkeypatch.delenv(k, raising=False)
    return monkeypatch


def test_no_settings_prints_the_code(env, capsys):
    assert not mailer.configured()
    mailer.send_code("s@example.com", "123456", "verify", 10)
    assert "123456" in capsys.readouterr().out


def test_brevo_is_used_when_its_key_is_set(env):
    env.setenv("EDUPATH_BREVO_API_KEY", "test-key")
    env.setenv("EDUPATH_MAIL_SENDER", "team@example.com")
    env.setenv("EDUPATH_SMTP_HOST", "smtp.example.com")  # SMTP must NOT be tried when Brevo is configured
    sent = {}

    def fake_post(url, timeout, headers, json):  # noqa: A002
        sent.update(url=url, headers=headers, body=json)
        return FakeResponse(201)
    env.setattr(mailer.httpx, "post", fake_post)
    env.setattr(mailer, "_send_smtp", lambda *a: pytest.fail("SMTP used although Brevo is configured"))
    mailer.send_code("student@example.com", "654321", "reset", 10)
    assert sent["url"] == mailer.BREVO_URL and sent["headers"]["api-key"] == "test-key"
    assert sent["body"]["sender"]["email"] == "team@example.com"
    assert sent["body"]["to"] == [{"email": "student@example.com"}]
    assert sent["body"]["subject"] == mailer.SUBJECTS["reset"] and "654321" in sent["body"]["textContent"]


def test_brevo_errors_become_mail_errors(env):
    env.setenv("EDUPATH_BREVO_API_KEY", "test-key")
    env.setenv("EDUPATH_SMTP_USER", "team@example.com")  # sender falls back to the SMTP user
    env.setattr(mailer.httpx, "post", lambda *a, **k: FakeResponse(400, "sender not verified"))
    with pytest.raises(mailer.MailError, match="400"):
        mailer.send_code("s@example.com", "1", "verify", 10)
