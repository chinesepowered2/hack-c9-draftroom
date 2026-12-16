"""Aggregate table builders and pure analytics math for Draft Room (`draftroom build`).

Summoner's Rift Role Inference Heuristic (from `early_positions`, t in [60, 150]s):
- Map bounds are [0, 15000] x [0, 15000] with blue fountain near (500, 500) and
  red fountain near (14300, 14300).
- Points inside fountain/base (x + y < 3800 or x + y > 25800) are excluded when
  non-base samples exist.
- Lane corridor classification:
  * top lane: ((x < 2900 and y > 6500) or (y > 11900 and x < 8500)) and (y - x > 6500)
  * bot lane: ((y < 2900 and x > 6500) or (x > 11900 and y < 8500)) and (x - y > 6500)
  * mid lane: |x - y| < 1600 and 8500 <= x + y <= 21200
  * jungle: all remaining interior points (camps including Gromp/Krugs and river away
  from lanes).
- Per team-game assignment (5 active players):
  1. Jungle: player with highest `jg_frac + 0.15 * min(1, path_len / 12000)` when
     `jg_frac >= 0.15` (captures repetitive camp movement away from lanes).
  2. Mid: among remaining players, highest `mid_frac` when `mid_frac >= 0.30`.
  3. Side lanes & proximity pairing: among remaining 3 players, pair the closest
     duo by average Euclidean distance at matched timestamps in t in [60, 150].
     - Normal setup: duo in bot lane, solo in top lane -> is_lane_swap = False.
     - Lane swap: duo in top lane, solo in bot lane -> is_lane_swap = True,
       solo assigned `top`, duo assigned `(bot, support)`.
  4. Bot vs support within the paired duo: uses Data Dragon champion tags
   (Marksman vs Support/Tank) when available, with a pure spatial tie-breaker
   (lower roam/path spread -> bot, second paired player -> support) and a
   cross-game duo consistency pass that only swaps games whose per-game tag
   scores were tied. Fallback branches enforce one-to-one roles and split a
   shared bot corridor into bot and support.
- Players without early position samples or clear lane/jungle signal are marked
  `unassigned` and reported in the build summary.
"""

from __future__ import annotations

import json
import math
from collections import Counter, defaultdict
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timezone
from itertools import combinations
from typing import Any

import duckdb

HALF_LIFE_DAYS = 120.0
WILSON_Z_95 = 1.959963984540054
MAP_MAX = 15000.0
GRID_SIZE = 24
OBJECTIVE_BIN_S = 30
OBJECTIVE_MAX_S = 1200  # 20 minutes
HOW_TO_WIN_MIN_G1_PICKS = 5


@dataclass(frozen=True)
class RoleStats:
    total_rows: int
    assigned_rows: int
    unassigned_rows: int
    lane_swap_team_games: int
    total_team_games: int

    @property
    def assignment_rate(self) -> float:
        return self.assigned_rows / self.total_rows if self.total_rows > 0 else 0.0

    @property
    def unassigned_rate(self) -> float:
        return self.unassigned_rows / self.total_rows if self.total_rows > 0 else 0.0

    @property
    def lane_swap_rate(self) -> float:
        return (
            self.lane_swap_team_games / self.total_team_games
            if self.total_team_games > 0
            else 0.0
        )


@dataclass(frozen=True)
class AggregatesSummary:
    role_stats: RoleStats
    table_counts: dict[str, int]
    ref_date: str


def parse_iso_timestamp(value: str | None) -> datetime | None:
    """Parse an ISO-8601 timestamp string into a UTC-aware datetime."""
    if not value:
        return None
    s = value.strip()
    if not s:
        return None
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(s)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def decay_weight(
    game_dt: datetime | None,
    ref_dt: datetime | None,
    half_life_days: float = HALF_LIFE_DAYS,
) -> float:
    """Exponential time-decay weight with configurable half-life in days."""
    if game_dt is None or ref_dt is None:
        return 0.25
    if half_life_days <= 0:
        return 1.0
    age_days = max(0.0, (ref_dt - game_dt).total_seconds() / 86400.0)
    return float(math.pow(0.5, age_days / half_life_days))


def wilson_interval(k: int, n: int, z: float = WILSON_Z_95) -> tuple[float, float]:
    """Compute Wilson score confidence interval for k successes in n trials."""
    if n <= 0:
        return 0.0, 1.0
    k_clamped = max(0, min(k, n))
    p = k_clamped / n
    z2 = z * z
    denom = 1.0 + z2 / n
    center = (p + z2 / (2.0 * n)) / denom
    half = (z / denom) * math.sqrt((p * (1.0 - p) / n) + (z2 / (4.0 * n * n)))
    lo = 0.0 if k_clamped == 0 else max(0.0, center - half)
    hi = 1.0 if k_clamped == n else min(1.0, center + half)
    return lo, hi


def game_no_bucket(game_number: int) -> str:
    """Map series game number to Fearless bucket ('1', '2', '3+')."""
    if game_number <= 1:
        return "1"
    if game_number == 2:
        return "2"
    return "3+"


def patch_sort_key(patch: str) -> tuple[int, int]:
    """Sort patches numerically by (major, minor)."""
    parts = (patch or "").strip().split(".")
    try:
        major = int(parts[0]) if len(parts) >= 1 and parts[0].isdigit() else 0
        minor = int(parts[1]) if len(parts) >= 2 and parts[1].isdigit() else 0
    except ValueError:
        return 0, 0
    return major, minor


def patch_window_for_patch(patch: str) -> str:
    """Group League patches into split-aligned meta windows."""
    major, minor = patch_sort_key(patch)
    if major == 15:
        if minor <= 5:
            return "2025-S1"
        if minor <= 12:
            return "2025-S2"
        return "2025-S3"
    if major == 16:
        if minor <= 5:
            return "2026-S1"
        if minor <= 12:
            return "2026-S2"
        return "2026-S3"
    if major > 0:
        return f"P{major}"
    return "unknown"


def position_to_grid_cell(x: float, y: float) -> tuple[int, int]:
    """Bin a Summoner's Rift (x, y) coordinate into a 24x24 grid cell (0..23)."""
    gx = int(x / MAP_MAX * GRID_SIZE)
    gy = int(y / MAP_MAX * GRID_SIZE)
    gx = max(0, min(GRID_SIZE - 1, gx))
    gy = max(0, min(GRID_SIZE - 1, gy))
    return gx, gy


def classify_sr_point(x: float, y: float) -> str:
    """Classify a Summoner's Rift coordinate into base, top, mid, bot, or jungle.

    The +/-6500 diagonal offset excludes outer jungle camps (Gromp at ~2100,8400
    and Krugs at ~8400,2700) from side-lane corridors while capturing top and
    bot laning positions cleanly.
    """
    s = x + y
    if s < 3800.0 or s > 25800.0:
        return "base"
    if ((x < 2900.0 and y > 6500.0) or (y > 11900.0 and x < 8500.0)) and (
            y - x > 6500.0):
        return "top"
    if ((y < 2900.0 and x > 6500.0) or (x > 11900.0 and y < 8500.0)) and (
            x - y > 6500.0):
        return "bot"
    if abs(x - y) < 1600.0 and 8500.0 <= s <= 21200.0:
        return "mid"
    return "jungle"


def infer_jungler_start_side(points: list[tuple[int, float, float]]) -> str:
    """Determine jungler start side ('top', 'bot', 'unknown') from t in [90, 150]s.

    On Summoner's Rift, the diagonal y = x cleanly separates top-side jungle
    quadrants (y > x for both blue and red) from bot-side jungle quadrants (x >= y).
    """
    window = [
        (t, x, y)
        for t, x, y in sorted(points, key=lambda p: p[0])
        if 90 <= t <= 150 and classify_sr_point(x, y) != "base"
    ]
    if not window:
        window = [
            (t, x, y)
            for t, x, y in sorted(points, key=lambda p: p[0])
            if 60 <= t <= 180 and classify_sr_point(x, y) != "base"
        ]
    if not window:
        return "unknown"
    _, x0, y0 = window[0]
    return "top" if y0 > x0 else "bot"


def _compute_player_spatial_features(
    points: Sequence[tuple[int, float, float]],
) -> dict[str, Any]:
    """Compute lane fractions and movement metrics for one player in one game."""
    pts_primary = [(t, x, y) for t, x, y in points if 60 <= t <= 150]
    pts_all = [(t, x, y) for t, x, y in points if 60 <= t <= 240]
    pts = pts_primary if pts_primary else pts_all

    if not pts:
        return {
            "n": 0,
            "top_frac": 0.0,
            "mid_frac": 0.0,
            "bot_frac": 0.0,
            "jg_frac": 0.0,
            "path_len": 0.0,
            "roam_score": 0.0,
            "by_t": {},
            "raw_lane": "unassigned",
        }

    non_base = [(t, x, y) for t, x, y in pts if classify_sr_point(x, y) != "base"]
    eval_pts = non_base if non_base else pts

    counts = Counter(classify_sr_point(x, y) for _, x, y in eval_pts)
    n = len(eval_pts)
    top_frac = counts["top"] / n
    mid_frac = counts["mid"] / n
    bot_frac = counts["bot"] / n
    jg_frac = counts["jungle"] / n

    sorted_pts = sorted(pts, key=lambda p: p[0])
    path_len = sum(
        math.hypot(
            sorted_pts[i][1] - sorted_pts[i - 1][1],
            sorted_pts[i][2] - sorted_pts[i - 1][2],
        )
            for i in range(1, len(sorted_pts))
    )

    # Secondary roam/movement metric over t=60..240 for bot vs support tie-breaking
    sorted_all = sorted(pts_all, key=lambda p: p[0]) if pts_all else sorted_pts
    all_path_len = sum(
        math.hypot(
            sorted_all[i][1] - sorted_all[i - 1][1],
            sorted_all[i][2] - sorted_all[i - 1][2],
        )
        for i in range(1, len(sorted_all))
    )
    all_non_base = [classify_sr_point(x, y) for _, x, y in sorted_all]
    roam_frac = (
        sum(1 for z in all_non_base if z in ("jungle", "mid")) / len(all_non_base)
        if all_non_base
        else 0.0
    )
    roam_score = roam_frac * 5000.0 + all_path_len

    lane_scores = {
        "top": top_frac,
        "mid": mid_frac,
        "bot": bot_frac,
        "jungle": jg_frac,
    }
    raw_lane = max(lane_scores.items(), key=lambda kv: kv[1])[0]
    by_t = {t: (x, y) for t, x, y in pts}

    return {
        "n": n,
        "top_frac": top_frac,
        "mid_frac": mid_frac,
        "bot_frac": bot_frac,
        "jg_frac": jg_frac,
        "path_len": path_len,
        "roam_score": roam_score,
        "by_t": by_t,
        "raw_lane": raw_lane,
    }


