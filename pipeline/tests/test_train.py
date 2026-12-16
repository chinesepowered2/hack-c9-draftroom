"""Unit and integration tests for win probability training, Elo, shrinkage,
time split, and gates."""

from __future__ import annotations

import json
import math
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from draftroom.config import DEFAULT_PARITY_FIXTURE_PATH
from draftroom.db import connect
from draftroom.export import BANNED_EXPORT_KEYS, run_export, validate_export_directory
from draftroom.train import (
    CHAMP_PATCH_MIN_GAMES,
    CHAMP_STRENGTH_K,
    COMFORT_K,
    ELO_K,
    ELO_START,
    FEATURE_NAMES,
    GameRecord,
    MATCHUP_K,
    ModelSanityGateError,
    ap_ad_weights,
    build_inference_features,
    champ_strength_rate,
    check_sanity_gates,
    compute_chronological_elo,
    decay_elo_toward_mean,
    elo_expected_score,
    lookup_matchup_edge,
    predict_ensemble_single,
    quantile_linear,
    run_train,
    shrunk_rate,
    side_composition_features,
    split_games_by_time,
)


def _make_game(
    game_id: str,
    series_id: str,
    game_number: int,
    started_at: str,
    blue_team: str,
    red_team: str,
    winner_team: str,
    patch: str = "16.1",
) -> GameRecord:
    return GameRecord(
        game_id=game_id,
        series_id=series_id,
        game_number=game_number,
        started_at=started_at,
        patch=patch,
        blue_team_id=blue_team,
        red_team_id=red_team,
        winner_team_id=winner_team,
        first_selection_side="blue",
        blue_picks=(),
        red_picks=(),
    )


def test_elo_chronology_no_leakage_and_time_decay() -> None:
    """Elo must process games chronologically regardless of input order, use strictly
    pre-game ratings without future leakage, and decay toward 1500 over time gaps."""
    g1 = _make_game("g1", "s1", 1, "2026-01-01T12:00:00Z", "T1", "T2", "T1")
    g2 = _make_game("g2", "s1", 2, "2026-01-01T13:00:00Z", "T2", "T1", "T2")
    g3 = _make_game("g3", "s2", 1, "2026-07-01T12:00:00Z", "T1", "T2", "T1")

    # Pass intentionally unsorted games to prove chronological sorting
    per_game_a, final_a = compute_chronological_elo([g3, g1, g2], half_life_days=180.0)
    per_game_b, final_b = compute_chronological_elo([g1, g2, g3], half_life_days=180.0)
    assert per_game_a == per_game_b
    assert final_a == final_b

    # Game 1 starts at exact 1500 vs 1500
    r1 = per_game_a[0]
    assert r1["game_id"] == "g1"
    assert r1["pre_blue_elo"] == pytest.approx(ELO_START)
    assert r1["pre_red_elo"] == pytest.approx(ELO_START)
    # T1 wins against equal opponent -> +K/2 = +12
    assert r1["post_blue_elo"] == pytest.approx(ELO_START + ELO_K * 0.5)
    assert r1["post_red_elo"] == pytest.approx(ELO_START - ELO_K * 0.5)

    # Changing future g3 outcome must NOT change g1 or g2 pre-game ratings (zero
    # leakage)
    g3_flipped = _make_game("g3", "s2", 1, "2026-07-01T12:00:00Z", "T1", "T2", "T2")
    per_game_flipped, _ = compute_chronological_elo(
        [g1, g2, g3_flipped],
        half_life_days=180.0,
    )
    assert per_game_flipped[0]["pre_blue_elo"] == pytest.approx(
        per_game_a[0]["pre_blue_elo"],
    )
    assert per_game_flipped[1]["pre_blue_elo"] == pytest.approx(
        per_game_a[1]["pre_blue_elo"],
    )
    assert per_game_flipped[2]["pre_blue_elo"] == pytest.approx(
        per_game_a[2]["pre_blue_elo"],
    )
    assert per_game_flipped[2]["post_blue_elo"] != pytest.approx(
        per_game_a[2]["post_blue_elo"],
    )

    # Time decay: after ~181 days (~1 half-life), rating moves roughly halfway back
    # to 1500
    decayed = decay_elo_toward_mean(1600.0, 180.0, mean=1500.0, half_life_days=180.0)
    assert decayed == pytest.approx(1550.0, abs=1e-9)
    assert elo_expected_score(1500.0, 1500.0) == pytest.approx(0.5)


