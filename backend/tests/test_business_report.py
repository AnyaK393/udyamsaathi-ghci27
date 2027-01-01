"""DOC-03 Business Project Report PDF, arithmetic, privacy, staleness, and isolation tests."""
import json
import shutil
from pathlib import Path
from unittest.mock import patch

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import business_report
from app.db import BusinessReport, DocumentScan, FounderProfile, User, database
from app.main import create_app
from app.scheme_catalog import load_catalog
from app.seed import seed


def signup(client, username, full_name, city='Nashik'):
    res = client.post('/api/v1/auth/signup', json=dict(
        full_name=full_name, username=username,
        password='longpassword123', city=city, role='founder', language='en',
    ))
    assert res.status_code == 201
    return {'Authorization': 'Bearer ' + res.json()['access_token']}


def login(client, username, password):
    res = client.post('/api/v1/auth/login', json=dict(username=username, password=password))
    assert res.status_code == 200
    return {'Authorization': 'Bearer ' + res.json()['access_token']}


@pytest.fixture
def env(tmp_path):
    engine = database(tmp_path / 'report.sqlite3')
    passwords = seed(engine)
    with TestClient(create_app(engine)) as client:
        yield client, engine, passwords
    engine.dispose()


def test_sunita_and_incomplete_new_founder_generate_real_pdfs_and_isolate(env):
    client, engine, passwords = env
    sunita = login(client, 'sunita', passwords['sunita'])
    newcomer = signup(client, 'new_founder', 'Meera Joshi', city='Nagpur')
    supplier = login(client, 'supplier', passwords['supplier'])

    # Auth & role checks.
    assert client.get('/api/v1/documents/report').status_code == 401
    assert client.get('/api/v1/documents/report', headers=supplier).status_code == 403
    assert client.post('/api/v1/documents/report', headers=supplier).status_code == 403

    # Initially no report exists.
    assert client.get('/api/v1/documents/report', headers=newcomer).json()['report'] is None

    # Populate Sunita with pickle business facts and a confirmed DocumentScan (to verify identity exclusion).
    with Session(engine) as db, db.begin():
        sunita_id = db.scalar(select(User.id).where(User.username == 'sunita'))
        profile = db.get(FounderProfile, sunita_id)
        profile.confirmed_fields = {
            'business_type': 'Pickle business',
            'product': 'Homemade mango pickle',
            'business_stage': 'existing',
            'price_paise': 15000,
            'materials_paise': 6000,
            'packaging_paise': 2000,
            'labor_paise': 2000,
            'other_variable_paise': 500,
            'expected_units': 100,
            'fixed_cost_paise': 200000,
            'available_capital_paise': 500000,
        }
        profile.revision = 2
        db.add(DocumentScan(
            founder_id=sunita_id,
            document_type='aadhaar',
            status='confirmed',
            confirmed_fields={
                'masked_reference': 'XXXX XXXX 9876',
                'name': 'SECRET_ID_NAME',
                'date_of_birth': '01/02/1988',
                'address': 'SECRET_STREET_ADDRESS 411001',
            },
        ))

    with patch('app.business_report.key', return_value=None):
        s_gen = client.post('/api/v1/documents/report', headers=sunita)
        n_gen = client.post('/api/v1/documents/report', headers=newcomer)

    assert s_gen.status_code == 200 and n_gen.status_code == 200
    s_rep = s_gen.json()['report']
    n_rep = n_gen.json()['report']

    # Deterministic math for Sunita:
    # unit_cost = 60+20+20+5 = ₹105 (10500 paise); contribution = 150-105 = ₹45 (4500 paise)
    # monthly_need = 105*100 + 2000 = ₹12,500 (1250000 paise); own = ₹5,000; gap = ₹7,500 (750000 paise)
    assert s_rep['preview']['unit_contribution_paise'] == 4500
    assert s_rep['preview']['funding_need_paise'] == 1250000
    assert s_rep['preview']['own_contribution_paise'] == 500000
    assert s_rep['preview']['funding_gap_paise'] == 750000
    assert s_rep['preview']['fixed_costs_included'] is True
    assert set(s_rep['explanations']) == {'en', 'hi', 'mr'}

    # New incomplete founder has no invented numbers.
    assert n_rep['preview']['unit_contribution_paise'] is None
    assert n_rep['preview']['funding_need_paise'] is None
    assert n_rep['preview']['funding_gap_paise'] is None
    assert n_rep['preview']['missing_count'] > 5

    # Download real PDFs and verify headers.
    s_pdf = client.get(s_rep['download_path'], headers=sunita)
    assert s_pdf.status_code == 200
    assert s_pdf.headers['content-type'] == 'application/pdf'
    assert s_pdf.headers['cache-control'] == 'no-store'
    assert s_pdf.headers['x-content-type-options'] == 'nosniff'
    assert 'udyamsaathi-business-report.pdf' in s_pdf.headers['content-disposition']
    assert s_pdf.content.startswith(b'%PDF-')
    assert len(s_pdf.content) > 5000

    n_pdf = client.get(n_rep['download_path'], headers=newcomer)
    assert n_pdf.status_code == 200 and n_pdf.content.startswith(b'%PDF-')
    assert n_pdf.content != s_pdf.content

    # Owner isolation: newcomer cannot download Sunita's report.
    assert client.get(s_rep['download_path'], headers=newcomer).status_code == 404

    # Checklist updated automatically for BOTH General and PMEGP_NEW.
    gen_check = client.get('/api/v1/documents/readiness', headers=sunita).json()
    pr_item = next(i for i in gen_check['items'] if i['id'] == 'project_report')
    assert pr_item['status'] == 'prepared' and pr_item['source'] == 'confirmed_record'
    pmegp_check = client.get('/api/v1/documents/readiness', headers=sunita, params={'scheme_id': 'PMEGP_NEW'}).json()
    assert pmegp_check['items'][0]['status'] == 'prepared'

    # Privacy check: rendered HTML contains all 9 sections, disclaimer, and NO identity data.
    version, catalog = load_catalog()
    captured = []

    class CaptureHTML:
        def __init__(self, string, url_fetcher):
            captured.append(string)
            with pytest.raises(ValueError):
                url_fetcher('https://example.invalid/x.png')

        def write_pdf(self):
            return b'%PDF-test'

    with Session(engine) as db, patch('app.business_report.HTML', CaptureHTML):
        ctx = business_report.gather_report_context(db, sunita_id, version, catalog)
        narr = business_report._deterministic_narrative(ctx)
        business_report.render_business_report_pdf(ctx, narr, 'deterministic', 1700000000)

    html = captured[0]
    for heading in (
        '1. Founder &amp; Business Overview',
        '2. Products, Services &amp; Business Stage',
        '3. Existing Customers &amp; Target Market',
        '4. Business Model &amp; Sales Strategy',
        '5. Available Financial Information',
        '6. Project Cost, Own Contribution &amp; Funding Gap',
        '7. Relevant Government Funding Opportunities',
        '8. Growth Strategy &amp; Implementation Roadmap',
        '9. Assumptions &amp; Missing Information',
    ):
        assert heading in html
    assert 'not</strong> a certified financial statement' in html
    assert 'partial contribution' in html
    for secret in ('SECRET_ID_NAME', 'SECRET_STREET_ADDRESS', '9876', 'XXXX XXXX 9876', '01/02/1988'):
        assert secret not in html


