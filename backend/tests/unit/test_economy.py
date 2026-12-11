import pytest
from pydantic import ValidationError

from companion.economy import CATALOG, SAMPLE_ITEM, ItemCheckRequest, RuleCatalog, evaluate_item

STAFF = """Item Class: Quarterstaves
Rarity: Rare
Storm Reach
Crescent Quarterstaff
--------
Physical Damage: 98-152 (augmented)
Attacks per Second: 1.48 (augmented)
--------
Requires: Level 48, 75 Dex
--------
Sockets: S
--------
Item Level: 65
--------
16% increased Attack Speed (rune)
--------
{ Prefix Modifier "Test" (Tier: 3) — Damage, Physical, Attack }
74(70–79)% increased Physical Damage
{ Suffix Modifier "Test" (Tier: 6) — Speed, Attack }
9(8-10)% increased Attack Speed
"""

RING = """Item Class: Rings
Rarity: Rare
Dusk Loop
Ruby Ring
--------
Requirements:
Level: 46
--------
Item Level: 64
--------
+28% to Fire Resistance (implicit)
--------
Adds 7 to 14 Physical Damage to Attacks
+71 to maximum Life
+29% to Lightning Resistance
"""


def check(item=STAFF, stage="earlyMaps", **options):
    return evaluate_item(ItemCheckRequest(item_text=item, stage=stage, **options))


def test_campaign_accepts_one_defense_on_boots_while_maps_need_both():
    boots = SAMPLE_ITEM.split("\n+31%")[0]
    early_maps = check(boots)
    assert early_maps.verdict == "reviewRolls"
    assert early_maps.matches == []
    campaign = check(boots, stage="campaign")
    assert campaign.verdict == "checkMarket"
    assert campaign.matches[0].rule_id == "boots-campaign"
    assert campaign.matches[0].evidence == ["25% increased Movement Speed", "+84 to maximum Life"]
    assert campaign.required_level == 52
    assert campaign.item_level == 68


def test_advanced_weapon_uses_displayed_properties_and_skips_rune_lines():
    result = check("\ufeff" + STAFF.replace("\n", "\r\n"))
    assert result.name == "Storm Reach"
    assert result.base_type == "Crescent Quarterstaff"
    assert result.required_level == 48
    assert result.item_level == 65
    assert result.physical_dps == 185
    assert result.verdict == "checkMarket"
    assert result.matches[0].rule_id == "weapons-physical"
    assert result.matches[0].evidence == [
        "185.0 physical DPS",
        "74(70–79)% increased Physical Damage",
        "9(8-10)% increased Attack Speed",
    ]


@pytest.mark.parametrize(
    "staff",
    [
        STAFF.split('{ Prefix Modifier "Test"')[0],
        STAFF.replace("Physical Damage: 98-152", "Physical Damage: 152-98"),
        STAFF.replace("Attacks per Second: 1.48 (augmented)", "Attacks per Second: 0"),
        STAFF.replace("Physical Damage: 98-152 (augmented)", "Elemental Damage: 98-152"),
    ],
)
def test_weapon_requires_valid_dps_and_a_relevant_roll(staff):
    result = check(staff)
    assert result.verdict == "reviewRolls"
    assert result.matches == []


def test_physical_dps_threshold_only_changes_weapon_matching():
    assert check(minimum_physical_dps=185).verdict == "checkMarket"
    below = check(minimum_physical_dps=186)
    assert below.verdict == "reviewRolls"
    assert below.physical_dps == 185
    assert check(RING, minimum_physical_dps=1000).verdict == "checkMarket"


def test_rings_can_match_two_rules_and_preference_excludes_only_named_rule():
    full = check(RING)
    assert full.required_level == 46
    assert {match.rule_id for match in full.matches} == {"rings-defense", "rings-attack"}
    assert "+28% to Fire Resistance (implicit)" in full.matches[0].evidence
    filtered = check(RING, disabled_rules=["rings-defense", "obsolete-rule-id"])
    assert [match.rule_id for match in filtered.matches] == ["rings-attack"]
    assert check(RING, stage="campaign", disabled_rules=["rings-defense"]).verdict == "reviewRolls"


def test_armour_matches_energy_shield_and_existing_resistances_in_maps():
    armour = RING.replace("Rings", "Body Armours").replace("Ruby Ring", "Silk Robe")
    armour = armour.replace("+71 to maximum Life", "32% increased Energy Shield (crafted)")
    result = check(armour, stage="endgame")
    assert result.verdict == "checkMarket"
    assert result.matches[0].rule_id == "armour-defense"
    assert "32% increased Energy Shield (crafted)" in result.matches[0].evidence


def test_mods_can_follow_item_level_in_same_section_and_skip_conditional_stats():
    boots = SAMPLE_ITEM.replace("Item Level: 68\n--------\n", "Item Level: 68\n")
    boots = boots.replace(
        "25% increased Movement Speed", "25% increased Movement Speed while on Full Life"
    )
    assert check(boots).verdict == "reviewRolls"


def test_advanced_socket_and_enchant_blocks_do_not_supply_required_stats():
    boots = SAMPLE_ITEM.replace(
        "25% increased Movement Speed",
        "{ Enchantment Modifier }\n25% increased Movement Speed\n{ Prefix Modifier }",
    )
    assert check(boots).verdict == "reviewRolls"


@pytest.mark.parametrize(
    "item",
    [
        SAMPLE_ITEM.replace("Item Class: Boots", "Item Class: Wands"),
        SAMPLE_ITEM.replace("Rarity: Rare", "Rarity: Unique"),
        SAMPLE_ITEM.replace("Ash Trail\n", "").split("25%")[0] + "Unidentified",
        SAMPLE_ITEM.split("\nItem Level")[0],
    ],
)
def test_unsupported_items_do_not_get_market_recommendation(item):
    unsupported = check(item)
    assert unsupported.verdict == "unsupported"
    assert unsupported.matches == []


def test_catalog_rejects_duplicate_rule_ids():
    with pytest.raises(ValidationError, match="Economy rule IDs must be unique"):
        RuleCatalog(version="1", rules=[CATALOG.rules[0], CATALOG.rules[0]])
