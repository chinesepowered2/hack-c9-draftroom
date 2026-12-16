# Junie run log (newest first)

Every headless Junie run is logged here: date, task, model, session, files changed, tests, outcome, usage.
Prompt texts and per-prompt token and cost logs live in `~/.junie/logs/log-prompt-*.log` on the VM;
run JSON (sessionId, result, changes, llmUsage) is captured per run in `~/.capy/work/runs/`.

## 2026-12-16 03:07 UTC - T3b: live-data integration fix - PASS

- Found during my integration check: the app rendered the dev fixture even with real exports present.
  `parseManifest` and every dataset parser in `web/src/core/data.ts` (written by T3 before the export
  format existed) did not match `pipeline/src/draftroom/export.py` output (columnar team_champ/player_champ,
  wrapped macro/fearless files, different manifest keys). My two task prompts pinned file names but not
  field-level schemas: conductor contract gap, fixed forward.
- Model: gemini-4-neon, effort high. Session `session-261216-025213-hp1t`.
- Delivered: parsers/types rewritten to the real format (export.py authoritative), columnar tables kept
  columnar with typed accessors, `PIPELINE_ROLE_MAP` boundary mapper, discriminated live/fixture result with
  per-file diagnostics, green LIVE GRID DATA chip with degraded tooltip, real teams in the selector
  (C9 Kia 47351, default opponent LYON 54198), fixture regenerated on the same schema, integration test
  pinning exact counts (44 teams, 156 champions, 282 players, 29,434 + 13,176 columnar rows, 344 how-to-win,
  demo series 3000378 with 4 x 20 actions). PyCharm MCP: search_file, search_text, reformat_file, lint_files.
- Verified by me: lint + 36/36 Vitest (100% rules coverage held) + build + 4/4 Playwright green; browser
  check at 1920x1080 shows LIVE chip, both real rosters (Thanatos/Blaber/Loki/Tactical/Vulcan vs
  Dhokla/Inspired/Saint/Berserker/Isles), real comfort pools, 156 legal champions, zero console errors.
- llmUsage: gemini-4-neon 38 calls, 1,106,375 in + 5,024,049 cache in / 81,872 out, $5.3008;
  helper gpt-6-luna 101 calls $0.0183; flash-lite 2 calls ~$0.004. Total ~$5.32.

## 2026-12-16 02:34 UTC - T2: aggregates + Data Dragon + exports - PASS

- Model: gemini-4-neon, effort high. Session `session-261216-020952-173r` (resumed after the 02:14 SIGTERM).
- Delivered: role inference from early positions (16,970 roster rows, 99.61% assigned, 5.16% lane swaps),
  team/player champion stats with 120d half-life decay, flex, fearless shift + pool depth, first-pick
  priority, target bans, how-to-win (Wilson 95% CIs), jungler path grids (24x24, 1,251 player-champion
  entries), objectives, model_games (1,697). Data Dragon 16.24.1: 156/156 champions matched (100%).
  Export: 14 allowlisted JSON files, 7,116,333 bytes total (6.79 MB < 8 MB cap), no pruning needed.
  Demo series 3000378 (C9 Kia vs LYON, Split 3 Playoffs, 4 games, all red first selection) documented in
  docs/data-policy-demo.md. PyCharm MCP lint_files + reformat_file used (formatter bugs repaired).
- Verified by me: pytest 30/30 green (incl. export policy + repo data guard), export rerun reproducible
  byte-count, role spot-check 19/19 known pros correct incl. support vs ADC (Vulcan/Busio/Winsome support,
  Zven/Berserker/Massu bot, Blaber/Inspired jungle, Loki/Jojopyun mid, Thanatos/Bwipo top).
- llmUsage: gemini-4-neon 36 calls, 432,259 in + 7,085,373 cache in / 122,287 out, $4.1939;
  helper gpt-6-luna 119 calls $0.0253; gemini-3.5-flash-lite 2 calls $0.0039. Total $4.2231.

## 2026-12-16 02:26 UTC - T3: web scaffold + rules engine + draft board - PASS

- Model: gemini-4-neon, effort high. Session `session-261216-020213-4tfv` (resumed after the 02:14 SIGTERM).
- Delivered: Vite 7 + React 19 strict TS SPA, pure Fearless engine (20-action pro order, none/team/global
  variants, Bo1 forced none, bans never consume, undo/redo across games, JSON serialization), typed data
  loader with fixture fallback, Zustand store, full accessible board (shape+label side badges, keyboard
  search, pool panels, icon fallback), WebStorm headless inspect fixes applied.
