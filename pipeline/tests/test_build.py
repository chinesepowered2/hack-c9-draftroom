"""Offline tests for fearless_check, draft_order_check, and coverage analytics."""

from __future__ import annotations

from pathlib import Path

import duckdb

from draftroom.build import (
    STANDARD_PRO_DRAFT_ORDER,
    classify_fearless_variant,
    format_report,
    run_build,
)
from draftroom.db import connect


def _insert_game_picks(
    con: duckdb.DuckDBPyConnection,
    *,
    series_id: str,
    game_id: str,
    game_number: int,
    blue_team: str,
    red_team: str,
    blue_picks: list[str],
    red_picks: list[str],
    custom_order: list[tuple[str, str]] | None = None,
) -> None:
    con.execute(
        "INSERT INTO games VALUES (?, ?, ?, '16.2', '2026-02-01T00:00:00Z', TRUE, 1800, ?, ?, ?, TRUE)",
        [game_id, series_id, game_number, blue_team, blue_team, red_team],
    )
    if custom_order is None:
        # Insert full 20-action standard pro draft order
        slots = [tok.split(":") for tok in STANDARD_PRO_DRAFT_ORDER.split(",")]
    else:
        slots = [[k, s] for k, s in custom_order]

    b_idx = 0
    r_idx = 0
    ban_idx = 0
    for seq, (kind, side) in enumerate(slots):
        tid = blue_team if side == "blue" else red_team
        if kind == "pick":
            if side == "blue":
                cid = blue_picks[b_idx]
                b_idx += 1
            else:
                cid = red_picks[r_idx]
                r_idx += 1
        else:
            cid = f"ban-{game_id}-{ban_idx}"
            ban_idx += 1
        con.execute(
            "INSERT INTO draft_actions VALUES (?, ?, ?, ?, ?, ?, ?)",
            [game_id, seq, kind, tid, side, cid, cid],
        )


def test_classify_fearless_variant_rules() -> None:
    assert classify_fearless_variant(0, 0) == "global"
    assert classify_fearless_variant(0, 3) == "team"
    assert classify_fearless_variant(1, 0) == "none"
    assert classify_fearless_variant(2, 4) == "none"


