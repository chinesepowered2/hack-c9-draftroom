"""Offline unit tests for stage-2 aggregates, Data Dragon mapping, and export
round-trip."""

from __future__ import annotations

import json
import math
from datetime import datetime, timedelta, timezone
from pathlib import Path

import duckdb
import pytest

from draftroom.aggregates import (
    HALF_LIFE_DAYS,
    classify_sr_point,
    decay_weight,
    game_no_bucket,
    infer_jungler_start_side,
    infer_team_roles,
    patch_window_for_patch,
    position_to_grid_cell,
    wilson_interval,
)
from draftroom.build import STANDARD_PRO_DRAFT_ORDER, run_build
from draftroom.db import connect
from draftroom.ddragon import (
    build_ddragon_lookup,
    match_champion_to_ddragon,
    normalize_resource,
    persist_champions_table,
)
from draftroom.export import (
    PLAYER_CHAMP_COLUMNS,
    TEAM_CHAMP_COLUMNS,
    prune_player_champ_table,
    prune_team_champ_table,
    run_export,
    validate_export_directory,
)


def test_decay_weight_half_life_math() -> None:
    ref = datetime(2026, 10, 1, tzinfo=timezone.utc)
    assert decay_weight(ref, ref) == pytest.approx(1.0)
    assert decay_weight(ref - timedelta(days=HALF_LIFE_DAYS), ref) == pytest.approx(0.5)
    assert decay_weight(ref - timedelta(days=2 * HALF_LIFE_DAYS), ref) == pytest.approx(
        0.25,
    )
    # Future timestamp relative to ref clamps age to 0 -> weight 1.0
    assert decay_weight(ref + timedelta(days=10), ref) == pytest.approx(1.0)


def test_wilson_interval_edges_and_monotonicity() -> None:
    assert wilson_interval(0, 0) == (0.0, 1.0)

    lo0, hi0 = wilson_interval(0, 10)
    assert lo0 == 0.0
    assert 0.2 < hi0 < 0.35

    lo1, hi1 = wilson_interval(10, 10)
    assert 0.65 < lo1 < 0.8
    assert hi1 == 1.0

    lo_mid, hi_mid = wilson_interval(5, 10)
    assert lo_mid == pytest.approx(1.0 - hi_mid, abs=1e-9)
    assert 0.2 < lo_mid < 0.5 < hi_mid < 0.8

    # Larger sample size narrows the interval around 0.5
    lo_big, hi_big = wilson_interval(50, 100)
    assert (hi_big - lo_big) < (hi_mid - lo_mid)


def test_game_no_bucket_and_patch_windows() -> None:
    assert game_no_bucket(1) == "1"
    assert game_no_bucket(2) == "2"
    assert game_no_bucket(3) == "3+"
    assert game_no_bucket(4) == "3+"
    assert game_no_bucket(5) == "3+"

    assert patch_window_for_patch("15.2") == "2025-S1"
    assert patch_window_for_patch("15.10") == "2025-S2"
    assert patch_window_for_patch("15.17") == "2025-S3"
    assert patch_window_for_patch("16.3") == "2026-S1"
    assert patch_window_for_patch("16.9") == "2026-S2"
    assert patch_window_for_patch("16.17") == "2026-S3"


def test_grid_cell_and_start_side() -> None:
    assert position_to_grid_cell(0.0, 0.0) == (0, 0)
    assert position_to_grid_cell(15000.0, 15000.0) == (23, 23)
    assert position_to_grid_cell(7500.0, 7500.0) == (12, 12)

    # Top-side jungle start (y > x) vs bot-side jungle start (x > y)
    assert infer_jungler_start_side([
        (95, 3800.0, 7900.0),
        (120, 2100.0, 8400.0),
    ]) == "top"
    assert infer_jungler_start_side([
        (95, 7800.0, 4100.0),
        (120, 8400.0, 2700.0),
    ]) == "bot"
    assert infer_jungler_start_side([]) == "unknown"

    # Outer camps (Gromp & Krugs) classify as jungle, lanes classify to their lane
    assert classify_sr_point(2100.0, 8400.0) == "jungle"
    assert classify_sr_point(8400.0, 2700.0) == "jungle"
    assert classify_sr_point(2200.0, 12800.0) == "top"
    assert classify_sr_point(12400.0, 2100.0) == "bot"
    assert classify_sr_point(7400.0, 7400.0) == "mid"


