# Build log (newest first)

## 2026-12-17 01:45 UTC, README rewritten judge-first

- Per the owner's README brief (also idea.md deliverable 2): four-sentence problem/solution pitch,
  measured-results strip, sponsor summary table, a detail section per sponsor tool (WebStorm and
  Cloud9 promoted from table-only rows to full sections), architecture diagram kept. Caveats moved
  out per idea.md: the Qodana environment-failure note lives in the stage logs, not the pitch.
  Every claim re-checked against junie-log, air-usage and the jetbrains evidence page; the WebStorm
  section states exactly the stage-0 and T3 inspect runs that are logged.

## 2026-12-17 01:30 UTC, demo on YouTube, visibility plan corrected, claim audit

- Owner uploaded the demo video: https://www.youtube.com/watch?v=K3ocMAJHWxg. Wired next to the
  live app and the AI workflow link in README, AI_SHOWCASE.md and docs/devpost.md; needs-user 5
  closed out, script and self-review references updated.
- needs-user 7 corrected per owner: hackathon rules require a public repo, so the owner flips it
  public at submission time; private until then, judges need no collaborator access.
- Claim audit for judge-facing docs: the one --review run did use Anthropic models internally
  (disclosed in docs/air-usage.md and the R2 entry in docs/junie-log.md). Scoped the per-run
  "No Anthropic" lines in junie-log to "in this run", qualified the model-rule statements in
  docs/jetbrains.md and the stage-0 entry below with the disclosed exception, and corrected the
  needs-user fallback wording. No blanket no-Anthropic claim remains; the disclosures stay.

## 2026-12-17 01:05 UTC, deployed and media complete

- Owner deployed to https://hack-c9-draftroom.vercel.app (from 1d198ce) and uploaded the AI workflow
  video to YouTube. Repo stays private by owner decision (needs-user 7 updated).
- Product demo recorded against the live site with Playwright video capture at 1920x1080, an injected
  cursor overlay for readable pointer moves, six beat contexts driven by the e2e testid cookbook.
  Assembled to 2:31 (target 2:45, cap 3:00): per-beat pacing to the pre-recorded Jessica narration,
  ASS captions from the TTS character alignment, IDE clip + live-URL endcard. Transcription check:
  92.8% word match, all diffs proper nouns; spoken numbers verified against the rendered pixels
  (Vi 70.2% 2/3 scout rows, Azir 35% 8/23 / 25% 2/8 / 63% 5/8 card, replay G3 lockout chips).
- Seven 1920x1080 screenshots committed to demo/screenshots and uploaded with video.mp4 and the
  1280x720 thumbnail to release v1.0.0. Live and video URLs wired into README, AI_SHOWCASE and
  Devpost copy. Self-review Presentation finalized at 9/10.

## 2026-12-16 06:55 UTC, final stage pushed (1f2308a, c7f7d46); first media shipped

- Both Qodana runs green on the final pushes. App feature-complete; deployment handoff with the
  owner (needs-user 5).
- Vertical ai-workflow.mp4 produced end to end on the VM: 54.6s, 1080x1920, six designed segments
  (crew, Nexus fallback, denominator bug story, discipline, shipped numbers), IDE footage embedded,
  ElevenLabs Jessica narration synthesized per segment with character timestamps, burned-in ASS
  captions from the same alignment. Verified by transcribing the final mp4 (faster-whisper base.en,
  91% word match; every diff a proper-noun spelling). Hosted on release v1.0.0.
- All seven demo-beat narration tracks pre-recorded (104s of VO) so the 2:45 product video can be
  assembled against the deployed site immediately after the URL arrives.

## 2026-12-16 06:40 UTC, final stage: whole-diff review and hardening

- Three file-scoped Junie reviewers plus a conductor review of the recommendation core covered the
  full uncommitted diff. 20 findings total, all fixed in six chunked runs (g1-g3, h1-h3), each
  re-running the full gate; conductor line-reviewed every fix diff.
- What changed for judges: the macro board line now tells the truth about whose stat it is (team
  objective tendency vs the specific jungler-champion slice, each with its own n); the print sheet
  shows unambiguous path headings and per-game Fearless lockout lists; imported plans are validated
  by replaying them through the real draft engine, so an edited or corrupted JSON cannot smuggle
  wrong lockouts or scores; anything with no sample renders 'no games in window' or 'n/a' instead
  of a fabricated 0%, and ambiguous jungle paths say so instead of inventing a direction.
