# Junie run log (newest first)

Every headless Junie run is logged here: date, task, model, session, files changed, tests, outcome, usage.
Prompt texts and per-prompt token and cost logs live in `~/.junie/logs/log-prompt-*.log` on the VM;
run JSON (sessionId, result, changes, llmUsage) is captured per run in `~/.capy/work/runs/`.

## 2026-12-16 01:49 UTC - T1: pipeline core (running)

- Task: uv project, GRID streaming ingest to DuckDB, event replay with `!` reversals, session handling,
  draft extraction, fearless variant detection, coverage report, pytest. Prompt: `t1-pipeline-core.md`.
- Command: `junie --trust-project --skip-update-check --model gemini-4-neon --effort high
  --output-format json --log-prompt-usage --share-anonymous-statistics=false "<task>"`
- Model: gemini-4-neon (JetBrains AI). Session and usage appended when the run finishes.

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