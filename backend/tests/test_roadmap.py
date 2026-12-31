import json

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.db import FounderRoadmap, database
from app.main import create_app
from app.seed import seed


@pytest.fixture
def setup(tmp_path):
    db_path = tmp_path / "roadmap.sqlite3"
    engine = database(db_path)
    passwords = seed(engine)
    with TestClient(create_app(engine)) as client:
        yield client, engine, passwords, db_path
    engine.dispose()


def sign_in(client, passwords, username="sunita"):
    resp = client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": passwords[username]},
    )
    assert resp.status_code == 200
    return {"Authorization": "Bearer " + resp.json()["access_token"]}


def _gemini_response(url, body_obj, status_code=200):
    return httpx.Response(
        status_code,
        json={"candidates": [{"content": {"parts": [{"text": json.dumps(body_obj)}]}}]},
        request=httpx.Request("POST", url),
    )


def _valid_payload(route_override=None):
    return {
        "summary": "Your homemade papad plan looks promising once unit packaging costs are confirmed.",
        "roadmap": [
            {"phase": "Month 1", "title": "Validate demand", "goal": "Sell 30 trial packs to nearby households."},
            {"phase": "Month 2-3", "title": "Stabilize supply", "goal": "Lock repeatable packaging and ingredient pricing."},
            {"phase": "Month 4-6", "title": "Grow sales", "goal": "Add 3 local kirana stores in Hadapsar."},
        ],
        "actions": [
            {"title": "Compare pouch quotes", "why": "Packaging drives unit margin", "timeframe": "3 days", "route": route_override or "network"},
            {"title": "Test price with 5 buyers", "why": "Confirms willingness to pay", "timeframe": "This week", "route": "none"},
            {"title": "Check pilot cash gap", "why": "Protects working capital", "timeframe": "This week", "route": "capital"},
        ],
    }


def test_roadmap_auth_and_role_isolation(setup):
    client, _, passwords, _ = setup
    assert client.get("/api/v1/conversation/roadmap").status_code == 401
    assert client.post("/api/v1/conversation/roadmap", json={"language": "en"}).status_code == 401
    assert client.patch("/api/v1/conversation/roadmap/actions/a1", json={"status": "completed"}).status_code == 401

    supplier = sign_in(client, passwords, "supplier")
    assert client.get("/api/v1/conversation/roadmap", headers=supplier).status_code == 403
    assert client.post("/api/v1/conversation/roadmap", headers=supplier, json={"language": "en"}).status_code == 403
    assert client.patch("/api/v1/conversation/roadmap/actions/a1", headers=supplier, json={"status": "completed"}).status_code == 403


def test_roadmap_generate_persist_toggle_stale_and_reset(setup, monkeypatch):
    client, engine, passwords, db_path = setup
    founder = sign_in(client, passwords, "sunita")

    # Initially null
    assert client.get("/api/v1/conversation/roadmap", headers=founder).json() == {"mode": "live", "roadmap": None}

    monkeypatch.setattr("app.roadmap.key", lambda name: "test-key" if name == "GEMINI_API_KEY" else "")
    monkeypatch.setattr(
        "app.roadmap.httpx.post",
        lambda url, *_a, **_kw: _gemini_response(url, _valid_payload()),
    )

    created = client.post("/api/v1/conversation/roadmap", headers=founder, json={"language": "en"})
    assert created.status_code == 200
    roadmap = created.json()["roadmap"]
    assert roadmap["stale"] is False
    assert len(roadmap["actions"]) == 3
    assert roadmap["actions"][0]["route"] == "/network"
    assert roadmap["actions"][1]["route"] is None
    assert roadmap["actions"][2]["route"] == "/capital"
    assert roadmap["actions"][0]["status"] == "pending"
    assert roadmap["spoken_summary"]

    # Toggle completion status on a1; 404 on unknown id
    missing = client.patch("/api/v1/conversation/roadmap/actions/nope", headers=founder, json={"status": "completed"})
    assert missing.status_code == 404
    toggled = client.patch("/api/v1/conversation/roadmap/actions/a1", headers=founder, json={"status": "completed"})
    assert toggled.status_code == 200
    assert toggled.json()["roadmap"]["actions"][0]["status"] == "completed"

    # Persist across a fresh app instance (restart)
    engine2 = database(db_path)
    try:
        with TestClient(create_app(engine2)) as client2:
            reloaded = client2.get("/api/v1/conversation/roadmap", headers=founder)
            assert reloaded.status_code == 200
            assert reloaded.json()["roadmap"]["actions"][0]["status"] == "completed"
    finally:
        engine2.dispose()

    # Account isolation: another founder sees None
    signup = client.post(
        "/api/v1/auth/signup",
        json={
            "full_name": "Meera Demo",
            "username": "meera_cf07",
            "password": "password123",
            "city": "Pune",
            "role": "founder",
            "language": "en",
        },
    )
    assert signup.status_code == 201
    other_headers = {"Authorization": "Bearer " + signup.json()["access_token"]}
    assert client.get("/api/v1/conversation/roadmap", headers=other_headers).json()["roadmap"] is None

    # Profile revision bump marks roadmap stale
    confirm = client.post(
        "/api/v1/founder/confirm",
        headers=founder,
        json={"expected_revision": 0, "fields": {"price_paise": 6500}},
    )
    assert confirm.status_code == 200
    stale = client.get("/api/v1/conversation/roadmap", headers=founder).json()["roadmap"]
    assert stale["stale"] is True

    # seed --reset clears founder_roadmaps
    seed(engine, reset=True)
    with Session(engine) as db:
        assert db.query(FounderRoadmap).count() == 0


