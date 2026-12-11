import re
from dataclasses import dataclass
from enum import StrEnum
from importlib.resources import files
from typing import Annotated, Literal, Self

from fastapi import APIRouter, Body
from pydantic import Field, StringConstraints, model_validator

from .models import ApiModel, Identifier, Label
from .problems import ApiProblem, documented

router = APIRouter(prefix="/api/v1/economy", tags=["Economy"])


class EconomyStage(StrEnum):
    CAMPAIGN = "campaign"
    EARLY_MAPS = "earlyMaps"
    ENDGAME = "endgame"


class ModifierRule(ApiModel):
    id: Identifier
    title: Label
    slot: Label
    buyer: Label
    summary: Label
    stages: list[EconomyStage] = Field(min_length=1)


class EconomyGuide(ApiModel):
    version: Identifier = Field(description="Revision of the built-in modifier rules.")
    rules: list[ModifierRule]


class ItemCheckRequest(ApiModel):
    item_text: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=12000)
    ] = Field(description="English Path of Exile 2 clipboard text for one item.")
    stage: EconomyStage
    disabled_rules: list[Identifier] = Field(
        default_factory=list,
        max_length=100,
        description="Guide rule IDs to exclude. IDs absent from the current guide are ignored.",
    )
    minimum_physical_dps: float | None = Field(
        default=None,
        strict=True,
        ge=0,
        allow_inf_nan=False,
        description="Optional user-defined floor for physical attack weapon matches.",
    )


class RuleMatch(ApiModel):
    rule_id: Identifier
    title: Label
    buyer: Label
    evidence: list[str] = Field(description="Recognized modifier lines and calculated values.")


class ItemCheckResult(ApiModel):
    name: str
    item_class: str
    base_type: str | None = None
    required_level: int | None = None
    item_level: int | None = None
    physical_dps: float | None = Field(
        default=None,
        description="Displayed average Physical Damage multiplied by displayed Attacks per Second.",
    )
    verdict: Literal["checkMarket", "reviewRolls", "unsupported"] = Field(
        description=(
            "checkMarket: a combination is worth comparing with listings. "
            "reviewRolls: no active combination matched. unsupported: outside the starter guide."
        )
    )
    matches: list[RuleMatch]


type Stat = Literal[
    "movementSpeed",
    "life",
    "energyShield",
    "resistance",
    "attackDamage",
    "localPhysical",
    "attackSpeed",
]
type StatGroup = Annotated[list[Stat], Field(min_length=1)]


class CheckRule(ModifierRule):
    item_classes: list[Label] = Field(min_length=1)
    required: list[StatGroup] = Field(min_length=1)
    uses_physical_dps: bool = False


class RuleCatalog(ApiModel):
    version: Identifier
    rules: list[CheckRule] = Field(min_length=1)

    @model_validator(mode="after")
    def validate_unique_ids(self) -> Self:
        ids = {rule.id for rule in self.rules}
        if len(ids) != len(self.rules):
            raise ValueError("Economy rule IDs must be unique.")
        return self


CATALOG = RuleCatalog.model_validate_json(
    files("companion").joinpath("data", "economyRules.json").read_text(encoding="utf-8")
)
GUIDE = EconomyGuide(version=CATALOG.version, rules=CATALOG.rules)
SUPPORTED_CLASSES = frozenset(
    item_class for rule in CATALOG.rules for item_class in rule.item_classes
)

