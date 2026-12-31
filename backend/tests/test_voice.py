import json
from concurrent.futures import ThreadPoolExecutor

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db import database
from app.main import create_app
from app.seed import seed
from app.voice import MAX_AUDIO_BYTES, MAX_BODY_BYTES, SAMPLE, fixture_patch


@pytest.fixture
def setup(tmp_path):
    engine = database(tmp_path / "voice.sqlite3")
    passwords = seed(engine)
    with TestClient(create_app(engine)) as client:
        yield client, engine, passwords
    engine.dispose()


def sign_in(client, passwords, username="sunita"):
    response = client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": passwords[username]},
    )
    assert response.status_code == 200
    return {"Authorization": "Bearer " + response.json()["access_token"]}


def upload_form(audio=b"fake-m4a", mime="audio/mp4", language="mr", ack="true", filename="idea.m4a"):
    return (
        {"audio": (filename, audio, mime)},
        {"language": language, "demo_acknowledged": ack},
    )


@pytest.mark.parametrize(
    ("spoken", "expected"),
    [
        ("माझं budget वीस हजार आहे, packaging आठ रुपये per packet",
         {"available_capital_paise": 2_000_000, "packaging_paise": 800}),
        ("कीमत ₹50 नहीं ₹65", {"price_paise": 6500}),
        ("बचत वीस हजार, किंमत नाही", {"available_capital_paise": 2_000_000}),
        ("₹50 किंमत आणि ₹20,000 बचत", {"available_capital_paise": 2_000_000, "price_paise": 5000}),
        ("papad business, price ₹50 nahi ₹65, budget २०,००० रुपये",
         {"product": "पापड", "available_capital_paise": 2_000_000, "price_paise": 6500}),
    ],
)
def test_fixture_patch_spoken_amounts_and_corrections(spoken, expected):
    assert fixture_patch(spoken) == expected


def test_phase1_routes_require_founder_session(setup):
    client, _, passwords = setup
    supplier = sign_in(client, passwords, "supplier")
    for path, body in [
        ("/api/v1/conversation/extract", {"text": "papad", "profile_revision": 0}),
        ("/api/v1/founder/confirm", {"expected_revision": 0, "fields": {"price_paise": 5000}}),
    ]:
        assert client.post(path, json=body).status_code == 401
        assert client.post(path, headers=supplier, json=body).status_code == 403
    files, data = upload_form()
    assert client.post("/api/v1/voice/transcribe", files=files, data=data).status_code == 401
    assert client.post("/api/v1/voice/transcribe", headers=supplier, files=files, data=data).status_code == 403


def test_transcribe_live_sarvam_languages_and_extension_mapping(setup, monkeypatch):
    client, _, passwords = setup
    headers = sign_in(client, passwords)
    monkeypatch.setenv("SARVAM_API_KEY", "test-sarvam-key")
    captured = {}

    def fake_post(url, **kwargs):
        captured["url"] = url
        captured["headers"] = kwargs["headers"]
        captured["filename"] = kwargs["files"]["file"][0]
        captured["data"] = kwargs["data"]
        return httpx.Response(
            200,
            json={"transcript": "मला पापड विकायचे आहेत.", "language_code": "mr-IN"},
            request=httpx.Request("POST", url),
        )

    monkeypatch.setattr("app.voice.httpx.post", fake_post)
    files, data = upload_form(audio=b"RIFFWAVE", mime="audio/wav", language="mr", filename="idea.wav")
    resp = client.post("/api/v1/voice/transcribe", headers=headers, files=files, data=data)
    assert resp.status_code == 200
    assert resp.json() == {
        "transcript": "मला पापड विकायचे आहेत.",
        "language": "mr",
        "needs_review": True,
        "mode": "live",
        "fallback_reason": None,
    }
    assert captured["url"] == "https://api.sarvam.ai/speech-to-text"
    assert captured["headers"] == {"api-subscription-key": "test-sarvam-key"}
    assert captured["filename"] == "idea.wav"
    assert captured["data"] == {"model": "saaras:v4", "language_code": "mr-IN", "mode": "codemix"}

    # Hindi uses codemix; English uses transcribe.
    for lang, bcp47, expected_mode, text_out in [
        ("hi", "hi-IN", "codemix", "मुझे पापड़ बेचने हैं।"),
        ("en", "en-IN", "transcribe", "I want to sell papad."),
    ]:
        monkeypatch.setattr(
            "app.voice.httpx.post",
            lambda url, _lang=bcp47, _txt=text_out, **kw: (
                captured.update({"data": kw["data"]})
                or httpx.Response(200, json={"transcript": _txt, "language_code": _lang}, request=httpx.Request("POST", url))
            ),
        )
        f, d = upload_form(mime="audio/x-m4a", language=lang)
        r = client.post("/api/v1/voice/transcribe", headers=headers, files=f, data=d)
        assert r.status_code == 200 and r.json()["mode"] == "live" and r.json()["language"] == lang
        assert r.json()["transcript"] == text_out
        assert captured["data"] == {"model": "saaras:v4", "language_code": bcp47, "mode": expected_mode}


