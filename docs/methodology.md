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

(to be completed after the aggregate milestone: role inference and its validation rate, jungle path
binning, objective timing, first-blood/first-tower rates, lane swap detection)

## 7. Recommendations

(to be completed after the recommendation milestone: scoring components, weights, counter-risk, denial
value across the remaining series, evidence attached to every line)

## 8. Honesty rules

Small data (about 1,700 games) means wide intervals for rare events. The UI shows uncertainty instead of
false precision, badges low samples, and never lets a recommendation appear without its evidence. The win
bar is a calibrated estimate with an uncertainty band, not a promise.