def test_shrinkage_and_patch_season_fallback() -> None:
    """Champion strength uses k=20 and falls back from patch (<30 games) to season
    then overall."""
    assert shrunk_rate(0.0, 0.0, CHAMP_STRENGTH_K) == pytest.approx(0.5)
    assert shrunk_rate(10.0, 10.0, CHAMP_STRENGTH_K) == pytest.approx(20.0 / 30.0)
    assert shrunk_rate(4.0, 8.0, COMFORT_K) == pytest.approx(0.5)
    assert shrunk_rate(8.0, 8.0, COMFORT_K) == pytest.approx(12.0 / 16.0)

    by_patch = {
        "16.2": {
            "c_hot": (CHAMP_PATCH_MIN_GAMES, 24),  # >= 30 games -> use patch
            "c_low": (CHAMP_PATCH_MIN_GAMES - 1, 29),  # < 30 games -> must fall back
        },
    }
    by_season = {
        "16": {
            "c_hot": (100, 50),
            "c_low": (40, 20),  # 50% season rate
        },
    }
    overall = {
        "c_old": (10, 8),
    }

    wr_hot = champ_strength_rate(
        "c_hot", "16.2", by_patch=by_patch, by_season=by_season, overall=overall,
    )
    assert wr_hot == pytest.approx((24.0 + 10.0) / (30.0 + 20.0))

    wr_low = champ_strength_rate(
        "c_low", "16.2", by_patch=by_patch, by_season=by_season, overall=overall,
    )
    assert wr_low == pytest.approx((20.0 + 10.0) / (40.0 + 20.0))

    wr_old = champ_strength_rate(
        "c_old", "17.1", by_patch=by_patch, by_season=by_season, overall=overall,
    )
    assert wr_old == pytest.approx((8.0 + 10.0) / (10.0 + 20.0))

    wr_unknown = champ_strength_rate(
        "c_missing", "16.2", by_patch=by_patch, by_season=by_season, overall=overall,
    )
    assert wr_unknown == pytest.approx(0.5)


def test_matchup_edge_threshold_and_antisymmetry() -> None:
    """Matchups require n>=3, shrink with k=10, and satisfy edge(A,B) == -edge(B,A)."""
    by_role = {
        "mid": {
            "champA|champB": (10, 8),
            "champA|champC": (2, 2),  # below n>=3 threshold
        },
    }
    edge_ab = lookup_matchup_edge("mid", "champA", "champB", by_role)
    edge_ba = lookup_matchup_edge("mid", "champB", "champA", by_role)
    expected = (8.0 + 0.5 * MATCHUP_K) / (10.0 + MATCHUP_K) - 0.5
    assert edge_ab == pytest.approx(expected)
    assert edge_ba == pytest.approx(-expected)
    assert lookup_matchup_edge("mid", "champA", "champC", by_role) == 0.0
    assert lookup_matchup_edge("top", "champA", "champB", by_role) == 0.0


def test_composition_features_and_ap_ad_balance() -> None:
    """Composition helper counts all 6 tags, engage presence, and AP/AD mixed
    balance."""
    meta = {
        "mage": {"tags": ["Mage"], "partype": "Mana"},
        "adc": {"tags": ["Marksman"], "partype": "Mana"},
        "tank": {"tags": ["Tank", "Support"], "partype": "Mana"},
    }
    assert ap_ad_weights(["Mage"], "Mana") == (1.0, 0.0)
    assert ap_ad_weights(["Marksman"], "Mana") == (0.0, 1.0)

    # Single pick has balance = 0.0 and no engage if Mage
    single = side_composition_features(["mage"], meta)
    assert single[2] == 1.0  # mage
    assert single[6] == 0.0  # balance
    assert single[7] == 0.0  # engage

    # 1 Mage + 1 Marksman -> perfect 50/50 AP/AD balance = 1.0, engage = 0.0
    duo = side_composition_features(["mage", "adc"], meta)
    assert duo[6] == pytest.approx(1.0)
    assert duo[7] == 0.0

    # Adding Tank enables engage = 1.0
    trio = side_composition_features(["mage", "adc", "tank"], meta)
    assert trio[0] == 1.0  # tank
    assert trio[5] == 1.0  # support
    assert trio[7] == 1.0  # engage


