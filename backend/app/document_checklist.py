"""Preparation only: catalog requirements and owner-scoped, self-reported status."""
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert

from .db import BusinessReport, DocumentChecklist, DocumentScan
from .network import category_for
from .scheme_catalog import DocumentRequirement

Status = Literal['missing', 'needs_review', 'prepared']


class ChecklistChange(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    scheme_id: str | None = None
    document_id: str
    status: Status


def general_requirements(fields):
    note = dict(en='General preparation aid. Confirm applicability and accepted documents with the provider.',
                mr='सामान्य तयारीची यादी. लागू अटी आणि मान्य कागदपत्रे संबंधित संस्थेकडे तपासा.',
                hi='सामान्य तैयारी सूची। लागू शर्तें और स्वीकार्य दस्तावेज़ संबंधित संस्था से पूछें।')
    rows = [('aadhaar', 'Aadhaar', 'आधार', 'आधार'), ('pan', 'PAN', 'पॅन', 'पैन'),
            ('utility', 'Address / utility bill', 'पत्ता / वीज बिल', 'पता / बिजली बिल'),
            ('quotation', 'Equipment quotation', 'उपकरणांचे दरपत्रक', 'उपकरण का मूल्य प्रस्ताव'),
            ('project_report', 'Business / project report', 'व्यवसाय / प्रकल्प अहवाल', 'व्यवसाय / परियोजना रिपोर्ट')]
    result = [DocumentRequirement(id=key, title=dict(en=en, mr=mr, hi=hi), requirement='unknown', note=note)
              for key, en, mr, hi in rows]
    if category_for(fields.get('business_type') or fields.get('product')) == 'food':
        result.append(DocumentRequirement(id='fssai', title=dict(en='Food business registration',
            mr='खाद्य व्यवसाय नोंदणी', hi='खाद्य व्यवसाय पंजीकरण'), requirement='conditional',
            note=dict(en='For food businesses; confirm the applicable FSSAI category.',
                      mr='खाद्य व्यवसायासाठी; लागू FSSAI प्रकार तपासा.',
                      hi='खाद्य व्यवसाय के लिए; लागू FSSAI श्रेणी जाँचें।')))
    return result


def requirements(catalog, scheme_id, fields):
    if scheme_id is None:
        return general_requirements(fields)
    if scheme_id not in catalog:
        raise HTTPException(404)
    return catalog[scheme_id].documents


def readiness(db, owner, catalog, scheme_id, fields):
    definitions = requirements(catalog, scheme_id, fields)
    saved = {row.document_id: row.status for row in db.scalars(select(DocumentChecklist).where(
        DocumentChecklist.founder_id == owner, DocumentChecklist.scheme_id == (scheme_id or '')))}
    scans = list(db.scalars(select(DocumentScan).where(DocumentScan.founder_id == owner)))
    report = db.get(BusinessReport, owner)
    profile_rev = None
    if report is not None:
        from .db import FounderProfile
        profile = db.get(FounderProfile, owner)
        profile_rev = profile.revision if profile else 0
    items = []
    for definition in definitions:
        status, source = saved.get(definition.id, 'missing'), 'self_reported' if definition.id in saved else 'none'
        if source == 'none':
            if definition.id == 'project_report' and report is not None:
                if report.profile_revision == profile_rev:
                    status, source = 'prepared', 'confirmed_record'
                else:
                    status, source = 'needs_review', 'unconfirmed_record'
            else:
                matches = [scan for scan in scans if scan.document_type == definition.id]
                if any(scan.status == 'confirmed' and scan.confirmed_fields for scan in matches):
                    status, source = 'prepared', 'confirmed_record'
                elif matches:
                    status, source = 'needs_review', 'unconfirmed_record'
        items.append({**definition.model_dump(), 'status': status, 'source': source})
    return {'mode': 'live', 'scheme_id': scheme_id, 'items': items,
            'prepared': sum(item['status'] == 'prepared' for item in items), 'total': len(items)}


def change(db, owner, catalog, body, fields):
    if body.document_id not in {item.id for item in requirements(catalog, body.scheme_id, fields)}:
        raise HTTPException(422)
    db.execute(insert(DocumentChecklist).values(founder_id=owner, scheme_id=body.scheme_id or '',
        document_id=body.document_id, status=body.status).on_conflict_do_update(
            index_elements=['founder_id', 'scheme_id', 'document_id'], set_={'status': body.status}))
    db.commit()
    return readiness(db, owner, catalog, body.scheme_id, fields)