def _pair_distance(f1: dict[str, Any], f2: dict[str, Any]) -> float:
    """Mean Euclidean distance between two players across matched timestamps."""
    t1 = f1["by_t"]
    t2 = f2["by_t"]
    common = set(t1.keys()) & set(t2.keys())
    if not common:
        return 99999.0
    dists = [math.hypot(t1[t][0] - t2[t][0], t1[t][1] - t2[t][1]) for t in common]
    return sum(dists) / len(dists)


def _champ_tag_score(
    pid: str,
    champ_tags_by_player: Mapping[str, tuple[str, ...]] | None,
) -> float:
    """Return Data Dragon tag score for bot vs support (positive means bot)."""
    tag_score = 0.0
    if champ_tags_by_player and pid in champ_tags_by_player:
        tags = set(champ_tags_by_player[pid])
        if "Marksman" in tags:
            tag_score += 2.0
        if "Support" in tags:
            tag_score -= 2.0
        if "Tank" in tags and "Marksman" not in tags:
            tag_score -= 1.0
    return tag_score


def _bot_vs_support_score(
    pid: str,
    feat: dict[str, Any],
    champ_tags_by_player: Mapping[str, tuple[str, ...]] | None,
) -> tuple[float, ...]:
    """Return score tuple where higher means more likely bot (ADC).

    Tag score is decisive when it differs; ties fall back to roam/spatial
    features (lower roam and higher bot-lane presence favor bot).
    """
    return (
        _champ_tag_score(pid, champ_tags_by_player),
        -float(feat["roam_score"]),
        float(feat["bot_frac"]),
        -float(feat["mid_frac"]),
        -float(feat["jg_frac"]),
        -float(feat["top_frac"]),
    )


def infer_team_roles(
    players_positions: Mapping[str, Sequence[tuple[int, float, float]]],
    champ_tags_by_player: Mapping[str, tuple[str, ...]] | None = None,
) -> tuple[dict[str, tuple[str, str]], bool]:
    """Infer roles for one team's players in one game from early_positions.

    Returns:
      - mapping player_id -> (role, raw_lane), where role is one of
        ('top', 'jungle', 'mid', 'bot', 'support', 'unassigned')
      - is_lane_swap boolean (True when duo is paired in top lane and solo in bot)
    """
    result, is_lane_swap, _tag_tied = _infer_team_roles(
        players_positions, champ_tags_by_player
    )
    return result, is_lane_swap


def _infer_team_roles(
    players_positions: Mapping[str, Sequence[tuple[int, float, float]]],
    champ_tags_by_player: Mapping[str, tuple[str, ...]] | None = None,
) -> tuple[dict[str, tuple[str, str]], bool, bool]:
    """Infer roles and report whether bot/support tag scores were tied."""
    feats = {pid: _compute_player_spatial_features(pts) for pid, pts in
        players_positions.items()}
    result: dict[str, tuple[str, str]] = {}
    tag_tied = False

    active_pids = [pid for pid, f in feats.items() if f["n"] > 0]
    for pid, f in feats.items():
        if f["n"] == 0:
            result[pid] = ("unassigned", "unassigned")

    if not active_pids:
        return result, False, tag_tied

    remaining = list(active_pids)

    # 1. Jungle: highest jungle fraction + movement away from lanes
    jg_candidates = [
        (
            f["jg_frac"] + 0.15 * min(1.0, f["path_len"] / 12000.0),
            f["jg_frac"],
            pid,
        )
        for pid in remaining
        for f in (feats[pid],)
    ]
    jg_candidates.sort(key=lambda item: (-item[0], -item[1], item[2]))
    if jg_candidates and jg_candidates[0][1] >= 0.15:
        jg_pid = jg_candidates[0][2]
        result[jg_pid] = ("jungle", feats[jg_pid]["raw_lane"])
        remaining.remove(jg_pid)

    # 2. Mid: highest mid_frac among remaining players
    if remaining:
        mid_candidates = sorted(
            remaining,
            key=lambda pid: (-feats[pid]["mid_frac"], pid),
        )
        if feats[mid_candidates[0]]["mid_frac"] >= 0.30:
            mid_pid = mid_candidates[0]
            result[mid_pid] = ("mid", feats[mid_pid]["raw_lane"])
            remaining.remove(mid_pid)

    # 3. Side lanes (typically 3 players: 1 solo top + 2 paired bot/support)
    is_lane_swap = False
    if len(remaining) == 3:
        # Pair the two closest teammates in t=60..150
        best_pair: tuple[str, str] | None = None
        best_dist = float("inf")
        for p1, p2 in combinations(sorted(remaining), 2):
            d = _pair_distance(feats[p1], feats[p2])
            # Also reward sharing the same side lane
            same_bot = min(feats[p1]["bot_frac"], feats[p2]["bot_frac"])
            same_top = min(feats[p1]["top_frac"], feats[p2]["top_frac"])
            eff_d = d - 2500.0 * max(same_bot, same_top)
            if eff_d < best_dist:
                best_dist = eff_d
                best_pair = (p1, p2)

        assert best_pair is not None
        p_a, p_b = best_pair
        solo_pid = next(pid for pid in remaining if pid not in best_pair)

        duo_bot = 0.5 * (feats[p_a]["bot_frac"] + feats[p_b]["bot_frac"])
        duo_top = 0.5 * (feats[p_a]["top_frac"] + feats[p_b]["top_frac"])
        solo_top = feats[solo_pid]["top_frac"]
        solo_bot = feats[solo_pid]["bot_frac"]

        if duo_top > duo_bot and duo_top >= 0.25 and solo_bot >= 0.25:
            is_lane_swap = True
            result[solo_pid] = ("top", feats[solo_pid]["raw_lane"])
            duo_valid = True
        elif duo_bot >= 0.25 and solo_top >= 0.25:
            is_lane_swap = False
            result[solo_pid] = ("top", feats[solo_pid]["raw_lane"])
            duo_valid = True
        elif duo_bot >= 0.25 or duo_top >= 0.25:
            is_lane_swap = duo_top > duo_bot and solo_bot > solo_top
            if max(solo_top, solo_bot) >= 0.20:
                result[solo_pid] = ("top", feats[solo_pid]["raw_lane"])
            else:
                result[solo_pid] = ("unassigned", feats[solo_pid]["raw_lane"])
            duo_valid = True
        else:
            duo_valid = False
            for pid in remaining:
                result[pid] = ("unassigned", feats[pid]["raw_lane"])

        if duo_valid:
            score_a = _bot_vs_support_score(p_a, feats[p_a], champ_tags_by_player)
            score_b = _bot_vs_support_score(p_b, feats[p_b], champ_tags_by_player)
            tag_tied = score_a[0] == score_b[0]
            if score_a >= score_b:
                bot_pid, sup_pid = p_a, p_b
            else:
                bot_pid, sup_pid = p_b, p_a
            result[bot_pid] = ("bot", feats[bot_pid]["raw_lane"])
            result[sup_pid] = ("support", feats[sup_pid]["raw_lane"])
    else:
        # Fallback for partial/unusual team counts: one-to-one role assignment
        # (never two bots); a shared bot corridor splits into bot and support.
        used_roles = {
            role for role, _raw in result.values() if role != "unassigned"
        }
        preferred: dict[str, str] = {}
        for pid in remaining:
            f = feats[pid]
            if f["top_frac"] >= 0.40:
                preferred[pid] = "top"
            elif f["bot_frac"] >= 0.40:
                preferred[pid] = "bot"
            elif f["mid_frac"] >= 0.40:
                preferred[pid] = "mid"
            elif f["jg_frac"] >= 0.25:
                preferred[pid] = "jungle"
            else:
                preferred[pid] = "unassigned"

        fallback_roles = {pid: "unassigned" for pid in remaining}
        bot_pids = [pid for pid in remaining if preferred[pid] == "bot"]
        if len(bot_pids) >= 2 and "bot" not in used_roles:
            ranked_bot = sorted(
                bot_pids,
                key=lambda pid: (
                    tuple(
                        -v
                        for v in _bot_vs_support_score(
                            pid, feats[pid], champ_tags_by_player
                        )
                    ),
                    pid,
                ),
            )
            best_bot = ranked_bot[0]
            fallback_roles[best_bot] = "bot"
            used_roles.add("bot")
            tag_tied = (
                _champ_tag_score(best_bot, champ_tags_by_player)
                == _champ_tag_score(ranked_bot[1], champ_tags_by_player)
            )
            if "support" not in used_roles:
                fallback_roles[ranked_bot[1]] = "support"
                used_roles.add("support")

        role_metrics: dict[str, Any] = {
            "top": lambda pid: feats[pid]["top_frac"],
            "mid": lambda pid: feats[pid]["mid_frac"],
            "jungle": lambda pid: feats[pid]["jg_frac"],
            "bot": lambda pid: feats[pid]["bot_frac"],
        }
        for role in ("top", "mid", "jungle", "bot"):
            if role in used_roles:
                continue
            candidates = [
                pid
                for pid in remaining
                if fallback_roles[pid] == "unassigned" and preferred[pid] == role
            ]
            if not candidates:
                continue
            metric = role_metrics[role]
            best = sorted(candidates, key=lambda pid: (-metric(pid), pid))[0]
            fallback_roles[best] = role
            used_roles.add(role)

        for pid in remaining:
            result[pid] = (fallback_roles[pid], feats[pid]["raw_lane"])

    return result, is_lane_swap, tag_tied


def _load_champion_tags(con: duckdb.DuckDBPyConnection) -> dict[str, tuple[str, ...]]:
    """Load champion_id -> Data Dragon tags tuple if the champions table exists."""
    tables = {str(r[0]) for r in con.execute("SHOW TABLES").fetchall()}
    if "champions" not in tables:
        return {}
    out: dict[str, tuple[str, ...]] = {}
    for cid, tags_raw in con.execute(
            "SELECT champion_id, tags FROM champions",
    ).fetchall():
        try:
            parsed = json.loads(str(tags_raw or "[]"))
            if isinstance(parsed, list):
                out[str(cid)] = tuple(str(t) for t in parsed)
        except json.JSONDecodeError:
            pass
    return out


