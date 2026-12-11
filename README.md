# PoE 2 Companion

[![CI](https://github.com/y-zavoloka/poe2-companion/actions/workflows/ci.yml/badge.svg)](https://github.com/y-zavoloka/poe2-companion/actions/workflows/ci.yml)
[![API coverage](https://raw.githubusercontent.com/y-zavoloka/poe2-companion/coverage-badges/api.svg)](https://github.com/y-zavoloka/poe2-companion/actions/workflows/ci.yml)
[![Web coverage](https://raw.githubusercontent.com/y-zavoloka/poe2-companion/coverage-badges/web.svg)](https://github.com/y-zavoloka/poe2-companion/actions/workflows/ci.yml)

PoE 2 Companion is a loot-filter and item evaluation workbench for Path of Exile 2. Build a `.filter` file to decide which drops to pick up, then use the Economy workspace to decide which identified rares are worth comparing on Trade.

![Loot filter preview with a selected drop and its matching rule](docs/preview.webp)

## What you can do

- Preview campaign and endgame profiles against representative drops, including waystones, currencies, and unidentified rares.
- Inspect the matching rule and its visual treatment, or try a custom item against the same engine that produces the game file.
- Import and export filter configurations and save named presets in PostgreSQL.
- Browse the modifier guide by item slot and progression stage. Check an identified rare against the same rules and see the rolls that match a potential buyer's needs.
- Tune item checks by disabling rules or setting a minimum physical DPS. The browser remembers these settings and the selected stage across visits.

## Check a drop

Hover over an identified item in the game and press `Ctrl+C`, then paste the English item text into **Economy → Check item**. Select **Campaign**, **Early maps**, or **Endgame** and run the check. The [manual loot evaluation guide](docs/loot/quick-check.md) explains how to compare the suggested item with trade listings or decide whether to craft it.

The checker evaluates a curated set of modifier combinations and uses displayed weapon damage and attack speed for physical DPS. A match gives you a reason to compare listings. Prices and exact modifier tiers require a separate check.

## Run locally

Install [mise](https://mise.jdx.dev/getting-started.html). From the repository root, run:

```sh
mise trust
mise install --locked
mise run setup
```

Run `mise run dev:api` and `mise run dev:web` in separate terminals. Open [the web app](http://localhost:5173), [Swagger UI](http://localhost:8000/docs), or [the raw OpenAPI document](http://localhost:8000/openapi.json). Swagger UI and its assets are served by the API on the same origin.

For saved filter presets and PostgreSQL integration tests, install Docker Compose, then run `docker compose up -d --wait db` and `mise run db:migrate`.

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
| Economy | The modifier guide and checker share a [versioned rule catalog](backend/src/companion/data/economyRules.json). Each rule defines eligible item classes, stages, and required stat groups. Checker preferences are stored in the browser. |
| API and storage | FastAPI and Pydantic expose the [OpenAPI contract](backend/openapi.json). PostgreSQL 19, SQLAlchemy, and Alembic handle server presets. Economy and filter preview can run without a database. |
| Web client | React, TypeScript 7, Vite, Tailwind CSS, and TanStack Query. Orval generates the API client from OpenAPI. The theme uses reference, system, and component tokens. |
| Tooling | Node.js LTS and pnpm for the frontend, uv for Python, and mise for shared local and CI tasks. Ruff, Oxlint, and Oxfmt check source quality. |

## Checks and API changes

With the development database running, `mise run ci` runs Python and web checks, unit and integration tests, contract drift checks, and the production frontend build. PostgreSQL integration tests use the separate `companion_test` database.

CI enforces coverage floors and publishes HTML and JSON reports with each successful run. The API badge combines statement and branch coverage. The web badge reports line coverage, with a separate branch coverage gate.

Run `mise run audit` to check the locked Python and JavaScript dependencies against their advisory feeds.

When an API model or endpoint changes, run `mise run contract:generate` and commit the resulting OpenAPI document and frontend client together.

The [archived v0.2.0 branch](https://github.com/y-zavoloka/poe2-companion/tree/archive/filter-v0.2.0) preserves the original static editor and generated filters.