# Anchored patterns avoid treating conditional modifiers or unrelated substats as a match.
STAT_PATTERNS: dict[Stat, re.Pattern[str]] = {
    "movementSpeed": re.compile(r"[1-9]\d*% increased Movement Speed", re.IGNORECASE),
    "life": re.compile(r"\+[1-9]\d* to maximum Life", re.IGNORECASE),
    "energyShield": re.compile(
        r"(?:\+[1-9]\d* to maximum Energy Shield"
        r"|[1-9]\d*% increased (?:(?:Armour|Evasion|Armour, Evasion) and )?Energy Shield)",
        re.IGNORECASE,
    ),
    "resistance": re.compile(
        r"\+[1-9]\d*% to (?:Fire|Cold|Lightning|Chaos|all Elemental|"
        r"(?:Fire|Cold|Lightning) and (?:Fire|Cold|Lightning)) Resistances?",
        re.IGNORECASE,
    ),
    "attackDamage": re.compile(
        r"Adds \d+ to [1-9]\d* (?:Physical|Fire|Cold|Lightning|Chaos) Damage to Attacks",
        re.IGNORECASE,
    ),
    "localPhysical": re.compile(
        r"(?:[1-9]\d*% increased Physical Damage|Adds \d+ to [1-9]\d* Physical Damage)",
        re.IGNORECASE,
    ),
    "attackSpeed": re.compile(r"[1-9]\d*% increased Attack Speed", re.IGNORECASE),
}
ROLL_RANGE = re.compile(r"(?<=\d)\(\s*-?\d+(?:\.\d+)?\s*-\s*-?\d+(?:\.\d+)?\s*\)")
PROPERTY_SUFFIX = re.compile(r"\s*\(augmented\)$", re.IGNORECASE)
MOD_SUFFIX = re.compile(r"\s*\((?:implicit|crafted|desecrated|fractured|mutated)\)$", re.IGNORECASE)
NON_ROLL = re.compile(r"\((?:rune|socketed|enchant|enchantment)\)$", re.IGNORECASE)
ADVANCED_NON_ROLL = re.compile(r"^\{[^}]*\b(?:rune|socketed|enchant(?:ment)?)\b", re.IGNORECASE)
DASHES = str.maketrans("−–—", "---")
REQUIRED_LEVEL = re.compile(
    r"(?:(?:Requires:\s*)?Level(?:\s+|:\s*)|Requires Level:\s*)(\d{1,3})\b",
    re.IGNORECASE,
)
ITEM_LEVEL = re.compile(r"Item Level:\s*(\d{1,3})", re.IGNORECASE)
PHYSICAL_DAMAGE = re.compile(r"Physical Damage:\s*(\d{1,8})\s*-\s*(\d{1,8})", re.IGNORECASE)
ATTACK_SPEED = re.compile(r"Attacks per Second:\s*(\d{1,4}(?:\.\d{1,4})?)", re.IGNORECASE)


@dataclass(frozen=True, slots=True)
class ParsedItem:
    name: str
    item_class: str
    rarity: str
    base_type: str | None
    required_level: int | None
    item_level: int | None
    physical_dps: float | None
    modifiers: tuple[tuple[str, str], ...]
    unidentified: bool


def split_sections(text: str) -> list[list[str]]:
    sections = [[]]
    for raw_line in text.removeprefix("\ufeff").splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if line == "--------":
            if sections[-1]:
                sections.append([])
            continue
        sections[-1].append(line)
    return [section for section in sections if section]


def parse_modifiers(lines: list[str]) -> tuple[tuple[str, str], ...]:
    mods = []
    skip_block = False
    for line in lines:
        if line.startswith("{"):
            skip_block = bool(ADVANCED_NON_ROLL.match(line))
            continue
        if skip_block or NON_ROLL.search(line):
            continue
        stat_text = MOD_SUFFIX.sub("", ROLL_RANGE.sub("", line.translate(DASHES)))
        mods.append((line, stat_text))
    return tuple(mods)


def parse_properties(lines: list[str]) -> tuple[int | None, float | None]:
    required_level, damage, attacks_per_second = None, None, None
    for line in lines:
        if match := REQUIRED_LEVEL.match(line):
            required_level = int(match[1])
        if match := PHYSICAL_DAMAGE.fullmatch(PROPERTY_SUFFIX.sub("", line.translate(DASHES))):
            damage = int(match[1]), int(match[2])
        if match := ATTACK_SPEED.fullmatch(PROPERTY_SUFFIX.sub("", line)):
            attacks_per_second = float(match[1])
    physical_dps = None
    if damage and attacks_per_second and damage[1] >= damage[0] and damage[1] > 0:
        physical_dps = sum(damage) / 2 * attacks_per_second
    return required_level, physical_dps


def parse_item(text: str) -> ParsedItem:
    sections = split_sections(text)
    header = sections[0] if sections else []
    if (
        len(header) not in (3, 4)
        or not header[0].startswith("Item Class:")
        or not header[1].startswith("Rarity:")
    ):
        raise ValueError("Paste one item copied from the English Path of Exile 2 client.")
    item_class = header[0].removeprefix("Item Class:").strip()
    rarity = header[1].removeprefix("Rarity:").strip()
    if not item_class or not rarity:
        raise ValueError("The item text must include its class and rarity.")

    properties = []
    modifiers: list[tuple[str, str]] = []
    item_level = None
    unidentified = False
    for section in sections[1:]:
        if any(line.startswith(("Item Class:", "Rarity:")) for line in section):
            raise ValueError("Paste one item at a time.")
        unidentified |= "Unidentified" in section
        if match := ITEM_LEVEL.fullmatch(section[0]):
            item_level = int(match[1])
            modifiers.extend(parse_modifiers(section[1:]))
        elif item_level is None:
            properties.extend(section)
        else:
            modifiers.extend(parse_modifiers(section))
    required_level, physical_dps = parse_properties(properties)
    return ParsedItem(
        name=header[2],
        item_class=item_class,
        rarity=rarity,
        base_type=header[3] if len(header) == 4 else None,
        required_level=required_level,
        item_level=item_level,
        physical_dps=physical_dps,
        modifiers=tuple(modifiers),
        unidentified=unidentified,
    )


