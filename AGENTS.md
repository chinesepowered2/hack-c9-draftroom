# Draft Room: agent guidelines (Junie reads this)

You are Junie, the main builder of Draft Room, a Fearless Draft prep platform for Cloud9's LoL coaches
(Cloud9 x JetBrains hackathon, Category 2). The conductor (Qwen Code) plans tasks, reviews diffs and runs checks.
Read `idea.md` at the repo root for the full product brief when a task needs context.

## Hard rules

- **Never commit GRID data.** The licensed data lives outside this repo at `../stl-hackathon-2026-grid-starter`
  (read `STL_DATA_DIR`, default that path). Never copy data files, decompressed JSONL, CSV or Parquet extracts,
  DuckDB or SQLite files, caches or `meta/` copies into this repo. Only aggregates and model parameters may ship
  to `web/` exports, per `docs/data-policy.md`. Never stage files blindly; check `git diff --cached --name-only`.
- **Never read or print `.env`** or put keys anywhere except environment references. Keys never appear in code,
  logs, docs or commits.
- **No em dashes anywhere** (code comments, UI copy, docs, commit messages). Use commas, periods or colons.
- TypeScript is strict, with no type casts (`as`), no `any`, no `@ts-ignore`. Python targets 3.13+ managed by uv.
- No server, no database, no runtime keys in `web/`: it is a static SPA. State lives in browser storage plus JSON
  export and import. No analytics, no third-party scripts, no external fonts at runtime. The app works offline
  once loaded (Data Dragon icons fall back to text badges).
- Accessibility: blue and red sides use shapes or labels, not color alone. Keyboard navigable. Readable at
  1920x1080 and on a laptop.
- Every statistic shown in the UI carries its sample size n and recency context. Low-sample habits are badged,
  never hidden and never silently dropped.
- Tests before completion: pytest for `pipeline/`, Vitest for `web/` logic, Playwright for the demo story.
  A task is done only when its acceptance tests pass. Never weaken or delete an existing test to pass.
- Git: work on `main`. Commit only what the task touched, with a short message without em dashes. Do not push
  unless the task says so. Do not create branches.

## Layout

- `pipeline/`: uv-managed Python package `draftroom` with CLI `uv run draftroom <ingest|build|train|export>`.
  Derived data goes to a git-ignored DuckDB file under `pipeline/.data/`. Exports go to `web/public/data/`
  (aggregates only, policy-tested).
- `web/`: Vite + React + TypeScript strict SPA. Pure logic lives in `web/src/core/` with Vitest unit tests.
- `docs/`: conductor-owned writing. Do not rewrite docs unless the task says so.

## Domain rules

See `.junie/rules/` for the Fearless rules engine contract and the data policy. Domain correctness matters more
than speed: a professional head coach is a judge and will check every recommendation against the evidence.