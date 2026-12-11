import json
import sys
from pathlib import Path


def write_badge(path: Path, label: str, percentage: float) -> None:
    value = f"{percentage:.1f}%"
    path.write_text(
        f"""<svg xmlns="http://www.w3.org/2000/svg" width="138" height="20" role="img">
  <title>{label} {value}</title>
  <rect width="138" height="20" rx="3" fill="#444"/>
  <path d="M88 0h47a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H88z" fill="#18794e"/>
  <g fill="#fff" font-family="Verdana, sans-serif" font-size="11" text-anchor="middle">
    <text x="44" y="14">{label}</text>
    <text x="113" y="14">{value}</text>
  </g>
</svg>
""",
        encoding="utf-8",
    )


def main(api_path: Path, web_path: Path, output: Path) -> None:
    api = json.loads(api_path.read_text(encoding="utf-8"))["totals"]
    web = json.loads(web_path.read_text(encoding="utf-8"))["total"]
    api_pct = api["percent_covered"]
    web_lines = web["lines"]["pct"]
    web_branches = web["branches"]["pct"]

    output.mkdir(parents=True, exist_ok=True)
    write_badge(output / "api.svg", "API coverage", api_pct)
    write_badge(output / "web.svg", "Web coverage", web_lines)

    print("## Coverage\n")
    print("| Suite | Metric | Coverage |")
    print("| --- | --- | ---: |")
    print(f"| Python | Statements and branches | {api_pct:.2f}% |")
    print(f"| Web | Lines | {web_lines:.2f}% |")
    print(f"| Web | Branches | {web_branches:.2f}% |")


if __name__ == "__main__":
    main(*map(Path, sys.argv[1:]))
