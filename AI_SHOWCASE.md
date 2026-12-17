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

## Product demo video

Watch on [YouTube](https://www.youtube.com/watch?v=K3ocMAJHWxg), or the source
[video.mp4](https://github.com/chinesepowered2/hack-c9-draftroom/releases/download/v1.0.0/video.mp4)
(2:31, 1920x1080, release v1.0.0). It is the five-beat coach story recorded against the deployed app:
scout, drafting with evidence-backed recommendations and the live win bar, Fearless lockouts in a
real series, the Azir how-to-win exploit, and the branching series planner with its stage sheet.
Same narration and transcription-verified caption pipeline as the workflow video.

## Vertical workflow video

Watch on [YouTube](https://www.youtube.com/watch?v=r7pGId8bt-E), or the source
[ai-workflow.mp4](https://github.com/chinesepowered2/hack-c9-draftroom/releases/download/v1.0.0/ai-workflow.mp4)
(54s, 1080x1920, release v1.0.0). It tells the build story: the Qwen Code conductor and Junie builder
crew, the credit-exhaustion fallback to Fireworks Nexus, the fake-100%-habit bug found in review and
fixed at the SQL root, and the final gate (162 unit + 31 e2e + 77 pipeline tests, Qodana green).
Narration is ElevenLabs Jessica; captions are burned in and verified by transcribing the final mp4
(faster-whisper, 91% word match, all diffs proper-noun spellings). The IDE clip inside it is the
git-ignored demo/footage capture.