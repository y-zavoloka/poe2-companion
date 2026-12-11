from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt, StringConstraints
from pydantic.alias_generators import to_camel

Identifier = Annotated[str, StringConstraints(min_length=1, max_length=128)]
Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
HexColor = Annotated[str, StringConstraints(pattern=r"^#[a-fA-F0-9]{6}([a-fA-F0-9]{2})?$")]
Profile = Literal["start", "maps"]
Rarity = Literal["Normal", "Magic", "Rare", "Unique"]
Action = Literal["Show", "Hide"]
AreaLevel = Annotated[int, Field(strict=True, ge=1, le=100)]
MapTier = Annotated[int, Field(strict=True, ge=1, le=15)]
ItemNumber = Annotated[int, Field(strict=True, ge=0, le=9999)]
ConditionField = Literal[
    "Class",
    "BaseType",
    "Identified",
    "Corrupted",
    "Mirrored",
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
    "Rarity",
]
Operator = Literal["=", "==", "!=", ">", ">=", "<", "<="]
FilterColor = Literal[
    "Red", "Green", "Blue", "Brown", "White", "Yellow", "Cyan", "Grey", "Orange", "Pink", "Purple"
]
MinimapShape = Literal[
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
]
FilterValue = StrictInt | StrictBool | str | list[str]
type CompiledCondition = tuple[ConditionField, Operator, FilterValue]


class ApiModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, validate_by_name=True, extra="forbid")


class PortableModel(ApiModel):
    model_config = ConfigDict(extra="allow")


class FilterOptionsPatch(ApiModel):
    """Settings overrides. Omitted values inherit the catalog defaults."""

    profile: Profile | None = Field(default=None, description="Campaign or endgame profile.")
    theme: Identifier | None = Field(
        default=None, description="Palette identifier from the catalog."
    )
    build: Identifier | None = Field(default=None, description="Build identifier from the catalog.")
    map_tier: MapTier | None = Field(default=None, description="Target Waystone tier in maps mode.")
    audio: StrictBool | None = Field(default=None, description="Include in-game sound effects.")


class FilterOptions(ApiModel):
    """Complete settings used by the filter compiler."""

    profile: Profile = Field(description="Campaign or endgame profile.")
    theme: Identifier = Field(description="Palette identifier from the catalog.")
    build: Identifier = Field(description="Build identifier from the catalog.")
    map_tier: MapTier = Field(description="Target Waystone tier in maps mode.")
    audio: StrictBool = Field(description="Include in-game sound effects.")


class Sound(ApiModel):
    id: Annotated[int, Field(strict=True, ge=1, le=16, description="Built-in PoE 2 alert sound.")]
    volume: Annotated[int, Field(strict=True, ge=0, le=300)]


class MinimapIcon(ApiModel):
    size: Annotated[int, Field(strict=True, ge=0, le=2)]
    color: FilterColor
    shape: MinimapShape


class Beam(ApiModel):
    color: FilterColor
    temporary: StrictBool | None = None


class FilterStyle(PortableModel):
    """Resolved in-game label colors, text size, and optional effects."""

    font_size: Annotated[int, Field(strict=True, ge=1, le=45)]
    text: HexColor
    background: HexColor
    border: HexColor
    sound: Sound | None = None
    icon: MinimapIcon | None = None
    beam: Beam | None = None


class FilterTheme(PortableModel):
    label: Label
    styles: dict[Identifier, FilterStyle]


class BuildProfile(PortableModel):
    label: Label
    weapon_classes: list[str]
    gear_classes: list[str]
    focus_bases: list[str]


class ConditionReference(ApiModel):
    """Value derived from the selected build or target Waystone tier."""

    ref: Literal["mapTier", "build.weaponClasses", "build.gearClasses", "build.focusBases"]
    offset: Annotated[int, Field(strict=True, ge=-15, le=15)] | None = None


type RuleCondition = tuple[ConditionField, Operator, FilterValue | ConditionReference]


class RuleTemplate(PortableModel):
    id: Identifier
    label: Label
    action: Action
    conditions: list[RuleCondition]
    profiles: list[Profile] | None = None
    builds: list[Identifier] | None = None
    style: Identifier | None = Field(default=None, description="Palette style key for Show rules.")


class CompiledRule(PortableModel):
    """Rule with filter options resolved. Its position is its precedence."""

    id: Identifier
    label: Label
    action: Action
    conditions: list[CompiledCondition]
    profiles: list[Profile] | None = None
    builds: list[Identifier] | None = None
    style: Identifier | None = None
    resolved_style: FilterStyle | None