def build_rosters_roles(
    con: duckdb.DuckDBPyConnection,
) -> tuple[list[tuple[Any, ...]], RoleStats]:
    """Infer roles for every active roster row across all valid games."""
    champ_tags = _load_champion_tags(con)

    roster_rows = con.execute(
        """
        SELECT r.game_id,
               r.team_id,
               r.player_id,
               r.player_name,
               r.champion_id,
               r.champion_name
        FROM rosters r
                 JOIN games g ON g.game_id = r.game_id
                 JOIN series s ON s.series_id = g.series_id
        WHERE s.valid = TRUE
          AND g.valid = TRUE
          AND r.champion_id IS NOT NULL
          AND r.champion_id != ''
        ORDER BY r.game_id, r.team_id, r.player_id
        """,
    ).fetchall()

    if not roster_rows:
        return (
            [],
            RoleStats(
                total_rows=0,
                assigned_rows=0,
                unassigned_rows=0,
                lane_swap_team_games=0,
                total_team_games=0,
            ),
        )

    pos_rows = con.execute(
        """
        SELECT ep.game_id, ep.player_id, ep.t_seconds, ep.x, ep.y
        FROM early_positions ep
                 JOIN games g ON g.game_id = ep.game_id
                 JOIN series s ON s.series_id = g.series_id
        WHERE s.valid = TRUE
          AND g.valid = TRUE
          AND ep.t_seconds BETWEEN 60 AND 240
        """,
    ).fetchall()

    pos_by_gp: dict[tuple[str, str], list[tuple[int, float, float]]] = defaultdict(list)
    for gid, pid, t_s, x, y in pos_rows:
        pos_by_gp[(str(gid), str(pid))].append((int(t_s), float(x), float(y)))

    by_gt: dict[tuple[str, str], list[tuple[str, str, str, str]]] = defaultdict(list)
    for gid, tid, pid, pname, cid, cname in roster_rows:
        by_gt[(str(gid), str(tid))].append((
            str(pid),
            str(pname or ""),
            str(cid),
            str(cname or ""),
        ))

    # Pass 1: spatial + tag per-game role inference
    per_gt_assignments: dict[tuple[str, str], dict[str, tuple[str, str]]] = {}
    per_gt_swap: dict[tuple[str, str], bool] = {}
    per_gt_tag_tied: dict[tuple[str, str], bool] = {}

    for (gid, tid), players in by_gt.items():
        players_positions = {
            pid: pos_by_gp.get((gid, pid), []) for pid, _pname, _cid, _cname in players
        }
        tags_map = {
            pid: champ_tags[cid]
            for pid, _pname, cid, _cname in players
            if cid in champ_tags
        }
        role_map, is_swap, tag_tied = _infer_team_roles(
            players_positions, tags_map or None
        )
        per_gt_assignments[(gid, tid)] = role_map
        per_gt_swap[(gid, tid)] = is_swap
        per_gt_tag_tied[(gid, tid)] = tag_tied

    # Pass 2: cross-game duo consistency for bot vs support ONLY within confirmed duo
    # pairs
    bot_votes: Counter[str] = Counter()
    sup_votes: Counter[str] = Counter()
    for role_map in per_gt_assignments.values():
        for pid, (role, _raw) in role_map.items():
            if role == "bot":
                bot_votes[pid] += 1
            elif role == "support":
                sup_votes[pid] += 1

    for (gid, tid), role_map in per_gt_assignments.items():
        if not per_gt_tag_tied.get((gid, tid), False):
            continue
        bot_pids = [pid for pid, (r, _) in role_map.items() if r == "bot"]
        sup_pids = [pid for pid, (r, _) in role_map.items() if r == "support"]
        if len(bot_pids) == 1 and len(sup_pids) == 1:
            b_pid = bot_pids[0]
            s_pid = sup_pids[0]
            b_tot = bot_votes[b_pid] + sup_votes[b_pid]
            s_tot = bot_votes[s_pid] + sup_votes[s_pid]
            if b_tot >= 3 and s_tot >= 3:
                b_bot_rate = bot_votes[b_pid] / b_tot
                s_bot_rate = bot_votes[s_pid] / s_tot
                if s_bot_rate - b_bot_rate >= 0.35:
                    b_raw = role_map[b_pid][1]
                    s_raw = role_map[s_pid][1]
                    role_map[b_pid] = ("support", b_raw)
                    role_map[s_pid] = ("bot", s_raw)

    out_rows: list[tuple[Any, ...]] = []
    assigned = 0
    unassigned = 0
    swap_team_games = 0
    total_team_games = len(by_gt)

    for (gid, tid), players in sorted(by_gt.items()):
        role_map = per_gt_assignments[(gid, tid)]
        is_swap = per_gt_swap[(gid, tid)]
        if is_swap:
            swap_team_games += 1
        for pid, pname, cid, cname in players:
            role, raw_lane = role_map.get(pid, ("unassigned", "unassigned"))
            if role == "unassigned":
                unassigned += 1
            else:
                assigned += 1
            out_rows.append((gid, tid, pid, pname, cid, cname, role, raw_lane, is_swap))

    stats = RoleStats(
        total_rows=len(out_rows),
        assigned_rows=assigned,
        unassigned_rows=unassigned,
        lane_swap_team_games=swap_team_games,
        total_team_games=total_team_games,
    )
    return out_rows, stats


def _get_reference_timestamp(con: duckdb.DuckDBPyConnection) -> datetime:
    """Return max valid game started_at timestamp (deterministic recency anchor)."""
    row = con.execute(
        """
        SELECT MAX(g.started_at)
        FROM games g
                 JOIN series s ON s.series_id = g.series_id
        WHERE s.valid = TRUE
          AND g.valid = TRUE
          AND g.started_at IS NOT NULL
        """,
    ).fetchone()
    dt = parse_iso_timestamp(str(row[0])) if row and row[0] else None
    return dt or datetime(2026, 10, 15, tzinfo=timezone.utc)


def build_team_champ_stats(
    con: duckdb.DuckDBPyConnection,
    ref_dt: datetime,
) -> list[tuple[Any, ...]]:
    """Compute per (team_id, champion_id, patch, side, game_no_bucket) stats with
    decay."""
    game_rows = con.execute(
        """
        SELECT g.game_id,
               g.patch,
               g.game_number,
               g.started_at,
               g.blue_team_id,
               g.red_team_id,
               g.winner_team_id
        FROM games g
                 JOIN series s ON s.series_id = g.series_id
        WHERE s.valid = TRUE
          AND g.valid = TRUE
        """,
    ).fetchall()

    game_info: dict[str, tuple[str, str, float, str]] = {}
    # slice_key = (team_id, patch, side, bucket) -> [games_count, weighted_games]
    slice_totals: dict[tuple[str, str, str, str], list[float]] = defaultdict(
        lambda: [0.0, 0.0],
    )

    for gid, patch, gnum, started_at, blue_tid, red_tid, winner_tid in game_rows:
        gid_s = str(gid)
        patch_s = str(patch or "unknown")
        bucket = game_no_bucket(int(gnum or 1))
        w = decay_weight(parse_iso_timestamp(started_at), ref_dt)
        game_info[gid_s] = (patch_s, bucket, w, str(winner_tid or ""))

        if blue_tid:
            k_b = (str(blue_tid), patch_s, "blue", bucket)
            slice_totals[k_b][0] += 1.0
            slice_totals[k_b][1] += w
        if red_tid:
            k_r = (str(red_tid), patch_s, "red", bucket)
            slice_totals[k_r][0] += 1.0
            slice_totals[k_r][1] += w

    action_rows = con.execute(
        """
        SELECT da.game_id,
               da.team_id,
               da.side,
               da.kind,
               da.champion_id,
               da.champion_name
        FROM draft_actions da
                 JOIN games g ON g.game_id = da.game_id
                 JOIN series s ON s.series_id = g.series_id
        WHERE s.valid = TRUE
          AND g.valid = TRUE
          AND da.champion_id IS NOT NULL
          AND da.champion_id != ''
        """,
    ).fetchall()

    # key = (team_id, champion_id, patch, side, bucket)
    # value = [picks, bans, wins, rw_picks, rw_bans, rw_wins]
    agg: dict[tuple[str, str, str, str, str], list[float]] = defaultdict(
        lambda: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
    )
    champ_names: dict[str, str] = {}

    for gid, tid, side, kind, cid, cname in action_rows:
        gid_s = str(gid)
        if gid_s not in game_info:
            continue
        patch_s, bucket, w, winner_tid = game_info[gid_s]
        tid_s = str(tid or "")
        side_s = str(side or "")
        cid_s = str(cid)
        if cname and cid_s not in champ_names:
            champ_names[cid_s] = str(cname)
        key = (tid_s, cid_s, patch_s, side_s, bucket)
        rec = agg[key]
        if kind == "pick":
            rec[0] += 1.0
            rec[3] += w
            if winner_tid == tid_s:
                rec[2] += 1.0
                rec[5] += w
        elif kind == "ban":
            rec[1] += 1.0
            rec[4] += w

    out: list[tuple[Any, ...]] = []
    for (tid_s, cid_s, patch_s, side_s, bucket), vals in sorted(agg.items()):
        s_tot = slice_totals.get((tid_s, patch_s, side_s, bucket), [0.0, 0.0])
        out.append((
            tid_s,
            cid_s,
            champ_names.get(cid_s, ""),
            patch_s,
            patch_window_for_patch(patch_s),
            side_s,
            bucket,
            int(vals[0]),
            int(vals[1]),
            int(vals[2]),
            int(s_tot[0]),
            round(vals[3], 6),
            round(vals[4], 6),
            round(vals[5], 6),
            round(s_tot[1], 6),
        ))
    return out


def compute_player_primary_roles(
    con: duckdb.DuckDBPyConnection,
    ref_dt: datetime,
) -> dict[str, tuple[str, str, str]]:
    """Return player_id -> (player_name, latest_team_id, primary_role)."""
    rows = con.execute(
        """
        SELECT rr.player_id, rr.player_name, rr.team_id, rr.role, g.started_at
        FROM rosters_roles rr
                 JOIN games g ON g.game_id = rr.game_id
        ORDER BY g.started_at, g.game_id
        """,
    ).fetchall()

    role_weights: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    role_counts: dict[str, Counter[str]] = defaultdict(Counter)
    latest_meta: dict[str, tuple[str, str]] = {}

    for pid, pname, tid, role, started_at in rows:
        pid_s = str(pid)
        latest_meta[pid_s] = (str(pname or ""), str(tid or ""))
        role_s = str(role or "unassigned")
        if role_s != "unassigned":
            w = decay_weight(parse_iso_timestamp(started_at), ref_dt)
            role_weights[pid_s][role_s] += w
            role_counts[pid_s][role_s] += 1

    out: dict[str, tuple[str, str, str]] = {}
    for pid_s, (pname, tid) in latest_meta.items():
        if role_counts[pid_s]:
            best_role = max(
                role_counts[pid_s].keys(),
                key=lambda r: (role_counts[pid_s][r], role_weights[pid_s][r], r),
            )
        else:
            best_role = "unassigned"
        out[pid_s] = (pname, tid, best_role)
    return out


