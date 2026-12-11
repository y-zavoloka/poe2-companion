import argparse
import json
from pathlib import Path

from .main import app


def main() -> None:
    parser = argparse.ArgumentParser(description="Export or check the FastAPI OpenAPI contract.")
    parser.add_argument(
        "--check", action="store_true", help="Fail when the committed contract differs."
    )
    parser.add_argument(
        "--output", type=Path, default=Path("openapi.json"), help="Destination file."
    )
    args = parser.parse_args()
    contract = json.dumps(app.openapi(), ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    if args.check:
        if not args.output.exists() or args.output.read_text(encoding="utf-8") != contract:
            parser.exit(1, f"{args.output} differs. Run python -m companion.openapi.\n")
        return
    args.output.write_text(contract, encoding="utf-8")


if __name__ == "__main__":
    main()