def _assert_five_roles(roles: dict[str, tuple[str, str]]) -> None:
    assert roles["p_top"][0] == "top"
    assert roles["p_jg"][0] == "jungle"
    assert roles["p_mid"][0] == "mid"
    assert roles["p_bot"][0] == "bot"
    assert roles["p_sup"][0] == "support"


def test_role_inference_standard_lanes_and_lane_swap() -> None:
    ts = [65, 80, 95, 110, 125, 140]

    # Standard setup: top solo top, mid solo mid, jg rotating camps, bot+sup paired bot
    std_positions: dict[str, list[tuple[int, float, float]]] = {
        "p_top": [(t, 2100.0, 12600.0) for t in ts],
        "p_jg": [
            (65, 3800.0, 7900.0),
            (80, 3800.0, 6500.0),
            (95, 2100.0, 8400.0),
            (110, 7000.0, 5400.0),
            (125, 7800.0, 4100.0),
            (140, 8400.0, 2700.0),
        ],
        "p_mid": [(t, 7400.0, 7450.0) for t in ts],
        "p_bot": [(t, 12200.0, 2100.0) for t in ts],
        "p_sup": [(t, 12450.0 + (i * 150.0), 2200.0 + (i * 150.0)) for i, t in
            enumerate(ts)],
    }
    tags: dict[str, tuple[str, ...]] = {
        "p_bot": ("Marksman",),
        "p_sup": ("Support", "Tank"),
    }
    roles, is_swap = infer_team_roles(std_positions, tags)
    assert is_swap is False
    _assert_five_roles(roles)

    # Lane swap setup: duo paired in top lane, solo top laner in bot lane
    swap_positions: dict[str, list[tuple[int, float, float]]] = {
        "p_top": [(t, 12100.0, 2200.0) for t in ts],
        "p_jg": std_positions["p_jg"],
        "p_mid": std_positions["p_mid"],
        "p_bot": [(t, 2200.0, 12500.0) for t in ts],
        "p_sup": [(t, 2350.0, 12650.0) for t in ts],
    }
    roles_sw, is_swap_sw = infer_team_roles(swap_positions, tags)
    assert is_swap_sw is True
    _assert_five_roles(roles_sw)

    # Missing positions -> unassigned
    missing_positions: dict[str, list[tuple[int, float, float]]] = {
        "p_missing": [],
        "p_mid": std_positions["p_mid"],
    }
    roles_m, _ = infer_team_roles(missing_positions)
    assert roles_m["p_missing"][0] == "unassigned"


def test_ddragon_matching_edge_cases_and_unmatched(tmp_path: Path) -> None:
    synthetic_dd = {
        "data": {
            "MonkeyKing": {
                "id": "MonkeyKing",
                "name": "Wukong",
                "tags": ["Fighter", "Tank"],
                "partype": "Mana",
            },
            "Renata": {
                "id": "Renata",
                "name": "Renata Glasc",
                "tags": ["Support", "Mage"],
                "partype": "Mana",
            },
            "KSante": {
                "id": "KSante",
                "name": "K'Sante",
                "tags": ["Tank", "Fighter"],
                "partype": "Mana",
            },
            "Belveth": {
                "id": "Belveth",
                "name": "Bel'Veth",
                "tags": ["Fighter"],
                "partype": "None",
            },
            "Nunu": {
                "id": "Nunu",
                "name": "Nunu & Willump",
                "tags": ["Tank", "Mage"],
                "partype": "Mana",
            },
            "LeeSin": {
                "id": "LeeSin",
                "name": "Lee Sin",
                "tags": ["Fighter", "Assassin"],
                "partype": "Energy",
            },
        },
    }
    by_key, token_to_key = build_ddragon_lookup(synthetic_dd)

    def _dd_key(name: str) -> str:
        rec = match_champion_to_ddragon(name, by_key, token_to_key)
        assert rec is not None
        return rec.dd_key

    assert _dd_key("Wukong") == "MonkeyKing"
    assert _dd_key("Renata Glasc") == "Renata"
    assert _dd_key("K'Sante") == "KSante"
    assert _dd_key("Bel'Veth") == "Belveth"
    assert _dd_key("Nunu & Willump") == "Nunu"
    assert _dd_key("Lee Sin") == "LeeSin"
    assert match_champion_to_ddragon("UnknownFutureChamp", by_key, token_to_key) is None

    assert normalize_resource("Mana") == "mana"
    assert normalize_resource("Energy") == "energy"
    assert normalize_resource("None") == "none"
    assert normalize_resource("Fury") == "fury"

    # Persist into DuckDB and verify unmatched reporting
    db_path = tmp_path / "dd.duckdb"
    con = connect(db_path)
    con.execute(
        "INSERT INTO draft_actions VALUES ('g1', 0, 'pick', 't1', 'blue', 'cid-wk', "
        "'Wukong')",
    )
    con.execute(
        "INSERT INTO draft_actions VALUES ('g1', 1, 'pick', 't2', 'red', 'cid-ks', "
        "'K''Sante')",
    )
    con.execute(
        "INSERT INTO draft_actions VALUES ('g1', 2, 'ban', 't1', 'blue', 'cid-unk', "
        "'MysteryChamp')",
    )
    summary = persist_champions_table(
        con,
        dd_version="16.24.1",
        champ_payload=synthetic_dd,
        data_dir=None,
    )
    assert summary.draft_champions_total == 3
    assert summary.draft_champions_matched == 2
    assert summary.unmatched == [("cid-unk", "MysteryChamp")]
    row_wk = con.execute(
        "SELECT dd_key, resource FROM champions WHERE champion_id='cid-wk'",
    ).fetchone()
    assert row_wk == ("MonkeyKing", "mana")
    con.close()