def test_transcribe_never_returns_fixture_and_reports_distinct_errors(setup, monkeypatch):
    client, _, passwords = setup
    headers = sign_in(client, passwords)

    # Missing key -> 503 STT_NOT_CONFIGURED
    monkeypatch.setenv("SARVAM_API_KEY", "")
    monkeypatch.setattr("app.voice.key", lambda _name: "")
    files, data = upload_form()
    no_key = client.post("/api/v1/voice/transcribe", headers=headers, files=files, data=data)
    assert no_key.status_code == 503 and no_key.json()["error"]["code"] == "STT_NOT_CONFIGURED"

    monkeypatch.setattr("app.voice.key", lambda name: "test-sarvam-key" if name == "SARVAM_API_KEY" else "")

    for provider_status, expected_status, expected_code, expected_retry in [
        (403, 502, "STT_AUTH_ERROR", False),
        (400, 422, "STT_INVALID_AUDIO", False),
        (429, 429, "STT_QUOTA_EXCEEDED", True),
        (500, 502, "STT_PROVIDER_ERROR", True),
    ]:
        monkeypatch.setattr(
            "app.voice.httpx.post",
            lambda url, _s=provider_status, *_a, **_kw: httpx.Response(_s, json={"error": {"message": "fail"}}, request=httpx.Request("POST", url)),
        )
        r = client.post("/api/v1/voice/transcribe", headers=headers, files=files, data=data)
        assert r.status_code == expected_status
        assert r.json()["error"]["code"] == expected_code
        assert r.json()["error"]["retryable"] is expected_retry
        assert "transcript" not in r.json()

    # Empty transcript -> 422 STT_INVALID_AUDIO
    monkeypatch.setattr(
        "app.voice.httpx.post",
        lambda url, *_a, **_kw: httpx.Response(200, json={"transcript": "   ", "language_code": "mr-IN"}, request=httpx.Request("POST", url)),
    )
    empty = client.post("/api/v1/voice/transcribe", headers=headers, files=files, data=data)
    assert empty.status_code == 422 and empty.json()["error"]["code"] == "STT_INVALID_AUDIO"

    # Timeout/network failure -> 503 STT_NETWORK_ERROR
    def fail_timeout(*_args, **_kwargs):
        raise httpx.TimeoutException("timeout")

    monkeypatch.setattr("app.voice.httpx.post", fail_timeout)
    net = client.post("/api/v1/voice/transcribe", headers=headers, files=files, data=data)
    assert net.status_code == 503 and net.json()["error"]["code"] == "STT_NETWORK_ERROR"
    assert net.json()["error"]["retryable"] is True


def test_transcribe_rejects_sensitive_transcript_output(setup, monkeypatch):
    client, _, passwords = setup
    headers = sign_in(client, passwords)
    monkeypatch.setenv("SARVAM_API_KEY", "test-sarvam-key")
    monkeypatch.setattr(
        "app.voice.httpx.post",
        lambda url, *_a, **_kw: httpx.Response(
            200,
            json={"transcript": "माझा आधार 1234 5678 9012 आहे", "language_code": "mr-IN"},
            request=httpx.Request("POST", url),
        ),
    )
    files, data = upload_form()
    resp = client.post("/api/v1/voice/transcribe", headers=headers, files=files, data=data)
    assert resp.status_code == 422