def test_build_distinguishes_global_team_none_and_c9_opponents(tmp_path: Path) -> None:
    db_path = tmp_path / "build_test.duckdb"
    con = connect(db_path)

    # 1. LCS 2026 (global fearless): no champion repeated across G1 and G2 by either team
    con.execute(
        "INSERT INTO series VALUES ('s-global-1', 'LCS - Split 1 2026', 'Playoffs', '2026-02-10T20:00:00Z', 'bo3', '47351', '47363', 2, 0, TRUE)"
    )
    _insert_game_picks(
        con,
        series_id="s-global-1",
        game_id="g-g1",
        game_number=1,
        blue_team="47351",
        red_team="47363",
        blue_picks=["c1", "c2", "c3", "c4", "c5"],
        red_picks=["c6", "c7", "c8", "c9", "c10"],
    )
    _insert_game_picks(
        con,
        series_id="s-global-1",
        game_id="g-g2",
        game_number=2,
        blue_team="47363",
        red_team="47351",
        blue_picks=["c11", "c12", "c13", "c14", "c15"],
        red_picks=["c16", "c17", "c18", "c19", "c20"],
    )

    # Second LCS 2026 series for C9 vs Team Liquid (making 47363 the top opponent)
    con.execute(
        "INSERT INTO series VALUES ('s-global-2', 'LCS - Split 2 2026', 'Regular', '2026-04-10T20:00:00Z', 'bo3', '47351', '47363', 2, 0, TRUE)"
    )
    _insert_game_picks(
        con,
        series_id="s-global-2",
        game_id="g-g3",
        game_number=1,
        blue_team="47351",
        red_team="47363",
        blue_picks=["c1", "c2", "c3", "c4", "c5"],
        red_picks=["c6", "c7", "c8", "c9", "c10"],
    )
    _insert_game_picks(
        con,
        series_id="s-global-2",
        game_id="g-g4",
        game_number=2,
        blue_team="47363",
        red_team="47351",
        blue_picks=["c21", "c22", "c23", "c24", "c25"],
        red_picks=["c26", "c27", "c28", "c29", "c30"],
    )

    # Third LCS 2026 series for C9 vs FlyQuest (1 series vs 340)
    con.execute(
        "INSERT INTO series VALUES ('s-global-3', 'LCS - Split 2 2026', 'Regular', '2026-04-12T20:00:00Z', 'bo3', '47351', '340', 2, 0, TRUE)"
    )
    _insert_game_picks(
        con,
        series_id="s-global-3",
        game_id="g-g5",
        game_number=1,
        blue_team="47351",
        red_team="340",
        blue_picks=["c1", "c2", "c3", "c4", "c5"],
        red_picks=["c6", "c7", "c8", "c9", "c10"],
    )
    _insert_game_picks(
        con,
        series_id="s-global-3",
        game_id="g-g6",
        game_number=2,
        blue_team="340",
        red_team="47351",
        blue_picks=["c31", "c32", "c33", "c34", "c35"],
        red_picks=["c36", "c37", "c38", "c39", "c40"],
    )

    # 2. LCK 2025 (team fearless): opposing team reuses c1 and c2 from G1, same team reuses 0
    con.execute(
        "INSERT INTO series VALUES ('s-team', 'LCK - Split 2 2025', 'Groups', '2025-04-10T08:00:00Z', 'bo3', 'tA', 'tB', 1, 1, TRUE)"
    )
    _insert_game_picks(
        con,
        series_id="s-team",
        game_id="g-t1",
        game_number=1,
        blue_team="tA",
        red_team="tB",
        blue_picks=["c1", "c2", "c3", "c4", "c5"],
        red_picks=["c6", "c7", "c8", "c9", "c10"],
    )
    _insert_game_picks(
        con,
        series_id="s-team",
        game_id="g-t2",
        game_number=2,
        blue_team="tB",
        red_team="tA",
        blue_picks=["c1", "c2", "c13", "c14", "c15"],  # tB picks tA's G1 champs
        red_picks=["c16", "c17", "c18", "c19", "c20"],
    )

    # 3. LEC 2025 (none): same team reuses c1 in G2, plus a non-standard draft order deviation
    con.execute(
        "INSERT INTO series VALUES ('s-none', 'LEC - Spring 2025', 'Playoffs', '2025-05-10T16:00:00Z', 'bo3', 'tX', 'tY', 2, 0, TRUE)"
    )
    _insert_game_picks(
        con,
        series_id="s-none",
        game_id="g-n1",
        game_number=1,
        blue_team="tX",
        red_team="tY",
        blue_picks=["c1", "c2", "c3", "c4", "c5"],
        red_picks=["c6", "c7", "c8", "c9", "c10"],
    )
    _insert_game_picks(
        con,
        series_id="s-none",
        game_id="g-n2",
        game_number=2,
        blue_team="tX",
        red_team="tY",
        blue_picks=["c1", "c12", "c13", "c14", "c15"],  # same-team reuse of c1
        red_picks=["c16", "c17", "c18", "c19", "c20"],
    )
    con.close()

    teams_map = {
        "47351": "Cloud9 Kia",
        "47363": "Team Liquid Alienware",
        "340": "FlyQuest",
    }
    report = run_build(data_dir=tmp_path, db_path=db_path, teams_map=teams_map)

    by_ly = {(r.league, r.year): r for r in report.fearless_rows}
    assert by_ly[("LCS", 2026)].variant == "global"
    assert by_ly[("LCS", 2026)].same_team_reuse_picks == 0
    assert by_ly[("LCS", 2026)].opp_team_reuse_picks == 0
    assert by_ly[("LCS", 2026)].total_late_picks == 30

    assert by_ly[("LCK", 2025)].variant == "team"
    assert by_ly[("LCK", 2025)].same_team_reuse_picks == 0
    assert by_ly[("LCK", 2025)].opp_team_reuse_picks == 2

    assert by_ly[("LEC", 2025)].variant == "none"
    assert by_ly[("LEC", 2025)].same_team_reuse_picks == 1

    assert report.lcs_2026_variant == "global"
    assert report.top_c9_opponent is not None
    assert report.top_c9_opponent.opponent_id == "47363"
    assert report.top_c9_opponent.series_count == 2

    # Check DuckDB persisted tables
    con = duckdb.connect(str(db_path))
    findings = dict(con.execute("SELECT key, value FROM rules_findings").fetchall())
    assert findings["lcs_2026_fearless_variant"] == "global"
    assert findings["c9_2026_lcs_top_opponent_id"] == "47363"
    fc_count = con.execute("SELECT COUNT(*) FROM fearless_check").fetchone()[0]
    assert fc_count == 3
    doc_rows = con.execute("SELECT league, year, deviations_n FROM draft_order_check").fetchall()
    assert len(doc_rows) == 3
    assert all(dev == 0 for _, _, dev in doc_rows)
    con.close()

    text = format_report(report)
    assert "LCS 2026 Fearless verdict: global" in text
    assert "Team Liquid Alienware" in text
