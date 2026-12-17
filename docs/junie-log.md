# Junie run log (newest first)

Every headless Junie run is logged here: date, task, model, session, files changed, tests, outcome, usage.
Prompt texts and per-prompt token and cost logs live in `~/.junie/logs/log-prompt-*.log` on the VM;
run JSON (sessionId, result, changes, llmUsage) is captured per run in `~/.capy/work/runs/`.

## 2026-12-16 06:36 UTC - h1/h2/h3 hardening wave on Nexus - PASS (6m53s total)

- h1 (planner import hardening, 3m21s): parsePlanObject now rebuilds the root via createPlan and
  replays every node's actions through the SAME deriveChildState + serializeSeries path the app
  uses to build and export branches (extracted from rebuildChild, math untouched), comparing
  canonical strings; tampered lockouts, wrong scores, branches after a decided series, illegal
  actions, duplicate node ids, wrong team placements and pool mismatches are all rejected with
  friendly errors. Storage keeps the first plan per id and save replaces every match exactly once.
  Self-exported plans still round-trip: demo-story beat 5 and planner e2e green. Conductor
  line-reviewed the diff: validation reuses, not duplicates, the branch math.
- h2 (howto honesty, 1m26s): non-finite percents and CI bounds render 'n/a' (the old NaN test was
  re-pinned from '0%' to 'n/a', a deliberate honesty change, documented); summary says 'No ban
  priority from this pattern.' on flat or negative G2 lift; copied card text includes the overall
  context line; per-stat LOW SAMPLE badges on the open and overall context stats.
- h3 (macro zero-sample, 2m06s): zero-denominator shares/rates are now typed null and render
  'no games in window'/'n/a' (1..4 samples stay numeric and badged); timing histograms render the
  empty state instead of zero bars; modalPathArrows has an explicit deterministic mode
  top/bot/tie/unknown, draws no directional arrows on tie or unknown and shows 'path ambiguous
  (n=...)'. Conductor checked the rewritten selector tests: zero-sample cases now assert null plus
  low-sample retention, nothing was weakened.
- llmUsage (h1+h2+h3, Nexus): 145 calls, 354,770 in / 57,858 out. $0 reported (Fireworks-billed).

## 2026-12-16 06:27 UTC - f1b review PASS (8 findings); g1/g2/g3 fix wave green

- f1b (planner + howto + macro core, read-once reviewer) delivered 2 high (imported plans accepted
  without re-deriving child states, so tampered lockouts/scores could load; howto non-finite rates
  render as 0% via formatIntegerPercent), 4 medium (duplicate node ids / team placement / pool
  mismatch unchecked; modalPathArrows hides ties and unknown starts; macro zero-denominator rates
  collapse to 0; summary always recommends a ban even on flat or negative lift), 2 low (duplicate
  stored plan ids; card badge and copied text omit some displayed cohorts). Clean verdicts on branch
  depth caps, disjoint howto cohorts, macro n/window plumbing. Hardening chunked as h1/h2/h3.
- f1a (recommend core) failed twice more on provider errors (malformed tool arguments, internal
  issue-build failure). Conductor substituted his own line-by-line review of its scope: players.ts
  ('other' bucket skipped, deterministic roster order, unassigned roles excluded, pooled rows summed
  only as numerators) and weights.ts (values match README and methodology exactly); components.ts
  and recommend.ts were already line-reviewed during c4/c5/c6 with browser verification of outputs.
  No further reviewer retry; coverage disclosed here.
- g1 (MacroPanel): opponentSide now compares team ids on both sides (bug made the side always red);
  formatPercent returns 'n/a' for non-finite; board line rewritten honest: "{team} first objective,
  all games: grubs first X% (n=..., {window})" plus an optional "; {jungler} on {champ}: starts top
  Y% (n=...)" clause only when that jungler-champion slice exists; split shares visible, not
  tooltip-only. macro.spec.ts re-pinned to the new label (documented deliberate copy change).
- g2 (print): depth-first path headings 'Game 3 (W, L)' with series score remove same-number
  ambiguity; per-game 'Unavailable (Fearless)' lists via lockoutReason (G1 'None yet'); pool
  warnings render n/a instead of a fabricated n=0 and carry LOW SAMPLE tags; minComfort is now a
  prop (default 3); NodeEditor shows disabled-branch reasons inline with aria-describedby.
