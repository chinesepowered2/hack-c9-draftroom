"""Readers for GRID index and metadata CSV tables."""

from __future__ import annotations

import csv
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class SeriesIndexEntry:
    series_id: str
    event: str
    stage: str
    scheduled_start: str
    teams: str
    file_rel: str


@dataclass(frozen=True)
class RosterRow:
    series_id: str
    game_id: str
    team_id: str
    player_id: str
    player_name: str
    champion_id: str
    champion_name: str
    session: int


def read_lol_series_index(data_dir: Path) -> list[SeriesIndexEntry]:
    """Read lol/series.csv without globbing."""
    index_path = data_dir / "lol" / "series.csv"
    entries: list[SeriesIndexEntry] = []
    with index_path.open("r", newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            entries.append(
                SeriesIndexEntry(
                    series_id=str(row["series_id"]).strip(),
                    event=row.get("event", "").strip(),
                    stage=row.get("stage", "").strip(),
                    scheduled_start=row.get("scheduled_start", "").strip(),
                    teams=row.get("teams", "").strip(),
                    file_rel=row["file"].strip(),
                )
            )
    return entries


def read_valid_sessions(data_dir: Path) -> dict[str, set[int]]:
    """Read meta/games.csv and map LoL series_id -> set of valid session numbers.

    A series present in meta/games.csv with only session_valid=False rows maps
    to an empty set(), meaning it has zero valid sessions.
    """
    games_path = data_dir / "meta" / "games.csv"
    if not games_path.exists():
        return {}

    result: dict[str, set[int]] = {}
    with games_path.open("r", newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            if row.get("title") != "lol":
                continue
            sid = str(row["series_id"]).strip()
            result.setdefault(sid, set())
            if row.get("session_valid", "").strip().lower() == "true":
                try:
                    sess = int(row.get("session", "1"))
                except ValueError:
                    sess = 1
                result[sid].add(sess)
    return result


def read_meta_game_patches(data_dir: Path) -> dict[str, str]:
    """Read meta/games.csv fallback patch strings keyed by LoL game_id."""
    games_path = data_dir / "meta" / "games.csv"
    if not games_path.exists():
        return {}

    patches: dict[str, str] = {}
    with games_path.open("r", newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            if row.get("title") != "lol":
                continue
            gid = str(row.get("game_id", "")).strip()
            patch = str(row.get("patch", "")).strip()
            if gid and patch:
                patches[gid] = patch
    return patches


def read_meta_rosters(
    data_dir: Path,
    valid_sessions: dict[str, set[int]] | None = None,
) -> dict[str, list[RosterRow]]:
    """Read active LoL rosters from meta/rosters.csv grouped by game_id.

    Filters to participation_status == 'active' and valid sessions when
    valid_sessions is provided.
    """
    rosters_path = data_dir / "meta" / "rosters.csv"
    if not rosters_path.exists():
        return {}

    by_game: dict[str, list[RosterRow]] = {}
    with rosters_path.open("r", newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            if row.get("title") != "lol":
                continue
            if row.get("participation_status", "active").strip().lower() != "active":
                continue
            sid = str(row["series_id"]).strip()
            try:
                sess = int(row.get("session", "1"))
            except ValueError:
                sess = 1
            if valid_sessions is not None and sid in valid_sessions:
                if sess not in valid_sessions[sid]:
                    continue
            gid = str(row["game_id"]).strip()
            by_game.setdefault(gid, []).append(
                RosterRow(
                    series_id=sid,
                    game_id=gid,
                    team_id=str(row["team_id"]).strip(),
                    player_id=str(row["player_id"]).strip(),
                    player_name=row.get("player_name", "").strip(),
                    champion_id=str(row.get("character_id", "")).strip(),
                    champion_name=row.get("character_name", "").strip(),
                    session=sess,
                )
            )
    return by_game


def read_meta_teams(data_dir: Path) -> dict[str, str]:
    """Read LoL team_id -> latest team name from meta/teams.csv."""
    teams_path = data_dir / "meta" / "teams.csv"
    if not teams_path.exists():
        return {}

    teams: dict[str, str] = {}
    with teams_path.open("r", newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            if row.get("title") != "lol":
                continue
            tid = str(row["team_id"]).strip()
            name = row.get("name", "").strip()
            if tid:
                teams[tid] = name
    return teams


def read_meta_characters(data_dir: Path) -> dict[str, str]:
    """Read LoL character_id -> champion name from meta/characters.csv."""
    chars_path = data_dir / "meta" / "characters.csv"
    if not chars_path.exists():
        return {}

    chars: dict[str, str] = {}
    with chars_path.open("r", newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            if row.get("title") != "lol":
                continue
            cid = str(row["character_id"]).strip()
            name = row.get("name", "").strip()
            if cid:
                chars[cid] = name
    return chars
