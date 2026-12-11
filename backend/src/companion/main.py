import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from importlib.resources import files

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.openapi.docs import get_swagger_ui_html
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.gzip import GZipMiddleware
from starlette.responses import HTMLResponse
from starlette.staticfiles import StaticFiles

from .db import connect
from .economy import router as economy_router
from .examples import PREVIEW_SAMPLE
from .filters import router as filter_router
from .models import Health, ProblemDetails
from .presets import router as preset_router
from .problems import (
    ApiProblem,
    api_problem_handler,
    http_problem_handler,
    validation_problem_handler,
)

TAGS = [
    {"name": "Catalog", "description": "Versioned filter data and portable configuration."},
    {"name": "Filters", "description": "Rule evaluation and downloadable PoE 2 filters."},
    {"name": "Presets", "description": "Named filter configurations stored in PostgreSQL."},
    {"name": "Economy", "description": "Modifier guidance and rule-based item checks."},
    {"name": "Infrastructure", "description": "Service liveness."},
]


def create_app(database_url: str | None = None) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        url = database_url or os.getenv("DATABASE_URL")
        engine = connect(url) if url else None
        app.state.database_engine = engine
        try:
            yield
        finally:
            if engine is not None:
                engine.dispose()

    app = FastAPI(
        title="PoE 2 Companion API",
        version="0.1.0",
        description=(
            "Compile and inspect item filters for Path of Exile 2. Start with the catalog, "
            "preview rules against a scenario, then download a .filter file or save a preset. "
            "Use the modifier guide to review copied items for trade."
        ),
        openapi_tags=TAGS,
        docs_url=None,
        swagger_ui_oauth2_redirect_url=None,
        lifespan=lifespan,
    )
    app.add_middleware(GZipMiddleware, minimum_size=1024, compresslevel=5)
    app.mount(
        "/docs/assets",
        StaticFiles(directory=str(files("fastapi_swagger.resources"))),
        name="swagger-assets",
    )
    app.include_router(filter_router)
    app.include_router(preset_router)
    app.include_router(economy_router)
    app.add_exception_handler(ApiProblem, api_problem_handler)
    app.add_exception_handler(RequestValidationError, validation_problem_handler)
    app.add_exception_handler(StarletteHTTPException, http_problem_handler)

    @app.get("/docs", include_in_schema=False)
    def swagger_ui(request: Request) -> HTMLResponse:
        return get_swagger_ui_html(
            openapi_url=request.url_for("openapi").path,
            title=f"{app.title} - Swagger UI",
            swagger_js_url=request.url_for("swagger-assets", path="swagger-ui-bundle.js").path,
            swagger_css_url=request.url_for("swagger-assets", path="swagger-ui.css").path,
            swagger_favicon_url=request.url_for("swagger-assets", path="favicon-32x32.png").path,
            swagger_ui_parameters={
                "displayOperationId": True,
                "displayRequestDuration": True,
                "validatorUrl": None,
            },
        )

    @app.get(
        "/healthz",
        tags=["Infrastructure"],
        summary="Check service liveness",
        description="Reports whether the API process can answer requests.",
        operation_id="healthCheck",
        response_model=Health,
        responses={
            200: {
                "description": "API is running",
                "content": {"application/json": {"example": {"status": "ok"}}},
            }
        },
    )
    def health_check() -> Health:
        return Health(status="ok")

    generate_openapi = app.openapi

    def openapi_with_problems() -> dict:
        document = generate_openapi()
        schemas = document.setdefault("components", {}).setdefault("schemas", {})
        problem_schema = ProblemDetails.model_json_schema(
            ref_template="#/components/schemas/{model}"
        )
        schemas.update(problem_schema.pop("$defs", {}))
        schemas["ProblemDetails"] = problem_schema
        # FastAPI drops null fields when encoding OpenAPI examples. Preserve required nulls.
        response = document["paths"]["/api/v1/filters/preview"]["post"]["responses"]["200"]
        response["content"]["application/json"]["example"] = PREVIEW_SAMPLE
        return document

    app.openapi = openapi_with_problems
    return app


app = create_app()
