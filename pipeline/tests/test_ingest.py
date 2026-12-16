"""Offline tests for incremental ingest and CLI stubs."""

from __future__ import annotations

import csv
from pathlib import Path
from typing import Any

import duckdb
import orjson
import pytest
import zstandard

import draftroom.ingest as ingest_mod
from draftroom.cli import main as cli_main
from draftroom.ingest import run_ingest
from draftroom.train import TrainSummary
from tests.test_replay import _envelope, _make_draft_envelopes


def _write_zst_jsonl(path: Path, envelopes: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    cctx = zstandard.ZstdCompressor()
    payload = b"".join(orjson.dumps(env) + b"\n" for env in envelopes)
    path.write_bytes(cctx.compress(payload))


def _build_synthetic_corpus(root: Path) -> Path:
    lol_dir = root / "lol"
    meta_dir = root / "meta"
    lol_dir.mkdir(parents=True, exist_ok=True)
    meta_dir.mkdir(parents=True, exist_ok=True)

    draft_envs, state_das = _make_draft_envelopes(
        "g-101",
        "47351",
        "47363",
        start_seq=2,
    )
    envelopes = [
        _envelope(
            1,
            [{"type": "grid-started-feed", "includesFullState": False}],
            series_id="101",
        ),
        *draft_envs,
        _envelope(
            22,
            [
                {
                    "type": "series-ended-game",
                    "includesFullState": True,
                    "seriesState": {
                        "id": "101",
                        "format": "best-of-1",
                        "startedAt": "2026-02-01T20:00:00Z",
                        "valid": True,
                        "teams": [
                            {"id": "47351", "name": "Cloud9 Kia", "score": 1},
                            {"id": "47363", "name": "Team Liquid", "score": 0},
                        ],
                        "games": [
                            {
                                "id": "g-101",
                                "sequenceNumber": 1,
                                "titleVersion": {"name": "16.3"},
                                "startedAt": "2026-02-01T20:05:00Z",
                                "finished": True,
                                "clock": {"currentSeconds": 1800},
                                "draftActions": state_das,
                                "teams": [
                                    {
                                        "id": "47351",
                                        "side": "blue",
                                        "won": True,
                                        "players": [],
                                    },
                                    {
                                        "id": "47363",
                                        "side": "red",
                                        "won": False,
                                        "players": [],
                                    },
                                ],
                            },
                        ],
                    },
                },
            ],
            series_id="101",
        ),
    ]
    _write_zst_jsonl(lol_dir / "events_101_grid.jsonl.zst", envelopes)

    with (lol_dir / "series.csv").open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["series_id", "event", "stage", "scheduled_start", "teams", "file"])
        w.writerow([
            "101",
            "LCS - Split 1 2026",
            "Regular Season",
            "2026-02-01T20:00:00Z",
            "Cloud9 Kia vs Team Liquid",
            "lol/events_101_grid.jsonl.zst",
        ])

    with (meta_dir / "games.csv").open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow([
            "title",
            "series_id",
            "game_id",
            "game_number",
            "map",
            "patch",
            "started_at",
            "finished",
            "winner_team_id",
            "team1_id",
            "team1_name",
            "team1_side",
            "team1_score",
            "team2_id",
            "team2_name",
            "team2_side",
            "team2_score",
            "session",
            "session_valid",
        ])
        w.writerow([
            "lol",
            "101",
            "g-101",
            "1",
            "Summoner's Rift",
            "16.3",
            "2026-02-01T20:05:00Z",
            "True",
            "47351",
            "47351",
            "Cloud9 Kia",
            "blue",
            "15",
            "47363",
            "Team Liquid",
            "red",
            "7",
            "1",
            "True",
        ])

    with (meta_dir / "rosters.csv").open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow([
            "title",
            "series_id",
            "game_id",
            "game_number",
            "team_id",
            "team_name",
            "side",
            "player_id",
            "player_name",
            "character_id",
            "character_name",
            "participation_status",
            "session",
        ])
        w.writerow([
            "lol",
            "101",
            "g-101",
            "1",
            "47351",
            "Cloud9 Kia",
            "blue",
            "p1",
            "Blaber",
            "champ-6",
            "Champ6",
            "active",
            "1",
        ])

    return root


