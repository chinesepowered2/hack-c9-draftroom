# Draft Room: Fearless Draft prep for Cloud9

**Live app: [hack-c9-draftroom.vercel.app](https://hack-c9-draftroom.vercel.app)**
**Demo video (2:31): [YouTube](https://www.youtube.com/watch?v=K3ocMAJHWxg)** ([mp4](https://github.com/chinesepowered2/hack-c9-draftroom/releases/download/v1.0.0/video.mp4)) ·
**AI workflow video (54s): [YouTube](https://www.youtube.com/watch?v=r7pGId8bt-E)** ([mp4](https://github.com/chinesepowered2/hack-c9-draftroom/releases/download/v1.0.0/ai-workflow.mp4))

Pro League of Legends now drafts under Fearless rules: every champion picked in a series is locked
out of the games that follow, which turns a Bo5 into a series-resource problem that per-game prep
tools do not model. Draft Room is the answer for Cloud9's coaches: a scouting and drafting copilot
built from 1,697 licensed GRID pro games that reads opponent habits by game number, simulates the
full 20-action Fearless draft with a calibrated in-browser win bar, and backs every ban and pick
recommendation with its evidence and sample size. How-to-win cards turn the lockout rules themselves
into exploits, and a branching series planner with printable stage sheets carries the plan to the
stage. It is a static app that works offline on a coach's laptop, built end to end by JetBrains
Junie under a Qwen Code conductor, with every claim auditable in this repository.

**Measured, not claimed:**

- **270 automated tests green**: 162 Vitest, 31 Playwright (including the five-beat demo story on
  real exported data), 77 pytest. Qodana green on every push to main.
- **Win model beats the Elo baseline** on held-out 2026 games: log loss 0.622 vs 0.627 (339 games),
  68.1% accuracy, calibrated, with the identical model running in the browser under parity tests
  against Python.
- **Fast and unbreakable at the venue**: 146 KB gzip JavaScript, first interactive draft view in
  about 0.6s, no server, no runtime keys, fully offline after first load.
- **Agents with an audit trail**: 30+ headless Junie runs logged with files, tests, tokens and cost;
  a milestone review produced 23 findings and all 23 were fixed with regression tests.

## Sponsors at a glance

| Sponsor / tool | What it did here | Evidence |
|---|---|---|
| Junie (JetBrains CLI agent) | Wrote every feature and test from conductor-written task prompts, 30+ headless runs | [docs/junie-log.md](docs/junie-log.md), prompts and run JSONs cited per run |
| JetBrains AI | Powered Junie on gemini-4-neon, then the Fireworks Nexus fallback; every run metered | [docs/air-usage.md](docs/air-usage.md) per-run token and cost ledger |
| PyCharm + MCP server | IDE inspections, formatting and problem checks invoked by agents mid-task | [docs/jetbrains.md](docs/jetbrains.md), IDE footage in the demo |
| WebStorm (headless) | `inspect.sh` code inspections over `web/` as part of build-task acceptance | [docs/jetbrains.md](docs/jetbrains.md), stage-0 findings fixed |
| Qodana | Static analysis gate on every push to main, green on all milestones | GitHub Actions runs, [qodana.yaml](qodana.yaml) |
| GRID licensed data | 1,697 pro games 2025-2026: draft actions, players, macro positions | [docs/data-policy.md](docs/data-policy.md), [docs/methodology.md](docs/methodology.md) |
| Cloud9 coaching workflow | The scout questions, Fearless rules engine, series planner and stage sheets | [idea.md](idea.md), live app |

## Architecture

```mermaid
flowchart LR
    subgraph Licensed [GRID starter data, stays outside the repo]
        G[Series, games, draft actions,\nplayers, macro positions]
    end
    subgraph Pipeline [Python 3.13 + uv + DuckDB]
        I[ingest + validate] --> B[aggregates:\nteam, player, matchups,\nhow-to-win, macro]
        B --> T[train calibrated\nwin model]
        B --> E[policy-gated JSON exports]
        T --> E
    end
    subgraph Web [Static React SPA, no server]
        R[Fearless rules engine] --- W[win bar + band]
        R --- C[recommendations\nwith evidence + n]
        S[scout + self-scout] --- H[how-to-win cards]
        P[series planner +\nprint sheets] --- M[macro maps]
    end
    G --> I
    E --> Web
    J[Junie builds features] -.-> Pipeline
    J -.-> Web
    Q[Qodana CI gate] -.-> Web
    Q -.-> Pipeline
```

Only aggregates and model parameters cross the data-policy boundary into `web/public/data`
(6.9 MB of JSON, allowlisted and checked by tests). Raw GRID files, extracts and databases never enter
the repo. State lives in browser storage with JSON export and import, so a coach's prep survives
flaky venue Wi-Fi and cannot break during judging.

## What a coach does with it

Screenshots of every step: [demo/screenshots](demo/screenshots).

1. **Scout the opponent.** Ban and pick heat by side, game number and patch window, first-pick
   priorities, player comfort pools, flex splits and Fearless shifts, every stat with its n.
2. **Draft with a copilot.** The full Bo3/Bo5 Fearless simulator with series lockouts and pool warnings;
   a calibrated win bar with an uncertainty band after every action; top-5 recommendations scored from
   opponent propensity (window-filtered, shrunk toward the team's base rate), comfort hit, series denial
   value, model win delta with opponent best-response, counter risk, our comfort and flex value. Every
   score line carries its evidence and sample size, and weights are coach-adjustable presets.
3. **Exploit Fearless itself.** How-to-win cards like "LYON pick Azir in 35% of game 1s (8/23); their
   game-2 win rate with Azir unavailable is 25% (2/8) versus 63% (5/8) when they re-pick their G1 core",
   computed from disjoint cohorts with Wilson intervals.
4. **Plan the series.** Branching G1-G5 plans with per-path lockout inheritance, pools projection,
   notes, JSON round-trip and a print-ready coaching sheet; a real C9 vs LYON series is replayable
   move by move.
5. **Read the map.** Opponent jungler pathing density from GRID positions (24x24 grid, first 240s),
   start-side splits, first-objective rates and timing histograms, filtered by jungler and champion.

## Sponsors in detail

### Junie (JetBrains CLI agent)

Every feature, test and fix in this repo was written by headless Junie runs from task prompts with
acceptance tests. The conductor (Qwen Code) planned the tasks, reviewed every diff, ran the suites
and committed. Large tasks were chunked into surgical prompts with explicit file scope and reading
budgets, which turned an agent that looped on exploration into 1-9 minute reliable executions. A
milestone review run produced 23 findings, from overlapping how-to-win cohorts to target-ban
look-ahead; all 23 were fixed and re-verified with regression tests. Junie also read the domain
contract in `.junie/rules/` on every run, which is how the Fearless engine stayed correct while the
app grew. The full audit trail, including failures and the model switch, is in
[docs/junie-log.md](docs/junie-log.md).

### JetBrains AI

Junie ran on **gemini-4-neon** with high effort on the owner's JetBrains AI credits. When the balance
ran out mid-build, the owner's standing fallback switched every later run to Fireworks Nexus (zero
retention) and the build never stopped: the entire review-fix wave, planner, macro maps and hardening
shipped on the fallback. Every run's calls, tokens and cost are itemized in
[docs/air-usage.md](docs/air-usage.md), captured from Junie's per-run usage logs; Air CLI is installed
on the VM for gateway-level metering.

### PyCharm and its MCP server

PyCharm 2026.3.1 ran on the build VM with the repo open and the uv Python 3.13 interpreter
configured. Agents called it through its built-in MCP server for `lint_files`, `reformat_file` and
`get_file_problems` on changed files during tasks, plus terminal runs of pytest inside the IDE; the
inspection profile is committed under `.idea/`. The IDE session is captured in the demo footage, and
the MCP call log with timestamps is in [docs/jetbrains.md](docs/jetbrains.md).

### WebStorm (headless inspections)

WebStorm's headless `inspect.sh` ran over `web/` as part of build-task acceptance, with `format.sh`
for formatting. Its first findings were fixed at stage 0 (a workflow schema collision and a doc
grammar nit), and the web scaffold task applied headless inspect fixes as part of its acceptance
([docs/junie-log.md](docs/junie-log.md), T3). Setup notes:
[docs/jetbrains.md](docs/jetbrains.md).

### Qodana

Every push to main runs a Qodana scan (`qodana.recommended` profile plus the Python community
linter) in GitHub Actions as a quality gate; every milestone push is green. Config:
[qodana.yaml](qodana.yaml), workflow: [.github/workflows/qodana-scan.yml](.github/workflows/qodana-scan.yml).

### GRID licensed data

The licensed starter pack lives outside the repository and is read only by the pipeline
(`STL_DATA_DIR`). Ingestion streams 745 series without decompression and validates 1,697 games
across 44 teams and 282 players, confirms the Fearless draft order and lockout semantics from the
data itself, and derives recency-weighted aggregates per patch window, side and game-number bucket.
The export step enforces the allowlist in [docs/data-policy.md](docs/data-policy.md) with negative
tests, so no raw game data can ship to the web app. Statistics keep their sample sizes everywhere;
low-sample habits are badged, never hidden. Methodology: [docs/methodology.md](docs/methodology.md).

### Cloud9 coaching workflow

The product is shaped around what a head coach actually checks. The scout answers the two named
questions first (what do they ban, what do they pick first) and splits every answer by game number,
because Fearless makes game 3 a different draft than game 1. The engine models the exact 2026
format, including the first-selection rule confirmed from the data (red side drafts first in 141 of
212 LCS 2026 games). Denial value decays across the games that remain, the planner inherits lockouts
per win/lose branch, and the print sheet is what goes to the stage. Every recommendation carries its
evidence and n, because a professional coach will check it.

## Running it

The web app is fully static:

```bash
cd web && pnpm install && pnpm dev      # or: pnpm build && pnpm preview
```

Judging checks: `pnpm -C web lint`, `pnpm -C web test` (Vitest, 162 tests), `pnpm -C web test:e2e`
(Playwright, includes the five-beat demo story against real exported data). The pipeline is
reproducible for anyone with the GRID license: `cd pipeline && uv run draftroom ingest && uv run
draftroom build && uv run draftroom train && uv run draftroom export`, tests via `uv run pytest`.

## License

AGPL-3.0. "Draft Room" name and logo are project trademarks of the team; champion icons are (c) Riot
Games, served with a text-badge fallback, and this project isn't endorsed by Riot Games. Match data
by GRID under the hackathon license, shipped only as aggregates.