- Verified by me: `pnpm -C web lint && test:coverage && build && test:e2e` green; 19 Vitest tests; 100%
  statements/branches/functions/lines on core/rules; 2 Playwright specs pass (full draft, exact 10 global
  lockouts in G2, undo/redo, keyboard-only); bundle 85.5 KB gzip JS; zero `as`/any; zero em dashes.
- llmUsage: gemini-4-neon 42 calls, 458,992 in + 6,008,574 cache in / 95,796 out, $3.7152;
  helper gpt-6-luna 146 calls $0.0224; gemini-3.5-flash-lite 2 calls $0.0037. Total $3.7413.
- No Anthropic models. No git commit by Junie (conductor commits after review).

## 2026-12-16 02:14 UTC - Incident: T2 and T3 killed by session cleanup, resumed

- T2 (aggregates + Data Dragon + exports, session `session-261216-020952-173r`) and T3 (web scaffold +
  rules engine + board, session `session-261216-020213-4tfv`) both received SIGTERM (exit 143) at
  02:14:25, the same second an unrelated detached process (Air login driver) exited and its terminal
  session cleanup ran. The earlier Nexus smoke was cut the same way at 01:47:41.
- Cause: platform terminal-session cleanup on operation completion can kill processes sharing the
  session group. Not a Junie or model failure; all work on disk survived.
- Fix pattern (used for both resumes and all later runs): launch via `setsid -w` under a detached
  operation so each Junie run owns its process session; resume with `--session-id <id> --resume`.
- Both resumed at 02:17 UTC with "continue where you left off"; final results are logged per task below
  when they land.

## 2026-12-16 01:49 UTC - T1: pipeline core - PASS

- Task: uv project, GRID streaming ingest to DuckDB, event replay with `!` reversals, session handling,
  draft extraction, fearless variant detection, coverage report, pytest. Prompt: `t1-pipeline-core.md`.
- Command: `junie --trust-project --skip-update-check --model gemini-4-neon --effort high
  --output-format json --log-prompt-usage --share-anonymous-statistics=false "<task>"`
- Model: gemini-4-neon (JetBrains AI). Session: `session-261216-014934-w2sz`. Wall time ~18.5 min.
- Files: 18 created/changed, all under pipeline/ plus one .gitignore line.
- Outcome: all acceptance checks re-run and confirmed by the conductor: 9 pytest tests green;
  full ingest 745/745 series in 298.5s (728 valid series, 1,697 games, 33,916 draft actions,
  472,830 early positions, 0 decode errors); incremental re-run skips all in 0.06s; build prints
  fearless verdict **global** for LCS 2026 (0 reuse in 1,370 late picks) and all league-years,
  C9 Kia's most frequent 2026 LCS opponent **LYON** (7 series, 22 games). Found the 2026 First
  Selection rule in the data (red drafts first in 141/212 LCS 2026 games), engine contract updated.
- llmUsage: gemini-4-neon 32 calls, 404,838 in / 74,250 out, $2.917; helper gpt-6-luna 80 calls,
  18,758 in / 3,477 out, $0.019. Total $2.936. No Anthropic model.

## 2026-12-16 01:47 UTC - Nexus fallback smoke test - PASS (with note)

- Task: create `.nexus-smoke` containing `nexus-ok` (scratch file, deleted after verification).
- Command: `env -u JUNIE_API_KEY junie --trust-project --skip-update-check --model custom:nexus
  --output-format json --log-prompt-usage --share-anonymous-statistics=false "<task>"`
- Model: custom:nexus (Fireworks Nexus Auto, zero retention; no JetBrains credits, JUNIE_API_KEY unset).
- Outcome: authenticated against Fireworks, created the file correctly ("Authenticated successfully",
  "Created .nexus-smoke"). The run was cut short by an unrelated process cleanup during its verification
  step (exit 143), so no final JSON was captured; the deliverable itself was verified and removed.
- llmUsage: not captured (see note). No JetBrains model involved (key was unset).

## 2026-12-16 01:47 UTC - Neon smoke test - PASS

- Task: reply with exactly `neon-ok`, no file changes.
- Command: `junie --trust-project --skip-update-check --model gemini-4-neon --output-format json
  --log-prompt-usage --share-anonymous-statistics=false "<task>"`
- Model: gemini-4-neon. Session: `session-261216-014724-10ku`.
- Files changed: none (as asked). Result: `neon-ok`.
- llmUsage: gemini-4-neon 1 call, 14,546 in / 179 out, $0.0463; helper gpt-6-luna 4 calls,
  2,193 in / 109 out, $0.0003. No Anthropic model anywhere. Total $0.0466.