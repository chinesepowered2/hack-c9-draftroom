"""Export data-policy enforcement and git repository hygiene guard tests."""

from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path

import pytest

from draftroom.config import DEFAULT_EXPORT_DIR, REPO_ROOT
from draftroom.export import (
    BANNED_EXPORT_KEYS,
    EXPORT_ALLOWLIST,
    MAX_FILE_BYTES,
    MAX_TOTAL_BYTES,
    ExportPolicyError,
    validate_export_directory,
)

BANNED_PATH_RE = re.compile(
    r"\.(zst|jsonl|parquet|sqlite|duckdb)$|stl-hackathon-2026-grid-starter",
    re.IGNORECASE,
)

REQUIRED_STAGE2_FILES = {
    "manifest.json",
    "teams.json",
    "players.json",
    "champions.json",
    "team_champ.json",
    "player_champ.json",
    "flex.json",
    "fearless_shift.json",
    "first_pick.json",
    "target_bans.json",
    "how_to_win.json",
    "macro_paths.json",
    "macro_objectives.json",
    "demo_series.json",
}

REQUIRED_STAGE3_MODEL_FILES = {
    "model.json",
    "elo.json",
    "champ_strength.json",
    "matchups.json",
}


def test_real_web_export_passes_policy() -> None:
    """Validate web/public/data/ against allowlist, size caps, banned keys, and demo
    caps."""
    assert DEFAULT_EXPORT_DIR.exists(), f"Missing export dir: {DEFAULT_EXPORT_DIR}"
    sizes = validate_export_directory(
        DEFAULT_EXPORT_DIR,
        max_file_bytes=MAX_FILE_BYTES,
        max_total_bytes=MAX_TOTAL_BYTES,
    )
    assert REQUIRED_STAGE2_FILES.issubset(set(sizes.keys()))
    assert REQUIRED_STAGE3_MODEL_FILES.issubset(set(sizes.keys()))
    assert sum(sizes.values()) <= MAX_TOTAL_BYTES

    model_payload = json.loads(
        (DEFAULT_EXPORT_DIR / "model.json").read_text(encoding="utf-8"),
    )
    assert isinstance(model_payload["specVersion"], str)
    assert len(model_payload["featureNames"]) == len(model_payload["scaler"]["mu"])
    assert len(model_payload["members"]) == model_payload["ensembleSize"]
    assert model_payload["ensembleSize"] == 24
    assert "fullDraft" in model_payload["metrics"]
    assert "prefix5" in model_payload["metrics"]
    assert "eloBaseline" in model_payload["metrics"]
    assert "holdoutWindow" in model_payload

    elo_payload = json.loads(
        (DEFAULT_EXPORT_DIR / "elo.json").read_text(encoding="utf-8"),
    )
    assert len(elo_payload) > 0
    sample_elo = next(iter(elo_payload.values()))
    assert {"elo", "games", "lastPlayed"}.issubset(sample_elo.keys())

    demo_payload = json.loads(
        (DEFAULT_EXPORT_DIR / "demo_series.json").read_text(encoding="utf-8"),
    )
    assert demo_payload["seriesId"] == "3000378"
    assert 1 <= len(demo_payload["games"]) <= 5
    for g in demo_payload["games"]:
        assert g["firstSelectionSide"] in ("blue", "red")
        assert len(g["actions"]) == 20


def test_policy_rejects_unallowlisted_file(tmp_path: Path) -> None:
    (tmp_path / "manifest.json").write_text("{}", encoding="utf-8")
    (tmp_path / "raw_dump.json").write_text("{}", encoding="utf-8")
    with pytest.raises(ExportPolicyError, match="allowlist"):
        validate_export_directory(tmp_path)


def test_policy_rejects_non_json_extension(tmp_path: Path) -> None:
    (tmp_path / "manifest.json").write_text("{}", encoding="utf-8")
    (tmp_path / "notes.csv").write_text("a,b\n1,2\n", encoding="utf-8")
    with pytest.raises(ExportPolicyError, match="Non-JSON"):
        validate_export_directory(tmp_path)


def test_policy_rejects_file_over_4mb(tmp_path: Path) -> None:
    # Build a valid JSON file exceeding a tight cap (and verify default cap constant
    # is 4 MB)
    assert MAX_FILE_BYTES == 4 * 1024 * 1024
    big = json.dumps({"pad": "x" * 2048})
    (tmp_path / "manifest.json").write_text(big, encoding="utf-8")
    with pytest.raises(ExportPolicyError, match="exceeds"):
        validate_export_directory(tmp_path, max_file_bytes=1024)


@pytest.mark.parametrize("banned_key", sorted(BANNED_EXPORT_KEYS))
def test_policy_rejects_banned_event_keys(tmp_path: Path, banned_key: str) -> None:
    payload = {"nested": [{banned_key: 123}]}
    (tmp_path / "manifest.json").write_text(json.dumps(payload), encoding="utf-8")
    with pytest.raises(ExportPolicyError, match="Banned event-level keys"):
        validate_export_directory(tmp_path)


def test_policy_rejects_demo_series_multiple_series(tmp_path: Path) -> None:
    payload = [
        {"seriesId": "1", "games": []},
        {"seriesId": "2", "games": []},
    ]
    (tmp_path / "demo_series.json").write_text(json.dumps(payload), encoding="utf-8")
    with pytest.raises(ExportPolicyError, match="at most 1 series"):
        validate_export_directory(tmp_path)


def test_policy_rejects_demo_series_over_5_games(tmp_path: Path) -> None:
    payload = {
        "seriesId": "3000378",
        "games": [{"gameNumber": i, "actions": []} for i in range(1, 7)],
    }
    (tmp_path / "demo_series.json").write_text(json.dumps(payload), encoding="utf-8")
    with pytest.raises(ExportPolicyError, match="at most 5 games"):
        validate_export_directory(tmp_path)


def test_allowlist_only_json_files() -> None:
    assert all(name.endswith(".json") for name in EXPORT_ALLOWLIST)


def test_repo_git_ls_files_has_no_banned_data_files() -> None:
    """Repo guard: tracked git files must never contain raw GRID feeds or local
    stores."""
    proc = subprocess.run(
        ["git", "ls-files"],
        cwd=str(REPO_ROOT),
        check=True,
        capture_output=True,
        text=True,
    )
    hits = [
        line
        for line in proc.stdout.splitlines()
        if line.strip() and BANNED_PATH_RE.search(line)
    ]
    assert hits == [], f"Banned data paths tracked in git: {hits}"
