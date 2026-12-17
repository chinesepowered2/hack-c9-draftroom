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

## Presentation: 9/10 (final)

Evidence: judge-first README (pitch, live URL and video links at the top, sponsor table, section per
tool, Mermaid diagram), Devpost copy, methodology with measured numbers, auditable junie-log and
air-usage ledgers. Shipped media, all recorded against the deployed site
(hack-c9-draftroom.vercel.app): the 2:31 five-beat product demo and the 54s vertical
AI-workflow story (both on YouTube and release v1.0.0), both with ElevenLabs Jessica narration and burned-in captions
verified by transcribing the final mp4s (92.8% and 91% word match, every diff a proper-noun
spelling); spoken numbers checked against the pixels (Vi 70.2% 2/3, Azir 35% 8/23, 25% 2/8, 63%
5/8); seven 1920x1080 screenshots in demo/screenshots and on release v1.0.0, plus a 1280x720
thumbnail.
Why not 10: repo and release links resolve for judges only after the owner flips the repo public
at submission time (hackathon rule); it stays private until then.

## Weakest-first plan (standing instruction)

1. Presentation was the weakest criterion and received the final effort: media shipped, captions
   transcription-verified, live and video URLs wired into README, AI_SHOWCASE and Devpost copy.
2. Design: no judge-visible nit surfaced during recording; print layout re-checked at paper width.
3. Everything else is above its bar and evidence-backed. Remaining owner steps live in
   docs/needs-user.md (optional JetBrains logins, repo visibility flip at submission).