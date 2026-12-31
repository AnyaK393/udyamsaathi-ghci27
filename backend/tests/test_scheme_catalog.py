from fastapi.testclient import TestClient
import pytest
from app.db import database
from app.main import create_app
from app.scheme_catalog import Scheme, load_catalog
from app.seed import seed


def test_catalog():
    version, rows = load_catalog()
    assert (version, rows) == load_catalog()
    assert version > 0 and 6 <= len(rows) <= 10
    for row in rows.values():
        for field in (row.name, row.limit, row.audience, row.details):
            assert all(value.strip() for value in field.model_dump().values())
        assert row.verified_on and row.source.startswith("https://")
    with pytest.raises(ValueError):
        Scheme.model_validate({**row.model_dump(), 'source': 'https://www.pib.gov.in@evil.example/'})


def test_routes(tmp_path):
    engine = database(tmp_path / 'catalog.sqlite3')
    seed(engine)
    path = '/api/v1/schemes'
    with TestClient(create_app(engine)) as client:
        assert client.get(path).status_code == 401
        for name in ('supplier', 'sunita'):
            token = client.post('/api/v1/auth/login', json={'username': name, 'password': 'demo123'}).json()['access_token']
            headers = {'Authorization': 'Bearer ' + token}
            if name == 'supplier':
                assert client.get(path, headers=headers).status_code == 403
        data = client.get(path, headers=headers).json()
        assert len(data['schemes']) == len(load_catalog()[1])
        for row in data['schemes']:
            assert client.get(path + '/' + row['id'], headers=headers).json() == {
                'version': data['version'], 'scheme': row}
        assert client.get(path + '/missing', headers=headers).status_code == 404
