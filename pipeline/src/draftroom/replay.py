"""Streaming GRID JSONL.zst feed reader, session splitter, and event replayer."""

from __future__ import annotations

import io
import logging
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterable, Iterator

import orjson
import zstandard

from draftroom.meta import SeriesIndexEntry
from draftroom.state import apply_series_state, remove_game_from_state

logger = logging.getLogger(__name__)

# Map objective event target suffix -> (kind, dragon_element)
OBJECTIVE_MAP: dict[str, tuple[str, str | None]] = {
    "slayOceanDrake": ("dragon", "ocean"),
    "slayMountainDrake": ("dragon", "mountain"),
    "slayCloudDrake": ("dragon", "cloud"),
    "slayHextechDrake": ("dragon", "hextech"),
    "slayInfernalDrake": ("dragon", "infernal"),
    "slayChemtechDrake": ("dragon", "chemtech"),
    "slayElderDragon": ("dragon", "elder"),
    "slayVoidGrub": ("grub", None),
    "slayRiftHerald": ("herald", None),
    "slayBaron": ("baron", None),
}

SPECIFIC_DRAGON_SUFFIXES = frozenset(
    {
        "slayOceanDrake",
        "slayMountainDrake",
        "slayCloudDrake",
        "slayHextechDrake",
        "slayInfernalDrake",
        "slayChemtechDrake",
        "slayElderDragon",
    }
)

FORMAT_MAP: dict[str, str] = {
    "best-of-1": "bo1",
    "best-of-2": "bo2",
    "best-of-3": "bo3",
    "best-of-5": "bo5",
    "bo1": "bo1",
    "bo2": "bo2",
    "bo3": "bo3",
    "bo5": "bo5",
}


@dataclass
class SeriesParseResult:
    """Compact extracted tables for a single LoL series."""

    series_row: tuple[Any, ...]
    game_rows: list[tuple[Any, ...]] = field(default_factory=list)
    draft_rows: list[tuple[Any, ...]] = field(default_factory=list)
    feed_roster_rows: list[tuple[Any, ...]] = field(default_factory=list)
    objective_rows: list[tuple[Any, ...]] = field(default_factory=list)
    first_rows: list[tuple[Any, ...]] = field(default_factory=list)
    position_rows: list[tuple[Any, ...]] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


def stream_zst_envelopes(path: Path) -> Iterator[dict[str, Any]]:
    """Stream JSONL envelopes from a .zst file without decompressing to disk."""
    dctx = zstandard.ZstdDecompressor()
    with path.open("rb") as fh:
        with dctx.stream_reader(fh) as reader:
            buf = io.BufferedReader(reader, buffer_size=1024 * 1024)
            for line in buf:
                if line and not line.isspace():
                    yield orjson.loads(line)


def normalize_format(raw_format: Any) -> str | None:
    if not raw_format:
        return None
    text = str(raw_format).strip().lower()
    return FORMAT_MAP.get(text, text)


def _extract_event_game_id(
    event: dict[str, Any],
    merged_state: dict[str, Any] | None,
) -> str | None:
    """Identify which game_id an event applies to."""
    ssd = event.get("seriesStateDelta")
    if isinstance(ssd, dict):
        ssd_games = ssd.get("games")
        if isinstance(ssd_games, list) and len(ssd_games) == 1:
            gid = ssd_games[0].get("id")
            if gid is not None:
                return str(gid)

    ss = event.get("seriesState")
    if isinstance(ss, dict):
        ss_games = ss.get("games")
        if isinstance(ss_games, list):
            if len(ss_games) == 1:
                gid = ss_games[0].get("id")
                if gid is not None:
                    return str(gid)
            elif len(ss_games) > 1:
                # Full state snapshots include all games; check actor/target first.
                for role in ("actor", "target"):
                    obj = event.get(role)
                    if isinstance(obj, dict) and obj.get("type") == "game" and obj.get("id"):
                        return str(obj["id"])
                gid = ss_games[-1].get("id")
                if gid is not None:
                    return str(gid)

    for role in ("actor", "target"):
        obj = event.get(role)
        if isinstance(obj, dict) and obj.get("type") == "game" and obj.get("id"):
            return str(obj["id"])

    if isinstance(merged_state, dict):
        mgames = merged_state.get("games")
        if isinstance(mgames, list) and mgames:
            gid = mgames[-1].get("id")
            if gid is not None:
                return str(gid)

    return None


