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
    assert resp.json()["mode"] == "live"
    assert resp.json()["reply"] == "छान कल्पना आहे! तुम्ही हे पापड कोणाला विकणार आहात?"
    assert resp.json()["language"] == "mr"
    assert resp.json()["ready_for_summary"] is False


def test_memory_persistence_confirmation_correction_and_account_isolation(tmp_path, monkeypatch):
    from sqlalchemy.orm import Session
    from app.db import ConversationTurn, FounderMemoryField, User

    engine = database(tmp_path / "memory.sqlite3")
    passwords = seed(engine)
    monkeypatch.setattr("app.conversation.key", lambda name: "test-key" if name == "GEMINI_API_KEY" else "")

    def queue_gemini(replies):
        remaining = list(replies)

        def fake(url, **_kwargs):
            payload = remaining.pop(0)
            return httpx.Response(
                200,
                json={"candidates": [{"content": {"parts": [{"text": json.dumps(payload)}]}}]},
                request=httpx.Request("POST", url),
            )

        monkeypatch.setattr("app.conversation.httpx.post", fake)

    with TestClient(create_app(engine)) as client:
        sunita = sign_in(client, passwords, "sunita")
        # Create a second independent founder account.
        signup = client.post(
            "/api/v1/auth/signup",
            json={
                "full_name": "Meena Test",
                "username": "meena_cf05",
                "password": "password123",
                "city": "Nashik",
                "role": "founder",
                "language": "hi",
            },
        )
        assert signup.status_code == 201
        meena = {"Authorization": "Bearer " + signup.json()["access_token"]}

        # Initial memory reuses signup info and marks discovery fields unknown.
        initial = client.get("/api/v1/conversation", headers=meena)
        assert initial.status_code == 200
        assert initial.json()["messages"] == []
        assert initial.json()["memory"]["signup"] == {
            "display_name": "Meena Test",
            "city": "Nashik",
            "language": "hi",
        }
        assert "available_capital_paise" in initial.json()["memory"]["unknown_fields"]

        # Turn 1: extract proposed facts (including financial capital -> MUST stay proposed!).
        # Turn 2: confirm capital (500000) and business_type -> promoted to confirmed + synced to profile.
        # Turn 3: AI tries to overwrite confirmed capital with wrong extracted value (99900) -> MUST be blocked!
        # Turn 4: founder explicitly corrects price/capital via confirmed_updates -> MUST update + bump revision!
        queue_gemini([
            {
                "reply": "Great! So you have ₹5,000 capital to start pickles, right?",
                "ready_for_summary": False,
                "extracted_updates": {
                    "business_type": "pickle",
                    "business_stage": "new",
                    "available_capital_paise": 500_000,
                    "team_size": 1,
                },
                "confirmed_updates": {},
            },
            {
                "reply": "Got it, ₹5,000 budget confirmed. What price per jar are you thinking?",
                "ready_for_summary": False,
                "extracted_updates": {},
                "confirmed_updates": {
                    "business_type": "pickle",
                    "available_capital_paise": 500_000,
                },
            },
            {
                "reply": "Do you sell to neighbors yet?",
                "ready_for_summary": False,
                "extracted_updates": {
                    "available_capital_paise": 99_900,
                    "target_customers": "neighbors",
                },
                "confirmed_updates": {},
            },
            {
                "reply": "Updated your budget to ₹8,000. Anything else?",
                "ready_for_summary": False,
                "extracted_updates": {},
                "confirmed_updates": {"available_capital_paise": 800_000},
            },
        ])

        r1 = client.post(
            "/api/v1/conversation/turn",
            headers=sunita,
            json={"message": "I want to start pickles with 5000.", "language": "en", "synthetic_acknowledged": True},
        )
        assert r1.status_code == 200
        assert r1.json()["memory"]["proposed_fields"]["available_capital_paise"] == 500_000
        assert "available_capital_paise" not in r1.json()["memory"]["confirmed_fields"]

        r2 = client.post(
            "/api/v1/conversation/turn",
            headers=sunita,
            json={"message": "Yes, ₹5,000 is right.", "language": "en", "synthetic_acknowledged": True},
        )
        assert r2.status_code == 200
        assert r2.json()["memory"]["confirmed_fields"]["available_capital_paise"] == 500_000
        assert r2.json()["memory"]["confirmed_fields"]["business_type"] == "pickle"
        assert r2.json()["profile_revision"] == 1

        # Unsupported AI extraction must NOT overwrite confirmed capital.
        r3 = client.post(
            "/api/v1/conversation/turn",
            headers=sunita,
            json={"message": "I plan to sell to neighbors.", "language": "en", "synthetic_acknowledged": True},
        )
        assert r3.status_code == 200
        assert r3.json()["memory"]["confirmed_fields"]["available_capital_paise"] == 500_000
        assert r3.json()["memory"]["proposed_fields"]["target_customers"] == "neighbors"

        # Explicit founder correction DOES update confirmed capital & bumps revision.
        r4 = client.post(
            "/api/v1/conversation/turn",
            headers=sunita,
            json={"message": "Actually my budget is ₹8,000 now.", "language": "en", "synthetic_acknowledged": True},
        )
        assert r4.status_code == 200
        assert r4.json()["memory"]["confirmed_fields"]["available_capital_paise"] == 800_000
        assert r4.json()["profile_revision"] == 2
        assert client.get("/api/v1/founder", headers=sunita).json()["confirmed_fields"]["available_capital_paise"] == 800_000

        # Account isolation: Meena sees zero messages and zero memory from Sunita.
        meena_state = client.get("/api/v1/conversation", headers=meena).json()
        assert meena_state["messages"] == []
        assert meena_state["memory"]["confirmed_fields"] == {}
        assert meena_state["memory"]["proposed_fields"] == {}

    # Simulated app restart: fresh app instance + new login resumes all 8 turns & memory.
    with TestClient(create_app(engine)) as restarted:
        sunita_fresh = sign_in(restarted, passwords, "sunita")
        resumed = restarted.get("/api/v1/conversation", headers=sunita_fresh).json()
        assert len(resumed["messages"]) == 8
        assert resumed["memory"]["confirmed_fields"]["available_capital_paise"] == 800_000
        assert resumed["memory"]["fields"]["available_capital_paise"]["status"] == "confirmed"
        assert resumed["memory"]["fields"]["target_customers"]["status"] == "proposed"
        assert resumed["memory"]["fields"]["challenges"]["status"] == "unknown"

        # Memory route is readable for future Capital / My Docs / Network integration.
        mem_only = restarted.get("/api/v1/conversation/memory", headers=sunita_fresh).json()
        assert mem_only["memory"]["confirmed_fields"]["business_type"] == "pickle"

    # Failed turn does NOT persist the user message.
    with TestClient(create_app(engine)) as restarted:
        sunita_fresh = sign_in(restarted, passwords, "sunita")
        monkeypatch.setattr(
            "app.conversation.httpx.post",
            lambda url, *_a, **_kw: httpx.Response(500, request=httpx.Request("POST", url)),
        )
        fail = restarted.post(
            "/api/v1/conversation/turn",
            headers=sunita_fresh,
            json={"message": "Should not save", "language": "en", "synthetic_acknowledged": True},
        )
        assert fail.status_code == 502
        assert len(restarted.get("/api/v1/conversation", headers=sunita_fresh).json()["messages"]) == 8

    # Seed --reset clears conversation turns & founder memory for demo founder.
    seed(engine, reset=True)
    with Session(engine) as db:
        sunita_id = db.query(User).filter_by(username="sunita").one().id
        assert db.query(ConversationTurn).filter_by(founder_id=sunita_id).count() == 0
        assert db.query(FounderMemoryField).filter_by(founder_id=sunita_id).count() == 0
    engine.dispose()