- g3 (RecsPanel a11y): roving tabindex with Arrow/Home/End on the tablist, weights popover focus
  trap + aria-modal + Escape restores focus, evidence wording now "our win probability before Y%,
  after X% (N readings)". draft.spec.ts extended with an ArrowRight assertion.
- Each g chunk re-ran the full gate: pnpm lint + 148 Vitest + build + 31 Playwright green.
- llmUsage (f1 step-limit + f1a failures + f1b + f1c + g1-g3, Nexus): 459 calls, 828,600 in /
  187,936 out. Junie reports $0 on Nexus (Fireworks-billed).

## 2026-12-16 06:19 UTC - final review wave on Nexus: f1 step-limit, f1c PASS with 12 findings

- f1 (whole-diff reviewer) looped re-reading one test file and hit the cap with no result; re-split
  into three file-scoped reviewers. f1a/f1b first attempts died on provider errors ("malformed
  arguments for submit", internal issue-build failure), retried in the fix wave.
- f1c (view wiring + honesty) delivered: 2 high (MacroPanel opponentSide compares team id to display
  name so the side is always red; print sheet lacks per-game Fearless lockout context), 4 medium
  (formatPercent fabricates 0% for non-finite; board line pairs team-wide objective stats with a
  jungler-champion label and triggers on any action; print path sections ambiguous between same-
  numbered games; print pool warnings fabricate n=0 and lack low-sample tags), 6 low (tab arrow-key
  pattern, weights popover focus management, evidence 'our win prob' ownership wording, tooltip-only
  split values, disabled-branch Reason only in title, hardcoded print minComfort).
- Conductor verified the high macro side bug directly in the source before accepting it. All 12
  findings accepted; fixes chunked as g1 (MacroPanel + honest board line + spec), g2 (print sheet
  completeness + NodeEditor reasons), g3 (RecsPanel a11y + wording). Style gates, side coding, state
  handling and HowToCard honesty reported clean.

## 2026-12-16 06:06 UTC - e1a/e1b/e1c demo-story spec on Nexus - PASS (8m44s total)

- Three chunks with the testid cookbook worked: e1a (1m28s) scout + howto + offline beats with exact
  rendered values (Vi 70.2% weighted / 2 of 3, Cassiopeia 63.5% / 2 of 3, n=3; Azir 8/23, 2/8, 5/8
  with Wilson CIs); e1b (4m48s) draft beat (6 actions click + keyboard, win band change + delta,
  5 scored recs, evidence with n= and window, apply-to-slot, opponent-thinking) and fearless beat
  (replay 3000378 G3 lockout counts > 0, sandbox G2 Vi blocked: aria-disabled, forced click changes
  nothing) plus planner persistence across reload; e1c (2m28s) Bo5 plan, 20-action G1, lose branch
  with 'Played G1 by C9' lockout tag, notes autosave, print sheet under print media, JSON export and
  re-import with normalized tree equality (conductor verified import replaces the same plan id, so
  the comparison is not vacuous).
- One conductor lint fix: the print stub `() => {}` violated no-empty-function; now `() => undefined`.
- Full suite green: pnpm lint + 148 Vitest + build + 31 Playwright (demo story 7, viewport 10,
  drafts/scout/howto/macro/planner 14) in 26.1s.

## 2026-12-16 05:53 UTC - e2 polish sweep on Nexus - PASS (4m24s); e1 demo-story attempt - STEP LIMIT

- e1 (five-beat demo story in one chunk) burned its 150 steps on convention-reading and produced no
  spec. Re-chunked into e1a/e1b/e1c with a conductor-harvested testid cookbook and pre-derived
  expected numbers so each chunk reads at most two files. Lesson re-confirmed: even test-writing
  needs surgical scope on the fallback model.
- e2 landed clean: meta description + og + inline SVG shield favicon (shape-coded sides), SideBadge
  in the series score strip (was color-only), removed an outline:none on replay buttons, shared
  DataStateCard with loading + error + Retry gating the whole app, viewport overflow spec for all
  five views at 1920x1080 and 1366x768 (10 checks, all pass, no overflow found). Gates: no em dashes,
  no TODO/lorem in UI copy. Perf: single JS chunk 146.3 KB gzip (budget 400 KB), index.html fetch
  median about 1ms locally. Full suite green: 148 Vitest + 24 Playwright.

## 2026-12-16 05:41 UTC - c6 denominator semantics fix on Nexus - PASS (3m54s)

- Deeper defect behind the same symptom, found by reading the pipeline SQL: teamChamp rows carry the
  TEAM's slice games on every champion row, but only for slices where the champion was involved.
  Summing one champion's rows therefore undercounted the denominator (a 1-of-1 habit that was really
  1-of-30). c6 rebuilds slice totals from unique (team, patch, side, bucket) keys, sums them per bucket
  and per side, uses champion rows only as numerators, and makes opponentPriority delegate to the
  index (one math path). Empty buckets now shrink toward the side prior instead of returning it raw.
