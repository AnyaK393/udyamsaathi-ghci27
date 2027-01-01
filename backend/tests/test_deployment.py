"""DEP-01 deployment readiness tests: SQLITE_DB_PATH, idempotent seeding, and rate limiting."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

import start
from app.db import FounderProfile, User, database, demo_path
from app.main import create_app
from app.rate_limit import RateLimiter
from app.security import hash_password


def test_sqlite_db_path_validation(tmp_path, monkeypatch):
    valid = tmp_path / "volume" / "ankur.sqlite3"
    monkeypatch.setenv("SQLITE_DB_PATH", str(valid))
    resolved = demo_path()
    assert resolved == valid
    assert valid.parent.is_dir()

    for bad in ("relative.sqlite3", "/tmp/../escape.sqlite3", str(tmp_path / "file.txt")):
        monkeypatch.setenv("SQLITE_DB_PATH", bad)
        with pytest.raises(ValueError):
            demo_path()

    monkeypatch.delenv("SQLITE_DB_PATH")
    monkeypatch.setenv("ALLOW_PAID_API", "true")
    with pytest.raises(ValueError):
        demo_path()


def test_ensure_seeded_is_idempotent_and_preserves_existing_accounts(tmp_path, monkeypatch):
    db_file = tmp_path / "persistent.sqlite3"
    monkeypatch.setenv("SQLITE_DB_PATH", str(db_file))

    start.ensure_seeded()
    assert db_file.exists()

    engine = database(db_file)
    with Session(engine) as db, db.begin():
        sunita_id = db.scalar(select(User.id).where(User.username == "sunita"))
        assert sunita_id is not None
        profile = db.get(FounderProfile, sunita_id)
        profile.confirmed_fields = {"business_type": "Pickle business"}
        profile.revision = 5
        user = db.get(User, sunita_id)
        user.password_hash = hash_password("custom-kept-password")
    engine.dispose()

    # Running ensure_seeded() again must NOT reset Sunita's profile or password.
    start.ensure_seeded()

    engine = database(db_file)
    with Session(engine) as db:
        user = db.scalar(select(User).where(User.username == "sunita"))
        profile = db.get(FounderProfile, user.id)
        assert profile.confirmed_fields == {"business_type": "Pickle business"}
        assert profile.revision == 5
        from app.security import valid_password
        assert valid_password("custom-kept-password", user.password_hash)
    engine.dispose()


def test_rate_limiter_enforces_bucket_and_isolates_users(monkeypatch):
    monkeypatch.setenv("AI_RATE_LIMIT_PER_HOUR", "2")
    monkeypatch.setenv("OCR_RATE_LIMIT_PER_HOUR", "1")
    limiter = RateLimiter(window_seconds=3600)

    assert limiter.allow("u1", "ai") is True
    assert limiter.allow("u1", "ai") is True
    assert limiter.allow("u1", "ai") is False
    # Different bucket and different user remain unaffected.
    assert limiter.allow("u1", "ocr") is True
    assert limiter.allow("u1", "ocr") is False
    assert limiter.allow("u2", "ai") is True


def test_http_rate_limit_returns_429(tmp_path, monkeypatch):
    monkeypatch.setenv("OCR_RATE_LIMIT_PER_HOUR", "1")
    db_file = tmp_path / "rl.sqlite3"
    monkeypatch.setenv("SQLITE_DB_PATH", str(db_file))
    start.ensure_seeded()
    engine = database(db_file)
    with TestClient(create_app(engine)) as client:
        tok = client.post("/api/v1/auth/login", json={"username": "sunita", "password": "demo123"}).json()["access_token"]
        h = {"Authorization": f"Bearer {tok}"}
        # First request passes rate limit (fails 422 on invalid body, which is fine).
        r1 = client.post("/api/v1/documents/scan", headers=h, content=b"", params={})
        assert r1.status_code != 429
        # Second request hits per-user OCR rate limit cleanly.
        r2 = client.post("/api/v1/documents/scan", headers=h, content=b"")
        assert r2.status_code == 429
        assert r2.json()["error"]["code"] == "RATE_LIMITED"
    engine.dispose()
