# AI usage (newest first)

Air CLI login is pending the owner's browser approval, so `air limit` quota numbers are not available yet.
Until then, JetBrains AI usage is tracked from Junie's own llmUsage records (per-run costs below).
Once Air is connected, `air limit` and `air gateway log` metadata will be recorded here after each milestone.

## Junie usage so far (from run JSON llmUsage, JetBrains AI credits)

| When (UTC) | Task | Primary model | Calls | In tokens | Out tokens | Cost |
|---|---|---|---:|---:|---:|---:|
| 2026-12-16 03:20 | R2 review (--review) | internal reviewer, see note | 13 + 97 | 141,857 | 37,844 | $2.870 |
| 2026-12-16 03:07 | T3b data integration | gemini-4-neon (high) | 38 | 1,106,375 | 81,872 | $5.323 |
| 2026-12-16 02:34 | T2 aggregates + exports | gemini-4-neon (high) | 36 | 432,259 | 122,287 | $4.223 |
| 2026-12-16 02:26 | T3 web engine + board | gemini-4-neon (high) | 42 | 458,992 | 95,796 | $3.741 |
| 2026-12-16 02:08 | T1 pipeline core | gemini-4-neon (high) | 32 | 404,838 | 74,250 | $2.917 |
| 2026-12-16 01:47 | Neon smoke | gemini-4-neon | 1 | 14,546 | 179 | $0.046 |

Helpers: gpt-6-luna and gemini-3.5-flash-lite (small change-summary calls), cents per run, included above.
Nexus fallback smoke ran on Fireworks (no JetBrains credits), usage not captured (run cut during verify).

**Review-mode note:** Junie's `--review` runs a built-in reviewer agent that ignores `--model` and used
claude-sonnet-5-5 / claude-haiku-5-5 internally ($1.89 of the R2 row) despite the run being launched with
`--model gemini-4-neon`; there is no override flag. All build tasks and all later reviews run on
gemini-4-neon only (later reviews as normal tasks with a reviewer prompt, not `--review`).

Cumulative JetBrains AI spend through milestone 2 + review: **$19.12**.