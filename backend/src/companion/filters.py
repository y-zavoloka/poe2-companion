import re
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Body
from starlette.responses import PlainTextResponse

from .examples import COMPILED_SAMPLE, PREVIEW_SAMPLE, SAMPLE_CATALOG
from .filter_engine import compile_filter, evaluate, load_catalog
from .models import Catalog, CompileRequest, PreviewRequest, PreviewResponse
from .problems import INVALID_INPUT, ApiProblem, documented

router = APIRouter(prefix="/api/v1")
BUILT_IN_CATALOG = load_catalog()


def effective_catalog(catalog: Catalog | None) -> dict[str, Any]:
    if catalog is None:
        return BUILT_IN_CATALOG
    return catalog.model_dump(mode="json", by_alias=True, exclude_none=True)


def compile_request(request: CompileRequest) -> tuple[dict[str, Any], dict[str, Any]]:
    catalog = effective_catalog(request.catalog)
    overrides = (
        request.options.model_dump(by_alias=True, exclude_none=True) if request.options else {}
    )
    try:
        return catalog, compile_filter(catalog, overrides)
    except ValueError as exc:
        raise ApiProblem(422, str(exc)) from exc


def item_preview(
    item: dict[str, Any],
    area_level: int,
    rules: list[dict[str, Any]],
    source: Literal["scenario", "custom", "currency"],
) -> dict[str, Any]:
    contextual_item = {
        **item,
        "AreaLevel": area_level,
        "ItemLevel": item.get("ItemLevel", area_level),
    }
    result = evaluate(rules, contextual_item)
    rule = result["rule"]
    return {
        "item": contextual_item,
        "ruleId": rule["id"] if rule else None,
        "style": result["style"],
        "visible": result["visible"],
        "source": source,
    }


def currency_previews(
    catalog: dict[str, Any], area_level: int, rules: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    families = catalog.get("currencyFamilies", BUILT_IN_CATALOG.get("currencyFamilies", {}))
    return [
        {
            "id": family_id,
            "label": family["label"],
            "tiers": [
                {
                    **tier,
                    "result": item_preview(
                        {
                            "name": tier["name"],
                            "Class": "Stackable Currency",
                            "BaseType": tier["name"],
                            "Rarity": "Normal",
                        },
                        area_level,
                        rules,
                        "currency",
                    ),
                }
                for tier in family["tiers"]
            ],
        }
        for family_id, family in families.items()
    ]


@router.get(
    "/catalog",
    tags=["Catalog"],
    summary="Get the built-in filter catalog",
    description=(
        "Returns the defaults, ordered rules, builds, palettes, scenarios, and currency families. "
        "Store this JSON to keep a portable copy of the configuration."
    ),
    operation_id="getCatalog",
    response_model=Catalog,
    response_model_exclude_unset=True,
    responses={
        200: {
            "description": "Built-in catalog",
            "content": {"application/json": {"example": SAMPLE_CATALOG}},
        }
    },
)
def get_catalog() -> dict[str, Any]:
    return BUILT_IN_CATALOG


@router.post(
    "/filters/preview",
    tags=["Filters"],
    summary="Preview compiled rules against items",
    description=(
        "Resolves filter options and evaluates the selected scenario, custom items, and currency "
        "families using the same ordered rules as the downloaded filter. The first matching rule "
        "sets visibility and style for each item."
    ),
    operation_id="previewFilter",
    response_model=PreviewResponse,
    response_model_exclude_unset=True,
    responses={
        200: {
            "description": "Filter output, rules, and item matches",
            "content": {"application/json": {"example": PREVIEW_SAMPLE}},
        },
        **documented(INVALID_INPUT),
    },
)
def preview_filter(
    request: Annotated[
        PreviewRequest,
        Body(
            openapi_examples={
                "builtIn": {
                    "summary": "Preview a built-in scenario with a custom drop",
                    "value": {
                        "options": {"profile": "maps", "mapTier": 15, "audio": False},
                        "scenarioId": "highlights",
                        "customItems": [
                            {
                                "name": "Divine Orb",
                                "Class": "Stackable Currency",
                                "BaseType": "Divine Orb",
                            }
                        ],
                    },
                },
                "portable": {
                    "summary": "Preview a portable catalog",
                    "value": {"catalog": SAMPLE_CATALOG, "scenarioId": "currency"},
                },
            }
        ),
    ],
) -> dict[str, Any]:
    catalog, compiled = compile_request(request)
    scenario_id = request.scenario_id or next(iter(catalog["scenarios"]))
    scenario = catalog["scenarios"].get(scenario_id)
    if scenario is None:
        raise ApiProblem(422, "Unknown scenario.")
    area_level = request.area_level or scenario["areaLevel"]
    rules = compiled["rules"]
    items = [item_preview(item, area_level, rules, "scenario") for item in scenario["items"]]
    items.extend(
        item_preview(item.model_dump(by_alias=True, exclude_none=True), area_level, rules, "custom")
        for item in request.custom_items
    )
    return {
        "options": compiled["options"],
        "scenario": {
            "id": scenario_id,
            "label": scenario["label"],
            "areaLevel": area_level,
            "compareFootprints": scenario.get("compareFootprints", False),
        },
        "items": items,
        "currencyFamilies": currency_previews(catalog, area_level, rules),
        "rules": rules,
        "filterText": compiled["text"],
    }


@router.post(
    "/filters/compile",
    tags=["Filters"],
    summary="Compile a downloadable loot filter",
    description=(
        "Returns plain UTF-8 filter text in a .filter attachment. "
        "Save the file in the Path of Exile 2 client filter directory."
    ),
    operation_id="compileFilter",
    response_class=PlainTextResponse,
    responses={
        200: {
            "description": "Compiled Path of Exile 2 item filter",
            "headers": {
                "Content-Disposition": {
                    "description": "Attachment disposition and UTF-8-safe suggested filename.",
                    "schema": {"type": "string"},
                    "example": 'attachment; filename="poe2-start-generic-green.filter"',
                }
            },
            "content": {"text/plain": {"example": COMPILED_SAMPLE["text"]}},
        },
        **documented(INVALID_INPUT),
    },
)
def download_filter(
    request: Annotated[
        CompileRequest,
        Body(
            openapi_examples={
                "maps": {
                    "summary": "Compile a quiet T15 filter",
                    "value": {"options": {"profile": "maps", "mapTier": 15, "audio": False}},
                }
            }
        ),
    ],
) -> PlainTextResponse:
    _, compiled = compile_request(request)
    options = compiled["options"]
    filename = re.sub(
        r"[^a-zA-Z0-9_-]", "-", f"poe2-{options['profile']}-{options['build']}-{options['theme']}"
    )
    return PlainTextResponse(
        compiled["text"],
        headers={"Content-Disposition": f'attachment; filename="{filename}.filter"'},
    )
