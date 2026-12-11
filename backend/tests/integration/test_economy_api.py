import pytest
from fastapi.testclient import TestClient

from companion.economy import SAMPLE_CHECK, SAMPLE_ITEM
from companion.main import create_app


@pytest.fixture
def client(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    with TestClient(create_app()) as client:
        yield client


def test_guide_and_check_examples_match_live_payloads_without_database(client):
    paths = client.get("/openapi.json").json()["paths"]
    guide_path = "/api/v1/economy/guide"
    check_path = "/api/v1/economy/check"

    guide = client.get(guide_path)
    assert guide.status_code == 200
    guide_spec = paths[guide_path]["get"]
    assert guide.json() == guide_spec["responses"]["200"]["content"]["application/json"]["example"]
    rules = guide.json()["rules"]
    assert all(set(rule) == {"id", "title", "slot", "buyer", "summary", "stages"} for rule in rules)
    assert len({rule["id"] for rule in rules}) == len(rules)

    check_spec = paths[check_path]["post"]
    request = check_spec["requestBody"]["content"]["application/json"]["examples"]["boots"]["value"]
    result = client.post(check_path, json=request)
    assert result.status_code == 200
    assert result.json() == check_spec["responses"]["200"]["content"]["application/json"]["example"]
    assert result.json()["verdict"] == "checkMarket"
    assert result.json()["matches"][0]["ruleId"] in {rule["id"] for rule in rules}
    assert "physicalDps" not in result.json()


@pytest.mark.parametrize(
    ("payload", "detail"),
    [
        (
            {**SAMPLE_CHECK, "stage": "atlas"},
            "Check the highlighted request fields.",
        ),
        (
            {**SAMPLE_CHECK, "minimumPhysicalDps": -1},
            "Check the highlighted request fields.",
        ),
        (
            {**SAMPLE_CHECK, "itemText": " "},
            "Check the highlighted request fields.",
        ),
        (
            {**SAMPLE_CHECK, "itemText": "Ash Trail"},
            "Paste one item copied from the English Path of Exile 2 client.",
        ),
        (
            {**SAMPLE_CHECK, "itemText": SAMPLE_ITEM + "\n--------\n" + SAMPLE_ITEM},
            "Paste one item at a time.",
        ),
        (
            {**SAMPLE_CHECK, "itemText": SAMPLE_ITEM.replace("Rarity: Rare", "Rarity:")},
            "The item text must include its class and rarity.",
        ),
    ],
)
def test_check_uses_problem_details_for_invalid_requests(client, payload, detail):
    response = client.post("/api/v1/economy/check", json=payload)
    assert response.status_code == 422
    assert response.headers["content-type"] == "application/problem+json"
    assert response.json()["detail"] == detail
