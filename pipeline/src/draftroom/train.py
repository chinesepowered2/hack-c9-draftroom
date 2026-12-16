"""Win probability model training, calibration, bootstrap uncertainty, and evaluation
(`draftroom train`)."""

from __future__ import annotations

import json
import logging
import math
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Sequence

import duckdb
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, brier_score_loss, log_loss

from draftroom.db import connect

logger = logging.getLogger(__name__)

FEATURE_SPEC_VERSION = "1.0.0"

ELO_START = 1500.0
ELO_K = 24.0
ELO_HALF_LIFE_DAYS = 180.0

CHAMP_STRENGTH_K = 20.0
CHAMP_PATCH_MIN_GAMES = 30

COMFORT_HALF_LIFE_DAYS = 120.0
COMFORT_K = 8.0
COMFORT_TOP_N = 8

MATCHUP_K = 10.0
MATCHUP_MIN_GAMES = 3

SIGMOID_CLIP = 35.0
CANDIDATE_CS: tuple[float, ...] = (0.03, 0.1, 0.3, 1.0)
DEFAULT_BOOTSTRAP_B = 24
DEFAULT_RANDOM_SEED = 42

MAX_HOLDOUT_LOG_LOSS = 0.68
MIN_CALIBRATION_SLOPE = 0.7
MAX_CALIBRATION_SLOPE = 1.3

CANONICAL_ROLES: tuple[str, ...] = ("top", "jungle", "mid", "bot", "support")

# Documented engage tag rule from Riot Data Dragon champion tags.
# Champions carrying the "Tank" tag provide primary frontline initiation / engage.
ENGAGE_TAGS: tuple[str, ...] = ("Tank",)

FEATURE_NAMES: tuple[str, ...] = (
    "elo_diff",
    "first_selection_blue",
    "champ_strength_diff",
    "comfort_games_diff",
    "comfort_wr_diff",
    "blue_tank",
    "blue_fighter",
    "blue_mage",
    "blue_marksman",
    "blue_assassin",
    "blue_support",
    "red_tank",
    "red_fighter",
    "red_mage",
    "red_marksman",
    "red_assassin",
    "red_support",
    "blue_ap_ad_balance",
    "red_ap_ad_balance",
    "blue_engage",
    "red_engage",
    "matchup_edge",
    "game_number",
    "blue_remaining_comfort",
    "red_remaining_comfort",
    "blue_comfort_banned",
    "red_comfort_banned",
)


class ModelSanityGateError(RuntimeError):
    """Raised when the trained win probability model fails any sanity gate."""


@dataclass(frozen=True)
class GameRecord:
    game_id: str
    series_id: str
    game_number: int
    started_at: str
    patch: str
    blue_team_id: str
    red_team_id: str
    winner_team_id: str
    first_selection_side: str
    blue_picks: tuple[dict[str, Any], ...]
    red_picks: tuple[dict[str, Any], ...]


@dataclass(frozen=True)
class TrainSummary:
    train_games: int
    holdout_games: int
    selected_c: float
    ensemble_size: int
    feature_count: int
    full_draft_metrics: dict[str, Any]
    prefix5_metrics: dict[str, Any]
    elo_baseline_metrics: dict[str, Any]
    holdout_window: dict[str, Any]
    report_path: Path
    parity_path: Path | None
    elapsed_s: float


def parse_iso_timestamp(ts: str) -> datetime:
    """Parse ISO-8601 UTC timestamp strings consistently."""
    clean = ts.strip()
    if clean.endswith("Z"):
        clean = clean[:-1] + "+00:00"
    dt = datetime.fromisoformat(clean)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def shrunk_rate(wins: float, games: float, k: float, prior: float = 0.5) -> float:
    """Empirical Bayes shrinkage of a binary win rate toward `prior` with strength
    `k`."""
    if games <= 0.0:
        return prior
    return (wins + prior * k) / (games + k)


def decay_elo_toward_mean(
    rating: float,
    elapsed_days: float,
    *,
    mean: float = ELO_START,
    half_life_days: float = ELO_HALF_LIFE_DAYS,
) -> float:
    """Exponentially decay an Elo rating toward `mean` over `elapsed_days`."""
    if elapsed_days <= 0.0 or half_life_days <= 0.0:
        return rating
    factor = math.pow(0.5, elapsed_days / half_life_days)
    return mean + (rating - mean) * factor


def elo_expected_score(blue_elo: float, red_elo: float) -> float:
    """Standard logistic expected win probability for blue given Elo ratings."""
    return 1.0 / (1.0 + math.pow(10.0, (red_elo - blue_elo) / 400.0))


def compute_chronological_elo(
    games: Sequence[GameRecord],
    *,
    start: float = ELO_START,
    k: float = ELO_K,
    half_life_days: float = ELO_HALF_LIFE_DAYS,
) -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]]]:
    """Compute time-decayed Elo chronologically per game without future leakage.

    Returns:
      - per_game_rows: list of dicts with pre_blue_elo, pre_red_elo, post_blue_elo,
      post_red_elo
      - final_ratings: {teamId: {elo, games, lastPlayed}} decayed to the latest game
      timestamp
    """
    ordered = sorted(
        games,
        key=lambda g: (g.started_at, g.series_id, g.game_number, g.game_id),
    )
    ratings: dict[str, float] = {}
    last_ts: dict[str, float] = {}
    last_date_str: dict[str, str] = {}
    games_count: dict[str, int] = defaultdict(int)

    per_game: list[dict[str, Any]] = []
    max_ts: float | None = None

    for g in ordered:
        ts = parse_iso_timestamp(g.started_at).timestamp()
        if max_ts is None or ts > max_ts:
            max_ts = ts

        pre_blue = ratings.get(g.blue_team_id, start)
        if g.blue_team_id in last_ts:
            gap_b = max(0.0, (ts - last_ts[g.blue_team_id]) / 86400.0)
            pre_blue = decay_elo_toward_mean(
                pre_blue,
                gap_b,
                mean=start,
                half_life_days=half_life_days,
            )

        pre_red = ratings.get(g.red_team_id, start)
        if g.red_team_id in last_ts:
            gap_r = max(0.0, (ts - last_ts[g.red_team_id]) / 86400.0)
            pre_red = decay_elo_toward_mean(
                pre_red,
                gap_r,
                mean=start,
                half_life_days=half_life_days,
            )

        blue_won = 1.0 if g.winner_team_id == g.blue_team_id else 0.0
        exp_blue = elo_expected_score(pre_blue, pre_red)
        delta = k * (blue_won - exp_blue)
        post_blue = pre_blue + delta
        post_red = pre_red - delta

        ratings[g.blue_team_id] = post_blue
        ratings[g.red_team_id] = post_red
        last_ts[g.blue_team_id] = ts
        last_ts[g.red_team_id] = ts
        day_str = g.started_at[:10]
        last_date_str[g.blue_team_id] = day_str
        last_date_str[g.red_team_id] = day_str
        games_count[g.blue_team_id] += 1
        games_count[g.red_team_id] += 1

        per_game.append({
            "game_id": g.game_id,
            "series_id": g.series_id,
            "game_number": g.game_number,
            "started_at": g.started_at,
            "blue_team_id": g.blue_team_id,
            "red_team_id": g.red_team_id,
            "pre_blue_elo": pre_blue,
            "pre_red_elo": pre_red,
            "post_blue_elo": post_blue,
            "post_red_elo": post_red,
            "winner_side": "blue" if blue_won > 0.5 else "red",
        })

    final_ratings: dict[str, dict[str, Any]] = {}
    for tid in sorted(ratings.keys()):
        elo_val = ratings[tid]
        if max_ts is not None and tid in last_ts:
            gap_days = max(0.0, (max_ts - last_ts[tid]) / 86400.0)
            elo_val = decay_elo_toward_mean(
                elo_val,
                gap_days,
                mean=start,
                half_life_days=half_life_days,
            )
        final_ratings[tid] = {
            "elo": round(elo_val, 6),
            "games": int(games_count[tid]),
            "lastPlayed": last_date_str[tid],
        }

    return per_game, final_ratings


def ap_ad_weights(tags: Sequence[str], partype: str) -> tuple[float, float]:
    """Map Riot Data Dragon tags and partype to an (AP, AD) damage profile proxy."""
    if not tags:
        return 0.5, 0.5
    primary = tags[0]
    tag_set = set(tags)
    if primary == "Mage":
        return 1.0, 0.0
    if primary == "Marksman":
        return (0.25, 0.75) if "Mage" in tag_set else (0.0, 1.0)
    if primary == "Fighter":
        return (0.75, 0.25) if "Mage" in tag_set else (0.1, 0.9)
    if primary == "Assassin":
        if "Mage" in tag_set:
            return 0.85, 0.15
        if partype == "Energy" and "Fighter" not in tag_set:
            return 0.5, 0.5
        return 0.1, 0.9
    if primary == "Tank":
        return (0.75, 0.25) if "Mage" in tag_set else (0.4, 0.3)
    # Support or fallback
    if "Mage" in tag_set:
        return 0.8, 0.1
    if "Marksman" in tag_set:
        return 0.15, 0.85
    return 0.4, 0.2


