from hashlib import sha256
from itertools import product

import pytest

from companion.filter_engine import compile_filter, evaluate, load_catalog, validate_data


@pytest.fixture
def catalog():
    return load_catalog()


@pytest.mark.parametrize(
    ("profile", "archived_body"),
    [
        ("start", "aa9d7436a4dcba6725a6146dd1859762b991e5f6a8aa54c2122de7c4960c5707"),
        ("maps", "a7bbe069108ef0c3bffa7b4e6d95031cb89bec88de7a0a667502fbdb3676bbbc"),
    ],
)
def test_default_executable_rules_match_archived_filters(catalog, profile, archived_body):
    compiled = compile_filter(catalog, {"profile": profile})
    body = "\n".join(line for line in compiled["text"].splitlines() if not line.startswith("#"))
    assert sha256(f"{body}\n".encode()).hexdigest() == archived_body


def test_all_packaged_themes_and_builds_have_a_visible_fallback(catalog):
    unknown = {"BaseType": "Future League Item", "Class": "Future Class"}
    for theme, build, profile, tier in product(
        catalog["themes"], catalog["builds"], ("start", "maps"), (1, 15)
    ):
        result = compile_filter(
            catalog, {"theme": theme, "build": build, "profile": profile, "mapTier": tier}
        )
        assert len(result["rules"]) > 20
        assert result["rules"][-1]["conditions"] == []
        assert evaluate(result["rules"], unknown)["visible"]


def test_known_and_unknown_currency_uses_distinct_rules(catalog):
    compiled = compile_filter(catalog, {"profile": "maps"})
    for currency, style in (
        ("Mirror of Kalandra", "jackpot"),
        ("Divine Orb", "valuable"),
        ("Future Crafting Currency", "unknown"),
    ):
        result = evaluate(compiled["rules"], {"BaseType": currency, "Class": "Stackable Currency"})
        assert result["visible"]
        assert result["rule"]["style"] == style


def test_working_map_tier_and_reserve_are_visible(catalog):
    start = compile_filter(catalog)
    maps = compile_filter(catalog, {"profile": "maps", "mapTier": 15})
    item = {"BaseType": "Waystone", "Class": "Waystones", "AreaLevel": 79, "ItemLevel": 79}
    assert evaluate(start["rules"], {**item, "WaystoneTier": 1})["visible"]
    assert not evaluate(maps["rules"], {**item, "WaystoneTier": 12})["visible"]
    for tier, style in ((14, "mapReserve"), (15, "map"), (16, "mapHigh")):
        assert evaluate(maps["rules"], {**item, "WaystoneTier": tier})["rule"]["style"] == style


def test_trade_filter_promotes_smaller_rares_or_higher_tiers(catalog):
    compiled = compile_filter(catalog, {"profile": "maps"})
    armour = {
        "BaseType": "Vaal Cuirass",
        "Class": "Body Armours",
        "Rarity": "Rare",
        "AreaLevel": 79,
        "ItemLevel": 79,
        "Width": 2,
        "Height": 3,
        "UnidentifiedItemTier": 3,
    }
    assert not evaluate(compiled["rules"], armour)["visible"]
    assert evaluate(compiled["rules"], {**armour, "Width": 1, "Height": 1})["rule"]["style"] == (
        "tradeCompact"
    )
    assert evaluate(compiled["rules"], {**armour, "UnidentifiedItemTier": 5})["rule"]["style"] == (
        "tradePrime"
    )


def test_disabling_audio_updates_preview_and_filter_without_changing_catalog(catalog):
    item = {"BaseType": "Mirror of Kalandra", "Class": "Stackable Currency"}
    silent = compile_filter(catalog, {"audio": False})
    assert "sound" not in evaluate(silent["rules"], item)["style"]
    assert "PlayAlertSound" not in silent["text"]
    audible = compile_filter(catalog)
    assert evaluate(audible["rules"], item)["style"]["sound"]["id"] == 6
    assert "PlayAlertSound 6 " in audible["text"]


def test_legacy_json_integral_numbers_emit_integer_tokens(catalog):
    theme = catalog["themes"][catalog["defaults"]["theme"]]
    original_style = theme["styles"]["jackpot"]
    original_style["fontSize"] = float(original_style["fontSize"])
    result = compile_filter(catalog, {"profile": "maps", "mapTier": 15.0})
    regular = compile_filter(load_catalog(), {"profile": "maps", "mapTier": 15})
    assert result["text"] == regular["text"]


def test_invalid_filter_data_is_rejected_before_compilation(catalog):
    with pytest.raises(ValueError, match="map tier"):
        compile_filter(catalog, {"mapTier": 0})
    with pytest.raises(ValueError, match="Unknown theme"):
        compile_filter(catalog, {"theme": "missing"})
    with pytest.raises(ValueError, match="unconditional Show"):
        validate_data({**catalog, "rules": catalog["rules"][:-1]})
    catalog["rules"][0]["conditions"].append(["BaseType", "==", 'quote"\nHide'])
    with pytest.raises(ValueError, match="valid item or class names"):
        compile_filter(catalog)