def test_incremental_ingest_skips_unchanged_and_force_reingests(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    data_dir = _build_synthetic_corpus(tmp_path / "grid")
    db_path = tmp_path / "draftroom.duckdb"

    # First ingest processes the series
    s1 = run_ingest(data_dir=data_dir, db_path=db_path, workers=1, force=False)
    assert s1.total_indexed == 1
    assert s1.ingested == 1
    assert s1.skipped == 0

    con = duckdb.connect(str(db_path))
    assert con.execute("SELECT COUNT(*) FROM series").fetchone()[0] == 1
    assert con.execute("SELECT COUNT(*) FROM games").fetchone()[0] == 1
    assert con.execute("SELECT COUNT(*) FROM draft_actions").fetchone()[0] == 20
    assert con.execute("SELECT COUNT(*) FROM rosters").fetchone()[0] == 1
    assert con.execute("SELECT COUNT(*) FROM ingested_series").fetchone()[0] == 1
    con.close()

    # Second ingest with unchanged file must do zero parsing work
    def _fail_if_called(*args: Any, **kwargs: Any) -> Any:
        raise AssertionError(
            "worker should not be called when file size and mtime are unchanged",
        )

    monkeypatch.setattr(ingest_mod, "_worker_parse_series", _fail_if_called)
    s2 = run_ingest(data_dir=data_dir, db_path=db_path, workers=1, force=False)
    assert s2.total_indexed == 1
    assert s2.ingested == 0
    assert s2.skipped == 1

    # Restore worker and verify --force re-ingests without duplicating rows
    monkeypatch.undo()
    s3 = run_ingest(data_dir=data_dir, db_path=db_path, workers=1, force=True)
    assert s3.ingested == 1
    assert s3.skipped == 0

    con = duckdb.connect(str(db_path))
    assert con.execute("SELECT COUNT(*) FROM games").fetchone()[0] == 1
    assert con.execute("SELECT COUNT(*) FROM draft_actions").fetchone()[0] == 20
    con.close()


def test_cli_train_and_export_cli(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    report_path = tmp_path / "train-report.json"

    def _fake_run_train(**kwargs: Any) -> TrainSummary:
        assert kwargs["bootstrap_b"] == 24
        return TrainSummary(
            train_games=100,
            holdout_games=25,
            selected_c=0.1,
            ensemble_size=24,
            feature_count=27,
            full_draft_metrics={
                "n": 25,
                "accuracy": 0.68,
                "logLoss": 0.62,
                "brier": 0.21,
                "ece": 0.05,
                "calibrationSlope": 1.02,
                "meanBandWidth": 0.12,
                "calibrationBins": [],
            },
            prefix5_metrics={
                "n": 25,
                "accuracy": 0.64,
                "logLoss": 0.64,
                "brier": 0.22,
                "ece": 0.06,
                "calibrationSlope": 1.01,
                "meanBandWidth": 0.11,
                "calibrationBins": [],
            },
            elo_baseline_metrics={
                "n": 25,
                "accuracy": 0.66,
                "logLoss": 0.63,
                "brier": 0.22,
                "ece": 0.07,
                "calibrationSlope": 0.99,
                "calibrationBins": [],
            },
            holdout_window={
                "trainGames": 100,
                "holdoutGames": 25,
                "trainStartDate": "2025-01-15",
                "trainEndDate": "2026-02-15",
                "holdoutStartDate": "2026-02-16",
                "holdoutEndDate": "2026-10-13",
            },
            report_path=report_path,
            parity_path=None,
            elapsed_s=0.1,
        )

    monkeypatch.setattr("draftroom.cli.run_train", _fake_run_train)
    assert cli_main(["train", "--report", str(report_path), "--no-parity"]) == 0
    train_out = capsys.readouterr().out
    assert "Win Probability Model Training Report" in train_out
    assert "Sanity gates: PASSED" in train_out

    db_path = tmp_path / "empty.duckdb"
    out_dir = tmp_path / "out"
    assert (
            cli_main([
                "export",
                "--data-dir",
                str(tmp_path),
                "--db",
                str(db_path),
                "--out-dir",
                str(out_dir),
            ])
            == 0
    )
    out = capsys.readouterr().out
    assert "Export directory:" in out
    assert (out_dir / "manifest.json").exists()