def _extract_clock_seconds(
    event: dict[str, Any],
    game_id: str | None,
    merged_state: dict[str, Any] | None,
) -> int | None:
    """Extract current game clock seconds for game_id from event or merged state."""
    for container in (event.get("seriesState"), event.get("seriesStateDelta"), merged_state):
        if not isinstance(container, dict):
            continue
        games = container.get("games")
        if not isinstance(games, list):
            continue
        for g in games:
            if not isinstance(g, dict):
                continue
            if game_id is not None and str(g.get("id")) != game_id:
                continue
            clk = g.get("clock")
            if isinstance(clk, dict) and clk.get("currentSeconds") is not None:
                return int(clk["currentSeconds"])
    return None


def _resolve_actor_team_id(
    event: dict[str, Any],
    game_id: str | None,
    player_to_team: dict[str, dict[str, str]],
) -> str | None:
    """Resolve the acting team_id for player or team events."""
    actor = event.get("actor")
    if not isinstance(actor, dict):
        return None
    actor_type = actor.get("type")
    actor_id = actor.get("id")
    if actor_type == "team" and actor_id is not None:
        return str(actor_id)
    if actor_type == "player":
        for key in ("state", "stateDelta"):
            st = actor.get(key)
            if isinstance(st, dict) and st.get("teamId") is not None:
                return str(st["teamId"])
        if game_id is not None and actor_id is not None:
            return player_to_team.get(game_id, {}).get(str(actor_id))
    return None


def _update_player_team_map(
    container: dict[str, Any] | None,
    player_to_team: dict[str, dict[str, str]],
) -> None:
    """Keep a lightweight per-game player_id -> team_id index from state snapshots."""
    if not isinstance(container, dict):
        return
    games = container.get("games")
    if not isinstance(games, list):
        return
    for g in games:
        if not isinstance(g, dict) or g.get("id") is None:
            continue
        gid = str(g["id"])
        teams = g.get("teams")
        if not isinstance(teams, list):
            continue
        pmap = player_to_team.setdefault(gid, {})
        for tm in teams:
            if not isinstance(tm, dict) or tm.get("id") is None:
                continue
            tid = str(tm["id"])
            players = tm.get("players")
            if not isinstance(players, list):
                continue
            for pl in players:
                if isinstance(pl, dict) and pl.get("id") is not None:
                    pmap[str(pl["id"])] = tid


def _record_position_sample(
    game_id: str,
    player_id: str,
    t_seconds: int,
    pos: Any,
    bucket: int,
    bucket_set: set[str],
    early_positions: dict[str, list[tuple[str, str, int, float, float]]],
) -> None:
    if player_id in bucket_set:
        return
    if not isinstance(pos, dict):
        return
    x = pos.get("x")
    y = pos.get("y")
    if x is None or y is None:
        return
    bucket_set.add(player_id)
    early_positions.setdefault(game_id, []).append(
        (game_id, player_id, t_seconds, float(x), float(y))
    )


