"""SQLite storage for the disposable, synthetic demo."""
import os
import re
from pathlib import Path
from uuid import uuid4

from sqlalchemy import ForeignKey, String, create_engine, event, JSON, Index, text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(primary_key=True, default=lambda: str(uuid4()))
    username: Mapped[str] = mapped_column(unique=True)
    password_hash: Mapped[str]
    role: Mapped[str]


class FounderProfile(Base):
    __tablename__ = "founder_profiles"
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id"), primary_key=True)
    revision: Mapped[int] = mapped_column(default=0)
    confirmed_fields: Mapped[dict] = mapped_column(JSON, default=dict)


class LoginSession(Base):
    __tablename__ = "sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    expires_at: Mapped[int]


def demo_path() -> Path:
    for key, expected in {"APP_ENV": "demo", "DEMO_SYNTHETIC_ONLY": "true",
                          "ALLOW_REAL_ID_UPLOADS": "false", "ALLOW_PAID_API": "false"}.items():
        if os.getenv(key, expected).lower() != expected:
            raise ValueError(f"{key} must be {expected} for this demo")
    explicit = os.getenv("SQLITE_DB_PATH", "").strip()
    if explicit:
        path = Path(explicit)
        if not path.is_absolute() or ".." in path.parts or path.suffix not in {".sqlite3", ".db"}:
            raise ValueError("SQLITE_DB_PATH must be an absolute path ending in .sqlite3 or .db")
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        return path
    name = os.getenv("DEMO_DB_NAME", "demo.sqlite3")
    if not re.fullmatch(r"[a-zA-Z0-9_-]+\.sqlite3", name):
        raise ValueError("DEMO_DB_NAME must be a simple .sqlite3 filename")
    directory = Path(__file__).resolve().parents[1] / ".local"
    directory.mkdir(mode=0o700, exist_ok=True)
    return directory / name


def database(path: Path):
    engine = create_engine(f"sqlite:///{path}", connect_args={"check_same_thread": False, "timeout": 15})

    @event.listens_for(engine, "connect")
    def enforce_foreign_keys(connection, _record):
        connection.execute("PRAGMA foreign_keys=ON")
        connection.execute("PRAGMA busy_timeout=15000")
        connection.execute("PRAGMA journal_mode=WAL")

    return engine


class FounderTask(Base):
    __tablename__ = "founder_tasks"
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id"), primary_key=True)
    task_id: Mapped[str] = mapped_column(primary_key=True)
    status: Mapped[str] = mapped_column(default="pending")


class DocumentScan(Base):
    __tablename__ = "document_scans"
    id: Mapped[str] = mapped_column(primary_key=True, default=lambda: str(uuid4()))
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    document_type: Mapped[str]
    status: Mapped[str] = mapped_column(default="proposed")
    proposed_fields: Mapped[dict] = mapped_column(JSON, default=dict)
    confirmed_fields: Mapped[dict] = mapped_column(JSON, default=dict)


class DocumentPack(Base):
    __tablename__ = "document_packs"
    id: Mapped[str] = mapped_column(primary_key=True, default=lambda: str(uuid4()))
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    profile_revision: Mapped[int]
    document_signature: Mapped[str]


class BusinessReport(Base):
    __tablename__ = "business_reports"
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id"), primary_key=True)
    id: Mapped[str] = mapped_column(unique=True, index=True, default=lambda: str(uuid4()))
    profile_revision: Mapped[int]
    data_signature: Mapped[str]
    created_at: Mapped[int]
    explanation_mode: Mapped[str]
    metadata_json: Mapped[dict] = mapped_column(JSON, default=dict)


class DocumentChecklist(Base):
    __tablename__ = "document_checklists"
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id"), primary_key=True)
    scheme_id: Mapped[str] = mapped_column(primary_key=True)
    document_id: Mapped[str] = mapped_column(primary_key=True)
    status: Mapped[str]


class GuidanceProgress(Base):
    __tablename__ = "guidance_progress"
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id"), primary_key=True)
    guide_id: Mapped[str] = mapped_column(primary_key=True)
    completed_steps: Mapped[list] = mapped_column(JSON, default=list)
    status: Mapped[str] = mapped_column(default="not_started")
    updated_at: Mapped[int]


class NetworkProfile(Base):
    __tablename__ = "network_profiles"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), primary_key=True)
    display_name: Mapped[str]
    role: Mapped[str]
    trade: Mapped[str]
    city: Mapped[str]
    pin: Mapped[str]
    language: Mapped[str]
    tag: Mapped[str]
    opted_in: Mapped[bool] = mapped_column(default=True)
    blocked: Mapped[bool] = mapped_column(default=False)


class Introduction(Base):
    __tablename__ = "introductions"
    id: Mapped[str] = mapped_column(primary_key=True, default=lambda: str(uuid4()))
    sender_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    recipient_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    purpose: Mapped[str]
    message: Mapped[str | None]
    consent_version: Mapped[str]
    status: Mapped[str] = mapped_column(default="PENDING")
    sender_consent_at: Mapped[int]
    recipient_consent_at: Mapped[int | None]
    updated_at: Mapped[int]
    expires_at: Mapped[int]


class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[str] = mapped_column(primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    intro_id: Mapped[str] = mapped_column(ForeignKey("introductions.id"))
    event: Mapped[str]
    created_at: Mapped[int]


Index("uq_pending_intro_pair", Introduction.sender_id, Introduction.recipient_id,
      unique=True, sqlite_where=text("status = 'PENDING'"))


class ConversationTurn(Base):
    __tablename__ = "conversation_turns"
    id: Mapped[str] = mapped_column(primary_key=True, default=lambda: str(uuid4()))
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    seq: Mapped[int]
    role: Mapped[str]
    content: Mapped[str]
    language: Mapped[str]
    created_at: Mapped[int]


class FounderMemoryField(Base):
    __tablename__ = "founder_memory"
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id"), primary_key=True)
    field_key: Mapped[str] = mapped_column(primary_key=True)
    value_json: Mapped[dict | str | int | list | None] = mapped_column(JSON, default=None)
    status: Mapped[str] = mapped_column(default="proposed")
    provenance: Mapped[str] = mapped_column(default="ai_extracted")
    updated_at: Mapped[int]


class FounderRoadmap(Base):
    __tablename__ = "founder_roadmaps"
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id"), primary_key=True)
    profile_revision: Mapped[int] = mapped_column(default=0)
    language: Mapped[str] = mapped_column(default="mr")
    summary: Mapped[str]
    roadmap_json: Mapped[list] = mapped_column(JSON, default=list)
    actions_json: Mapped[list] = mapped_column(JSON, default=list)
    updated_at: Mapped[int]
active_intro_pair = Index("uq_active_intro_pair", Introduction.sender_id, Introduction.recipient_id,
                          unique=True, sqlite_where=text("status IN ('PENDING','ACCEPTED')"))


class SchemeApplication(Base):
    __tablename__ = "scheme_applications"
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id"), primary_key=True)
    scheme_id: Mapped[str] = mapped_column(primary_key=True)
    status: Mapped[str]
    revision: Mapped[int]
    created_at: Mapped[int]
    updated_at: Mapped[int]
    opened_at: Mapped[int | None]
