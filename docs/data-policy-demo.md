# Demo Replay Series Record (Data Policy Allowlist)

Per `docs/data-policy.md`, `web/public/data/demo_series.json` may include the ordered 20-action pick/ban
draft record of at most one real series (at most 5 games) for interactive draft replay in the demo.

## Selected Series

- **Series ID:** `3000378`
- **Event:** LCS - Split 3 2026 (Playoffs, Bo5)
- **Date:** 2026-10-03
- **Teams:** LYON (`54198`) vs Cloud9 Kia (`47351`), final score 3-1 (4 games)
- **Patch:** `16.17`

## Justification

Cloud9 Kia's most frequent 2026 LCS opponent in the GRID corpus is **LYON** (7 series, 22 games across Splits
1, 2, and 3, verified by `uv run draftroom build` and stored in `rules_findings`). Series `3000378` is their
final LCS Split 3 2026 Playoffs Bo5 meeting (4 complete games on patch `16.17`, all with complete 20-action
drafts and 2026 first-selection rules where red selected first in every game). Replaying this 4-game Fearless
series directly supports the demo story: opponent scouting against LYON, Game 1 live draft simulation, and
Game 3/4 shrinking champion pools under Global Fearless rules.

## Exported Scope (Aggregate Draft Order Only)

`demo_series.json` contains only:
- series header (`seriesId`, `event`, `stage`, `format`, `startedAt`, team IDs/names, series score)
- per-game metadata (`gameNumber`, `patch`, `blueTeamId`/`Name`, `redTeamId`/`Name`, `winnerSide`,
  `firstSelectionSide` derived from `seq = 0`)
- ordered 20-action draft sequence per game (`seq`, `kind`, `side`, `championId`, `championName`)

No event envelopes, timestamps per event, positions, state snapshots, or `stateDelta` fields are exported.
This constraint is enforced automatically by `pipeline/tests/test_export_policy.py`.