def test_split_by_time_ordering_and_series_boundary() -> None:
    """Time split strictly separates earlier train games from later holdout games."""
    base = datetime(2026, 1, 1, 12, 0, tzinfo=timezone.utc)
    games: list[GameRecord] = []
    # Create 10 series of 2 games each = 20 games
    for s_idx in range(10):
        for g_no in (1, 2):
            dt = base + timedelta(days=s_idx, hours=g_no)
            games.append(
                _make_game(
                    f"g_{s_idx}_{g_no}",
                    f"s_{s_idx}",
                    g_no,
                    dt.isoformat().replace("+00:00", "Z"),
                    "T1",
                    "T2",
                    "T1",
                ),
            )

    # Shuffle order before splitting
    shuffled = list(reversed(games))
    train_g, holdout_g = split_games_by_time(
        shuffled,
        holdout_frac=0.2,
        align_series=True,
    )
    assert len(train_g) + len(holdout_g) == len(games)
    assert max(g.started_at for g in train_g) < min(g.started_at for g in holdout_g)
    assert set(g.series_id for g in train_g).isdisjoint(
        set(g.series_id for g in holdout_g),
    )

    with pytest.raises(ValueError):
        split_games_by_time([games[0]])


def test_sanity_gates_pass_and_fail() -> None:
    """Sanity gates enforce logLoss < 0.68, slope in [0.7, 1.3], and no NaNs."""
    healthy_metrics = {"logLoss": 0.62, "calibrationSlope": 1.05}
    healthy_model = {
        "scaler": {"mu": [0.0], "sigma": [1.0]},
        "members": [{"coef": [0.5], "intercept": 0.0, "calA": 1.0, "calB": 0.0}],
    }
    check_sanity_gates(healthy_metrics, healthy_model)

    with pytest.raises(ModelSanityGateError, match="log loss"):
        check_sanity_gates({"logLoss": 0.69, "calibrationSlope": 1.0}, healthy_model)

    with pytest.raises(ModelSanityGateError, match="calibration slope"):
        check_sanity_gates({"logLoss": 0.62, "calibrationSlope": 1.45}, healthy_model)

    with pytest.raises(ModelSanityGateError, match="calibration slope"):
        check_sanity_gates({"logLoss": 0.62, "calibrationSlope": 0.55}, healthy_model)

    nan_model = {
        "scaler": {"mu": [float("nan")], "sigma": [1.0]},
        "members": [{"coef": [0.5], "intercept": 0.0, "calA": 1.0, "calB": 0.0}],
    }
    with pytest.raises(ModelSanityGateError, match="Non-finite"):
        check_sanity_gates(healthy_metrics, nan_model)