class LootItem(PortableModel):
    """Item properties named as they appear in the Path of Exile 2 filter language."""

    name: Label = Field(description="Display label in the preview.")
    item_class: Label = Field(alias="Class", description="Exact in-game item class.")
    base_type: Label = Field(alias="BaseType", description="Exact in-game base type.")
    rarity: Rarity | None = Field(default=None, alias="Rarity")
    area_level: AreaLevel | None = Field(default=None, alias="AreaLevel")
    item_level: ItemNumber | None = Field(default=None, alias="ItemLevel")
    width: Annotated[int, Field(strict=True, ge=1, le=6)] | None = Field(
        default=None, alias="Width"
    )
    height: Annotated[int, Field(strict=True, ge=1, le=5)] | None = Field(
        default=None, alias="Height"
    )
    identified: StrictBool | None = Field(default=None, alias="Identified")
    corrupted: StrictBool | None = Field(default=None, alias="Corrupted")
    mirrored: StrictBool | None = Field(default=None, alias="Mirrored")
    gem_level: ItemNumber | None = Field(default=None, alias="GemLevel")
    waystone_tier: ItemNumber | None = Field(default=None, alias="WaystoneTier")
    stack_size: ItemNumber | None = Field(default=None, alias="StackSize")
    sockets: ItemNumber | None = Field(default=None, alias="Sockets")
    quality: ItemNumber | None = Field(default=None, alias="Quality")
    unidentified_item_tier: ItemNumber | None = Field(default=None, alias="UnidentifiedItemTier")
    note: str | None = None


class Scenario(PortableModel):
    label: Label
    area_level: AreaLevel
    compare_footprints: StrictBool | None = None
    items: list[LootItem]


class CurrencyTier(PortableModel):
    label: Label
    name: Label


class CurrencyFamily(PortableModel):
    label: Label
    tiers: tuple[CurrencyTier, CurrencyTier, CurrencyTier]


class Catalog(PortableModel):
    """Portable configuration compatible with the archived filter preview JSON export."""

    defaults: FilterOptions
    builds: dict[Identifier, BuildProfile] = Field(min_length=1)
    themes: dict[Identifier, FilterTheme] = Field(min_length=1)
    rules: list[RuleTemplate] = Field(min_length=1)
    scenarios: dict[Identifier, Scenario] = Field(min_length=1)
    currency_families: dict[Identifier, CurrencyFamily] | None = None


class CompileRequest(ApiModel):
    """Compile the built-in catalog or a supplied portable configuration."""

    options: FilterOptionsPatch | None = None
    catalog: Catalog | None = Field(
        default=None, description="Portable configuration. Omit to use the built-in data."
    )


class PreviewRequest(CompileRequest):
    scenario_id: Identifier | None = Field(
        default=None, description="Scenario key from the catalog."
    )
    area_level: AreaLevel | None = Field(
        default=None, description="Override the selected scenario's area level."
    )
    custom_items: list[LootItem] = Field(default_factory=list, max_length=100)


class ScenarioPreview(ApiModel):
    id: Identifier
    label: Label
    area_level: AreaLevel
    compare_footprints: StrictBool


class ItemPreview(ApiModel):
    item: LootItem
    rule_id: Identifier | None
    style: FilterStyle | None
    visible: StrictBool
    source: Literal["scenario", "custom", "currency"]


class CurrencyTierPreview(CurrencyTier):
    result: ItemPreview


class CurrencyFamilyPreview(ApiModel):
    id: Identifier
    label: Label
    tiers: list[CurrencyTierPreview]


class PreviewResponse(ApiModel):
    options: FilterOptions
    scenario: ScenarioPreview
    items: list[ItemPreview]
    currency_families: list[CurrencyFamilyPreview]
    rules: list[CompiledRule]
    filter_text: str = Field(description="Complete UTF-8 filter text using LF line terminators.")


class PresetCreate(ApiModel):
    name: Title
    options: FilterOptions
    catalog: Catalog | None = None


class SavedPreset(PresetCreate):
    id: UUID
    created_at: datetime = Field(description="UTC time at which the preset was stored.")


class Health(ApiModel):
    status: Literal["ok"]


class ValidationIssue(ApiModel):
    location: list[str | int]
    message: str
    code: str


class ProblemDetails(ApiModel):
    """A machine-readable RFC 9457 HTTP problem with optional field-level issues."""

    type: str = Field(description="URI identifying the problem type.")
    title: str = Field(description="Brief summary of the problem type.")
    status: int = Field(ge=400, le=599, description="HTTP status code.")
    detail: str = Field(description="Explanation specific to this request.")
    errors: list[ValidationIssue] | None = Field(
        default=None, description="Validation locations, messages, and machine-readable codes."
    )
