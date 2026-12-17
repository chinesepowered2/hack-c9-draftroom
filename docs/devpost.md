# Devpost submission copy (Category 2: Cloud9 x JetBrains)

## Elevator pitch

Draft Room is a Fearless Draft prep platform for Cloud9's League of Legends coaches. It turns 1,697
licensed GRID pro games into an opponent scout, a full Fearless draft simulator with a calibrated win
bar, evidence-backed ban and pick recommendations, how-to-win cards that exploit the lockout rules, a
branching series planner with printable stage sheets, and jungler macro maps. It is a static app with
no server and no runtime keys: it loads once, works offline, and every statistic carries its sample
size, so a head coach can check every claim against the data.

## Which JetBrains tools, and what each did

- **Junie (CLI agent):** wrote every feature, test and fix in the repository from conductor-written
  prompts with acceptance tests. 30+ headless runs on gemini-4-neon (JetBrains AI), then the Fireworks
  Nexus fallback after credits ran out, each run logged with files changed, tests and token usage in
  docs/junie-log.md and docs/air-usage.md. A Junie milestone review produced 23 findings; all were
  fixed and re-verified.
- **JetBrains AI / Air:** metered every run; the committed ledger records per-task calls, tokens and
  cost, including the model switch.
- **PyCharm + MCP server:** agents drove IDE inspections (`lint_files`, `get_file_problems`) and
  formatting (`reformat_file`) mid-task through the MCP server; IDE footage is in the demo video.
- **Qodana:** static-analysis gate in GitHub Actions on every push to main; all milestones green.

## GRID data

The licensed starter pack stays outside the repo; only allowlisted aggregates and model parameters
are exported (policy-tested, 6.9 MB JSON). The pipeline validates the data, confirms the Fearless
draft order and lockout rules from the games themselves, and derives recency-weighted stats by patch
window, side and game-number bucket. One real C9 vs LYON series is included as an aggregate replay.

## Methodology highlights

- Win model: calibrated logistic regression over draft features with team Elo priors, validated
  time-split; full-draft log loss 0.622 vs 0.627 for the Elo baseline, accuracy 68.1%; mid-draft
  (prefix) accuracy 64.9%. The exact same model runs in the browser, with parity tests against Python.
- Recommendations: transparent weighted components (opponent propensity with patch-window filtering
  and shrinkage toward base rates, comfort hit, series denial value, win-model delta with opponent
  best-response, counter risk, our comfort, flex value). Every line shows evidence and n; low samples
  are badged, never hidden.
- How-to-win: disjoint game-2 cohorts (re-picked core vs unavailable vs left open) with Wilson
  intervals, so the lockout effect is not double-counted.

## Built with

Junie, JetBrains AI, PyCharm MCP, Qodana, GRID data, Python 3.13, uv, DuckDB, TypeScript (strict),
React, Vite, Vitest, Playwright, pnpm, GitHub Actions, AGPL-3.0.

## Try it / test it

- App: [hack-c9-draftroom.vercel.app](https://hack-c9-draftroom.vercel.app). Works offline after first load.
- Videos: product demo on [YouTube](https://www.youtube.com/watch?v=K3ocMAJHWxg)
  ([mp4](https://github.com/chinesepowered2/hack-c9-draftroom/releases/download/v1.0.0/video.mp4)),
  AI workflow on [YouTube](https://www.youtube.com/watch?v=r7pGId8bt-E).
- Judges' checks: `pnpm -C web lint`, `pnpm -C web test` (162 unit tests), `pnpm -C web test:e2e`
  (Playwright demo story on real exported data). Pipeline: `uv run pytest` in `pipeline/` (77 tests),
  rebuild with `uv run draftroom ingest|build|train|export` given the GRID license.