def build_player_champ_stats(
    con: duckdb.DuckDBPyConnection,
    ref_dt: datetime,
    primary_roles: dict[str, tuple[str, str, str]],
) -> list[tuple[Any, ...]]:
    """Compute per (player_id, champion_id, patch) stats with primary role and
    recency."""
    rows = con.execute(
        """
        SELECT rr.player_id,
               rr.player_name,
               rr.team_id,
               rr.champion_id,
               rr.champion_name,
               g.patch,
               g.started_at,
               g.winner_team_id
        FROM rosters_roles rr
                 JOIN games g ON g.game_id = rr.game_id
        """,
    ).fetchall()

    # key = (player_id, champion_id, patch) -> [games, wins, rw_games, rw_wins]
    agg: dict[tuple[str, str, str], list[float]] = defaultdict(
        lambda: [0.0, 0.0, 0.0, 0.0],
    )
    champ_names: dict[str, str] = {}

    for pid, _pname, tid, cid, cname, patch, started_at, winner_tid in rows:
        pid_s = str(pid)
        cid_s = str(cid)
        patch_s = str(patch or "unknown")
        if cname and cid_s not in champ_names:
            champ_names[cid_s] = str(cname)
        w = decay_weight(parse_iso_timestamp(started_at), ref_dt)
        rec = agg[(pid_s, cid_s, patch_s)]
        rec[0] += 1.0
        rec[2] += w
        if str(tid or "") == str(winner_tid or ""):
            rec[1] += 1.0
            rec[3] += w

    out: list[tuple[Any, ...]] = []
    for (pid_s, cid_s, patch_s), vals in sorted(agg.items()):
        pname, latest_tid, prole = primary_roles.get(pid_s, ("", "", "unassigned"))
        out.append((
            pid_s,
            pname,
            latest_tid,
            prole,
            cid_s,
            champ_names.get(cid_s, ""),
            patch_s,
            patch_window_for_patch(patch_s),
            int(vals[0]),
            int(vals[1]),
            round(vals[2], 6),
            round(vals[3], 6),
        ))
    return out


def build_flex_stats(con: duckdb.DuckDBPyConnection) -> list[tuple[Any, ...]]:
    """Compute per champion role distribution from rosters_roles."""
    rows = con.execute(
        """
        SELECT rr.champion_id,
               rr.champion_name,
               rr.role,
               COUNT(*)                                                       AS games,
               SUM(CASE WHEN rr.team_id = g.winner_team_id THEN 1 ELSE 0 END) AS wins
        FROM rosters_roles rr
                 JOIN games g ON g.game_id = rr.game_id
        WHERE rr.role != 'unassigned'
        GROUP BY rr.champion_id, rr.champion_name, rr.role
        """,
    ).fetchall()

    totals: Counter[str] = Counter()
    names: dict[str, str] = {}
    by_champ_role: dict[tuple[str, str], list[int]] = defaultdict(lambda: [0, 0])

    for cid, cname, role, games, wins in rows:
        cid_s = str(cid)
        role_s = str(role)
        if cname and cid_s not in names:
            names[cid_s] = str(cname)
        by_champ_role[(cid_s, role_s)][0] += int(games)
        by_champ_role[(cid_s, role_s)][1] += int(wins)
        totals[cid_s] += int(games)

    out: list[tuple[Any, ...]] = []
    for (cid_s, role_s), (games, wins) in sorted(
            by_champ_role.items(),
            key=lambda kv: (names.get(kv[0][0], ""), -kv[1][0], kv[0][1]),
    ):
        tot = totals[cid_s]
        share = games / tot if tot > 0 else 0.0
        out.append((
            cid_s,
            names.get(cid_s, ""),
            role_s,
            games,
            wins,
            tot,
            round(share, 6),
        ))
    return out


def build_fearless_shift(
    con: duckdb.DuckDBPyConnection,
    ref_dt: datetime,
    primary_roles: dict[str, tuple[str, str, str]],
) -> tuple[list[tuple[Any, ...]], list[tuple[Any, ...]]]:
    """Compute per-team Fearless pick/ban shift by game_no bucket and per-player pool
    depth."""
    fearless_games = con.execute(
        """
        WITH fearless_series AS (SELECT g.series_id
                                 FROM games g
                                          JOIN series s ON s.series_id = g.series_id
                                 WHERE s.valid = TRUE
                                   AND g.valid = TRUE
                                 GROUP BY g.series_id
                                 HAVING COUNT(*) >= 2)
        SELECT g.game_id,
               g.game_number,
               g.started_at,
               g.blue_team_id,
               g.red_team_id,
               g.winner_team_id
        FROM games g
                 JOIN fearless_series fs ON fs.series_id = g.series_id
        WHERE g.valid = TRUE
        """,
    ).fetchall()

    game_meta: dict[str, tuple[str, float, str]] = {}
    bucket_games: Counter[tuple[str, str]] = Counter()
    for gid, gnum, started_at, b_tid, r_tid, w_tid in fearless_games:
        gid_s = str(gid)
        bucket = game_no_bucket(int(gnum or 1))
        w = decay_weight(parse_iso_timestamp(started_at), ref_dt)
        game_meta[gid_s] = (bucket, w, str(w_tid or ""))
        if b_tid:
            bucket_games[(str(b_tid), bucket)] += 1
        if r_tid:
            bucket_games[(str(r_tid), bucket)] += 1

    action_rows = con.execute(
        """
        SELECT da.game_id, da.team_id, da.kind, da.champion_id, da.champion_name
        FROM draft_actions da
        WHERE da.champion_id IS NOT NULL
          AND da.champion_id != ''
        """,
    ).fetchall()

    # key = (team_id, bucket, champion_id) -> [picks, bans, wins, rw_picks, rw_bans]
    shift_agg: dict[tuple[str, str, str], list[float]] = defaultdict(
        lambda: [0.0, 0.0, 0.0, 0.0, 0.0],
    )
    champ_names: dict[str, str] = {}

    for gid, tid, kind, cid, cname in action_rows:
        gid_s = str(gid)
        if gid_s not in game_meta:
            continue
        bucket, w, winner_tid = game_meta[gid_s]
        tid_s = str(tid or "")
        cid_s = str(cid)
        if cname and cid_s not in champ_names:
            champ_names[cid_s] = str(cname)
        rec = shift_agg[(tid_s, bucket, cid_s)]
        if kind == "pick":
            rec[0] += 1.0
            rec[3] += w
            if winner_tid == tid_s:
                rec[2] += 1.0
        elif kind == "ban":
            rec[1] += 1.0
            rec[4] += w

    shift_rows: list[tuple[Any, ...]] = []
    for (tid_s, bucket, cid_s), vals in sorted(shift_agg.items()):
        g_in_b = bucket_games.get((tid_s, bucket), 0)
        pick_rate = vals[0] / g_in_b if g_in_b > 0 else 0.0
        ban_rate = vals[1] / g_in_b if g_in_b > 0 else 0.0
        shift_rows.append((
            tid_s,
            bucket,
            cid_s,
            champ_names.get(cid_s, ""),
            int(vals[0]),
            int(vals[1]),
            int(vals[2]),
            int(g_in_b),
            round(pick_rate, 6),
            round(ban_rate, 6),
            round(vals[3], 6),
            round(vals[4], 6),
        ))

    # Pool depth per player across fearless multi-game series
    roster_rows = con.execute(
        """
        SELECT rr.game_id, rr.player_id, rr.champion_id
        FROM rosters_roles rr
        """,
    ).fetchall()

    p_total_games: Counter[str] = Counter()
    p_champ_counts: dict[str, Counter[str]] = defaultdict(Counter)
    p_champs_by_bucket: dict[str, dict[str, set[str]]] = defaultdict(
        lambda: {"1": set(), "2": set(), "3+": set()},
    )
    p_g3plus_games: Counter[str] = Counter()

    for gid, pid, cid in roster_rows:
        gid_s = str(gid)
        if gid_s not in game_meta:
            continue
        bucket, _w, _winner = game_meta[gid_s]
        pid_s = str(pid)
        cid_s = str(cid)
        p_total_games[pid_s] += 1
        p_champ_counts[pid_s][cid_s] += 1
        p_champs_by_bucket[pid_s][bucket].add(cid_s)
        if bucket == "3+":
            p_g3plus_games[pid_s] += 1

    pool_rows: list[tuple[Any, ...]] = []
    for pid_s in sorted(p_total_games.keys()):
        pname, latest_tid, prole = primary_roles.get(pid_s, ("", "", "unassigned"))
        cc = p_champ_counts[pid_s]
        comfort_3plus = sum(1 for cnt in cc.values() if cnt >= 3)
        buckets = p_champs_by_bucket[pid_s]
        pool_rows.append((
            pid_s,
            pname,
            latest_tid,
            prole,
            int(p_total_games[pid_s]),
            len(cc),
            len(buckets["1"]),
            len(buckets["2"]),
            len(buckets["3+"]),
            int(p_g3plus_games[pid_s]),
            comfort_3plus,
        ))

    return shift_rows, pool_rows