def test_stale_report_rejected_until_regenerated_and_hallucination_rejected(env):
    client, engine, passwords = env
    sunita = login(client, 'sunita', passwords['sunita'])

    with patch('app.business_report.key', return_value=None):
        first = client.post('/api/v1/documents/report', headers=sunita).json()['report']
    assert first['stale'] is False

    # Update profile financials via Capital plan endpoint.
    prof = client.get('/api/v1/founder', headers=sunita).json()
    save = client.post('/api/v1/capital/plan', headers=sunita, json={
        'funding_need_paise': 20000000,
        'own_contribution_paise': 2000000,
        'expected_revision': prof['profile_revision'],
    })
    assert save.status_code == 200

    # Status flips stale; old download returns 409; checklist flips needs_review.
    status_after = client.get('/api/v1/documents/report', headers=sunita).json()['report']
    assert status_after['stale'] is True
    assert client.get(first['download_path'], headers=sunita).status_code == 409
    pmegp = client.get('/api/v1/documents/readiness', headers=sunita, params={'scheme_id': 'PMEGP_NEW'}).json()
    assert pmegp['items'][0]['status'] == 'needs_review'

    # Mock Gemini inventing an ungrounded number -> rejected -> deterministic fallback used.
    fake_resp = httpx.Response(200, json={
        'candidates': [{'content': {'parts': [{'text': json.dumps({
            'executive_overview': 'Projected annual revenue is Rs 99,99,999 with guaranteed profit.',
            'business_model_summary': 'Strong demand.',
            'growth_notes': 'Expand fast.',
        })}]}}]
    })
    with patch('app.business_report.key', return_value='fake-key'), patch('app.business_report.httpx.post', return_value=fake_resp):
        regen = client.post('/api/v1/documents/report', headers=sunita).json()['report']

    assert regen['explanation_mode'] == 'deterministic'
    assert '99,99,999' not in str(regen)
    assert regen['report_id'] != first['report_id']
    assert regen['stale'] is False
    assert regen['preview']['funding_need_paise'] == 20000000
    assert regen['preview']['own_contribution_paise'] == 2000000
    assert regen['preview']['funding_gap_paise'] == 18000000

    # Old report download ID is now 404; new PDF downloads cleanly.
    assert client.get(first['download_path'], headers=sunita).status_code == 404
    assert client.get(regen['download_path'], headers=sunita).status_code == 200


def test_real_sunita_demo_db_copy_generates_clean_report(tmp_path):
    src = Path(__file__).resolve().parents[1] / '.local' / 'demo.sqlite3'
    if not src.exists():
        pytest.skip('No local demo.sqlite3 present')
    dst = tmp_path / 'copy.sqlite3'
    shutil.copy2(src, dst)
    for ext in ('-wal', '-shm'):
        if Path(str(src) + ext).exists():
            shutil.copy2(str(src) + ext, str(dst) + ext)
    engine = database(dst)
    create_app(engine)
    version, catalog = load_catalog()
    with Session(engine) as db:
        owner = db.scalar(select(User.id).where(User.username == 'sunita'))
        with patch('app.business_report.key', return_value=None):
            rep = business_report.generate_report(db, owner, version, catalog, use_ai=False)
            row = db.get(BusinessReport, owner)
            ctx = business_report.gather_report_context(db, owner, version, catalog)
            pdf = business_report.render_business_report_pdf(ctx, row.metadata_json['narrative'], 'deterministic', row.created_at)
    assert rep['preview']['founder_name']
    assert pdf.startswith(b'%PDF-')
    assert len(pdf) > 5000
    engine.dispose()
