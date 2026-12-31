"""Run from backend with python -m app.seed [--reset]."""
import argparse
import secrets

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .db import (
    Base,
    ConversationTurn,
    DocumentPack,
    DocumentScan,
    FounderMemoryField,
    FounderProfile,
    FounderRoadmap,
    FounderTask,
    SchemeApplication,
    Introduction,
    LoginSession,
    NetworkProfile,
    Notification,
    User,
    database,
    demo_path,
)
from .db import Base, DocumentPack, DocumentScan, FounderProfile, FounderTask, Introduction, LoginSession, NetworkProfile, Notification, User, database, demo_path
from .network_catalog import LEGACY_NAMES, NetworkListing, catalog
from .security import hash_password, valid_password


def seed(engine, *, reset=False, network_only=False):
    if reset and network_only:
        raise ValueError("Network seeding cannot reset accounts")
    Base.metadata.create_all(engine)
    credentials = {}
    with Session(engine) as session, session.begin():
        directory = list(catalog())
        if not network_only:
            directory.insert(0, ('sunita', 'founder', 'Sunita (demo)', 'papad', 'Pune', None))
        if reset:
            session.execute(delete(Notification))
            session.execute(delete(Introduction))
        for username, role, display, trade, city, details in directory:
            user = session.scalar(select(User).where(User.username == username))
            demo_password = 'demo123' if username in ('sunita', 'supplier', 'mentor_demo') else None
            if user and not reset:
                profile = session.get(NetworkProfile, user.id)
                if (profile and (profile.tag != 'Demo' or profile.role != role)) or (not profile and user.role != role):
                    continue  # A registered user may already own this username.
                if profile and profile.role == 'mentor' and user.role == 'supplier':
                    # Early demo versions stored mentors as supplier logins.
                    user.role = profile.role
                if not network_only and demo_password and not valid_password(demo_password, user.password_hash):
                    user.password_hash = hash_password(demo_password)
                    session.execute(delete(LoginSession).where(LoginSession.user_id == user.id))
                    credentials[username] = demo_password
                if profile and profile.display_name == LEGACY_NAMES.get(username):
                    profile.display_name = display
                if profile and details and not session.get(NetworkListing, user.id):
                    session.add(NetworkListing(user_id=user.id, details=details))
                if profile or network_only:
                    continue
            else:
                if username in ('demo_beauty_coach', 'demo_boxes'):
                    demo_password = 'demo123'
                password = demo_password or secrets.token_urlsafe(16)
                credentials[username] = password
                if user is None:
                    user = User(username=username, role=role)
                    session.add(user)
                user.password_hash = hash_password(password)
                session.flush()
                session.execute(delete(LoginSession).where(LoginSession.user_id == user.id))
            session.merge(NetworkProfile(user_id=user.id, display_name=display, role=role,
                                         trade=trade, city=city, pin='411001' if not details else '',
                                         language=details['languages'][0] if details else 'mr', tag='Demo',
                                         opted_in=True, blocked=False))
            session.flush()
            if details:
                session.merge(NetworkListing(user_id=user.id, details=details))
            if role == "founder":
                if reset:
                    session.execute(delete(SchemeApplication).where(SchemeApplication.founder_id == user.id))
                session.execute(delete(FounderTask).where(FounderTask.founder_id == user.id))
                session.execute(delete(DocumentPack).where(DocumentPack.founder_id == user.id))
                session.execute(delete(DocumentScan).where(DocumentScan.founder_id == user.id))
                session.execute(delete(ConversationTurn).where(ConversationTurn.founder_id == user.id))
                session.execute(delete(FounderMemoryField).where(FounderMemoryField.founder_id == user.id))
                session.execute(delete(FounderRoadmap).where(FounderRoadmap.founder_id == user.id))
                session.merge(FounderProfile(founder_id=user.id, revision=0, confirmed_fields={}))
    return credentials


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--reset", action="store_true",
                        help="Reset demo accounts and clear sessions, founder profile, tasks, applications, and documents")
    parser.add_argument("--network-only", action="store_true", help="Add missing directory entries without changing existing logins")
    args = parser.parse_args()
    credentials = seed(database(demo_path()), reset=args.reset, network_only=args.network_only)
    if args.network_only:
        print("Network catalog ready.")
        raise SystemExit(0)
    if not credentials:
        print("Demo already seeded. Sunita and supplier use demo123.")
    for username, password in credentials.items():
        print(f"{username}: {password}")