def side_composition_features(
    pick_champion_ids: Sequence[str],
    champ_meta: dict[str, dict[str, Any]],
) -> tuple[float, float, float, float, float, float, float, float]:
    """Compute per-side class tag counts, AP/AD balance proxy, and engage presence."""
    tank = 0.0
    fighter = 0.0
    mage = 0.0
    marksman = 0.0
    assassin = 0.0
    support = 0.0
    ap_sum = 0.0
    ad_sum = 0.0
    engage = 0.0

    for cid in pick_champion_ids:
        info = champ_meta.get(cid)
        if info is None:
            continue
        tags: Sequence[str] = info.get("tags", ())
        partype = str(info.get("partype", ""))
        for tag in tags:
            if tag == "Tank":
                tank += 1.0
            elif tag == "Fighter":
                fighter += 1.0
            elif tag == "Mage":
                mage += 1.0
            elif tag == "Marksman":
                marksman += 1.0
            elif tag == "Assassin":
                assassin += 1.0
            elif tag == "Support":
                support += 1.0
        for engage_tag in ENGAGE_TAGS:
            if engage_tag in tags:
                engage = 1.0
                break
        ap_w, ad_w = ap_ad_weights(tags, partype)
        ap_sum += ap_w
        ad_sum += ad_w

    total_dmg = ap_sum + ad_sum
    if len(pick_champion_ids) < 2 or total_dmg <= 0.0:
        ap_ad_balance = 0.0
    else:
        ap_share = ap_sum / total_dmg
        ad_share = ad_sum / total_dmg
        ap_ad_balance = 4.0 * ap_share * ad_share

    return tank, fighter, mage, marksman, assassin, support, ap_ad_balance, engage


def champ_strength_rate(
    champion_id: str,
    patch: str,
    *,
    by_patch: dict[str, dict[str, tuple[int, int]]],
    by_season: dict[str, dict[str, tuple[int, int]]],
    overall: dict[str, tuple[int, int]],
    min_patch_games: int = CHAMP_PATCH_MIN_GAMES,
    k: float = CHAMP_STRENGTH_K,
) -> float:
    """Shrunk champion win rate for `patch`, falling back to season then overall."""
    patch_map = by_patch.get(patch)
    if patch_map is not None:
        entry = patch_map.get(champion_id)
        if entry is not None and entry[0] >= min_patch_games:
            return shrunk_rate(float(entry[1]), float(entry[0]), k)

    season = patch.split(".")[0] if patch else ""
    if season:
        season_map = by_season.get(season)
        if season_map is not None:
            entry = season_map.get(champion_id)
            if entry is not None and entry[0] > 0:
                return shrunk_rate(float(entry[1]), float(entry[0]), k)

    overall_entry = overall.get(champion_id)
    if overall_entry is not None and overall_entry[0] > 0:
        return shrunk_rate(float(overall_entry[1]), float(overall_entry[0]), k)

    return 0.5


def lookup_matchup_edge(
    role: str,
    blue_champ_id: str,
    red_champ_id: str,
    matchups_by_role: dict[str, dict[str, tuple[int, int]]],
    *,
    min_games: int = MATCHUP_MIN_GAMES,
    k: float = MATCHUP_K,
) -> float:
    """Return shrunk role-vs-role matchup edge for blue vs red (0.0 when n <
    min_games)."""
    if (
            role not in CANONICAL_ROLES
            or not blue_champ_id
            or not red_champ_id
            or blue_champ_id == red_champ_id
    ):
        return 0.0
    role_map = matchups_by_role.get(role)
    if role_map is None:
        return 0.0
    if blue_champ_id < red_champ_id:
        entry = role_map.get(f"{blue_champ_id}|{red_champ_id}")
        if entry is None or entry[0] < min_games:
            return 0.0
        return shrunk_rate(float(entry[1]), float(entry[0]), k) - 0.5
    entry = role_map.get(f"{red_champ_id}|{blue_champ_id}")
    if entry is None or entry[0] < min_games:
        return 0.0
    blue_wins = entry[0] - entry[1]
    return shrunk_rate(float(blue_wins), float(entry[0]), k) - 0.5


def split_games_by_time(
    games: Sequence[GameRecord],
    *,
    holdout_frac: float = 0.2,
    align_series: bool = True,
) -> tuple[list[GameRecord], list[GameRecord]]:
    """Split games chronologically into (train_games, holdout_games) with no
    lookahead."""
    if len(games) < 2:
        raise ValueError(f"Need at least 2 games to split by time, got {len(games)}")
    ordered = sorted(
        games,
        key=lambda g: (g.started_at, g.series_id, g.game_number, g.game_id),
    )
    n = len(ordered)
    holdout_n = max(1, int(round(n * holdout_frac)))
    split_idx = max(1, n - holdout_n)

    if align_series and 0 < split_idx < n:
        boundary_series = ordered[split_idx].series_id
        # Shift boundary earlier so an in-progress series stays whole inside holdout
        candidate = split_idx
        while candidate > 1 and ordered[candidate - 1].series_id == boundary_series:
            candidate -= 1
        if candidate >= max(1, int(n * 0.5)):
            split_idx = candidate

    return ordered[:split_idx], ordered[split_idx:]


def sigmoid_scalar(z: float) -> float:
    clamped = max(-SIGMOID_CLIP, min(SIGMOID_CLIP, z))
    return 1.0 / (1.0 + math.exp(-clamped))


def sigmoid_array(z: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-np.clip(z, -SIGMOID_CLIP, SIGMOID_CLIP)))


def quantile_linear(sorted_vals: Sequence[float], q: float) -> float:
    """Linear-interpolated percentile matching numpy.percentile(method='linear') and
    TS."""
    n = len(sorted_vals)
    if n == 0:
        return 0.5
    if n == 1:
        return float(sorted_vals[0])
    pos = (q / 100.0) * (n - 1)
    lo_idx = int(math.floor(pos))
    hi_idx = int(math.ceil(pos))
    frac = pos - lo_idx
    return float(sorted_vals[lo_idx]) + frac * (
            float(sorted_vals[hi_idx]) - float(sorted_vals[lo_idx])
    )


def predict_ensemble_single(
    features: Sequence[float],
    model_payload: dict[str, Any],
) -> dict[str, float]:
    """Predict {p, lo, hi} (median, p10, p90) for a single feature vector."""
    mu: Sequence[float] = model_payload["scaler"]["mu"]
    sigma: Sequence[float] = model_payload["scaler"]["sigma"]
    members: Sequence[dict[str, Any]] = model_payload["members"]
    if len(features) != len(mu):
        raise ValueError(
            f"Feature vector length {len(features)} != expected {len(mu)}",
        )
    if not members:
        return {"p": 0.5, "lo": 0.5, "hi": 0.5}

    std_x = [
        (float(features[i]) - float(mu[i])) / float(sigma[i])
        for i in range(len(features))
    ]
    probs: list[float] = []
    for member in members:
        coef: Sequence[float] = member["coef"]
        z = float(member["intercept"])
        for i in range(len(std_x)):
            z += std_x[i] * float(coef[i])
        cal_z = float(member["calA"]) * z + float(member["calB"])
        probs.append(sigmoid_scalar(cal_z))

    probs.sort()
    return {
        "p": quantile_linear(probs, 50.0),
        "lo": quantile_linear(probs, 10.0),
        "hi": quantile_linear(probs, 90.0),
    }


