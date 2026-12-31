"""Founder-reported progress. No government requests or personal handoff payloads."""
from datetime import date, datetime
from time import time
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError

from .db import SchemeApplication

# Exact public landing pages checked by GET on 2027-01-01. No user-supplied URLs.
REVIEWED = date(2027, 1, 1)
PORTALS = {
    'PMMY': 'https://www.jansamarth.in/home',
    'WEAVER_MUDRA': 'https://www.jansamarth.in/home',
    'PMEGP_NEW': 'https://pmegp.msme.gov.in/',
    'PM_SVANIDHI': 'https://pmsvanidhi.mohua.gov.in/',
    'PM_VISHWAKARMA': 'https://pmvishwakarma.gov.in/',
}
Status = Literal['saved', 'preparing', 'opened_portal', 'submitted', 'approved', 'rejected']


class Progress(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    scheme_id: str
    status: Status
    revision: int
    created_at: int
    updated_at: int
    opened_at: int | None


class Tracker(BaseModel):
    mode: Literal['live'] = 'live'
    applications: list[Progress]
    portals: dict[str, str]
    reviewed_on: date = REVIEWED

    @field_validator('portals')
    @classmethod
    def official_only(cls, portals):
        if any(PORTALS.get(k) != v for k, v in portals.items()):
            raise ValueError('Unapproved application URL')
        return portals


class Change(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    scheme_id: str
    status: Status
    handoff: bool = False
    expected_revision: int = Field(ge=0, le=2147483647)


def portals(catalog):
    today = datetime.now(ZoneInfo('Asia/Kolkata')).date()
    if not 0 <= (today - REVIEWED).days <= 180:
        return {}
    return {k: v for k, v in PORTALS.items() if k in catalog and 0 <= (today - catalog[k].verified_on).days <= 180}


def tracker(db, owner, catalog):
    rows = db.scalars(select(SchemeApplication).where(
        SchemeApplication.founder_id == owner, SchemeApplication.scheme_id.in_(catalog.keys())
    ).order_by(SchemeApplication.updated_at.desc(), SchemeApplication.scheme_id))
    return Tracker(applications=list(rows), portals=portals(catalog))


def change(db, owner, body, catalog):
    scheme = body.scheme_id
    if scheme not in catalog:
        raise HTTPException(404)
    opening = body.status == 'opened_portal'
    if body.handoff and not opening:
        raise HTTPException(422)
    if opening and scheme not in portals(catalog):
        raise HTTPException(422)
    row = db.get(SchemeApplication, (owner, scheme))
    now = int(time() * 1000)
    if body.expected_revision != (row.revision if row else 0):
        raise HTTPException(409)
    if row is None:
        if body.status not in ('saved', 'opened_portal'):
            raise HTTPException(422)
        db.add(SchemeApplication(founder_id=owner, scheme_id=scheme, status=body.status,
            revision=1, created_at=now, updated_at=now, opened_at=now if opening else None))
    else:
        # Returning to a portal cannot undo a self-reported outcome.
        keep = body.handoff and row.status in ('submitted', 'approved', 'rejected')
        result = db.execute(update(SchemeApplication).where(
            SchemeApplication.founder_id == owner, SchemeApplication.scheme_id == scheme,
            SchemeApplication.revision == body.expected_revision
        ).values(status=row.status if keep else body.status, revision=row.revision + 1,
                 updated_at=now, opened_at=now if opening else row.opened_at))
        if result.rowcount != 1:
            raise HTTPException(409)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409) from exc
    return tracker(db, owner, catalog)
