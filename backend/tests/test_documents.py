from io import BytesIO
from subprocess import CompletedProcess
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from fastapi import HTTPException
from PIL import Image

from app.documents import approved_fields, render_pdf, scan_image, signature


def sample_image():
    out = BytesIO()
    Image.new('RGB', (80, 40), 'white').save(out, format='PNG')
    return out.getvalue()


def test_scan_masks_and_rejects_unmarked_images():
    with patch('app.documents.subprocess.run', return_value=CompletedProcess([], 0, b'DEMO Aadhaar 1234 5678 9012', b'')):
        proposal = scan_image(sample_image(), 'aadhaar')
    assert proposal['proposed_fields'] == {'masked_reference': 'XXXX XXXX 9012'}
    assert '1234 5678 9012' not in str(proposal)
    with patch('app.documents.subprocess.run', return_value=CompletedProcess([], 0, b'Aadhaar 1234 5678 9012', b'')):
        with pytest.raises(HTTPException):
            scan_image(sample_image(), 'aadhaar')
    with pytest.raises(HTTPException):
        approved_fields('aadhaar', {'masked_reference': '1234 5678 9012'})


def test_pack_changes_with_confirmed_price_and_document():
    fields = dict(product='पापड', price_paise=6500, materials_paise=2500,
                  packaging_paise=800, labor_paise=1000, other_variable_paise=900,
                  expected_units=300, fixed_cost_paise=150000)
    profile = SimpleNamespace(revision=2, confirmed_fields=fields)
    scan = SimpleNamespace(id='one', document_type='aadhaar', status='confirmed',
                           confirmed_fields={'masked_reference': 'XXXX XXXX 9012'})
    before = signature(profile, [scan])
    pdf = render_pdf(profile, [scan])
    assert pdf.startswith(b'%PDF-')
    profile.confirmed_fields = {**fields, 'price_paise': 5000}
    profile.revision = 3
    assert signature(profile, [scan]) != before
    assert render_pdf(profile, [scan]) != pdf


def test_document_routes_enforce_owner_without_exposing_scan(tmp_path):
    from sqlalchemy.orm import Session
    from app.db import DocumentScan, User, database
    from app.main import create_app
    from app.schemas import DocumentConfirm
    from app.seed import seed
    engine = database(tmp_path / 'documents.sqlite3')
    seed(engine)
    app = create_app(engine)
    with Session(engine) as db, db.begin():
        founder_id = db.query(User).filter_by(username='sunita').one().id
        supplier_id = db.query(User).filter_by(username='supplier').one().id
        scan = DocumentScan(founder_id=founder_id, document_type='aadhaar',
                            proposed_fields={'masked_reference': 'XXXX XXXX 9012'})
        db.add(scan)
        db.flush()
        scan_id = scan.id
    endpoint = next(route.endpoint for route in app.routes if route.path == '/api/v1/documents/{scan_id}/confirm')
    with Session(engine) as db:
        with pytest.raises(HTTPException) as error:
            endpoint(scan_id, DocumentConfirm(fields={'masked_reference': 'XXXX XXXX 9012'}),
                     SimpleNamespace(user_id=supplier_id), db)
        assert error.value.status_code == 404
        assert db.get(DocumentScan, scan_id).status == 'proposed'
    engine.dispose()


def test_business_checklist_changes_with_product():
    from app.documents import checklist_for
    food = checklist_for({'product': 'papad'})
    tailoring = checklist_for({'product': 'tailoring'})
    assert any(item['title'].startswith('FSSAI') for item in food)
    assert not any(item['title'].startswith('FSSAI') for item in tailoring)
    assert all(item['url'].startswith('https://') for item in food + tailoring)


def test_old_pack_is_rejected_after_profile_edit(tmp_path):
    from sqlalchemy.orm import Session
    from app.db import FounderProfile, User, database
    from app.main import create_app
    from app.seed import seed
    engine = database(tmp_path / 'pack.sqlite3')
    seed(engine)
    app = create_app(engine)
    create = next(route.endpoint for route in app.routes if route.path == '/api/v1/documents/packs' and 'POST' in route.methods)
    download = next(route.endpoint for route in app.routes if route.path == '/api/v1/documents/packs/{pack_id}/download')
    with Session(engine) as db:
        founder_id = db.query(User).filter_by(username='sunita').one().id
        actor = SimpleNamespace(user_id=founder_id)
        pack_id = create(actor, db)['pack_id']
        assert download(pack_id, actor, db).media_type == 'application/pdf'
        db.get(FounderProfile, founder_id).revision += 1
        db.commit()
        with pytest.raises(HTTPException) as error:
            download(pack_id, actor, db)
        assert error.value.status_code == 409
    engine.dispose()


