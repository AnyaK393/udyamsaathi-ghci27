from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import inspect, select
from sqlalchemy.orm import Session

from app.db import DocumentChecklist, DocumentScan, FounderProfile, User, database
from app.document_checklist import readiness
from app.main import create_app
from app.scheme_catalog import load_catalog
from app.seed import seed

PATH = '/api/v1/documents/readiness'


def signup(client, username):
    response = client.post('/api/v1/auth/signup', json=dict(full_name=username, username=username,
        password='longpassword123', city='Pune', role='founder', language='hi'))
    assert response.status_code == 201
    return {'Authorization': 'Bearer ' + response.json()['access_token']}


def login(client, username, password='longpassword123'):
    return {'Authorization': 'Bearer ' + client.post('/api/v1/auth/login',
        json=dict(username=username, password=password)).json()['access_token']}


@pytest.fixture
def setup(tmp_path):
    engine = database(tmp_path / 'checklist.sqlite3')
    seed(engine)
    with TestClient(create_app(engine)) as client:
        yield client, engine
    engine.dispose()


def test_new_accounts_scheme_switching_persistence_and_isolation(setup):
    client, engine = setup
    first, second = signup(client, 'founder_one'), signup(client, 'founder_two')
    def get(headers, scheme=None):
        r = client.get(PATH, headers=headers, params={} if scheme is None else {'scheme_id': scheme})
        assert r.status_code == 200
        return r.json()
    def change(headers, scheme, document, status):
        r = client.post(PATH, headers=headers, json=dict(scheme_id=scheme, document_id=document, status=status))
        assert r.status_code == 200
        return r.json()
    assert get(first)['prepared'] == get(second)['prepared'] == 0
    assert all(row['status'] == 'missing' for row in get(first)['items'])
    assert change(first, None, 'project_report', 'prepared')['prepared'] == 1
    assert get(first, 'PMEGP_NEW')['prepared'] == 0  # Manual readiness is scheme-specific.
    assert change(first, 'PMEGP_NEW', 'project_report', 'needs_review')['prepared'] == 0
    assert change(first, 'PMMY', 'business_proof', 'prepared')['prepared'] == 1
    assert get(first, 'PMEGP_NEW')['items'][0]['status'] == 'needs_review'
    assert get(first)['prepared'] == 1
    assert get(second, 'PMMY')['prepared'] == get(second)['prepared'] == 0
    assert get(login(client, 'sunita', 'demo123'))['prepared'] == 0
    assert change(first, 'PMMY', 'business_proof', 'missing')['prepared'] == 0
    assert change(first, 'PMMY', 'business_proof', 'prepared')['prepared'] == 1
    assert client.delete('/api/v1/auth/session', headers=first).status_code == 204
    assert client.get(PATH, headers=first).status_code == 401
    first = login(client, 'founder_one')
    assert get(first, 'PMMY')['prepared'] == 1
    # A new app and engine reading the same database retain data; no process cache.
    reopened = database(engine.url.database)
    with TestClient(create_app(reopened)) as restarted:
        assert restarted.get(PATH, headers=first, params={'scheme_id': 'PMMY'}).json()['prepared'] == 1
    reopened.dispose()
    with Session(engine) as db:
        owner = db.scalar(select(User.id).where(User.username == 'founder_one'))
        assert db.get(FounderProfile, owner).confirmed_fields == {}
        assert len(list(db.scalars(select(DocumentChecklist).where(DocumentChecklist.founder_id == owner)))) == 3


def test_authentication_scope_and_input_validation(setup):
    client, _ = setup
    owner = signup(client, 'founder_three')
    supplier = login(client, 'supplier', 'demo123')
    body = dict(scheme_id='PMMY', document_id='business_proof', status='prepared')
    for headers, code in [({}, 401), (supplier, 403)]:
        assert client.get(PATH, headers=headers).status_code == code
        assert client.post(PATH, headers=headers, json=body).status_code == code
    assert client.get(PATH, headers=owner, params={'scheme_id': 'FAKE'}).status_code == 404
    for patch, code in [({'scheme_id': 'FAKE'}, 404), ({'scheme_id': ''}, 404),
                        ({'document_id': 'vendor_proof'}, 422), ({'status': 'verified'}, 422),
                        ({'founder_id': 'someone_else'}, 422), ({'requirements': []}, 422)]:
        assert client.post(PATH, headers=owner, json={**body, **patch}).status_code == code
    assert client.get(PATH, headers=owner).json()['prepared'] == 0