- A11y: arrow-key tab navigation, focus-trapped weights dialog with Escape restore, visible
  disabled-branch reasons, per-stat low-sample badges.
- Gate at landing: 162 Vitest + 31 Playwright + 77 pytest green, lint and build clean.

## 2026-12-16 06:10 UTC, final stage: demo story, polish, measured performance

- Five-beat demo story landed as 7 Playwright tests (plus persistence and offline): scout numbers
  asserted to the exact rendered values, recommendations with evidence, real-series G3 lockouts and
  a blocked sandbox re-pick, Azir exploitation card, Bo5 planner with lose-branch lockouts, print
  sheet and JSON round-trip. The one-shot attempt burned its step budget; re-chunked into three
  runs with a selector cookbook, all clean (8m44s total).
- Polish: meta + favicon, shape-coded score badges, focus outline fix, shared loading/error card
  with retry, viewport overflow spec at both target resolutions (10 checks green).
- Measured on this VM at 1920x1080 against the static preview: first interactive paint of the draft
  view (win bar visible) in 523-694ms across 3 cold contexts, about 935 KB transferred; JS bundle
  146.3 KB gzip (budget 400 KB), data directory 6.7 MB loaded lazily per view.
- Full suite: 148 Vitest + 31 Playwright green; final read-only Junie review runs on the frozen diff
  before the final push.

## 2026-12-16 05:43 UTC, milestone 4: the coach-facing product (debd35f)

- Wave 2 shipped in six Nexus chunks: recommendation engine + panel, how-to-win cards, series planner,
  macro panel. Conductor browser pass over all four surfaces, 139 unit tests + 14 e2e green at landing.
- Quality loop that mattered: the live recs panel showed one-game "100% habits" on top. Three chunks
  fixed it: patch-window filtering + K=5 shrinkage (c4), a single-pass propensity index that cut e2e
  wall time from 25s to 14s (c5), and the real root cause, denominators built from champion-involved
  slices instead of team games (c6, found by reading the pipeline SQL after the first fix still looked
  wrong in the browser). Regression tests reproduce each bug. Top bans now match the scout's pools.
- Methodology section 7 written from the shipped formulas; air-usage ledger refreshed with every
  Neon and Nexus segment; README and Devpost copy written judge-first.

## 2026-12-16 04:45 UTC, review fixes milestone (e1725ca)

- All 23 Junie review findings fixed across pipeline and web in 10 surgical Nexus chunks after two
  oversized attempts looped without edits (the chunking lesson, see AI_SHOWCASE.md). Retrain gates:
  metrics essentially unchanged (full-draft log loss 0.6224 before and after), as expected for
  rule fixes; target-ban rows 2,314 to 748 after removing look-ahead duplicates.
- The win bar became real: selectWinProbability + shared model artifacts in the browser, verified
  live pre-draft (C9 38.5%, band 34.3..41.8%). Qodana green.

## 2026-12-16 03:45 UTC, credits exhausted, Nexus fallback

- JetBrains AI balance ran out mid-R2a. Standing instruction applied: every later run on
  custom:nexus (Fireworks, zero retention), JUNIE_API_KEY unset for those runs. Cost reporting for
  Nexus is token-only in Junie's logs; the Fireworks dashboard holds spend (needs-user note).
- b2 hit its 150-step cap at the reporting step only; all edits verified present by diff and suites.

## 2026-12-16 03:37 UTC, milestone 3: win model, replay, scout (281295b)

- Calibrated logistic win model, time-split validation, Elo baseline comparison, browser parity
  fixtures; first-selection handling and real-series replay (3000378); opponent scout with the two
  judge questions answered from data. Junie --review run audited the milestone-2 diff (23 findings,
  resolved in the next milestone).

## 2026-12-16 03:10 UTC, milestone 2: aggregates, exports, web engine (c9d3494)

- Recency-weighted aggregates per window/side/bucket, Data Dragon pinning with text-badge fallback,
  policy-gated exports with negative tests, the 20-action Fearless engine and keyboard-first board.
