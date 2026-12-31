from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import FounderProfile, NetworkProfile, User, database
from app.main import create_app
from app.network_catalog import NetworkListing
from app.seed import seed

API = '/api/v1'
REQUESTS = API + '/network/requests'


def login(client, name):
    response = client.post(API + '/auth/login', json={'username': name, 'password': 'demo123'})
    assert response.status_code == 200
    return {'Authorization': 'Bearer ' + response.json()['access_token']}


def send(client, headers, target, message='Can we discuss packaging?', **extra):
    return client.post(REQUESTS, headers=headers, json={
        'recipient_id': target, 'message': message, 'purpose': 'supply_inquiry',
        'consent_to_share_contact_on_accept': True, **extra})


def decide(client, headers, intro, decision='ACCEPTED'):
    return client.post(f'{REQUESTS}/{intro}/decision', headers=headers, json={
        'decision': decision, 'consent_to_exchange_contact': decision == 'ACCEPTED'})


def end(client, headers, intro, state):
    return client.post(f'{REQUESTS}/{intro}/withdraw', params={'expected_status': state}, headers=headers)


def requests(client, headers):
    response = client.get(REQUESTS, headers=headers)
    assert response.status_code == 200
    return response.json()['requests']


@pytest.fixture
def accounts(tmp_path):
    path = tmp_path / 'net02.sqlite3'
    engine = database(path)
    seed(engine)
    with Session(engine) as db, db.begin():
        pairs = db.execute(select(User, NetworkProfile).join(NetworkProfile)
                           .join(NetworkListing, NetworkListing.user_id == NetworkProfile.user_id)).all()
        assert len(pairs) == len({u.id for u, p in pairs if u.role == p.role and u.password_hash}) == 40
        ids = {u.username: u.id for u, _ in pairs}
        founder = db.scalar(select(User).filter_by(username='sunita'))
        db.get(FounderProfile, founder.id).confirmed_fields = {'product':'Papad', 'available_capital_paise':987654}
    with TestClient(create_app(engine)) as client:
        yield path, client, ids, login(client, 'sunita'), login(client, 'demo_beauty_coach'), login(client, 'demo_boxes')
    engine.dispose()


def test_connections_and_restart(accounts):
    path, client, ids, founder, mentor, supplier = accounts
    mentor_id, supplier_id = ids['demo_beauty_coach'], ids['demo_boxes']
    assert client.get(REQUESTS).status_code == 401
    assert send(client, mentor, supplier_id).status_code == 403
    assert send(client, founder, supplier_id, sender_id=mentor_id).status_code == 422
    assert send(client, founder, supplier_id, 'Call ९८७६५ ४३२१०').status_code == 422
    assert send(client, founder, supplier_id, 'a@example.com').status_code == 422
    first = send(client, founder, mentor_id, '  विक्रीसाठी मार्गदर्शन हवे आहे  ', purpose='mentor_guidance').json()
    intro = first['intro_id']
    assert first['status'] == 'PENDING'
    assert requests(client, supplier) == []
    incoming, = requests(client, mentor)
    assert incoming['message'] == 'विक्रीसाठी मार्गदर्शन हवे आहे'
    assert incoming['direction'] == 'incoming' and incoming['created_at'] > 0
    assert incoming['other_profile']['trade'] == 'Papad'
    assert incoming['other_profile']['city'] == 'Pune'
    assert '987654' not in str(incoming) and 'phone' not in str(incoming)
    assert decide(client, founder, intro).status_code == 403
    assert decide(client, supplier, intro).status_code == 404
    assert end(client, mentor, intro, 'PENDING').status_code == 403
    assert decide(client, mentor, intro, 'DECLINED').json()['status'] == 'DECLINED'
    assert decide(client, mentor, intro).status_code == 409
    assert requests(client, founder)[0]['status'] == 'DECLINED'
    new = send(client, founder, mentor_id, purpose='mentor_guidance').json()['intro_id']
    assert new != intro
    assert decide(client, mentor, new).json()['status'] == 'ACCEPTED'
    assert end(client, founder, new, 'PENDING').status_code == 409
    assert end(client, supplier, new, 'ACCEPTED').status_code == 404
    assert send(client, founder, mentor_id).json()['intro_id'] == new
    second = send(client, founder, supplier_id, '').json()['intro_id']
    assert end(client, founder, second, 'PENDING').json()['status'] == 'CANCELLED'
    assert decide(client, supplier, second).status_code == 409
    pending = send(client, founder, supplier_id).json()['intro_id']
    assert pending != second
    restarted = database(path)
    with TestClient(create_app(restarted)) as reopened:
        fresh = login(reopened,'sunita')
        assert {r['status'] for r in requests(reopened,fresh)} == {'PENDING','ACCEPTED','CANCELLED','DECLINED'}
        assert decide(reopened, supplier, pending).json()['status'] == 'ACCEPTED'
        assert end(reopened, supplier, pending, 'ACCEPTED').json()['status'] == 'REVOKED'
        assert end(reopened, fresh, new, 'ACCEPTED').json()['status'] == 'REVOKED'
        assert send(reopened, fresh, supplier_id).json()['intro_id'] != pending
        assert {r['status'] for r in requests(reopened,mentor)} == {'DECLINED','REVOKED'}
        assert all(r['recipient_id']==supplier_id for r in requests(reopened,supplier))
    restarted.dispose()