- Regression test reproduces the exact bug (3 patches, champion in 1). 148/148 tests green.
  Conductor browser check: top bans now Rumble/Ryze/Gnar with priors 0.35/0.32/0.32 over n=3 red-side
  games in 2026-S3, consistent with the scout and how-to-win pools. Coach-defensible.

## 2026-12-16 05:36 UTC - c5 propensity index on Nexus - PASS (1m07s)

- Perf: buildPropensityIndex makes one pass over teamChamp instead of a full scan per champion
  (about 9M row visits per render before). opponentPriority kept for tests, index parity test added.
  Full e2e wall time dropped from 25.2s to 13.9s; the load-dependent macro e2e flake disappeared.

## 2026-12-16 05:33 UTC - c4 recommendation quality fix on Nexus - PASS (2m18s)

- Conductor browser review caught a ranking defect: top ban suggestion rested on a one-game slice
  ("raw 1 of 1, n=1") summed across ALL patch windows while the scout filters to the current window.
- Fix in core/recommend only: opponentPriority now window-filtered (default = scout's latest window
  with data via selectScoutFilterOptions) and shrunk toward the team's overall same-side rate with
  K=5 weighted games; no-side-data scores 0; empty bucket falls back to the prior; evidence line shows
  raw counts, window and prior with n. RecommendInput.patchWindow override added; opponentMostLikely
  uses the same path. 6 new tests, 145/145 green, lint clean. README formula updated to match.

## 2026-12-16 05:27 UTC - Wave 2 features on Nexus, 6 chunks (c1,c2,c3,d1,d2,d3) - PASS (39m total)

- c1 (9m24s): core/recommend module: 8 evidence-carrying components, presets, deterministic ranking,
  opponent-most-likely, formula README, unit tests. c2 (7m59s): RecsPanel + Pools wired into the draft
  view, click-to-apply, R cycle + Enter apply, opponent-thinking line, weights popover, e2e.
- c3 (4m52s): core/howto view-model + How-to-win view: exploitation cards sorted by G1 rate x positive
  G2 lift, role filters, Wilson CIs, copy card, e2e. Uses the corrected disjoint cohorts from R2a.
- d1 (3m36s): core/planner tree: win/lose branches, lockout inheritance along paths, serialization,
  storage, tests. d2 (7m31s): planner view: plan list, node editor, pools projection, print sheet,
  JSON export/import, e2e. d3 (5m33s): core/macro selectors + MacroPanel: SVG 24x24 jungler density
  map, modal path arrows, start-side split, objective distribution and timing, e2e.
- Conductor verification: pnpm lint + 139/139 Vitest (13 files) + build + 14/14 Playwright green.
  Browser pass over all four surfaces confirmed live behavior (scout-driven windows, LYON how-to-win
  cards with CIs, Bo3 plan creation with pools projection and branch placeholders, Inspired macro map
  with n=12 red-side Xin Zhao paths, first objective n=94). Qodana green on e1725ca meanwhile.

## 2026-12-16 04:45 UTC - R2b on Nexus, chunked (b2, b1, b3, b4) - PASS

- Model: custom:nexus, chunked surgical prompts, sequential runner. b2 hit the 150-step limit at its
  final reporting step but ALL its edits had landed (verified: g2Open*/overallG1* parsers, DataRole
  'unassigned', patchWindowRank comparator, manifest tolerance, re-pinned integration counts).
- b1: win bar bridge rewritten to the real selectWinProbability + loader (glob hack removed); live
  artifact test; e2e asserts a percentage after picks. Verified live by conductor: pre-draft C9 38.5%
  (band 34.3..41.8%) vs LYON 61.5%, delta chip and band render, C9-perspective flip intact.
- b3: team variant lockouts keyed by team id with side-swap support, ban-of-locked semantics aligned,
  remainingPool explicit side; store initData rebuild only on empty events, variant + redo preserved,
  mid-draft pool reconciliation; setMinComfort non-finite guard.
