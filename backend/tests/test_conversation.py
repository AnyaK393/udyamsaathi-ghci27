import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.db import database
from app.main import create_app
from app.seed import seed


@pytest.fixture
def setup(tmp_path):
    engine = database(tmp_path / "conv.sqlite3")
    passwords = seed(engine)
    with TestClient(create_app(engine)) as client:
        yield client, engine, passwords
    engine.dispose()


def sign_in(client, passwords, username="sunita"):
    resp = client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": passwords[username]},
    )
    assert resp.status_code == 200
    return {"Authorization": "Bearer " + resp.json()["access_token"]}


def test_conversation_turn_auth_and_history_forwarding(setup, monkeypatch):
    client, _, passwords = setup
    supplier = sign_in(client, passwords, "supplier")
    body = {
        "message": "I want to start a homemade pickle business.",
        "history": [{"role": "assistant", "content": "Hi Sunita (demo)! What business would you like to start?"}],
        "language": "en",
        "synthetic_acknowledged": True,
    }
    assert client.post("/api/v1/conversation/turn", json=body).status_code == 401
    assert client.post("/api/v1/conversation/turn", headers=supplier, json=body).status_code == 403

    founder = sign_in(client, passwords, "sunita")
    captured = {}

    def fake_gemini(url, **kwargs):
        captured["url"] = url
        captured["json"] = kwargs["json"]
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {
                                    "text": json.dumps(
                                        {
                                            "reply": "A homemade pickle business sounds promising! Are you starting fresh or already making batches for customers?",
                                            "ready_for_summary": False,
                                        }
                                    )
                                }
                            ]
                        }
                    }
                ]
            },
            request=httpx.Request("POST", url),
        )

    monkeypatch.setattr("app.conversation.key", lambda name: "test-gemini-key" if name == "GEMINI_API_KEY" else "")
    monkeypatch.setattr("app.conversation.httpx.post", fake_gemini)

    resp = client.post("/api/v1/conversation/turn", headers=founder, json=body)
    assert resp.status_code == 200
    assert resp.json()["mode"] == "live"
    assert resp.json()["language"] == "en"
    assert resp.json()["ready_for_summary"] is False
    assert "pickle" in resp.json()["reply"].lower()

    system_text = captured["json"]["systemInstruction"]["parts"][0]["text"]
    assert "Sunita (demo)" in system_text
    assert "EXACTLY ONE" in system_text
    assert len(captured["json"]["contents"]) == 2
    assert captured["json"]["contents"][0]["role"] == "model"
    assert captured["json"]["contents"][1]["role"] == "user"


def test_conversation_turn_reports_distinct_errors_and_no_fake_reply(setup, monkeypatch):
    client, _, passwords = setup
    founder = sign_in(client, passwords, "sunita")
    body = {"message": "Tailoring shop", "history": [], "language": "mr", "synthetic_acknowledged": True}

    # Missing key -> 503 CONVERSATION_NOT_CONFIGURED
    monkeypatch.setattr("app.conversation.key", lambda _name: "")
    no_key = client.post("/api/v1/conversation/turn", headers=founder, json=body)
    assert no_key.status_code == 503 and no_key.json()["error"]["code"] == "CONVERSATION_NOT_CONFIGURED"

    monkeypatch.setattr("app.conversation.key", lambda name: "test-key" if name == "GEMINI_API_KEY" else "")
    for status, exp_status, exp_code in [
        (403, 502, "CONVERSATION_AUTH_ERROR"),
        (429, 429, "CONVERSATION_QUOTA_EXCEEDED"),
        (500, 502, "CONVERSATION_PROVIDER_ERROR"),
    ]:
        monkeypatch.setattr(
            "app.conversation.httpx.post",
            lambda url, _s=status, *_a, **_kw: httpx.Response(_s, json={}, request=httpx.Request("POST", url)),
        )
        r = client.post("/api/v1/conversation/turn", headers=founder, json=body)
        assert r.status_code == exp_status and r.json()["error"]["code"] == exp_code
        assert "reply" not in r.json()

    # Sensitive message rejected before reaching Gemini.
    monkeypatch.setattr("app.conversation.httpx.post", lambda *_a, **_kw: (_ for _ in ()).throw(AssertionError("must not call Gemini")))
    assert client.post(
        "/api/v1/conversation/turn",
        headers=founder,
        json={**body, "message": "My Aadhaar is 1234 5678 9012"},
    ).status_code == 422


def test_conversation_turn_accepts_plain_text_gemini_reply(setup, monkeypatch):
    client, _, passwords = setup
    founder = sign_in(client, passwords, "sunita")
    monkeypatch.setattr("app.conversation.key", lambda name: "test-key" if name == "GEMINI_API_KEY" else "")
    monkeypatch.setattr(
        "app.conversation.httpx.post",
        lambda url, *_a, **_kw: httpx.Response(
            200,
            json={
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {"text": "छान कल्पना आहे! तुम्ही हे पापड कोणाला विकणार आहात?"}
                            ]
                        }
                    }
                ]
            },
            request=httpx.Request("POST", url),
        ),
    )
    resp = client.post(
        "/api/v1/conversation/turn",
        headers=founder,
        json={"message": "मला पापड बनवायचे आहेत.", "history": [], "language": "mr", "synthetic_acknowledged": True},
    )
    assert resp.status_code == 200
    assert resp.json() == {
        "mode": "live",
        "reply": "छान कल्पना आहे! तुम्ही हे पापड कोणाला विकणार आहात?",
        "language": "mr",
        "ready_for_summary": False,
    }
