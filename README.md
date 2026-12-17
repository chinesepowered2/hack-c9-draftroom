# Draft Room: Fearless Draft prep for Cloud9

**Live app: [hack-c9-draftroom.vercel.app](https://hack-c9-draftroom.vercel.app)**
**Demo video (2:31): [YouTube](https://www.youtube.com/watch?v=K3ocMAJHWxg)** ([mp4](https://github.com/chinesepowered2/hack-c9-draftroom/releases/download/v1.0.0/video.mp4)) ·
**AI workflow video (54s): [YouTube](https://www.youtube.com/watch?v=r7pGId8bt-E)** ([mp4](https://github.com/chinesepowered2/hack-c9-draftroom/releases/download/v1.0.0/ai-workflow.mp4))

Cloud9's coaches now prepare for Fearless Draft, where every champion picked in a series is locked out
of the games that follow, and the old prep tools do not model it. Draft Room turns 1,697 licensed pro
games from GRID into a scouting and drafting copilot: it answers what the opponent bans and picks and
how that changes by game number, simulates the full 20-action Fearless draft with live win probability,
and recommends every ban and pick with the evidence and sample size attached. How-to-win cards, a
branching series planner with printable coaching sheets and jungler macro maps round out the prep
workflow, all in a static app that works offline on a coach's laptop.

| Sponsor / tool | What it did here | Evidence |
|---|---|---|
| Junie (JetBrains CLI agent) | Wrote every feature and test from conductor-written task prompts, 30+ headless runs | [docs/junie-log.md](docs/junie-log.md), prompts and run JSONs cited per run |
| JetBrains AI / Air | Powered Junie on gemini-4-neon, later Fireworks Nexus; every run metered | [docs/air-usage.md](docs/air-usage.md) per-run token and cost ledger |
| PyCharm + MCP server | IDE inspections, formatting and problem checks invoked by agents mid-task | [docs/jetbrains.md](docs/jetbrains.md), IDE footage in the demo |
| Qodana | Static analysis gate on every push to main, green on all milestones | GitHub Actions runs, [docs/jetbrains.md](docs/jetbrains.md) |
| GRID licensed data | 1,697 pro games 2025-2026, draft actions, players, macro positions | [docs/data-policy.md](docs/data-policy.md), [docs/methodology.md](docs/methodology.md) |
| Cloud9 coaching workflow | Fearless rules engine, scout questions, series planner and stage sheets | [idea.md](idea.md), live app |

## How it fits together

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
the repo. The app has no server, no database, no runtime keys and no analytics: state lives in browser
storage with JSON export and import, so it cannot break during judging.

## What a coach does with it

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

## JetBrains tooling in detail

### Junie

Every feature, test and fix in this repo was written by headless Junie runs from task prompts with
acceptance tests, on gemini-4-neon with high effort while JetBrains AI credits lasted, then on the
Fireworks Nexus fallback under the owner's standing instruction. The conductor (Qwen Code) planned the
tasks, reviewed every diff, ran the suites and committed. Large tasks were chunked into surgical
prompts with explicit file scope and reading budgets, which turned an agent that looped on exploration
into 2-9 minute reliable executions. A milestone review run produced 23 findings; all 23 were fixed
and re-verified. The full audit trail, including failures and the model switch, is in
[docs/junie-log.md](docs/junie-log.md).

### JetBrains AI and Air

Usage was metered from the first run: per-task calls, tokens and cost in
[docs/air-usage.md](docs/air-usage.md), including the credit-exhaustion switch to the Fireworks
fallback and the exact token counts of every Nexus chunk.

### PyCharm and the MCP server

Agents called the running PyCharm through its MCP server for `lint_files`, `reformat_file` and
`get_file_problems` on changed files during tasks, and the IDE session is captured in the demo footage.
Setup and usage notes: [docs/jetbrains.md](docs/jetbrains.md).

### Qodana

Every push to main runs Qodana scan in GitHub Actions as a quality gate; all milestone pushes are green
(the one environment failure, a uv cache permission issue, was root-caused and fixed in c7900d1).

## GRID data

The licensed starter pack lives outside the repository and is read only by the pipeline
(`STL_DATA_DIR`). Ingestion validates 1,697 games across 44 teams and 282 players, confirms the
Fearless draft order and lockout semantics from the data itself, and derives recency-weighted
aggregates per patch window, side and game-number bucket. The export step enforces the allowlist in
[docs/data-policy.md](docs/data-policy.md) with negative tests, so no raw game data can ship to the
web app. Statistics keep their sample sizes everywhere; low-sample habits are badged, never hidden.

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