def test_catalog_requirements_and_all_languages(setup):
    client, _ = setup
    owner = signup(client, 'founder_four')
    catalog = load_catalog()[1]
    for scheme in catalog.values():
        data = client.get(PATH, headers=owner, params={'scheme_id': scheme.id}).json()
        assert [row['id'] for row in data['items']] == [row.id for row in scheme.documents]
        assert data['total'] == len(scheme.documents) and data['prepared'] == 0
        for row in data['items']:
            for field in ('title', 'note'):
                assert set(row[field]) == {'en', 'hi', 'mr'}
                assert all(row[field].values())
    mudra = client.get(PATH, headers=owner, params={'scheme_id': 'PMMY'}).json()
    assert {r['requirement'] for r in mudra['items']} == {'unknown', 'conditional'}
    assert catalog['PM_SVANIDHI'].documents[0].requirement == 'required'
    # A combined alternative is one item, never two mandatory documents.
    assert len(catalog['PM_SVANIDHI'].documents) == 1


def test_confirmed_records_are_owner_scoped_and_manual_reset_wins(setup):
    client, engine = setup
    one, two = signup(client, 'record_one'), signup(client, 'record_two')
    with Session(engine) as db, db.begin():
        owner = db.scalar(select(User.id).where(User.username == 'record_one'))
        db.add_all([DocumentScan(founder_id=owner, document_type='aadhaar', status='confirmed',
            confirmed_fields={'masked_reference': 'XXXX XXXX 0000'}),
            DocumentScan(founder_id=owner, document_type='pan', status='proposed')])
    first = client.get(PATH, headers=one).json()
    assert first['prepared'] == 1
    assert [(r['status'], r['source']) for r in first['items'][:2]] == [
        ('prepared', 'confirmed_record'), ('needs_review', 'unconfirmed_record')]
    assert '0000' not in str(first)
    assert client.get(PATH, headers=two).json()['prepared'] == 0
    assert client.post(PATH, headers=one, json=dict(document_id='aadhaar', status='missing')).json()['prepared'] == 0
    assert client.get(PATH, headers=one).json()['items'][0]['source'] == 'self_reported'


def test_profile_conditional_and_empty_requirements(setup):
    _, engine = setup
    with Session(engine) as db:
        owner = db.scalar(select(User.id).where(User.username == 'sunita'))
        food = readiness(db, owner, {}, None, {'product': 'papad'})
        other = readiness(db, owner, {}, None, {'product': 'tailoring'})
        assert food['items'][-1]['id'] == 'fssai'
        assert food['items'][-1]['requirement'] == 'conditional'
        assert not any(r['id'] == 'fssai' for r in other['items'])
        empty = readiness(db, owner, {'EMPTY': SimpleNamespace(documents=[])}, 'EMPTY', {})
        assert empty['items'] == [] and empty['prepared'] == empty['total'] == 0


def test_additive_migration_is_repeatable_and_preserves_existing_data(tmp_path):
    engine = database(tmp_path / 'old.sqlite3')
    seed(engine)
    # Emulate the previous schema using a disposable test database only.
    DocumentChecklist.__table__.drop(engine)
    with Session(engine) as db, db.begin():
        owner = db.scalar(select(User.id).where(User.username == 'sunita'))
        db.get(FounderProfile, owner).confirmed_fields = {'product': 'tailoring'}
        db.add(DocumentScan(founder_id=owner, document_type='pan', status='confirmed',
            confirmed_fields={'masked_reference': 'XXXXX0000X'}))
    create_app(engine)
    create_app(engine)
    assert 'document_checklists' in inspect(engine).get_table_names()
    with Session(engine) as db:
        assert db.get(FounderProfile, owner).confirmed_fields == {'product': 'tailoring'}
        assert db.scalar(select(DocumentScan).where(DocumentScan.founder_id == owner)).confirmed_fields == {'masked_reference': 'XXXXX0000X'}
    engine.dispose()