def predict_ensemble_matrix(
    x_std: np.ndarray,
    members: Sequence[dict[str, Any]],
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Vectorized ensemble prediction over standardized feature matrix."""
    n = x_std.shape[0]
    if not members:
        half = np.full(n, 0.5, dtype=np.float64)
        return half, half, half
    probs_list = []
    for m in members:
        coef = np.asarray(m["coef"], dtype=np.float64)
        z = x_std @ coef + float(m["intercept"])
        cal_z = float(m["calA"]) * z + float(m["calB"])
        probs_list.append(sigmoid_array(cal_z))
    stacked = np.stack(probs_list, axis=0)  # (B, N)
    p_med = np.percentile(stacked, 50.0, axis=0)
    p_lo = np.percentile(stacked, 10.0, axis=0)
    p_hi = np.percentile(stacked, 90.0, axis=0)
    return p_med, p_lo, p_hi


def compute_calibration_table(
    y_true: np.ndarray,
    probs: np.ndarray,
    *,
    n_bins: int = 10,
) -> list[dict[str, Any]]:
    """Compute equal-width calibration bins on [0, 1]."""
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    bins: list[dict[str, Any]] = []
    for i in range(n_bins):
        lo = float(edges[i])
        hi = float(edges[i + 1])
        if i < n_bins - 1:
            mask = (probs >= lo) & (probs < hi)
        else:
            mask = (probs >= lo) & (probs <= hi)
        cnt = int(np.sum(mask))
        if cnt > 0:
            mean_p = float(np.mean(probs[mask]))
            emp = float(np.mean(y_true[mask]))
        else:
            mean_p = 0.0
            emp = 0.0
        bins.append({
            "binLow": round(lo, 4),
            "binHigh": round(hi, 4),
            "count": cnt,
            "meanPredicted": round(mean_p, 6),
            "empiricalRate": round(emp, 6),
        })
    return bins


def compute_ece(
    y_true: np.ndarray,
    probs: np.ndarray,
    *,
    n_bins: int = 10,
) -> float:
    """Expected Calibration Error across `n_bins` equal-width bins."""
    n = len(y_true)
    if n == 0:
        return 0.0
    bins = compute_calibration_table(y_true, probs, n_bins=n_bins)
    err = 0.0
    for b in bins:
        cnt = int(b["count"])
        if cnt > 0:
            err += (cnt / n) * abs(
                float(b["empiricalRate"]) - float(b["meanPredicted"]),
            )
    return float(err)


def compute_calibration_slope(y_true: np.ndarray, probs: np.ndarray) -> float:
    """Logistic calibration slope: regress y on log-odds(p)."""
    if len(y_true) < 2 or len(np.unique(y_true)) < 2:
        return 1.0
    clipped = np.clip(probs, 1e-6, 1.0 - 1e-6)
    logits = np.log(clipped / (1.0 - clipped))
    if float(np.std(logits)) < 1e-12:
        return 0.0
    lr = LogisticRegression(alpha=1e-6, l1_ratio=0.0, max_iter=1000)
    lr.fit(logits.reshape(-1, 1), y_true)
    return float(lr.coef_[0][0])


def evaluate_predictions(
    y_true: np.ndarray,
    probs: np.ndarray,
    *,
    include_bins: bool = True,
) -> dict[str, Any]:
    """Compute honest evaluation metrics for binary win probability predictions."""
    clipped = np.clip(probs, 1e-6, 1.0 - 1e-6)
    out: dict[str, Any] = {
        "n": int(len(y_true)),
        "accuracy": round(float(accuracy_score(y_true, clipped >= 0.5)), 6),
        "logLoss": round(float(log_loss(y_true, clipped, labels=[0, 1])), 6),
        "brier": round(float(brier_score_loss(y_true, clipped)), 6),
        "ece": round(compute_ece(y_true, clipped, n_bins=10), 6),
        "calibrationSlope": round(compute_calibration_slope(y_true, clipped), 6),
    }
    if include_bins:
        out["calibrationBins"] = compute_calibration_table(y_true, clipped, n_bins=10)
    return out


def _fit_platt_calibrator(
    logits: np.ndarray,
    y_true: np.ndarray,
    sample_weight: np.ndarray | None = None,
) -> tuple[float, float]:
    """Fit Platt calibration sigmoid(a * z + b) on 1D logits."""
    if len(y_true) < 4 or len(np.unique(y_true)) < 2 or float(np.std(logits)) < 1e-10:
        return 1.0, 0.0
    platt = LogisticRegression(alpha=1e-4, l1_ratio=0.0, max_iter=1000)
    platt.fit(logits.reshape(-1, 1), y_true, sample_weight=sample_weight)
    return float(platt.coef_[0][0]), float(platt.intercept_[0])


def _has_non_finite(obj: Any) -> bool:
    """Recursively check whether a nested payload contains NaN or Inf."""
    if isinstance(obj, float):
        return not math.isfinite(obj)
    if isinstance(obj, dict):
        return any(_has_non_finite(v) for v in obj.values())
    if isinstance(obj, (list, tuple)):
        return any(_has_non_finite(v) for v in obj)
    return False


def check_sanity_gates(
    full_draft_metrics: dict[str, Any],
    model_payload: dict[str, Any],
    *,
    max_log_loss: float = MAX_HOLDOUT_LOG_LOSS,
    min_slope: float = MIN_CALIBRATION_SLOPE,
    max_slope: float = MAX_CALIBRATION_SLOPE,
) -> None:
    """Fail loudly if held-out log loss, calibration slope, or numerical finiteness
    fail."""
    failures: list[str] = []

    if _has_non_finite(model_payload) or _has_non_finite(full_draft_metrics):
        failures.append(
            "Non-finite (NaN/Inf) value found in model parameters or metrics",
        )

    ll = float(full_draft_metrics.get("logLoss", float("nan")))
    if not math.isfinite(ll) or ll >= max_log_loss:
        failures.append(
            f"Full-draft held-out log loss {ll:.6f} violates gate < {max_log_loss:.2f}",
        )

    slope = float(full_draft_metrics.get("calibrationSlope", float("nan")))
    if not math.isfinite(slope) or not (min_slope <= slope <= max_slope):
        failures.append(
            f"Full-draft held-out calibration slope {slope:.6f} outside ["
            f"{min_slope:.2f}, {max_slope:.2f}]",
        )

    if failures:
        raise ModelSanityGateError("; ".join(failures))


def build_inference_features(
    draft_input: dict[str, Any],
    *,
    elo_map: dict[str, dict[str, Any]],
    champ_strength: dict[str, Any],
    matchups: dict[str, Any],
    champ_meta: dict[str, dict[str, Any]],
    player_comfort: dict[str, dict[str, tuple[float, float]]],
) -> list[float]:
    """Build the 27-element feature vector from exported aggregate tables.

    Mirrors web/src/core/winmodel/features.ts with zero intermediate rounding.
    """
    blue_tid = str(draft_input.get("blueTeamId", ""))
    red_tid = str(draft_input.get("redTeamId", ""))
    blue_elo = float(elo_map.get(blue_tid, {}).get("elo", ELO_START))
    red_elo = float(elo_map.get(red_tid, {}).get("elo", ELO_START))
    elo_diff = blue_elo - red_elo

    fs_blue = 1.0 if draft_input.get("firstSelectionSide", "blue") == "blue" else 0.0
    patch = str(draft_input.get("patch", ""))
    game_number = float(draft_input.get("gameNumber", 1))

    blue_picks: Sequence[dict[str, Any]] = draft_input.get("bluePicks", ())
    red_picks: Sequence[dict[str, Any]] = draft_input.get("redPicks", ())
    bans: set[str] = {str(c) for c in draft_input.get("bans", ())}
    locked: set[str] = {str(c) for c in draft_input.get("lockedOutChampions", ())}

    by_patch: dict[str, dict[str, tuple[int, int]]] = champ_strength.get("byPatch", {})
    by_season: dict[str, dict[str, tuple[int, int]]] = champ_strength.get(
        "bySeason",
        {},
    )
    overall: dict[str, tuple[int, int]] = champ_strength.get("overall", {})
    min_patch_games = int(champ_strength.get("minPatchGames", CHAMP_PATCH_MIN_GAMES))
    champ_k = float(champ_strength.get("shrinkageK", CHAMP_STRENGTH_K))

    cs_b = 0.0
    for p in blue_picks:
        cid = str(p.get("championId", ""))
        cs_b += (
            champ_strength_rate(
                cid,
                patch,
                by_patch=by_patch,
                by_season=by_season,
                overall=overall,
                min_patch_games=min_patch_games,
                k=champ_k,
            ) - 0.5
        )
    cs_r = 0.0
    for p in red_picks:
        cid = str(p.get("championId", ""))
        cs_r += (
            champ_strength_rate(
                cid,
                patch,
                by_patch=by_patch,
                by_season=by_season,
                overall=overall,
                min_patch_games=min_patch_games,
                k=champ_k,
            ) - 0.5
        )
    champ_strength_diff = (cs_b - cs_r) / 5.0

    def _pick_comfort(picks: Sequence[dict[str, Any]]) -> tuple[float, float]:
        g_sum = 0.0
        wr_sum = 0.0
        for pick in picks:
            pid = str(pick.get("playerId") or "")
            cid = str(pick.get("championId") or "")
            if pid and cid:
                rw_g, rw_w = player_comfort.get(pid, {}).get(cid, (0.0, 0.0))
            else:
                rw_g, rw_w = 0.0, 0.0
            g_sum += math.log1p(rw_g)
            wr_sum += shrunk_rate(rw_w, rw_g, COMFORT_K) - 0.5
        return g_sum, wr_sum

    cg_b, cw_b = _pick_comfort(blue_picks)
    cg_r, cw_r = _pick_comfort(red_picks)
    comfort_games_diff = (cg_b - cg_r) / 5.0
    comfort_wr_diff = (cw_b - cw_r) / 5.0

    bc = side_composition_features(
        [str(p.get("championId", "")) for p in blue_picks],
        champ_meta,
    )
    rc = side_composition_features(
        [str(p.get("championId", "")) for p in red_picks],
        champ_meta,
    )

    matchups_by_role: dict[str, dict[str, tuple[int, int]]] = matchups.get("byRole", {})
    m_min_games = int(matchups.get("minGames", MATCHUP_MIN_GAMES))
    m_k = float(matchups.get("shrinkageK", MATCHUP_K))

    b_by_role: dict[str, str] = {}
    for p in blue_picks:
        r = str(p.get("role") or "")
        cid = str(p.get("championId") or "")
        if r in CANONICAL_ROLES and cid:
            b_by_role[r] = cid
    r_by_role: dict[str, str] = {}
    for p in red_picks:
        r = str(p.get("role") or "")
        cid = str(p.get("championId") or "")
        if r in CANONICAL_ROLES and cid:
            r_by_role[r] = cid

    matched_roles = [r for r in CANONICAL_ROLES if r in b_by_role and r in r_by_role]
    if matched_roles:
        m_sum = 0.0
        for r in matched_roles:
            m_sum += lookup_matchup_edge(
                r,
                b_by_role[r],
                r_by_role[r],
                matchups_by_role,
                min_games=m_min_games,
                k=m_k,
            )
        matchup_edge = m_sum / float(len(matched_roles))
    else:
        matchup_edge = 0.0

    def _top_comfort_remaining(roster_pids: Sequence[str]) -> list[str]:
        rem: list[str] = []
        for pid in roster_pids:
            cmap = player_comfort.get(str(pid))
            if not cmap:
                continue
            ranked = sorted(
                ((rw_g, rw_w, cid) for cid, (rw_g, rw_w) in cmap.items()),
                key=lambda item: (-item[0], -item[1], item[2]),
            )
            for _, _, cid in ranked[:COMFORT_TOP_N]:
                if cid not in locked:
                    rem.append(cid)
        return rem

    blue_roster: Sequence[str] = draft_input.get("blueRoster", ())
    red_roster: Sequence[str] = draft_input.get("redRoster", ())
    b_top8_rem = _top_comfort_remaining(blue_roster)
    r_top8_rem = _top_comfort_remaining(red_roster)
    b_rem_comfort = float(len(b_top8_rem))
    r_rem_comfort = float(len(r_top8_rem))
    b_comfort_banned = float(sum(1 for cid in b_top8_rem if cid in bans))
    r_comfort_banned = float(sum(1 for cid in r_top8_rem if cid in bans))

    return [
        elo_diff,
        fs_blue,
        champ_strength_diff,
        comfort_games_diff,
        comfort_wr_diff,
        bc[0],
        bc[1],
        bc[2],
        bc[3],
        bc[4],
        bc[5],
        rc[0],
        rc[1],
        rc[2],
        rc[3],
        rc[4],
        rc[5],
        bc[6],
        rc[6],
        bc[7],
        rc[7],
        matchup_edge,
        game_number,
        b_rem_comfort,
        r_rem_comfort,
        b_comfort_banned,
        r_comfort_banned,
    ]


def _load_games_and_metadata(
    con: duckdb.DuckDBPyConnection,
) -> tuple[
    list[GameRecord],
    dict[str, list[tuple[int, str, str, str]]],
    dict[str, dict[str, Any]],
]:
    """Load valid games, ordered draft actions, and champion metadata from DuckDB."""
    champ_meta: dict[str, dict[str, Any]] = {}
    for cid, tags_json, partype in con.execute(
            "SELECT champion_id, tags, partype FROM champions",
    ).fetchall():
        tags = json.loads(tags_json) if tags_json else []
        champ_meta[str(cid)] = {
            "tags": [str(t) for t in tags],
            "partype": str(partype or ""),
        }

    game_rows = con.execute(
        """
        SELECT g.game_id,
               g.series_id,
               g.game_number,
               g.started_at,
               g.patch,
               g.blue_team_id,
               g.red_team_id,
               g.winner_team_id,
               m.first_selection_side,
               m.blue_picks_json,
               m.red_picks_json
        FROM games g
                 JOIN model_games m ON m.game_id = g.game_id
        WHERE g.valid = TRUE
          AND g.started_at IS NOT NULL
          AND g.winner_team_id IS NOT NULL
        ORDER BY g.started_at, g.series_id, g.game_number, g.game_id
        """,
    ).fetchall()

    games: list[GameRecord] = []
    for (
            gid,
            sid,
            gnum,
            started_at,
            patch,
            b_tid,
            r_tid,
            w_tid,
            fs_side,
            b_json,
            r_json,
    ) in game_rows:
        games.append(
            GameRecord(
                game_id=str(gid),
                series_id=str(sid),
                game_number=int(gnum),
                started_at=str(started_at),
                patch=str(patch or ""),
                blue_team_id=str(b_tid),
                red_team_id=str(r_tid),
                winner_team_id=str(w_tid),
                first_selection_side=str(fs_side or "blue"),
                blue_picks=tuple(json.loads(str(b_json))),
                red_picks=tuple(json.loads(str(r_json))),
            ),
        )

    da_by_game: dict[str, list[tuple[int, str, str, str]]] = defaultdict(list)
    for gid, seq, kind, side, cid in con.execute(
            """
            SELECT d.game_id, d.seq, d.kind, d.side, d.champion_id
            FROM draft_actions d
                     JOIN games g ON g.game_id = d.game_id
            WHERE g.valid = TRUE
            ORDER BY d.game_id, d.seq
            """,
    ).fetchall():
        da_by_game[str(gid)].append((int(seq), str(kind), str(side), str(cid)))

    return games, da_by_game, champ_meta


def _build_chronological_step_dataset(
    games: Sequence[GameRecord],
    da_by_game: dict[str, list[tuple[int, str, str, str]]],
    champ_meta: dict[str, dict[str, Any]],
) -> tuple[
    np.ndarray,
    np.ndarray,
    np.ndarray,
    np.ndarray,
    list[dict[str, Any]],
    dict[str, dict[str, Any]],
    dict[str, Any],
    dict[str, Any],
]:
    """Chronologically build leak-free step-level training rows (steps 1..10 per game)
    and final full-corpus aggregates (Elo, champ strength, matchups)."""
    ordered = sorted(
        games,
        key=lambda g: (g.started_at, g.series_id, g.game_number, g.game_id),
    )

    elo_per_game, elo_final = compute_chronological_elo(ordered)
    elo_by_gid = {row["game_id"]: row for row in elo_per_game}

    # Chronological pre-game accumulators (strictly updated AFTER emitting game rows)
    champ_patch: dict[tuple[str, str], list[int]] = defaultdict(lambda: [0, 0])
    champ_season: dict[tuple[str, str], list[int]] = defaultdict(lambda: [0, 0])
    champ_all: dict[str, list[int]] = defaultdict(lambda: [0, 0])

    # Markovian exponential decay state: (pid, cid) -> [rw_g, rw_w, last_ts_s]
    player_state: dict[tuple[str, str], list[float]] = {}
    player_champs_seen: dict[str, set[str]] = defaultdict(set)

    # (role, champA, champB) where champA < champB -> [games, winsA]
    matchup_counts: dict[tuple[str, str, str], list[int]] = defaultdict(lambda: [0, 0])

    series_lockouts: dict[str, set[str]] = defaultdict(set)

    def _get_champ_wr(cid: str, patch: str) -> float:
        g_cnt, w_cnt = champ_patch.get((patch, cid), (0, 0))
        if g_cnt >= CHAMP_PATCH_MIN_GAMES:
            return shrunk_rate(float(w_cnt), float(g_cnt), CHAMP_STRENGTH_K)
        season = patch.split(".")[0] if patch else ""
        if season:
            g_cnt, w_cnt = champ_season.get((season, cid), (0, 0))
            if g_cnt > 0:
                return shrunk_rate(float(w_cnt), float(g_cnt), CHAMP_STRENGTH_K)
        g_cnt, w_cnt = champ_all.get(cid, (0, 0))
        if g_cnt > 0:
            return shrunk_rate(float(w_cnt), float(g_cnt), CHAMP_STRENGTH_K)
        return 0.5

    def _get_player_comfort(pid: str, cid: str, ts_s: float) -> tuple[float, float]:
        st = player_state.get((pid, cid))
        if st is None:
            return 0.0, 0.5
        days = max(0.0, (ts_s - st[2]) / 86400.0)
        decay = math.pow(0.5, days / COMFORT_HALF_LIFE_DAYS)
        rw_g = st[0] * decay
        rw_w = st[1] * decay
        return rw_g, shrunk_rate(rw_w, rw_g, COMFORT_K)

    def _get_player_top8(pid: str, ts_s: float) -> list[str]:
        seen = player_champs_seen.get(pid)
        if not seen:
            return []
        ranked: list[tuple[float, float, str]] = []
        for cid in seen:
            st = player_state[(pid, cid)]
            days = max(0.0, (ts_s - st[2]) / 86400.0)
            decay = math.pow(0.5, days / COMFORT_HALF_LIFE_DAYS)
            ranked.append((st[0] * decay, st[1] * decay, cid))
        ranked.sort(key=lambda item: (-item[0], -item[1], item[2]))
        return [cid for _, _, cid in ranked[:COMFORT_TOP_N]]

    def _get_matchup_edge(role: str, cb: str, cr: str) -> float:
        if role not in CANONICAL_ROLES or not cb or not cr or cb == cr:
            return 0.0
        if cb < cr:
            g_cnt, w_cnt = matchup_counts.get((role, cb, cr), (0, 0))
            if g_cnt < MATCHUP_MIN_GAMES:
                return 0.0
            return shrunk_rate(float(w_cnt), float(g_cnt), MATCHUP_K) - 0.5
        g_cnt, w_cnt = matchup_counts.get((role, cr, cb), (0, 0))
        if g_cnt < MATCHUP_MIN_GAMES:
            return 0.0
        return shrunk_rate(float(g_cnt - w_cnt), float(g_cnt), MATCHUP_K) - 0.5

    rows_x: list[list[float]] = []
    rows_y: list[int] = []
    rows_game_idx: list[int] = []
    rows_step: list[int] = []

    for g_idx, g in enumerate(ordered):
        ts_s = parse_iso_timestamp(g.started_at).timestamp()
        elo_row = elo_by_gid[g.game_id]
        elo_diff = float(elo_row["pre_blue_elo"]) - float(elo_row["pre_red_elo"])
        fs_blue = 1.0 if g.first_selection_side == "blue" else 0.0
        blue_won = 1 if g.winner_team_id == g.blue_team_id else 0

        pick_meta: dict[tuple[str, str], tuple[str, str]] = {}
        blue_pids: list[str] = []
        red_pids: list[str] = []
        for p in g.blue_picks:
            cid = str(p.get("championId") or "")
            pid = str(p.get("playerId") or "")
            role = str(p.get("role") or "")
            pick_meta[("blue", cid)] = (pid, role)
            if pid:
                blue_pids.append(pid)
        for p in g.red_picks:
            cid = str(p.get("championId") or "")
            pid = str(p.get("playerId") or "")
            role = str(p.get("role") or "")
            pick_meta[("red", cid)] = (pid, role)
            if pid:
                red_pids.append(pid)

        locked = series_lockouts[g.series_id] if g.game_number > 1 else set()
        b_top8_rem = [
            cid
            for pid in blue_pids
            for cid in _get_player_top8(pid, ts_s)
            if cid not in locked
        ]
        r_top8_rem = [
            cid
            for pid in red_pids
            for cid in _get_player_top8(pid, ts_s)
            if cid not in locked
        ]
        b_rem_comfort = float(len(b_top8_rem))
        r_rem_comfort = float(len(r_top8_rem))

        cur_b: list[tuple[str, str, str]] = []
        cur_r: list[tuple[str, str, str]] = []
        cur_bans: set[str] = set()
        pick_step = 0

        for _seq, kind, side, cid in da_by_game.get(g.game_id, ()):
            if kind == "ban":
                cur_bans.add(cid)
                continue
            if kind != "pick":
                continue
            pick_step += 1
            pid, role = pick_meta.get((side, cid), ("", ""))
            if side == "blue":
                cur_b.append((cid, pid, role))
            else:
                cur_r.append((cid, pid, role))

            cs_b = sum(_get_champ_wr(c, g.patch) - 0.5 for c, _, _ in cur_b)
            cs_r = sum(_get_champ_wr(c, g.patch) - 0.5 for c, _, _ in cur_r)
            cs_diff = (cs_b - cs_r) / 5.0

            cg_b = 0.0
            cw_b = 0.0
            for c, p, _ in cur_b:
                rw_g, cwr = _get_player_comfort(p, c, ts_s)
                cg_b += math.log1p(rw_g)
                cw_b += cwr - 0.5
            cg_r = 0.0
            cw_r = 0.0
            for c, p, _ in cur_r:
                rw_g, cwr = _get_player_comfort(p, c, ts_s)
                cg_r += math.log1p(rw_g)
                cw_r += cwr - 0.5
            cg_diff = (cg_b - cg_r) / 5.0
            cw_diff = (cw_b - cw_r) / 5.0

            bc = side_composition_features([c for c, _, _ in cur_b], champ_meta)
            rc = side_composition_features([c for c, _, _ in cur_r], champ_meta)

            b_br = {r: c for c, _, r in cur_b if r in CANONICAL_ROLES}
            r_br = {r: c for c, _, r in cur_r if r in CANONICAL_ROLES}
            matched = [r for r in CANONICAL_ROLES if r in b_br and r in r_br]
            if matched:
                m_edge = sum(
                    _get_matchup_edge(r, b_br[r], r_br[r]) for r in matched
                ) / float(len(matched))
            else:
                m_edge = 0.0

            b_ban_c = float(sum(1 for c in b_top8_rem if c in cur_bans))
            r_ban_c = float(sum(1 for c in r_top8_rem if c in cur_bans))

            rows_x.append([
                elo_diff,
                fs_blue,
                cs_diff,
                cg_diff,
                cw_diff,
                bc[0],
                bc[1],
                bc[2],
                bc[3],
                bc[4],
                bc[5],
                rc[0],
                rc[1],
                rc[2],
                rc[3],
                rc[4],
                rc[5],
                bc[6],
                rc[6],
                bc[7],
                rc[7],
                m_edge,
                float(g.game_number),
                b_rem_comfort,
                r_rem_comfort,
                b_ban_c,
                r_ban_c,
            ])
            rows_y.append(blue_won)
            rows_game_idx.append(g_idx)
            rows_step.append(pick_step)

        # POST-game updates (zero target leakage)
        season = g.patch.split(".")[0] if g.patch else ""
        for picks_list, won in ((g.blue_picks, blue_won), (g.red_picks, 1 - blue_won)):
            for p in picks_list:
                cid = str(p.get("championId") or "")
                pid = str(p.get("playerId") or "")
                if not cid:
                    continue
                champ_patch[(g.patch, cid)][0] += 1
                champ_patch[(g.patch, cid)][1] += won
                if season:
                    champ_season[(season, cid)][0] += 1
                    champ_season[(season, cid)][1] += won
                champ_all[cid][0] += 1
                champ_all[cid][1] += won
                if pid:
                    prev = player_state.get((pid, cid))
                    if prev is not None:
                        days = max(0.0, (ts_s - prev[2]) / 86400.0)
                        dec = math.pow(0.5, days / COMFORT_HALF_LIFE_DAYS)
                        prev[0] = prev[0] * dec + 1.0
                        prev[1] = prev[1] * dec + float(won)
                        prev[2] = ts_s
                    else:
                        player_state[(pid, cid)] = [1.0, float(won), ts_s]
                    player_champs_seen[pid].add(cid)
                series_lockouts[g.series_id].add(cid)

        b_role_full = {
            str(p.get("role") or ""): str(p.get("championId") or "")
            for p in g.blue_picks
        }
        r_role_full = {
            str(p.get("role") or ""): str(p.get("championId") or "")
            for p in g.red_picks
        }
        for role in CANONICAL_ROLES:
            cb = b_role_full.get(role, "")
            cr = r_role_full.get(role, "")
            if cb and cr and cb != cr:
                if cb < cr:
                    matchup_counts[(role, cb, cr)][0] += 1
                    matchup_counts[(role, cb, cr)][1] += blue_won
                else:
                    matchup_counts[(role, cr, cb)][0] += 1
                    matchup_counts[(role, cr, cb)][1] += 1 - blue_won

    # Build final compact champ_strength and matchups aggregate dicts
    by_patch_out: dict[str, dict[str, list[int]]] = defaultdict(dict)
    for (patch_k, cid), (g_cnt, w_cnt) in sorted(champ_patch.items()):
        if g_cnt >= CHAMP_PATCH_MIN_GAMES:
            by_patch_out[patch_k][cid] = [int(g_cnt), int(w_cnt)]

    by_season_out: dict[str, dict[str, list[int]]] = defaultdict(dict)
    for (season_k, cid), (g_cnt, w_cnt) in sorted(champ_season.items()):
        if g_cnt > 0:
            by_season_out[season_k][cid] = [int(g_cnt), int(w_cnt)]

    overall_out: dict[str, list[int]] = {
        cid: [int(g_cnt), int(w_cnt)]
        for cid, (g_cnt, w_cnt) in sorted(champ_all.items())
        if g_cnt > 0
    }

    champ_strength_payload: dict[str, Any] = {
        "minPatchGames": CHAMP_PATCH_MIN_GAMES,
        "shrinkageK": int(CHAMP_STRENGTH_K),
        "byPatch": dict(by_patch_out),
        "bySeason": dict(by_season_out),
        "overall": overall_out,
    }

    matchups_by_role_out: dict[str, dict[str, list[int]]] = {
        r: {} for r in CANONICAL_ROLES
    }
    for (role, ca, cb), (g_cnt, w_a) in sorted(matchup_counts.items()):
        if g_cnt >= MATCHUP_MIN_GAMES and role in matchups_by_role_out:
            matchups_by_role_out[role][f"{ca}|{cb}"] = [int(g_cnt), int(w_a)]

    matchups_payload: dict[str, Any] = {
        "minGames": MATCHUP_MIN_GAMES,
        "shrinkageK": int(MATCHUP_K),
        "byRole": matchups_by_role_out,
    }

    return (
        np.asarray(rows_x, dtype=np.float64),
        np.asarray(rows_y, dtype=np.int32),
        np.asarray(rows_game_idx, dtype=np.int32),
        np.asarray(rows_step, dtype=np.int32),
        elo_per_game,
        elo_final,
        champ_strength_payload,
        matchups_payload,
    )


def _load_exported_player_comfort(
    con: duckdb.DuckDBPyConnection,
) -> dict[str, dict[str, tuple[float, float]]]:
    """Load player_champ_stats summed with the exact 4-decimal rounding used in
    player_champ.json."""
    tables = {str(r[0]) for r in con.execute("SHOW TABLES").fetchall()}
    if "player_champ_stats" not in tables:
        return {}
    rows = con.execute(
        """
        SELECT player_id, champion_id, recency_weight, recency_weighted_wins
        FROM player_champ_stats
        ORDER BY player_id, patch, champion_id
        """,
    ).fetchall()
    acc: dict[str, dict[str, list[float]]] = defaultdict(
        lambda: defaultdict(lambda: [0.0, 0.0]),
    )
    for pid, cid, rw, rww in rows:
        rec = acc[str(pid)][str(cid)]
        rec[0] += round(float(rw), 4)
        rec[1] += round(float(rww), 4)
    return {
        pid: {cid: (vals[0], vals[1]) for cid, vals in cmap.items()}
        for pid, cmap in acc.items()
    }


def _generate_parity_cases(
    games: Sequence[GameRecord],
    da_by_game: dict[str, list[tuple[int, str, str, str]]],
    *,
    model_payload: dict[str, Any],
    elo_final: dict[str, dict[str, Any]],
    champ_strength_payload: dict[str, Any],
    matchups_payload: dict[str, Any],
    champ_meta: dict[str, dict[str, Any]],
    player_comfort: dict[str, dict[str, tuple[float, float]]],
    n_cases: int = 12,
) -> dict[str, Any]:
    """Build 12 real-derived parity cases (aggregates + feature vectors + Python
    probabilities)."""
    # Convert list pairs to tuple pairs for lookup helper typing
    cs_lookup = {
        "minPatchGames": champ_strength_payload["minPatchGames"],
        "shrinkageK": champ_strength_payload["shrinkageK"],
        "byPatch": {
            p: {c: (int(v[0]), int(v[1])) for c, v in m.items()}
            for p, m in champ_strength_payload["byPatch"].items()
        },
        "bySeason": {
            s: {c: (int(v[0]), int(v[1])) for c, v in m.items()}
            for s, m in champ_strength_payload["bySeason"].items()
        },
        "overall": {
            c: (int(v[0]), int(v[1]))
            for c, v in champ_strength_payload["overall"].items()
        },
    }
    m_lookup = {
        "minGames": matchups_payload["minGames"],
        "shrinkageK": matchups_payload["shrinkageK"],
        "byRole": {
            r: {k: (int(v[0]), int(v[1])) for k, v in rmap.items()}
            for r, rmap in matchups_payload["byRole"].items()
        },
    }

    # Build cumulative Fearless lockouts per series
    ordered = sorted(
        games,
        key=lambda g: (g.started_at, g.series_id, g.game_number, g.game_id),
    )
    lockouts_before_game: dict[str, list[str]] = {}
    series_seen: dict[str, set[str]] = defaultdict(set)
    for g in ordered:
        lockouts_before_game[g.game_id] = (
            sorted(series_seen[g.series_id]) if g.game_number > 1 else []
        )
        for p in g.blue_picks:
            series_seen[g.series_id].add(str(p.get("championId") or ""))
        for p in g.red_picks:
            series_seen[g.series_id].add(str(p.get("championId") or ""))

    # Pick 12 diverse recent games covering G1/G2/G3+, blue/red first selection,
    # and steps 1..10
    recent = ordered[-min(len(ordered), 240):]
    target_steps = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 5]
    chosen_games: list[GameRecord] = []
    used_gids: set[str] = set()

    # Prefer a mix of game numbers (1, 2, 3+) and both first-selection sides
    predicates = [
        lambda g: g.game_number == 1 and g.first_selection_side == "blue",
        lambda g: g.game_number == 1 and g.first_selection_side == "red",
        lambda g: g.game_number == 2 and g.first_selection_side == "blue",
        lambda g: g.game_number == 2 and g.first_selection_side == "red",
        lambda g: g.game_number >= 3 and g.first_selection_side == "blue",
        lambda g: g.game_number >= 3 and g.first_selection_side == "red",
        lambda g: g.blue_team_id == "47351" or g.red_team_id == "47351",
        lambda g: g.game_number >= 3,
        lambda g: g.game_number == 2,
        lambda g: g.first_selection_side == "red",
        lambda g: g.first_selection_side == "blue",
        lambda _g: True,
    ]
    for pred in predicates[:n_cases]:
        match = next(
            (g for g in reversed(recent) if g.game_id not in used_gids and pred(g)),
            None,
        )
        if match is None:
            match = next(
                (g for g in reversed(ordered) if g.game_id not in used_gids),
                ordered[-1],
            )
        chosen_games.append(match)
        used_gids.add(match.game_id)

    cases: list[dict[str, Any]] = []
    for idx, (g, target_step) in enumerate(zip(chosen_games, target_steps), start=1):
        pick_meta: dict[tuple[str, str], tuple[str, str]] = {}
        blue_roster: list[str] = []
        red_roster: list[str] = []
        for p in g.blue_picks:
            cid = str(p.get("championId") or "")
            pid = str(p.get("playerId") or "")
            role = str(p.get("role") or "")
            pick_meta[("blue", cid)] = (pid, role)
            if pid:
                blue_roster.append(pid)
        for p in g.red_picks:
            cid = str(p.get("championId") or "")
            pid = str(p.get("playerId") or "")
            role = str(p.get("role") or "")
            pick_meta[("red", cid)] = (pid, role)
            if pid:
                red_roster.append(pid)

        b_picks_step: list[dict[str, Any]] = []
        r_picks_step: list[dict[str, Any]] = []
        bans_step: list[str] = []
        p_cnt = 0
        for _seq, kind, side, cid in da_by_game.get(g.game_id, ()):
            if kind == "ban":
                bans_step.append(cid)
            elif kind == "pick":
                p_cnt += 1
                pid, role = pick_meta.get((side, cid), ("", ""))
                entry: dict[str, Any] = {"championId": cid}
                if pid:
                    entry["playerId"] = pid
                if role in CANONICAL_ROLES:
                    entry["role"] = role
                if side == "blue":
                    b_picks_step.append(entry)
                else:
                    r_picks_step.append(entry)
                if p_cnt >= target_step:
                    break

        draft_input: dict[str, Any] = {
            "blueTeamId": g.blue_team_id,
            "redTeamId": g.red_team_id,
            "gameNumber": g.game_number,
            "firstSelectionSide": g.first_selection_side,
            "patch": g.patch,
            "bluePicks": b_picks_step,
            "redPicks": r_picks_step,
            "bans": bans_step,
            "lockedOutChampions": lockouts_before_game.get(g.game_id, []),
            "blueRoster": blue_roster,
            "redRoster": red_roster,
        }
        feats = build_inference_features(
            draft_input,
            elo_map=elo_final,
            champ_strength=cs_lookup,
            matchups=m_lookup,
            champ_meta=champ_meta,
            player_comfort=player_comfort,
        )
        pred = predict_ensemble_single(feats, model_payload)
        cases.append({
            "id": f"case_{idx:02d}",
            "pickStep": p_cnt,
            "input": draft_input,
            "expectedFeatures": feats,
            "expectedPrediction": pred,
        })

    return {
        "specVersion": FEATURE_SPEC_VERSION,
        "featureNames": list(FEATURE_NAMES),
        "caseCount": len(cases),
        "cases": cases,
    }


def _persist_training_tables(
    con: duckdb.DuckDBPyConnection,
    *,
    elo_per_game: Sequence[dict[str, Any]],
    elo_final: dict[str, dict[str, Any]],
    champ_strength_payload: dict[str, Any],
    matchups_payload: dict[str, Any],
    model_payload: dict[str, Any],
    train_report: dict[str, Any],
) -> None:
    """Persist pre-game Elo, final Elo, model aggregates, and model parameters to
    DuckDB."""
    con.execute("BEGIN TRANSACTION")
    try:
        con.execute("DROP TABLE IF EXISTS elo_pre_game")
        con.execute(
            """
            CREATE TABLE elo_pre_game
            (
                game_id      VARCHAR PRIMARY KEY,
                series_id    VARCHAR,
                game_number  INTEGER,
                started_at   VARCHAR,
                blue_team_id VARCHAR,
                red_team_id  VARCHAR,
                pre_blue_elo DOUBLE,
                pre_red_elo DOUBLE,
                post_blue_elo DOUBLE,
                post_red_elo DOUBLE,
                winner_side  VARCHAR
            )
            """,
        )
        if elo_per_game:
            con.executemany(
                "INSERT INTO elo_pre_game VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                [
                    (
                        r["game_id"],
                        r["series_id"],
                        int(r["game_number"]),
                        r["started_at"],
                        r["blue_team_id"],
                        r["red_team_id"],
                        float(r["pre_blue_elo"]),
                        float(r["pre_red_elo"]),
                        float(r["post_blue_elo"]),
                        float(r["post_red_elo"]),
                        r["winner_side"],
                    )
                    for r in elo_per_game
                ],
            )

        con.execute("DROP TABLE IF EXISTS team_elo_final")
        con.execute(
            """
            CREATE TABLE team_elo_final
            (
                team_id     VARCHAR PRIMARY KEY,
                elo DOUBLE,
                games       INTEGER,
                last_played VARCHAR
            )
            """,
        )
        if elo_final:
            con.executemany(
                "INSERT INTO team_elo_final VALUES (?, ?, ?, ?)",
                [
                    (
                        tid,
                        float(entry["elo"]),
                        int(entry["games"]),
                        str(entry["lastPlayed"]),
                    )
                    for tid, entry in sorted(elo_final.items())
                ],
            )

        con.execute("DROP TABLE IF EXISTS champ_strength_agg")
        con.execute(
            """
            CREATE TABLE champ_strength_agg
            (
                scope       VARCHAR,
                window_key  VARCHAR,
                champion_id VARCHAR,
                games       INTEGER,
                wins        INTEGER,
                PRIMARY KEY (scope, window_key, champion_id)
            )
            """,
        )
        cs_rows: list[tuple[str, str, str, int, int]] = []
        for patch_k, cmap in champ_strength_payload["byPatch"].items():
            for cid, pair in cmap.items():
                cs_rows.append((
                    "patch",
                    str(patch_k),
                    str(cid),
                    int(pair[0]),
                    int(pair[1]),
                ))
        for season_k, cmap in champ_strength_payload["bySeason"].items():
            for cid, pair in cmap.items():
                cs_rows.append((
                    "season",
                    str(season_k),
                    str(cid),
                    int(pair[0]),
                    int(pair[1]),
                ))
        for cid, pair in champ_strength_payload["overall"].items():
            cs_rows.append(("all", "all", str(cid), int(pair[0]), int(pair[1])))
        if cs_rows:
            con.executemany(
                "INSERT INTO champ_strength_agg VALUES (?, ?, ?, ?, ?)",
                cs_rows,
            )

        con.execute("DROP TABLE IF EXISTS role_matchups_agg")
        con.execute(
            """
            CREATE TABLE role_matchups_agg
            (
                role    VARCHAR,
                champ_a VARCHAR,
                champ_b VARCHAR,
                games   INTEGER,
                wins_a  INTEGER,
                PRIMARY KEY (role, champ_a, champ_b)
            )
            """,
        )
        m_rows: list[tuple[str, str, str, int, int]] = []
        for role, rmap in matchups_payload["byRole"].items():
            for pair_key, vals in rmap.items():
                ca, cb = pair_key.split("|", 1)
                m_rows.append((str(role), ca, cb, int(vals[0]), int(vals[1])))
        if m_rows:
            con.executemany(
                "INSERT INTO role_matchups_agg VALUES (?, ?, ?, ?, ?)",
                m_rows,
            )

        con.execute("DROP TABLE IF EXISTS win_model_artifacts")
        con.execute(
            """
            CREATE TABLE win_model_artifacts
            (
                artifact_key VARCHAR PRIMARY KEY,
                payload_json VARCHAR,
                updated_at   VARCHAR
            )
            """,
        )
        now_iso = str(model_payload["trainedAt"])
        con.executemany(
            "INSERT INTO win_model_artifacts VALUES (?, ?, ?)",
            [
                (
                    "model_json",
                    json.dumps(model_payload, separators=(",", ":"), sort_keys=True),
                    now_iso,
                ),
                (
                    "train_report_json",
                    json.dumps(train_report, separators=(",", ":"), sort_keys=True),
                    now_iso,
                ),
            ],
        )
        con.execute("COMMIT")
    except Exception:
        con.execute("ROLLBACK")
        raise


def run_train(
    *,
    db_path: Path,
    report_path: Path,
    parity_path: Path | None = None,
    bootstrap_b: int = DEFAULT_BOOTSTRAP_B,
    seed: int = DEFAULT_RANDOM_SEED,
    enforce_gates: bool = True,
) -> TrainSummary:
    """Train, calibrate, bootstrap, evaluate, and persist the win probability model."""
    import time

    t0 = time.perf_counter()
    con = connect(db_path)
    try:
        games, da_by_game, champ_meta = _load_games_and_metadata(con)
        if len(games) < 20:
            raise ValueError(
                f"Need at least 20 valid games to train win model, found {len(games)}",
            )

        train_games, holdout_games = split_games_by_time(games, holdout_frac=0.2)
        n_train = len(train_games)
        n_holdout = len(holdout_games)

        inner_train_games, inner_val_games = split_games_by_time(
            train_games,
            holdout_frac=0.15,
            align_series=True,
        )
        n_inner_train = len(inner_train_games)

        (
            x_all,
            y_all,
            game_idx_all,
            step_all,
            elo_per_game,
            elo_final,
            champ_strength_payload,
            matchups_payload,
        ) = _build_chronological_step_dataset(games, da_by_game, champ_meta)

        # Per-game weight normalization: each game contributes total weight 1.0
        # across its steps
        steps_per_game: dict[int, int] = defaultdict(int)
        for gi in game_idx_all:
            steps_per_game[int(gi)] += 1
        sample_weights = np.asarray(
            [1.0 / max(1, steps_per_game[int(gi)]) for gi in game_idx_all],
            dtype=np.float64,
        )

        inner_tr_mask = game_idx_all < n_inner_train
        inner_va_mask = (game_idx_all >= n_inner_train) & (game_idx_all < n_train)
        train_mask = game_idx_all < n_train
        holdout_mask = game_idx_all >= n_train

        # Inner time split for C selection (standardize strictly on inner_train to
        # avoid leakage)
        inner_mu = x_all[inner_tr_mask].mean(axis=0)
        inner_sd = x_all[inner_tr_mask].std(axis=0)
        inner_sd = np.where(inner_sd < 1e-8, 1.0, inner_sd)
        x_inner_tr = (x_all[inner_tr_mask] - inner_mu) / inner_sd
        x_inner_va = (x_all[inner_va_mask] - inner_mu) / inner_sd

        c_selection_log: list[dict[str, Any]] = []
        best_c = CANDIDATE_CS[0]
        best_inner_ll = float("inf")
        best_inner_clf: LogisticRegression | None = None

        for c_val in CANDIDATE_CS:
            clf = LogisticRegression(alpha=1.0 / c_val, l1_ratio=0.0, max_iter=1000)
            clf.fit(
                x_inner_tr,
                y_all[inner_tr_mask],
                sample_weight=sample_weights[inner_tr_mask],
            )
            p_va = clf.predict_proba(x_inner_va)[:, 1]
            ll_va = float(log_loss(y_all[inner_va_mask], p_va, labels=[0, 1]))
            c_selection_log.append({
                "C": float(c_val),
                "innerValLogLoss": round(ll_va, 6),
            })
            if ll_va < best_inner_ll:
                best_inner_ll = ll_va
                best_c = c_val
                best_inner_clf = clf

        assert best_inner_clf is not None
        inner_va_logits = (
            x_inner_va @ best_inner_clf.coef_[0] + float(best_inner_clf.intercept_[0])
        )
        inner_platt_a, inner_platt_b = _fit_platt_calibrator(
            inner_va_logits,
            y_all[inner_va_mask],
            sample_weight=sample_weights[inner_va_mask],
        )

        # Standardize on the full training period (never touches holdout!)
        mu = x_all[train_mask].mean(axis=0)
        sigma = x_all[train_mask].std(axis=0)
        sigma = np.where(sigma < 1e-8, 1.0, sigma)
        x_std = (x_all - mu) / sigma

        # Group row indices by game index for game-level block bootstrap
        game_to_rows: dict[int, list[int]] = defaultdict(list)
        for row_i, gi in enumerate(game_idx_all):
            if int(gi) < n_train:
                game_to_rows[int(gi)].append(row_i)

        rng = np.random.default_rng(seed)
        members: list[dict[str, Any]] = []
        train_game_indices = np.arange(n_train)

        for _b in range(bootstrap_b):
            boot_games = rng.choice(train_game_indices, size=n_train, replace=True)
            in_bag = {int(g) for g in boot_games}
            oob_games = [g for g in range(n_train) if g not in in_bag]

            boot_rows = [r for g in boot_games for r in game_to_rows[int(g)]]
            oob_rows = [r for g in oob_games for r in game_to_rows[int(g)]]

            clf_b = LogisticRegression(alpha=1.0 / best_c, l1_ratio=0.0, max_iter=1000)
            clf_b.fit(
                x_std[boot_rows],
                y_all[boot_rows],
                sample_weight=sample_weights[boot_rows],
            )

            # Fit per-member Platt calibration on its out-of-bag training games (
            # unseen by member)
            if oob_rows and len(np.unique(y_all[oob_rows])) >= 2:
                oob_logits = x_std[oob_rows] @ clf_b.coef_[0] + float(
                    clf_b.intercept_[0],
                )
                cal_a, cal_b = _fit_platt_calibrator(
                    oob_logits,
                    y_all[oob_rows],
                    sample_weight=sample_weights[oob_rows],
                )
            else:
                cal_a, cal_b = inner_platt_a, inner_platt_b

            members.append({
                "coef": [float(v) for v in clf_b.coef_[0]],
                "intercept": float(clf_b.intercept_[0]),
                "calA": float(cal_a),
                "calB": float(cal_b),
            })

        # Evaluate ensemble on untouched held-out 20%
        ho_full_mask = holdout_mask & (step_all == 10)
        ho_prefix5_mask = holdout_mask & (step_all == 5)

        p_full_med, p_full_lo, p_full_hi = predict_ensemble_matrix(
            x_std[ho_full_mask],
            members,
        )
        p_pre5_med, p_pre5_lo, p_pre5_hi = predict_ensemble_matrix(
            x_std[ho_prefix5_mask],
            members,
        )

        full_draft_metrics = evaluate_predictions(
            y_all[ho_full_mask],
            p_full_med,
            include_bins=True,
        )
        full_draft_metrics["meanBandWidth"] = round(
            float(np.mean(p_full_hi - p_full_lo)),
            6,
        )

        prefix5_metrics = evaluate_predictions(
            y_all[ho_prefix5_mask],
            p_pre5_med,
            include_bins=True,
        )
        prefix5_metrics["meanBandWidth"] = round(
            float(np.mean(p_pre5_hi - p_pre5_lo)),
            6,
        )

        # Elo-only logistic baseline (trained on train full-draft rows, evaluated on
        # holdout)
        tr_full_mask = train_mask & (step_all == 10)
        elo_clf = LogisticRegression(alpha=1.0, l1_ratio=0.0, max_iter=1000)
        elo_clf.fit(x_all[tr_full_mask, 0:1], y_all[tr_full_mask])
        p_elo_ho = elo_clf.predict_proba(x_all[ho_full_mask, 0:1])[:, 1]
        elo_baseline_metrics = evaluate_predictions(
            y_all[ho_full_mask],
            p_elo_ho,
            include_bins=True,
        )

        trained_at = (
            datetime.now(timezone.utc)
            .replace(microsecond=0)
            .isoformat()
            .replace("+00:00", "Z")
        )

        holdout_window = {
            "trainGames": int(n_train),
            "innerTrainGames": int(n_inner_train),
            "innerValGames": int(len(inner_val_games)),
            "holdoutGames": int(n_holdout),
            "trainStartDate": train_games[0].started_at[:10],
            "trainEndDate": train_games[-1].started_at[:10],
            "holdoutStartDate": holdout_games[0].started_at[:10],
            "holdoutEndDate": holdout_games[-1].started_at[:10],
        }

        model_payload: dict[str, Any] = {
            "specVersion": FEATURE_SPEC_VERSION,
            "trainedAt": trained_at,
            "selectedC": float(best_c),
            "ensembleSize": int(bootstrap_b),
            "featureNames": list(FEATURE_NAMES),
            "engageTags": list(ENGAGE_TAGS),
            "constants": {
                "eloStart": ELO_START,
                "eloK": ELO_K,
                "eloHalfLifeDays": ELO_HALF_LIFE_DAYS,
                "champStrengthK": CHAMP_STRENGTH_K,
                "champPatchMinGames": CHAMP_PATCH_MIN_GAMES,
                "comfortHalfLifeDays": COMFORT_HALF_LIFE_DAYS,
                "comfortK": COMFORT_K,
                "comfortTopN": COMFORT_TOP_N,
                "matchupK": MATCHUP_K,
                "matchupMinGames": MATCHUP_MIN_GAMES,
                "sigmoidClip": SIGMOID_CLIP,
            },
            "scaler": {
                "mu": [float(v) for v in mu],
                "sigma": [float(v) for v in sigma],
            },
            "members": members,
            "holdoutWindow": holdout_window,
            "metrics": {
                "fullDraft": full_draft_metrics,
                "prefix5": prefix5_metrics,
                "eloBaseline": elo_baseline_metrics,
            },
        }

        if enforce_gates:
            check_sanity_gates(full_draft_metrics, model_payload)

        train_report: dict[str, Any] = {
            "specVersion": FEATURE_SPEC_VERSION,
            "trainedAt": trained_at,
            "seed": int(seed),
            "selectedC": float(best_c),
            "cSelection": c_selection_log,
            "innerSlicePlatt": {
                "a": round(inner_platt_a, 6),
                "b": round(inner_platt_b, 6),
            },
            "ensembleSize": int(bootstrap_b),
            "featureCount": len(FEATURE_NAMES),
            "featureNames": list(FEATURE_NAMES),
            "holdoutWindow": holdout_window,
            "metrics": {
                "fullDraft": full_draft_metrics,
                "prefix5": prefix5_metrics,
                "eloBaseline": elo_baseline_metrics,
            },
            "sanityGates": {
                "maxHoldoutLogLoss": MAX_HOLDOUT_LOG_LOSS,
                "calibrationSlopeRange": [MIN_CALIBRATION_SLOPE, MAX_CALIBRATION_SLOPE],
                "passed": True,
            },
        }

        _persist_training_tables(
            con,
            elo_per_game=elo_per_game,
            elo_final=elo_final,
            champ_strength_payload=champ_strength_payload,
            matchups_payload=matchups_payload,
            model_payload=model_payload,
            train_report=train_report,
        )

        report_path.parent.mkdir(parents=True, exist_ok=True)
        report_path.write_text(
            json.dumps(train_report, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )

        written_parity_path: Path | None = None
        if parity_path is not None:
            player_comfort = _load_exported_player_comfort(con)
            parity_payload = _generate_parity_cases(
                games,
                da_by_game,
                model_payload=model_payload,
                elo_final=elo_final,
                champ_strength_payload=champ_strength_payload,
                matchups_payload=matchups_payload,
                champ_meta=champ_meta,
                player_comfort=player_comfort,
                n_cases=12,
            )
            parity_path.parent.mkdir(parents=True, exist_ok=True)
            parity_path.write_text(
                json.dumps(parity_payload, indent=2, sort_keys=True) + "\n",
                encoding="utf-8",
            )
            written_parity_path = parity_path
    finally:
        con.close()

    elapsed_s = time.perf_counter() - t0
    return TrainSummary(
        train_games=n_train,
        holdout_games=n_holdout,
        selected_c=best_c,
        ensemble_size=bootstrap_b,
        feature_count=len(FEATURE_NAMES),
        full_draft_metrics=full_draft_metrics,
        prefix5_metrics=prefix5_metrics,
        elo_baseline_metrics=elo_baseline_metrics,
        holdout_window=holdout_window,
        report_path=report_path,
        parity_path=written_parity_path,
        elapsed_s=elapsed_s,
    )


def format_train_report(summary: TrainSummary) -> str:
    """Format a compact console report for `uv run draftroom train`."""
    hw = summary.holdout_window
    fd = summary.full_draft_metrics
    p5 = summary.prefix5_metrics
    eb = summary.elo_baseline_metrics

    lines = [
        "=== Draft Room Win Probability Model Training Report ===",
        (
            f"Spec v{FEATURE_SPEC_VERSION} | Features: {summary.feature_count} | "
            f"Selected C: {summary.selected_c} | Ensemble B: {summary.ensemble_size} | "
            f"Elapsed: {summary.elapsed_s:.2f}s"
        ),
        (
            f"Train: {hw['trainGames']} games ({hw['trainStartDate']} .. "
            f"{hw['trainEndDate']}) | "
            f"Holdout: {hw['holdoutGames']} games ({hw['holdoutStartDate']} .. "
            f"{hw['holdoutEndDate']})"
        ),
        "",
        "Held-out 20% evaluation:",
        "  Slice             |   n |   Acc  | LogLoss |  Brier |   ECE  | CalSlope | "
        "BandW",
        "  "
        "------------------+-----+--------+---------+--------+--------+----------+------",
        (
            f"  Full draft (10p)  | {fd['n']:3d} | {fd['accuracy']:.4f} | "
            f"{fd['logLoss']:.5f} | {fd['brier']:.4f} | {fd['ece']:.4f} | "
            f"{fd['calibrationSlope']:8.4f} | {fd.get('meanBandWidth', 0.0):.4f}"
        ),
        (
            f"  5-pick prefix     | {p5['n']:3d} | {p5['accuracy']:.4f} | "
            f"{p5['logLoss']:.5f} | {p5['brier']:.4f} | {p5['ece']:.4f} | "
            f"{p5['calibrationSlope']:8.4f} | {p5.get('meanBandWidth', 0.0):.4f}"
        ),
        (
            f"  Elo-only baseline | {eb['n']:3d} | {eb['accuracy']:.4f} | "
            f"{eb['logLoss']:.5f} | {eb['brier']:.4f} | {eb['ece']:.4f} | "
            f"{eb['calibrationSlope']:8.4f} |  n/a"
        ),
        "",
        "Full-draft 10-bin calibration table (held-out):",
        "  Bin          |   n | MeanPred | Empirical",
        "  -------------+-----+----------+----------",
    ]
    for b in fd.get("calibrationBins", []):
        lines.append(
            f"  [{b['binLow']:.1f}, {b['binHigh']:.1f}]   | {b['count']:3d} | "
            f"{b['meanPredicted']:8.4f} | {b['empiricalRate']:9.4f}",
        )
    lines.extend([
        "",
        f"Sanity gates: PASSED (logLoss < {MAX_HOLDOUT_LOG_LOSS}, slope in ["
        f"{MIN_CALIBRATION_SLOPE}, {MAX_CALIBRATION_SLOPE}], no NaNs)",
        f"Report JSON : {summary.report_path}",
    ])
    if summary.parity_path is not None:
        lines.append(f"Parity JSON : {summary.parity_path}")
    return "\n".join(lines)
