# AI usage (newest first)

Air CLI login is pending the owner's browser approval, so `air limit` quota numbers are not available yet.
Until then, JetBrains AI usage is tracked from Junie's own llmUsage records (per-run costs below).
Once Air is connected, `air limit` and `air gateway log` metadata will be recorded here after each milestone.

## Junie usage so far (from run JSON llmUsage, JetBrains AI credits)

| When (UTC) | Task | Primary model | Calls | In tokens | Out tokens | Cost |
|---|---|---|---:|---:|---:|---:|
| 2026-12-16 06:29-06:36 | Hardening wave h1-h3 (planner import, howto honesty, macro zero-sample) | Fireworks Nexus auto | 145 | 354,770 | 57,858 | not reported, Fireworks-billed |
| 2026-12-16 06:19-06:27 | Final review wave f1/f1a/f1b/f1c + fix chunks g1-g3 | Fireworks Nexus auto | 459 | 828,600 | 187,936 | not reported, Fireworks-billed |
| 2026-12-16 05:43-06:04 | T8: demo story + polish, e1 (step-limit retry), e2, e1a-e1c | Fireworks Nexus auto | 649 | 1,192,948 | 181,589 | not reported, Fireworks-billed |
| 2026-12-16 04:47-05:41 | Wave 2 features + quality fixes, 9 chunks (c1-c6, d1-d3) | Fireworks Nexus auto | 1,193 | 3,037,993 | 493,254 | not reported, Fireworks-billed |
| 2026-12-16 04:21 | R2a pipeline fixes, probe + a2-a6, 6 chunks | Fireworks Nexus auto | 330 | 806,490 | 152,164 | not reported, Fireworks-billed |
| 2026-12-16 03:50-04:20 | R2b web fixes b1-b4 + one oversized R2a retry | Fireworks Nexus auto | 1,663 | 3,476,073 | 338,584 | not reported, Fireworks-billed |
| 2026-12-16 03:45 | R2a attempt, cut by credit exhaustion | gemini-4-neon | 18 | 190,601 | 39,945 | $1.420 |
| 2026-12-16 03:41 | T6 macro extraction + exports | gemini-4-neon (high) | 35 | 563,032 | 103,104 | $4.059 |
| 2026-12-16 03:37 | T5a scout + self-scout | gemini-4-neon (high) | 41 | 417,324 | 86,247 | $3.531 |
| 2026-12-16 03:31 | T4 how-to-win + target bans + macro pipeline | gemini-4-neon (high) | 52 | 347,209 | 128,233 | $4.452 |
| 2026-12-16 03:20 | R2 review (--review) | internal reviewer, see note | 13 + 97 | 141,857 | 37,844 | $2.870 |
| 2026-12-16 03:07 | T3b data integration | gemini-4-neon (high) | 38 | 1,106,375 | 81,872 | $5.323 |
| 2026-12-16 02:34 | T2 aggregates + exports | gemini-4-neon (high) | 36 | 432,259 | 122,287 | $4.223 |
| 2026-12-16 02:26 | T3 web engine + board | gemini-4-neon (high) | 42 | 458,992 | 95,796 | $3.741 |
| 2026-12-16 02:08 | T1 pipeline core | gemini-4-neon (high) | 32 | 404,838 | 74,250 | $2.917 |
| 2026-12-16 01:47 | Neon smoke | gemini-4-neon | 1 | 14,546 | 179 | $0.046 |

Helpers: gpt-6-luna and gemini-3.5-flash-lite (small change-summary calls), cents per run, included above.

**Narration (ElevenLabs, separate quota):** 2,583 characters synthesized across the two videos
(13 segments, voice Jessica, model eleven_multilingual_v2, with-timestamps endpoint for caption
alignment). Transcription verification runs faster-whisper base.en locally on the VM, no API cost.

**Credit exhaustion:** JetBrains AI balance ran out at about 03:45 UTC during R2a ("Insufficient account
balance"). Per the owner's standing instruction, every run since then uses the Nexus fallback
(`--model custom:nexus`, Fireworks, model reported as "auto", zero-retention endpoint). Junie reports
$0.00 for those runs because they bill to the Fireworks key, not JetBrains AI; token counts above are
from Junie's own logs, actual Fireworks spend is visible only in the owner's Fireworks dashboard.
In tokens exclude cache-read tokens (roughly 10x larger, counted separately by Junie).

**Review-mode note:** Junie's `--review` runs a built-in reviewer agent that ignores `--model` and used
claude-sonnet-5-5 / claude-haiku-5-5 internally ($1.89 of the R2 row) despite the run being launched with
`--model gemini-4-neon`; there is no override flag. All build tasks and all later reviews run on
gemini-4-neon only (later reviews as normal tasks with a reviewer prompt, not `--review`).

Cumulative JetBrains AI spend through milestone 2 + review: **$19.12**.