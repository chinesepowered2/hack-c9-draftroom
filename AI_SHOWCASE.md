# AI showcase: how Draft Room was built by agents

This file is the audit trail for the bonus "AI workflow" prize: who did what, with which models,
and where a judge can verify every claim.

## Division of labor

- **Conductor (Qwen Code):** read the brief and the GRID data docs, planned the task graph, wrote
  every prompt with acceptance tests, reviewed every diff line by line, ran all suites (pytest,
  Vitest, Playwright, Qodana), inspected the live UI in a browser after each milestone, and committed
  and pushed. It never wrote feature code itself.
- **Junie (JetBrains CLI agent):** wrote all pipeline logic, web logic, UI and tests from those
  prompts, headless, one task per run, no git rights.

## Model discipline

- Primary: gemini-4-neon with high effort on JetBrains AI credits.
- At 03:45 UTC the balance ran out mid-task ("Insufficient account balance"). The owner's standing
  instruction switched every later run to the Fireworks Nexus fallback (`--model custom:nexus`),
  which Junie reports as "auto". All runs use `--share-anonymous-statistics=false`.
- One caveat we disclose rather than hide: Junie's built-in `--review` mode runs an internal reviewer
  that ignores `--model` and used claude-sonnet-5-5 / claude-haiku-5-5 for the milestone-2 review
  ($1.89 of that run). Later reviews run as normal tasks with reviewer prompts, honoring the
  no-Anthropic rule.

## What the agents learned to do better

1. **Chunking beats mega-prompts.** Two large multi-fix tasks looped on exploration (400 steps, zero
   edits). Splitting the same work into surgical chunks with explicit files, reading budgets and a
   150-step cap produced 1-9 minute clean runs, every time.
2. **Reviews catch real domain bugs.** The milestone-2 review found overlapping how-to-win cohorts,
   target-ban look-ahead and shallow export-policy checks. All 23 findings were fixed with regression
   tests, and the retrain left model metrics essentially unchanged, which is exactly what a rule fix
   should do.
3. **The conductor's browser pass catches what tests miss.** A live inspection of the recommendations
   panel exposed a denominator bug (champion-involved games vs team games) that unit tests had baked
   in as fixtures. The fix ships with a regression test that reproduces the exact inflation.

## Where to verify

- docs/junie-log.md: every run, newest first, with outcome, tests and usage.
- docs/air-usage.md: per-run calls, tokens, cost, and the fallback accounting.
- docs/build-log.md: the engineering narrative including failures.
- git history: one commit per reviewed milestone; commit messages state what shipped.
- demo/footage: IDE + terminal capture of the agents working (git-ignored, linked from the release).

## Vertical workflow video

`ai-workflow.mp4` (45-60s, linked from the GitHub release) walks the loop: prompt with acceptance
tests, Junie run, conductor diff review, suite run, browser check, push.