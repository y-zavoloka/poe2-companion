"""Compile and preview ordered Path of Exile 2 loot filter rules."""

import json
import math
import operator
import re
from importlib.resources import files
from pathlib import Path
from typing import Any

PROFILES = ("start", "maps")
TEXT_FIELDS = ("Class", "BaseType")
BOOLEAN_FIELDS = ("Identified", "Corrupted", "Mirrored")
NUMBER_FIELDS = (
    "AreaLevel",
    "ItemLevel",
    "Width",
    "Height",
    "GemLevel",
    "WaystoneTier",
    "StackSize",
    "Sockets",
    "Quality",
    "UnidentifiedItemTier",
)
NUMBER_DEFAULTS = {"StackSize": 1, "Sockets": 0, "Quality": 0, "UnidentifiedItemTier": 0}
RARITY_RANK = {"Normal": 0, "Magic": 1, "Rare": 2, "Unique": 3}
BUILD_REFERENCES = ("weaponClasses", "gearClasses", "focusBases")
BUILD_FILTER_REFERENCES = tuple(f"build.{name}" for name in BUILD_REFERENCES)
COLORS = (
    "Red",
    "Green",
    "Blue",
    "Brown",
    "White",
    "Yellow",
    "Cyan",
    "Grey",
    "Orange",
    "Pink",
    "Purple",
)
SHAPES = (
    "Circle",
    "Diamond",
    "Hexagon",
    "Square",
    "Star",
    "Triangle",
    "Cross",
    "Moon",
    "Raindrop",
    "Kite",
    "Pentagon",
    "UpsideDownHouse",
)
COMPARISONS = {
    "=": operator.eq,
    "==": operator.eq,
    "!=": operator.ne,
    ">": operator.gt,
    ">=": operator.ge,
    "<": operator.lt,
    "<=": operator.le,
}
CATALOG_SECTIONS = ("defaults", "builds", "themes", "rules", "scenarios")
UNSAFE_FILTER_TEXT = re.compile(r'["\\\x00-\x1f\x7f]')
HEX_COLOR = re.compile(r"#[0-9a-f]{6}(?:[0-9a-f]{2})?", re.IGNORECASE)


def load_catalog(directory: Path | None = None) -> dict[str, Any]:
    """Read filter definitions from the bundled catalog or a legacy configuration directory."""
    source = directory if directory is not None else files("companion").joinpath("data")
    catalog = {}
    for section in CATALOG_SECTIONS:
        catalog[section] = json.loads(
            source.joinpath(f"{section}.json").read_text(encoding="utf-8")
        )
    currency_families = source.joinpath("currencyFamilies.json")
    if currency_families.is_file():
        catalog["currencyFamilies"] = json.loads(currency_families.read_text(encoding="utf-8"))
    return catalog


def _require(condition: object, message: str) -> None:
    if not condition:
        raise ValueError(message)


def _is_label(value: object) -> bool:
    return isinstance(value, str) and bool(value.strip())


def _is_filter_text(value: object) -> bool:
    return (
        isinstance(value, str) and bool(value.strip()) and UNSAFE_FILTER_TEXT.search(value) is None
    )


def _is_integer(value: Any, minimum: int, maximum: int) -> bool:
    whole_number = type(value) is int or (type(value) is float and value.is_integer())
    return whole_number and minimum <= value <= maximum


def _validate_style(style: Any, name: str) -> None:
    _require(isinstance(style, dict), f"Style {name} must be an object.")
    _require(
        _is_integer(style.get("fontSize"), 1, 45), f"Style {name} needs a fontSize from 1 to 45."
    )
    for field in ("text", "background", "border"):
        color = style.get(field)
        _require(
            isinstance(color, str) and HEX_COLOR.fullmatch(color),
            f"Style {name}.{field} needs #RRGGBB or #RRGGBBAA.",
        )
    if "sound" in style:
        sound = style["sound"]
        _require(
            isinstance(sound, dict)
            and _is_integer(sound.get("id"), 1, 16)
            and _is_integer(sound.get("volume"), 0, 300),
            f"Style {name} needs a sound ID from 1 to 16 and a volume from 0 to 300.",
        )
    if "icon" in style:
        icon = style["icon"]
        _require(
            isinstance(icon, dict)
            and _is_integer(icon.get("size"), 0, 2)
            and icon.get("color") in COLORS
            and icon.get("shape") in SHAPES,
            f"Style {name} has an unsupported minimap icon.",
        )
    if "beam" in style:
        beam = style["beam"]
        _require(
            isinstance(beam, dict)
            and beam.get("color") in COLORS
            and isinstance(beam.get("temporary", False), bool),
            f"Style {name} has an unsupported beam.",
        )


