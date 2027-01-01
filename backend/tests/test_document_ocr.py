"""DOC-02 OCR, validation, privacy, checklist recalculation, and isolation tests.

Uses plain non-identity text fixtures (no generated ID cards or real personal data).
"""
from io import BytesIO
from subprocess import CompletedProcess
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import DocumentScan, FounderProfile, User, database
from app.documents import DocumentScanError, approved_fields, scan_image
from app.main import create_app
from app.seed import seed


def plain_text_png(lines: list[str], *, size=(960, 380)) -> bytes:
    """Render simple black-on-white text for testing Tesseract without card graphics."""
    img = Image.new('RGB', size, 'white')
    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default(size=26)
    y = 24
    for line in lines:
        draw.text((24, y), line, fill='black', font=font)
        y += 48
    out = BytesIO()
    img.save(out, format='PNG')
    return out.getvalue()


def blank_png() -> bytes:
    out = BytesIO()
    Image.new('RGB', (160, 80), 'white').save(out, format='PNG')
    return out.getvalue()


def signup(client, username):
    res = client.post('/api/v1/auth/signup', json=dict(
        full_name=username, username=username,
        password='longpassword123', city='Pune', role='founder', language='en',
    ))
    assert res.status_code == 201
    return {'Authorization': 'Bearer ' + res.json()['access_token']}


@pytest.fixture
def api(tmp_path):
    engine = database(tmp_path / 'doc02.sqlite3')
    seed(engine)
    with TestClient(create_app(engine)) as client:
        yield client, engine
    engine.dispose()


def test_real_tesseract_extracts_aadhaar_and_pan_text_fixtures():
    aadhaar_img = plain_text_png([
        'DEMO AADHAAR TEXT FIXTURE',
        'Name: Asha Kulkarni',
        'DOB: 12/05/1990',
        'Address: 14 Market Road Pune 411001',
        '1234 5678 9012',
    ])
    res_a = scan_image(aadhaar_img, 'aadhaar')
    assert res_a['proposed_fields'].get('masked_reference') == 'XXXX XXXX 9012'
    assert '1234 5678 9012' not in str(res_a)
    assert res_a['proposed_fields'].get('date_of_birth') == '12/05/1990'
    assert 'Asha' in res_a['proposed_fields'].get('name', '')
    assert 'Market' in res_a['proposed_fields'].get('address', '')

    pan_img = plain_text_png([
        'SPECIMEN INCOME TAX DEPARTMENT',
        'Permanent Account Number',
        'Name: Priya Patil',
        'Father Name: Rajesh Patil',
        'DOB: 04-08-1992',
        'ABCDE1234F',
    ])
    res_p = scan_image(pan_img, 'pan')
    assert res_p['proposed_fields'].get('masked_reference') == 'XXXXX1234X'
    assert 'ABCDE1234F' not in str(res_p)
    assert res_p['proposed_fields'].get('date_of_birth') == '04/08/1992'
    assert 'Priya' in res_p['proposed_fields'].get('name', '')
    assert 'address' not in res_p['proposed_fields']


