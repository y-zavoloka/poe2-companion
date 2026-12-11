import json
import subprocess
import sys

from companion.filter_engine import compile_filter, load_catalog


def run_cli(directory, *arguments):
    return subprocess.run(
        [sys.executable, "-m", "companion.cli", *arguments],
        cwd=directory,
        capture_output=True,
        text=True,
        check=False,
    )


def test_cli_writes_default_filter(tmp_path):
    result = run_cli(tmp_path)
    output = tmp_path / "dist/start-generic-green.filter"
    assert result.returncode == 0, result.stderr
    assert "dist/start-generic-green.filter" in result.stdout.replace("\\", "/")
    expected = compile_filter(load_catalog())["text"]
    assert output.read_bytes() == expected.encode("utf-8")


def test_cli_merges_overrides_into_an_exported_catalog(tmp_path):
    catalog = load_catalog()
    catalog["defaults"].update({"profile": "maps", "mapTier": 12, "theme": "peach", "audio": True})
    exported = tmp_path / "legacy-config.json"
    exported.write_text(json.dumps(catalog), encoding="utf-8")
    result = run_cli(
        tmp_path,
        "--config",
        str(exported),
        "--build",
        "chaos-lich",
        "--silent",
        "--out",
        "selected/quiet.filter",
    )
    assert result.returncode == 0, result.stderr
    expected = compile_filter(catalog, {"build": "chaos-lich", "audio": False})["text"]
    output = (tmp_path / "selected/quiet.filter").read_text(encoding="utf-8")
    assert output == expected
    assert "Waystone tier: 12" in output
    assert "PlayAlertSound" not in output


def test_cli_accepts_a_legacy_catalog_directory_without_currency_families(tmp_path):
    catalog = load_catalog()
    catalog.pop("currencyFamilies")
    config_dir = tmp_path / "legacy-config"
    config_dir.mkdir()
    for name, payload in catalog.items():
        (config_dir / f"{name}.json").write_text(json.dumps(payload), encoding="utf-8")
    result = run_cli(tmp_path, "--config-dir", str(config_dir), "--theme", "mono")
    assert result.returncode == 0, result.stderr
    assert (tmp_path / "dist/start-generic-mono.filter").is_file()


def test_cli_reports_invalid_config_without_writing_a_filter(tmp_path):
    exported = tmp_path / "broken-config.json"
    exported.write_text('{"defaults": {}}', encoding="utf-8")
    result = run_cli(tmp_path, "--config", str(exported))
    assert result.returncode == 1
    assert "The configuration needs a non-empty themes section." in result.stderr
    assert not (tmp_path / "dist").exists()