def test_synthetic_train_and_export_roundtrip(tmp_path: Path) -> None:
    """Train on a synthetic DuckDB with clear Elo signal, verify tables, gates,
    report, and export."""
    db_path = tmp_path / "synth.duckdb"
    con = connect(db_path)

    # Create auxiliary tables expected by train + export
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
    con.execute(
        """
        CREATE TABLE model_games
        (
            game_id              VARCHAR PRIMARY KEY,
            series_id            VARCHAR,
            date                 VARCHAR,
            patch                VARCHAR,
            patch_window         VARCHAR,
            league               VARCHAR,
            year                 INTEGER,
            blue_team_id         VARCHAR,
            red_team_id          VARCHAR,
            winner_side          VARCHAR,
            first_selection_side VARCHAR,
            game_number          INTEGER,
            blue_picks_json      VARCHAR,
            red_picks_json       VARCHAR
        )
        """,
    )

    roles = ["top", "jungle", "mid", "bot", "support"]
    tag_sets = [
        '["Tank","Fighter"]',
        '["Fighter"]',
        '["Mage"]',
        '["Marksman"]',
        '["Tank","Support"]',
    ]
    for i in range(20):
        con.execute(
            "INSERT INTO champions VALUES (?, ?, ?, ?, ?, ?, ?)",
            (
                f"c{i:02d}",
                f"Champ{i}",
                f"Champ{i}",
                tag_sets[i % 5],
                "Mana",
                "mana",
                "16.1",
            ),
        )

    # 4 teams with clear skill separation so synthetic model clears sanity gates cleanly
    team_skill = {"T_TOP": 2.0, "T_HIGH": 0.8, "T_MID": -0.6, "T_LOW": -2.0}
    teams = list(team_skill.keys())
    rng = np.random.default_rng(123)
    base_dt = datetime(2025, 3, 1, 12, 0, tzinfo=timezone.utc)

    n_games = 120
    for g_idx in range(n_games):
        sid = f"S{g_idx // 2:03d}"
        gnum = (g_idx % 2) + 1
        gid = f"G{g_idx:04d}"
        dt = (base_dt + timedelta(days=g_idx * 2)).isoformat().replace("+00:00", "Z")
        b_idx = int(rng.integers(0, len(teams)))
        r_idx = (b_idx + 1 + int(rng.integers(0, len(teams) - 1))) % len(teams)
        b_tid, r_tid = teams[b_idx], teams[r_idx]
        p_blue = 1.0 / (1.0 + math.exp(-(team_skill[b_tid] - team_skill[r_tid] + 0.1)))
        blue_won = bool(rng.random() < p_blue)
        winner_tid = b_tid if blue_won else r_tid
        winner_side = "blue" if blue_won else "red"

        if gnum == 1:
            con.execute(
                "INSERT INTO series VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (sid, "LCS 2026", "Split", dt, "bo3", b_tid, r_tid, 1, 0, True),
            )
        con.execute(
            "INSERT INTO games VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (gid, sid, gnum, "16.1", dt, True, 1800, winner_tid, b_tid, r_tid, True),
        )

        # Pick 10 distinct champions
        perm = rng.permutation(20)
        b_picks = []
        r_picks = []
        for slot in range(5):
            bcid = f"c{int(perm[slot]):02d}"
            rcid = f"c{int(perm[slot + 5]):02d}"
            b_picks.append({
                "championId": bcid,
                "championName": bcid,
                "playerId": f"{b_tid}_p{slot}",
                "role": roles[slot],
                "seq": 6 + slot,
            })
            r_picks.append({
                "championId": rcid,
                "championName": rcid,
                "playerId": f"{r_tid}_p{slot}",
                "role": roles[slot],
                "seq": 11 + slot,
            })

        # Insert 6 bans + 10 picks
        for b_i in range(6):
            side = "blue" if b_i % 2 == 0 else "red"
            tid = b_tid if side == "blue" else r_tid
            cid = f"c{int(perm[10 + b_i]):02d}"
            con.execute(
                "INSERT INTO draft_actions VALUES (?, ?, ?, ?, ?, ?, ?)",
                (gid, b_i, "ban", tid, side, cid, cid),
            )
        pick_order = [
            ("blue", 0), ("red", 0), ("red", 1), ("blue", 1), ("blue", 2),
            ("red", 2), ("red", 3), ("blue", 3), ("blue", 4), ("red", 4),
        ]
        for step_i, (side, slot) in enumerate(pick_order):
            tid = b_tid if side == "blue" else r_tid
            cid = b_picks[slot]["championId"] if side == "blue" else r_picks[slot][
                "championId"
            ]
            con.execute(
                "INSERT INTO draft_actions VALUES (?, ?, ?, ?, ?, ?, ?)",
                (gid, 6 + step_i, "pick", tid, side, cid, cid),
            )

        con.execute(
            "INSERT INTO model_games VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                gid, sid, dt, "16.1", "2026-S1", "LCS", 2026,
                b_tid, r_tid, winner_side, "blue", gnum,
                json.dumps(b_picks), json.dumps(r_picks),
            ),
        )

    con.close()

    report_path = tmp_path / "train-report.json"
    parity_path = tmp_path / "parity.json"
    summary = run_train(
        db_path=db_path,
        report_path=report_path,
        parity_path=parity_path,
        bootstrap_b=8,
        seed=7,
        enforce_gates=True,
    )
    assert summary.feature_count == len(FEATURE_NAMES)
    assert summary.ensemble_size == 8
    assert summary.full_draft_metrics["logLoss"] < 0.68
    assert report_path.exists()
    assert parity_path.exists()

    parity = json.loads(parity_path.read_text(encoding="utf-8"))
    assert parity["caseCount"] == 12
    assert len(parity["cases"]) == 12
    for case in parity["cases"]:
        assert len(case["expectedFeatures"]) == len(FEATURE_NAMES)
        pred = case["expectedPrediction"]
        assert 0.0 <= pred["lo"] <= pred["p"] <= pred["hi"] <= 1.0

    # Export and validate policy
    out_dir = tmp_path / "export"
    run_export(
        data_dir=tmp_path,
        db_path=db_path,
        out_dir=out_dir,
        teams_map={t: t for t in teams},
    )
    sizes = validate_export_directory(out_dir)
    for fname in ("model.json", "elo.json", "champ_strength.json", "matchups.json"):
        assert fname in sizes

    # Verify build_inference_features + predict_ensemble_single matches parity cases
    model_json = json.loads((out_dir / "model.json").read_text(encoding="utf-8"))
    elo_json = json.loads((out_dir / "elo.json").read_text(encoding="utf-8"))
    cs_json = json.loads((out_dir / "champ_strength.json").read_text(encoding="utf-8"))
    m_json = json.loads((out_dir / "matchups.json").read_text(encoding="utf-8"))
    champs_list = json.loads((out_dir / "champions.json").read_text(encoding="utf-8"))
    champ_meta_map = {
        c["id"]: {"tags": c["tags"], "partype": c["partype"]} for c in champs_list
    }
    cs_lookup = {
        "minPatchGames": cs_json["minPatchGames"],
        "shrinkageK": cs_json["shrinkageK"],
        "byPatch": {p: {c: (v[0], v[1]) for c, v in d.items()} for p, d in
            cs_json["byPatch"].items()},
        "bySeason": {s: {c: (v[0], v[1]) for c, v in d.items()} for s, d in
            cs_json["bySeason"].items()},
        "overall": {c: (v[0], v[1]) for c, v in cs_json["overall"].items()},
    }
    m_lookup = {
        "minGames": m_json["minGames"],
        "shrinkageK": m_json["shrinkageK"],
        "byRole": {r: {k: (v[0], v[1]) for k, v in d.items()} for r, d in
            m_json["byRole"].items()},
    }
    for case in parity["cases"]:
        feats = build_inference_features(
            case["input"],
            elo_map=elo_json,
            champ_strength=cs_lookup,
            matchups=m_lookup,
            champ_meta=champ_meta_map,
            player_comfort={},
        )
        assert feats == pytest.approx(case["expectedFeatures"], abs=1e-12)
        pred = predict_ensemble_single(feats, model_json)
        assert pred["p"] == pytest.approx(case["expectedPrediction"]["p"], abs=1e-12)
        assert pred["lo"] == pytest.approx(case["expectedPrediction"]["lo"], abs=1e-12)
        assert pred["hi"] == pytest.approx(case["expectedPrediction"]["hi"], abs=1e-12)