def test_blurry_blank_and_wrong_document_types_rejected():
    # Real Tesseract on a completely blank image produces no readable text.
    with pytest.raises(DocumentScanError) as blank_err:
        scan_image(blank_png(), 'aadhaar')
    assert blank_err.value.code == 'UNREADABLE_IMAGE'
    assert blank_err.value.retryable is True

    # Corrupted bytes fail cleanly.
    with pytest.raises(DocumentScanError) as bad_err:
        scan_image(b'not-an-image', 'pan')
    assert bad_err.value.code == 'UNREADABLE_IMAGE'

    # PAN text uploaded as Aadhaar -> WRONG_DOCUMENT_TYPE.
    pan_text = b'SAMPLE INCOME TAX DEPARTMENT\nPermanent Account Number\nABCDE1234F\nDOB: 01/01/1990'
    with patch('app.documents.subprocess.run', return_value=CompletedProcess([], 0, pan_text, b'')):
        with pytest.raises(DocumentScanError) as wrong_a:
            scan_image(blank_png(), 'aadhaar')
    assert wrong_a.value.code == 'WRONG_DOCUMENT_TYPE'

    # Aadhaar text uploaded as PAN -> WRONG_DOCUMENT_TYPE.
    aadhaar_text = b'DEMO AADHAAR UIDAI\n1234 5678 9012\nDOB: 01/01/1990'
    with patch('app.documents.subprocess.run', return_value=CompletedProcess([], 0, aadhaar_text, b'')):
        with pytest.raises(DocumentScanError) as wrong_p:
            scan_image(blank_png(), 'pan')
    assert wrong_p.value.code == 'WRONG_DOCUMENT_TYPE'

    # Unmarked text rejected.
    with patch('app.documents.subprocess.run', return_value=CompletedProcess([], 0, b'AADHAAR 1234 5678 9012', b'')):
        with pytest.raises(DocumentScanError) as unmarked:
            scan_image(blank_png(), 'aadhaar')
    assert unmarked.value.code == 'UNMARKED_SAMPLE'


def test_partial_and_empty_extraction_never_invent_fields():
    sparse = b'DEMO SPECIMEN CARD\nXXXX XXXX 4321'
    with patch('app.documents.subprocess.run', return_value=CompletedProcess([], 0, sparse, b'')):
        res = scan_image(blank_png(), 'aadhaar')
    assert res['proposed_fields'] == {'masked_reference': 'XXXX XXXX 4321'}
    assert set(res['missing_fields']) == {'name', 'date_of_birth', 'address'}
    assert res['warnings'] == ['PARTIAL_EXTRACTION']

    unparsed = b'DEMO SPECIMEN DOCUMENT BLURRY TEXT'
    with patch('app.documents.subprocess.run', return_value=CompletedProcess([], 0, unparsed, b'')):
        empty = scan_image(blank_png(), 'pan')
    assert empty['proposed_fields'] == {}
    assert set(empty['missing_fields']) == {'name', 'date_of_birth', 'masked_reference'}
    assert empty['warnings'] == ['NO_FIELDS_EXTRACTED']


def test_approved_fields_validation_protects_privacy():
    valid_a = approved_fields('aadhaar', {
        'masked_reference': 'XXXX XXXX 9012',
        'name': 'Asha Kulkarni',
        'date_of_birth': '12-05-1990',
        'address': '14 Market Road, Pune 411001',
    })
    assert valid_a['date_of_birth'] == '12/05/1990'

    valid_p = approved_fields('pan', {
        'masked_reference': 'XXXXX1234X',
        'name': 'Priya Patil',
        'date_of_birth': '1992',
    })
    assert valid_p['date_of_birth'] == '1992'

    for kind, bad in [
        ('aadhaar', {'name': 'Asha'}),  # missing masked_reference
        ('aadhaar', {'masked_reference': '1234 5678 9012'}),
        ('aadhaar', {'masked_reference': 'XXXX XXXX 9012', 'name': 'Asha 123'}),
        ('aadhaar', {'masked_reference': 'XXXX XXXX 9012', 'date_of_birth': '31/02/1990'}),
        ('aadhaar', {'masked_reference': 'XXXX XXXX 9012', 'address': '1234 5678 9012 Pune'}),
        ('aadhaar', {'masked_reference': 'XXXX XXXX 9012', 'address': 'mail@example.com'}),
        ('pan', {'masked_reference': 'ABCDE1234F'}),
        ('pan', {'masked_reference': 'XXXXX1234X', 'address': 'Should not be allowed on PAN'}),
    ]:
        with pytest.raises(DocumentScanError):
            approved_fields(kind, bad)


