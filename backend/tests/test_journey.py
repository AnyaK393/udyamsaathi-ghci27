"""One database journey across the existing route handlers (no HTTP transport)."""
from types import SimpleNamespace

from sqlalchemy.orm import Session

from app.db import DocumentScan, FounderProfile, User, database
from app.main import create_app
from app.schemas import BusinessScenario, ConfirmFields, IntroDecision, IntroRequest
from app.seed import seed


def endpoint(app, path, method):
    return next(route.endpoint for route in app.routes if route.path == path and method in route.methods)


def test_founder_to_supplier_and_current_pdf(tmp_path, monkeypatch):
    engine = database(tmp_path / 'journey.sqlite3')
    seed(engine)
    app = create_app(engine)
    monkeypatch.setattr('app.network.key', lambda name: {
        'DEMO_FOUNDER_E164': '+15550100000', 'DEMO_SUPPLIER_E164': '+15550100001'
    }.get(name, ''))
    with Session(engine) as db:
        founder = db.query(User).filter_by(username='sunita').one()
        supplier = db.query(User).filter_by(username='supplier').one()
        sender, recipient = SimpleNamespace(user_id=founder.id), SimpleNamespace(user_id=supplier.id)
        confirm = endpoint(app, '/api/v1/founder/confirm', 'POST')
        saved = confirm(ConfirmFields(expected_revision=0, fields={
            'product': 'papad', 'available_capital_paise': 2_000_000,
            'price_paise': 6_500, 'materials_paise': 2_500,
            'packaging_paise': 800, 'labor_paise': 1_000,
            'other_variable_paise': 900, 'expected_units': 300,
            'fixed_cost_paise': 150_000,
        }), sender, db)
        result = endpoint(app, '/api/v1/business/analyze', 'POST')(
            BusinessScenario(profile_revision=saved.profile_revision, scenario={}), sender, db)
        assert result['unit_contribution_paise'] == 1300
        assert len(endpoint(app, '/api/v1/tasks', 'GET')(sender, db)['tasks']) == 3

        directory = endpoint(app, '/api/v1/network/profiles', 'GET')(sender, db)['profiles']
        assert any(row['id'] == supplier.id for row in directory)
        intro = endpoint(app, '/api/v1/network/requests', 'POST')(
            IntroRequest(recipient_id=supplier.id, purpose='packaging_quote',
                         consent_to_share_contact_on_accept=True), sender, db)
        assert intro['status'] == 'PENDING' and not intro['can_handoff']
        accepted = endpoint(app, '/api/v1/network/requests/{intro_id}/decision', 'POST')(
            intro['intro_id'], IntroDecision(decision='ACCEPTED', consent_to_exchange_contact=True), recipient, db)
        assert accepted['can_handoff']
        handoff = endpoint(app, '/api/v1/network/requests/{intro_id}/whatsapp', 'GET')(
            intro['intro_id'], sender, db)
        assert handoff['url'].startswith('https://wa.me/')

        checklist = endpoint(app, '/api/v1/documents/checklist', 'GET')(sender, db)['items']
        assert any(item['title'].startswith('FSSAI') for item in checklist)
        db.add(DocumentScan(founder_id=founder.id, document_type='pan', status='confirmed',
                            proposed_fields={}, confirmed_fields={'masked_reference': 'XXXXX1234X'}))
        db.commit()
        pack = endpoint(app, '/api/v1/documents/packs', 'POST')(sender, db)
        pdf = endpoint(app, '/api/v1/documents/packs/{pack_id}/download', 'GET')(pack['pack_id'], sender, db)
        assert pdf.body.startswith(b'%PDF-')
        assert db.get(FounderProfile, founder.id).revision == 1
    engine.dispose()
