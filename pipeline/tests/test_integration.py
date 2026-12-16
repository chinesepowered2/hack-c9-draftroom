"""Integration test against a 3-series slice of the real GRID LoL corpus."""

from __future__ import annotations

import os
from pathlib import Path

import duckdb
import pytest

from draftroom.config import resolve_data_dir
from draftroom.ingest import run_ingest

_REAL_DATA_DIR = Path(
    os.environ.get("STL_DATA_DIR", str(resolve_data_dir()))
)


@pytest.mark.skipif(
    not (_REAL_DATA_DIR / "lol" / "series.csv").exists(),
    reason="Real GRID starter corpus not available locally",
)
def test_real_corpus_three_series_slice(tmp_path: Path) -> None:
    db_path = tmp_path / "integration.duckdb"
    # Includes 2885343 (two-session LCS 2026 file) plus two normal series (2025 + 2026)
    target_series = {"2754338", "2885343", "3000372"}
    summary = run_ingest(
        data_dir=_REAL_DATA_DIR,
        db_path=db_path,
        workers=2,
        force=True,
        series_filter=target_series,
    )
    assert summary.total_indexed == 3
    assert summary.ingested == 3

    con = duckdb.connect(str(db_path))
    try:
        # 2885343 must have only session 1's 2 valid games
        g_2885343 = con.execute(
            "SELECT COUNT(*) FROM games WHERE series_id = '2885343' AND valid = TRUE"
        ).fetchone()[0]
        assert g_2885343 == 2

        # Every valid game must have draft_actions count that is a positive multiple of 20
        counts = con.execute(
            """
            SELECT g.game_id, COUNT(da.seq) AS n_actions
            FROM games g
            LEFT JOIN draft_actions da ON da.game_id = g.game_id
            WHERE g.valid = TRUE
            GROUP BY g.game_id
            """
        ).fetchall()
        assert len(counts) > 0
        for gid, n_actions in counts:
            assert n_actions > 0 and n_actions % 20 == 0, (
                f"game {gid} had {n_actions} draft actions (expected multiple of 20)"
            )

        # Early positions must respect t <= 240
        max_t = con.execute("SELECT MAX(t_seconds) FROM early_positions").fetchone()[0]
        assert max_t is not None and max_t <= 240
    finally:
        con.close()
