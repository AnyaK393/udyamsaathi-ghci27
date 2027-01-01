"""Production-like container entrypoint: idempotent non-destructive seed + Uvicorn exec."""
import os
import sys

from sqlalchemy import inspect, select
from sqlalchemy.orm import Session

from app.db import Base, FounderProfile, User, database, demo_path
from app.seed import seed


def ensure_seeded() -> None:
    db_file = demo_path()
    engine = database(db_file)
    try:
        tables = set(inspect(engine).get_table_names())
        if "users" in tables and "founder_profiles" in tables:
            with Session(engine) as db:
                sunita_id = db.scalar(select(User.id).where(User.username == "sunita", User.role == "founder"))
                supplier_id = db.scalar(select(User.id).where(User.username == "supplier", User.role == "supplier"))
                if sunita_id and supplier_id and db.get(FounderProfile, sunita_id) is not None:
                    # Existing database is already initialized; never reset or overwrite accounts.
                    return
        Base.metadata.create_all(engine)
        seed(engine, reset=False)
        print("Initialized demo database with default synthetic accounts.", flush=True)
    finally:
        engine.dispose()


def main() -> None:
    ensure_seeded()
    host = os.getenv("HOST", "0.0.0.0").strip() or "0.0.0.0"
    port = os.getenv("PORT", "8000").strip() or "8000"
    if not port.isdigit() or not (1 <= int(port) <= 65535):
        raise ValueError("PORT must be an integer between 1 and 65535")
    os.execvp(
        sys.executable,
        [
            sys.executable,
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            host,
            "--port",
            port,
            "--no-access-log",
            "--proxy-headers",
        ],
    )


if __name__ == "__main__":
    main()