def match_evidence(rule: CheckRule, item: ParsedItem, minimum_dps: float | None) -> list[str]:
    evidence = []
    if rule.uses_physical_dps:
        if item.physical_dps is None or item.physical_dps < (minimum_dps or 0):
            return []
        evidence.append(f"{item.physical_dps:.1f} physical DPS")
    for group in rule.required:
        matching = [
            line
            for line, normalized in item.modifiers
            if any(STAT_PATTERNS[stat].fullmatch(normalized) for stat in group)
        ]
        if not matching:
            return []
        evidence.extend(matching)
    return list(dict.fromkeys(evidence))


def evaluate_item(request: ItemCheckRequest) -> ItemCheckResult:
    item = parse_item(request.item_text)
    matches = []
    verdict = "unsupported"
    if (
        item.rarity == "Rare"
        and item.item_class in SUPPORTED_CLASSES
        and item.base_type
        and item.item_level is not None
        and not item.unidentified
    ):
        for rule in CATALOG.rules:
            if (
                request.stage not in rule.stages
                or item.item_class not in rule.item_classes
                or rule.id in request.disabled_rules
            ):
                continue
            evidence = match_evidence(rule, item, request.minimum_physical_dps)
            if evidence:
                matches.append(
                    RuleMatch(
                        rule_id=rule.id, title=rule.title, buyer=rule.buyer, evidence=evidence
                    )
                )
        verdict = "checkMarket" if matches else "reviewRolls"
    return ItemCheckResult(
        name=item.name,
        item_class=item.item_class,
        base_type=item.base_type,
        required_level=item.required_level,
        item_level=item.item_level,
        physical_dps=round(item.physical_dps, 1) if item.physical_dps is not None else None,
        verdict=verdict,
        matches=matches,
    )


SAMPLE_ITEM = "\n".join(
    [
        "Item Class: Boots",
        "Rarity: Rare",
        "Ash Trail",
        "Iron Greaves",
        "--------",
        "Armour: 76",
        "--------",
        "Requires: Level 52, 48 Str",
        "--------",
        "Item Level: 68",
        "--------",
        "25% increased Movement Speed",
        "+84 to maximum Life",
        "+31% to Fire Resistance",
        "+28% to Cold Resistance",
    ]
)
SAMPLE_CHECK = {"itemText": SAMPLE_ITEM, "stage": "earlyMaps"}


@router.get(
    "/guide",
    summary="Get the modifier guide",
    description=(
        "Lists combinations the item checker recognizes, with an intended buyer, "
        "slot, and applicable progression stages. Rule IDs can be disabled in an item check."
    ),
    operation_id="getEconomyGuide",
    response_model=EconomyGuide,
    responses={
        200: {
            "description": "Versioned combinations and progression context",
            "content": {
                "application/json": {"example": GUIDE.model_dump(mode="json", by_alias=True)}
            },
        }
    },
)
def get_economy_guide() -> EconomyGuide:
    return GUIDE


@router.post(
    "/check",
    summary="Check a copied item against modifier combinations",
    description=(
        "Evaluates identified rare gear supported by the modifier guide. "
        "Returns recognized evidence and a recommendation to compare listings or review the rolls. "
        "Physical DPS uses the displayed damage range and attacks per second. "
        "No market prices are fetched or estimated."
    ),
    operation_id="checkEconomyItem",
    response_model=ItemCheckResult,
    response_model_exclude_none=True,
    responses={
        200: {
            "description": "Item identity, recognized combinations, and next action",
            "content": {
                "application/json": {
                    "example": evaluate_item(
                        ItemCheckRequest.model_validate(SAMPLE_CHECK)
                    ).model_dump(mode="json", by_alias=True, exclude_none=True)
                }
            },
        },
        **documented(
            (422, "Invalid request or malformed clipboard text.", "Paste one item at a time.")
        ),
    },
)
def check_economy_item(
    request: Annotated[
        ItemCheckRequest,
        Body(
            openapi_examples={
                "boots": {
                    "summary": "Check rare boots for early maps",
                    "value": SAMPLE_CHECK,
                },
            },
        ),
    ],
) -> ItemCheckResult:
    try:
        return evaluate_item(request)
    except ValueError as exc:
        raise ApiProblem(422, str(exc)) from exc
