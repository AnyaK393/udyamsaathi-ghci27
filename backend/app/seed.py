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
    Introduction,
    LoginSession,
    NetworkProfile,
    Notification,
    User,
    database,
    demo_path,
)
from .security import hash_password, valid_password


def seed(engine, *, reset=False):
    Base.metadata.create_all(engine)
    credentials = {}
    with Session(engine) as session, session.begin():
        directory = (
            ('sunita', 'founder', 'Sunita (demo)', 'papad', 'Pune', '411001'),
            ('supplier', 'supplier', 'Demo Packaging Supplier', 'packaging', 'Pune', '411002'),
            ('mentor_demo', 'mentor', 'Demo Papad Mentor', 'papad', 'Nashik', '422001'),
            ('ingredients_demo', 'supplier', 'Demo Ingredients Supplier', 'ingredients', 'Pune', '411003'),
            ('transport_demo', 'supplier', 'Demo Transport Supplier', 'transport', 'Pune', '411004'),
            ('equipment_demo', 'supplier', 'Demo Equipment Supplier', 'equipment', 'Pune', '411005'),
            ('foodpack_demo', 'supplier', 'Demo Food-Pack Supplier', 'packaging', 'Pune', '411006'),
            ('labels_demo', 'supplier', 'Demo Label Supplier', 'labels', 'Pune', '411007'),
            ('mentor_food_demo', 'mentor', 'Demo Food Mentor', 'food advice', 'Pune', '411008'),
            ('fabric_demo', 'supplier', 'Demo Fabric Supplier', 'fabric', 'Pune', '411009'),
            ('sewing_demo', 'supplier', 'Demo Sewing Equipment', 'sewing equipment', 'Pune', '411010'),
            ('mentor_tailor_demo', 'mentor', 'Demo Tailoring Mentor', 'tailoring', 'Nashik', '422002'),
            ('parts_demo', 'supplier', 'Demo Repair Parts', 'electronic parts', 'Pune', '411011'),
            ('tools_demo', 'supplier', 'Demo Repair Tools', 'repair tools', 'Pune', '411012'),
            ('mentor_repair_demo', 'mentor', 'Demo Repair Mentor', 'mobile repair', 'Nashik', '422003'),
            ('craft_demo', 'supplier', 'Demo Craft Materials', 'craft materials', 'Pune', '411013'),
            ('mentor_craft_demo', 'mentor', 'Demo Craft Mentor', 'handmade gifts', 'Nashik', '422004'),
            ('mentor_general_demo', 'mentor', 'Demo Business Mentor', 'business basics', 'Nashik', '422005'),
        )
        if reset:
            session.execute(delete(Notification))
            session.execute(delete(Introduction))
        for username, public_role, display, trade, city, pin in directory:
            role = public_role
            user = session.scalar(select(User).where(User.username == username))
            demo_password = 'demo123' if username in ('sunita', 'supplier', 'mentor_demo') else None
            if user and not reset:
                user.role = role
                if demo_password and not valid_password(demo_password, user.password_hash):
                    user.password_hash = hash_password(demo_password)
                    session.execute(delete(LoginSession).where(LoginSession.user_id == user.id))
                    credentials[username] = demo_password
                if session.get(NetworkProfile, user.id) is None:
                    session.add(NetworkProfile(user_id=user.id, display_name=display, role=public_role,
                                               trade=trade, city=city, pin=pin, language='mr', tag='Demo',
                                               opted_in=True, blocked=False))
                continue
            password = demo_password or secrets.token_urlsafe(16)
            credentials[username] = password
            if user is None:
                user = User(username=username, role=role)
                session.add(user)
            user.password_hash = hash_password(password)
            session.flush()
            session.merge(NetworkProfile(user_id=user.id, display_name=display, role=public_role,
                                         trade=trade, city=city, pin=pin, language='mr', tag='Demo',
                                         opted_in=True, blocked=False))
            session.execute(delete(LoginSession).where(LoginSession.user_id == user.id))
            if role == "founder":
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
                        help="Reset demo accounts and clear sessions, founder profile, tasks, and documents")
    credentials = seed(database(demo_path()), reset=parser.parse_args().reset)
    if not credentials:
        print("Demo already seeded. Sunita and supplier use demo123.")
    for username, password in credentials.items():
        print(f"{username}: {password}")
