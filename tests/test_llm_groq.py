"""
Groq provider (llm._Groq) with fake HTTP responses - no API key or network needed.
Checks the request it sends, that valid JSON is used, and that rate limits / bad JSON fall back to the rules.
"""
import json

import httpx
import pytest

import llm

CANDIDATES = [{"id": "q1", "text": "Do you like building things?", "options": [{"label": "Yes"}, {"label": "No"}]},
              {"id": "q2", "text": "Do you like people?", "options": [{"label": "Yes"}, {"label": "No"}]}]
RANKED = [{"title": "Engineer", "points": 3, "match": 0.6}]


class FakeResponse:
    def __init__(self, status, content):
        self.status_code, self._content = status, content

    def raise_for_status(self):
        if self.status_code >= 400:
            raise httpx.HTTPStatusError("error", request=None, response=None)

    def json(self):
        return {"choices": [{"message": {"content": self._content}}]}


@pytest.fixture
def groq(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test-key")
    provider = llm._Groq()
    monkeypatch.setattr(llm, "_provider", provider)
    sent = {}

    def respond(status, content):
        def fake_post(url, timeout, headers, json):  # noqa: A002 - mirrors httpx.post's keyword
            sent.update(url=url, headers=headers, body=json)
            return FakeResponse(status, content)
        monkeypatch.setattr(llm.httpx, "post", fake_post)
    return provider, respond, sent


def test_valid_reply_is_used(groq):
    provider, respond, sent = groq
    respond(200, json.dumps({"question_id": "q2", "question_text": "Do you enjoy working with people?"}))
    out = llm.choose("Engineering & Tech", RANKED, [], CANDIDATES)
    assert out == {"id": "q2", "text": "Do you enjoy working with people?"}
    assert sent["url"].startswith("https://api.groq.com/") and sent["headers"]["Authorization"] == "Bearer test-key"
    assert sent["body"]["response_format"] == {"type": "json_object"}
    assert "JSON Schema" in sent["body"]["messages"][0]["content"]  # JSON mode needs the schema in the prompt


@pytest.mark.parametrize("status,content", [(429, ""), (500, ""), (200, "not json"), (200, json.dumps({"wrong": 1})),
                                            (200, json.dumps({"question_id": "q9", "question_text": "Invented?"}))])
def test_problems_fall_back_to_rules(groq, status, content):
    provider, respond, _ = groq
    respond(status, content)
    assert llm.choose("Engineering & Tech", RANKED, [], CANDIDATES) is None


def test_missing_key_means_no_provider(monkeypatch):
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    monkeypatch.setattr(llm, "PROVIDER", "groq")
    assert llm._make() is None
