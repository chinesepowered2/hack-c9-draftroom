# Data policy: what the pipeline may export (binding)

GRID data license (hackathon use only, no redistribution). The rules below are enforced by
`pipeline/tests/test_export_policy.py` and `scripts/prepush-check.sh`, and guided by `.junie/rules/data-policy.md`.

## Never leaves the VM

- The data repo itself (`../stl-hackathon-2026-grid-starter`), any `.zst`, decompressed `.jsonl`,
  copies of `meta/` or `series.csv`.
- The derived DuckDB (`pipeline/.data/draftroom.duckdb`), caches, Data Dragon downloads
  (`pipeline/.data/ddragon/`).
- Event-level records: per-event positions, state snapshots, stateDelta, envelope ids, timestamps at
  event granularity.

## May ship in web/public/data/ (aggregates and model parameters only)

- manifest.json: generation time, coverage counts, patch windows, rules findings, Data Dragon version.
- teams.json, players.json, champions.json: id/name/role/tag lookups (public competitive roster facts).
- team_champ.json, player_champ.json: pick/ban/game/win counts and recency weights per window/side/game
  bucket. flex.json, fearless_shift.json, first_pick.json, target_bans.json: count distributions.
- how_to_win.json: aggregate rates with n and Wilson intervals.
- macro_paths.json: counts per coarse map grid cell (24x24), never per-event positions.
- macro_objectives.json: timing histograms and rates.
- elo.json, model.json: fitted model parameters (team ratings, coefficients, calibration).
- demo_series.json: the ordered 20 pick/ban actions per game of AT MOST ONE real series (champion names
  and sides only), used to replay a real draft in the demo. Chosen series listed in
  `docs/data-policy-demo.md`.

Size caps: 4 MB per file, allowlist of names, .json only. Rows with tiny samples roll into "other" buckets
when pruning is needed; low-sample cells are flagged in the UI, never silently dropped.

## Screenshots, charts, videos

Aggregate visuals only (the app's own UI). No raw feeds, no DuckDB browsers showing event-level tables
in public material. IDE footage shows code and tooling only.