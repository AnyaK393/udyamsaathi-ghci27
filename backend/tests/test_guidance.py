"""DOC-04 Registration & current account guidance, progress persistence, PDF sheets, and privacy tests."""
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import guidance
from app.db import DocumentScan, FounderProfile, User, database
from app.main import create_app
from app.seed import seed


def signup(client, username, full_name, city='Pune', language='en'):
    res = client.post('/api/v1/auth/signup', json=dict(
        full_name=full_name, username=username,
        password='longpassword123', city=city, role='founder', language=language,
    ))
    assert res.status_code == 201
    return {'Authorization': 'Bearer ' + res.json()['access_token']}


def login(client, username, password):
    res = client.post('/api/v1/auth/login', json=dict(username=username, password=password))
    assert res.status_code == 200
    return {'Authorization': 'Bearer ' + res.json()['access_token']}


@pytest.fixture
def env(tmp_path):
    engine = database(tmp_path / 'guidance.sqlite3')
    passwords = seed(engine)
    with TestClient(create_app(engine)) as client:
        yield client, engine, passwords
    engine.dispose()


def test_guidance_workflows_sources_prefill_privacy_and_isolation(env):
    client, engine, passwords = env
    sunita = login(client, 'sunita', passwords['sunita'])
    other = signup(client, 'outside_mh', 'Kavita Rao', city='Bengaluru')
    supplier = login(client, 'supplier', passwords['supplier'])

    # Auth & role protection.
    assert client.get('/api/v1/documents/guidance').status_code == 401
    assert client.get('/api/v1/documents/guidance', headers=supplier).status_code == 403
    assert client.get('/api/v1/documents/guidance/udyam/sheet', headers=supplier).status_code == 403

    # Seed Sunita with Maharashtra pickle business, team size 4, and confirmed masked Aadhaar/PAN.
    with Session(engine) as db, db.begin():
        sunita_id = db.scalar(select(User.id).where(User.username == 'sunita'))
        prof = db.get(FounderProfile, sunita_id)
        prof.confirmed_fields = {
            'business_type': 'Pickle business',
            'business_state': 'MH',
            'team_size': 4,
        }
        db.add_all([
            DocumentScan(
                founder_id=sunita_id,
                document_type='aadhaar',
                status='confirmed',
                confirmed_fields={
                    'masked_reference': 'XXXX XXXX 9012',
                    'address': '14 Market Road, Pune 411001',
                },
            ),
            DocumentScan(
                founder_id=sunita_id,
                document_type='pan',
                status='confirmed',
                confirmed_fields={'masked_reference': 'XXXXX1234X'},
            ),
        ])

    guides = client.get('/api/v1/documents/guidance', headers=sunita).json()['guides']
    assert [g['id'] for g in guides] == ['udyam', 'shop_act', 'current_account']
    by_id = {g['id']: g for g in guides}

    # Verified official URLs and checked dates.
    assert by_id['udyam']['source_url'] == 'https://udyamregistration.gov.in/'
    assert by_id['shop_act']['source_url'] == 'https://aaplesarkar.mahaonline.gov.in/'
    assert by_id['current_account']['source_url'] == 'https://www.rbi.org.in/'
    assert all(g['checked_on'] == '2027-01-01' for g in guides)

    # Complete multilingual spoken text (contains every step, ZERO identity numbers).
    for g in guides:
        for lang in ('en', 'hi', 'mr'):
            script = g['spoken_text'][lang]
            assert g['title'][lang] in script
            assert g['summary'][lang] in script
            for step in g['steps']:
                assert step['text'][lang] in script
            assert '9012' not in script
            assert '1234' not in script
            assert 'Market Road' not in script

    # Prefilled facts vs missing items.
    udyam_avail = ' '.join(x['en'] for x in by_id['udyam']['available_info'])
    assert 'Pickle business' in udyam_avail
    assert 'XXXX XXXX 9012' in udyam_avail
    assert 'XXXXX1234X' in udyam_avail
    assert any('OTP' in x['en'] for x in by_id['udyam']['missing_info'])
    assert 'Form F' in by_id['shop_act']['applicability']['en']
    assert 'no single universal bank checklist' in by_id['current_account']['fee_note']['en'].lower()

    # Outside Maharashtra applicability check & isolation.
    with Session(engine) as db, db.begin():
        other_id = db.scalar(select(User.id).where(User.username == 'outside_mh'))
        db.get(FounderProfile, other_id).confirmed_fields = {'business_state': 'other', 'team_size': 12}
    other_guides = {g['id']: g for g in client.get('/api/v1/documents/guidance', headers=other).json()['guides']}
    assert 'outside Maharashtra' in other_guides['shop_act']['applicability']['en']
    assert 'Pickle business' not in str(other_guides)
    assert '9012' not in str(other_guides)

    # Maharashtra >= 10 workers suggests registration rather than intimation.
    with Session(engine) as db, db.begin():
        prof = db.get(FounderProfile, sunita_id)
        prof.confirmed_fields = {**prof.confirmed_fields, 'team_size': 14}
    updated_shop = {g['id']: g for g in client.get('/api/v1/documents/guidance', headers=sunita).json()['guides']}['shop_act']
    assert 'Registration' in updated_shop['applicability']['en']