@pytest.mark.parametrize(
    ("audio", "mime", "language", "ack"),
    [
        (b"", "audio/mp4", "mr", "true"),
        (b"abc", "audio/flac", "mr", "true"),
        (b"abc", "audio/mp4", "fr", "true"),
        (b"abc", "audio/mp4", "mr", "false"),
    ],
)
def test_transcribe_validation_rejects_bad_uploads(setup, audio, mime, language, ack):
    client, _, passwords = setup
    headers = sign_in(client, passwords)
    files, data = upload_form(audio=audio, mime=mime, language=language, ack=ack)
    assert client.post("/api/v1/voice/transcribe", headers=headers, files=files, data=data).status_code == 422


def test_transcribe_size_limit_matches_5mb_spec(setup, monkeypatch):
    client, _, passwords = setup
    headers = sign_in(client, passwords)
    monkeypatch.setattr("app.voice.key", lambda _name: "")
    # 4.5 MB passes upload validation and reaches STT_NOT_CONFIGURED (not 413).
    files, data = upload_form(audio=b"a" * 4_500_000)
    ok = client.post("/api/v1/voice/transcribe", headers=headers, files=files, data=data)
    assert ok.status_code == 503 and ok.json()["error"]["code"] == "STT_NOT_CONFIGURED"
    # Over MAX_BODY_BYTES must return 413.
    big_files, big_data = upload_form(audio=b"a" * (MAX_BODY_BYTES + 10))
    too_big = client.post("/api/v1/voice/transcribe", headers=headers, files=big_files, data=big_data)
    assert too_big.status_code == 413
    assert too_big.json()["error"]["code"] == "UPLOAD_TOO_LARGE"
    assert MAX_AUDIO_BYTES == 5_000_000