@pytest.mark.parametrize(('kind', 'ocr', 'field', 'value'), [
    ('pan', b'DEMO PAN ABCDE1234F', 'masked_reference', 'XXXXX1234X'),
    ('utility', b'SYNTHETIC electricity bill', 'masked_reference', 'UTILITY DEMO'),
    ('quotation', b'SAMPLE quote Rs. 10,000', 'amount_paise', 1_000_000),
])
def test_supported_synthetic_layouts(kind, ocr, field, value):
    with patch('app.documents.subprocess.run', return_value=CompletedProcess([], 0, ocr, b'')):
        proposal = scan_image(sample_image(), kind)
    assert proposal['proposed_fields'][field] == value
    assert ocr.decode().replace('DEMO', '') not in str(proposal)


def test_reset_clears_document_records(tmp_path):
    from sqlalchemy.orm import Session
    from app.db import DocumentPack, DocumentScan, User, database
    from app.seed import seed
    engine = database(tmp_path / 'reset.sqlite3')
    seed(engine)
    with Session(engine) as db, db.begin():
        founder_id = db.query(User).filter_by(username='sunita').one().id
        db.add(DocumentScan(founder_id=founder_id, document_type='aadhaar',
                            proposed_fields={'masked_reference': 'XXXX XXXX 9012'}))
        db.add(DocumentPack(founder_id=founder_id, profile_revision=0, document_signature='example'))
    seed(engine, reset=True)
    with Session(engine) as db:
        assert not db.query(DocumentScan).filter_by(founder_id=founder_id).count()
        assert not db.query(DocumentPack).filter_by(founder_id=founder_id).count()
    engine.dispose()


def test_scan_handles_premasked_aadhaar_devanagari_decimal_and_hin_pack():
    with patch('app.documents.subprocess.run', return_value=CompletedProcess([], 0, 'DEMO XXXX XXXX ९०१२'.encode(), b'')) as run:
        proposal = scan_image(sample_image(), 'aadhaar')
    assert proposal['proposed_fields'] == {'masked_reference': 'XXXX XXXX 9012'}
    assert run.call_args.args[0][-1] == 'eng+mar+hin'

    with patch('app.documents.subprocess.run', return_value=CompletedProcess([], 0, 'नमुना quote ₹१,२५०.५०'.encode(), b'')):
        quote = scan_image(sample_image(), 'quotation')
    assert quote['proposed_fields']['amount_paise'] == 125_050

    with pytest.raises(HTTPException) as spoofed:
        scan_image(b'not-a-real-image', 'aadhaar')
    assert spoofed.value.status_code == 422


def test_render_pdf_distinguishes_missing_fixed_cost_from_loss():
    captured = []

    class FakeHTML:
        def __init__(self, string, url_fetcher):
            captured.append(string)
            with pytest.raises(ValueError):
                url_fetcher('https://example.invalid/evil.png')

        def write_pdf(self):
            return b'%PDF-fake'

    base_fields = dict(product='पापड', materials_paise=2500, packaging_paise=800,
                       labor_paise=1000, other_variable_paise=900)
    with patch('app.documents.HTML', FakeHTML):
        render_pdf(SimpleNamespace(revision=1, confirmed_fields={**base_fields, 'price_paise': 6500}), [])
        render_pdf(SimpleNamespace(revision=2, confirmed_fields={**base_fields, 'price_paise': 5000}), [])

    assert 'स्थिर खर्च पुष्टी आवश्यक' in captured[0]
    assert 'या किंमतीत ब्रेक-इव्हन नाही' not in captured[0]
    assert 'या किंमतीत ब्रेक-इव्हन नाही' in captured[1]