def test_roadmap_prompt_uses_rupees_not_raw_paise(setup, monkeypatch):
    client, _, passwords, _ = setup
    founder = sign_in(client, passwords, "sunita")
    assert client.post(
        "/api/v1/founder/confirm",
        headers=founder,
        json={"expected_revision": 0, "fields": {"available_capital_paise": 1_500_000, "materials_paise": 5000}},
    ).status_code == 200

    captured = {}

    def fake_post(url, *_a, **kw):
        captured["prompt"] = kw["json"]["contents"][0]["parts"][0]["text"]
        return _gemini_response(url, _valid_payload())

    monkeypatch.setattr("app.roadmap.key", lambda name: "test-key" if name == "GEMINI_API_KEY" else "")
    monkeypatch.setattr("app.roadmap.httpx.post", fake_post)
    assert client.post("/api/v1/conversation/roadmap", headers=founder, json={"language": "mr"}).status_code == 200
    assert "₹15000" in captured["prompt"]
    assert "₹50" in captured["prompt"]
    assert "1500000" not in captured["prompt"]
    assert "Devanagari" in captured["prompt"]


def test_roadmap_sanitizes_unknown_route_and_rejects_wrong_action_count(setup, monkeypatch):
    client, _, passwords, _ = setup
    founder = sign_in(client, passwords, "sunita")
    monkeypatch.setattr("app.roadmap.key", lambda name: "test-key" if name == "GEMINI_API_KEY" else "")

    # Unknown route becomes None (no dead link)
    monkeypatch.setattr(
        "app.roadmap.httpx.post",
        lambda url, *_a, **_kw: _gemini_response(url, _valid_payload(route_override="/fake-page")),
    )
    ok = client.post("/api/v1/conversation/roadmap", headers=founder, json={"language": "en"})
    assert ok.status_code == 200
    assert ok.json()["roadmap"]["actions"][0]["route"] is None

    # Fewer than 3 actions -> provider error (never silently invent)
    bad_payload = _valid_payload()
    bad_payload["actions"] = bad_payload["actions"][:2]
    monkeypatch.setattr(
        "app.roadmap.httpx.post",
        lambda url, *_a, **_kw: _gemini_response(url, bad_payload),
    )
    bad = client.post("/api/v1/conversation/roadmap", headers=founder, json={"language": "en"})
    assert bad.status_code == 502
    assert bad.json()["error"]["code"] == "ROADMAP_PROVIDER_ERROR"


def test_roadmap_distinct_provider_errors(setup, monkeypatch):
    client, _, passwords, _ = setup
    founder = sign_in(client, passwords, "sunita")

    monkeypatch.setattr("app.roadmap.key", lambda _name: "")
    r = client.post("/api/v1/conversation/roadmap", headers=founder, json={"language": "en"})
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "ROADMAP_NOT_CONFIGURED"

    monkeypatch.setattr("app.roadmap.key", lambda name: "test-key" if name == "GEMINI_API_KEY" else "")
    monkeypatch.setattr(
        "app.roadmap.httpx.post",
        lambda url, *_a, **_kw: httpx.Response(401, request=httpx.Request("POST", url)),
    )
    r = client.post("/api/v1/conversation/roadmap", headers=founder, json={"language": "en"})
    assert r.status_code == 502
    assert r.json()["error"]["code"] == "ROADMAP_AUTH_ERROR"

    monkeypatch.setattr(
        "app.roadmap.httpx.post",
        lambda url, *_a, **_kw: httpx.Response(429, request=httpx.Request("POST", url)),
    )
    r = client.post("/api/v1/conversation/roadmap", headers=founder, json={"language": "en"})
    assert r.status_code == 429
    assert r.json()["error"]["code"] == "ROADMAP_QUOTA_EXCEEDED"

    def raise_timeout(*_a, **_kw):
        raise httpx.TimeoutException("timeout")

    monkeypatch.setattr("app.roadmap.httpx.post", raise_timeout)
    r = client.post("/api/v1/conversation/roadmap", headers=founder, json={"language": "en"})
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "ROADMAP_NETWORK_ERROR"
