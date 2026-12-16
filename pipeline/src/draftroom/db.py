"""DuckDB schema creation and write utilities for Draft Room."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import duckdb

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS series (
    series_id VARCHAR PRIMARY KEY,
    event VARCHAR,
    stage VARCHAR,
    started_at VARCHAR,
    format VARCHAR,
    team1_id VARCHAR,
    team2_id VARCHAR,
    score1 INTEGER,
    score2 INTEGER,
    valid BOOLEAN
);

CREATE TABLE IF NOT EXISTS games (
    game_id VARCHAR PRIMARY KEY,
    series_id VARCHAR,
    game_number INTEGER,
    patch VARCHAR,
    started_at VARCHAR,
    finished BOOLEAN,
    duration_s INTEGER,
    winner_team_id VARCHAR,
    blue_team_id VARCHAR,
    red_team_id VARCHAR,
    valid BOOLEAN
);

CREATE TABLE IF NOT EXISTS draft_actions (
    game_id VARCHAR,
    seq INTEGER,
    kind VARCHAR,
    team_id VARCHAR,
    side VARCHAR,
    champion_id VARCHAR,
    champion_name VARCHAR,
    PRIMARY KEY (game_id, seq)
);

CREATE TABLE IF NOT EXISTS rosters (
    game_id VARCHAR,
    team_id VARCHAR,
    player_id VARCHAR,
    player_name VARCHAR,
    champion_id VARCHAR,
    champion_name VARCHAR,
    PRIMARY KEY (game_id, player_id)
);

CREATE TABLE IF NOT EXISTS objectives (
    game_id VARCHAR,
    team_id VARCHAR,
    kind VARCHAR,
    t_seconds INTEGER,
    dragon_element VARCHAR
);

CREATE TABLE IF NOT EXISTS firsts (
    game_id VARCHAR PRIMARY KEY,
    first_blood_team_id VARCHAR,
    first_blood_t INTEGER,
    first_tower_team_id VARCHAR,
    first_tower_t INTEGER
);

CREATE TABLE IF NOT EXISTS early_positions (
    game_id VARCHAR,
    player_id VARCHAR,
    t_seconds INTEGER,
    x DOUBLE,
    y DOUBLE,
    PRIMARY KEY (game_id, player_id, t_seconds)
);

CREATE TABLE IF NOT EXISTS ingested_series (
    series_id VARCHAR PRIMARY KEY,
    file_size BIGINT,
    file_mtime DOUBLE,
    ingested_at TIMESTAMP
);
"""


def connect(db_path: Path) -> duckdb.DuckDBPyConnection:
    """Open DuckDB connection and ensure core schema exists."""
    db_path.parent.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect(str(db_path))
    con.execute(SCHEMA_SQL)
    return con


def get_ingested_manifest(con: duckdb.DuckDBPyConnection) -> dict[str, tuple[int, float]]:
    """Return existing ingested_series map: series_id -> (file_size, file_mtime)."""
    rows = con.execute(
        "SELECT series_id, file_size, file_mtime FROM ingested_series"
    ).fetchall()
    return {str(sid): (int(size), float(mtime)) for sid, size, mtime in rows}


def delete_series_rows(con: duckdb.DuckDBPyConnection, series_ids: list[str]) -> None:
    """Remove all rows associated with the given series_ids across all tables."""
    if not series_ids:
        return
    placeholders = ", ".join(["?"] * len(series_ids))
    game_rows = con.execute(
        f"SELECT game_id FROM games WHERE series_id IN ({placeholders})",
        series_ids,
    ).fetchall()
    game_ids = [str(r[0]) for r in game_rows]

    if game_ids:
        g_placeholders = ", ".join(["?"] * len(game_ids))
        for table in ("draft_actions", "rosters", "objectives", "firsts", "early_positions"):
            con.execute(
                f"DELETE FROM {table} WHERE game_id IN ({g_placeholders})",
                game_ids,
            )

    con.execute(f"DELETE FROM games WHERE series_id IN ({placeholders})", series_ids)
    con.execute(f"DELETE FROM series WHERE series_id IN ({placeholders})", series_ids)
    con.execute(
        f"DELETE FROM ingested_series WHERE series_id IN ({placeholders})",
        series_ids,
    )


def insert_batch(
    con: duckdb.DuckDBPyConnection,
    *,
    series_rows: list[tuple[Any, ...]],
    game_rows: list[tuple[Any, ...]],
    draft_rows: list[tuple[Any, ...]],
    roster_rows: list[tuple[Any, ...]],
    objective_rows: list[tuple[Any, ...]],
    first_rows: list[tuple[Any, ...]],
    position_rows: list[tuple[Any, ...]],
    manifest_rows: list[tuple[Any, ...]],
) -> None:
    """Atomically replace and insert a batch of series into DuckDB."""
    series_ids = [str(r[0]) for r in series_rows]
    con.execute("BEGIN TRANSACTION")
    try:
        delete_series_rows(con, series_ids)

        if series_rows:
            con.executemany(
                "INSERT INTO series VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                series_rows,
            )
        if game_rows:
            con.executemany(
                "INSERT INTO games VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                game_rows,
            )
        if draft_rows:
            con.executemany(
                "INSERT INTO draft_actions VALUES (?, ?, ?, ?, ?, ?, ?)",
                draft_rows,
            )
        if roster_rows:
            con.executemany(
                "INSERT INTO rosters VALUES (?, ?, ?, ?, ?, ?)",
                roster_rows,
            )
        if objective_rows:
            con.executemany(
                "INSERT INTO objectives VALUES (?, ?, ?, ?, ?)",
                objective_rows,
            )
        if first_rows:
            con.executemany(
                "INSERT INTO firsts VALUES (?, ?, ?, ?, ?)",
                first_rows,
            )
        if position_rows:
            con.executemany(
                "INSERT INTO early_positions VALUES (?, ?, ?, ?, ?)",
                position_rows,
            )
        if manifest_rows:
            con.executemany(
                "INSERT INTO ingested_series VALUES (?, ?, ?, ?)",
                manifest_rows,
            )
        con.execute("COMMIT")
    except Exception:
        con.execute("ROLLBACK")
        raise
