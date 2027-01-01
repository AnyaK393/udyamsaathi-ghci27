"""Read-only seed. Loading it never mutates founder data."""
import json
from datetime import date
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, Field, field_validator


class Translation(BaseModel):
    en: str = Field(min_length=1)
    mr: str = Field(min_length=1)
    hi: str = Field(min_length=1)


class DocumentRequirement(BaseModel):
    id: str = Field(pattern=r'^[a-z_]+$')
    title: Translation
    requirement: Literal['required', 'conditional', 'unknown']
    note: Translation


class Scheme(BaseModel):
    id: str = Field(pattern=r'^[A-Z0-9_]+$')
    benefit: Literal['loan', 'subsidy', 'grant']
    state: Literal['IN', 'MH']
    verified_on: date
    source: str
    name: Translation
    limit: Translation
    audience: Translation
    details: Translation
    documents: list[DocumentRequirement] = Field(default_factory=list)

    @field_validator('source')
    @classmethod
    def official(cls, value):
        url = urlsplit(value)
        if url.scheme != 'https' or url.netloc not in {'www.pib.gov.in', 'lidcom.maharashtra.gov.in'}:
            raise ValueError('Invalid scheme source')
        return value


def load_catalog():
    seed = json.loads((Path(__file__).resolve().parents[1] / 'knowledge/schemes.json').read_text())
    records = [Scheme.model_validate(row) for row in seed['schemes']]
    by_id = {row.id: row for row in records}
    if len(by_id) != len(records):
        raise ValueError('Duplicate scheme ID')
    return seed['version'], by_id


class CatalogResponse(BaseModel):
    version: int
    schemes: list[Scheme]


class DetailResponse(BaseModel):
    version: int
    scheme: Scheme
