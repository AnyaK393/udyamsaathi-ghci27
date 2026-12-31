from datetime import date
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.capital_fit import assess
from app.db import database
from app.main import create_app
from app.memory import apply_memory_updates
from app.scheme_catalog import load_catalog
from app.seed import seed


@pytest.fixture(autouse=True)
def review_date():
    with patch('app.capital_fit.datetime') as clock:
        clock.now.return_value.date.return_value = date(2027, 1, 1)
        yield


def evaluate(memory=None, **facts):
    return assess(SimpleNamespace(confirmed_fields=facts, revision=1), memory or {}, *load_catalog())


def match(result, scheme='PMMY'):
    return next(m for m in result.matches if m.scheme_id == scheme)


@pytest.mark.parametrize('gap,band,status', [
    (0, None, 'needs_info'), (1, 'SHISHU', 'potential'), (5000000, 'SHISHU', 'potential'),
    (5000001, 'KISHORE', 'potential'), (50000000, 'KISHORE', 'potential'),
    (50000001, 'TARUN', 'potential'), (100000000, 'TARUN', 'potential'),
    (100000001, 'TARUN_PLUS', 'needs_info'), (200000000, 'TARUN_PLUS', 'needs_info'),
    (200000001, None, 'not_matched')])
def test_bands(gap, band, status):
    result = evaluate(funding_need_paise=gap, own_contribution_paise=0, capital_sector='trade')
    assert result.funding_gap_paise == gap
    assert (match(result).band, match(result).status) == (band, status)


def test_unknown_conflicting_and_alternatives():
    assert all(m.status == 'needs_info' for m in evaluate().matches)
    assert evaluate(funding_need_paise=100).funding_gap_paise is None
    assert evaluate(funding_need_paise=100, available_capital_paise=200).funding_gap_paise == 0
    result = evaluate({'business_stage': 'new'}, business_stage='existing', business_state='other')
    assert result.conflicts == ['business_stage']
    assert match(result, 'PMEGP_NEW').status == 'needs_info'
    assert match(result, 'MH_LIDCOM').status == 'not_matched'
    for proof in ('vending_certificate', 'recommendation_letter'):
        assert match(evaluate(street_vendor=True, **{proof: True}), 'PM_SVANIDHI').status == 'potential'
    assert match(evaluate(street_vendor=False), 'PM_SVANIDHI').status == 'not_matched'
    assert match(evaluate(tarun_repaid=False, funding_need_paise=150000000,
                          own_contribution_paise=0)).status == 'not_matched'


def test_project_cost_vs_monthly_estimate():
    result = evaluate(materials_paise=100, labor_paise=0, packaging_paise=0, other_variable_paise=0,
                      price_paise=150, expected_units=10, fixed_cost_paise=100, available_capital_paise=100)
    assert result.estimated_monthly_need_paise == 1100 and result.funding_gap_paise == 1000
    for sector, limit in [('manufacturing', 500000000), ('services', 200000000)]:
        for extra, status in [(0, 'potential'), (1, 'not_matched')]:
            result = evaluate(business_stage='new', funding_need_paise=limit+extra, capital_sector=sector)
            assert match(result, 'PMEGP_NEW').status == status


def test_founder_plan(tmp_path):
    engine = database(tmp_path / 'fit.sqlite3')
    seed(engine)
    with TestClient(create_app(engine)) as client:
        path = '/api/v1/capital/assessment'
        edit = '/api/v1/capital/plan'
        assert client.get(path).status_code == 401
        def account(name):
            res = client.post('/api/v1/auth/signup', json=dict(username=name, password='example123',
                              city='Pune', full_name='Test Founder', role='founder', language='en'))
            return {'Authorization': 'Bearer ' + res.json()['access_token']}
        first, second = account('firstfit'), account('secondfit')
        plan = dict(expected_revision=0, funding_need_paise=3000000, own_contribution_paise=1000000,
                    business_stage='existing', capital_sector='manufacturing', business_state='MH')
        for bad in ({'funding_need_paise': True}, {'own_contribution_paise': -1}, {'founder_id': 'other'}):
            assert client.post(edit, headers=first, json={**plan, **bad}).status_code == 422
        assert client.post(edit, headers=first, json=plan).status_code == 200
        assert client.post(edit, headers=first, json=plan).status_code == 409
        result = client.get(path, headers=first).json()
        assert result['profile_revision'] == 1 and result['funding_gap_paise'] == 2000000
        assert result['matches'][0]['band'] == 'SHISHU'
        assert result['matches'][0]['status'] == 'potential'
        assert next(m for m in result['matches'] if m['scheme_id']=='PMEGP_NEW')['status']=='not_matched'
        assert all(c['source'] and c['verified_on'] for m in result['matches'] for c in m['checks'])
        assert client.get(path, headers=second).json()['funding_gap_paise'] is None
        assert client.post(edit, headers=first, json=dict(expected_revision=1, business_stage='new',
                           funding_need_paise=9000000)).status_code == 200
        updated = client.get(path, headers=first).json()
        assert updated['plan']['business_stage'] == 'new' and updated['funding_gap_paise'] == 8000000

        memory = client.get('/api/v1/conversation/memory', headers=first).json()['memory']
        assert memory['confirmed_fields']['business_stage'] == 'new'
        second_id = client.get('/api/v1/founder', headers=second).json()['founder_id']
        with Session(engine) as db, db.begin():
            apply_memory_updates(db, second_id, {'available_capital_paise': 1000000}, {})
        assert client.post(edit, headers=second, json=dict(expected_revision=0,
                           funding_need_paise=3000000)).status_code == 200
        assert client.get(path, headers=second).json()['funding_gap_paise'] is None
        with Session(engine) as db, db.begin():
            apply_memory_updates(db, second_id, {}, {'available_capital_paise': 1000000,
                                 'business_stage': 'existing', 'business_type': 'services'})
        fresh = client.get(path, headers=second)
        assert 'no-store' in fresh.headers['cache-control']
        assert fresh.json()['funding_gap_paise'] == 2000000
        assert fresh.json()['plan']['business_stage'] == 'existing'
        assert fresh.json()['matches'][0]['band'] == 'SHISHU'
        assert client.get(path, headers=first).json() == updated


def test_cofounder_labels_stale_sources_and_conflicting_savings():
    result = evaluate({'business_type': 'सेवा', 'available_capital_paise': 99},
                      available_capital_paise=100, funding_need_paise=150)
    assert result.plan.capital_sector == 'services'
    assert result.funding_gap_paise is None
    assert evaluate(product='pickle').plan.capital_sector is None
    assert match(evaluate(business_stage='new', capital_sector='services',
                          funding_need_paise=0), 'PMEGP_NEW').status == 'needs_info'
    version, rows = load_catalog()
    rows['PMMY'].verified_on = date(2000, 1, 1)
    fields = dict(business_type='manufacturing', funding_need_paise=3000000, available_capital_paise=1000000)
    result = assess(SimpleNamespace(confirmed_fields=fields, revision=2), {}, version, rows)
    assert match(result).status == 'needs_info'
    assert match(result).checks[0].rule == 'review'
