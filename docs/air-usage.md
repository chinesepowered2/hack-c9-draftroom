# AI usage (newest first)

Air CLI login is pending the owner's browser approval, so `air limit` quota numbers are not available yet.
Until then, JetBrains AI usage is tracked from Junie's own llmUsage records (per-run costs below).
Once Air is connected, `air limit` and `air gateway log` metadata will be recorded here after each milestone.

## Junie usage so far (from run JSON llmUsage, JetBrains AI credits)

| When (UTC) | Task | Primary model | Calls | In tokens | Out tokens | Cost |
|---|---|---|---:|---:|---:|---:|
| 2026-12-16 02:08 | T1 pipeline core | gemini-4-neon (high) | 32 | 404,838 | 74,250 | $2.917 |
| 2026-12-16 01:47 | Neon smoke | gemini-4-neon | 1 | 14,546 | 179 | $0.046 |

Helpers: gpt-6-luna (never Anthropic), $0.019 + $0.0003 across the runs above.
Nexus fallback smoke ran on Fireworks (no JetBrains credits), usage not captured (run cut during verify).

Running totals will be repeated here at each milestone. No Anthropic model has been used at any point.