from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.db import User, FounderProfile, database
from app.main import create_app
from app.schemas import IntroDecision, IntroRequest
from app.seed import seed


def route(app, path, method):
    return next(r.endpoint for r in app.routes if r.path == path and method in r.methods)


def test_mentor_demo_role_and_own_profile(tmp_path):
    engine = database(tmp_path / 'mentor.sqlite3')
    passwords = seed(engine)
    assert passwords['mentor_demo'] == 'demo123'
    app = create_app(engine)
    with Session(engine) as db:
        mentor = db.query(User).filter_by(username='mentor_demo').one()
        assert mentor.role == 'mentor'
        own = route(app, '/api/v1/network/me', 'GET')(SimpleNamespace(user_id=mentor.id), db)
        assert own['role'] == 'mentor' and own['opted_in'] is True
        assert 'phone' not in str(own)
    engine.dispose()


def test_directory_changes_with_confirmed_business(tmp_path):
    engine = database(tmp_path / 'matching.sqlite3')
    seed(engine)
    directory = route(create_app(engine), '/api/v1/network/profiles', 'GET')
    with Session(engine) as db:
        founder = db.query(User).filter_by(username='sunita').one()
        profile = db.get(FounderProfile, founder.id)
        login = SimpleNamespace(user_id=founder.id)
        results = []
        for product in ('papad', 'tailoring', 'mobile repair'):
            profile.confirmed_fields = {'product': product}
            from sqlalchemy.orm.attributes import flag_modified
            flag_modified(profile, 'confirmed_fields')
            db.commit()
            results.append({row['trade'] for row in directory(login, db)['profiles']})
        assert 'packaging' in results[0]
        assert 'fabric' in results[1] and 'packaging' not in results[1]
        assert 'electronic parts' in results[2] and 'fabric' not in results[2]
    engine.dispose()


def test_intro_consent_idempotency_and_revoke(tmp_path, monkeypatch):
    engine = database(tmp_path / 'network.sqlite3')
    seed(engine)
    app = create_app(engine)
    monkeypatch.setattr('app.network.key', lambda name: {'DEMO_FOUNDER_E164': '+15550100000',
                          'DEMO_SUPPLIER_E164': '+15550100001'}.get(name, ''))
    with Session(engine) as db:
        founder = db.query(User).filter_by(username='sunita').one()
        supplier = db.query(User).filter_by(username='supplier').one()
        sender = SimpleNamespace(user_id=founder.id)
        recipient = SimpleNamespace(user_id=supplier.id)
        create = route(app, '/api/v1/network/requests', 'POST')
        decide = route(app, '/api/v1/network/requests/{intro_id}/decision', 'POST')
        withdraw = route(app, '/api/v1/network/requests/{intro_id}/withdraw', 'POST')
        handoff = route(app, '/api/v1/network/requests/{intro_id}/whatsapp', 'GET')
        directory = route(app, '/api/v1/network/profiles', 'GET')(sender, db)
        assert len(directory['profiles']) >= 7 and 'phone' not in str(directory)
        request = IntroRequest(recipient_id=supplier.id, purpose='packaging_quote',
                               consent_to_share_contact_on_accept=True)
        first = create(request, sender, db)
        assert first['status'] == 'PENDING' and not first['can_handoff']
        assert create(request, sender, db)['intro_id'] == first['intro_id']
        assert '5550100001' not in str(first)
        notifications = route(app, '/api/v1/notifications', 'GET')(recipient, db)
        assert notifications['notifications'][0]['event'] == 'NEW_REQUEST'
        assert '5550100001' not in str(notifications)
        listed = route(app, '/api/v1/network/requests', 'GET')(recipient, db)
        assert listed['requests'][0]['other_profile']['display_name'] == 'Sunita (demo)'
        assert 'phone' not in str(listed)
        intro_id = first['intro_id']
        with pytest.raises(HTTPException) as denied:
            handoff(intro_id, sender, db)
        assert denied.value.status_code == 403
        with pytest.raises(HTTPException):
            decide(intro_id, IntroDecision(decision='ACCEPTED', consent_to_exchange_contact=True), sender, db)
        accepted = decide(intro_id, IntroDecision(decision='ACCEPTED', consent_to_exchange_contact=True), recipient, db)
        assert accepted['status'] == 'ACCEPTED' and accepted['can_handoff']
        assert create(request, sender, db)['intro_id'] == intro_id
        assert handoff(intro_id, sender, db)['url'].startswith('https://wa.me/15550100001')
        assert handoff(intro_id, recipient, db)['url'].startswith('https://wa.me/15550100000')
        assert withdraw(intro_id, sender, db)['status'] == 'REVOKED'
        assert withdraw(intro_id, sender, db)['status'] == 'REVOKED'
        with pytest.raises(HTTPException):
            handoff(intro_id, recipient, db)
    engine.dispose()


