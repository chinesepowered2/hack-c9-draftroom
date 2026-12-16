# Self-review against the five judging criteria

Scored 1-10 as the judges would, with the evidence for each score and what was improved in response.
Scores are the conductor's honest assessment at submission time, not a prediction of the judges'.

## Technological Implementation: 9/10

Evidence: a reproducible uv-managed pipeline (745 series streamed without decompression, 77 pytest
tests, incremental rebuilds), recency-weighted aggregates with sample discipline, a calibrated win
model validated time-split against an Elo baseline with browser parity fixtures, a policy-gated
export layer with negative tests, a strict-TS rules engine that confirms the 2026 first-selection
rule from the data, and 162 Vitest + 31 Playwright tests including the five-beat demo story on real
exported data. Qodana green on every milestone push. Measured: 146 KB gzip JS, first interactive
draft view in about 0.6s locally.
Why not 10: the win model gives up a little accuracy to calibration versus Elo-only, opponent
best-response is a two-reply approximation, and the macro sample is one split for some teams.
Improved during the build: fixed the propensity denominator bug found in live review (regression
tested), rebuilt the win bar on the real selector, single-pass index for per-render cost.

## Design: 8/10

Evidence: keyboard-first drafting (search, arrows, Enter, R-cycle), shape+label side coding
everywhere including the score strip, visible focus rings, no horizontal overflow at 1920x1080 or
1366x768 (spec-tested), loading/empty/error states with retry, offline text-badge fallback, print
stylesheet for stage sheets, low-sample badges instead of hidden data.
Why not 8.5+: dense panels favor a 1080p coaching monitor over laptops; no formal usability test
with a coach; the champion grid could virtualize for very low-end machines.
Improved during the build: score-strip shapes, focus outline restoration, shared DataStateCard,
viewport regression spec.

## Potential Impact: 9/10

Evidence: answers the two named coach questions with real numbers, models the exact Fearless format
C9 must prep for (including per-path lockouts in a branching planner), and the how-to-win analysis is
the kind of insight a prep sheet actually carries (LYON's G2 win rate 25% without Azir vs 63% with
their G1 core, disjoint cohorts, Wilson CIs). Static offline app fits stage and travel constraints;
JSON export/import fits team workflows without accounts or servers.
Why not 10: one region-year of data per opponent limits some splits; recommendations are
decision support, not a validated edge; adoption would need a coach trial.

## Quality of the Idea: 9/10

Evidence: Fearless changes the draft from a per-game optimization to a series-resource problem, and
the product leans into that everywhere: denial value decays across remaining games, thin-pool
pressure, per-path lockout inheritance, exploitation cards from disjoint cohorts. The category fit
is direct (Cloud9 coaching workflow + JetBrains-built + GRID data) rather than decorative.
Why not 10: the core scouting concept exists in commercial tools; the novelty is the Fearless-native
modeling and evidence discipline, which is an extension of known ideas done rigorously.

## Presentation: 8/10 (final score set after the video ships)

Evidence: judge-first README (pitch, sponsor table, section per tool, Mermaid diagram), Devpost copy,
methodology with measured numbers, auditable junie-log and air-usage ledgers, a demo script whose
spoken numbers are verified against the exports, IDE footage, and the shipped vertical AI-workflow
video (release v1.0.0, ElevenLabs narration, transcription-verified burned captions). The five-beat
demo narration is already recorded; the video and six 1920x1080 screenshots attach on deployment.
Why not 9-10 yet: the video and screenshots depend on the owner's deployment; until they are attached
and the README links resolve, presentation is incomplete. This is the weakest criterion right now,
so it gets the remaining effort: finalize media, verify captions by transcription, wire the release
and live URLs, re-check every README claim.

## Weakest-first plan (standing instruction)

1. Presentation: deployment handoff is with the owner (needs-user 5); on URL arrival, record, caption,
   verify, release, link. No other criterion is blocked.
2. Design: any judge-visible nit found during recording gets fixed before recording.
3. Everything else is above its bar and evidence-backed.