def _seed_synthetic_corpus(db_path: Path) -> None:
    """Create a 6-series (12-game) synthetic corpus covering all stage-2 aggregate
    tables."""
    con = connect(db_path)
    slots_blue_first = [tok.split(":") for tok in STANDARD_PRO_DRAFT_ORDER.split(",")]
    slots_red_first = [
        [k, "red" if s == "blue" else "blue"] for k, s in slots_blue_first
    ]

    # Seed champions table with tags
    con.execute(
        """
        CREATE TABLE champions
        (
            champion_id VARCHAR PRIMARY KEY,
            name        VARCHAR,
            dd_key      VARCHAR,
            tags        VARCHAR,
            partype     VARCHAR,
            resource    VARCHAR,
            dd_version  VARCHAR
        )
        """,
    )
    champ_defs = [
        ("c_sej", "Sejuani", "Sejuani", '["Tank"]', "Mana", "mana"),
        ("c_lee", "Lee Sin", "LeeSin", '["Fighter"]', "Energy", "energy"),
        ("c_gnar", "Gnar", "Gnar", '["Fighter","Tank"]', "Rage", "fury"),
        ("c_ksante", "K'Sante", "KSante", '["Tank","Fighter"]', "Mana", "mana"),
        ("c_azir", "Azir", "Azir", '["Mage"]', "Mana", "mana"),
        ("c_ahri", "Ahri", "Ahri", '["Mage"]', "Mana", "mana"),
        ("c_jinx", "Jinx", "Jinx", '["Marksman"]', "Mana", "mana"),
        ("c_ez", "Ezreal", "Ezreal", '["Marksman"]', "Mana", "mana"),
        ("c_naut", "Nautilus", "Nautilus", '["Tank","Support"]', "Mana", "mana"),
        ("c_lulu", "Lulu", "Lulu", '["Support","Mage"]', "Mana", "mana"),
        ("c_vi", "Vi", "Vi", '["Fighter"]', "Mana", "mana"),
        ("c_ori", "Orianna", "Orianna", '["Mage"]', "Mana", "mana"),
        ("c_rumble", "Rumble", "Rumble", '["Fighter"]', "Heat", "fury"),
        ("c_varus", "Varus", "Varus", '["Marksman"]', "Mana", "mana"),
        ("c_braum", "Braum", "Braum", '["Support","Tank"]', "Mana", "mana"),
        ("c_maokai", "Maokai", "Maokai", '["Tank"]', "Mana", "mana"),
        ("c_syndra", "Syndra", "Syndra", '["Mage"]', "Mana", "mana"),
        ("c_ornn", "Ornn", "Ornn", '["Tank"]', "Mana", "mana"),
        ("c_kaisa", "Kai'Sa", "Kaisa", '["Marksman"]', "Mana", "mana"),
        ("c_rell", "Rell", "Rell", '["Tank","Support"]', "Mana", "mana"),
    ]
    for cid, name, ddk, tags, pt, res in champ_defs:
        con.execute(
            "INSERT INTO champions VALUES (?, ?, ?, ?, ?, ?, '16.24.1')",
            [cid, name, ddk, tags, pt, res],
        )
    cname_map = {c[0]: c[1] for c in champ_defs}

    # 6 fearless Bo3 series between Team A ('tA') and Team B ('tB'), 2 games each (12
    # valid games)
    # tA picks Sejuani in G1 of the first 5 series (so g1_picks == 5 -> appears in
    # how_to_win!)
    for s_idx in range(1, 7):
        sid = "3000378" if s_idx == 1 else f"s-{s_idx}"
        day = 1 + s_idx
        started = f"2026-09-{day:02d}T20:00:00Z"
        con.execute(
            "INSERT INTO series VALUES (?, 'LCS - Split 3 2026', 'Playoffs', ?, "
            "'bo3', 'tA', 'tB', 1, 1, TRUE)",
            [sid, started],
        )
        for gnum in (1, 2):
            gid = f"{sid}-g{gnum}"
            # Alternate sides; series 1 uses red first selection
            blue_tid = "tA" if gnum == 1 else "tB"
            red_tid = "tB" if gnum == 1 else "tA"
            # In G1 tA wins; in G2 tA loses when it picked Sejuani in G1 (s_idx <=
            # 5), wins in s_idx == 6
            if gnum == 1:
                winner_tid = "tA"
            else:
                winner_tid = "tB" if s_idx <= 5 else "tA"

            con.execute(
                "INSERT INTO games VALUES (?, ?, ?, '16.17', ?, TRUE, 1800, ?, ?, ?, "
                "TRUE)",
                [gid, sid, gnum, started, winner_tid, blue_tid, red_tid],
            )

            if gnum == 1:
                ta_picks = [
                    "c_sej" if s_idx <= 5 else "c_vi",
                    "c_gnar",
                    "c_azir",
                    "c_jinx",
                    "c_naut",
                ]
                tb_picks = ["c_lee", "c_ksante", "c_ahri", "c_ez", "c_lulu"]
                ta_bans = ["c_rumble", "c_ori", "c_varus", "c_ahri", "c_lee"]
                tb_bans = ["c_syndra", "c_ornn", "c_kaisa", "c_azir", "c_jinx"]
            else:
                ta_picks = ["c_vi", "c_rumble", "c_ori", "c_varus", "c_braum"]
                tb_picks = ["c_maokai", "c_ornn", "c_syndra", "c_kaisa", "c_rell"]
                ta_bans = ["c_lee", "c_ksante", "c_lulu", "c_syndra", "c_kaisa"]
                tb_bans = ["c_sej", "c_gnar", "c_naut", "c_ori", "c_varus"]

            slots = slots_red_first if s_idx == 1 else slots_blue_first
            picks_by_side = {
                "blue": ta_picks if blue_tid == "tA" else tb_picks,
                "red": tb_picks if blue_tid == "tA" else ta_picks,
            }
            bans_by_side = {
                "blue": ta_bans if blue_tid == "tA" else tb_bans,
                "red": tb_bans if blue_tid == "tA" else ta_bans,
            }
            p_idx = {"blue": 0, "red": 0}
            b_idx = {"blue": 0, "red": 0}
            for seq, (kind, side) in enumerate(slots):
                tid = blue_tid if side == "blue" else red_tid
                if kind == "pick":
                    cid = picks_by_side[side][p_idx[side]]
                    p_idx[side] += 1
                else:
                    cid = bans_by_side[side][b_idx[side]]
                    b_idx[side] += 1
                con.execute(
                    "INSERT INTO draft_actions VALUES (?, ?, ?, ?, ?, ?, ?)",
                    [gid, seq, kind, tid, side, cid, cname_map[cid]],
                )

            # Rosters: order matches [jg, top, mid, bot, sup]
            roster_spec = [
                ("tA", "pA_jg", "AJungler", ta_picks[0]),
                ("tA", "pA_top", "ATop", ta_picks[1]),
                ("tA", "pA_mid", "AMid", ta_picks[2]),
                ("tA", "pA_bot", "ABot", ta_picks[3]),
                ("tA", "pA_sup", "ASup", ta_picks[4]),
                ("tB", "pB_jg", "BJungler", tb_picks[0]),
                ("tB", "pB_top", "BTop", tb_picks[1]),
                ("tB", "pB_mid", "BMid", tb_picks[2]),
                ("tB", "pB_bot", "BBot", tb_picks[3]),
                ("tB", "pB_sup", "BSup", tb_picks[4]),
            ]
            for tid, pid, pname, cid in roster_spec:
                con.execute(
                    "INSERT INTO rosters VALUES (?, ?, ?, ?, ?, ?)",
                    [gid, tid, pid, pname, cid, cname_map[cid]],
                )

            # Early positions for role inference + macro_paths
            for t in (95, 115, 135):
                # Team A: top start for jungler
                con.execute(
                    "INSERT INTO early_positions VALUES (?, 'pA_jg', ?, ?, ?)",
                    [gid, t, 3800.0, 7900.0],
                )
                con.execute(
                    "INSERT INTO early_positions VALUES (?, 'pA_top', ?, ?, ?)",
                    [gid, t, 2200.0, 12600.0],
                )
                con.execute(
                    "INSERT INTO early_positions VALUES (?, 'pA_mid', ?, ?, ?)",
                    [gid, t, 7400.0, 7400.0],
                )
                con.execute(
                    "INSERT INTO early_positions VALUES (?, 'pA_bot', ?, ?, ?)",
                    [gid, t, 12200.0, 2100.0],
                )
                con.execute(
                    "INSERT INTO early_positions VALUES (?, 'pA_sup', ?, ?, ?)",
                    [gid, t, 12350.0, 2250.0],
                )
                # Team B: bot start for jungler
                con.execute(
                    "INSERT INTO early_positions VALUES (?, 'pB_jg', ?, ?, ?)",
                    [gid, t, 7800.0, 4100.0],
                )
                con.execute(
                    "INSERT INTO early_positions VALUES (?, 'pB_top', ?, ?, ?)",
                    [gid, t, 2400.0, 12700.0],
                )
                con.execute(
                    "INSERT INTO early_positions VALUES (?, 'pB_mid', ?, ?, ?)",
                    [gid, t, 7600.0, 7600.0],
                )
                con.execute(
                    "INSERT INTO early_positions VALUES (?, 'pB_bot', ?, ?, ?)",
                    [gid, t, 12500.0, 2300.0],
                )
                con.execute(
                    "INSERT INTO early_positions VALUES (?, 'pB_sup', ?, ?, ?)",
                    [gid, t, 12650.0, 2450.0],
                )

            # Objectives & firsts
            con.execute(
                "INSERT INTO objectives VALUES (?, 'tA', 'grub', 375, NULL)",
                [gid],
            )
            con.execute(
                "INSERT INTO objectives VALUES (?, 'tB', 'dragon', 410, 'infernal')",
                [gid],
            )
            con.execute("INSERT INTO firsts VALUES (?, 'tA', 210, 'tB', 840)", [gid])

    con.close()