def test_decline_and_current_opt_in_gate(tmp_path, monkeypatch):
    engine = database(tmp_path / 'decline.sqlite3')
    seed(engine)
    app = create_app(engine)
    monkeypatch.setattr('app.network.key', lambda name: '+15550100000')
    with Session(engine) as db:
        founder = db.query(User).filter_by(username='sunita').one()
        supplier = db.query(User).filter_by(username='supplier').one()
        sender, recipient = SimpleNamespace(user_id=founder.id), SimpleNamespace(user_id=supplier.id)
        create = route(app, '/api/v1/network/requests', 'POST')
        decide = route(app, '/api/v1/network/requests/{intro_id}/decision', 'POST')
        handoff = route(app, '/api/v1/network/requests/{intro_id}/whatsapp', 'GET')
        request = IntroRequest(recipient_id=supplier.id, purpose='packaging_quote',
                               consent_to_share_contact_on_accept=True)
        intro_id = create(request, sender, db)['intro_id']
        assert decide(intro_id, IntroDecision(decision='DECLINED'), recipient, db)['status'] == 'DECLINED'
        with pytest.raises(HTTPException):
            handoff(intro_id, sender, db)
        intro_id = create(request, sender, db)['intro_id']
        decide(intro_id, IntroDecision(decision='ACCEPTED', consent_to_exchange_contact=True), recipient, db)
        from app.schemas import NetworkOptIn
        opt_in = route(app, '/api/v1/network/me', 'PATCH')
        opt_in(NetworkOptIn(opted_in=False), recipient, db)
        with pytest.raises(HTTPException):
            handoff(intro_id, sender, db)
        opt_in(NetworkOptIn(opted_in=True), recipient, db)
        with pytest.raises(HTTPException):
            handoff(intro_id, sender, db)
    engine.dispose()


def test_expired_request_and_cancel_are_idempotent(tmp_path):
    from app.db import Introduction
    engine = database(tmp_path / 'expiry.sqlite3')
    seed(engine)
    app = create_app(engine)
    with Session(engine) as db:
        founder = db.query(User).filter_by(username='sunita').one()
        supplier = db.query(User).filter_by(username='supplier').one()
        sender = SimpleNamespace(user_id=founder.id)
        request = IntroRequest(recipient_id=supplier.id, purpose='packaging_quote',
                               consent_to_share_contact_on_accept=True)
        create = route(app, '/api/v1/network/requests', 'POST')
        withdraw = route(app, '/api/v1/network/requests/{intro_id}/withdraw', 'POST')
        first_id = create(request, sender, db)['intro_id']
        intro = db.get(Introduction, first_id)
        intro.expires_at = 0
        db.commit()
        second_id = create(request, sender, db)['intro_id']
        assert second_id != first_id and db.get(Introduction, first_id).status == 'EXPIRED'
        assert withdraw(second_id, sender, db)['status'] == 'CANCELLED'
        assert withdraw(second_id, sender, db)['status'] == 'CANCELLED'
    engine.dispose()


def test_opt_out_closes_pending_request_permanently(tmp_path):
    from app.schemas import NetworkOptIn
    engine = database(tmp_path / 'optout.sqlite3')
    seed(engine)
    app = create_app(engine)
    with Session(engine) as db:
        founder = db.query(User).filter_by(username='sunita').one()
        supplier = db.query(User).filter_by(username='supplier').one()
        sender, recipient = SimpleNamespace(user_id=founder.id), SimpleNamespace(user_id=supplier.id)
        intro_id = route(app, '/api/v1/network/requests', 'POST')(
            IntroRequest(recipient_id=supplier.id, purpose='packaging_quote',
                         consent_to_share_contact_on_accept=True), sender, db)['intro_id']
        opt_in = route(app, '/api/v1/network/me', 'PATCH')
        opt_in(NetworkOptIn(opted_in=False), sender, db)
        opt_in(NetworkOptIn(opted_in=True), sender, db)
        with pytest.raises(HTTPException) as error:
            route(app, '/api/v1/network/requests/{intro_id}/decision', 'POST')(
                intro_id, IntroDecision(decision='ACCEPTED', consent_to_exchange_contact=True), recipient, db)
        assert error.value.status_code == 409
    engine.dispose()


