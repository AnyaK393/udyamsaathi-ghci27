from datetime import date
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.applications import PORTALS, Tracker
from app.db import database
from app.main import create_app
from app.seed import seed

PATH = '/api/v1/capital/applications'


@pytest.mark.parametrize('url', [
    'http://www.jansamarth.in/home', 'https://www.jansamarth.in.evil.org/home',
    'https://www.jansamarth.in@evil.org/home', 'https://www.jansamarth.in/home?redirect=x',
    'https://www.jansamarth.in/home#x', 'https://www.jansamarth.in/other',
    'https://www.jansamarth.in:444/home', PORTALS['PMEGP_NEW'], 'javascript:alert(1)'])
def test_only_reviewed_exact_destinations(url):
    with pytest.raises(ValueError):
        Tracker(applications=[], portals={'PMMY': url})


def login(client, username):
    result = client.post('/api/v1/auth/login', json=dict(username=username, password='demo123'))
    return {'Authorization': 'Bearer ' + result.json()['access_token']}


def test_tracker(tmp_path):
    path = tmp_path / 'tracker.sqlite3'
    engine = database(path)
    seed(engine)
    with patch('app.applications.datetime') as clock, TestClient(create_app(engine)) as client:
        clock.now.return_value.date.return_value = date(2027, 1, 1)
        owner = login(client, 'sunita')
        other = client.post('/api/v1/auth/signup', json=dict(username='foundertwo', password='example123',
            full_name='Second Founder', city='Pune', language='hi', role='founder'))
        second = {'Authorization': 'Bearer ' + other.json()['access_token']}

        def write(status='saved', revision=0, headers=owner, scheme='PMMY', **extra):
            return client.post(PATH, headers=headers, json=dict(status=status, expected_revision=revision,
                               scheme_id=scheme, **extra))

        for headers, code in [({}, 401), (login(client, 'supplier'), 403)]:
            assert client.get(PATH, headers=headers).status_code == code
            assert write(headers=headers).status_code == code
        assert write(scheme='fake').status_code == 404
        assert write('submitted').status_code == 422
        assert write('opened_portal', scheme='MH_LIDCOM').status_code == 422
        for extra in [{'founder_id':'someone'}, {'url':PORTALS['PMMY']}, {'otp':'fake'}]:
            assert write(**extra).status_code == 422
        assert write('invalid').status_code == 422
        for i, status in enumerate(['saved', 'preparing', 'opened_portal', 'submitted', 'approved', 'rejected']):
            response = write(status, i)
            assert response.status_code == 200 and 'no-store' in response.headers['cache-control']
            row, = response.json()['applications']
            assert row['status'] == status and row['revision'] == i + 1
            assert row['created_at'] <= row['updated_at'] and 'founder_id' not in row
            assert bool(row['opened_at']) == (i >= 2)
        assert write().status_code == 409
        assert write('approved', 6, handoff=True).status_code == 422
        reopened = write('opened_portal', 6, handoff=True).json()['applications']
        assert reopened[0]['status'] == 'rejected'
        kept = write('opened_portal', 7).json()['applications']
        assert kept[0]['status'] == 'opened_portal'
        assert client.get(PATH, headers=second).json()['applications'] == []
        assert write(headers=second).json()['applications'][0]['status'] == 'saved'
        assert write('opened_portal', scheme='PMEGP_NEW', headers=second).status_code == 200
        clock.now.return_value.date.return_value = date(2028, 1, 1)
        assert client.get(PATH, headers=owner).json()['portals'] == {}
        assert write('opened_portal', 8).status_code == 422
    engine.dispose()
    with TestClient(create_app(database(path))) as restarted:
        assert restarted.get(PATH, headers=login(restarted,'sunita')).json()['applications'] == kept