def test_guidance_progress_persistence_validation_and_isolation(env):
    client, _engine, passwords = env
    sunita = login(client, 'sunita', passwords['sunita'])
    other = signup(client, 'founder_b', 'Rina Shah', city='Mumbai')

    # Invalid guide or step ID rejected.
    assert client.post('/api/v1/documents/guidance/fake/progress', headers=sunita, json={'completed_steps': []}).status_code == 404
    assert client.post('/api/v1/documents/guidance/udyam/progress', headers=sunita, json={'completed_steps': ['bad']}).status_code == 422

    # Save partial progress -> in_progress.
    res = client.post('/api/v1/documents/guidance/udyam/progress', headers=sunita, json={'completed_steps': ['u1', 'u2', 'u1']})
    assert res.status_code == 200
    prog = res.json()['guide']['progress']
    assert prog['completed_steps'] == ['u1', 'u2']
    assert prog['completed_count'] == 2 and prog['status'] == 'in_progress'

    # Save all steps -> ready.
    full = client.post('/api/v1/documents/guidance/udyam/progress', headers=sunita,
                       json={'completed_steps': ['u1', 'u2', 'u3', 'u4', 'u5', 'u6']}).json()['guide']['progress']
    assert full['status'] == 'ready' and full['completed_count'] == 6

    # Isolated from founder_b.
    b_udyam = next(g for g in client.get('/api/v1/documents/guidance', headers=other).json()['guides'] if g['id'] == 'udyam')
    assert b_udyam['progress']['completed_count'] == 0 and b_udyam['progress']['status'] == 'not_started'


def test_reference_sheet_pdfs_marked_unofficial_and_safe(env):
    client, engine, passwords = env
    sunita = login(client, 'sunita', passwords['sunita'])

    with Session(engine) as db:
        sunita_id = db.scalar(select(User.id).where(User.username == 'sunita'))
        captured = []

        class CaptureHTML:
            def __init__(self, string, url_fetcher):
                captured.append(string)
                with pytest.raises(ValueError):
                    url_fetcher('https://example.invalid/x.png')

            def write_pdf(self):
                return b'%PDF-test'

        with patch('app.guidance.HTML', CaptureHTML):
            for gid in ('udyam', 'shop_act', 'current_account'):
                guidance.render_reference_sheet_pdf(db, sunita_id, gid)

    for html in captured:
        assert 'UNOFFICIAL PREPARATION DOCUMENT' in html
        assert 'not</strong> a government form' in html
        assert '____________________________' in html

    # Real PDF download over HTTP for all 3 guides.
    for gid in ('udyam', 'shop_act', 'current_account'):
        resp = client.get(f'/api/v1/documents/guidance/{gid}/sheet', headers=sunita)
        assert resp.status_code == 200
        assert resp.headers['content-type'] == 'application/pdf'
        assert resp.headers['cache-control'] == 'no-store'
        assert resp.headers['x-content-type-options'] == 'nosniff'
        assert f'udyamsaathi-{gid}-reference-sheet.pdf' in resp.headers['content-disposition']
        assert resp.content.startswith(b'%PDF-')
        assert len(resp.content) > 4000

    assert client.get('/api/v1/documents/guidance/unknown/sheet', headers=sunita).status_code == 404