def _validate_condition(condition: Any, rule_id: str) -> None:
    _require(
        isinstance(condition, list) and len(condition) == 3,
        f"Condition in {rule_id} must have the form [field, operator, value].",
    )
    field, op, value = condition
    _require(
        isinstance(field, str) and isinstance(op, str) and op in COMPARISONS,
        f"Condition in {rule_id} has an unsupported field or operator.",
    )
    if field in TEXT_FIELDS:
        _require(op in ("=", "==", "!="), f"{rule_id}: {field} supports =, == and !=.")
        if isinstance(value, dict):
            _require(
                value.get("ref") in BUILD_FILTER_REFERENCES and "offset" not in value,
                f"{rule_id}: unsupported reference for {field}.",
            )
        else:
            names = value if isinstance(value, list) else [value]
            _require(
                bool(names) and all(_is_filter_text(name) for name in names),
                f"{rule_id}: {field} needs valid item or class names.",
            )
    elif field in NUMBER_FIELDS:
        if isinstance(value, dict):
            _require(
                value.get("ref") == "mapTier" and _is_integer(value.get("offset", 0), -15, 15),
                f"{rule_id}: numeric conditions support mapTier with an integer offset.",
            )
        else:
            _require(
                _is_integer(value, 0, 9999), f"{rule_id}: {field} needs a non-negative integer."
            )
    elif field == "Rarity":
        _require(isinstance(value, str) and value in RARITY_RANK, f"{rule_id}: unknown rarity.")
    elif field in BOOLEAN_FIELDS:
        _require(
            op in ("=", "==") and isinstance(value, bool), f"{rule_id}: {field} needs a boolean."
        )
    else:
        raise ValueError(f"{rule_id}: field {field} is unsupported.")


def _validate_options(data: dict[str, Any], options: Any) -> None:
    _require(isinstance(options, dict), "Filter options must be an object.")
    _require(options.get("profile") in PROFILES, "Choose either the start or maps profile.")
    for key, section in (("theme", "themes"), ("build", "builds")):
        value = options.get(key)
        _require(isinstance(value, str) and value in data[section], f"Unknown {key}.")
    _require(_is_integer(options.get("mapTier"), 1, 15), "Choose a map tier from 1 to 15.")
    _require(isinstance(options.get("audio"), bool), "The audio option must be a boolean.")


def _validate_rule(
    rule: Any, index: int, data: dict[str, Any], identifiers: set[str], style_ids: set[str]
) -> None:
    _require(
        isinstance(rule, dict) and _is_filter_text(rule.get("id")) and _is_label(rule.get("label")),
        f"Rule {index + 1} needs an id and label.",
    )
    rule_id = rule["id"]
    _require(rule_id not in identifiers, f"Rule {rule_id} is duplicated.")
    identifiers.add(rule_id)
    action = rule.get("action")
    conditions = rule.get("conditions")
    _require(action in ("Show", "Hide"), f"{rule_id}: action must be Show or Hide.")
    _require(isinstance(conditions, list), f"{rule_id}: conditions must be an array.")
    for name, allowed in (("profiles", PROFILES), ("builds", data["builds"])):
        if name in rule:
            values = rule[name]
            _require(
                isinstance(values, list)
                and bool(values)
                and all(isinstance(value, str) and value in allowed for value in values),
                f"{rule_id}: unknown {name}.",
            )
    if "style" in rule:
        _require(
            action == "Show" and _is_filter_text(rule["style"]),
            f"{rule_id}: only Show can use a style.",
        )
        style_ids.add(rule["style"])
    for condition in conditions:
        _validate_condition(condition, rule_id)
    if index == len(data["rules"]) - 1:
        _require(
            action == "Show" and not conditions and "profiles" not in rule and "builds" not in rule,
            "The final rule must be an unconditional Show so unknown drops remain visible.",
        )
    else:
        _require(bool(conditions), f"{rule_id}: only the final rule can be unconditional.")