- b4: pick slots B1../R1.. + inferred role when filled; picker ul/li + aria-disabled + activedescendant;
  skip link without hash change + aria-current nav; pools rows show n + window + low-sample badge, Warn
  control on both panels; focus handling on reset; shortcut guards; --text-muted contrast fix + test.
- Conductor verification: pnpm lint + 85/85 Vitest + build + 8/8 e2e green; browser pass confirms the
  fixes visually. Combined review-fix milestone pushed as e1725ca with the pipeline half.

## 2026-12-16 04:21 UTC - R2a on Nexus, chunked (probe + a2..a6) - PASS

- Nexus behavior finding: large multi-fix tasks loop on exploration (attempt 2 burned 400 steps / 746
  auto calls with zero edits); tightly-scoped surgical prompts execute cleanly in 1-3 minutes each.
  All remaining work is chunked accordingly, each run reviewed by the conductor.
- Model: custom:nexus (Fireworks Nexus Auto, zero retention, JUNIE_API_KEY unset). Junie reports model
  "auto" with $0 cost (Fireworks-billed, not JetBrains credits). Sessions in ~/.capy/work/runs/*.json.
- probe (session-261216-040729-1jhi): how_to_win disjoint cohorts + null-winner skip + honest renames
  (g2Open*, overallG1*). Conductor verified the diff line by line. pytest 40.
- a2: prune merge games/rwGames + conservation test; stale demo delete; decay null-date 0.25; manifest
  'unknown' coerced to global with rulesFindings note. a3: deep policy validators (columnar widths,
  cell bounds, demo 20-action key allowlist, extended key blacklist) + negative tests. a4: target bans
  single attribution, prior-games-only comfort (>= 3 games), own-game phase-1 status; target_bans rows
  2,314 -> 748. a5: role fallback one-to-one + corridor split; pass-2 swap only on tag ties; spatial
  tie-breaks. a6: game-wide first objective only, null averages, rule-consistent synthetic fixtures.
- Conductor verification: pytest 77/77 (was 39), full build + train + export rerun green, gates passed.
  Retrained metrics essentially unchanged: full draft LogLoss 0.62242 (was 0.62250), slope 1.1483;
  methodology table refreshed. Export total 6,906,208 bytes (6.59 MB). LYON how-to-win eyeball: Xin Zhao
  G1 42% (8/19), G2 after pick 6/8 vs unavail 8/13 vs open 4/9; cohorts sum correctly per game.
- All 23 review findings are now addressed except the web half (b1..b4 running).

## 2026-12-16 03:45 UTC - R2a attempt 1 on Neon - BLOCKED (credits exhausted)

- Session `session-261216-033738-llot`. Junie explored the cited files (18 Neon calls, 190,601 in /
  39,945 out, $1.4090 + $0.012 helpers) and then failed: "Insufficient account balance. All tokens in
  your account have been spent." No file edits were made (verified: working tree clean except conductor
  docs). Cumulative JetBrains spend ~$28.5.
- Per the owner's standing instruction (Nexus fallback when JetBrains credits run out), R2a was resumed
  on `custom:nexus` (Fireworks, zero retention, JUNIE_API_KEY unset) with `--session-id ... --resume`.
  Nexus run logged separately when it lands. needs-user item 0 records the top-up option.

## 2026-12-16 03:34 UTC - T4: win probability model - PASS (verify at wave end)

- Model: gemini-4-neon, effort high. Session `session-261216-030936-1sek`. $4.4199 Neon
  (52 calls, 347,209 in / 128,233 out) + $0.034 helpers. No Anthropic in this run.
- Delivered: `draftroom train` (chronological decayed Elo K=24 half-life 180d with pre-game rating storage,
  champion strength k=20, player comfort k=8 half-life 120d, DD composition tags, role matchup edge k=10,
  fearless comfort context, 80/20 TIME split, inner-slice C selection C=0.03, B=24 bootstrap L2 logistic
  ensemble with per-member Platt calibration, sanity gates), model.json 20.4 KB + elo/champ_strength/
  matchups exports (total 6.88 MB, policy tests extended), pure TS browser winmodel with 12-case parity
  < 1e-6 and < 2ms inference, feature-detecting loader, selectWinProbability selector.
- Reported holdout (339 games, 2026-02-17..2026-10-13): full draft Acc 0.6814, LogLoss 0.6225, Brier 0.2151,
  ECE 0.0618, CalSlope 1.1471; 5-pick prefix LogLoss 0.6347; Elo-only baseline Acc 0.6932, LogLoss 0.6271.
  Honest read: Elo dominates; draft features add a small logloss gain, accuracy slightly below baseline.
  Methodology must say exactly this. Gates passed (logloss < 0.68, slope in range).
- pytest 39 passed; web tests 72 passed per report; PyCharm MCP lint + reformat used.

## 2026-12-16 03:27 UTC - T5a: first selection + win bar wiring + real replay - PASS (verify at wave end)

- Model: gemini-4-neon, effort high. Session `session-261216-030949-kmyl`. $3.5117 Neon
  (41 calls, 417,324 in / 86,247 out) + $0.0209 helpers. No Anthropic in this run.
- Delivered: per-game firstSelection in the engine (red-first order table, setGameFirstSelection,
  canChangeFirstSelection, inheritance into new games, old saves default blue), segmented Blue/Red control
  locked after action 1, series strip with first-selection labels, C9-perspective win bar with band +
  signed delta chip + feature-detected model bridge, Replay mode for demo series 3000378 (prev/next/auto
  1.5s, Space/arrows, real winners, per-game side swap, cumulative lockouts, sandbox restore).
- Reported: lint clean, 63 Vitest green (100% rules branch coverage held), build green, 6/6 draft e2e.
- Resolves review R2 finding 2 (firstSelection contract gap).

## 2026-12-16 03:26 UTC - T6: opponent scout + self-scout - PASS (verify at wave end)

- Model: gemini-4-neon, effort high. Session `session-261216-030949-1893`. $4.0332 Neon
  (35 calls, 563,032 in / 103,104 out) + $0.0278 helpers. No Anthropic in this run.
- Delivered: pure selectors in core/scout (slice-dedup ban patterns, phase-2 target bans, first-pick
  priority, shrunk comfort pools, flex distributions, fearless shift movers + Bo5 pool-depth curves,
  two judge summary cards), shared UI atoms (StatBadge, RecencyIndicator, WilsonBar SVG, RoleBadge),
  ScoutView with self-scout toggle and patch/event/side/bucket filters, aria-sort tables, low-sample
  badges, mounted #scout and #self-scout tabs only in App.tsx.
- Reported: lint green, 63/63 Vitest (scout 96.7% stmts / 85.0% branches), 8/8 Playwright incl. LYON and
  C9 self-scout on live data with zero console errors. Conductor re-verification happens when the whole
  wave lands (parallel tasks share the tree; final acceptance is mine).

## 2026-12-16 03:20 UTC - Review R2: Junie --review on milestone 2 diff - CHANGES REQUESTED (triaged)

- First `--review` run (idea.md requirement), on the frozen diff c7900d1..c9d3494 (code only, exports and
  lockfile excluded), session in `~/.capy/work/runs/review2.json`.
- **Model disclosure:** `--review` runs Junie's internal reviewer, which ignores `--model` for the review
  agent: usage shows claude-sonnet-5-5 (70 calls, $1.8861) + claude-haiku-5-5 (27 calls, $0.0051) alongside
  gemini-4-neon (13 calls, $0.9431) and helpers ($0.0353). Total $2.8696. `--model` only sets the primary
  agent ("Model to use for the primary agent" in --help) and there is no reviewer-model flag or setting.
  This was Junie's built-in choice, not a conductor selection; the owner's no-Anthropic rule means later
  reviews run as normal Junie tasks on gemini-4-neon with a reviewer prompt instead of `--review`.
- Verdict: strictness clean (zero assertions, zero em dashes), Wilson/decay math sound, engine order and
  undo/redo correct, columnar contract matches. 23 findings: 4 high, 12 medium, 7 low.
- Conductor verification: I re-read the code for the two central highs and both are real:
  how_to_win G2 cohorts overlap (after_pick games counted inside unavail; null winner counted as loss),
  and prune merge drops the games/rwGames accumulators (dormant this export, wrong when pruning fires).
- Disposition: firstSelection high is already being built by T5a. Two fix tasks staged (R2a pipeline:
  findings 1,3,4,5,6,9,16,17,18,19,20,23; R2b web: 7,8,9,10,11,12,13,14,15,21,22), launched after the
  T4/T5a/T6 wave lands to avoid concurrent edits to the same files. Lows are cheap and included.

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
- No Anthropic models in this run. No git commit by Junie (conductor commits after review).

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
  18,758 in / 3,477 out, $0.019. Total $2.936. No Anthropic model in this run.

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
  2,193 in / 109 out, $0.0003. No Anthropic model in this run. Total $0.0466.