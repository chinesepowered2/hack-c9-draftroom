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

**Design.** A 27-feature L2 logistic ensemble trained in Python, run identically in the browser.
Features: pre-game time-decayed Elo difference (start 1500, K=24 per game, 180-day half-life, ratings
stored BEFORE each game so nothing leaks), first-selection side, shrunk champion strength difference
(k=20 toward 0.5, patch window with season fallback under 30 games), recency-weighted player comfort
(k=8, 120-day half-life), Data Dragon composition tags (tank/fighter/mage/marksman/assassin/support
counts, AP/AD proxy, engage presence), role-vs-role matchup edge (k=10, kept at n >= 3), and Fearless
context (game number, remaining top-8 comfort counts per team after lockouts). Training rows are every
pick prefix (1..10 picks) of each valid game; target is blue win.

**Evaluation (time split, no shuffle).** Train: 1,358 games, 2025-01-15..2026-02-16 (inner C-selection
slice: last 204 of those). Holdout: the newest 339 games, 2026-02-17..2026-10-13, never seen in training
or calibration. C chosen by inner log loss from {0.03, 0.1, 0.3, 1.0} -> 0.03. B=24 bootstrap members,
each Platt-calibrated on the inner slice; the UI point is the members' median, the band is p10..p90.

| Holdout (n=339) | Accuracy | Log loss | Brier | ECE | Cal. slope | Mean band width |
|---|---:|---:|---:|---:|---:|---:|
| Full draft, ensemble | 0.681 | 0.6224 | 0.2150 | 0.062 | 1.148 | 0.137 |
| 5-pick prefix | 0.649 | 0.6345 | 0.2210 | 0.088 | 1.120 | 0.132 |
| Elo-only baseline | 0.693 | 0.6271 | 0.2165 | 0.083 | 0.981 | n/a |

**Honest read.** On 1,697 pro games, team strength dominates: the Elo-only baseline is a strong model.
Draft features improve log loss (0.6271 -> 0.6224) and Brier slightly while giving up a little accuracy;
early-draft probabilities are rightly uncertain. The app therefore always shows the p10..p90 band next
to the point, and the delta chip reports the change caused by each action, not spurious precision.
Sanity gates on every train run: full-draft holdout log loss < 0.68, calibration slope in [0.7, 1.3],
no NaNs. `pipeline/.data/train-report.json` holds the full report; training is seeded and reproducible
(the conductor re-ran it and got identical metrics).

**Browser parity.** `web/src/core/winmodel/` rebuilds the exact feature vector (same order, same
shrinkage, no rounding until the final sigmoid); a 12-case fixture of real-derived feature vectors pins
Python vs TypeScript agreement to 1e-6, and inference for all 24 members runs in under 2ms.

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

The recommender ranks every legal action for the current turn and keeps the top five. It is a weighted
sum of transparent components, not a black box: every recommendation carries one evidence line per
component with its value, its sample size n and a low-sample badge below n=5. The full contract,
including the exact formulas, lives next to the code in `web/src/core/recommend/README.md`.

Components (weights for the Standard preset in parentheses):

- **Opponent priority** (ban 1.0, pick 0.4): the opponent's recency-weighted pick propensity on their
  side in the current game-number bucket, filtered to the current patch window (the same default window
  the scout uses). Small slices are shrunk toward the team's overall same-side rate for that champion
  with K=5 weighted games: `value = (rwPicks + 5 * prior) / (teamGames + 5)`, where teamGames is the
  opponent's total games in the bucket, not the games the champion appeared in. A champion the team
  never played on that side in the window scores 0 rather than an invented signal. The evidence line
  shows the raw counts against team games, the window, and the prior with its n, so a one-game habit
  can never masquerade as a strong tendency.
- **Comfort hit** (ban 1.2): sum of the opponent players' champion comfort shares (share of their
  recency-weighted games on that champion). Banning a champion that is one player's whole identity is
  worth more than banning a champion five players dabble in. Evidence lists the players and shares.
- **Denial value** (0.8): propensity times the fraction of series games still unplayed times a thin-pool
  factor `1 / (1 + remaining / 4)` on the most threatened opponent player's remaining Fearless pool.
  The same ban is worth more in game 1 than in game 5, and more when it empties an already-thin pool.
- **Win delta** (picks 2.0): the calibrated win model re-evaluated after the candidate pick. When the
  opponent picks next, their two most comfortable legal replies are each simulated and the results
  averaged, an explicit approximation of best response. Evidence shows the number of model readings.
- **Counter risk** (picks -0.6): mean same-role matchup edge of the opponent's still-legal remaining
  pool against the candidate pick, from the shrunk matchup aggregates. Subtracted, with n = counters.
- **Our comfort** (picks 1.0): our players' comfort shares on the champion, same math as comfort hit.
- **Flex bonus** (picks 0.3): normalized entropy of the champion's flex-role shares restricted to roles
  our remaining players can still field, rewarding picks that keep the draft ambiguous.

Presets ship as Standard, Denial-heavy (denial 1.8) and Comfort-first (our comfort 2.0); every weight is
also adjustable in the UI popover, and evidence for zero-weight components is still shown. Ties break
deterministically by champion name. On the opponent's turn the same propensities drive a "most likely"
line instead of recommendations, so the coach sees the threat model both ways.

## 8. Honesty rules

Small data (about 1,700 games) means wide intervals for rare events. The UI shows uncertainty instead of
false precision, badges low samples, and never lets a recommendation appear without its evidence. The win
bar is a calibrated estimate with an uncertainty band, not a promise.