def test_quantile_linear_matches_numpy() -> None:
    vals = sorted([0.12, 0.25, 0.31, 0.44, 0.51, 0.58, 0.62, 0.77, 0.89])
    for q in (10.0, 50.0, 90.0):
        assert quantile_linear(vals, q) == pytest.approx(
            float(np.percentile(vals, q)),
            abs=1e-12,
        )


def test_real_parity_fixture_policy_and_shape() -> None:
    """Verify the generated real parity fixture exists, has 12 cases, and no banned
    keys."""
    assert DEFAULT_PARITY_FIXTURE_PATH.exists(), (f"Missing "
                                                  f"{DEFAULT_PARITY_FIXTURE_PATH}")
    payload = json.loads(DEFAULT_PARITY_FIXTURE_PATH.read_text(encoding="utf-8"))
    assert payload["caseCount"] == 12
    assert len(payload["cases"]) == 12
    assert payload["featureNames"] == list(FEATURE_NAMES)

    def _check_no_banned(obj: Any) -> None:
        if isinstance(obj, dict):
            for k, v in obj.items():
                assert k not in BANNED_EXPORT_KEYS
                _check_no_banned(v)
        elif isinstance(obj, list):
            for item in obj:
                _check_no_banned(item)

    _check_no_banned(payload)
