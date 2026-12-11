import os
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import make_url, text

from companion.db import connect
from companion.examples import SAMPLE_CATALOG, SAMPLE_PRESET_REQUEST
from companion.main import create_app

pytestmark = pytest.mark.postgres


@pytest.fixture
def postgres_url():
    database_url = os.getenv("TEST_DATABASE_URL")
    if not database_url:
        pytest.skip("Set TEST_DATABASE_URL to run PostgreSQL integration tests.")

    schema_name = f"test_{uuid4().hex}"
    admin = connect(database_url)
    with admin.begin() as connection:
        connection.execute(text(f"CREATE SCHEMA {schema_name}"))

    url = make_url(database_url).update_query_dict({"options": f"-csearch_path={schema_name}"})
    scoped_url = url.render_as_string(hide_password=False)
    engine = connect(scoped_url)
    try:
        migration = Config(Path(__file__).resolve().parents[2] / "alembic.ini")
        with engine.begin() as connection:
            migration.attributes["connection"] = connection
            command.upgrade(migration, "head")
        yield scoped_url
    finally:
        engine.dispose()
        with admin.begin() as connection:
            connection.execute(text(f"DROP SCHEMA {schema_name} CASCADE"))
        admin.dispose()


def test_preset_storage_and_delete_across_app_instances(postgres_url):
    payload = {**SAMPLE_PRESET_REQUEST, "catalog": SAMPLE_CATALOG}
    with TestClient(create_app(postgres_url)) as client:
        result = client.post("/api/v1/presets", json=payload)
        assert result.status_code == 201, result.json()
        saved = result.json()
        assert saved["name"] == payload["name"]
        assert saved["options"] == payload["options"]
        assert saved["catalog"] == payload["catalog"]
        assert saved["createdAt"].endswith("Z")

    with TestClient(create_app(postgres_url)) as client:
        assert client.get("/api/v1/presets").json() == [saved]
        assert client.get("/api/v1/presets?offset=1").json() == []
        preset_url = f"/api/v1/presets/{saved['id']}"
        removed = client.delete(preset_url)
        assert removed.status_code == 204
        assert not removed.content
        assert client.get("/api/v1/presets").json() == []
        assert client.delete(preset_url).status_code == 404


def test_invalid_preset_leaves_no_saved_row(postgres_url):
    with TestClient(create_app(postgres_url)) as client:
        response = client.post(
            "/api/v1/presets",
            json={
                **SAMPLE_PRESET_REQUEST,
                "options": {**SAMPLE_PRESET_REQUEST["options"], "theme": "no-such-theme"},
            },
        )
        assert response.status_code == 422
        assert response.json()["detail"] == "Unknown theme."
        assert client.get("/api/v1/presets").json() == []