def test_build_and_export_round_trip_on_synthetic_corpus(tmp_path: Path) -> None:
    db_path = tmp_path / "synth.duckdb"
    out_dir = tmp_path / "export"
    _seed_synthetic_corpus(db_path)

    teams_map = {"tA": "Cloud9 Kia", "tB": "LYON"}
    report = run_build(data_dir=tmp_path, db_path=db_path, teams_map=teams_map)
    assert report.aggregates is not None
    assert report.aggregates.role_stats.assignment_rate == pytest.approx(1.0)

    con = duckdb.connect(str(db_path), read_only=True)
    try:
        # how_to_win: tA picked Sejuani in 5 of 6 G1s -> appears with
        # g2_after_g1_pick_wr == 0.0 (0/5)
        htw = con.execute(
            "SELECT g1_picks, g1_available_n, g2_after_g1_pick_wins, "
            "g2_after_g1_pick_n, g2_not_picked_g1_wins, g2_not_picked_g1_n FROM "
            "how_to_win WHERE team_id='tA' AND champion_id='c_sej'",
        ).fetchone()
        assert htw == (5, 6, 0, 5, 1, 1)

        # first_pick_priority: check blue and red first picks & first_selection counts
        fp_ta_blue = con.execute(
            "SELECT champion_id, count, team_side_games, first_selection_count FROM "
            "first_pick_priority WHERE team_id='tA' AND side='blue' AND "
            "action_kind='first_pick' ORDER BY count DESC",
        ).fetchall()
        assert fp_ta_blue[0][0] == "c_sej"
        assert fp_ta_blue[0][1] == 5
        assert fp_ta_blue[0][2] == 6
        # Series 1 had red first selection, series 2..5 had blue first selection -> 4
        # first selections on Sejuani
        assert fp_ta_blue[0][3] == 4

        # target_bans: phase 2 bans hit opposing players' top-5 comfort champs
        tb_row = con.execute("SELECT COUNT(*) FROM target_bans").fetchone()
        assert tb_row is not None and tb_row[0] > 0

        # macro_paths: pA_jg starts top, pB_jg starts bot
        pa_starts = con.execute(
            "SELECT SUM(top_starts), SUM(bot_starts) FROM macro_path_starts WHERE "
            "player_id='pA_jg'",
        ).fetchone()
        pb_starts = con.execute(
            "SELECT SUM(top_starts), SUM(bot_starts) FROM macro_path_starts WHERE "
            "player_id='pB_jg'",
        ).fetchone()
        assert pa_starts == (12, 0)
        assert pb_starts == (0, 12)

        # macro_objectives: tA always took grub first and first blood, tB always took
        # dragon first and first tower
        mo_ta = con.execute(
            "SELECT first_obj_grub, first_obj_dragon, first_blood_rate, "
            "first_tower_rate FROM macro_objectives WHERE team_id='tA'",
        ).fetchone()
        assert mo_ta == (12, 0, 1.0, 0.0)

        # model_games: 12 rows with ordered picks
        mg_row = con.execute("SELECT COUNT(*) FROM model_games").fetchone()
        assert mg_row is not None and mg_row[0] == 12
        first_sel_row = con.execute(
            "SELECT first_selection_side FROM model_games WHERE game_id='3000378-g1'",
        ).fetchone()
        assert first_sel_row is not None and first_sel_row[0] == "red"
    finally:
        con.close()

    # Export round-trip + policy validation
    exp_summary = run_export(
        data_dir=tmp_path,
        db_path=db_path,
        out_dir=out_dir,
        demo_series_id="3000378",
        teams_map=teams_map,
    )
    assert exp_summary.demo_series_id == "3000378"
    assert exp_summary.demo_games_n == 2
    sizes = validate_export_directory(out_dir)
    assert "manifest.json" in sizes
    assert "demo_series.json" in sizes

    manifest = json.loads((out_dir / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["ddVersion"] == "16.24.1"
    assert manifest["coverage"]["games"] == 12
    assert len(manifest["patchWindows"]) == 1
    assert manifest["patchWindows"][0]["id"] == "2026-S3"

    demo = json.loads((out_dir / "demo_series.json").read_text(encoding="utf-8"))
    assert demo["seriesId"] == "3000378"
    assert demo["games"][0]["firstSelectionSide"] == "red"
    assert len(demo["games"][0]["actions"]) == 20


def test_pruning_rolls_low_sample_rows_into_other_bucket() -> None:
    tc_table = {
        "columns": TEAM_CHAMP_COLUMNS,
        "rows": [
            # Kept: n=2
            [
                "t1",
                "c_keep",
                "15.1",
                "2025-S1",
                "blue",
                "1",
                2,
                0,
                1,
                5,
                0.04,
                0.0,
                0.02,
                0.1,
            ],
    # Pruned into other: n=1, w=0.02 < 0.05
    [
        "t1",
        "c_old1",
        "15.1",
        "2025-S1",
        "blue",
        "1",
        1,
        0,
        1,
        5,
        0.02,
        0.0,
        0.02,
        0.1,
    ],
    # Pruned into same other bucket: n=1, w=0.02 < 0.05
    [
        "t1",
        "c_old2",
        "15.1",
        "2025-S1",
        "blue",
        "1",
        0,
        1,
        0,
        5,
        0.0,
        0.02,
        0.0,
        0.1,
    ],
        ],
    }
    pruned_tc, n_pruned = prune_team_champ_table(tc_table, weight_threshold=0.05)
    assert n_pruned == 2
    assert len(pruned_tc["rows"]) == 2
    other_row = next(r for r in pruned_tc["rows"] if r[1] == "other")
    assert other_row[6] == 1  # picks summed
    assert other_row[7] == 1  # bans summed
    assert other_row[8] == 1  # wins summed
    assert math.isclose(other_row[10], 0.02)
    assert math.isclose(other_row[11], 0.02)

    pc_table = {
        "columns": PLAYER_CHAMP_COLUMNS,
        "rows": [
            ["p1", "mid", "c_keep", "16.17", "2026-S3", 1, 1, 0.9, 0.9],
            ["p1", "mid", "c_old1", "15.1", "2025-S1", 1, 1, 0.02, 0.02],
            ["p1", "mid", "c_old2", "15.1", "2025-S1", 1, 0, 0.02, 0.0],
        ],
    }
    pruned_pc, n_pruned_pc = prune_player_champ_table(pc_table, weight_threshold=0.05)
    assert n_pruned_pc == 2
    assert len(pruned_pc["rows"]) == 2
    other_pc = next(r for r in pruned_pc["rows"] if r[2] == "other")
    assert other_pc[5] == 2  # games
    assert other_pc[6] == 1  # wins
