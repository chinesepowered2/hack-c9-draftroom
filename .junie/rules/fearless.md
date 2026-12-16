# Fearless rules engine contract (web/src/core/rules/)

The engine is a pure TypeScript module. No DOM, no fetch, no React. Exhaustive Vitest coverage.

## Pro draft order (20 actions, side-aware)

Index 0..19. B = blue, R = red.
1. Ban phase 1: B, R, B, R, B, R (B1 B2 B3)
2. Pick phase 1: B1, R1, R2, B2, B3, R3
3. Ban phase 2: R4, B4, R5, B5 (red bans first in phase 2)
4. Pick phase 2: R4, B4, B5, R5

Every action knows its series game number (1..5) and series format (bo1, bo3, bo5).

## Availability

A champion is unavailable in the current game when:
- it was picked or banned earlier in the current game, or
- it is locked out by the Fearless variant from earlier games of this series.

Fearless variants (config):
- `none`: no cross-game lockout (Bo1 always behaves as `none`).
- `team`: a team cannot pick a champion that **that team** picked in an earlier game of the series. The other
  team may still pick it. Bans never consume champions.
- `global` (hard fearless): a champion picked by **either** team in an earlier game is unavailable to **both**
  teams for the rest of the series. Bans never consume champions.

Default variant: whatever the pipeline confirms from Cloud9's 2026 LCS games
(see `docs/methodology.md` once measured). The engine takes the variant as config, never hardcodes it.

## API (names may be refined, semantics may not)

- `createSeries(config)` -> immutable series state: format, variant, blue team, red team, per-game drafts.
- `applyAction(state, championId)` -> new state after the next action in order (pick or ban implied by index).
- `undo(state)` / `redo(state)`: full fidelity, including across game boundaries.
- `finishGame(state, winnerSide)` -> locks out champions per variant for later games.
- `legalActions(state)` -> champions available for the team on turn.
- `remainingPool(state, playerHistory)` -> per-player comfort champions minus series lockouts.
- `lockoutReason(state, championId)` -> null or { gameNumber, teamSide } so the UI can tag
  "played in G2 by C9".
- Warnings: `poolWarnings(state, playerHistory, minComfort)` flags players below `minComfort` remaining
  comfort picks (default 3, configurable).

Determinism: identical inputs produce identical states. States serialize to plain JSON for the planner.