def _extract_early_positions_from_event(
    event: dict[str, Any],
    game_id: str,
    t_seconds: int,
    seen_buckets: dict[str, dict[int, set[str]]],
    early_positions: dict[str, list[tuple[str, str, int, float, float]]],
) -> None:
    """Capture downsampled (1 per player per 5s) positions for 0 <= t <= 240s."""
    bucket = t_seconds // 5
    game_buckets = seen_buckets.setdefault(game_id, {})
    bucket_set = game_buckets.get(bucket)
    if bucket_set is None:
        bucket_set = set()
        game_buckets[bucket] = bucket_set
    elif len(bucket_set) >= 10:
        return

    # 1. Positions in seriesState and seriesStateDelta
    for container_key in ("seriesState", "seriesStateDelta"):
        container = event.get(container_key)
        if not isinstance(container, dict):
            continue
        games = container.get("games")
        if not isinstance(games, list):
            continue
        for g in games:
            if not isinstance(g, dict) or str(g.get("id")) != game_id:
                continue
            teams = g.get("teams")
            if not isinstance(teams, list):
                continue
            for tm in teams:
                if not isinstance(tm, dict):
                    continue
                players = tm.get("players")
                if not isinstance(players, list):
                    continue
                for pl in players:
                    if not isinstance(pl, dict) or pl.get("id") is None:
                        continue
                    pos = pl.get("position")
                    if pos is not None:
                        _record_position_sample(
                            game_id,
                            str(pl["id"]),
                            t_seconds,
                            pos,
                            bucket,
                            bucket_set,
                            early_positions,
                        )
            if len(bucket_set) >= 10:
                return

    # 2. Positions in actor/target state or stateDelta
    for role in ("actor", "target"):
        obj = event.get(role)
        if not isinstance(obj, dict) or obj.get("type") != "player" or obj.get("id") is None:
            continue
        pid = str(obj["id"])
        if pid in bucket_set:
            continue
        for st_key in ("state", "stateDelta"):
            st = obj.get(st_key)
            if isinstance(st, dict) and st.get("position") is not None:
                _record_position_sample(
                    game_id,
                    pid,
                    t_seconds,
                    st["position"],
                    bucket,
                    bucket_set,
                    early_positions,
                )
                break


