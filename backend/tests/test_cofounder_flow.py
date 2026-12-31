"""CF-08 end-to-end integration test for the complete Co-Founder workflow."""
import base64
import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.db import database
from app.main import create_app
from app.seed import seed


@pytest.fixture
def env(tmp_path):
    db_path = tmp_path / "cf08.sqlite3"
    engine = database(db_path)
    passwords = seed(engine)
    with TestClient(create_app(engine)) as client:
        yield client, engine, passwords, db_path
    engine.dispose()


def _headers(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def test_complete_cofounder_pipeline_persistence_isolation_and_failures(env, monkeypatch):
    client, _, passwords, db_path = env

    # 1. Signup a fresh authenticated founder (isolated from demo sunita).
    signup = client.post(
        "/api/v1/auth/signup",
        json={
            "full_name": "Riya Patel",
            "username": "riya_cf08",
            "password": "password123",
            "city": "Nashik",
            "role": "founder",
            "language": "hi",
        },
    )
    assert signup.status_code == 201
    riya = _headers(signup.json()["access_token"])

    # Enable mocked live keys for Sarvam & Gemini.
    monkeypatch.setattr("app.voice.key", lambda name: "sarvam-key" if name == "SARVAM_API_KEY" else "")
    monkeypatch.setattr("app.tts.key", lambda name: "sarvam-key" if name == "SARVAM_API_KEY" else "")
    monkeypatch.setattr("app.conversation.key", lambda name: "gemini-key" if name == "GEMINI_API_KEY" else "")
    monkeypatch.setattr("app.assessment.key", lambda name: "gemini-key" if name == "GEMINI_API_KEY" else "")
    monkeypatch.setattr("app.roadmap.key", lambda name: "gemini-key" if name == "GEMINI_API_KEY" else "")

    # 2-7. Route mocked HTTP calls by URL because all modules share the same httpx module.
    seen_histories = []
    assess_prompt = {}
    fake_mp3 = bytes([0xFF, 0xFB, 0x90, 0x64]) + b"\x00" * 64
    roadmap_body = {
        "summary": "नाशिक में सोलर लालटेन रिपेयरिंग के लिए आपका गणित सकारात्मक है।",
        "roadmap": [
            {"phase": "महीना 1", "title": "पार्ट्स सत्यापन", "goal": "स्थायी विक्रेता चुनें।"},
            {"phase": "महीना 2", "title": "ग्राहक आधार", "goal": "50 ग्राहकों तक पहुँचें।"},
            {"phase": "महीना 3", "title": "विस्तार", "goal": "नियमित सेवा पैकेज बनाएं।"},
        ],
        "actions": [
            {"title": "बैटरी विक्रेता से दर पूछें", "why": "लागत नियंत्रण", "timeframe": "3 दिन", "route": "network"},
            {"title": "स्थानीय ग्राहकों से बात करें", "why": "मांग पुष्टि", "timeframe": "5 दिन", "route": "none"},
            {"title": "उपलब्ध ₹10000 की योजना जांचें", "why": "नकदी सुरक्षा", "timeframe": "इस सप्ताह", "route": "capital"},
        ],
    }

    def fake_http(url, *_a, **kw):
        if "speech-to-text" in url:
            return httpx.Response(
                200,
                json={"transcript": "मैं सोलर लालटेन रिपेयरिंग शुरू करना चाहती हूँ, बचत ₹10000 है।"},
                request=httpx.Request("POST", url),
            )
        if "text-to-speech" in url:
            return httpx.Response(
                200,
                json={"audios": [base64.b64encode(fake_mp3).decode()]},
                request=httpx.Request("POST", url),
            )
        body = kw["json"]
        if "systemInstruction" in body:
            seen_histories.append(body["contents"])
            turn_num = len(seen_histories)
            if turn_num == 1:
                payload = {
                    "reply": "अच्छा विचार है! क्या आप ₹10000 बचत और सोलर रिपेयरिंग की पुष्टि करती हैं?",
                    "ready_for_summary": False,
                    "facts": [
                        {"field": "business_type", "text_value": "solar lantern repair", "state": "proposed"},
                        {"field": "business_stage", "text_value": "new", "state": "proposed"},
                        {"field": "available_capital_paise", "int_value": 1_000_000, "state": "proposed"},
                    ],
                }
            elif turn_num == 2:
                payload = {
                    "reply": "समझ गई, सब जानकारी पक्की हुई। अब कीमत या लागत में कोई बदलाव करना है?",
                    "ready_for_summary": True,
                    "facts": [
                        {"field": "business_type", "text_value": "solar lantern repair", "state": "confirmed"},
                        {"field": "available_capital_paise", "int_value": 1_000_000, "state": "confirmed"},
                        {"field": "price_paise", "int_value": 5000, "state": "confirmed"},
                        {"field": "materials_paise", "int_value": 3000, "state": "confirmed"},
                        {"field": "packaging_paise", "int_value": 0, "state": "confirmed"},
                        {"field": "labor_paise", "int_value": 1500, "state": "confirmed"},
                        {"field": "other_variable_paise", "int_value": 1000, "state": "confirmed"},
                        {"field": "expected_units", "int_value": 100, "state": "confirmed"},
                        {"field": "fixed_cost_paise", "int_value": 100000, "state": "confirmed"},
                    ],
                }
            else:
                payload = {
                    "reply": "कीमत ₹80 अपडेट कर दी गई है। क्या अब आपका रोडमॅप देखें?",
                    "ready_for_summary": True,
                    "facts": [
                        {"field": "price_paise", "int_value": 8000, "state": "confirmed"},
                    ],
                }
            return httpx.Response(
                200,
                json={"candidates": [{"content": {"parts": [{"text": json.dumps(payload)}]}}]},
                request=httpx.Request("POST", url),
            )
        prompt_text = body["contents"][0]["parts"][0]["text"]
        props = body["generationConfig"]["responseSchema"]["properties"]
        if "explanation" in props:
            assess_prompt["text"] = prompt_text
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
                                                "explanation": "प्रति रिपेयर ₹25.00 का सकारात्मक योगदान है।",
                                                "seasonal_opportunities": "मानसून के बाद मांग बढ़ सकती है।",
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
        if "actions" in props:
            return httpx.Response(
                200,
                json={"candidates": [{"content": {"parts": [{"text": json.dumps(roadmap_body)}]}}]},
                request=httpx.Request("POST", url),
            )
        raise AssertionError(f"Unexpected schema properties: {props}")

    monkeypatch.setattr("httpx.post", fake_http)
    audio_bytes = b"\x00\x00\x00\x1cftypisom" + b"\x01" * 2048
    transcribed = client.post(
        "/api/v1/voice/transcribe",
        headers=riya,
        files={"audio": ("clip.m4a", audio_bytes, "audio/mp4")},
        data={"language": "hi", "demo_acknowledged": "true"},
    )
    assert transcribed.status_code == 200
    transcript = transcribed.json()["transcript"]
    assert "सोलर" in transcript

    t1 = client.post(
        "/api/v1/conversation/turn",
        headers=riya,
        json={"message": transcript, "language": "hi", "synthetic_acknowledged": True},
    )
    assert t1.status_code == 200
    assert t1.json()["memory"]["proposed_fields"]["available_capital_paise"] == 1_000_000

    # Turn 2 confirms loss-making numbers (₹50 price vs ₹55 cost -> -₹5/unit).
    t2 = client.post(
        "/api/v1/conversation/turn",
        headers=riya,
        json={"message": "हाँ, कीमत 50 और खर्च 55 है।", "language": "hi", "synthetic_acknowledged": True},
    )
    assert t2.status_code == 200
    assert len(seen_histories[1]) >= 3  # Prior turn preserved in context.
    assert t2.json()["assessment"]["status"] == "loss_making"
    assert t2.json()["assessment"]["unit_economics"]["unit_contribution_paise"] == -500

    # 4. Sarvam TTS speaks full reply as MP3.
    spoken = client.post(
        "/api/v1/voice/speak",
        headers=riya,
        json={"text": t2.json()["reply"], "language": "hi", "pace": 1.0},
    )
    assert spoken.status_code == 200
    assert spoken.headers["content-type"] == "audio/mpeg"
    assert spoken.content == fake_mp3

    # 5. Conversational price correction triggers immediate recalculation (₹80 vs ₹55 -> +₹25, 31.25%, BE 40).
    t3 = client.post(
        "/api/v1/conversation/turn",
        headers=riya,
        json={"message": "कीमत बढ़ाकर ₹80 कर दो।", "language": "hi", "synthetic_acknowledged": True},
    )
    assert t3.status_code == 200
    recalc = t3.json()["assessment"]
    assert recalc["status"] == "profitable"
    assert recalc["unit_economics"]["unit_contribution_paise"] == 2500
    assert recalc["unit_economics"]["break_even_units"] == 40

    # 6. Business assessment prompt uses rupees (not raw paise) and Devanagari instruction.
    assess = client.post("/api/v1/conversation/assess", headers=riya, json={"language": "hi"})
    assert assess.status_code == 200
    assert assess.json()["explanation_mode"] == "live"
    assert "₹10000.00" in assess_prompt["text"]
    assert "1000000" not in assess_prompt["text"]
    assert "Devanagari" in assess_prompt["text"]

    # 7. Roadmap generation with 3 tailored actionable steps.
    rm = client.post("/api/v1/conversation/roadmap", headers=riya, json={"language": "hi"})
    assert rm.status_code == 200, rm.text
    assert len(rm.json()["roadmap"]["actions"]) == 3
    assert [a["route"] for a in rm.json()["roadmap"]["actions"]] == ["/network", None, "/capital"]
    toggled = client.patch(
        "/api/v1/conversation/roadmap/actions/a2",
        headers=riya,
        json={"status": "completed"},
    )
    assert toggled.status_code == 200
    assert toggled.json()["roadmap"]["actions"][1]["status"] == "completed"

    # 8. App restart resumes conversation, memory, and roadmap action status.
    engine2 = database(db_path)
    try:
        with TestClient(create_app(engine2)) as client2:
            resumed = client2.get("/api/v1/conversation", headers=riya).json()
            assert len(resumed["messages"]) == 6
            assert resumed["memory"]["confirmed_fields"]["price_paise"] == 8000
            rm_resumed = client2.get("/api/v1/conversation/roadmap", headers=riya).json()["roadmap"]
            assert rm_resumed["actions"][1]["status"] == "completed"

            # 9. Account isolation: demo sunita sees none of Riya's turns, memory, or roadmap.
            sunita_tok = client2.post(
                "/api/v1/auth/login",
                json={"username": "sunita", "password": passwords["sunita"]},
            ).json()["access_token"]
            sunita = _headers(sunita_tok)
            assert client2.get("/api/v1/conversation", headers=sunita).json()["messages"] == []
            assert client2.get("/api/v1/conversation/roadmap", headers=sunita).json()["roadmap"] is None
    finally:
        engine2.dispose()

    # 10. Provider failure handling: no silent hardcoded AI fallback on STT/Gemini/TTS/Roadmap.
    def boom(*_a, **_kw):
        raise httpx.ConnectError("down")

    monkeypatch.setattr("httpx.post", boom)

    assert client.post(
        "/api/v1/voice/transcribe",
        headers=riya,
        files={"audio": ("clip.m4a", audio_bytes, "audio/mp4")},
        data={"language": "hi", "demo_acknowledged": "true"},
    ).json()["error"]["code"] == "STT_NETWORK_ERROR"
    assert client.post(
        "/api/v1/conversation/turn",
        headers=riya,
        json={"message": "हैलो", "language": "hi", "synthetic_acknowledged": True},
    ).json()["error"]["code"] == "CONVERSATION_NETWORK_ERROR"
    assert client.post(
        "/api/v1/voice/speak",
        headers=riya,
        json={"text": "नमस्ते", "language": "hi"},
    ).json()["error"]["code"] == "TTS_NETWORK_ERROR"
    assert client.post(
        "/api/v1/conversation/roadmap",
        headers=riya,
        json={"language": "hi"},
    ).json()["error"]["code"] == "ROADMAP_NETWORK_ERROR"
