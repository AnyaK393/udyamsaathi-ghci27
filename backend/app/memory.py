"""Validated structured founder memory with unknown/proposed/confirmed states."""
import time

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from .db import FounderMemoryField, FounderProfile, NetworkProfile
from .voice import safe_text

INT_FIELDS_NONNEG = {
    "available_capital_paise": 100_000_000_00,
    "materials_paise": 10_000_000_00,
    "packaging_paise": 10_000_000_00,
    "labor_paise": 10_000_000_00,
    "other_variable_paise": 10_000_000_00,
    "fixed_cost_paise": 100_000_000_00,
    "team_size": 10_000,
}
INT_FIELDS_POS = {
    "price_paise": 10_000_000_00,
    "expected_units": 10_000_000,
}
ENUM_FIELDS = {
    "business_stage": {"new", "existing"},
}
TEXT_FIELDS = {
    "business_type",
    "product",
    "products_services",
    "existing_customers",
    "experience",
    "equipment",
    "workspace",
    "target_customers",
    "sales_channels",
    "business_goals",
    "challenges",
}

MEMORY_FIELDS = tuple(
    sorted(set(INT_FIELDS_NONNEG) | set(INT_FIELDS_POS) | set(ENUM_FIELDS) | TEXT_FIELDS)
)

FINANCIAL_FIELDS = {
    "available_capital_paise",
    "price_paise",
    "materials_paise",
    "packaging_paise",
    "labor_paise",
    "other_variable_paise",
    "fixed_cost_paise",
    "expected_units",
}

# Subset synced into FounderProfile.confirmed_fields for Business/Capital/Documents reuse.
SYNC_TO_PROFILE_FIELDS = {
    "business_stage",
    "business_type",
    "product",
    "available_capital_paise",
    "price_paise",
    "expected_units",
    "materials_paise",
    "packaging_paise",
    "labor_paise",
    "other_variable_paise",
    "fixed_cost_paise",
}


def validate_memory_updates(raw: object) -> dict:
    """Validate candidate memory updates from AI output; silently drop invalid/unknown keys."""
    if not isinstance(raw, dict):
        return {}
    cleaned = {}
    for key, value in raw.items():
        if value is None or key not in MEMORY_FIELDS:
            continue
        if key in ENUM_FIELDS:
            if isinstance(value, str) and value.strip().lower() in ENUM_FIELDS[key]:
                cleaned[key] = value.strip().lower()
        elif key in INT_FIELDS_POS:
            if type(value) is int and 1 <= value <= INT_FIELDS_POS[key]:
                cleaned[key] = value
        elif key in INT_FIELDS_NONNEG:
            if type(value) is int and 0 <= value <= INT_FIELDS_NONNEG[key]:
                cleaned[key] = value
        elif key in TEXT_FIELDS:
            if isinstance(value, str):
                text = value.strip()
                if 0 < len(text) <= 240 and safe_text(text):
                    cleaned[key] = text
    return cleaned


def load_memory_rows(db: Session, founder_id: str) -> dict[str, FounderMemoryField]:
    rows = db.scalars(
        select(FounderMemoryField).where(FounderMemoryField.founder_id == founder_id)
    ).all()
    return {row.field_key: row for row in rows}


def serialize_memory(db: Session, founder_id: str, network: NetworkProfile | None = None) -> dict:
    rows = load_memory_rows(db, founder_id)
    profile = db.get(FounderProfile, founder_id)
    legacy_confirmed = (profile.confirmed_fields or {}) if profile else {}

    fields: dict[str, dict] = {}
    proposed: dict[str, str | int] = {}
    confirmed: dict[str, str | int] = {}
    unknown: list[str] = []

    for key in MEMORY_FIELDS:
        row = rows.get(key)
        if row is not None and row.status in {"proposed", "confirmed"} and row.value_json is not None:
            entry = {
                "value": row.value_json,
                "status": row.status,
                "provenance": row.provenance,
                "updated_at": row.updated_at,
            }
            if row.status == "confirmed":
                confirmed[key] = row.value_json
            else:
                proposed[key] = row.value_json
        elif key in legacy_confirmed and legacy_confirmed[key] is not None:
            entry = {
                "value": legacy_confirmed[key],
                "status": "confirmed",
                "provenance": "founder",
                "updated_at": None,
            }
            confirmed[key] = legacy_confirmed[key]
        else:
            entry = {
                "value": None,
                "status": "unknown",
                "provenance": None,
                "updated_at": None,
            }
            unknown.append(key)
        fields[key] = entry

    return {
        "signup": {
            "display_name": network.display_name if network else "",
            "city": network.city if network else "",
            "language": network.language if network else "mr",
        },
        "fields": fields,
        "proposed_fields": proposed,
        "confirmed_fields": confirmed,
        "unknown_fields": unknown,
        "profile_revision": profile.revision if profile else 0,
    }


def apply_memory_updates(
    db: Session,
    founder_id: str,
    extracted_updates: dict,
    confirmed_updates: dict,
) -> tuple[bool, int]:
    """
    Persist validated memory updates:
    - extracted_updates ONLY create/update 'proposed' entries and NEVER overwrite 'confirmed' facts.
    - confirmed_updates mark entries as 'confirmed' (provenance='founder') and may correct existing values.
    Returns (profile_changed, new_profile_revision).
    """
    now = int(time.time())
    existing = load_memory_rows(db, founder_id)
    profile = db.get(FounderProfile, founder_id)
    legacy_confirmed = dict((profile.confirmed_fields or {}) if profile else {})

    valid_extracted = validate_memory_updates(extracted_updates)
    valid_confirmed = validate_memory_updates(confirmed_updates)

    for key, value in valid_extracted.items():
        if key in valid_confirmed:
            continue
        row = existing.get(key)
        # Never overwrite confirmed facts with unsupported AI extractions.
        if (row and row.status == "confirmed") or key in legacy_confirmed:
            continue
        if row is None:
            db.add(
                FounderMemoryField(
                    founder_id=founder_id,
                    field_key=key,
                    value_json=value,
                    status="proposed",
                    provenance="ai_extracted",
                    updated_at=now,
                )
            )
        else:
            row.value_json = value
            row.status = "proposed"
            row.provenance = "ai_extracted"
            row.updated_at = now

    synced_changes: dict = {}
    for key, value in valid_confirmed.items():
        row = existing.get(key)
        if row is None:
            db.add(
                FounderMemoryField(
                    founder_id=founder_id,
                    field_key=key,
                    value_json=value,
                    status="confirmed",
                    provenance="founder",
                    updated_at=now,
                )
            )
        else:
            row.value_json = value
            row.status = "confirmed"
            row.provenance = "founder"
            row.updated_at = now
        if key in SYNC_TO_PROFILE_FIELDS and legacy_confirmed.get(key) != value:
            synced_changes[key] = value

    if profile is not None and synced_changes:
        merged = dict(legacy_confirmed)
        merged.update(synced_changes)
        new_rev = profile.revision + 1
        db.execute(
            update(FounderProfile)
            .where(FounderProfile.founder_id == founder_id)
            .values(revision=new_rev, confirmed_fields=merged)
        )
        return True, new_rev

    return False, profile.revision if profile else 0