def build_first_pick_priority(
    con: duckdb.DuckDBPyConnection,
) -> list[tuple[Any, ...]]:
    """Compute per (team_id, side) first pick and first ban priority counts."""
    rows = con.execute(
        """
        SELECT da.game_id,
               da.seq,
               da.kind,
               da.team_id,
               da.side,
               da.champion_id,
               da.champion_name
        FROM draft_actions da
                 JOIN games g ON g.game_id = da.game_id
                 JOIN series s ON s.series_id = g.series_id
        WHERE s.valid = TRUE
          AND g.valid = TRUE
          AND da.champion_id IS NOT NULL
          AND da.champion_id != ''
        ORDER BY da.game_id, da.seq
        """,
    ).fetchall()

    by_game: dict[str, list[tuple[int, str, str, str, str, str]]] = defaultdict(list)
    for gid, seq, kind, tid, side, cid, cname in rows:
        by_game[str(gid)].append((
            int(seq),
            str(kind),
            str(tid or ""),
            str(side or ""),
            str(cid),
            str(cname or ""),
        ))

    team_side_games: Counter[tuple[str, str]] = Counter()
    # key = (team_id, side, action_kind, champion_id) -> [count, first_selection_count]
    counts: dict[tuple[str, str, str, str], list[int]] = defaultdict(lambda: [0, 0])
    champ_names: dict[str, str] = {}

    for _gid, actions in by_game.items():
        if not actions:
            continue
        # Determine overall first ban seq and overall first pick seq (handles blue or
        # red first selection)
        first_ban_seq = next((a[0] for a in actions if a[1] == "ban"), None)
        first_pick_seq = next((a[0] for a in actions if a[1] == "pick"), None)

        seen_team_side: set[tuple[str, str]] = set()
        seen_first_ban: set[tuple[str, str]] = set()
        seen_first_pick: set[tuple[str, str]] = set()

        for seq, kind, tid, side, cid, cname in actions:
            if cname and cid not in champ_names:
                champ_names[cid] = cname
            ts = (tid, side)
            if ts not in seen_team_side:
                seen_team_side.add(ts)
                team_side_games[ts] += 1

            if kind == "ban" and ts not in seen_first_ban:
                seen_first_ban.add(ts)
                rec = counts[(tid, side, "first_ban", cid)]
                rec[0] += 1
                if first_ban_seq is not None and seq == first_ban_seq:
                    rec[1] += 1
            elif kind == "pick" and ts not in seen_first_pick:
                seen_first_pick.add(ts)
                rec = counts[(tid, side, "first_pick", cid)]
                rec[0] += 1
                if first_pick_seq is not None and seq == first_pick_seq:
                    rec[1] += 1

    out: list[tuple[Any, ...]] = []
    for (tid, side, action_kind, cid), (cnt, first_sel_cnt) in sorted(
            counts.items(),
            key=lambda kv: (kv[0][0], kv[0][1], kv[0][2], -kv[1][0], kv[0][3]),
    ):
        g_tot = team_side_games[(tid, side)]
        share = cnt / g_tot if g_tot > 0 else 0.0
        out.append((
            tid,
            side,
            action_kind,
            cid,
            champ_names.get(cid, ""),
            cnt,
            g_tot,
            round(share, 6),
            first_sel_cnt,
        ))
    return out


def build_target_bans(
    con: duckdb.DuckDBPyConnection,
    primary_roles: dict[str, tuple[str, str, str]],
) -> list[tuple[Any, ...]]:
    """Compute phase-2 bans hitting an opposing player's top-5 comfort champions,
    using only games strictly before each ban game in that patch window."""
    # Load valid games' patch window and start time
    game_meta: dict[str, tuple[str, datetime | None]] = {}
    for gid, patch, started_at in con.execute(
            """
            SELECT g.game_id, g.patch, g.started_at
            FROM games g
                     JOIN series s ON s.series_id = g.series_id
            WHERE s.valid = TRUE
              AND g.valid = TRUE
            """,
    ).fetchall():
        game_meta[str(gid)] = (
            patch_window_for_patch(str(patch or "unknown")),
            parse_iso_timestamp(str(started_at or "")),
        )

    # Load active rosters per game
    # game_id -> list of (team_id, player_id, player_name, champion_id)
    rosters_by_game: dict[str, list[tuple[str, str, str, str]]] = defaultdict(list)
    for gid, tid, pid, pname, cid in con.execute(
            """
            SELECT game_id, team_id, player_id, player_name, champion_id
            FROM rosters_roles
            """,
    ).fetchall():
        rosters_by_game[str(gid)].append((
            str(tid),
            str(pid),
            str(pname or ""),
            str(cid),
        ))

    # Player champion history per valid game: (started_at, patch_window, champion_id)
    player_history: dict[str, list[tuple[datetime | None, str, str]]] = defaultdict(
        list,
    )
    for gid, roster in rosters_by_game.items():
        meta = game_meta.get(gid)
        if meta is None:
            continue
        pwin, game_dt = meta
        for _tid, pid, _pname, cid in roster:
            player_history[pid].append((game_dt, pwin, cid))

    # Load draft actions ordered by seq
    actions_by_game: dict[str, list[tuple[int, str, str, str, str]]] = defaultdict(list)
    for gid, seq, kind, tid, cid, cname in con.execute(
            """
            SELECT da.game_id,
                   da.seq,
                   da.kind,
                   da.team_id,
                   da.champion_id,
                   da.champion_name
            FROM draft_actions da
                     JOIN games g ON g.game_id = da.game_id
                     JOIN series s ON s.series_id = g.series_id
            WHERE s.valid = TRUE
              AND g.valid = TRUE
              AND da.champion_id IS NOT NULL
              AND da.champion_id != ''
            ORDER BY da.game_id, da.seq
            """,
    ).fetchall():
        actions_by_game[str(gid)].append((
            int(seq),
            str(kind),
            str(tid or ""),
            str(cid),
            str(cname or ""),
        ))

    # key = (player_id, game_id) -> (top5 champion -> weight, window_n)
    top5_cache: dict[tuple[str, str], tuple[dict[str, float], int]] = {}

    def top5_for_game(pid: str, gid: str) -> tuple[dict[str, float], int]:
        key = (pid, gid)
        cached = top5_cache.get(key)
        if cached is not None:
            return cached
        meta = game_meta.get(gid)
        if meta is None or meta[1] is None:
            top5_cache[key] = ({}, 0)
            return top5_cache[key]
        pwin, ban_dt = meta
        if ban_dt is None:
            top5_cache[key] = ({}, 0)
            return top5_cache[key]

        champ_games: Counter[str] = Counter()
        champ_weight: dict[str, float] = defaultdict(float)
        window_n = 0
        for game_dt, hist_pwin, cid in player_history.get(pid, []):
            if hist_pwin != pwin:
                continue
            if game_dt is None or game_dt >= ban_dt:
                continue
            window_n += 1
            champ_games[cid] += 1
            champ_weight[cid] += decay_weight(game_dt, ban_dt)

        eligible = [
            (champ_weight[cid], champ_games[cid], cid)
            for cid in champ_games
            if champ_games[cid] >= 3
        ]
        eligible.sort(key=lambda x: (-x[0], -x[1], x[2]))
        top5 = {cid: weight for weight, _games, cid in eligible[:5]}
        top5_cache[key] = (top5, window_n)
        return top5_cache[key]

    # key = (banning_team_id, target_team_id, target_player_id, champion_id) -> hits
    hits: Counter[tuple[str, str, str, str]] = Counter()
    phase2_bans_vs_player: Counter[tuple[str, str]] = Counter()
    window_n_by_hit: dict[tuple[str, str, str, str], int] = {}
    champ_names: dict[str, str] = {}

    for gid, actions in actions_by_game.items():
        if gid not in game_meta or gid not in rosters_by_game:
            continue
        first_pick_seq = next((a[0] for a in actions if a[1] == "pick"), None)
        if first_pick_seq is None:
            continue

        # Identify phase-1 picked champions per team (before phase 2 bans begin)
        phase2_ban_seqs = [a[0] for a in actions if
            a[1] == "ban" and a[0] > first_pick_seq]
        if not phase2_ban_seqs:
            continue
        phase2_start = min(phase2_ban_seqs)

        phase1_picks_by_team: dict[str, set[str]] = defaultdict(set)
        for seq, kind, tid, cid, cname in actions:
            if cname and cid not in champ_names:
                champ_names[cid] = cname
            if kind == "pick" and seq < phase2_start:
                phase1_picks_by_team[tid].add(cid)

        roster = rosters_by_game[gid]
        for seq, kind, banning_tid, banned_cid, _cname in actions:
            if kind != "ban" or seq < phase2_start:
                continue
            opp_players = [r for r in roster if r[0] != banning_tid]
            if not opp_players:
                continue

            # Opposing players whose champion was not picked in this game's phase 1
            unpicked_opp = [
                r for r in opp_players if
                r[3] not in phase1_picks_by_team.get(r[0], set())
            ]
            if not unpicked_opp:
                continue

            for _opp_tid, opp_pid, _opp_pname, _opp_cid in unpicked_opp:
                phase2_bans_vs_player[(banning_tid, opp_pid)] += 1

            best: tuple[float, str, str, int] | None = None
            for opp_tid, opp_pid, _opp_pname, _opp_cid in unpicked_opp:
                top5, window_n = top5_for_game(opp_pid, gid)
                if banned_cid not in top5:
                    continue
                weight = top5[banned_cid]
                if best is None or weight > best[0] or (
                        weight == best[0] and opp_pid < best[1]
                ):
                    best = (weight, opp_pid, opp_tid, window_n)

            if best is None:
                continue
            _weight, opp_pid, opp_tid, window_n = best
            key = (banning_tid, opp_tid, opp_pid, banned_cid)
            hits[key] += 1
            if window_n > window_n_by_hit.get(key, 0):
                window_n_by_hit[key] = window_n

    out: list[tuple[Any, ...]] = []
    for (ban_tid, opp_tid, opp_pid, cid), hit_n in sorted(
            hits.items(),
            key=lambda kv: (kv[0][0], -kv[1], kv[0][2], kv[0][3]),
    ):
        pname, _latest_tid, prole = primary_roles.get(
            opp_pid,
            ("", opp_tid, "unassigned"),
        )
        out.append((
            ban_tid,
            opp_tid,
            opp_pid,
            pname,
            prole,
            cid,
            champ_names.get(cid, ""),
            int(hit_n),
            int(phase2_bans_vs_player[(ban_tid, opp_pid)]),
            int(window_n_by_hit.get((ban_tid, opp_tid, opp_pid, cid), 0)),
        ))
    return out


