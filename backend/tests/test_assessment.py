import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.db import database
from app.main import create_app
from app.seed import seed


@pytest.fixture
def setup(tmp_path):
    engine = database(tmp_path / "assess.sqlite3")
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


def confirm(client, headers, fields, revision):
    resp = client.post(
        "/api/v1/founder/confirm",
        headers=headers,
        json={"expected_revision": revision, "fields": fields},
    )
    assert resp.status_code == 200
    return resp.json()["profile_revision"]


def test_assessment_incomplete_never_invents_numbers(setup, monkeypatch):
    client, _, passwords = setup
    supplier = sign_in(client, passwords, "supplier")
    assert client.post("/api/v1/conversation/assess", json={"language": "en"}).status_code == 401
    assert client.post("/api/v1/conversation/assess", headers=supplier, json={"language": "en"}).status_code == 403

    founder = sign_in(client, passwords, "sunita")
    monkeypatch.setattr("app.assessment.key", lambda _name: "")
    resp = client.post("/api/v1/conversation/assess", headers=founder, json={"language": "en"})
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "incomplete"
    assert data["unit_economics"]["unit_contribution_paise"] is None
    assert data["capital"]["funding_gap_paise"] is None
    assert len(data["missing_questions"]) >= 1
    assert data["explanation_mode"] == "deterministic"


def test_assessment_loss_making_then_correction_triggers_profitable_recalc(setup, monkeypatch):
    client, _, passwords = setup
    founder = sign_in(client, passwords, "sunita")
    monkeypatch.setattr("app.assessment.key", lambda _name: "")

    # Confirm loss-making papad scenario: cost ₹52 vs price ₹50, 300 units, fixed ₹1,500, capital ₹10,000.
    rev = confirm(
        client,
        founder,
        {
            "business_type": "papad",
            "materials_paise": 2500,
            "packaging_paise": 800,
            "labor_paise": 1000,
            "other_variable_paise": 900,
            "price_paise": 5000,
            "expected_units": 300,
            "fixed_cost_paise": 150000,
            "available_capital_paise": 1_000_000,
        },
        0,
    )
    assert rev == 1

    loss = client.post("/api/v1/conversation/assess", headers=founder, json={"language": "en"}).json()
    assert loss["status"] == "loss_making"
    assert loss["unit_economics"]["unit_contribution_paise"] == -200
    assert loss["unit_economics"]["break_even_units"] is None
    # Estimated monthly need = 5200 * 300 + 150000 = 1,710,000 paise (₹17,100); gap vs ₹10,000 = ₹7,100.
    assert loss["capital"]["estimated_monthly_need_paise"] == 1_710_000
    assert loss["capital"]["funding_gap_paise"] == 710_000
    assert loss["capital"]["status"] == "gap"
    assert all(m["illustrative"] is True and "phone" not in m for m in loss["support_matches"])

    # Conversational correction: founder updates price to ₹65 -> auto-recalculates profitable!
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
                                {
                                    "text": json.dumps(
                                        {
                                            "reply": "Updated price to ₹65 per packet. Are you ready to check your numbers?",
                                            "ready_for_summary": True,
                                            "extracted_updates": {},
                                            "confirmed_updates": {"price_paise": 6500},
                                        }
                                    )
                                }
                            ]
                        }
                    }
                ]
            },
            request=httpx.Request("POST", url),
        ),
    )
    turn = client.post(
        "/api/v1/conversation/turn",
        headers=founder,
        json={"message": "Change my selling price to ₹65.", "language": "en", "synthetic_acknowledged": True},
    )
    assert turn.status_code == 200
    recalc = turn.json()["assessment"]
    assert recalc is not None
    assert recalc["status"] == "profitable"
    assert recalc["unit_economics"]["unit_contribution_paise"] == 1300
    assert recalc["unit_economics"]["margin_percent"] == 20.0
    assert recalc["unit_economics"]["break_even_units"] == 116


def test_assessment_supports_service_business_with_zero_packaging(setup, monkeypatch):
    client, _, passwords = setup
    signup = client.post(
        "/api/v1/auth/signup",
        json={
            "full_name": "Kavita Tailor",
            "username": "kavita_cf06",
            "password": "password123",
            "city": "Pune",
            "role": "founder",
            "language": "mr",
        },
    )
    assert signup.status_code == 201
    headers = {"Authorization": "Bearer " + signup.json()["access_token"]}
    monkeypatch.setattr("app.assessment.key", lambda _name: "")

    confirm(
        client,
        headers,
        {
            "business_type": "tailoring service",
            "materials_paise": 5000,
            "packaging_paise": 0,
            "labor_paise": 10000,
            "other_variable_paise": 2000,
            "price_paise": 35000,
            "expected_units": 40,
            "fixed_cost_paise": 200000,
            "available_capital_paise": 1_500_000,
        },
        0,
    )
    res = client.post("/api/v1/conversation/assess", headers=headers, json={"language": "mr"}).json()
    assert res["status"] == "profitable"
    assert res["unit_economics"]["unit_variable_cost_paise"] == 17000
    assert res["unit_economics"]["unit_contribution_paise"] == 18000
    assert res["unit_economics"]["break_even_units"] == 12
    assert res["capital"]["status"] == "covered"
    assert res["capital"]["funding_gap_paise"] == 0
    assert any("tailor" in m["trade"].lower() or "sewing" in m["trade"].lower() or "fabric" in m["trade"].lower() for m in res["support_matches"])
