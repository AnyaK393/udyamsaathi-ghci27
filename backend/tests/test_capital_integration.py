"""CAP-06 demo, isolated from real providers and founder accounts."""
from datetime import date
from unittest.mock import Mock, patch

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import capital_guide
from app.db import Base, DocumentScan, database
from app.main import create_app


@pytest.mark.parametrize('language,manufacturing,services,reason', [
    ('mr', 'उत्पादन', 'सेवा', 'प्राथमिक'),
    ('hi', 'निर्माण', 'सेवाएँ', 'शुरुआती'),
    ('en', 'manufacturing', 'services', 'possible match'),
])
def test_capital_journey(tmp_path, monkeypatch, language, manufacturing, services, reason):
    engine = database(tmp_path / 'demo.sqlite3')
    Base.metadata.create_all(engine)
    offline = Mock(side_effect=httpx.ConnectTimeout('offline'))
    monkeypatch.setattr(capital_guide, 'key', lambda _: 'synthetic')
    monkeypatch.setattr(capital_guide.httpx, 'post', offline)
    with TestClient(create_app(engine)) as client, patch('app.capital_fit.datetime') as clock, \
            patch('app.applications.datetime', clock):
        clock.now.return_value.date.return_value = date(2027, 1, 1)

        def api(path, **payload):
            response = (client.post('/api/v1/' + path, json=payload) if payload
                        else client.get('/api/v1/' + path))
            response.raise_for_status()
            return response.json()

        def register(name):
            client.headers.pop('Authorization', None)
            session = api('auth/signup', username=name, password='demo1234', city='Pune',
                          full_name='Test Founder', role='founder', language=language)
            client.headers['Authorization'] = 'Bearer ' + session['access_token']

        def plan(product, sector, stage, total):
            facts = dict(product=product, business_type=sector, business_stage=stage,
                         available_capital_paise=1_000_000)
            with patch('app.main.converse', return_value=dict(reply='OK', language=language,
                       ready_for_summary=False, confirmed_updates=facts)):
                turn = api('conversation/turn', message='Confirm demo facts', language=language,
                           synthetic_acknowledged=True)
            api('capital/plan', expected_revision=turn['profile_revision'], funding_need_paise=total)
            result = api('capital/assessment')
            assert result['funding_gap_paise'] == total - 1_000_000
            return {m['scheme_id']: m for m in result["matches"]}

        register('pickle')
        owner = api('founder')['founder_id']
        with Session(engine) as db, db.begin():
            db.add(DocumentScan(founder_id=owner, document_type='aadhaar',
                                proposed_fields={'masked_reference': 'XXXX XXXX 9876'}))
        docs = api('documents')
        assert '9876' in str(docs)
        catalog = api('schemes')['schemes']
        assert all(r['name'][language] and r['details'][language] for r in catalog)
        assert api('capital/assessment')['funding_gap_paise'] is None
        matches = plan('pickle', manufacturing, 'existing', 3_000_000)
        assert set(matches) == {r['id'] for r in catalog}
        assert matches['PMMY']['band'] == 'SHISHU' and matches['PMMY']['status'] == 'potential'
        assert matches['PMEGP_NEW']['status'] == 'not_matched'
        revision = api('founder')['profile_revision']
        why = api('capital/explain', scheme_id='PMMY', expected_revision=revision, language=language)
        assert why['provider'] == 'local' and reason in why['text']
        assert matches['WEAVER_MUDRA']['status'] == 'needs_info'
        api('capital/answer', scheme_id='WEAVER_MUDRA', expected_revision=revision,
            rule='handloom_weaver', confirmed=True, answer=False)
        refreshed = api('capital/assessment')
        assert next(m for m in refreshed['matches'] if m['scheme_id']=='WEAVER_MUDRA')['status']=='not_matched'
        for index, status in enumerate(('saved', 'preparing', 'opened_portal', 'submitted')):
            tracker = api('capital/applications', scheme_id='PMMY', expected_revision=index,
                          status=status, handoff=status=='opened_portal')
            assert tracker['applications'][0]['status'] == status
        assert tracker['portals']['PMMY'] == 'https://www.jansamarth.in/home'
        assert api('documents') == docs
        for output in (tracker, refreshed, api('network/profiles'), offline.call_args):
            assert '9876' not in str(output) and docs['documents'][0]['scan_id'] not in str(output)
        assert owner not in str(offline.call_args) and 'pickle' not in str(offline.call_args)
        assert offline.called
        register('tailoring')
        assert api('documents')['documents'] == [] and api('capital/applications')['applications'] == []
        other = plan('tailoring', services, 'new', 9_000_000)
        assert other['PMMY']['band'] == 'KISHORE'
        assert other['PMEGP_NEW']['status'] == 'potential'
        assert other['WEAVER_MUDRA']['status'] == 'needs_info'
    engine.dispose()
