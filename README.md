# PoE 2 Companion

[![CI](https://github.com/y-zavoloka/poe2-companion/actions/workflows/ci.yml/badge.svg)](https://github.com/y-zavoloka/poe2-companion/actions/workflows/ci.yml)
[![API coverage](https://raw.githubusercontent.com/y-zavoloka/poe2-companion/coverage-badges/api.svg)](https://github.com/y-zavoloka/poe2-companion/actions/workflows/ci.yml)
[![Web coverage](https://raw.githubusercontent.com/y-zavoloka/poe2-companion/coverage-badges/web.svg)](https://github.com/y-zavoloka/poe2-companion/actions/workflows/ci.yml)

PoE 2 Companion is a loot-filter workbench for Path of Exile 2. Pick a progression profile, inspect why each sample drop is shown or hidden, and download a `.filter` file for the game. The [loot evaluation guide](docs/loot/quick-check.md) covers the next decision after picking up an item.

![Loot filter preview with a selected drop and its matching rule](docs/preview.webp)

## What you can do

- Preview campaign and endgame profiles against representative drops, including waystones, currencies, and unidentified rares.
- Inspect the matching rule and its visual treatment, or try a custom item against the same engine that produces the game file.
- Import and export filter configurations and save named presets in PostgreSQL.

## Run locally

Install [mise](https://mise.jdx.dev/getting-started.html) and Docker Compose. From the repository root, run:

```sh
mise trust
mise install --locked
mise run setup
docker compose up -d --wait db
mise run db:migrate
```

Run `mise run dev:api` and `mise run dev:web` in separate terminals. Open [the web app](http://localhost:5173), [Swagger UI](http://localhost:8000/docs), or [the raw OpenAPI document](http://localhost:8000/openapi.json). Swagger UI and its assets are served by the API on the same origin.

On Windows, copy the downloaded `.filter` into `Documents\My Games\Path of Exile 2` and select it under **Item Filter** in the game settings.

You can also generate a filter without starting the web app or database:

```sh
mise exec -- uv --directory backend run --no-sync python -m companion.cli --profile start
```

Use `--config` to compile an exported preview configuration and `--help` to see the available overrides.

## Architecture

| Area | Implementation |
| --- | --- |
| Filter engine | The Python engine evaluates ordered rules and compiles the game format. The CLI, API preview, and download share it. |
| API and storage | FastAPI and Pydantic expose the [OpenAPI contract](backend/openapi.json). PostgreSQL 19, SQLAlchemy, and Alembic handle server presets. Filter preview and compilation can run without a database. |
| Web client | React, TypeScript 7, Vite, Tailwind CSS, and TanStack Query. Orval generates the API client from OpenAPI. The theme uses reference, system, and component tokens. |
| Tooling | Node.js LTS and pnpm for the frontend, uv for Python, and mise for shared local and CI tasks. Ruff, Oxlint, and Oxfmt check source quality. |

## Checks and API changes

With the development database running, `mise run ci` runs Python and web checks, unit and integration tests, contract drift checks, and the production frontend build. PostgreSQL integration tests use the separate `companion_test` database.

CI enforces coverage floors and publishes HTML and JSON reports with each successful run. The API badge combines statement and branch coverage. The web badge reports line coverage, with a separate branch coverage gate.

Run `mise run audit` to check the locked Python and JavaScript dependencies against their advisory feeds.

When an API model or endpoint changes, run `mise run contract:generate` and commit the resulting OpenAPI document and frontend client together.

The [archived v0.2.0 branch](https://github.com/y-zavoloka/poe2-companion/tree/archive/filter-v0.2.0) preserves the original static editor and generated filters.