def _validate_scenarios(scenarios: dict[str, Any]) -> None:
    for scenario_id, scenario in scenarios.items():
        _require(
            isinstance(scenario, dict)
            and _is_label(scenario.get("label"))
            and _is_integer(scenario.get("areaLevel"), 1, 100)
            and isinstance(scenario.get("items"), list),
            f"Scenario {scenario_id} needs a label, areaLevel and items.",
        )
        _require(
            isinstance(scenario.get("compareFootprints", False), bool),
            f"Scenario {scenario_id}: compareFootprints must be a boolean.",
        )
        for item in scenario["items"]:
            _require(
                isinstance(item, dict)
                and all(_is_label(item.get(key)) for key in ("name", *TEXT_FIELDS)),
                f"Every item in {scenario_id} needs a name, Class and BaseType.",
            )
            for field, maximum in (("Width", 6), ("Height", 5)):
                _require(
                    field not in item or _is_integer(item[field], 1, maximum),
                    f"Scenario {scenario_id}: {field} must be an integer from 1 to {maximum}.",
                )


def _validate_currency_families(families: Any) -> None:
    _require(isinstance(families, dict), "currencyFamilies must be an object.")
    for family_id, family in families.items():
        _require(
            isinstance(family, dict)
            and _is_label(family.get("label"))
            and isinstance(family.get("tiers"), list)
            and len(family["tiers"]) == 3,
            f"Currency family {family_id} needs a label and three tiers.",
        )
        tiers = family["tiers"]
        _require(
            all(
                isinstance(tier, dict)
                and _is_label(tier.get("label"))
                and _is_filter_text(tier.get("name"))
                for tier in tiers
            ),
            f"Every tier in {family_id} needs a label and a valid currency name.",
        )
        _require(
            len({tier["name"] for tier in tiers}) == 3,
            f"Currency family {family_id} contains a duplicate currency name.",
        )


def validate_data(data: Any) -> None:
    """Reject malformed rule data before compiling or publishing a candidate configuration."""
    _require(isinstance(data, dict), "The filter configuration must be an object.")
    for key in ("themes", "builds", "scenarios"):
        section = data.get(key)
        _require(
            isinstance(section, dict) and section,
            f"The configuration needs a non-empty {key} section.",
        )
    rules = data.get("rules")
    _require(isinstance(rules, list) and rules, "The configuration needs an ordered rules array.")
    identifiers: set[str] = set()
    style_ids: set[str] = set()
    for index, rule in enumerate(rules):
        _validate_rule(rule, index, data, identifiers, style_ids)
    for theme_id, theme in data["themes"].items():
        _require(
            _is_filter_text(theme_id)
            and isinstance(theme, dict)
            and _is_label(theme.get("label"))
            and isinstance(theme.get("styles"), dict),
            f"Theme {theme_id} needs a label and styles.",
        )
        for name in style_ids:
            _require(name in theme["styles"], f"Theme {theme_id} is missing style {name}.")
        for name, style in theme["styles"].items():
            _validate_style(style, f"{theme_id}.{name}")
    for build_id, build in data["builds"].items():
        _require(
            _is_filter_text(build_id) and isinstance(build, dict) and _is_label(build.get("label")),
            f"Build {build_id} needs a label.",
        )
        for key in BUILD_REFERENCES:
            names = build.get(key)
            _require(
                isinstance(names, list) and all(_is_filter_text(name) for name in names),
                f"{build_id}.{key} must be an array of valid names.",
            )
    _validate_scenarios(data["scenarios"])
    if "currencyFamilies" in data:
        _validate_currency_families(data["currencyFamilies"])
    _validate_options(data, data.get("defaults"))


def _resolve(value: Any, options: dict[str, Any], build: dict[str, Any]) -> Any:
    if not isinstance(value, dict):
        return value
    if value["ref"] == "mapTier":
        return max(0, options["mapTier"] + value.get("offset", 0))
    return build[value["ref"].removeprefix("build.")]


def _rgba(color: str) -> str:
    channels = bytes.fromhex(color.removeprefix("#"))
    if len(channels) == 3:
        channels += b"\xff"
    return " ".join(str(channel) for channel in channels)


def _emit_condition(condition: list[Any]) -> str:
    field, op, value = condition
    if field in BOOLEAN_FIELDS:
        return f"{field} {value}"
    if field in TEXT_FIELDS:
        names = value if isinstance(value, list) else [value]
        labels = " ".join(f'"{name}"' for name in names)
        return f"{field} {op} {labels}"
    if field in NUMBER_FIELDS:
        return f"{field} {op} {int(value)}"
    return f"{field} {op} {value}"


