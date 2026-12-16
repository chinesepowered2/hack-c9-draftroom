"""Static JSON aggregate exporter and data-policy validator (`draftroom export`)."""

from __future__ import annotations

import json
import logging
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import duckdb

from draftroom.aggregates import patch_sort_key, patch_window_for_patch
from draftroom.build import classify_fearless_variant, parse_league_and_year
from draftroom.db import connect
from draftroom.meta import read_meta_teams

logger = logging.getLogger(__name__)

DEFAULT_DEMO_SERIES_ID = "3000378"
MAX_FILE_BYTES = 4 * 1024 * 1024  # 4 MB per file
MAX_TOTAL_BYTES = 8 * 1024 * 1024  # 8 MB total export cap

EXPORT_ALLOWLIST: frozenset[str] = frozenset({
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
    # Allowed by docs/data-policy.md for stage-3 model exports:
    "elo.json",
    "model.json",
    "champ_strength.json",
    "matchups.json",
})

BANNED_EXPORT_KEYS: frozenset[str] = frozenset({
    "events",
    "occurredAt",
    "sequenceNumber",
    "position",
    "stateDelta",
    "positions",
    "timestamp",
    "x",
    "y",
})

DEMO_ACTION_KEYS: frozenset[str] = frozenset({
    "championId",
    "championName",
    "kind",
    "seq",
    "side",
})


class ExportPolicyError(ValueError):
    """Raised when an exported directory violates docs/data-policy.md."""


@dataclass(frozen=True)
class ExportSummary:
    out_dir: Path
    file_sizes: dict[str, int]
    total_bytes: int
    pruned: bool
    pruned_rows: int
    demo_series_id: str | None
    demo_games_n: int


def _compact_json(payload: Any) -> str:
    return json.dumps(
        payload,
        separators=(",", ":"),
        sort_keys=True,
        ensure_ascii=False,
    )


def _r4(val: Any) -> float:
    return round(float(val), 4)


def _table_exists(con: duckdb.DuckDBPyConnection, name: str) -> bool:
    tables = {str(r[0]) for r in con.execute("SHOW TABLES").fetchall()}
    return name in tables


def _export_teams(
    con: duckdb.DuckDBPyConnection,
    teams_map: dict[str, str],
) -> list[dict[str, Any]]:
    rows = con.execute(
        """
        SELECT g.blue_team_id,
               g.red_team_id,
               g.winner_team_id,
               g.patch,
               s.event,
               g.started_at
        FROM games g
                 JOIN series s ON s.series_id = g.series_id
        WHERE s.valid = TRUE
          AND g.valid = TRUE
        """,
    ).fetchall()

    games_n: dict[str, int] = defaultdict(int)
    wins_n: dict[str, int] = defaultdict(int)
    leagues: dict[str, set[str]] = defaultdict(set)
    latest_patch: dict[str, str] = {}

    for b_tid, r_tid, w_tid, patch, event, started_at in rows:
        league, year = parse_league_and_year(str(event or ""), started_at)
        ly = f"{league} {year}" if year else league
        patch_s = str(patch or "unknown")
        w_s = str(w_tid or "")
        for tid in (b_tid, r_tid):
            if not tid:
                continue
            tid_s = str(tid)
            games_n[tid_s] += 1
            if w_s == tid_s:
                wins_n[tid_s] += 1
            if ly:
                leagues[tid_s].add(ly)
            prev = latest_patch.get(tid_s)
            if prev is None or patch_sort_key(patch_s) > patch_sort_key(prev):
                latest_patch[tid_s] = patch_s

    out: list[dict[str, Any]] = []
    for tid_s in sorted(games_n.keys(), key=lambda t: (teams_map.get(t, t).lower(), t)):
        out.append({
            "games": int(games_n[tid_s]),
            "id": tid_s,
            "latestPatch": latest_patch.get(tid_s, "unknown"),
            "leagues": sorted(leagues[tid_s]),
            "name": teams_map.get(tid_s, f"team:{tid_s}"),
            "wins": int(wins_n[tid_s]),
        })
    return out


def _export_players(con: duckdb.DuckDBPyConnection) -> list[dict[str, Any]]:
    if not _table_exists(con, "rosters_roles"):
        return []
    rows = con.execute(
        """
        SELECT rr.player_id,
               rr.player_name,
               rr.team_id,
               rr.role,
               g.winner_team_id,
               g.started_at
        FROM rosters_roles rr
                 JOIN games g ON g.game_id = rr.game_id
        ORDER BY g.started_at, g.game_id
        """,
    ).fetchall()

    games_n: dict[str, int] = defaultdict(int)
    wins_n: dict[str, int] = defaultdict(int)
    role_counts: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    latest: dict[str, tuple[str, str]] = {}

    for pid, pname, tid, role, w_tid, _started_at in rows:
        pid_s = str(pid)
        tid_s = str(tid or "")
        latest[pid_s] = (str(pname or ""), tid_s)
        games_n[pid_s] += 1
        if tid_s and tid_s == str(w_tid or ""):
            wins_n[pid_s] += 1
        role_s = str(role or "unassigned")
        if role_s != "unassigned":
            role_counts[pid_s][role_s] += 1

    out: list[dict[str, Any]] = []
    for pid_s in sorted(latest.keys(), key=lambda p: (latest[p][0].lower(), p)):
        pname, tid_s = latest[pid_s]
        rc = role_counts[pid_s]
        primary_role = (
            max(rc.keys(), key=lambda r: (rc[r], r)) if rc else "unassigned"
        )
        out.append({
            "games": int(games_n[pid_s]),
            "id": pid_s,
            "name": pname,
            "primaryRole": primary_role,
            "teamId": tid_s,
            "wins": int(wins_n[pid_s]),
        })
    return out