class _SessionAccumulator:
    """Mutable state for a single GRID feed session."""

    def __init__(self, session_num: int) -> None:
        self.session_num = session_num
        self.merged_state: dict[str, Any] | None = None
        self.dropped_game_ids: set[str] = set()
        self.draft_events: dict[str, list[dict[str, Any]]] = {}
        self.last_draft_game_id: str | None = None
        self.objectives: dict[str, list[tuple[str, str, int | None, str | None]]] = {}
        self.kills: dict[str, list[tuple[str, int | None, str, str]]] = {}
        self.towers: dict[str, list[tuple[str, int | None]]] = {}
        self.early_positions: dict[str, list[tuple[str, str, int, float, float]]] = {}
        self.seen_pos_buckets: dict[str, dict[int, set[str]]] = {}
        self.player_to_team: dict[str, dict[str, str]] = {}

    def drop_game(self, game_id: str) -> None:
        self.dropped_game_ids.add(game_id)
        remove_game_from_state(self.merged_state, game_id)
        self.draft_events.pop(game_id, None)
        self.objectives.pop(game_id, None)
        self.kills.pop(game_id, None)
        self.towers.pop(game_id, None)
        self.early_positions.pop(game_id, None)
        self.seen_pos_buckets.pop(game_id, None)
        self.player_to_team.pop(game_id, None)
        if self.last_draft_game_id == game_id:
            self.last_draft_game_id = None

    def undo_draft_action(
        self,
        preferred_gid: str | None,
        kind: str,
        team_id: str,
        champion_id: str,
    ) -> None:
        candidates: list[str] = []
        if preferred_gid and preferred_gid in self.draft_events:
            candidates.append(preferred_gid)
        if self.last_draft_game_id and self.last_draft_game_id not in candidates:
            if self.last_draft_game_id in self.draft_events:
                candidates.append(self.last_draft_game_id)
        for gid in reversed(list(self.draft_events.keys())):
            if gid not in candidates:
                candidates.append(gid)

        for gid in candidates:
            actions = self.draft_events[gid]
            for idx in range(len(actions) - 1, -1, -1):
                a = actions[idx]
                if (
                    a["kind"] == kind
                    and a["team_id"] == team_id
                    and a["champion_id"] == champion_id
                ):
                    actions.pop(idx)
                    return

    def undo_objective(
        self,
        game_id: str,
        team_id: str | None,
        kind: str,
        element: str | None,
    ) -> None:
        objs = self.objectives.get(game_id)
        if not objs:
            return
        for idx in range(len(objs) - 1, -1, -1):
            tid, k, _t, elem = objs[idx]
            if k == kind and (team_id is None or tid == team_id) and (element is None or elem == element):
                objs.pop(idx)
                return

    def undo_kill(self, game_id: str, actor_id: str, target_id: str) -> None:
        kills = self.kills.get(game_id)
        if not kills:
            return
        for idx in range(len(kills) - 1, -1, -1):
            _tid, _t, aid, vid = kills[idx]
            if aid == actor_id and vid == target_id:
                kills.pop(idx)
                return

    def undo_tower(self, game_id: str, team_id: str | None) -> None:
        towers = self.towers.get(game_id)
        if not towers:
            return
        for idx in range(len(towers) - 1, -1, -1):
            tid, _t = towers[idx]
            if team_id is None or tid == team_id:
                towers.pop(idx)
                return

    def process_envelope(self, envelope: dict[str, Any], collect_games: bool) -> None:
        events = envelope.get("events")
        if not isinstance(events, list):
            return

        # Pre-check if this envelope already contains a specific elemental/elder dragon slay
        # so we do not double-count the generic player-completed-slayDragon emitted in 2026.
        has_specific_dragon = False
        for ev in events:
            et = ev.get("type", "")
            if "-completed-" in et:
                suffix = et.rsplit("-", 1)[-1]
                if suffix in SPECIFIC_DRAGON_SUFFIXES:
                    has_specific_dragon = True
                    break

        for ev in events:
            etype = ev.get("type", "")
            ss = ev.get("seriesState")
            inc_full = bool(ev.get("includesFullState"))

            if ss is not None:
                self.merged_state = apply_series_state(self.merged_state, ss, inc_full)

            if not collect_games:
                continue

            _update_player_team_map(ss, self.player_to_team)
            _update_player_team_map(ev.get("seriesStateDelta"), self.player_to_team)

            # 1. Game start rollback
            if etype == "series-!started-game":
                target = ev.get("target") or {}
                if target.get("id") is not None:
                    self.drop_game(str(target["id"]))
                continue

            gid = _extract_event_game_id(ev, self.merged_state)

            # 2. Draft picks and bans (and their ! reversals)
            if etype in ("team-banned-character", "team-picked-character"):
                if gid is not None and gid not in self.dropped_game_ids:
                    kind = "ban" if etype == "team-banned-character" else "pick"
                    actor = ev.get("actor") or {}
                    target = ev.get("target") or {}
                    team_id = str(actor.get("id", ""))
                    side_raw = (actor.get("state") or {}).get("side")
                    side = str(side_raw).lower() if side_raw else None
                    champ_id = str(target.get("id", ""))
                    champ_name = str((target.get("state") or {}).get("name") or "")
                    if not champ_name and isinstance(ss, dict):
                        for g in ss.get("games") or []:
                            if str(g.get("id")) == gid:
                                for da in g.get("draftActions") or []:
                                    draftable = da.get("draftable") or {}
                                    if str(draftable.get("id")) == champ_id and draftable.get("name"):
                                        champ_name = str(draftable["name"])
                                        break
                    self.draft_events.setdefault(gid, []).append(
                        {
                            "kind": kind,
                            "team_id": team_id,
                            "side": side,
                            "champion_id": champ_id,
                            "champion_name": champ_name,
                        }
                    )
                    self.last_draft_game_id = gid
                continue

            if etype in ("team-!banned-character", "team-!picked-character"):
                kind = "ban" if etype == "team-!banned-character" else "pick"
                actor = ev.get("actor") or {}
                target = ev.get("target") or {}
                self.undo_draft_action(
                    preferred_gid=gid,
                    kind=kind,
                    team_id=str(actor.get("id", "")),
                    champion_id=str(target.get("id", "")),
                )
                continue

            if gid is None or gid in self.dropped_game_ids:
                continue

            t_seconds = _extract_clock_seconds(ev, gid, self.merged_state)

            # 3. Early-game positions (t <= 240s, downsampled to 1 per player per 5s)
            if t_seconds is not None and 0 <= t_seconds <= 240:
                _extract_early_positions_from_event(
                    ev, gid, t_seconds, self.seen_pos_buckets, self.early_positions
                )

            # 4. Objectives (dragon, grub, herald, baron)
            if "-completed-slay" in etype or "-!completed-slay" in etype:
                is_undo = "-!completed-" in etype
                suffix = etype.rsplit("-", 1)[-1]
                obj_info: tuple[str, str | None] | None = None
                if suffix in OBJECTIVE_MAP:
                    obj_info = OBJECTIVE_MAP[suffix]
                elif suffix == "slayDragon" and not has_specific_dragon:
                    obj_info = ("dragon", None)

                if obj_info is not None:
                    kind, element = obj_info
                    team_id = _resolve_actor_team_id(ev, gid, self.player_to_team)
                    if is_undo:
                        self.undo_objective(gid, team_id, kind, element)
                    elif team_id is not None:
                        self.objectives.setdefault(gid, []).append(
                            (team_id, kind, t_seconds, element)
                        )
                continue

            # 5. First blood (player-killed-player)
            if etype == "player-killed-player":
                team_id = _resolve_actor_team_id(ev, gid, self.player_to_team)
                actor_id = str((ev.get("actor") or {}).get("id", ""))
                target_id = str((ev.get("target") or {}).get("id", ""))
                if team_id is not None:
                    self.kills.setdefault(gid, []).append((team_id, t_seconds, actor_id, target_id))
                continue

            if etype == "player-!killed-player":
                actor_id = str((ev.get("actor") or {}).get("id", ""))
                target_id = str((ev.get("target") or {}).get("id", ""))
                self.undo_kill(gid, actor_id, target_id)
                continue

            # 6. First tower (player-destroyed-tower / team-destroyed-tower)
            if etype in ("player-destroyed-tower", "team-destroyed-tower"):
                team_id = _resolve_actor_team_id(ev, gid, self.player_to_team)
                if team_id is not None:
                    self.towers.setdefault(gid, []).append((team_id, t_seconds))
                continue

            if etype in ("player-!destroyed-tower", "team-!destroyed-tower"):
                team_id = _resolve_actor_team_id(ev, gid, self.player_to_team)
                self.undo_tower(gid, team_id)
                continue


