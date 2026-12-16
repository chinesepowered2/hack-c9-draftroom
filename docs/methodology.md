# Draft Room methodology

How every number in Draft Room is computed, and how it was validated. Written for the host's methodology
requirement and for a professional coach who wants to check the work.

## 1. Data and coverage

Source: the official GRID hackathon feed (cloud9esports/stl-hackathon-2026-grid-starter), League of Legends
only. The pipeline streams every series file (zstd JSON Lines) without decompressing to disk and derives
compact tables in a local, git-ignored DuckDB. Only aggregates and model parameters ship to the web app
(`docs/data-policy.md`).

Ingested: **745 series, 728 valid series, 1,697 valid games** across LCK, LEC, LTA North, LTA South,
LTA Cross-Conference (2025) and LCS, LEC (2026), 33,916 draft actions. Invalid sessions and series are
excluded using GRID's `session_valid` flag (the LCS file 2885343 has two feed sessions; only session 1 is
real). Cloud9 is tracked by team ID 47351 (name Cloud9 Kia), never by name.

League-years used for opponent scouting default to the opponent's own league and the most recent splits,
with patch-window filters in the UI.

## 2. Fearless rules, confirmed from the data

We did not assume the Fearless variant. For every series with two or more games we counted, for each pick
in game 2 or later, whether that champion had already been picked earlier in the same series by the same
team or by the opposing team:

| League | Year | Series | Late-game picks | Same-team reuse | Cross-team reuse | Verdict |
|---|---|---:|---:|---:|---:|---|
| LCK | 2025 | 201 | 3,330 | 0 | 0 | global |
| LEC | 2025 | 94 | 1,560 | 0 | 0 | global |
| LTA North | 2025 | 56 | 1,030 | 0 | 0 | global |
| LTA South | 2025 | 56 | 1,080 | 0 | 0 | global |
| LTA Cross-Conference | 2025 | 13 | 270 | 0 | 0 | global |
| LCS | 2026 | 74 | 1,370 | 0 | 0 | global |
| LEC | 2026 | 62 | 1,050 | 0 | 0 | global |

**Conclusion: 2026 LCS (Cloud9's league) uses global hard Fearless: a champion picked by either team is
unavailable to both teams for the rest of the series. Bans never consume champions.** Zero reuse in 9,690
late-game picks. The simulator defaults to this variant and exposes `team` and `none` variants as config.

### Draft order and 2026 First Selection

The observed 20-action order matches the classic pro order (six bans alternating, picks B-R-R-B-B-R, four
bans with the non-first side first, picks R-B-B-R relative to first selection). In 2026 the side with
first selection varies per game: LCS 2026 red side had first selection in **141 of 212 games**, LEC 2026
mixed 134 blue / 98 red (First Selection rule). Draft Room lets the coach set first selection per game;
side selection and first selection are separate choices.

## 3. Tendency statistics and sample-size discipline

- Counts are grouped by team or player, champion, patch window, side, and game-number bucket (G1, G2, G3+).
- **Recency weighting:** exponential decay with a 120-day half-life on game date, so a habit from last
  month outweighs one from last season. Both raw n and weighted rates are shown.
- **Minimum samples:** habits with n < 5 are badged "low sample" in every view, never hidden. Rates always
  ship with n and a Wilson 95% interval.
- **Comfort score** (per player, champion): games and win rate on the champion in the window, recency
  weighted, shrunk toward the player's overall performance so one lucky game never dominates.
- **Target bans:** phase-2 bans that land on one of the opposing player's top-5 comfort champions of the
  window; reported per player with n.
- **Fearless shift:** pick and ban distributions by game-number bucket, plus how each player's usable pool
  shrinks across a series given lockouts.
- **Flex:** the distribution of inferred roles per champion (see section 6 for role inference).

## 4. "How to win" cards

For each opponent champion with enough Game-1 history in Fearless series, we compute: their G1 pick rate
when the champion is available; their G2 win rate when they picked it in G1 versus when it was unavailable
in G2 (locked out or banned); each with n and Wilson 95% intervals. A card only recommends "ban early" when
the sample clears the minimum; otherwise it is labeled as a watch item. Cards are computed, never
hand-written.

## 5. Win probability model

(to be completed after the training milestone: features, time-based holdout, calibration, metrics,
uncertainty band, browser parity test)

## 6. Macro context extraction

**Role inference (validated).** GRID gives positions, not roles. For each player-game we classify
early-game snapshots (t = 60..150s, positions stored to 240s) into base/top/mid/bot/jungle corridors on the
15,000-unit Summoner's Rift square (documented thresholds in `pipeline/src/draftroom/aggregates.py`, e.g.
mid is |x - y| < 1600 within the mid-band, side lanes need a 6,500-unit diagonal offset so outer camps
never count as lane). Assignment: jungle first (jungle-time fraction >= 0.15 plus a movement bonus), then
mid (fraction >= 0.30), then top solo vs the bot duo by proximity pairing with a shared-lane bonus; a duo
paired top with the solo bot is flagged as a lane swap, not mis-assigned. ADC vs support inside the duo
uses Data Dragon champion tags (Marksman +, Support/Tank -) with roaming as tie-break, which fixes the
weak position-only signal between the two. Result on the full corpus: 16,970 player-games, 99.61%
assigned, 5.16% lane-swap team-games. Validation: all 19 spot-checked known pros resolve to their correct
primary role, including the hard support/ADC pairs (Vulcan, Busio, Winsome support; Zven, Berserker, Massu
bot; Blaber, Inspired jungle; Loki, Jojopyun mid; Thanatos, Bwipo top).

**Jungler first clear.** Jungle-role snapshots at t <= 240s are binned into a 24x24 density grid per
player + champion: 48,210 grid rows collapse to 1,251 export entries (cells with counts only, no event
data). Start side comes from the first out-of-base quadrant at t = 90..150s (y > x is top side for both
teams). The UI draws a schematic square from density only: no Riot map art is shipped or traced.

**Objectives and firsts.** Per team: first-objective choice counts (grubs/dragon/herald), take-time
histograms in 30s bins to 20:00, first-blood and first-tower rates and average times, and the lane-swap
rate from the role pass. Example (Rogue, 29 games): grubs first 17, dragon 12; first blood 48.3%
(14/29) at 311s average; first tower 41.4% (12/29) at 859s; lane swap 10.3% (3/29). Every rate ships with
its n; small samples like this are context, not predictions.

## 7. Recommendations

(to be completed after the recommendation milestone: scoring components, weights, counter-risk, denial
value across the remaining series, evidence attached to every line)

## 8. Honesty rules

Small data (about 1,700 games) means wide intervals for rare events. The UI shows uncertainty instead of
false precision, badges low samples, and never lets a recommendation appear without its evidence. The win
bar is a calibrated estimate with an uncertainty band, not a promise.