def test_extract_filters_null_from_gemini_and_falls_back_cleanly(setup, monkeypatch):
    client, _, passwords = setup
    headers = sign_in(client, passwords)
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")

    def fake_gemini(_url, **_kwargs):
        payload = {
            "product": "पापड",
            "available_capital_paise": 2_000_000,
            "price_paise": 5000,
            "expected_units": None,
        }
        return httpx.Response(
            200,
            json={"candidates": [{"content": {"parts": [{"text": json.dumps(payload)}]}}]},
            request=httpx.Request("POST", _url),
        )

    monkeypatch.setattr("app.voice.httpx.post", fake_gemini)
    resp = client.post(
        "/api/v1/conversation/extract",
        headers=headers,
        json={"text": SAMPLE, "profile_revision": 0},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["mode"] == "live"
    assert body["fallback_reason"] is None
    assert body["proposed_patch"] == {
        "product": "पापड",
        "available_capital_paise": 2_000_000,
        "price_paise": 5000,
    }
    # Extraction never mutates confirmed profile state.
    assert client.get("/api/v1/founder", headers=headers).json()["profile_revision"] == 0

    # If Gemini returns only nulls / invalid data, fall back to labeled fixture instead of 422.
    monkeypatch.setattr(
        "app.voice.httpx.post",
        lambda url, *_a, **_kw: httpx.Response(
            200,
            json={"candidates": [{"content": {"parts": [{"text": '{"expected_units": null}'}]}}]},
            request=httpx.Request("POST", url),
        ),
    )
    fallback = client.post(
        "/api/v1/conversation/extract",
        headers=headers,
        json={"text": SAMPLE, "profile_revision": 0},
    )
    assert fallback.status_code == 200 and fallback.json()["mode"] == "fixture"
    assert fallback.json()["fallback_reason"] == "invalid_response"


def test_extract_never_sends_non_sample_text_to_gemini(setup, monkeypatch):
    client, _, passwords = setup
    headers = sign_in(client, passwords)
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    called = False

    def should_not_call(*_args, **_kwargs):
        nonlocal called
        called = True
        raise AssertionError("Gemini must not receive non-approved text")

    monkeypatch.setattr("app.voice.httpx.post", should_not_call)
    resp = client.post(
        "/api/v1/conversation/extract",
        headers=headers,
        json={"text": "किंमत ₹50 आणि बचत ₹20,000", "profile_revision": 0},
    )
    assert not called
    assert resp.status_code == 200
    assert resp.json()["mode"] == "fixture"
    assert resp.json()["fallback_reason"] == "unapproved_sample"
    assert resp.json()["proposed_patch"] == {
        "available_capital_paise": 2_000_000,
        "price_paise": 5000,
    }


def test_synthetic_unseen_idea_uses_gemini_and_returns_questions(monkeypatch):
    from app.voice import extract
    monkeypatch.setattr('app.voice.key', lambda name: 'test-key' if name == 'GEMINI_API_KEY' else '')
    calls = []
    def fake_gemini(url, **kwargs):
        calls.append(kwargs['json']['contents'][0]['parts'][0]['text'])
        return httpx.Response(200, json={'candidates': [{'content': {'parts': [{'text': json.dumps({
            'proposed_patch': {'product': 'tailoring', 'available_capital_paise': 5000000},
            'questions': ['What sewing equipment do you already have?']
        })}]}}]}, request=httpx.Request('POST', url))
    monkeypatch.setattr('app.voice.httpx.post', fake_gemini)
    result = extract('I want to start a tailoring business with ₹50,000 savings.', True)
    assert result['mode'] == 'live' and result['proposed_patch']['product'] == 'tailoring'
    assert result['questions'] == ['What sewing equipment do you already have?']
    assert len(calls) == 1


def test_provider_failure_never_invents_a_transcript(monkeypatch):
    from app.voice import SttError, transcribe
    monkeypatch.setattr('app.voice.key', lambda _name: '')
    with pytest.raises(SttError) as err:
        transcribe(b'fake-audio', 'audio/mp4', 'hi')
    assert err.value.code == 'STT_NOT_CONFIGURED'
    assert err.value.status_code == 503


def test_phone_repair_is_a_valid_business_idea():
    from app.voice import safe_text
    assert safe_text('I want to start a mobile phone repair shop')
    assert not safe_text('my phone number is 9876543210')


@pytest.mark.parametrize(
    ("text_input", "expected"),
    [
        (SAMPLE, {"product": "पापड", "available_capital_paise": 2_000_000, "price_paise": 5000}),
        ("किंमत ₹50 आणि बचत ₹20,000", {"available_capital_paise": 2_000_000, "price_paise": 5000}),
        ("₹50 किंमत आणि ₹20,000 बचत", {"available_capital_paise": 2_000_000, "price_paise": 5000}),
        ("papad business, price ₹50 nahi ₹65, budget २०,००० रुपये", {"product": "पापड", "available_capital_paise": 2_000_000, "price_paise": 6500}),
        ("बचत वीस हजार, किंमत नाही", {"available_capital_paise": 2_000_000}),
        ("माझी बचत 15000 रुपये आणि 50 रुपये किंमत", {"available_capital_paise": 1_500_000, "price_paise": 5000}),
    ],
)
def test_extract_fixture_handles_order_corrections_and_missing_values(setup, monkeypatch, text_input, expected):
    client, _, passwords = setup
    headers = sign_in(client, passwords)
    monkeypatch.setattr("app.voice.key", lambda _name: "")
    resp = client.post(
        "/api/v1/conversation/extract",
        headers=headers,
        json={"text": text_input, "profile_revision": 0},
    )
    assert resp.status_code == 200
    assert resp.json()["mode"] == "fixture"
    assert resp.json()["proposed_patch"] == expected


@pytest.mark.parametrize(
    "bad_text",
    [
        "email me at sunita@example.com",
        "my phone is 9876543210",
        "call +91 98765 43210",
        "aadhaar 1234 5678 9012",
        "PAN ABCDE1234F",
        "माझा आधार नंबर",
    ],
)
def test_extract_rejects_sensitive_patterns(setup, bad_text):
    client, _, passwords = setup
    headers = sign_in(client, passwords)
    resp = client.post(
        "/api/v1/conversation/extract",
        headers=headers,
        json={"text": bad_text, "profile_revision": 0},
    )
    assert resp.status_code == 422


def test_confirm_persists_across_sessions_and_enforces_revision(setup):
    client, engine, passwords = setup
    headers = sign_in(client, passwords)

    first = client.post(
        "/api/v1/founder/confirm",
        headers=headers,
        json={"expected_revision": 0, "fields": {"product": "पापड", "available_capital_paise": 2_000_000, "price_paise": 5000}},
    )
    assert first.status_code == 200 and first.json()["profile_revision"] == 1

    # Partial update preserves earlier confirmed fields and accepts aligned Phase 2 cost keys.
    second = client.post(
        "/api/v1/founder/confirm",
        headers=headers,
        json={
            "expected_revision": 1,
            "fields": {
                "price_paise": 6500,
                "materials_paise": 2500,
                "packaging_paise": 800,
                "labor_paise": 1000,
                "other_variable_paise": 900,
            },
        },
    )
    assert second.status_code == 200
    assert second.json()["profile_revision"] == 2
    assert second.json()["confirmed_fields"] == {
        "product": "पापड",
        "available_capital_paise": 2_000_000,
        "price_paise": 6500,
        "materials_paise": 2500,
        "packaging_paise": 800,
        "labor_paise": 1000,
        "other_variable_paise": 900,
    }

    # Stale revision fails with 409.
    stale = client.post(
        "/api/v1/founder/confirm",
        headers=headers,
        json={"expected_revision": 1, "fields": {"price_paise": 7000}},
    )
    assert stale.status_code == 409 and stale.json()["error"]["code"] == "STALE_REVISION"
    assert client.post(
        "/api/v1/conversation/extract",
        headers=headers,
        json={"text": SAMPLE, "profile_revision": 1},
    ).status_code == 409

    # Fresh session + restarted app still returns confirmed state.
    with TestClient(create_app(engine)) as restarted:
        fresh = sign_in(restarted, passwords)
        loaded = restarted.get("/api/v1/founder", headers=fresh).json()
        assert loaded == second.json()


def test_confirm_concurrent_revision_has_one_winner(setup):
    client, _, passwords = setup
    headers = sign_in(client, passwords)

    def submit(price):
        return client.post(
            "/api/v1/founder/confirm",
            headers=headers,
            json={"expected_revision": 0, "fields": {"price_paise": price}},
        )

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(submit, (5000, 6500)))
    assert sorted(r.status_code for r in results) == [200, 409]