def test_request_limit_and_nonmatching_target(tmp_path):
    from app.db import NetworkProfile
    engine = database(tmp_path / 'limits.sqlite3')
    seed(engine)
    app = create_app(engine)
    with Session(engine) as db:
        founder = db.query(User).filter_by(username='sunita').one()
        sender = SimpleNamespace(user_id=founder.id)
        profiles = route(app, '/api/v1/network/profiles', 'GET')(sender, db)['profiles']
        create = route(app, '/api/v1/network/requests', 'POST')
        for row in profiles[:5]:
            create(IntroRequest(recipient_id=row['id'], purpose='supply_inquiry',
                                consent_to_share_contact_on_accept=True), sender, db)
        with pytest.raises(HTTPException) as limited:
            create(IntroRequest(recipient_id=profiles[5]['id'], purpose='supply_inquiry',
                                consent_to_share_contact_on_accept=True), sender, db)
        assert limited.value.status_code == 429
        outsider = db.query(User).filter_by(username='sunita').one()
        with pytest.raises(HTTPException):
            create(IntroRequest(recipient_id=outsider.id, purpose='mentor_guidance',
                                consent_to_share_contact_on_accept=True), sender, db)
    engine.dispose()


def test_network_http_auth_recipient_cancel_block_notifications_and_rate_limit(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient

    engine = database(tmp_path / 'network_http.sqlite3')
    passwords = seed(engine)
    monkeypatch.setattr(
        'app.network.key',
        lambda name: {'DEMO_FOUNDER_E164': '+15550100000',
                      'DEMO_SUPPLIER_E164': '+15550100001'}.get(name, ''),
    )
    with TestClient(create_app(engine)) as client:
        def login(username):
            resp = client.post('/api/v1/auth/login', json={'username': username, 'password': passwords[username]})
            assert resp.status_code == 200
            return {'Authorization': 'Bearer ' + resp.json()['access_token']}

        founder = login('sunita')
        supplier = login('supplier')

        # Auth and role enforcement over HTTP.
        assert client.get('/api/v1/network/profiles').status_code == 401
        assert client.get('/api/v1/network/profiles', headers=supplier).status_code == 403
        assert client.get('/api/v1/notifications').status_code == 401

        profiles = client.get('/api/v1/network/profiles', headers=founder).json()['profiles']
        supplier_card = next(p for p in profiles if p['display_name'] == 'Mogra Packs')
        supplier_id = supplier_card['id']

        # Invalid UUID and missing consent return 422.
        assert client.post(
            '/api/v1/network/requests',
            headers=founder,
            json={'recipient_id': 'not-a-uuid', 'purpose': 'packaging_quote', 'consent_to_share_contact_on_accept': True},
        ).status_code == 422
        assert client.post(
            '/api/v1/network/requests',
            headers=founder,
            json={'recipient_id': supplier_id, 'purpose': 'packaging_quote', 'consent_to_share_contact_on_accept': False},
        ).status_code == 422

        # Recipient cannot cancel a PENDING request via /withdraw (must decline via /decision).
        pending = client.post(
            '/api/v1/network/requests',
            headers=founder,
            json={'recipient_id': supplier_id, 'purpose': 'packaging_quote', 'consent_to_share_contact_on_accept': True},
        )
        assert pending.status_code == 200
        intro_id = pending.json()['intro_id']
        assert client.post(f'/api/v1/network/requests/{intro_id}/withdraw', headers=supplier).status_code == 403
        assert client.get(f'/api/v1/network/requests/{intro_id}/whatsapp', headers=founder).status_code == 403

        # Opt-out closes pending request with matching CANCELLED notification (not REVOKED).
        assert client.patch('/api/v1/network/me', headers=founder, json={'opted_in': False}).status_code == 200
        alerts = client.get('/api/v1/notifications', headers=supplier).json()['notifications']
        events = [a['event'] for a in alerts if a['intro_id'] == intro_id]
        assert 'NEW_REQUEST' in events and 'CANCELLED' in events and 'REVOKED' not in events
        assert client.patch('/api/v1/network/me', headers=founder, json={'opted_in': True}).status_code == 200

        # Accept -> WhatsApp handoff -> revoke -> denied, with zero phone leaks in list/alerts.
        created = client.post(
            '/api/v1/network/requests',
            headers=founder,
            json={'recipient_id': supplier_id, 'purpose': 'packaging_quote', 'consent_to_share_contact_on_accept': True},
        )
        assert created.status_code == 200
        intro2 = created.json()['intro_id']
        accepted = client.post(
            f'/api/v1/network/requests/{intro2}/decision',
            headers=supplier,
            json={'decision': 'ACCEPTED', 'consent_to_exchange_contact': True},
        )
        assert accepted.status_code == 200 and accepted.json()['can_handoff'] is True
        for headers in (founder, supplier):
            listed = client.get('/api/v1/network/requests', headers=headers).json()
            assert '555010000' not in str(listed)
        handoff = client.get(f'/api/v1/network/requests/{intro2}/whatsapp', headers=founder)
        assert handoff.status_code == 200 and handoff.json()['url'].startswith('https://wa.me/15550100001')
        revoked = client.post(f'/api/v1/network/requests/{intro2}/withdraw', headers=supplier)
        assert revoked.status_code == 200 and revoked.json()['status'] == 'REVOKED'
        assert client.get(f'/api/v1/network/requests/{intro2}/whatsapp', headers=founder).status_code == 403

        # Exceeding 5 requests / 24h returns 429 RATE_LIMITED with standard envelope.
        others = [p['id'] for p in profiles if p['id'] != supplier_id]
        for target_id in others[:3]:
            assert client.post(
                '/api/v1/network/requests',
                headers=founder,
                json={'recipient_id': target_id, 'purpose': 'supply_inquiry', 'consent_to_share_contact_on_accept': True},
            ).status_code == 200
        limited = client.post(
            '/api/v1/network/requests',
            headers=founder,
            json={'recipient_id': others[3], 'purpose': 'supply_inquiry', 'consent_to_share_contact_on_accept': True},
        )
        assert limited.status_code == 429
        assert limited.json()['error']['code'] == 'RATE_LIMITED'
    engine.dispose()


def test_directory_auth_catalog_and_network_upgrade(tmp_path):
    from fastapi.testclient import TestClient
    from app.db import NetworkProfile
    from app.network_catalog import NetworkListing

    engine = database(tmp_path / 'directory.sqlite3')
    credentials = seed(engine)
    client = TestClient(create_app(engine))
    path = '/api/v1/network/profiles'

    def login(name):
        result = client.post('/api/v1/auth/login', json={'username': name, 'password': credentials[name]})
        return {'Authorization': 'Bearer ' + result.json()['access_token']}

    assert client.get(path).status_code == 401
    for name in ('mentor_demo', 'supplier'):
        assert client.get(path, headers=login(name)).status_code == 403
    headers = login('sunita')
    before = client.get(path, headers=headers).json()
    rows = before['directory']
    assert len({p['id'] for p in rows}) == len(rows) == 40
    assert sum(p['role'] == 'mentor' for p in rows) == 15
    assert len({p['city'] for p in rows if p['role'] == 'supplier'}) == 11
    assert not any(p['display_name'].startswith('Demo ') for p in rows)
    assert all(p['demo'] and p['opted_in'] and set(p['details']['specialty']) == {'en', 'hi', 'mr'} for p in rows)
    assert all(p['details']['years'] > 0 if p['role'] == 'mentor' else
               p['details']['price'] > 0 and p['details']['minimum'] > 0 for p in rows)
    assert not any(key in str(rows) for key in ('phone', 'password', 'email', 'token', 'username'))
    with Session(engine) as db, db.begin():
        user = db.query(User).filter_by(username='supplier').one()
        original = user.password_hash
        mentor = db.query(User).filter_by(username='mentor_food_demo').one()
        db.get(NetworkProfile, mentor.id).display_name = 'Demo Food Mentor'
        db.get(NetworkProfile, user.id).display_name = 'Existing business'
        db.delete(db.get(NetworkListing, user.id))
        db.get(NetworkProfile, rows[0]['id']).blocked = True
        db.get(NetworkProfile, rows[1]['id']).opted_in = False
    assert seed(engine, network_only=True) == {}
    assert seed(engine, network_only=True) == {}
    after = client.get(path, headers=headers).json()['directory']
    assert len(after) == 38
    assert not {rows[0]['id'], rows[1]['id']} & {p['id'] for p in after}
    with Session(engine) as db:
        user = db.query(User).filter_by(username='supplier').one()
        assert db.get(NetworkProfile, user.id).display_name == 'Existing business'
        mentor = db.query(User).filter_by(username='mentor_food_demo').one()
        assert db.get(NetworkProfile, mentor.id).display_name == 'Vidya More'
        assert user.password_hash == original and db.query(NetworkListing).count() == 40
    signup = client.post('/api/v1/auth/signup', json=dict(full_name='New Founder', username='new_founder',
                         password='example-password', city='Delhi', language='hi', role='founder'))
    assert signup.status_code == 201
    fresh = client.get(path, headers={'Authorization': 'Bearer ' + signup.json()['access_token']}).json()
    assert fresh['directory'] == after and fresh['introductions_enabled'] is False
    engine.dispose()