def _extract_draft_actions_for_game(
    series_id: str,
    game: dict[str, Any],
    ev_actions: list[dict[str, Any]],
    team_side_map: dict[str, str],
    characters_map: dict[str, str],
    warnings: list[str],
) -> list[tuple[Any, ...]]:
    """Build ordered draft_actions rows from events and cross-check final state."""
    gid = str(game["id"])

    # Build lookup from final state's draftActions for cross-check and champion name fallback
    raw_state_actions = game.get("draftActions") or []
    sorted_state_actions = sorted(
        (a for a in raw_state_actions if isinstance(a, dict)),
        key=lambda a: int(a.get("sequenceNumber", 0)),
    )
    state_champ_names: dict[str, str] = {}
    state_tuples: list[tuple[str, str, str]] = []
    for sa in sorted_state_actions:
        kind = str(sa.get("type", "")).lower()
        drafter_id = str((sa.get("drafter") or {}).get("id", ""))
        draftable = sa.get("draftable") or {}
        champ_id = str(draftable.get("id", ""))
        champ_name = str(draftable.get("name") or "")
        if champ_id and champ_name:
            state_champ_names[champ_id] = champ_name
        state_tuples.append((kind, drafter_id, champ_id))

    if ev_actions:
        ev_tuples = [(a["kind"], a["team_id"], a["champion_id"]) for a in ev_actions]
        if state_tuples and ev_tuples != state_tuples:
            warnings.append(
                f"series {series_id} game {gid}: draft events ({len(ev_tuples)}) differ "
                f"from final draftActions ({len(state_tuples)}); preferring event order"
            )
        chosen = ev_actions
    elif sorted_state_actions:
        warnings.append(
            f"series {series_id} game {gid}: no draft events seen, falling back to "
            f"final draftActions ({len(sorted_state_actions)})"
        )
        chosen = []
        for sa in sorted_state_actions:
            drafter_id = str((sa.get("drafter") or {}).get("id", ""))
            draftable = sa.get("draftable") or {}
            champ_id = str(draftable.get("id", ""))
            chosen.append(
                {
                    "kind": str(sa.get("type", "")).lower(),
                    "team_id": drafter_id,
                    "side": team_side_map.get(drafter_id),
                    "champion_id": champ_id,
                    "champion_name": str(draftable.get("name") or ""),
                }
            )
    else:
        chosen = []

    rows: list[tuple[Any, ...]] = []
    for seq, action in enumerate(chosen):
        tid = str(action["team_id"])
        side = action.get("side") or team_side_map.get(tid)
        cid = str(action["champion_id"])
        cname = (
            action.get("champion_name")
            or state_champ_names.get(cid)
            or characters_map.get(cid)
            or ""
        )
        rows.append((gid, seq, action["kind"], tid, side, cid, cname))
    return rows


