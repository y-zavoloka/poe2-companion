from typing import Any

from .filter_engine import compile_filter, load_catalog
from .models import Catalog, FilterOptions, FilterOptionsPatch

BUILT_IN_CATALOG = load_catalog()


def compile_catalog(
    catalog: Catalog | None, options: FilterOptions | FilterOptionsPatch | None
) -> tuple[dict[str, Any], dict[str, Any]]:
    data = (
        BUILT_IN_CATALOG
        if catalog is None
        else catalog.model_dump(mode="json", by_alias=True, exclude_none=True)
    )
    overrides = (
        options.model_dump(by_alias=True, exclude_none=True) if options is not None else None
    )
    return data, compile_filter(data, overrides)
