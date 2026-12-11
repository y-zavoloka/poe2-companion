import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator
from openapi_spec_validator import validate

from companion.examples import COMPILED_SAMPLE, PREVIEW_SAMPLE, SAMPLE_CATALOG
from companion.main import create_app

OPENAPI_PATH = Path(__file__).resolve().parents[2] / "openapi.json"


@pytest.fixture
def client(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    with TestClient(create_app()) as client:
        yield client


def test_swagger_ui_uses_same_origin_assets(client):
    docs = client.get("/docs")
    assert docs.status_code == 200
    assert "url: '/openapi.json'" in docs.text
    assert '"validatorUrl": null' in docs.text
    for asset, media_type in {
        "swagger-ui-bundle.js": "javascript",
        "swagger-ui.css": "text/css",
        "favicon-32x32.png": "image/png",
    }.items():
        path = f"/docs/assets/{asset}"
        assert f'"{path}"' in docs.text
        response = client.get(path)
        assert response.status_code == 200
        assert media_type in response.headers["content-type"]
        assert response.content
    assert "https://" not in docs.text


def test_openapi_contract_and_documented_examples(client):
    spec = client.get("/openapi.json").json()
    assert spec == json.loads(OPENAPI_PATH.read_text(encoding="utf-8"))
    assert spec["openapi"].startswith("3.1.")
    validate(spec)
    operation_ids = []

    def check_example(media):
        if "schema" not in media:
            return
        validator = Draft202012Validator(
            {"components": spec["components"], **media["schema"]},
            format_checker=Draft202012Validator.FORMAT_CHECKER,
        )
        for example in media.get("examples", {}).values():
            validator.validate(example["value"])
        if "example" in media:
            validator.validate(media["example"])

    for path in spec["paths"].values():
        for operation in path.values():
            operation_ids.append(operation["operationId"])
            assert operation["summary"] and operation["description"] and operation["tags"]
            for media in operation.get("requestBody", {}).get("content", {}).values():
                check_example(media)
            for code, response in operation["responses"].items():
                content = response.get("content", {})
                if int(code) >= 400:
                    assert set(content) == {"application/problem+json"}
                for media in content.values():
                    check_example(media)
    assert len(operation_ids) == len(set(operation_ids)) == 7


def test_portable_preview_matches_documented_response(client):
    result = client.post(
        "/api/v1/filters/preview", json={"catalog": SAMPLE_CATALOG, "scenarioId": "currency"}
    )
    assert result.status_code == 200
    assert result.json() == PREVIEW_SAMPLE


def test_preview_compression_keeps_the_same_response_body(client):
    path = "/api/v1/filters/preview"
    request = {"scenarioId": "highlights"}
    plain = client.post(path, json=request, headers={"Accept-Encoding": "identity"})
    compressed = client.post(path, json=request, headers={"Accept-Encoding": "gzip"})

    assert plain.status_code == compressed.status_code == 200
    assert "content-encoding" not in plain.headers
    assert compressed.headers["content-encoding"] == "gzip"
    assert "accept-encoding" in compressed.headers["vary"].lower()
    assert int(compressed.headers["content-length"]) < int(plain.headers["content-length"])
    assert compressed.content == plain.content


def test_compiled_download_and_preview_use_identical_text(client):
    catalog = client.get("/api/v1/catalog").json()
    custom_item = {
        "name": "Mirror of Kalandra",
        "BaseType": "Mirror of Kalandra",
        "Class": "Stackable Currency",
    }
    request = {"catalog": catalog, "options": {"audio": False}}
    preview = client.post(
        "/api/v1/filters/preview",
        json={**request, "scenarioId": "highlights", "areaLevel": 83, "customItems": [custom_item]},
    )
    assert preview.status_code == 200, preview.json()
    data = preview.json()
    assert data["scenario"]["areaLevel"] == 83
    assert data["items"][-1] == {
        "item": {**custom_item, "AreaLevel": 83, "ItemLevel": 83},
        "ruleId": "currency-jackpot",
        "style": data["items"][-1]["style"],
        "visible": True,
        "source": "custom",
    }
    assert "sound" not in data["items"][-1]["style"]
    assert data["currencyFamilies"][0]["tiers"][0]["result"]["source"] == "currency"

    response = client.post("/api/v1/filters/compile", json=request)
    assert response.status_code == 200
    assert response.headers["content-type"] == "text/plain; charset=utf-8"
    assert (
        response.headers["content-disposition"]
        == 'attachment; filename="poe2-start-generic-green.filter"'
    )
    assert response.text == data["filterText"]
    assert "PlayAlertSound" not in response.text


def test_preview_supports_old_catalog_without_currency_families(client):
    catalog = {key: value for key, value in SAMPLE_CATALOG.items() if key != "currencyFamilies"}
    response = client.post("/api/v1/filters/preview", json={"catalog": catalog})
    assert response.status_code == 200
    assert response.json()["currencyFamilies"]
    assert response.json()["filterText"] == COMPILED_SAMPLE["text"]


def test_problem_details_cover_schema_errors_and_catalog_constraints(client):
    invalid_tier = client.post("/api/v1/filters/preview", json={"options": {"mapTier": 18}})
    assert invalid_tier.status_code == 422
    assert invalid_tier.headers["content-type"] == "application/problem+json"
    assert invalid_tier.json()["errors"][0]["location"] == ["body", "options", "mapTier"]
    assert invalid_tier.json()["status"] == 422

    invalid_scenario = client.post("/api/v1/filters/preview", json={"scenarioId": "missing"})
    assert invalid_scenario.status_code == 422
    assert invalid_scenario.json()["detail"] == "Unknown scenario."

    broken_catalog = {**SAMPLE_CATALOG, "rules": SAMPLE_CATALOG["rules"][:1]}
    invalid_catalog = client.post("/api/v1/filters/compile", json={"catalog": broken_catalog})
    assert invalid_catalog.status_code == 422
    assert "unconditional Show" in invalid_catalog.json()["detail"]


def test_liveness_and_filter_routes_work_without_database(client):
    health = client.get("/healthz")
    assert health.json() == {"status": "ok"}
    assert client.post("/api/v1/filters/compile", json={}).status_code == 200
    presets = client.get("/api/v1/presets")
    assert presets.status_code == 503
    assert presets.headers["content-type"] == "application/problem+json"
