import base64

import httpx
import pytest
from fastapi.testclient import TestClient

from app.db import database
from app.main import create_app
from app.seed import seed
from app.tts import chunk_text


@pytest.fixture
def setup(tmp_path):
    engine = database(tmp_path / "tts.sqlite3")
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


def test_chunk_text_preserves_full_content_without_truncation():
    long_text = " ".join(f"वाक्य क्रमांक {i} म्हणजे व्यवसायाचा महत्त्वाचा भाग आहे।" for i in range(1, 90))
    assert len(long_text) > 2500
    chunks = chunk_text(long_text, max_chars=2400)
    assert len(chunks) >= 2
    assert all(len(c) <= 2400 for c in chunks)
    assert " ".join(chunks) == long_text


def test_voice_speak_auth_multilingual_and_chunking(setup, monkeypatch):
    client, _, passwords = setup
    supplier = sign_in(client, passwords, "supplier")
    body = {"text": "नमस्कार! मी उद्यमसाथी आहे.", "language": "mr", "pace": 1.0}
    assert client.post("/api/v1/voice/speak", json=body).status_code == 401
    assert client.post("/api/v1/voice/speak", headers=supplier, json=body).status_code == 403

    founder = sign_in(client, passwords, "sunita")
    calls = []

    def fake_post(url, **kwargs):
        calls.append((url, kwargs["headers"], kwargs["json"]))
        raw = f"MP3-{len(calls)}".encode()
        return httpx.Response(
            200,
            json={"audios": [base64.b64encode(raw).decode()]},
            request=httpx.Request("POST", url),
        )

    monkeypatch.setattr("app.tts.key", lambda name: "test-sarvam-key" if name == "SARVAM_API_KEY" else "")
    monkeypatch.setattr("app.tts.httpx.post", fake_post)

    # Single multilingual call
    resp = client.post("/api/v1/voice/speak", headers=founder, json=body)
    assert resp.status_code == 200
    assert resp.headers["content-type"] == "audio/mpeg"
    assert resp.headers["cache-control"] == "no-store"
    assert resp.content == b"MP3-1"
    assert calls[0][0] == "https://api.sarvam.ai/text-to-speech"
    assert calls[0][1]["api-subscription-key"] == "test-sarvam-key"
    assert calls[0][2]["model"] == "bulbul:v3"
    assert calls[0][2]["language_code"] == "mr-IN"
    assert calls[0][2]["output_audio_codec"] == "mp3"

    # Long response splits into 2 chunks and concatenates both MP3 payloads.
    long_reply = ("This is a helpful business explanation sentence. " * 60).strip()
    assert len(long_reply) > 2500
    calls.clear()
    long_resp = client.post("/api/v1/voice/speak", headers=founder, json={"text": long_reply, "language": "en"})
    assert long_resp.status_code == 200
    assert len(calls) == 2
    assert long_resp.content == b"MP3-1MP3-2"
    assert calls[0][2]["language_code"] == "en-IN"


def test_voice_speak_distinct_errors(setup, monkeypatch):
    client, _, passwords = setup
    founder = sign_in(client, passwords, "sunita")
    body = {"text": "नमस्ते!", "language": "hi"}

    monkeypatch.setattr("app.tts.key", lambda _name: "")
    no_key = client.post("/api/v1/voice/speak", headers=founder, json=body)
    assert no_key.status_code == 503 and no_key.json()["error"]["code"] == "TTS_NOT_CONFIGURED"

    monkeypatch.setattr("app.tts.key", lambda name: "test-key" if name == "SARVAM_API_KEY" else "")
    for status, exp_status, exp_code in [
        (403, 502, "TTS_AUTH_ERROR"),
        (429, 429, "TTS_QUOTA_EXCEEDED"),
        (400, 422, "TTS_INVALID_INPUT"),
        (500, 502, "TTS_PROVIDER_ERROR"),
    ]:
        monkeypatch.setattr(
            "app.tts.httpx.post",
            lambda url, _s=status, *_a, **_kw: httpx.Response(_s, json={}, request=httpx.Request("POST", url)),
        )
        r = client.post("/api/v1/voice/speak", headers=founder, json=body)
        assert r.status_code == exp_status and r.json()["error"]["code"] == exp_code

    def fail_timeout(*_a, **_kw):
        raise httpx.TimeoutException("timeout")

    monkeypatch.setattr("app.tts.httpx.post", fail_timeout)
    net = client.post("/api/v1/voice/speak", headers=founder, json=body)
    assert net.status_code == 503 and net.json()["error"]["code"] == "TTS_NETWORK_ERROR"
