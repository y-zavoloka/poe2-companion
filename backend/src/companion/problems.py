from http import HTTPStatus
from typing import Any

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.responses import JSONResponse

from .models import ProblemDetails, ValidationIssue

MEDIA_TYPE = "application/problem+json"
SCHEMA_REFERENCE = {"$ref": "#/components/schemas/ProblemDetails"}


class ApiProblem(Exception):
    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status = status
        self.detail = detail


def _title(status: int) -> str:
    try:
        return HTTPStatus(status).phrase
    except ValueError:
        return "HTTP error"


def response(
    status: int,
    detail: str,
    *,
    issues: list[ValidationIssue] | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    problem = ProblemDetails(
        type="about:blank", title=_title(status), status=status, detail=detail, errors=issues
    )
    return JSONResponse(
        problem.model_dump(mode="json", by_alias=True, exclude_none=True),
        status_code=status,
        media_type=MEDIA_TYPE,
        headers=headers,
    )


async def api_problem_handler(request: Request, exc: ApiProblem) -> JSONResponse:
    return response(exc.status, exc.detail)


async def validation_problem_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    issues = [
        ValidationIssue(location=list(error["loc"]), message=error["msg"], code=error["type"])
        for error in exc.errors()
    ]
    return response(422, "Check the highlighted request fields.", issues=issues)


async def http_problem_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    return response(exc.status_code, str(exc.detail), headers=exc.headers)


def documented(*errors: tuple[int, str, str]) -> dict[int, dict[str, Any]]:
    return {
        status: {
            "description": description,
            "content": {
                MEDIA_TYPE: {
                    "schema": SCHEMA_REFERENCE,
                    "example": {
                        "type": "about:blank",
                        "title": _title(status),
                        "status": status,
                        "detail": example,
                    },
                }
            },
        }
        for status, description, example in errors
    }


INVALID_INPUT = (
    422,
    "Malformed input, an unknown option, or an invalid portable catalog.",
    "Unknown theme.",
)
DATABASE_UNAVAILABLE = (
    503,
    "Preset storage is unavailable.",
    "Preset storage is unavailable. Try again when PostgreSQL is reachable.",
)
PRESET_NOT_FOUND = (404, "No preset exists for this identifier.", "Preset not found.")