def _export_champions(con: duckdb.DuckDBPyConnection) -> tuple[
    list[dict[str, Any]],
    str,
]:
    if _table_exists(con, "champions"):
        rows = con.execute(
            """
            SELECT champion_id, name, dd_key, tags, partype, resource, dd_version
            FROM champions
            ORDER BY LOWER(name), champion_id
            """,
        ).fetchall()
        dd_version = ""
        out: list[dict[str, Any]] = []
        for cid, name, dd_key, tags_raw, partype, resource, ver in rows:
            if ver and not dd_version:
                dd_version = str(ver)
            try:
                tags = json.loads(str(tags_raw or "[]"))
                if not isinstance(tags, list):
                    tags = []
            except json.JSONDecodeError:
                tags = []
            out.append({
                "ddKey": str(dd_key or ""),
                "id": str(cid),
                "name": str(name or ""),
                "partype": str(partype or "Unknown"),
                "resource": str(resource or "other"),
                "tags": [str(t) for t in tags],
            })
        return out, dd_version

    # Fallback when ddragon has not been run yet (e.g., offline synthetic tests)
    rows = con.execute(
        """
        SELECT DISTINCT champion_id, champion_name
        FROM draft_actions
        WHERE champion_id IS NOT NULL
          AND champion_id != ''
        ORDER BY LOWER (champion_name), champion_id
        """,
    ).fetchall()
    return (
        [
            {
                "ddKey": "",
                "id": str(cid),
                "name": str(cname or ""),
                "partype": "Unknown",
                "resource": "other",
                "tags": [],
            }
            for cid, cname in rows
        ],
        "",
    )


TEAM_CHAMP_COLUMNS: list[str] = [
    "teamId",
    "championId",
    "patch",
    "patchWindow",
    "side",
    "bucket",
    "picks",
    "bans",
    "wins",
    "games",
    "rwPicks",
    "rwBans",
    "rwWins",
    "rwGames",
]

PLAYER_CHAMP_COLUMNS: list[str] = [
    "playerId",
    "primaryRole",
    "championId",
    "patch",
    "patchWindow",
    "games",
    "wins",
    "rwGames",
    "rwWins",
]

FEARLESS_SHIFT_COLUMNS: list[str] = [
    "teamId",
    "bucket",
    "championId",
    "picks",
    "bans",
    "wins",
    "gamesInBucket",
    "pickRate",
    "banRate",
    "rwPicks",
    "rwBans",
]


