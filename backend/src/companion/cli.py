"""Generate a .filter file from the bundled catalog or a portable configuration."""

import argparse
import json
import os
import re
import sys
from pathlib import Path

from companion.filter_engine import PROFILES, compile_filter, load_catalog


def map_tier(value: str) -> int:
    if not re.fullmatch(r"[0-9]+", value) or not 1 <= int(value) <= 15:
        raise argparse.ArgumentTypeError("choose a whole number from 1 to 15")
    return int(value)


def parser() -> argparse.ArgumentParser:
    command = argparse.ArgumentParser(
        prog="python -m companion.cli",
        description="Generate a Path of Exile 2 loot filter.",
    )
    command.add_argument("--profile", choices=PROFILES, help="Campaign or endgame map profile.")
    command.add_argument("--build", help="Build identifier from the selected catalog.")
    command.add_argument("--theme", help="Palette identifier from the selected catalog.")
    command.add_argument(
        "--map-tier", type=map_tier, help="Target Waystone tier for the maps profile."
    )
    command.add_argument("--silent", action="store_true", help="Omit in-game filter sounds.")
    inputs = command.add_mutually_exclusive_group()
    inputs.add_argument("--config", type=Path, help="Portable JSON exported from the preview.")
    inputs.add_argument(
        "--config-dir", type=Path, help="Directory of individual catalog JSON files."
    )
    command.add_argument("--out", type=Path, help="Output path. Defaults to a file in dist/.")
    return command


def main(argv: list[str] | None = None) -> int:
    args = parser().parse_args(argv)
    overrides = {
        key: value
        for key, value in (
            ("profile", args.profile),
            ("build", args.build),
            ("theme", args.theme),
            ("mapTier", args.map_tier),
        )
        if value is not None
    }
    if args.silent:
        overrides["audio"] = False
    try:
        catalog = (
            json.loads(args.config.read_text(encoding="utf-8"))
            if args.config
            else load_catalog(args.config_dir)
        )
        compiled = compile_filter(catalog, overrides)
        options = compiled["options"]
        filename = re.sub(
            r"[^a-zA-Z0-9_-]+",
            "-",
            "-".join(options[key] for key in ("profile", "build", "theme")),
        )
        output = args.out or Path("dist") / f"{filename}.filter"
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(compiled["text"], encoding="utf-8", newline="\n")
    except (OSError, ValueError) as error:
        print(f"Filter generation failed. {error}", file=sys.stderr)
        return 1
    print(f"{os.path.relpath(output)} ({len(compiled['rules'])} rules)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