def _emit_style(style: dict[str, Any] | None) -> list[str]:
    if style is None:
        return []
    lines = [
        f"SetFontSize {int(style['fontSize'])}",
        f"SetTextColor {_rgba(style['text'])}",
        f"SetBackgroundColor {_rgba(style['background'])}",
        f"SetBorderColor {_rgba(style['border'])}",
    ]
    if sound := style.get("sound"):
        lines.append(f"PlayAlertSound {int(sound['id'])} {int(sound['volume'])}")
    if icon := style.get("icon"):
        lines.append(f"MinimapIcon {int(icon['size'])} {icon['color']} {icon['shape']}")
    if beam := style.get("beam"):
        suffix = " Temp" if beam.get("temporary") else ""
        lines.append(f"PlayEffect {beam['color']}{suffix}")
    return lines


def _emit_rule(rule: dict[str, Any]) -> str:
    label = re.sub(r"[\r\n]+", " ", rule["label"]).strip()
    body = [_emit_condition(condition) for condition in rule["conditions"]]
    body.extend(_emit_style(rule["resolvedStyle"]))
    return "\n".join(
        [f"# {rule['id']} | {label}", rule["action"], *(f"    {line}" for line in body)]
    )


def compile_filter(data: dict[str, Any], overrides: dict[str, Any] | None = None) -> dict[str, Any]:
    """Resolve modes, build references and palette styles into filter text and preview rules."""
    validate_data(data)
    _require(
        overrides is None or isinstance(overrides, dict), "Filter overrides must be an object."
    )
    options = {**data["defaults"], **(overrides or {})}
    _validate_options(data, options)
    build = data["builds"][options["build"]]
    theme = data["themes"][options["theme"]]
    rules = []
    for rule in data["rules"]:
        if "profiles" in rule and options["profile"] not in rule["profiles"]:
            continue
        if "builds" in rule and options["build"] not in rule["builds"]:
            continue
        conditions = [
            [field, op, _resolve(value, options, build)] for field, op, value in rule["conditions"]
        ]
        if any(isinstance(value, list) and not value for _, _, value in conditions):
            continue
        style = theme["styles"][rule["style"]].copy() if "style" in rule else None
        if style and not options["audio"]:
            style.pop("sound", None)
        rules.append({**rule, "conditions": conditions, "resolvedStyle": style})
    waystone_policy = (
        f"Waystone tier: {int(options['mapTier'])}"
        if options["profile"] == "maps"
        else "Waystones: area-based progression"
    )
    header = (
        "# PoE 2 Companion | Conquerors of Wraeclast | Review build\n"
        f"# Profile: {options['profile']} | Theme: {options['theme']} | Build: {options['build']}"
        f" | {waystone_policy}\n"
        "# Generated from config/. The game uses the first matching rule."
    )
    blocks = "\n\n".join(_emit_rule(rule) for rule in rules)
    return {"options": options, "rules": rules, "text": f"{header}\n\n{blocks}\n"}


def _matches(condition: list[Any], item: dict[str, Any]) -> bool:
    field, op, value = condition
    actual = item.get(field)
    if field in TEXT_FIELDS:
        if not isinstance(actual, str):
            return False
        names = value if isinstance(value, list) else [value]
        text = actual.lower()
        if op == "=":
            return any(name.lower() in text for name in names)
        same = any(name.lower() == text for name in names)
        return not same if op == "!=" else same
    if field == "Rarity":
        rarity = "Normal" if actual is None else actual
        return (
            isinstance(rarity, str)
            and rarity in RARITY_RANK
            and COMPARISONS[op](RARITY_RANK[rarity], RARITY_RANK[value])
        )
    if field in BOOLEAN_FIELDS:
        return (False if actual is None else actual) is value
    actual = NUMBER_DEFAULTS.get(field) if actual is None else actual
    is_number = type(actual) is int or (type(actual) is float and math.isfinite(actual))
    return is_number and COMPARISONS[op](actual, value)


def evaluate(rules: list[dict[str, Any]], item: dict[str, Any]) -> dict[str, Any]:
    """Return the result of the first compiled rule matching an item."""
    for rule in rules:
        if all(_matches(condition, item) for condition in rule["conditions"]):
            return {
                "rule": rule,
                "style": rule["resolvedStyle"],
                "visible": rule["action"] == "Show",
            }
    return {"rule": None, "style": None, "visible": True}