- Qodana's first run failed on a read-only uv cache path in CI; root-caused and fixed in c7900d1
  (UV_CACHE_DIR to a writable tmp), green since.

## 2026-12-16 02:10 UTC, milestone 1: pipeline core (Junie T1)

- Junie (gemini-4-neon, effort high) built pipeline/: 745/745 LoL series streamed into DuckDB in 298.5s,
  0 decode errors; 728 valid series, 1,697 valid games, 33,916 draft actions. Incremental re-run: 0.06s.
  Conductor re-ran all 9 tests and the build report; green.
- **Rules verdict: global hard fearless everywhere 2025-2026.** Zero same-team and zero cross-team pick
  reuse in 9,690 late-game picks. LCS 2026: 74 series, 1,370 late picks, zero reuse.
- **2026 First Selection rule found in the data:** LCS 2026 red side drafts first in 141/212 games
  (LEC 2026 mixed: 134 blue / 98 red). Engine contract updated with per-game firstSelection config.
- Demo opponent: **LYON** is Cloud9 Kia's most frequent 2026 LCS opponent (7 series, 22 games;
  C9 total 27 valid series). Longest head-to-heads are 4-game playoff series (2885358, 3000372, 3000378).
  A true Bo5 exists vs FlyQuest (2953533, Split 2 Playoffs, 5 games).
- WebStorm GUI requires license activation (owner step, needs-user item 3); headless inspect.sh and
  format.sh confirmed working without a license. PyCharm runs (free tier) with MCP server enabled;
  footage of Junie in the IDE terminal recorded to demo/footage/ (git-ignored).
- Air login URL captured and handed to the owner in docs/needs-user.md (callback trick documented).

## 2026-12-16, stage 0 (in progress)

- VM: Ubuntu 24.04, 4 vCPU, 16 GB RAM, 57 GB free disk. Node v24.22.3, git 2.56.1, gh 2.106.1
  (logged in as chinesepowered2). System Python was 3.12.3; installed CPython 3.13.16 via uv 0.13.4.
- Repo checkout: `/workspace/hack-c9-draftroom` (this VM's workspace root is `/workspace`, so `~/c9` is a
  symlink to it; the GRID data repo sits next to the repo at `/workspace/stl-hackathon-2026-grid-starter`).
- Keys written to `.env` (mode 600), `git check-ignore .env` passes. Keys are never printed or committed.
- Junie CLI 26.12.2 (4327.4) installed to `~/.local/bin`. `junie list-models` with the owner key lists
  **gemini-4-neon** (Gemini 4 Neon, efforts low to xhigh, default medium). Full output saved at
  `docs/list-models-stage0.json`. Model rule: gemini-4-neon only, no Anthropic, no mix.* presets.
  One disclosed exception happened later: Junie's built-in `--review` reviewer ignored `--model`
  during the milestone-2 review and used claude-sonnet-5-5 / claude-haiku-5-5 internally ($1.89;
  itemized in docs/air-usage.md, R2 entry in docs/junie-log.md). All build runs stayed on Neon,
  then the Nexus fallback; later reviews ran as normal prompted tasks.
- Every Junie run passes `--share-anonymous-statistics=false` (GRID license: opt out of input retention
  and training wherever the tool allows).
- Nexus fallback profile committed at `.junie/models/nexus.json` with `${FIREWORKS_API_KEY}` reference.
- Git identity: repo config sets `chinesepowered <22500229+chinesepowered@users.noreply.github.com>` per
  idea.md section 7. The VM harness enforces the linked account (`chinesepowered2`) for commits and adds a
  Co-authored-by trailer at the wrapper level; noted in `docs/needs-user.md`.
- Air CLI installed. `air login` needs a browser approval; status tracked in `docs/needs-user.md`.
- PyCharm 2026.3.1, WebStorm 2026.3.1, DataGrip 2026.3.1 downloading to `~/ide/`. Xvfb, ffmpeg, zstd installed.
- GRID data repo cloned (sparse: `lol`, `meta`, plus root docs), 716 MB. README.md and AGENTS.md read in full.
  745 LoL series, 1,741 games; LCS 2026 = Split 1 (21), Split 2 (36), Split 3 (11), Promotion (7).
  Caveats recorded: series 2885343 has two sessions (session 1 real), 18 LoL series invalid, join on team ID.