def build_how_to_win(
    con: duckdb.DuckDBPyConnection,
    min_g1_picks: int = HOW_TO_WIN_MIN_G1_PICKS,
) -> list[tuple[Any, ...]]:
    """Compute 'how to win' Fearless series cards with Wilson 95% confidence
    intervals."""
    rows = con.execute(
        """
        WITH fearless_series AS (SELECT g.series_id
                                 FROM games g
                                          JOIN series s ON s.series_id = g.series_id
                                 WHERE s.valid = TRUE
                                   AND g.valid = TRUE
                                 GROUP BY g.series_id
                                 HAVING COUNT(*) >= 2)
        SELECT g.series_id,
               g.game_id,
               g.game_number,
               g.blue_team_id,
               g.red_team_id,
               g.winner_team_id
        FROM games g
                 JOIN fearless_series fs ON fs.series_id = g.series_id
        WHERE g.valid = TRUE
          AND g.game_number IN (1, 2)
        ORDER BY g.series_id, g.game_number
        """,
    ).fetchall()

    # series_id -> {1: game_dict, 2: game_dict}
    series_g12: dict[str, dict[int, dict[str, Any]]] = defaultdict(dict)
    gids: set[str] = set()
    for sid, gid, gnum, b_tid, r_tid, w_tid in rows:
        gid_s = str(gid)
        gids.add(gid_s)
        series_g12[str(sid)][int(gnum)] = {
            "game_id": gid_s,
            "blue_team_id": str(b_tid or ""),
            "red_team_id": str(r_tid or ""),
            "winner_team_id": str(w_tid or ""),
            "picks_by_team": defaultdict(set),
            "bans_by_team": defaultdict(set),
        }

    if not gids:
        return []

    da_rows = con.execute(
        """
        SELECT game_id, kind, team_id, champion_id, champion_name
        FROM draft_actions
        WHERE champion_id IS NOT NULL
          AND champion_id != ''
        """,
    ).fetchall()

    game_lookup = {
        g["game_id"]: g
        for gmap in series_g12.values()
        for g in gmap.values()
    }
    champ_names: dict[str, str] = {}
    for gid, kind, tid, cid, cname in da_rows:
        gid_s = str(gid)
        g = game_lookup.get(gid_s)
        if g is None:
            continue
        cid_s = str(cid)
        tid_s = str(tid or "")
        if cname and cid_s not in champ_names:
            champ_names[cid_s] = str(cname)
        if kind == "pick":
            g["picks_by_team"][tid_s].add(cid_s)
        elif kind == "ban":
            g["bans_by_team"][tid_s].add(cid_s)

    # Track overall G1 pick rate per champion across all fearless series
    total_g1_games = 0
    overall_g1_picks: Counter[str] = Counter()
    # Track per (team_id, champion_id) G1 pick count to find candidates >= min_g1_picks
    team_champ_g1_picks: Counter[tuple[str, str]] = Counter()
    team_series: dict[str, list[str]] = defaultdict(list)

    for sid, gmap in series_g12.items():
        g1 = gmap.get(1)
        if g1 is None:
            continue
        total_g1_games += 1
        t_blue = g1["blue_team_id"]
        t_red = g1["red_team_id"]
        for tid in (t_blue, t_red):
            if tid:
                team_series[tid].append(sid)
                for cid in g1["picks_by_team"].get(tid, set()):
                    team_champ_g1_picks[(tid, cid)] += 1
                    overall_g1_picks[cid] += 1

    out: list[tuple[Any, ...]] = []
    for (tid, cid), g1_picks_count in sorted(
            team_champ_g1_picks.items(),
            key=lambda kv: (-kv[1], kv[0][0], kv[0][1]),
    ):
        if g1_picks_count < min_g1_picks:
            continue

        g1_total_n = 0
        g1_avail_n = 0
        g1_picks = 0
        g1_pick_wins = 0

        g2_after_pick_n = 0
        g2_after_pick_wins = 0
        g2_open_n = 0
        g2_open_wins = 0
        g2_unavail_n = 0
        g2_unavail_wins = 0

        for sid in team_series[tid]:
            gmap = series_g12[sid]
            g1 = gmap.get(1)
            if g1 is None:
                continue
            opp_tid_g1 = g1["red_team_id"] if g1["blue_team_id"] == tid else g1[
                "blue_team_id"
            ]

            team_picked_g1 = cid in g1["picks_by_team"].get(tid, set())
            opp_picked_g1 = cid in g1["picks_by_team"].get(opp_tid_g1, set())
            opp_banned_g1 = cid in g1["bans_by_team"].get(opp_tid_g1, set())

            # Skip games without a recorded winner instead of counting them as losses
            if g1["winner_team_id"]:
                g1_total_n += 1
                # Champion was available to `tid` in G1 if opponent neither banned
                # nor picked it
                if not opp_banned_g1 and not opp_picked_g1:
                    g1_avail_n += 1
                if team_picked_g1:
                    g1_picks += 1
                    if g1["winner_team_id"] == tid:
                        g1_pick_wins += 1

            g2 = gmap.get(2)
            if g2 is None or not g2["winner_team_id"]:
                continue
            opp_tid_g2 = g2["red_team_id"] if g2["blue_team_id"] == tid else g2[
                "blue_team_id"
            ]
            team_won_g2 = g2["winner_team_id"] == tid

            # Disjoint G2 cohorts: after_pick (team picked it in G1), unavail
            # (opponent picked it in G1 or banned it in G2), open (everything else)
            banned_by_opp_g2 = cid in g2["bans_by_team"].get(opp_tid_g2, set())
            if team_picked_g1:
                g2_after_pick_n += 1
                if team_won_g2:
                    g2_after_pick_wins += 1
            elif opp_picked_g1 or banned_by_opp_g2:
                g2_unavail_n += 1
                if team_won_g2:
                    g2_unavail_wins += 1
            else:
                g2_open_n += 1
                if team_won_g2:
                    g2_open_wins += 1

        g1_rate = g1_picks / g1_avail_n if g1_avail_n > 0 else 0.0
        g1_lo, g1_hi = wilson_interval(g1_picks, g1_avail_n)

        g1_wr = g1_pick_wins / g1_picks if g1_picks > 0 else 0.0
        g1_wr_lo, g1_wr_hi = wilson_interval(g1_pick_wins, g1_picks)

        g2_ap_wr = g2_after_pick_wins / g2_after_pick_n if g2_after_pick_n > 0 else 0.0
        g2_ap_lo, g2_ap_hi = wilson_interval(g2_after_pick_wins, g2_after_pick_n)

        g2_np_wr = g2_open_wins / g2_open_n if g2_open_n > 0 else 0.0
        g2_np_lo, g2_np_hi = wilson_interval(g2_open_wins, g2_open_n)

        g2_un_wr = g2_unavail_wins / g2_unavail_n if g2_unavail_n > 0 else 0.0
        g2_un_lo, g2_un_hi = wilson_interval(g2_unavail_wins, g2_unavail_n)

        opp_g1_picks = int(overall_g1_picks[cid])
        opp_g1_rate = opp_g1_picks / total_g1_games if total_g1_games > 0 else 0.0
        opp_lo, opp_hi = wilson_interval(opp_g1_picks, total_g1_games)

        out.append((
            tid,
            cid,
            champ_names.get(cid, ""),
            g1_picks,
            g1_avail_n,
            g1_total_n,
            round(g1_rate, 6),
            round(g1_lo, 6),
            round(g1_hi, 6),
            g1_pick_wins,
            round(g1_wr, 6),
            round(g1_wr_lo, 6),
            round(g1_wr_hi, 6),
            g2_after_pick_wins,
            g2_after_pick_n,
            round(g2_ap_wr, 6),
            round(g2_ap_lo, 6),
            round(g2_ap_hi, 6),
            g2_open_wins,
            g2_open_n,
            round(g2_np_wr, 6),
            round(g2_np_lo, 6),
            round(g2_np_hi, 6),
            g2_unavail_wins,
            g2_unavail_n,
            round(g2_un_wr, 6),
            round(g2_un_lo, 6),
            round(g2_un_hi, 6),
            opp_g1_picks,
            total_g1_games,
            round(opp_g1_rate, 6),
            round(opp_lo, 6),
            round(opp_hi, 6),
        ))

    return out


def build_macro_paths(
    con: duckdb.DuckDBPyConnection,
) -> tuple[list[tuple[Any, ...]], list[tuple[Any, ...]]]:
    """Compute 24x24 binned first-clear paths and start_side counts for junglers."""
    jg_rows = con.execute(
        """
        SELECT rr.game_id,
               rr.player_id,
               rr.player_name,
               rr.team_id,
               rr.champion_id,
               rr.champion_name,
               CASE WHEN rr.team_id = g.blue_team_id THEN 'blue' ELSE 'red' END AS side
        FROM rosters_roles rr
                 JOIN games g ON g.game_id = rr.game_id
        WHERE rr.role = 'jungle'
        """,
    ).fetchall()

    if not jg_rows:
        return [], []

    jg_meta: dict[tuple[str, str], tuple[str, str, str, str, str]] = {}
    for gid, pid, pname, tid, cid, cname, side in jg_rows:
        jg_meta[(str(gid), str(pid))] = (
            str(pname or ""),
            str(tid or ""),
            str(cid),
            str(cname or ""),
            str(side),
        )

    pos_rows = con.execute(
        """
        SELECT ep.game_id, ep.player_id, ep.t_seconds, ep.x, ep.y
        FROM early_positions ep
                 JOIN rosters_roles rr
                      ON rr.game_id = ep.game_id AND rr.player_id = ep.player_id
        WHERE rr.role = 'jungle'
          AND ep.t_seconds BETWEEN 0 AND 240
        """,
    ).fetchall()

    pts_by_gp: dict[tuple[str, str], list[tuple[int, float, float]]] = defaultdict(list)
    # key = (player_id, champion_id, side, gx, gy) -> count
    cell_counts: Counter[tuple[str, str, str, int, int]] = Counter()
    player_info: dict[str, tuple[str, str]] = {}
    champ_names: dict[str, str] = {}

    for gid, pid, t_s, x, y in pos_rows:
        key_gp = (str(gid), str(pid))
        meta = jg_meta.get(key_gp)
        if meta is None:
            continue
        pname, tid, cid, cname, side = meta
        player_info[str(pid)] = (pname, tid)
        if cname and cid not in champ_names:
            champ_names[cid] = cname
        t_int = int(t_s)
        xf = float(x)
        yf = float(y)
        pts_by_gp[key_gp].append((t_int, xf, yf))
        gx, gy = position_to_grid_cell(xf, yf)
        cell_counts[(str(pid), cid, side, gx, gy)] += 1

    # key = (player_id, champion_id, side) -> [games, top_starts, bot_starts,
    # unknown_starts]
    start_counts: dict[tuple[str, str, str], list[int]] = defaultdict(
        lambda: [0, 0, 0, 0],
    )
    for (gid, pid), (pname, tid, cid, cname, side) in jg_meta.items():
        player_info[pid] = (pname, tid)
        if cname and cid not in champ_names:
            champ_names[cid] = cname
        rec = start_counts[(pid, cid, side)]
        rec[0] += 1
        ss = infer_jungler_start_side(pts_by_gp.get((gid, pid), []))
        if ss == "top":
            rec[1] += 1
        elif ss == "bot":
            rec[2] += 1
        else:
            rec[3] += 1

    path_rows: list[tuple[Any, ...]] = []
    for (pid, cid, side, gx, gy), cnt in sorted(cell_counts.items()):
        pname, tid = player_info.get(pid, ("", ""))
        path_rows.append((
            pid,
            pname,
            tid,
            cid,
            champ_names.get(cid, ""),
            side,
            gx,
            gy,
            int(cnt),
        ))

    start_rows: list[tuple[Any, ...]] = []
    for (pid, cid, side), (games, top_s, bot_s, unk_s) in sorted(start_counts.items()):
        pname, tid = player_info.get(pid, ("", ""))
        start_rows.append((
            pid,
            pname,
            tid,
            cid,
            champ_names.get(cid, ""),
            side,
            games,
            top_s,
            bot_s,
            unk_s,
        ))

    return path_rows, start_rows


