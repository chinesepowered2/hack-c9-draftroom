# Recommendation scoring

Pure module that ranks the top five actions for the current actor when that actor is our team
(Cloud9, id `47351`). Input is a `SeriesState`, `DraftRoomData`, an optional win model
`predictFn(state) -> {p, lo, hi} | null`, `ourTeamId`, weights and optional matchups and player
comfort overrides. Output is deterministic: score descending, then champion name ascending, then id.

## Constants

- `LOW_SAMPLE_N = 5`. Every evidence entry carries `n` and `lowSample = n < 5`.
- `THINNESS_REF = 4`. Reference number of remaining comfort picks used by the thin pool factor.
- `winDelta` reads `predictFn` as blue side win probability. Our probability is `p` on blue and
  `1 - p` on red.
- Team champion rows are filtered by opponent team, champion, the opponent side in the current game,
  the current game number bucket (`1`, `2`, `3+`) and patch window. The window defaults to
  `selectScoutFilterOptions(data, opponentTeamId).defaultPatchWindow`; `RecommendInput.patchWindow`
  overrides it, and `'all'` sums every window. `teamChamp` has no draft phase column, so the phase
  enters through the game bucket only.
- Player comfort shares use `playerChamp.rwGames`. A player's total is the sum of `rwGames` over all
  of their champion rows. A champion's comfort share for a player is `rwGames(champion) / total`.

## Components

- `opponentPriority`: opponent recency-weighted pick propensity shrunk toward the opponent's
  same-side overall rate for the champion in the same window filter (all buckets).
  Denominators are the team's games, not only the slices where the champion has a row:
  for each `(patch, side, bucket)` slice take `games` and `rwGames` from any row (they are
  identical across champions in the slice; the max is taken defensively). Sum slices per bucket
  into `bucketGames` and `bucketRwGames`, and all buckets into `sideGames` and `sideRwGames`.
  Champion numerators sum `picks` and `rwPicks` over the champion's rows per bucket and per side.
  `prior = sideRwPicks / sideRwGames` (0 when `sideRwGames = 0`), and `priorGames = sideGames` raw.
  The slice propensity is shrunk with `K = 5` weighted games:
  `value = (bucketRwPicks + K * prior) / (bucketRwGames + K)` when `sideRwGames > 0`, else `value = 0`
  (no games on this side in window). An empty slice shrinks toward the prior like any other slice;
  it does not return the prior exactly. `n = bucketGames` (team games in the bucket). Used for bans
  and picks. Evidence detail format:
  `rw {rwPicks} of {rwGames} games, raw {picks} of {games} team games, side {side}, bucket {bucket}, window {window|all windows}, shrunk toward overall {prior.toFixed(2)} (n={priorGames})`
  with `no games on this side in window` replacing the shrunk clause when the prior has no games.
- `comfortHit`: sum over opponent players of their comfort share on the champion. `n` is the sum of
  raw `games` rows for those players on the champion. Detail lists player names and shares.
- `denial`: `opponentPriority * remainingGamesWeight * thinPoolFactor`.
  - `remainingGamesWeight = (maxGames - finishedGames) / maxGames`, which counts the current game
    and declines from game 1 to the final game of the series.
  - `thinPoolFactor`: for every opponent player with comfort on the champion, take their remaining
    pool from `remainingPool(state, opponentPlayers, opponentSide)`, subtract the champion itself
    when it is still in that pool, and compute `1 / (1 + remainingAfter / THINNESS_REF)`. The factor
    is the minimum across those players, so the most threatened player dominates. With no relevant
    player the factor is the same formula on the mean remaining count across the opponent roster,
    or 1 when no opponent players are known.
  - `n` equals the `opponentPriority` sample size.
- `winDelta` (picks only): `mean(ourP(after)) - ourP(now)`.
  - After our pick, when the next step is an opponent pick, the state is advanced once more with
    each of the opponent's top two legal comfort replies (ranked by summed `rwGames`, ties by id) and
    the two resulting win probabilities are averaged. This is an approximation of opponent best
    response by their two most comfortable legal picks. When the next step is not an opponent pick,
    the state right after our pick is used once.
  - `n` is the number of win model readings used. When `predictFn` is null or returns null for the
    baseline, the component is omitted.
- `counterRisk` (picks only): mean opponent matchup edge against this pick.
  - Role comes from the our player with the most `rwGames` on the champion, else the top flex role.
  - Opponent counters are same-role opponent remaining pool champions that are still legal in the
    current game (not used this game and not locked out for the opponent side).
  - `lookupMatchupEdge(role, blue, red)` is blue win rate minus 0.5. When we are blue the opponent
    edge is `-lookupMatchupEdge(role, pick, counter)`, when we are red it is
    `lookupMatchupEdge(role, counter, pick)`.
  - `n` is the number of legal counters. Positive values are bad for us and the score subtracts the
    weighted value.
- `ourComfort` (picks only): same comfort share sum as `comfortHit`, computed over our players.
- `flexBonus` (picks only): normalized Shannon entropy of the champion's flex role shares restricted
  to roles our players can still field, meaning our remaining pools that contain the champion.
  Shares are renormalized over fieldable roles with positive flex share. Value is
  `entropy / ln(k)` for `k > 1`, else 0. `n` is the flex stat `totalGames`.

## Score

`score = w(opponentPriority) * opponentPriority + w(comfortHit) * comfortHit + denialWeight * denial
+ winDeltaPick * winDelta - counterRiskPick * counterRisk + ourComfortPick * ourComfort
+ flexBonusPick * flexBonus`

Components omitted for a kind contribute 0. Evidence for every computed component is attached to the
recommendation, including components whose weight is 0.

## Default weights (`STANDARD_WEIGHTS`)

| Key | Value |
| --- | --- |
| `opponentPriorityBan` | 1.0 |
| `opponentPriorityPick` | 0.4 |
| `comfortHitBan` | 1.2 |
| `comfortHitPick` | 0.0 |
| `denial` | 0.8 |
| `winDeltaPick` | 2.0 |
| `counterRiskPick` | 0.6 |
| `ourComfortPick` | 1.0 |
| `flexBonusPick` | 0.3 |

## Presets

- `STANDARD_WEIGHTS`: values above.
- `DENIAL_HEAVY_WEIGHTS`: `denial 1.8`, `opponentPriorityBan 1.2`, `comfortHitBan 1.0`, rest default.
- `COMFORT_FIRST_WEIGHTS`: `ourComfortPick 2.0`, `flexBonusPick 0.6`, `comfortHitBan 1.4`,
  `opponentPriorityPick 0.2`, rest default.

## Opponent line

`opponentMostLikely(state, data, ourTeamId, patchWindow?)` ranks the opponent's legal champions by
`opponentPriority + opponentComfortHit` at the current side, game bucket and resolved patch window
(default from `selectScoutFilterOptions`), returning the top five with propensity, comfort hit, `n`
and `lowSample`. It is meant for the opponent-on-turn line and is safe with missing datasets.
