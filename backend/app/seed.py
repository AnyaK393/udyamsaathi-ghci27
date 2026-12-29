"""Run from backend with python -m app.seed [--reset]."""
import argparse
import secrets

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .db import Base, DocumentPack, DocumentScan, FounderProfile, FounderTask, LoginSession, User, database, demo_path
from .security import hash_password


def seed(engine, *, reset=False):
    Base.metadata.create_all(engine)
    credentials = {}
    with Session(engine) as session, session.begin():
        for username, role in (("sunita", "founder"), ("supplier", "supplier")):
            user = session.scalar(select(User).where(User.username == username))
            if user and not reset:
                continue
            password = secrets.token_urlsafe(16)
            credentials[username] = password
            if user is None:
                user = User(username=username, role=role)
                session.add(user)
            user.password_hash = hash_password(password)
            session.flush()
            session.execute(delete(LoginSession).where(LoginSession.user_id == user.id))
            if role == "founder":
                session.execute(delete(FounderTask).where(FounderTask.founder_id == user.id))
                session.execute(delete(DocumentPack).where(DocumentPack.founder_id == user.id))
                session.execute(delete(DocumentScan).where(DocumentScan.founder_id == user.id))
                session.merge(FounderProfile(founder_id=user.id, revision=0, confirmed_fields={}))
    return credentials


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--reset", action="store_true",
                        help="Rotate passwords and clear sessions, founder profile, tasks, and documents")
    credentials = seed(database(demo_path()), reset=parser.parse_args().reset)
    if not credentials:
        print("Demo already seeded. Use --reset to rotate its credentials.")
    for username, password in credentials.items():
        print(f"{username}: {password}")
