# GRID data policy (binding, from the hackathon data license)

1. The GRID data repo lives outside this repo (`STL_DATA_DIR`, default `../stl-hackathon-2026-grid-starter`).
   Never read it into git, never decompress to disk inside this repo, stream every `.zst`.
2. Derived stores (DuckDB, caches, extracts) go to `pipeline/.data/` (git-ignored).
3. What may ship to `web/public/data/`: aggregates and model parameters only.
   - per-team, per-player, per-champion pick and ban counts and win counts, by patch window, side, game number
   - Fearless shift tables, comfort tables, flex distributions
   - win model coefficients or a compact model file
   - binned jungle path summaries (grid cells, not event positions), objective timing distributions
   - at most a few single-series 20-action draft records for demo replay, each listed in `docs/data-policy.md`
4. Never ship: event-level dumps, per-event positions, full state snapshots, copies of `meta/` or `series.csv`,
   anything with `.zst`, `.jsonl`, `.parquet`, `.sqlite`, `.duckdb` inside `web/`.
5. An export-policy pytest must fail when an export breaks these rules (extension check, size caps,
   row-shape checks, allowlist of file names).
6. Before every push run:
   `git ls-files | grep -Ei '\.(zst|jsonl|parquet|sqlite|duckdb)$|stl-hackathon-2026-grid-starter'`
   It must print nothing. Also scan history for key patterns.
7. AI tools: sharing and training opt-outs stay ON (Junie runs with `--share-anonymous-statistics=false`).