def test_http_scan_manual_correction_checklist_update_and_isolation(api):
    client, engine = api
    alice = signup(client, 'alice_doc')
    bob = signup(client, 'bob_doc')

    # Baseline readiness: missing.
    base = client.get('/api/v1/documents/readiness', headers=alice).json()
    assert base['prepared'] == 0
    assert base['items'][0]['id'] == 'aadhaar' and base['items'][0]['status'] == 'missing'

    # Set manual missing first to confirm a freshly confirmed scan recalculates it.
    assert client.post('/api/v1/documents/readiness', headers=alice,
                       json=dict(scheme_id=None, document_id='aadhaar', status='missing')).status_code == 200

    # Wrong document type returns structured error code.
    pan_text = b'SAMPLE INCOME TAX\nPermanent Account Number\nABCDE1234F'
    with patch('app.documents.subprocess.run', return_value=CompletedProcess([], 0, pan_text, b'')):
        bad_type = client.post(
            '/api/v1/documents/scan',
            headers=alice,
            files={'image': ('pan.png', blank_png(), 'image/png')},
            data={'document_type': 'aadhaar', 'demo_acknowledged': 'true'},
        )
    assert bad_type.status_code == 422
    assert bad_type.json()['error']['code'] == 'WRONG_DOCUMENT_TYPE'

    # Valid Aadhaar scan -> proposed -> checklist becomes unconfirmed/needs_review only when no manual override.
    aadhaar_text = (
        b'DEMO AADHAAR\n'
        b'Name: Asha Typo\n'
        b'DOB: 12/05/1990\n'
        b'Address: 14 Market Road Pune 411001\n'
        b'1234 5678 9012'
    )
    with patch('app.documents.subprocess.run', return_value=CompletedProcess([], 0, aadhaar_text, b'')):
        scanned = client.post(
            '/api/v1/documents/scan',
            headers=alice,
            files={'image': ('aadhaar.png', blank_png(), 'image/png')},
            data={'document_type': 'aadhaar', 'demo_acknowledged': 'true'},
        )
    assert scanned.status_code == 200
    body = scanned.json()
    scan_id = body['scan_id']
    assert body['masked_reference'] == 'XXXX XXXX 9012'
    assert '1234 5678 9012' not in str(body)

    # Confirm with manual correction of name and address.
    confirmed = client.post(
        f'/api/v1/documents/{scan_id}/confirm',
        headers=alice,
        json={'fields': {
            'masked_reference': 'XXXX XXXX 9012',
            'name': 'Asha Kulkarni',
            'date_of_birth': '12/05/1990',
            'address': '14 Market Road, Pune 411001',
        }},
    )
    assert confirmed.status_code == 200
    assert confirmed.json()['fields']['name'] == 'Asha Kulkarni'

    # Checklist automatically recalculated to prepared (confirmed_record).
    after_confirm = client.get('/api/v1/documents/readiness', headers=alice).json()
    assert after_confirm['prepared'] == 1
    assert after_confirm['items'][0]['status'] == 'prepared'
    assert after_confirm['items'][0]['source'] == 'confirmed_record'
    assert '9012' not in str(after_confirm)
    assert 'Asha' not in str(after_confirm)

    # Founder profile was NOT silently overwritten.
    with Session(engine) as db:
        alice_id = db.scalar(select(User.id).where(User.username == 'alice_doc'))
        assert db.get(FounderProfile, alice_id).confirmed_fields == {}
        stored = db.get(DocumentScan, scan_id)
        assert '1234 5678 9012' not in str(stored.proposed_fields)
        assert '1234 5678 9012' not in str(stored.confirmed_fields)

    # Account isolation: Bob sees nothing and cannot mutate Alice's scan.
    assert client.get('/api/v1/documents', headers=bob).json()['documents'] == []
    assert client.get('/api/v1/documents/readiness', headers=bob).json()['prepared'] == 0
    assert client.delete(f'/api/v1/documents/{scan_id}', headers=bob).status_code == 404

    # Deleting Alice's record recalculates checklist back to missing.
    assert client.delete(f'/api/v1/documents/{scan_id}', headers=alice).status_code == 204
    after_delete = client.get('/api/v1/documents/readiness', headers=alice).json()
    assert after_delete['prepared'] == 0
    assert after_delete['items'][0]['status'] == 'missing'
    assert after_delete['items'][0]['source'] == 'none'
