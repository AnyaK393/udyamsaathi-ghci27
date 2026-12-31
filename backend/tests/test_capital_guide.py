import json
from unittest.mock import Mock

import httpx
import pytest
from fastapi.testclient import TestClient

from app import capital_guide as guide
from app.capital_fit import Fit, Check
from app.db import database
from app.main import create_app
from app.seed import seed


def test_answers(tmp_path, monkeypatch):
    monkeypatch.setattr(guide, 'key', lambda _: None)
    engine = database(tmp_path / 'guide.sqlite3')
    seed(engine)
    base = '/api/v1/capital/'
    with TestClient(create_app(engine)) as client:
        def login(name):
            r = client.post('/api/v1/auth/signup', json=dict(username=name, password='example123',
                full_name='Demo Founder', city='Pune', language='mr', role='founder'))
            return {'Authorization': 'Bearer ' + r.json()['access_token']}
        first, other = login('guideone'), login('guidetwo')
        def fit(headers=first, scheme='WEAVER_MUDRA'):
            result = client.get(base+'assessment', headers=headers).json()
            return next(m for m in result['matches'] if m['scheme_id']==scheme)
        def answer(rev, **extra):
            body = dict(scheme_id='WEAVER_MUDRA', rule='handloom_weaver', answer=True,
                        confirmed=True, expected_revision=rev)
            return client.post(base+'answer', headers=first, json={**body, **extra})
        assert fit()['status']=='needs_info'
        assert answer(0, confirmed=False).status_code==422
        assert answer(0, confirmed=1).status_code==422
        assert answer(0, consent=1).status_code==422
        assert answer(0, rule='adult').status_code==422
        assert answer(0, answer='true').status_code==422
        assert answer(0).status_code==200
        assert fit()['status']=='potential' and fit(other)['status']=='needs_info'
        assert answer(0).status_code==409
        assert answer(1, answer=False).status_code==200
        assert fit()['status']=='not_matched'
        assert answer(2, answer=None).status_code==200
        assert fit()['status']=='needs_info'
        sensitive=dict(scheme_id='MH_LIDCOM',rule='community_confirmed')
        assert answer(3, **sensitive).status_code==422
        assert answer(3, consent=True, **sensitive).status_code==200
        assert 'community_confirmed' not in client.get('/api/v1/conversation/memory', headers=first).text
        assert 'community_confirmed' not in client.get('/api/v1/founder', headers=first).text
        assert fit(first,'MH_LIDCOM')['checks'][-1]['result']=='pass'
        assert answer(4, answer=None, **sensitive).status_code==200
        assert fit(first,'MH_LIDCOM')['checks'][-1]['result']=='unknown'
        for lang in ['mr','hi','en']:
            response=client.post(base+'explain', headers=first, json=dict(scheme_id='WEAVER_MUDRA',
                                  language=lang,expected_revision=5))
            assert response.json()['provider']=='local' and response.json()['text']


@pytest.mark.parametrize('language', ['en','hi','mr'])
def test_explanation_guard(monkeypatch, language):
    monkeypatch.setattr(guide, 'key', lambda _: 'demo')
    check=Check(rule='mudra_limit',result='pass',source='https://example.org',verified_on='2027-01-01',evidence=1234567)
    fit=Fit(scheme_id='PMMY',status='potential',checks=[check])
    def generate(*args, **kwargs):
        assert '1234567' not in str(kwargs)
        choices=kwargs['json']['generationConfig']['responseSchema']['items']['enum']
        return reply(choices)
    def reply(parts):
        return httpx.Response(200,json={'candidates':[{'content':{'parts':[{'text':json.dumps(parts)}]}}]})
    post=Mock(side_effect=generate)
    monkeypatch.setattr(guide.httpx,'post',post)
    assert guide.explain(fit,language).provider=='gemini'
    post.side_effect=[reply(['Approved!']),httpx.ConnectTimeout('offline'),httpx.Response(503)]
    for _ in range(3):
        fallback=guide.explain(fit,language)
        assert fallback.provider=='local' and 'Approved' not in fallback.text
    check.rule='community_confirmed'
    assert guide.explain(fit,language).provider=='local'
    assert post.call_count==4
