import json
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.db import FounderProfile, LoginSession, NetworkProfile, User, database, demo_path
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


def test_signup_creates_independent_accounts_and_preserves_demo_users(setup):
    client, engine, passwords = setup
    for role, username, language in (("founder", "anaya", "hi"), ("mentor", "guide_new", "mr"),
                                     ("supplier", "seller_new", "en")):
        created = client.post("/api/v1/auth/signup", json={
            "full_name": "Anaya Test" if role == "founder" else "New " + role,
            "username": username.upper(), "password": "longpassword123", "city": "Pune",
            "role": role, "language": language,
        })
        assert created.status_code == 201
        assert created.json()["role"] == role and created.json()["language"] == language
        assert created.json()["full_name"] == ("Anaya Test" if role == "founder" else "New " + role)
        headers = {"Authorization": "Bearer " + created.json()["access_token"]}
        with Session(engine) as db:
            user = db.query(User).filter_by(username=username).one()
            account = db.get(NetworkProfile, user.id)
            assert account.display_name == created.json()["full_name"]
            assert account.city == "Pune" and account.language == language and not account.opted_in
            assert (db.get(FounderProfile, user.id) is not None) == (role == "founder")
        if role == "founder":
            own = client.get("/api/v1/founder", headers=headers).json()
            assert own["confirmed_fields"] == {} and own["profile_revision"] == 0
        else:
            assert client.get("/api/v1/founder", headers=headers).status_code == 403
        assert client.delete("/api/v1/auth/session", headers=headers).status_code == 204
        assert client.get("/api/v1/network/me", headers=headers).status_code == 401
        again = client.post("/api/v1/auth/login", json={"username": username, "password": "longpassword123"})
        assert again.status_code == 200 and again.json()["full_name"] == created.json()["full_name"]
    assert client.post("/api/v1/auth/signup", json={"full_name": "Other", "username": "AnAyA",
        "password": "longpassword123", "city": "Pune", "role": "founder", "language": "en"}).json()["error"]["code"] == "USERNAME_TAKEN"
    assert client.post("/api/v1/auth/signup", json={"full_name": "Other", "username": "unused",
        "password": "short", "city": "Pune", "role": "founder", "language": "en"}).status_code == 422
    assert seed(engine) == {}
    for username, role in (("sunita", "founder"), ("mentor_demo", "mentor"), ("supplier", "supplier")):
        response = client.post("/api/v1/auth/login", json={"username": username, "password": "demo123"})
        assert response.status_code == 200 and response.json()["role"] == role
    sunita = sign_in(client, passwords, "sunita")
    updated = client.post("/api/v1/founder/confirm", headers=sunita,
                          json={"expected_revision": 0, "fields": {"product": "papad"}})
    assert updated.status_code == 200
    sunita_id = client.get("/api/v1/founder", headers=sunita).json()["founder_id"]
    anaya_login = client.post("/api/v1/auth/login", json={"username": "anaya", "password": "longpassword123"}).json()
    anaya = client.get("/api/v1/founder", headers={"Authorization": "Bearer " + anaya_login["access_token"]}).json()
    assert anaya["founder_id"] != sunita_id and anaya["confirmed_fields"] == {}
    assert client.get("/api/v1/founder", headers=sunita).json()["confirmed_fields"] == {"product": "papad"}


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