def test_simultaneous_send_and_decisions(accounts):
    _, client, ids, founder, _, supplier = accounts
    barrier = Barrier(4)
    def duplicate(_):
        barrier.wait()
        return send(client, founder, ids['demo_boxes'])
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(duplicate, range(4)))
        assert all(r.status_code == 200 for r in results)
        row, = requests(client, supplier)
        assert {r.json()['intro_id'] for r in results} == {row['intro_id']}
        assert len(client.get(API+'/notifications', headers=supplier).json()['notifications']) == 1
        approve = pool.submit(decide,client,supplier,row['intro_id'])
        cancel = pool.submit(end,client,founder,row['intro_id'],'PENDING')
        assert sorted([approve.result().status_code,cancel.result().status_code]) == [200,409]
        assert requests(client,supplier)[0]['status'] in ('ACCEPTED','CANCELLED')


def test_new_founder_and_legacy_migration(accounts):
    path, client, ids, _, _, supplier = accounts
    created=client.post(API+'/auth/signup',json=dict(full_name='New Founder',username='fresh_user',
                        password='temporary-demo',city='Mumbai',language='hi',role='founder'))
    headers={'Authorization':'Bearer '+created.json()['access_token']}
    assert send(client,headers,ids['demo_boxes']).status_code==403
    assert client.patch(API+'/network/me',headers=headers,json={'opted_in':True}).status_code==200
    intro=send(client,headers,ids['demo_boxes'],None).json()['intro_id']
    engine=database(path)
    with engine.begin() as db:
        db.exec_driver_sql('DROP INDEX uq_active_intro_pair')
        db.exec_driver_sql('ALTER TABLE introductions DROP COLUMN message')
    with TestClient(create_app(engine)) as upgraded:
        row,=requests(upgraded,supplier)
        assert row['intro_id']==intro and row['message'] is None
        assert len(requests(upgraded,headers))==1
    engine.dispose()


def test_role_listing_edits_are_private_to_owner_and_refresh_directory(accounts):
    path, client, ids, founder, mentor, supplier = accounts
    me = API + '/network/me'
    directory = API + '/network/profiles'
    def listing(name):
        return next(p for p in client.get(directory, headers=founder).json()['directory'] if p['id']==ids[name])
    old_supplier = listing('demo_boxes')
    common = dict(display_name='Megha Kale',city='Mumbai', trade='Marketing',languages=['hi','en'],
                  specialty={'mr':'विक्री मार्गदर्शन','en':'Retail planning'})
    coach = dict(**common,role='mentor',industries=['beauty','retail'],background={'en':'Store owner'},
                 years=10,guidance='voice',availability='weekdays')
    assert client.put(me,json=coach).status_code==401
    for other in (founder,supplier):
        assert client.put(me,headers=other,json=coach).status_code==403
    for patch in ({'user_id':ids['demo_boxes']},{'display_name':'example@example.com'},
                  {'specialty':{'en':'Call +91 9876543210'}},{'years':-1},{'languages':[]}):
        assert client.put(me,headers=mentor,json={**coach,**patch}).status_code==422
    assert client.put(me,headers=mentor,json=coach).status_code==200
    updated=listing('demo_beauty_coach')
    assert updated['display_name']=='Megha Kale'
    assert updated['details']['industries']==['beauty','retail']
    assert updated['details']['specialty']['mr']=='विक्री मार्गदर्शन'
    assert listing('demo_boxes')==old_supplier
    boxes=dict(common,role='supplier',display_name='Sample Boxes',trade='Cartons',specialty={'hi':'डिब्बे'},
               industry='packaging',price=12.50,minimum=20,unit='piece',delivery='both',small_order=True)
    for patch in ({'minimum':0},{'price':-1},{'price':1.231},{'delivery':'invalid'},{'phone':'private'}):
        assert client.put(me,headers=supplier,json={**boxes,**patch}).status_code==422
    assert client.put(me,headers=supplier,json=boxes).status_code==200
    saved=listing('demo_boxes')
    assert saved['details']['price']==12.5 and saved['details']['minimum']==20
    assert saved['details']['specialty']['mr']=='डिब्बे'
    assert client.get(me,headers=login(client,'demo_boxes')).json()['details']==saved['details']
    assert listing('demo_beauty_coach')==updated
    assert client.patch(me,headers=supplier,json={'opted_in':False}).status_code==200
    assert client.put(me,headers=supplier,json=boxes).json()['opted_in'] is False
    assert ids['demo_boxes'] not in {p['id'] for p in client.get(directory,headers=founder).json()['directory']}