def test_documents_http_flow_auth_headers_and_delete_invalidation(tmp_path):
    from fastapi.testclient import TestClient
    from app.db import database
    from app.documents import MAX_BODY_BYTES
    from app.main import create_app
    from app.seed import seed

    engine = database(tmp_path / 'http_docs.sqlite3')
    passwords = seed(engine)
    with TestClient(create_app(engine)) as client:
        def login(username):
            resp = client.post('/api/v1/auth/login', json={'username': username, 'password': passwords[username]})
            assert resp.status_code == 200
            return {'Authorization': 'Bearer ' + resp.json()['access_token']}

        founder = login('sunita')
        supplier = login('supplier')

        # Unauthenticated / supplier access denied.
        assert client.get('/api/v1/documents').status_code == 401
        assert client.get('/api/v1/documents', headers=supplier).status_code == 403
        assert client.post('/api/v1/documents/packs', headers=supplier).status_code == 403

        # Spoofed image content and missing acknowledgement rejected.
        bad_ack = client.post(
            '/api/v1/documents/scan',
            headers=founder,
            files={'image': ('doc.png', sample_image(), 'image/png')},
            data={'document_type': 'aadhaar', 'demo_acknowledged': 'false'},
        )
        assert bad_ack.status_code == 422
        spoofed = client.post(
            '/api/v1/documents/scan',
            headers=founder,
            files={'image': ('doc.png', b'not-a-png', 'image/png')},
            data={'document_type': 'aadhaar', 'demo_acknowledged': 'true'},
        )
        assert spoofed.status_code == 422

        # Oversized body rejected with 413.
        too_big = client.post(
            '/api/v1/documents/scan',
            headers=founder,
            files={'image': ('doc.png', b'x' * (MAX_BODY_BYTES + 10), 'image/png')},
            data={'document_type': 'aadhaar', 'demo_acknowledged': 'true'},
        )
        assert too_big.status_code == 413

        # Valid multipart scan -> list -> confirm -> pack -> download -> delete -> pack invalidated.
        with patch('app.documents.subprocess.run', return_value=CompletedProcess([], 0, b'DEMO Aadhaar XXXX XXXX 4321', b'')):
            scanned = client.post(
                '/api/v1/documents/scan',
                headers=founder,
                files={'image': ('doc.png', sample_image(), 'image/png')},
                data={'document_type': 'aadhaar', 'demo_acknowledged': 'true'},
            )
        assert scanned.status_code == 200
        scan_id = scanned.json()['scan_id']
        assert scanned.json()['masked_reference'] == 'XXXX XXXX 4321'

        listed = client.get('/api/v1/documents', headers=founder)
        assert listed.status_code == 200 and len(listed.json()['documents']) == 1

        confirm_url = f'/api/v1/documents/{scan_id}/confirm'
        assert client.post(confirm_url, headers=supplier, json={'fields': {'masked_reference': 'XXXX XXXX 4321'}}).status_code == 404
        confirmed = client.post(confirm_url, headers=founder, json={'fields': {'masked_reference': 'XXXX XXXX 4321'}})
        assert confirmed.status_code == 200 and confirmed.json()['confirmation_state'] == 'confirmed'
        # Duplicate confirmation fails with 409.
        assert client.post(confirm_url, headers=founder, json={'fields': {'masked_reference': 'XXXX XXXX 4321'}}).status_code == 409

        pack = client.post('/api/v1/documents/packs', headers=founder)
        assert pack.status_code == 200
        download_path = pack.json()['download_path']
        assert client.get(download_path, headers=supplier).status_code == 404
        pdf_resp = client.get(download_path, headers=founder)
        assert pdf_resp.status_code == 200
        assert pdf_resp.headers['content-type'] == 'application/pdf'
        assert pdf_resp.headers['cache-control'] == 'no-store'
        assert pdf_resp.headers['x-content-type-options'] == 'nosniff'
        assert pdf_resp.content.startswith(b'%PDF-')

        # Delete requires owner and invalidates previously issued pack.
        assert client.delete(f'/api/v1/documents/{scan_id}', headers=supplier).status_code == 404
        assert client.delete(f'/api/v1/documents/{scan_id}', headers=founder).status_code == 204
        assert client.get('/api/v1/documents', headers=founder).json()['documents'] == []
        assert client.get(download_path, headers=founder).status_code == 409
    engine.dispose()