def build_macro_objectives(
    con: duckdb.DuckDBPyConnection,
) -> list[tuple[Any, ...]]:
    """Compute per-team objective choices, 30s timing histograms, first blood/tower,
    and lane swaps."""
    game_rows = con.execute(
        """
        SELECT g.game_id, g.blue_team_id, g.red_team_id
        FROM games g
                 JOIN series s ON s.series_id = g.series_id
        WHERE s.valid = TRUE
          AND g.valid = TRUE
        """,
    ).fetchall()

    team_games: Counter[str] = Counter()
    valid_game_teams: dict[str, tuple[str, str]] = {}
    for gid, b_tid, r_tid in game_rows:
        gid_s = str(gid)
        b_s = str(b_tid or "")
        r_s = str(r_tid or "")
        valid_game_teams[gid_s] = (b_s, r_s)
        if b_s:
            team_games[b_s] += 1
        if r_s:
            team_games[r_s] += 1

    obj_rows = con.execute(
        """
        SELECT o.game_id, o.team_id, o.kind, o.t_seconds
        FROM objectives o
                 JOIN games g ON g.game_id = o.game_id
                 JOIN series s ON s.series_id = g.series_id
        WHERE s.valid = TRUE
          AND g.valid = TRUE
          AND o.kind IN ('grub', 'dragon', 'herald')
        ORDER BY o.game_id, o.t_seconds, o.team_id, o.kind
        """,
    ).fetchall()

    # Game-wide first objective and 30s timing histograms up to 20min
    first_obj_seen: dict[str, tuple[str, str]] = {}
    hist: dict[str, dict[str, Counter[int]]] = defaultdict(
        lambda: {"grub": Counter(), "dragon": Counter(), "herald": Counter()},
    )

    for gid, tid, kind, t_s in obj_rows:
        gid_s = str(gid)
        tid_s = str(tid or "")
        kind_s = str(kind)
        t_int = int(t_s)
        if not tid_s or gid_s not in valid_game_teams:
            continue
        if gid_s not in first_obj_seen:
            first_obj_seen[gid_s] = (tid_s, kind_s)
        if 0 <= t_int < OBJECTIVE_MAX_S:
            bin_s = (t_int // OBJECTIVE_BIN_S) * OBJECTIVE_BIN_S
            hist[tid_s][kind_s][bin_s] += 1

    first_obj_counts: dict[str, Counter[str]] = defaultdict(Counter)
    for gid_s, (b_s, r_s) in valid_game_teams.items():
        winner = first_obj_seen.get(gid_s)
        for tid_s in (b_s, r_s):
            if not tid_s:
                continue
            chosen = (
                winner[1] if winner is not None and winner[0] == tid_s else "none"
            )
            first_obj_counts[tid_s][chosen] += 1

    # First blood and first tower rates
    firsts_rows = con.execute(
        """
        SELECT f.game_id,
               f.first_blood_team_id,
               f.first_blood_t,
               f.first_tower_team_id,
               f.first_tower_t
        FROM firsts f
                 JOIN games g ON g.game_id = f.game_id
                 JOIN series s ON s.series_id = g.series_id
        WHERE s.valid = TRUE
          AND g.valid = TRUE
        """,
    ).fetchall()

    fb_n: Counter[str] = Counter()
    fb_games: Counter[str] = Counter()
    fb_t_sum: defaultdict[str, float] = defaultdict(float)
    ft_n: Counter[str] = Counter()
    ft_games: Counter[str] = Counter()
    ft_t_sum: defaultdict[str, float] = defaultdict(float)

    for gid, fb_tid, fb_t, ft_tid, ft_t in firsts_rows:
        gid_s = str(gid)
        pair = valid_game_teams.get(gid_s)
        if pair is None:
            continue
        for tid_s in pair:
            if not tid_s:
                continue
            if fb_tid is not None and str(fb_tid) != "":
                fb_games[tid_s] += 1
                if str(fb_tid) == tid_s:
                    fb_n[tid_s] += 1
                    if fb_t is not None:
                        fb_t_sum[tid_s] += float(fb_t)
            if ft_tid is not None and str(ft_tid) != "":
                ft_games[tid_s] += 1
                if str(ft_tid) == tid_s:
                    ft_n[tid_s] += 1
                    if ft_t is not None:
                        ft_t_sum[tid_s] += float(ft_t)

    # Lane swap rate per team from rosters_roles
    swap_rows = con.execute(
        """
        SELECT team_id,
               game_id,
               MAX(CASE WHEN is_lane_swap THEN 1 ELSE 0 END) AS swapped
        FROM rosters_roles
        GROUP BY team_id, game_id
        """,
    ).fetchall()
    swap_games: Counter[str] = Counter()
    swap_n: Counter[str] = Counter()
    for tid, _gid, swapped in swap_rows:
        tid_s = str(tid or "")
        if tid_s:
            swap_games[tid_s] += 1
            if int(swapped) == 1:
                swap_n[tid_s] += 1

    out: list[tuple[Any, ...]] = []
    for tid_s in sorted(team_games.keys()):
        foc = first_obj_counts[tid_s]
        h_obj = {
            kind: {str(b): int(c) for b, c in sorted(hist[tid_s][kind].items())}
            for kind in ("grub", "dragon", "herald")
        }
        fbg = fb_games[tid_s]
        ftg = ft_games[tid_s]
        swg = swap_games[tid_s]
        out.append((
            tid_s,
            int(team_games[tid_s]),
            int(foc["grub"]),
            int(foc["dragon"]),
            int(foc["herald"]),
            int(foc["none"]),
            json.dumps(h_obj, separators=(",", ":"), sort_keys=True),
            int(fb_n[tid_s]),
            int(fbg),
            round(fb_n[tid_s] / fbg, 6) if fbg > 0 else 0.0,
            round(fb_t_sum[tid_s] / fb_n[tid_s], 2) if fb_n[tid_s] > 0 else None,
            int(ft_n[tid_s]),
            int(ftg),
            round(ft_n[tid_s] / ftg, 6) if ftg > 0 else 0.0,
            round(ft_t_sum[tid_s] / ft_n[tid_s], 2) if ft_n[tid_s] > 0 else None,
            int(swap_n[tid_s]),
            int(swg),
            round(swap_n[tid_s] / swg, 6) if swg > 0 else 0.0,
        ))
    return out


def build_model_games(
    con: duckdb.DuckDBPyConnection,
    parse_league_year_fn: Any,
) -> list[tuple[Any, ...]]:
    """Build one row per valid game with ordered picks + player IDs for the training
    stage."""
    game_rows = con.execute(
        """
        SELECT g.game_id,
               g.series_id,
               s.event,
               g.started_at,
               g.patch,
               g.blue_team_id,
               g.red_team_id,
               g.winner_team_id,
               g.game_number
        FROM games g
                 JOIN series s ON s.series_id = g.series_id
        WHERE s.valid = TRUE
          AND g.valid = TRUE
        ORDER BY g.started_at, g.game_id
        """,
    ).fetchall()

    # Map (game_id, team_id, champion_id) -> (player_id, role)
    roster_lookup: dict[tuple[str, str, str], tuple[str, str]] = {}
    for gid, tid, cid, pid, role in con.execute(
            "SELECT game_id, team_id, champion_id, player_id, role FROM rosters_roles",
    ).fetchall():
        roster_lookup[(str(gid), str(tid), str(cid))] = (str(pid), str(role))

    # Ordered picks and seq=0 first selection side per game
    first_sel_by_game: dict[str, str] = {}
    picks_by_game: dict[str, dict[str, list[dict[str, Any]]]] = defaultdict(
        lambda: {"blue": [], "red": []},
    )
    for gid, seq, kind, tid, side, cid, cname in con.execute(
            """
            SELECT da.game_id,
                   da.seq,
                   da.kind,
                   da.team_id,
                   da.side,
                   da.champion_id,
                   da.champion_name
            FROM draft_actions da
                     JOIN games g ON g.game_id = da.game_id
                     JOIN series s ON s.series_id = g.series_id
            WHERE s.valid = TRUE
              AND g.valid = TRUE
            ORDER BY da.game_id, da.seq
            """,
    ).fetchall():
        gid_s = str(gid)
        side_s = str(side or "")
        if int(seq) == 0 and side_s in ("blue", "red"):
            first_sel_by_game[gid_s] = side_s
        if kind == "pick" and side_s in ("blue", "red"):
            tid_s = str(tid or "")
            cid_s = str(cid or "")
            pid_s, role_s = roster_lookup.get((gid_s, tid_s, cid_s), ("", "unassigned"))
            picks_by_game[gid_s][side_s].append({
                "seq": int(seq),
                "championId": cid_s,
                "championName": str(cname or ""),
                "playerId": pid_s,
                "role": role_s,
            })

    out: list[tuple[Any, ...]] = []
    for gid, sid, event, started_at, patch, b_tid, r_tid, w_tid, gnum in game_rows:
        gid_s = str(gid)
        patch_s = str(patch or "unknown")
        league, year = parse_league_year_fn(str(event or ""), started_at)
        b_s = str(b_tid or "")
        r_s = str(r_tid or "")
        w_s = str(w_tid or "")
        if w_s and w_s == b_s:
            winner_side = "blue"
        elif w_s and w_s == r_s:
            winner_side = "red"
        else:
            winner_side = ""

        out.append((
            gid_s,
            str(sid),
            str(started_at or ""),
            patch_s,
            patch_window_for_patch(patch_s),
            league,
            int(year),
            b_s,
            r_s,
            winner_side,
            first_sel_by_game.get(gid_s, "blue"),
            int(gnum or 1),
            json.dumps(
                picks_by_game[gid_s]["blue"],
                separators=(",", ":"),
                sort_keys=True,
            ),
            json.dumps(
                picks_by_game[gid_s]["red"],
                separators=(",", ":"),
                sort_keys=True,
            ),
        ))
    return out


def _replace_table(
    con: duckdb.DuckDBPyConnection,
    table_name: str,
    create_sql: str,
    insert_sql: str,
    rows: list[tuple[Any, ...]],
) -> int:
    con.execute(f"DROP TABLE IF EXISTS {table_name}")
    con.execute(create_sql)
    if rows:
        con.executemany(insert_sql, rows)
    return len(rows)


def build_all_aggregates(
    con: duckdb.DuckDBPyConnection,
    *,
    parse_league_year_fn: Any,
) -> AggregatesSummary:
    """Compute and persist all stage-2 aggregate tables in DuckDB."""
    ref_dt = _get_reference_timestamp(con)
    table_counts: dict[str, int] = {}

    # 1. rosters_roles (must be persisted first so downstream queries can read it)
    rr_rows, role_stats = build_rosters_roles(con)
    con.execute("BEGIN TRANSACTION")
    try:
        table_counts["rosters_roles"] = _replace_table(
            con,
            "rosters_roles",
            """
            CREATE TABLE rosters_roles
            (
                game_id       VARCHAR,
                team_id       VARCHAR,
                player_id     VARCHAR,
                player_name   VARCHAR,
                champion_id   VARCHAR,
                champion_name VARCHAR,
                role          VARCHAR,
                raw_lane      VARCHAR,
                is_lane_swap  BOOLEAN,
                PRIMARY KEY (game_id, player_id)
            )
            """,
            "INSERT INTO rosters_roles VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            rr_rows,
        )
        con.execute("COMMIT")
    except Exception:
        con.execute("ROLLBACK")
        raise

    primary_roles = compute_player_primary_roles(con, ref_dt)

    # 2. team_champ_stats & 3. player_champ_stats
    tcs_rows = build_team_champ_stats(con, ref_dt)
    pcs_rows = build_player_champ_stats(con, ref_dt, primary_roles)

    con.execute("BEGIN TRANSACTION")
    try:
        table_counts["team_champ_stats"] = _replace_table(
            con,
            "team_champ_stats",
            """
            CREATE TABLE team_champ_stats
            (
                team_id        VARCHAR,
                champion_id    VARCHAR,
                champion_name  VARCHAR,
                patch          VARCHAR,
                patch_window   VARCHAR,
                side           VARCHAR,
                game_no_bucket VARCHAR,
                picks          INTEGER,
                bans           INTEGER,
                wins           INTEGER,
                games          INTEGER,
                recency_weighted_picks DOUBLE,
                recency_weighted_bans DOUBLE,
                recency_weighted_wins DOUBLE,
                recency_weighted_games DOUBLE
            )
            """,
            "INSERT INTO team_champ_stats VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, "
            "?, ?, ?)",
            tcs_rows,
        )
        table_counts["player_champ_stats"] = _replace_table(
            con,
            "player_champ_stats",
            """
            CREATE TABLE player_champ_stats
            (
                player_id     VARCHAR,
                player_name   VARCHAR,
                team_id       VARCHAR,
                primary_role  VARCHAR,
                champion_id   VARCHAR,
                champion_name VARCHAR,
                patch         VARCHAR,
                patch_window  VARCHAR,
                games         INTEGER,
                wins          INTEGER,
                recency_weight DOUBLE,
                recency_weighted_wins DOUBLE
            )
            """,
            "INSERT INTO player_champ_stats VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, "
            "?)",
            pcs_rows,
        )
        con.execute("COMMIT")
    except Exception:
        con.execute("ROLLBACK")
        raise

    # 4..11 remaining aggregate tables (target_bans reads player_champ_stats)
    flex_rows = build_flex_stats(con)
    shift_rows, pool_rows = build_fearless_shift(con, ref_dt, primary_roles)
    fp_rows = build_first_pick_priority(con)
    tb_rows = build_target_bans(con, primary_roles)
    htw_rows = build_how_to_win(con)
    mp_rows, mps_rows = build_macro_paths(con)
    mo_rows = build_macro_objectives(con)
    mg_rows = build_model_games(con, parse_league_year_fn)

    con.execute("BEGIN TRANSACTION")
    try:
        table_counts["flex_stats"] = _replace_table(
            con,
            "flex_stats",
            """
            CREATE TABLE flex_stats
            (
                champion_id   VARCHAR,
                champion_name VARCHAR,
                role          VARCHAR,
                games         INTEGER,
                wins          INTEGER,
                total_games   INTEGER,
                share DOUBLE
            )
            """,
            "INSERT INTO flex_stats VALUES (?, ?, ?, ?, ?, ?, ?)",
            flex_rows,
        )
        table_counts["fearless_shift"] = _replace_table(
            con,
            "fearless_shift",
            """
            CREATE TABLE fearless_shift
            (
                team_id         VARCHAR,
                game_no_bucket  VARCHAR,
                champion_id     VARCHAR,
                champion_name   VARCHAR,
                picks           INTEGER,
                bans            INTEGER,
                wins            INTEGER,
                games_in_bucket INTEGER,
                pick_rate DOUBLE,
                ban_rate DOUBLE,
                recency_weighted_picks DOUBLE,
                recency_weighted_bans DOUBLE
            )
            """,
            "INSERT INTO fearless_shift VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            shift_rows,
        )
        table_counts["player_pool_depth"] = _replace_table(
            con,
            "player_pool_depth",
            """
            CREATE TABLE player_pool_depth
            (
                player_id        VARCHAR PRIMARY KEY,
                player_name      VARCHAR,
                team_id          VARCHAR,
                primary_role     VARCHAR,
                total_games      INTEGER,
                unique_champs    INTEGER,
                champs_g1        INTEGER,
                champs_g2        INTEGER,
                champs_g3plus    INTEGER,
                g3plus_games     INTEGER,
                comfort_champs_n INTEGER
            )
            """,
            "INSERT INTO player_pool_depth VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            pool_rows,
        )
        table_counts["first_pick_priority"] = _replace_table(
            con,
            "first_pick_priority",
            """
            CREATE TABLE first_pick_priority
            (
                team_id               VARCHAR,
                side                  VARCHAR,
                action_kind           VARCHAR,
                champion_id           VARCHAR,
                champion_name         VARCHAR,
                count                 INTEGER,
                team_side_games       INTEGER,
                share DOUBLE,
                first_selection_count INTEGER
            )
            """,
            "INSERT INTO first_pick_priority VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            fp_rows,
        )
        table_counts["target_bans"] = _replace_table(
            con,
            "target_bans",
            """
            CREATE TABLE target_bans
            (
                team_id               VARCHAR,
                target_team_id        VARCHAR,
                target_player_id      VARCHAR,
                target_player_name    VARCHAR,
                target_role           VARCHAR,
                champion_id           VARCHAR,
                champion_name         VARCHAR,
                hits                  INTEGER,
                phase2_bans_vs_player INTEGER,
                window_n              INTEGER
            )
            """,
            "INSERT INTO target_bans VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            tb_rows,
        )
        table_counts["how_to_win"] = _replace_table(
            con,
            "how_to_win",
            """
            CREATE TABLE how_to_win
            (
                team_id               VARCHAR,
                champion_id           VARCHAR,
                champion_name         VARCHAR,
                g1_picks              INTEGER,
                g1_available_n        INTEGER,
                g1_total_n            INTEGER,
                g1_pick_rate DOUBLE,
                g1_pick_ci_low DOUBLE,
                g1_pick_ci_high DOUBLE,
                g1_pick_wins          INTEGER,
                g1_pick_wr DOUBLE,
                g1_pick_wr_ci_low DOUBLE,
                g1_pick_wr_ci_high DOUBLE,
                g2_after_g1_pick_wins INTEGER,
                g2_after_g1_pick_n    INTEGER,
                g2_after_g1_pick_wr DOUBLE,
                g2_after_g1_pick_ci_low DOUBLE,
                g2_after_g1_pick_ci_high DOUBLE,
                g2_not_picked_g1_wins INTEGER,
                g2_not_picked_g1_n    INTEGER,
                g2_not_picked_g1_wr DOUBLE,
                g2_not_picked_g1_ci_low DOUBLE,
                g2_not_picked_g1_ci_high DOUBLE,
                g2_unavail_wins       INTEGER,
                g2_unavail_n          INTEGER,
                g2_unavail_wr DOUBLE,
                g2_unavail_ci_low DOUBLE,
                g2_unavail_ci_high DOUBLE,
                opp_g1_picks          INTEGER,
                opp_g1_games          INTEGER,
                opp_g1_pick_rate DOUBLE,
                opp_g1_ci_low DOUBLE,
                opp_g1_ci_high DOUBLE
            )
            """,
            "INSERT INTO how_to_win VALUES (" + ", ".join(["?"] * 33) + ")",
            htw_rows,
        )
        table_counts["macro_paths"] = _replace_table(
            con,
            "macro_paths",
            """
            CREATE TABLE macro_paths
            (
                player_id     VARCHAR,
                player_name   VARCHAR,
                team_id       VARCHAR,
                champion_id   VARCHAR,
                champion_name VARCHAR,
                side          VARCHAR,
                gx            INTEGER,
                gy            INTEGER,
                count         INTEGER
            )
            """,
            "INSERT INTO macro_paths VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            mp_rows,
        )
        table_counts["macro_path_starts"] = _replace_table(
            con,
            "macro_path_starts",
            """
            CREATE TABLE macro_path_starts
            (
                player_id      VARCHAR,
                player_name    VARCHAR,
                team_id        VARCHAR,
                champion_id    VARCHAR,
                champion_name  VARCHAR,
                side           VARCHAR,
                games          INTEGER,
                top_starts     INTEGER,
                bot_starts     INTEGER,
                unknown_starts INTEGER
            )
            """,
            "INSERT INTO macro_path_starts VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            mps_rows,
        )
        table_counts["macro_objectives"] = _replace_table(
            con,
            "macro_objectives",
            """
            CREATE TABLE macro_objectives
            (
                team_id           VARCHAR PRIMARY KEY,
                games             INTEGER,
                first_obj_grub    INTEGER,
                first_obj_dragon  INTEGER,
                first_obj_herald  INTEGER,
                first_obj_none    INTEGER,
                timing_hist_json  VARCHAR,
                first_blood_n     INTEGER,
                first_blood_games INTEGER,
                first_blood_rate DOUBLE,
                avg_first_blood_t DOUBLE,
                first_tower_n     INTEGER,
                first_tower_games INTEGER,
                first_tower_rate DOUBLE,
                avg_first_tower_t DOUBLE,
                lane_swap_n       INTEGER,
                lane_swap_games   INTEGER,
                lane_swap_rate DOUBLE
            )
            """,
            "INSERT INTO macro_objectives VALUES (" + ", ".join(["?"] * 18) + ")",
            mo_rows,
        )
        table_counts["model_games"] = _replace_table(
            con,
            "model_games",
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
            "INSERT INTO model_games VALUES (" + ", ".join(["?"] * 14) + ")",
            mg_rows,
        )
        con.execute("COMMIT")
    except Exception:
        con.execute("ROLLBACK")
        raise

    return AggregatesSummary(
        role_stats=role_stats,
        table_counts=table_counts,
        ref_date=ref_dt.isoformat(),
    )