def _export_team_champ(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    if not _table_exists(con, "team_champ_stats"):
        return {"columns": TEAM_CHAMP_COLUMNS, "rows": []}
    rows = con.execute(
        """
        SELECT team_id,
               champion_id,
               patch,
               patch_window,
               side,
               game_no_bucket,
               picks,
               bans,
               wins,
               games,
               recency_weighted_picks,
               recency_weighted_bans,
               recency_weighted_wins,
               recency_weighted_games
        FROM team_champ_stats
        ORDER BY team_id, patch, side, game_no_bucket, champion_id
        """,
    ).fetchall()
    return {
        "columns": TEAM_CHAMP_COLUMNS,
        "rows": [
            [
                str(r[0]),
                str(r[1]),
                str(r[2]),
                str(r[3]),
                str(r[4]),
                str(r[5]),
                int(r[6]),
                int(r[7]),
                int(r[8]),
                int(r[9]),
                _r4(r[10]),
                _r4(r[11]),
                _r4(r[12]),
                _r4(r[13]),
            ]
            for r in rows
        ],
    }


def _export_player_champ(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    if not _table_exists(con, "player_champ_stats"):
        return {"columns": PLAYER_CHAMP_COLUMNS, "rows": []}
    rows = con.execute(
        """
        SELECT player_id,
               primary_role,
               champion_id,
               patch,
               patch_window,
               games,
               wins,
               recency_weight,
               recency_weighted_wins
        FROM player_champ_stats
        ORDER BY player_id, patch, champion_id
        """,
    ).fetchall()
    return {
        "columns": PLAYER_CHAMP_COLUMNS,
        "rows": [
            [
                str(r[0]),
                str(r[1]),
                str(r[2]),
                str(r[3]),
                str(r[4]),
                int(r[5]),
                int(r[6]),
                _r4(r[7]),
                _r4(r[8]),
            ]
            for r in rows
        ],
    }


def _export_flex(con: duckdb.DuckDBPyConnection) -> list[dict[str, Any]]:
    if not _table_exists(con, "flex_stats"):
        return []
    rows = con.execute(
        """
        SELECT champion_id, champion_name, role, games, wins, total_games, share
        FROM flex_stats
        ORDER BY champion_id, games DESC, role
        """,
    ).fetchall()
    grouped: dict[str, dict[str, Any]] = {}
    for cid, cname, role, games, wins, total_games, share in rows:
        cid_s = str(cid)
        entry = grouped.setdefault(
            cid_s,
            {
                "championId": cid_s,
                "name": str(cname or ""),
                "roles": [],
                "totalGames": int(total_games),
            },
        )
        entry["roles"].append({
            "games": int(games),
            "role": str(role),
            "share": _r4(share),
            "wins": int(wins),
        })
    return sorted(grouped.values(), key=lambda x: (-x["totalGames"], x["name"].lower()))


def _export_fearless_shift(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    shifts: list[list[Any]] = []
    if _table_exists(con, "fearless_shift"):
        rows = con.execute(
            """
            SELECT team_id,
                   game_no_bucket,
                   champion_id,
                   picks,
                   bans,
                   wins,
                   games_in_bucket,
                   pick_rate,
                   ban_rate,
                   recency_weighted_picks,
                   recency_weighted_bans
            FROM fearless_shift
            ORDER BY team_id, game_no_bucket, picks DESC, bans DESC, champion_id
            """,
        ).fetchall()
        shifts = [
            [
                str(r[0]),
                str(r[1]),
                str(r[2]),
                int(r[3]),
                int(r[4]),
                int(r[5]),
                int(r[6]),
                _r4(r[7]),
                _r4(r[8]),
                _r4(r[9]),
                _r4(r[10]),
            ]
            for r in rows
        ]

    pools: list[dict[str, Any]] = []
    if _table_exists(con, "player_pool_depth"):
        rows = con.execute(
            """
            SELECT player_id,
                   player_name,
                   team_id,
                   primary_role,
                   total_games,
                   unique_champs,
                   champs_g1,
                   champs_g2,
                   champs_g3plus,
                   g3plus_games,
                   comfort_champs_n
            FROM player_pool_depth
            ORDER BY team_id, primary_role, LOWER(player_name), player_id
            """,
        ).fetchall()
        pools = [
            {
                "champsG1": int(r[6]),
                "champsG2": int(r[7]),
                "champsG3Plus": int(r[8]),
                "comfortChampsN": int(r[10]),
                "g3PlusGames": int(r[9]),
                "name": str(r[1] or ""),
                "playerId": str(r[0]),
                "primaryRole": str(r[3]),
                "teamId": str(r[2]),
                "totalGames": int(r[4]),
                "uniqueChamps": int(r[5]),
            }
            for r in rows
        ]

    return {
        "playerPoolDepth": pools,
        "teamShiftColumns": FEARLESS_SHIFT_COLUMNS,
        "teamShifts": shifts,
    }


def _export_first_pick(con: duckdb.DuckDBPyConnection) -> list[dict[str, Any]]:
    if not _table_exists(con, "first_pick_priority"):
        return []
    rows = con.execute(
        """
        SELECT team_id,
               side,
               action_kind,
               champion_id,
               count,
               team_side_games,
               share,
               first_selection_count
        FROM first_pick_priority
        ORDER BY team_id, side, action_kind, count DESC, champion_id
        """,
    ).fetchall()
    return [
        {
            "championId": str(r[3]),
            "count": int(r[4]),
            "firstSelectionCount": int(r[7]),
            "kind": str(r[2]),
            "share": _r4(r[6]),
            "side": str(r[1]),
            "teamId": str(r[0]),
            "teamSideGames": int(r[5]),
        }
        for r in rows
    ]


def _export_target_bans(con: duckdb.DuckDBPyConnection) -> list[dict[str, Any]]:
    if not _table_exists(con, "target_bans"):
        return []
    rows = con.execute(
        """
        SELECT team_id,
               target_team_id,
               target_player_id,
               target_player_name,
               target_role,
               champion_id,
               hits,
               phase2_bans_vs_player,
               window_n
        FROM target_bans
        ORDER BY team_id, hits DESC, target_player_id, champion_id
        """,
    ).fetchall()
    return [
        {
            "championId": str(r[5]),
            "hits": int(r[6]),
            "phase2BansVsPlayer": int(r[7]),
            "targetPlayerId": str(r[2]),
            "targetPlayerName": str(r[3] or ""),
            "targetRole": str(r[4]),
            "targetTeamId": str(r[1]),
            "teamId": str(r[0]),
            "windowN": int(r[8]),
        }
        for r in rows
    ]


def _export_how_to_win(con: duckdb.DuckDBPyConnection) -> list[dict[str, Any]]:
    if not _table_exists(con, "how_to_win"):
        return []
    rows = con.execute(
        """
        SELECT team_id,
               champion_id,
               champion_name,
               g1_picks,
               g1_available_n,
               g1_total_n,
               g1_pick_rate,
               g1_pick_ci_low,
               g1_pick_ci_high,
               g1_pick_wins,
               g1_pick_wr,
               g1_pick_wr_ci_low,
               g1_pick_wr_ci_high,
               g2_after_g1_pick_wins,
               g2_after_g1_pick_n,
               g2_after_g1_pick_wr,
               g2_after_g1_pick_ci_low,
               g2_after_g1_pick_ci_high,
               g2_not_picked_g1_wins,
               g2_not_picked_g1_n,
               g2_not_picked_g1_wr,
               g2_not_picked_g1_ci_low,
               g2_not_picked_g1_ci_high,
               g2_unavail_wins,
               g2_unavail_n,
               g2_unavail_wr,
               g2_unavail_ci_low,
               g2_unavail_ci_high,
               opp_g1_picks,
               opp_g1_games,
               opp_g1_pick_rate,
               opp_g1_ci_low,
               opp_g1_ci_high
        FROM how_to_win
        ORDER BY g1_picks DESC, g1_pick_rate DESC, team_id, champion_id
        """,
    ).fetchall()
    return [
        {
            "championId": str(r[1]),
            "championName": str(r[2] or ""),
            "g1AvailableN": int(r[4]),
            "g1PickCi": [_r4(r[7]), _r4(r[8])],
            "g1PickRate": _r4(r[6]),
            "g1PickWins": int(r[9]),
            "g1PickWr": _r4(r[10]),
            "g1PickWrCi": [_r4(r[11]), _r4(r[12])],
            "g1Picks": int(r[3]),
            "g1TotalN": int(r[5]),
            "g2AfterG1PickCi": [_r4(r[16]), _r4(r[17])],
            "g2AfterG1PickN": int(r[14]),
            "g2AfterG1PickWins": int(r[13]),
            "g2AfterG1PickWr": _r4(r[15]),
            "g2OpenCi": [_r4(r[21]), _r4(r[22])],
            "g2OpenN": int(r[19]),
            "g2OpenWins": int(r[18]),
            "g2OpenWr": _r4(r[20]),
            "g2UnavailCi": [_r4(r[26]), _r4(r[27])],
            "g2UnavailN": int(r[24]),
            "g2UnavailWins": int(r[23]),
            "g2UnavailWr": _r4(r[25]),
            "overallG1Ci": [_r4(r[31]), _r4(r[32])],
            "overallG1Games": int(r[29]),
            "overallG1PickRate": _r4(r[30]),
            "overallG1Picks": int(r[28]),
            "teamId": str(r[0]),
        }
        for r in rows
    ]


def _export_macro_paths(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    if not _table_exists(con, "macro_path_starts") or not _table_exists(
            con,
            "macro_paths",
    ):
        return {"entries": [], "gridSize": 24, "mapMax": 15000}

    start_rows = con.execute(
        """
        SELECT player_id,
               team_id,
               champion_id,
               side,
               games,
               top_starts,
               bot_starts,
               unknown_starts
        FROM macro_path_starts
        ORDER BY player_id, champion_id, side
        """,
    ).fetchall()

    cell_rows = con.execute(
        """
        SELECT player_id, champion_id, side, gx, gy, count
        FROM macro_paths
        ORDER BY player_id, champion_id, side, gx, gy
        """,
    ).fetchall()

    cells_by_key: dict[tuple[str, str, str], list[list[int]]] = defaultdict(list)
    for pid, cid, side, gx, gy, cnt in cell_rows:
        cells_by_key[(str(pid), str(cid), str(side))].append([
            int(gx),
            int(gy),
            int(cnt),
        ])

    entries: list[dict[str, Any]] = []
    for pid, tid, cid, side, games, top_s, bot_s, unk_s in start_rows:
        key = (str(pid), str(cid), str(side))
        entries.append({
            "botStarts": int(bot_s),
            "cells": cells_by_key.get(key, []),
            "championId": str(cid),
            "games": int(games),
            "playerId": str(pid),
            "side": str(side),
            "teamId": str(tid),
            "topStarts": int(top_s),
            "unknownStarts": int(unk_s),
        })
    return {"entries": entries, "gridSize": 24, "mapMax": 15000}


def _export_macro_objectives(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    if not _table_exists(con, "macro_objectives"):
        return {"binSeconds": 30, "maxSeconds": 1200, "teams": []}

    rows = con.execute(
        """
        SELECT team_id,
               games,
               first_obj_grub,
               first_obj_dragon,
               first_obj_herald,
               first_obj_none,
               timing_hist_json,
               first_blood_n,
               first_blood_games,
               first_blood_rate,
               avg_first_blood_t,
               first_tower_n,
               first_tower_games,
               first_tower_rate,
               avg_first_tower_t,
               lane_swap_n,
               lane_swap_games,
               lane_swap_rate
        FROM macro_objectives
        ORDER BY team_id
        """,
    ).fetchall()

    teams: list[dict[str, Any]] = []
    for r in rows:
        try:
            hist = json.loads(str(r[6] or "{}"))
        except json.JSONDecodeError:
            hist = {}
        teams.append({
            "avgFirstBloodT": round(float(r[10]), 1) if r[10] is not None else None,
            "avgFirstTowerT": round(float(r[14]), 1) if r[14] is not None else None,
            "firstBloodGames": int(r[8]),
            "firstBloodN": int(r[7]),
            "firstBloodRate": _r4(r[9]),
            "firstObj": {
                "dragon": int(r[3]),
                "grub": int(r[2]),
                "herald": int(r[4]),
                "none": int(r[5]),
            },
            "firstTowerGames": int(r[12]),
            "firstTowerN": int(r[11]),
            "firstTowerRate": _r4(r[13]),
            "games": int(r[1]),
            "laneSwapGames": int(r[16]),
            "laneSwapN": int(r[15]),
            "laneSwapRate": _r4(r[17]),
            "teamId": str(r[0]),
            "timingHist": hist,
        })
    return {"binSeconds": 30, "maxSeconds": 1200, "teams": teams}


def _export_demo_series(
    con: duckdb.DuckDBPyConnection,
    *,
    series_id: str,
    teams_map: dict[str, str],
) -> tuple[dict[str, Any] | None, int]:
    s_row = con.execute(
        """
        SELECT series_id,
               event,
               stage,
               started_at,
               format,
               team1_id,
               team2_id,
               score1,
               score2
        FROM series
        WHERE series_id = ?
          AND valid = TRUE
        """,
        [series_id],
    ).fetchone()
    if s_row is None:
        return None, 0

    g_rows = con.execute(
        """
        SELECT game_id, game_number, patch, blue_team_id, red_team_id, winner_team_id
        FROM games
        WHERE series_id = ?
          AND valid = TRUE
        ORDER BY game_number
        """,
        [series_id],
    ).fetchall()

    games_out: list[dict[str, Any]] = []
    for gid, gnum, patch, b_tid, r_tid, w_tid in g_rows:
        da_rows = con.execute(
            """
            SELECT seq, kind, side, champion_id, champion_name
            FROM draft_actions
            WHERE game_id = ?
            ORDER BY seq
            """,
            [str(gid)],
        ).fetchall()
        first_sel = str(da_rows[0][2]) if da_rows else "blue"
        b_s = str(b_tid or "")
        r_s = str(r_tid or "")
        w_s = str(w_tid or "")
        winner_side = "blue" if w_s == b_s else ("red" if w_s == r_s else "")

        games_out.append({
            "actions": [
                {
                    "championId": str(cid),
                    "championName": str(cname or ""),
                    "kind": str(kind),
                    "seq": int(seq),
                    "side": str(side),
                }
                for seq, kind, side, cid, cname in da_rows
            ],
            "blueTeamId": b_s,
            "blueTeamName": teams_map.get(b_s, f"team:{b_s}"),
            "firstSelectionSide": first_sel,
            "gameNumber": int(gnum),
            "patch": str(patch or "unknown"),
            "redTeamId": r_s,
            "redTeamName": teams_map.get(r_s, f"team:{r_s}"),
            "winnerSide": winner_side,
        })

    t1 = str(s_row[5] or "")
    t2 = str(s_row[6] or "")
    payload = {
        "event": str(s_row[1] or ""),
        "format": str(s_row[4] or ""),
        "games": games_out,
        "score1": int(s_row[7] or 0),
        "score2": int(s_row[8] or 0),
        "seriesId": str(s_row[0]),
        "stage": str(s_row[2] or ""),
        "startedAt": str(s_row[3] or ""),
        "team1Id": t1,
        "team1Name": teams_map.get(t1, f"team:{t1}"),
        "team2Id": t2,
        "team2Name": teams_map.get(t2, f"team:{t2}"),
    }
    return payload, len(games_out)


def _export_meta_windows(con: duckdb.DuckDBPyConnection) -> list[dict[str, Any]]:
    rows = con.execute(
        """
        SELECT g.patch,
               COUNT(*) AS games_n,
               MIN(SUBSTR(g.started_at, 1, 10)),
               MAX(SUBSTR(g.started_at, 1, 10))
        FROM games g
                 JOIN series s ON s.series_id = g.series_id
        WHERE s.valid = TRUE
          AND g.valid = TRUE
        GROUP BY g.patch
        """,
    ).fetchall()

    win_patches: dict[str, list[str]] = defaultdict(list)
    win_games: dict[str, int] = defaultdict(int)
    win_min_d: dict[str, str] = {}
    win_max_d: dict[str, str] = {}

    for patch, gn, min_d, max_d in rows:
        p_s = str(patch or "unknown")
        w_id = patch_window_for_patch(p_s)
        win_patches[w_id].append(p_s)
        win_games[w_id] += int(gn)
        if min_d:
            md = str(min_d)
            if w_id not in win_min_d or md < win_min_d[w_id]:
                win_min_d[w_id] = md
        if max_d:
            xd = str(max_d)
            if w_id not in win_max_d or xd > win_max_d[w_id]:
                win_max_d[w_id] = xd

    windows: list[dict[str, Any]] = []
    for w_id in sorted(win_patches.keys()):
        patches_sorted = sorted(win_patches[w_id], key=patch_sort_key)
        windows.append({
            "games": int(win_games[w_id]),
            "id": w_id,
            "maxDate": win_max_d.get(w_id, ""),
            "minDate": win_min_d.get(w_id, ""),
            "patches": patches_sorted,
        })
    return windows


def prune_team_champ_table(
    table: dict[str, Any],
    *,
    weight_threshold: float = 0.05,
) -> tuple[dict[str, Any], int]:
    """Roll low-sample (n=1 and weight < threshold) team_champ rows into an 'other'
    bucket."""
    cols = list(table.get("columns", TEAM_CHAMP_COLUMNS))
    rows = table.get("rows", [])
    kept: list[list[Any]] = []
    other_buckets: dict[tuple[str, str, str, str, str], list[Any]] = {}
    pruned_n = 0

    # Row order: teamId(0), championId(1), patch(2), patchWindow(3), side(4), bucket(5),
    #            picks(6), bans(7), wins(8), games(9), rwPicks(10), rwBans(11),
    #            rwWins(12), rwGames(13)
    for row in rows:
        n_total = int(row[6]) + int(row[7])
        w_total = float(row[10]) + float(row[11])
        if n_total <= 1 and w_total < weight_threshold:
            pruned_n += 1
            key = (str(row[0]), str(row[2]), str(row[3]), str(row[4]), str(row[5]))
            agg = other_buckets.get(key)
            if agg is None:
                other_buckets[key] = [
                    str(row[0]),
                    "other",
                    str(row[2]),
                    str(row[3]),
                    str(row[4]),
                    str(row[5]),
                    int(row[6]),
                    int(row[7]),
                    int(row[8]),
                    int(row[9]),
                    _r4(row[10]),
                    _r4(row[11]),
                    _r4(row[12]),
                    _r4(row[13]),
                ]
            else:
                agg[6] = int(agg[6]) + int(row[6])
                agg[7] = int(agg[7]) + int(row[7])
                agg[8] = int(agg[8]) + int(row[8])
                agg[9] = int(agg[9]) + int(row[9])
                agg[10] = _r4(float(agg[10]) + float(row[10]))
                agg[11] = _r4(float(agg[11]) + float(row[11]))
                agg[12] = _r4(float(agg[12]) + float(row[12]))
                agg[13] = _r4(float(agg[13]) + float(row[13]))
        else:
            kept.append(row)

    kept.extend(
        sorted(other_buckets.values(), key=lambda x: (x[0], x[2], x[4], x[5])),
    )
    return {"columns": cols, "rows": kept}, pruned_n


def prune_player_champ_table(
    table: dict[str, Any],
    *,
    weight_threshold: float = 0.05,
) -> tuple[dict[str, Any], int]:
    """Roll low-sample (n=1 and weight < threshold) player_champ rows into an 'other'
    bucket."""
    cols = list(table.get("columns", PLAYER_CHAMP_COLUMNS))
    rows = table.get("rows", [])
    kept: list[list[Any]] = []
    other_buckets: dict[tuple[str, str, str, str], list[Any]] = {}
    pruned_n = 0

    # Row order: playerId(0), primaryRole(1), championId(2), patch(3), patchWindow(4),
    #            games(5), wins(6), rwGames(7), rwWins(8)
    for row in rows:
        if int(row[5]) <= 1 and float(row[7]) < weight_threshold:
            pruned_n += 1
            key = (str(row[0]), str(row[1]), str(row[3]), str(row[4]))
            agg = other_buckets.get(key)
            if agg is None:
                other_buckets[key] = [
                    str(row[0]),
                    str(row[1]),
                    "other",
                    str(row[3]),
                    str(row[4]),
                    int(row[5]),
                    int(row[6]),
                    _r4(row[7]),
                    _r4(row[8]),
                ]
            else:
                agg[5] = int(agg[5]) + int(row[5])
                agg[6] = int(agg[6]) + int(row[6])
                agg[7] = _r4(float(agg[7]) + float(row[7]))
                agg[8] = _r4(float(agg[8]) + float(row[8]))
        else:
            kept.append(row)

    kept.extend(sorted(other_buckets.values(), key=lambda x: (x[0], x[3])))
    return {"columns": cols, "rows": kept}, pruned_n


def _find_banned_keys(obj: Any, path: str = "") -> list[str]:
    """Recursively find any banned event-level key names in a parsed JSON value."""
    hits: list[str] = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            k_str = str(k)
            cur = f"{path}.{k_str}" if path else k_str
            if k_str in BANNED_EXPORT_KEYS:
                hits.append(cur)
            hits.extend(_find_banned_keys(v, cur))
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            if isinstance(item, (dict, list)):
                hits.extend(_find_banned_keys(item, f"{path}[{idx}]"))
    return hits


def _is_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _validate_columnar_table(
    filename: str,
    payload: Any,
    *,
    columns_key: str,
    rows_key: str,
) -> None:
    if not isinstance(payload, dict):
        raise ExportPolicyError(f"{filename} must be a JSON object")
    columns = payload.get(columns_key)
    if not isinstance(columns, list):
        raise ExportPolicyError(f"{filename}: {columns_key} must be a list")
    rows = payload.get(rows_key)
    if not isinstance(rows, list):
        raise ExportPolicyError(f"{filename}: {rows_key} must be a list")
    expected = len(columns)
    for idx, row in enumerate(rows):
        if not isinstance(row, list) or len(row) != expected:
            found = len(row) if isinstance(row, list) else type(row).__name__
            raise ExportPolicyError(
                f"{filename}: {rows_key}[{idx}] has {found} values, expected "
                f"{expected} matching {columns_key}",
            )


def _validate_macro_paths(payload: Any) -> None:
    if not isinstance(payload, dict):
        raise ExportPolicyError("macro_paths.json must be a JSON object")
    grid_size = payload.get("gridSize")
    if not _is_int(grid_size) or grid_size <= 0:
        raise ExportPolicyError(
            "macro_paths.json: gridSize must be a positive integer "
            f"(found {grid_size!r})",
        )
    entries = payload.get("entries")
    if not isinstance(entries, list):
        raise ExportPolicyError("macro_paths.json: entries must be a list")
    for e_idx, entry in enumerate(entries):
        if not isinstance(entry, dict):
            raise ExportPolicyError(
                f"macro_paths.json: entries[{e_idx}] must be an object",
            )
        cells = entry.get("cells")
        if not isinstance(cells, list):
            raise ExportPolicyError(
                f"macro_paths.json: entries[{e_idx}].cells must be a list",
            )
        for c_idx, cell in enumerate(cells):
            if not isinstance(cell, list) or len(cell) != 3:
                raise ExportPolicyError(
                    f"macro_paths.json: entries[{e_idx}].cells[{c_idx}] must be "
                    "[gx, gy, count]",
                )
            gx, gy, count = cell
            if not (_is_int(gx) and _is_int(gy) and _is_int(count)):
                raise ExportPolicyError(
                    f"macro_paths.json: entries[{e_idx}].cells[{c_idx}] must "
                    f"contain integers",
                )
            if not (0 <= gx < grid_size and 0 <= gy < grid_size):
                raise ExportPolicyError(
                    f"macro_paths.json: entries[{e_idx}].cells[{c_idx}] out of "
                    f"bounds for gridSize {grid_size}: ({gx}, {gy})",
                )
            if count < 1:
                raise ExportPolicyError(
                    f"macro_paths.json: entries[{e_idx}].cells[{c_idx}] count "
                    f"must be >= 1 (found {count})",
                )


def _validate_demo_series(series_obj: Any) -> None:
    if not isinstance(series_obj, dict):
        raise ExportPolicyError("demo_series.json must be a JSON object")
    if series_obj.get("seriesId") != DEFAULT_DEMO_SERIES_ID:
        raise ExportPolicyError(
            f"demo_series.json: seriesId must be {DEFAULT_DEMO_SERIES_ID!r} "
            f"(found {series_obj.get('seriesId')!r})",
        )
    games = series_obj.get("games", [])
    if not isinstance(games, list) or len(games) > 5:
        raise ExportPolicyError(
            f"demo_series.json must contain at most 5 games (found "
            f"{len(games) if isinstance(games, list) else 'invalid'})",
        )
    for g_idx, game in enumerate(games):
        if not isinstance(game, dict):
            raise ExportPolicyError(
                f"demo_series.json: games[{g_idx}] must be an object",
            )
        first_side = game.get("firstSelectionSide")
        if first_side not in ("blue", "red"):
            raise ExportPolicyError(
                f"demo_series.json: games[{g_idx}].firstSelectionSide must be "
                f"'blue' or 'red' (found {first_side!r})",
            )
        actions = game.get("actions")
        if not isinstance(actions, list) or len(actions) != 20:
            raise ExportPolicyError(
                f"demo_series.json: games[{g_idx}] must have exactly 20 actions "
                f"(found {len(actions) if isinstance(actions, list) else 'invalid'})",
            )
        for a_idx, action in enumerate(actions):
            if not isinstance(action, dict):
                raise ExportPolicyError(
                    f"demo_series.json: games[{g_idx}].actions[{a_idx}] must be "
                    f"an object",
                )
            keys = set(action.keys())
            if keys != DEMO_ACTION_KEYS:
                raise ExportPolicyError(
                    f"demo_series.json: games[{g_idx}].actions[{a_idx}] keys must "
                    f"be exactly {sorted(DEMO_ACTION_KEYS)} (found {sorted(keys)})",
                )
            seq = action.get("seq")
            if not _is_int(seq) or seq != a_idx:
                raise ExportPolicyError(
                    f"demo_series.json: games[{g_idx}].actions[{a_idx}].seq must "
                    f"ascend 0..19 (expected {a_idx}, found {seq!r})",
                )
            if action.get("kind") not in ("pick", "ban"):
                raise ExportPolicyError(
                    f"demo_series.json: games[{g_idx}].actions[{a_idx}].kind must "
                    f"be 'pick' or 'ban' (found {action.get('kind')!r})",
                )
            if action.get("side") not in ("blue", "red"):
                raise ExportPolicyError(
                    f"demo_series.json: games[{g_idx}].actions[{a_idx}].side must "
                    f"be 'blue' or 'red' (found {action.get('side')!r})",
                )


def validate_export_directory(
    export_dir: Path,
    *,
    max_file_bytes: int = MAX_FILE_BYTES,
    max_total_bytes: int = MAX_TOTAL_BYTES,
) -> dict[str, int]:
    """Validate an exported data directory against docs/data-policy.md rules."""
    if not export_dir.exists() or not export_dir.is_dir():
        raise ExportPolicyError(f"Export directory does not exist: {export_dir}")

    sizes: dict[str, int] = {}
    total = 0

    for entry in sorted(export_dir.iterdir()):
        if entry.is_dir():
            raise ExportPolicyError(
                f"Unexpected subdirectory in export dir: {entry.name}",
            )
        name = entry.name
        if entry.suffix != ".json":
            raise ExportPolicyError(f"Non-JSON file in export dir: {name}")
        if name not in EXPORT_ALLOWLIST:
            raise ExportPolicyError(f"File not in export allowlist: {name}")

        size = entry.stat().st_size
        if size > max_file_bytes:
            raise ExportPolicyError(
                f"Export file {name} exceeds {max_file_bytes} bytes ({size} bytes)",
            )
        sizes[name] = size
        total += size

        try:
            payload = json.loads(entry.read_text(encoding="utf-8"))
        except Exception as exc:
            raise ExportPolicyError(f"Invalid JSON in {name}: {exc}") from exc

        banned_hits = _find_banned_keys(payload)
        if banned_hits:
            raise ExportPolicyError(
                f"Banned event-level keys found in {name}: {banned_hits[:5]}",
            )

        if name == "team_champ.json":
            _validate_columnar_table(
                name,
                payload,
                columns_key="columns",
                rows_key="rows",
            )
        elif name == "player_champ.json":
            _validate_columnar_table(
                name,
                payload,
                columns_key="columns",
                rows_key="rows",
            )
        elif name == "fearless_shift.json":
            _validate_columnar_table(
                name,
                payload,
                columns_key="teamShiftColumns",
                rows_key="teamShifts",
            )
        elif name == "macro_paths.json":
            _validate_macro_paths(payload)
        elif name == "demo_series.json":
            if isinstance(payload, list):
                if len(payload) > 1:
                    raise ExportPolicyError(
                        f"demo_series.json must contain at most 1 series (found "
                        f"{len(payload)})",
                    )
                series_obj = payload[0] if payload else {}
            elif isinstance(payload, dict):
                if "series" in payload and isinstance(payload["series"], list):
                    if len(payload["series"]) > 1:
                        raise ExportPolicyError(
                            f"demo_series.json must contain at most 1 series (found "
                            f"{len(payload['series'])})",
                        )
                    series_obj = payload["series"][0] if payload["series"] else {}
                else:
                    series_obj = payload
            else:
                raise ExportPolicyError("demo_series.json must be a JSON object")

            _validate_demo_series(series_obj)

    if total > max_total_bytes:
        raise ExportPolicyError(
            f"Total export size {total} bytes exceeds cap {max_total_bytes} bytes",
        )

    return sizes


def _export_win_model_artifacts(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    """Export trained win-model artifacts from DuckDB when training tables exist."""
    required = {
        "win_model_artifacts",
        "team_elo_final",
        "champ_strength_agg",
        "role_matchups_agg",
    }
    if not all(_table_exists(con, name) for name in required):
        return {}

    row = con.execute(
        "SELECT payload_json FROM win_model_artifacts WHERE artifact_key = "
        "'model_json'",
    ).fetchone()
    if row is None or not row[0]:
        return {}
    model_payload = json.loads(str(row[0]))

    elo_payload: dict[str, dict[str, Any]] = {}
    for tid, elo_val, games_n, last_played in con.execute(
            """
            SELECT team_id, elo, games, last_played
            FROM team_elo_final
            ORDER BY team_id
            """,
    ).fetchall():
        elo_payload[str(tid)] = {
            "elo": float(elo_val),
            "games": int(games_n),
            "lastPlayed": str(last_played),
        }

    by_patch: dict[str, dict[str, list[int]]] = defaultdict(dict)
    by_season: dict[str, dict[str, list[int]]] = defaultdict(dict)
    overall: dict[str, list[int]] = {}
    for scope, window_key, cid, games_n, wins_n in con.execute(
            """
            SELECT scope, window_key, champion_id, games, wins
            FROM champ_strength_agg
            ORDER BY scope, window_key, champion_id
            """,
    ).fetchall():
        scope_s = str(scope)
        win_s = str(window_key)
        cid_s = str(cid)
        pair = [int(games_n), int(wins_n)]
        if scope_s == "patch":
            by_patch[win_s][cid_s] = pair
        elif scope_s == "season":
            by_season[win_s][cid_s] = pair
        elif scope_s == "all":
            overall[cid_s] = pair

    constants = model_payload.get("constants", {})
    champ_strength_payload: dict[str, Any] = {
        "minPatchGames": int(constants.get("champPatchMinGames", 30)),
        "shrinkageK": int(constants.get("champStrengthK", 20)),
        "byPatch": dict(by_patch),
        "bySeason": dict(by_season),
        "overall": overall,
    }

    by_role: dict[str, dict[str, list[int]]] = {
        "top": {},
        "jungle": {},
        "mid": {},
        "bot": {},
        "support": {},
    }
    for role, ca, cb, games_n, wins_a in con.execute(
            """
            SELECT role, champ_a, champ_b, games, wins_a
            FROM role_matchups_agg
            ORDER BY role, champ_a, champ_b
            """,
    ).fetchall():
        role_s = str(role)
        if role_s in by_role:
            by_role[role_s][f"{ca}|{cb}"] = [int(games_n), int(wins_a)]

    matchups_payload: dict[str, Any] = {
        "minGames": int(constants.get("matchupMinGames", 3)),
        "shrinkageK": int(constants.get("matchupK", 10)),
        "byRole": by_role,
    }

    return {
        "model.json": model_payload,
        "elo.json": elo_payload,
        "champ_strength.json": champ_strength_payload,
        "matchups.json": matchups_payload,
    }


def run_export(
    *,
    data_dir: Path,
    db_path: Path,
    out_dir: Path,
    demo_series_id: str = DEFAULT_DEMO_SERIES_ID,
    teams_map: dict[str, str] | None = None,
    max_total_bytes: int = MAX_TOTAL_BYTES,
) -> ExportSummary:
    """Export aggregate JSON files from DuckDB to web/public/data/."""
    if teams_map is None:
        teams_map = read_meta_teams(data_dir)

    out_dir.mkdir(parents=True, exist_ok=True)
    con = connect(db_path)
    try:
        teams = _export_teams(con, teams_map)
        players = _export_players(con)
        champions, dd_version = _export_champions(con)
        team_champ = _export_team_champ(con)
        player_champ = _export_player_champ(con)
        flex = _export_flex(con)
        fearless_shift = _export_fearless_shift(con)
        first_pick = _export_first_pick(con)
        target_bans = _export_target_bans(con)
        how_to_win = _export_how_to_win(con)
        macro_paths = _export_macro_paths(con)
        macro_objectives = _export_macro_objectives(con)
        meta_windows = _export_meta_windows(con)
        demo_payload, demo_games_n = _export_demo_series(
            con,
            series_id=demo_series_id,
            teams_map=teams_map,
        )

        # Coverage & rules findings for manifest.json
        coverage_rows = con.execute(
            """
            SELECT s.event, s.started_at, COUNT(DISTINCT s.series_id), COUNT(g.game_id)
            FROM series s
                     JOIN games g ON g.series_id = s.series_id
            WHERE s.valid = TRUE
              AND g.valid = TRUE
            GROUP BY s.event, s.started_at
            """,
        ).fetchall()
        ly_series: dict[tuple[str, int], int] = defaultdict(int)
        ly_games: dict[tuple[str, int], int] = defaultdict(int)
        for ev, started_at, sn, gn in coverage_rows:
            ly = parse_league_and_year(str(ev or ""), started_at)
            ly_series[ly] += int(sn)
            ly_games[ly] += int(gn)
        by_ly = [
            {
                "games": int(ly_games[k]),
                "league": k[0],
                "series": int(ly_series[k]),
                "year": int(k[1]),
            }
            for k in sorted(ly_series.keys(), key=lambda x: (x[1], x[0]))
        ]

        fearless_findings: list[dict[str, Any]] = []
        if _table_exists(con, "fearless_check"):
            for lg, yr, sn, same_r, opp_r, late_p in con.execute(
                    """
                    SELECT league, year, series_n, same_team_reuse_picks, 
                        opp_team_reuse_picks, total_late_picks
                    FROM fearless_check
                    ORDER BY year, league
                    """,
            ).fetchall():
                fearless_findings.append({
                    "league": str(lg),
                    "oppTeamReusePicks": int(opp_r),
                    "sameTeamReusePicks": int(same_r),
                    "seriesN": int(sn),
                    "totalLatePicks": int(late_p),
                    "variant": classify_fearless_variant(int(same_r), int(opp_r)),
                    "year": int(yr),
                })

        rules_findings: dict[str, str] = {}
        if _table_exists(con, "rules_findings"):
            rules_findings = {
                str(k): str(v)
                for k, v in con.execute(
                    "SELECT key, value FROM rules_findings ORDER BY key",
                ).fetchall()
            }

        lcs_variant = rules_findings.get("lcs_2026_fearless_variant", "global")
        if lcs_variant not in {"none", "team", "global"}:
            rules_findings["lcs_2026_fearless_variant_note"] = (
                f"lcs_2026_fearless_variant was {lcs_variant!r}; coerced to 'global'"
            )
            lcs_variant = "global"

        win_model_exports = _export_win_model_artifacts(con)
    finally:
        con.close()

    payloads: dict[str, Any] = {
        "champions.json": champions,
        "fearless_shift.json": fearless_shift,
        "first_pick.json": first_pick,
        "flex.json": flex,
        "how_to_win.json": how_to_win,
        "macro_objectives.json": macro_objectives,
        "macro_paths.json": macro_paths,
        "player_champ.json": player_champ,
        "players.json": players,
        "target_bans.json": target_bans,
        "team_champ.json": team_champ,
        "teams.json": teams,
    }
    payloads.update(win_model_exports)
    if demo_payload is not None:
        payloads["demo_series.json"] = demo_payload
    else:
        stale_demo = out_dir / "demo_series.json"
        if stale_demo.exists():
            stale_demo.unlink()

    serialized: dict[str, str] = {k: _compact_json(v) for k, v in payloads.items()}
    total_bytes = sum(len(v.encode("utf-8")) for v in serialized.values())

    pruned = False
    pruned_rows = 0
    if total_bytes > max_total_bytes or any(
            len(v.encode("utf-8")) > MAX_FILE_BYTES for v in serialized.values()
    ):
        team_champ_pruned, p_tc = prune_team_champ_table(team_champ)
        player_champ_pruned, p_pc = prune_player_champ_table(player_champ)
        pruned_rows = p_tc + p_pc
        if pruned_rows > 0:
            pruned = True
            payloads["team_champ.json"] = team_champ_pruned
            payloads["player_champ.json"] = player_champ_pruned
            serialized["team_champ.json"] = _compact_json(team_champ_pruned)
            serialized["player_champ.json"] = _compact_json(player_champ_pruned)

    # Write data files first so manifest can record exact byte sizes
    file_sizes: dict[str, int] = {}
    for filename, text in sorted(serialized.items()):
        target = out_dir / filename
        target.write_text(text, encoding="utf-8")
        file_sizes[filename] = target.stat().st_size

    manifest = {
        "coverage": {
            "byLeagueYear": by_ly,
            "champions": len(champions),
            "games": sum(int(item["games"]) for item in by_ly),
            "players": len(players),
            "series": sum(int(item["series"]) for item in by_ly),
            "teams": len(teams),
        },
        "ddVersion": dd_version,
        "demoSeriesId": demo_series_id if demo_payload is not None else "",
        "fearlessFindings": fearless_findings,
        "fileSizes": file_sizes,
        "generatedAt": datetime.now(timezone.utc).replace(
            microsecond=0,
        ).isoformat().replace("+00:00", "Z"),
        "lcs2026FearlessVariant": lcs_variant,
        "patchWindows": meta_windows,
        "pruned": pruned,
        "prunedRows": int(pruned_rows),
        "rulesFindings": rules_findings,
    }
    manifest_text = _compact_json(manifest)
    manifest_path = out_dir / "manifest.json"
    manifest_path.write_text(manifest_text, encoding="utf-8")
    file_sizes["manifest.json"] = manifest_path.stat().st_size

    validate_export_directory(out_dir, max_total_bytes=max_total_bytes)

    final_total = sum(file_sizes.values())
    return ExportSummary(
        out_dir=out_dir,
        file_sizes=file_sizes,
        total_bytes=final_total,
        pruned=pruned,
        pruned_rows=pruned_rows,
        demo_series_id=demo_series_id if demo_payload is not None else None,
        demo_games_n=demo_games_n,
    )


def format_export_summary(summary: ExportSummary) -> str:
    """Format a compact report of exported files and sizes."""
    lines = [
        f"Export directory: {summary.out_dir}",
        f"Total size: {summary.total_bytes:,} bytes ("
        f"{summary.total_bytes / (1024 * 1024):.2f} MB)",
        f"Pruned low-sample rows: {summary.pruned} ({summary.pruned_rows} rows)",
        f"Demo series: {summary.demo_series_id or 'none'} ({summary.demo_games_n} "
        f"games)",
        f"{'File':<28} {'Bytes':>10} {'KB':>8}",
    ]
    for name, sz in sorted(summary.file_sizes.items()):
        lines.append(f"{name:<28} {sz:>10,} {sz / 1024:>8.1f}")
    return "\n".join(lines)
