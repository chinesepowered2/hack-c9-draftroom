# Draft Room Pipeline

Python 3.13+ data pipeline managed by `uv` for streaming GRID League of Legends event feeds into a local, git-ignored DuckDB store (`pipeline/.data/draftroom.duckdb`).

## Setup

```bash
cd pipeline
uv sync
```

## Commands

Data directory defaults to `STL_DATA_DIR`, falling back to `../stl-hackathon-2026-grid-starter` relative to the repo root.

- `uv run draftroom ingest [--workers 4] [--force] [--data-dir PATH] [--db PATH]`
  Streams every `lol/events_*_grid.jsonl.zst` listed in `lol/series.csv` without decompressing to disk. Skips series whose file size and mtime match `ingested_series` unless `--force` is passed.
- `uv run draftroom ddragon [--data-dir PATH] [--db PATH] [--ddragon-dir PATH] [--force]`
  Fetches Riot Data Dragon `versions.json` and `champion.json` (en_US) into `pipeline/.data/ddragon/`, maps GRID champions via `meta/characters.csv` and draft names, and persists the `champions` table.
- `uv run draftroom build [--data-dir PATH] [--db PATH]`
  Computes and stores stage-1 tables (`fearless_check`, `rules_findings`, `draft_order_check`) plus stage-2 aggregates (`rosters_roles`, `team_champ_stats`, `player_champ_stats`, `flex_stats`, `fearless_shift`, `player_pool_depth`, `first_pick_priority`, `target_bans`, `how_to_win`, `macro_paths`, `macro_path_starts`, `macro_objectives`, `model_games`), then prints findings, role-assignment rate, and row counts.
- `uv run draftroom train`
  Stub (`not implemented yet`).
- `uv run draftroom export [--data-dir PATH] [--db PATH] [--out-dir PATH] [--demo-series 3000378]`
  Exports compact aggregate JSON files (plus the single allowlisted demo series `3000378`) to `web/public/data/` and validates them against `docs/data-policy.md`.

## Tests

```bash
cd pipeline
uv run pytest
```

## DuckDB Schema (`pipeline/.data/draftroom.duckdb`)

### Core Ingested Tables

- `series(series_id, event, stage, started_at, format, team1_id, team2_id, score1, score2, valid)`
  One row per series in `lol/series.csv`. `format` is normalized (`bo1`, `bo3`, `bo5`). `valid` follows `meta/games.csv` `session_valid`.
- `games(game_id, series_id, game_number, patch, started_at, finished, duration_s, winner_team_id, blue_team_id, red_team_id, valid)`
  Valid games only (invalid series and invalid sessions such as session 2 of `2885343`, plus games rolled back via `series-!started-game`, are excluded).
- `draft_actions(game_id, seq, kind, team_id, side, champion_id, champion_name)`
  Ordered pick and ban actions (`seq` 0..19, `kind` in `pick`/`ban`, `side` in `blue`/`red`), derived from `team-picked-character` and `team-banned-character` events with `!` reversals applied and cross-checked against the final full state `draftActions`.
- `rosters(game_id, team_id, player_id, player_name, champion_id, champion_name)`
  Active players per valid game from `meta/rosters.csv`, cross-checked against feed player rosters.
- `objectives(game_id, team_id, kind, t_seconds, dragon_element)`
  Major neutral objectives (`kind` in `dragon`, `grub`, `herald`, `baron`; `dragon_element` nullable). Elemental drake events are deduplicated against generic `slayDragon` events emitted in the same envelope.
- `firsts(game_id, first_blood_team_id, first_blood_t, first_tower_team_id, first_tower_t)`
  First player kill and first tower destruction per valid game.
- `early_positions(game_id, player_id, t_seconds, x, y)`
  Summoner's Rift player positions for `0 <= t_seconds <= 240`, downsampled to at most one sample per player per 5-second bucket.
- `ingested_series(series_id, file_size, file_mtime, ingested_at)`
  Incremental resume manifest.

### Derived Build Tables

- `fearless_check(league, year, series_n, same_team_reuse_picks, opp_team_reuse_picks, total_late_picks)`
  Cross-game champion reuse counts in games `g >= 2` for valid multi-game series, grouped by league and year.
- `rules_findings(key, value)`
  Key-value findings including the LCS 2026 Fearless variant (`global`, `team`, or `none`) and most frequent Cloud9 Kia 2026 LCS opponent.
- `draft_order_check(league, year, games_n, modal_sequence, modal_games_n, deviations_n)`
  Modal observed `(kind, side)` draft sequence per league-year and count of games deviating from it.
