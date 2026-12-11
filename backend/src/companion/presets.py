import logging
from collections.abc import Iterator
from datetime import UTC
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Body, Depends, Path, Query, Request
from sqlalchemy import delete, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from starlette.responses import Response

from .db import Preset
from .examples import SAMPLE_PRESET, SAMPLE_PRESET_REQUEST
from .filter_engine import compile_filter
from .filters import effective_catalog
from .models import PresetCreate, SavedPreset
from .problems import DATABASE_UNAVAILABLE, INVALID_INPUT, PRESET_NOT_FOUND, ApiProblem, documented

router = APIRouter(prefix="/api/v1/presets", tags=["Presets"])
logger = logging.getLogger(__name__)


def database_session(request: Request) -> Iterator[Session]:
    engine = request.app.state.database_engine
    if engine is None:
        raise ApiProblem(503, "Set DATABASE_URL to use preset storage.")
    with Session(engine, expire_on_commit=False) as session:
        try:
            yield session
        except SQLAlchemyError as exc:
            logger.exception("Preset storage operation failed")
            raise ApiProblem(503, DATABASE_UNAVAILABLE[2]) from exc


DatabaseSession = Annotated[Session, Depends(database_session, scope="function")]
PresetId = Annotated[
    UUID, Path(description="Unique identifier returned when the preset was created.")
]


def saved_preset(preset: Preset) -> SavedPreset:
    return SavedPreset(
        id=preset.id,
        name=preset.name,
        options=preset.options,
        catalog=preset.catalog,
        created_at=preset.created_at.astimezone(UTC),
    )


@router.get(
    "",
    summary="List saved filter presets",
    description="Returns saved presets in descending creation order. Use limit and offset to page.",
    operation_id="listPresets",
    response_model=list[SavedPreset],
    response_model_exclude_unset=True,
    responses={
        200: {
            "description": "Page of saved presets",
            "content": {"application/json": {"example": [SAMPLE_PRESET]}},
        },
        **documented(INVALID_INPUT, DATABASE_UNAVAILABLE),
    },
)
def list_presets(
    session: DatabaseSession,
    limit: Annotated[int, Query(ge=1, le=100, description="Maximum entries to return.")] = 25,
    offset: Annotated[int, Query(ge=0, description="Number of preceding entries to skip.")] = 0,
) -> list[SavedPreset]:
    statement = (
        select(Preset)
        .order_by(Preset.created_at.desc(), Preset.id.desc())
        .limit(limit)
        .offset(offset)
    )
    return [saved_preset(preset) for preset in session.scalars(statement)]


@router.post(
    "",
    summary="Save a filter preset",
    description=(
        "Stores complete filter settings and an optional portable catalog in PostgreSQL. "
        "The compiler validates the selected settings before the preset is stored."
    ),
    operation_id="createPreset",
    status_code=201,
    response_model=SavedPreset,
    response_model_exclude_unset=True,
    responses={
        201: {
            "description": "Persisted preset with its identifier",
            "content": {"application/json": {"example": SAMPLE_PRESET}},
        },
        **documented(INVALID_INPUT, DATABASE_UNAVAILABLE),
    },
)
def create_preset(
    request: Annotated[
        PresetCreate,
        Body(
            openapi_examples={
                "leagueStart": {
                    "summary": "Save league-start settings",
                    "value": SAMPLE_PRESET_REQUEST,
                }
            }
        ),
    ],
    session: DatabaseSession,
) -> SavedPreset:
    options = request.options.model_dump(by_alias=True)
    catalog = effective_catalog(request.catalog)
    try:
        compile_filter(catalog, options)
    except ValueError as exc:
        raise ApiProblem(422, str(exc)) from exc

    preset = Preset(
        name=request.name, options=options, catalog=catalog if request.catalog is not None else None
    )
    session.add(preset)
    session.flush()
    result = saved_preset(preset)
    session.commit()
    return result


@router.delete(
    "/{preset_id}",
    summary="Delete a saved preset",
    description="Removes the saved configuration identified by its preset ID.",
    operation_id="deletePreset",
    status_code=204,
    response_class=Response,
    responses={
        204: {"description": "Preset deleted"},
        **documented(PRESET_NOT_FOUND, INVALID_INPUT, DATABASE_UNAVAILABLE),
    },
)
def delete_preset(preset_id: PresetId, session: DatabaseSession) -> Response:
    removed = session.execute(
        delete(Preset).where(Preset.id == preset_id).returning(Preset.id)
    ).scalar_one_or_none()
    if removed is None:
        raise ApiProblem(404, "Preset not found.")
    session.commit()
    return Response(status_code=204)