def replay_envelopes(
    envelopes: Iterable[dict[str, Any]],
    *,
    series_entry: SeriesIndexEntry,
    valid_sessions: set[int] | None = None,
    meta_patches: dict[str, str] | None = None,
    characters_map: dict[str, str] | None = None,
) -> SeriesParseResult:
    """Replay a series envelope stream into normalized DuckDB row tuples.

    Parameters
    ----------
    envelopes:
        Iterable of decoded GRID envelope dicts in feed order.
    series_entry:
        Row metadata from lol/series.csv.
    valid_sessions:
        Authoritative set of valid 1-based session numbers from meta/games.csv.
        If None, falls back to each session's final seriesState.valid flag.
        If an empty set, marks the series invalid and skips all games.
    meta_patches:
        Optional game_id -> patch fallback map from meta/games.csv.
    characters_map:
        Optional character_id -> champion_name fallback map from meta/characters.csv.
    """
    meta_patches = meta_patches or {}
    characters_map = characters_map or {}

    sessions: list[_SessionAccumulator] = []
    current: _SessionAccumulator | None = None

    for env in envelopes:
        events = env.get("events")
        if not isinstance(events, list):
            continue

        # Check if this envelope begins a new feed session
        starts_new = any(ev.get("type") == "grid-started-feed" for ev in events)
        if starts_new:
            next_num = len(sessions) + 1
            current = _SessionAccumulator(next_num)
            sessions.append(current)
        elif current is None:
            current = _SessionAccumulator(1)
            sessions.append(current)

        # Decide whether to collect full game details for this session
        if valid_sessions is not None:
            collect_games = current.session_num in valid_sessions
        else:
            collect_games = True

        current.process_envelope(env, collect_games=collect_games)

    # Select valid sessions
    kept_sessions: list[_SessionAccumulator] = []
    for sess in sessions:
        if valid_sessions is not None:
            if sess.session_num in valid_sessions:
                kept_sessions.append(sess)
        else:
            state_valid = True
            if isinstance(sess.merged_state, dict) and "valid" in sess.merged_state:
                state_valid = bool(sess.merged_state["valid"])
            if state_valid:
                kept_sessions.append(sess)

    # Choose the session holding series-level metadata (prefer kept session; else last session)
    meta_session = kept_sessions[-1] if kept_sessions else (sessions[-1] if sessions else None)
    final_state = meta_session.merged_state if meta_session else None

    series_valid = bool(kept_sessions)
    if valid_sessions is not None and len(valid_sessions) == 0:
        series_valid = False

    started_at = series_entry.scheduled_start
    fmt: str | None = None
    team1_id: str | None = None
    team2_id: str | None = None
    score1: int | None = None
    score2: int | None = None

    if isinstance(final_state, dict):
        if final_state.get("startedAt"):
            started_at = str(final_state["startedAt"])
        fmt = normalize_format(final_state.get("format"))
        teams = final_state.get("teams") or []
        if len(teams) >= 1 and isinstance(teams[0], dict):
            team1_id = str(teams[0]["id"]) if teams[0].get("id") is not None else None
            score1 = int(teams[0]["score"]) if teams[0].get("score") is not None else None
        if len(teams) >= 2 and isinstance(teams[1], dict):
            team2_id = str(teams[1]["id"]) if teams[1].get("id") is not None else None
            score2 = int(teams[1]["score"]) if teams[1].get("score") is not None else None

    result = SeriesParseResult(
        series_row=(
            series_entry.series_id,
            series_entry.event,
            series_entry.stage,
            started_at,
            fmt,
            team1_id,
            team2_id,
            score1,
            score2,
            series_valid,
        )
    )

    if not series_valid:
        return result

    seen_game_ids: set[str] = set()
    for sess in kept_sessions:
        state = sess.merged_state
        if not isinstance(state, dict):
            continue
        games = state.get("games")
        if not isinstance(games, list):
            continue

        for g in games:
            if not isinstance(g, dict) or g.get("id") is None:
                continue
            gid = str(g["id"])
            if gid in sess.dropped_game_ids or gid in seen_game_ids:
                continue
            seen_game_ids.add(gid)

            game_number = int(g["sequenceNumber"]) if g.get("sequenceNumber") is not None else None
            title_ver = g.get("titleVersion")
            patch = (
                str(title_ver["name"])
                if isinstance(title_ver, dict) and title_ver.get("name")
                else meta_patches.get(gid)
            )
            g_started_at = str(g["startedAt"]) if g.get("startedAt") else None
            finished = bool(g.get("finished", False))
            clk = g.get("clock")
            duration_s = (
                int(clk["currentSeconds"])
                if isinstance(clk, dict) and clk.get("currentSeconds") is not None
                else None
            )

            winner_team_id: str | None = None
            blue_team_id: str | None = None
            red_team_id: str | None = None
            team_side_map: dict[str, str] = {}

            for tm in g.get("teams") or []:
                if not isinstance(tm, dict) or tm.get("id") is None:
                    continue
                tid = str(tm["id"])
                side = str(tm.get("side") or "").lower()
                if side:
                    team_side_map[tid] = side
                if side == "blue":
                    blue_team_id = tid
                elif side == "red":
                    red_team_id = tid
                if tm.get("won") is True:
                    winner_team_id = tid

                for pl in tm.get("players") or []:
                    if not isinstance(pl, dict) or pl.get("id") is None:
                        continue
                    if pl.get("participationStatus") == "inactive":
                        continue
                    char = pl.get("character") or {}
                    cid = str(char.get("id") or "")
                    cname = str(char.get("name") or characters_map.get(cid, ""))
                    result.feed_roster_rows.append(
                        (
                            gid,
                            tid,
                            str(pl["id"]),
                            str(pl.get("name") or ""),
                            cid,
                            cname,
                        )
                    )

            result.game_rows.append(
                (
                    gid,
                    series_entry.series_id,
                    game_number,
                    patch,
                    g_started_at,
                    finished,
                    duration_s,
                    winner_team_id,
                    blue_team_id,
                    red_team_id,
                    True,
                )
            )

            # Draft actions
            ev_draft = sess.draft_events.get(gid, [])
            result.draft_rows.extend(
                _extract_draft_actions_for_game(
                    series_entry.series_id,
                    g,
                    ev_draft,
                    team_side_map,
                    characters_map,
                    result.warnings,
                )
            )

            # Objectives
            for tid, kind, t_sec, elem in sess.objectives.get(gid, []):
                result.objective_rows.append((gid, tid, kind, t_sec, elem))

            # Firsts
            kills = sess.kills.get(gid, [])
            towers = sess.towers.get(gid, [])
            fb_team, fb_t = (kills[0][0], kills[0][1]) if kills else (None, None)
            ft_team, ft_t = (towers[0][0], towers[0][1]) if towers else (None, None)
            result.first_rows.append((gid, fb_team, fb_t, ft_team, ft_t))

            # Early positions
            result.position_rows.extend(sess.early_positions.get(gid, []))

    return result


def replay_zst_file(
    file_path: Path,
    *,
    series_entry: SeriesIndexEntry,
    valid_sessions: set[int] | None = None,
    meta_patches: dict[str, str] | None = None,
    characters_map: dict[str, str] | None = None,
) -> SeriesParseResult:
    """Stream and replay a single GRID .jsonl.zst file."""
    return replay_envelopes(
        stream_zst_envelopes(file_path),
        series_entry=series_entry,
        valid_sessions=valid_sessions,
        meta_patches=meta_patches,
        characters_map=characters_map,
    )