def test_simulated_handoff_is_authorized_on_each_open(accounts):
    _, client, ids, founder, mentor, supplier = accounts
    intro = send(client,founder,ids['demo_boxes']).json()['intro_id']
    path = f'{REQUESTS}/{intro}/whatsapp'
    assert client.get(path).status_code == 401
    assert client.get(path,headers=founder).status_code == 403
    assert decide(client,supplier,intro).json()['handoff_mode'] == 'simulated'
    assert client.get(path,headers=mentor).status_code == 404
    for actor in (supplier,founder):
        res=client.get(path,headers=actor)
        assert res.json()==dict(mode='live',intro_id=intro,handoff_mode='simulated')
        assert 'no-store' in res.headers['cache-control']
        assert requests(client,actor)[0]['handoff_mode']=='simulated'
    assert end(client,founder,intro,'ACCEPTED').status_code==200
    for actor in (supplier,founder):
        assert client.get(path,headers=actor).status_code==403
    other=send(client,founder,ids['demo_beauty_coach']).json()['intro_id']
    decide(client,mentor,other,'DECLINED')
    assert client.get(f'{REQUESTS}/{other}/whatsapp',headers=mentor).status_code==403


def test_controlled_number_normalization(monkeypatch):
    from app.network import phone_for
    account=User(username='sunita')
    for raw, expected in [('+1 (555) 010-0000','15550100000'), ('+91 98765 43210','919876543210'),
                          ('+91 12345',None), ('+00 123456789',None), ('123456789',None),
                          ('+15550100000?text=unsafe',None), ('+15550100000\n123',None)]:
        monkeypatch.setattr('app.network.key',lambda name:raw)
        assert phone_for(account)==expected


def test_real_signup_mentor_is_not_marked_demo(accounts):
    _, client, _, founder, _, _ = accounts
    signup = client.post(API + '/auth/signup', json=dict(
        full_name='Priya Kulkarni', username='priya_mentor',
        password='password123', city='Pune', language='mr', role='mentor',
    ))
    assert signup.status_code == 201
    headers = {'Authorization': 'Bearer ' + signup.json()['access_token']}
    me = client.get(API + '/network/me', headers=headers).json()
    assert me['demo'] is False and me['opted_in'] is False and me['details'] is None
    saved = client.put(API + '/network/me', headers=headers, json=dict(
        role='mentor', display_name='Priya Kulkarni', city='Pune', trade='Food costing',
        languages=['mr', 'en'], industries=['food'],
        specialty={'mr': 'पापड खर्च नियोजन', 'en': 'Papad costing'},
        background={'en': 'Home food founder'}, years=6, guidance='voice', availability='evenings',
    ))
    assert saved.status_code == 200 and saved.json()['demo'] is False
    assert client.patch(API + '/network/me', headers=headers, json={'opted_in': True}).status_code == 200
    listing = next(p for p in client.get(API + '/network/profiles', headers=founder).json()['directory']
                   if p['display_name'] == 'Priya Kulkarni')
    assert listing['demo'] is False and listing['details']['years'] == 6


def test_request_message_validator_allows_normal_text_and_blocks_private_info(accounts):
    from app.network import public_text

    for ok in (
        'Need 50 food pouches for homemade papad.',
        'Need 50 pouches.In stock?',
        'Hello, looking for packaging guidance.',
        'Need 50 pouches (250g) for Rs 100 - 150.',
        'Delivery by 2026-12-31.',
        'Budget around 1000 - 2000 rupees.',
        'Looking for 50 pouches @ Rs 3 each.',
        'Need help with my pan shop.',
    ):
        assert public_text(ok) == ok, ok

    for blocked in (
        'Call 9876543210',
        'Call ९८७६५ ४३२१०',
        'Reach me at +91 98765 43210',
        'Call 123-4567',
        'a@example.com',
        'https://example.com',
        'www.myshop.in',
        'wa.me/919876543210',
        'visit example.com',
        'check myshop.in',
        'PAN ABCDE1234F',
        '1234 5678 9012',
    ):
        assert public_text(blocked) == '', blocked

    _, client, ids, founder, _, _ = accounts
    good = send(client, founder, ids['demo_boxes'], 'Need 50 food pouches for homemade papad.')
    assert good.status_code == 200 and good.json()['message'] == 'Need 50 food pouches for homemade papad.'
    bad = send(client, founder, ids['demo_boxes'], 'visit myshop.in')
    assert bad.status_code == 422 and bad.json()['error']['code'] == 'PRIVATE_INFO_NOT_ALLOWED'
    schema_bad = client.post(REQUESTS, headers=founder, json={'recipient_id': 'bad-id', 'purpose': 'supply_inquiry', 'consent_to_share_contact_on_accept': True})
    assert schema_bad.status_code == 422 and 'recipient_id' in schema_bad.json()['error']['message'] and 'bad-id' not in schema_bad.json()['error']['message']