@pytest.mark.parametrize(
    "fields",
    [
        {},
        {"unknown": 1},
        {"price_paise": 0},
        {"price_paise": -100},
        {"price_paise": True},
        {"expected_units": 0},
        {"product": "   "},
        {"product": "contact 9876543210"},
    ],
)
def test_confirm_rejects_invalid_fields(setup, fields):
    client, _, passwords = setup
    headers = sign_in(client, passwords)
    resp = client.post(
        "/api/v1/founder/confirm",
        headers=headers,
        json={"expected_revision": 0, "fields": fields},
    )
    assert resp.status_code == 422
    assert client.get("/api/v1/founder", headers=headers).json()["profile_revision"] == 0


def test_legacy_sqlite_migration_adds_confirmed_fields_column(tmp_path):
    engine = database(tmp_path / "legacy.sqlite3")
    with Session(engine) as db, db.begin():
        db.execute(text("CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT UNIQUE, password_hash TEXT, role TEXT)"))
        db.execute(text("CREATE TABLE founder_profiles (founder_id TEXT PRIMARY KEY REFERENCES users(id), revision INTEGER)"))
        db.execute(text("CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), expires_at INTEGER)"))
    with TestClient(create_app(engine)) as client:
        assert client.get("/health").status_code == 503
        cols = {row[1] for row in engine.connect().execute(text("PRAGMA table_info(founder_profiles)"))}
        assert "confirmed_fields" in cols
    engine.dispose()
