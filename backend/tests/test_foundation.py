import json
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.db import LoginSession, User, database, demo_path
from app.main import create_app
from app.security import hash_password, token_hash
from app.seed import seed


@pytest.fixture
def setup(tmp_path):
    engine = database(tmp_path / "test.sqlite3")
    passwords = seed(engine)
    with TestClient(create_app(engine)) as client:
        yield client, engine, passwords
    engine.dispose()


def sign_in(client, passwords, username):
    response = client.post("/api/v1/auth/login",
                           json={"username": username, "password": passwords[username]})
    assert response.status_code == 200
    return {"Authorization": "Bearer " + response.json()["access_token"]}


def test_unseeded_health(tmp_path):
    with TestClient(create_app(database(tmp_path / "empty.sqlite3"))) as client:
        assert client.get("/health").status_code == 503


def test_founder_is_empty_and_account_scoped(setup):
    client, engine, passwords = setup
    assert client.get("/health").json() == {"status": "ready", "synthetic_only": True}
    founder = sign_in(client, passwords, "sunita")
    supplier = sign_in(client, passwords, "supplier")
    before = client.get("/api/v1/founder", headers=founder).json()
    assert before["confirmed_fields"] == {} and before["profile_revision"] == 0
    assert client.get("/api/v1/founder", params={"founder_id": before["founder_id"]},
                      headers=supplier).status_code == 403
    assert seed(engine) == {}
    assert client.get("/api/v1/founder", headers=founder).json() == before
    assert client.delete("/api/v1/auth/session", headers=founder).status_code == 204
    assert client.get("/api/v1/founder", headers=founder).status_code == 401


def test_invalid_credentials_and_private_error_envelope(setup):
    client, _, _ = setup
    assert client.get("/api/v1/founder").status_code == 401
    for username in ["sunita", "unknown"]:
        response = client.post("/api/v1/auth/login", json={"username": username, "password": "wrong"})
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "UNAUTHENTICATED"
    invalid = client.post("/api/v1/auth/login", json={"password": "private-input"})
    assert invalid.status_code == 422
    assert "private-input" not in invalid.text
    assert set(invalid.json()) == {"error", "request_id"}


def test_expired_session_and_seed_reset(setup):
    client, engine, passwords = setup
    founder = sign_in(client, passwords, "sunita")
    supplier = sign_in(client, passwords, "supplier")
    with Session(engine) as db, db.begin():
        login = db.get(LoginSession, token_hash(founder["Authorization"].split()[1]))
        login.expires_at = int(time.time()) - 1
    assert client.get("/api/v1/founder", headers=founder).status_code == 401
    rotated = seed(engine, reset=True)
    assert client.get("/api/v1/founder", headers=supplier).status_code == 401
    response = client.post("/api/v1/auth/login", json={"username": "sunita", "password": passwords["sunita"]})
    assert response.status_code == 200
    sign_in(client, rotated, "sunita")


def test_seed_updates_existing_demo_passwords_without_clearing_profile(setup):
    client, engine, passwords = setup
    assert passwords["sunita"] == passwords["supplier"] == "demo123"
    founder = sign_in(client, passwords, "sunita")
    with Session(engine) as db, db.begin():
        for username in ("sunita", "supplier"):
            db.query(User).filter_by(username=username).one().password_hash = hash_password("old-password")
    assert seed(engine) == {"sunita": "demo123", "supplier": "demo123"}
    assert client.get("/api/v1/founder", headers=founder).status_code == 401
    assert client.get("/api/v1/founder", headers=sign_in(client, passwords, "sunita")).status_code == 200
    sign_in(client, passwords, "supplier")
    assert seed(engine) == {}


@pytest.mark.parametrize(("key", "value"), [
    ("DEMO_SYNTHETIC_ONLY", "false"), ("ALLOW_PAID_API", "true"),
    ("ALLOW_REAL_ID_UPLOADS", "true"), ("DEMO_DB_NAME", "../elsewhere.sqlite3"),
])
def test_demo_config_fails_closed(monkeypatch, key, value):
    monkeypatch.setenv(key, value)
    with pytest.raises(ValueError):
        demo_path()


def test_exported_contract_matches_running_api(setup):
    client, _, _ = setup
    contracts = Path(__file__).resolve().parents[2] / "contracts"
    assert client.get("/openapi.json").json() == json.loads((contracts / "openapi.json").read_text())
