import { describe, expect, it } from 'vitest';
import {
  DraftRuleError,
  PRO_ORDER,
  PRO_ORDER_RED_FIRST,
  ROLE_LABELS,
  ROLE_ORDER,
  SERIES_LIMITS,
  applyAction,
  canChangeFirstSelection,
  canFinishGame,
  canRedo,
  canUndo,
  createSeries,
  currentGame,
  currentStep,
  deserializeSeries,
  draftOrderFor,
  finishGame,
  isSeriesComplete,
  legalActions,
  lockoutReason,
  poolWarnings,
  redo,
  remainingPool,
  replaceChampionPool,
  serializeSeries,
  seriesScore,
  setGameFirstSelection,
  setGameSides,
  swapGameSides,
  swapSides,
  undo,
} from './index.ts';
import type { PlayerComfort, SeriesConfig, SeriesFormat, SeriesState, Side } from './index.ts';

function makePool(count: number): readonly string[] {
  return Array.from({ length: count }, (_, idx) => `Champ${idx + 1}`);
}

function draftFullGame(state: SeriesState, championIds: readonly string[]): SeriesState {
  let next = state;
  for (const championId of championIds) {
    next = applyAction(next, championId);
  }
  return next;
}

function pick20Legal(state: SeriesState): readonly string[] {
  const chosen: string[] = [];
  let sim = state;
  for (let i = 0; i < 20; i += 1) {
    const legal = legalActions(sim);
    const first = legal[0];
    if (first === undefined) {
      throw new Error(`No legal champions left at step ${i}`);
    }
    chosen.push(first);
    sim = applyAction(sim, first);
  }
  return chosen;
}

function expectRuleError(fn: () => unknown, expectedCode: string): void {
  try {
    fn();
    expect.fail(`Expected DraftRuleError with code ${expectedCode}, but no error was thrown.`);
  } catch (err: unknown) {
    expect(err).toBeInstanceOf(DraftRuleError);
    if (err instanceof DraftRuleError) {
      expect(err.code).toBe(expectedCode);
    }
  }
}

describe('PRO_ORDER and constants', () => {
  it('defines exact 20-step pro draft order across all 4 phases', () => {
    expect(PRO_ORDER).toHaveLength(20);
    expect(PRO_ORDER.map((s) => s.index)).toEqual(Array.from({ length: 20 }, (_, i) => i));

    // Ban phase 1: B, R, B, R, B, R
    const ban1 = PRO_ORDER.slice(0, 6);
    expect(ban1.every((s) => s.phase === 'ban1' && s.kind === 'ban')).toBe(true);
    expect(ban1.map((s) => `${s.side[0]?.toUpperCase()}${s.slot}`)).toEqual([
      'B1',
      'R1',
      'B2',
      'R2',
      'B3',
      'R3',
    ]);

    // Pick phase 1: B1, R1, R2, B2, B3, R3
    const pick1 = PRO_ORDER.slice(6, 12);
    expect(pick1.every((s) => s.phase === 'pick1' && s.kind === 'pick')).toBe(true);
    expect(pick1.map((s) => `${s.side[0]?.toUpperCase()}${s.slot}`)).toEqual([
      'B1',
      'R1',
      'R2',
      'B2',
      'B3',
      'R3',
    ]);

    // Ban phase 2: R4, B4, R5, B5 (red bans first)
    const ban2 = PRO_ORDER.slice(12, 16);
    expect(ban2.every((s) => s.phase === 'ban2' && s.kind === 'ban')).toBe(true);
    expect(ban2.map((s) => `${s.side[0]?.toUpperCase()}${s.slot}`)).toEqual([
      'R4',
      'B4',
      'R5',
      'B5',
    ]);

    // Pick phase 2: R4, B4, B5, R5
    const pick2 = PRO_ORDER.slice(16, 20);
    expect(pick2.every((s) => s.phase === 'pick2' && s.kind === 'pick')).toBe(true);
    expect(pick2.map((s) => `${s.side[0]?.toUpperCase()}${s.slot}`)).toEqual([
      'R4',
      'B4',
      'B5',
      'R5',
    ]);
  });

  it('defines series format limits and role constants', () => {
    expect(SERIES_LIMITS.bo1).toEqual({ maxGames: 1, winsToClinch: 1 });
    expect(SERIES_LIMITS.bo3).toEqual({ maxGames: 3, winsToClinch: 2 });
    expect(SERIES_LIMITS.bo5).toEqual({ maxGames: 5, winsToClinch: 3 });
    expect(ROLE_ORDER).toEqual(['top', 'jgl', 'mid', 'bot', 'sup']);
    expect(ROLE_LABELS.jgl).toBe('Jgl');
  });
});

describe('createSeries and determinism', () => {
  it('forces variant none on bo1 regardless of configured variant', () => {
    const pool = makePool(30);
    const sGlobal = createSeries({
      format: 'bo1',
      variant: 'global',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'Demo Opponent',
      championPool: pool,
    });
    const sTeam = createSeries({
      format: 'bo1',
      variant: 'team',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'Demo Opponent',
      championPool: pool,
    });
    expect(sGlobal.variant).toBe('none');
    expect(sTeam.variant).toBe('none');
  });

  it('deduplicates championPool and preserves order', () => {
    const state = createSeries({
      format: 'bo3',
      variant: 'global',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'Demo Opponent',
      championPool: ['Azir', 'Vi', 'Azir', 'Jinx', 'Vi'],
    });
    expect(state.championPool).toEqual(['Azir', 'Vi', 'Jinx']);
  });

  it('produces identical deterministic states for identical inputs and preserves immutability', () => {
    const pool = makePool(25);
    const cfg: SeriesConfig = {
      format: 'bo5',
      variant: 'global',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'Demo Opponent',
      championPool: pool,
    };
    const s1 = createSeries(cfg);
    const s2 = createSeries(cfg);

    const a1 = applyAction(applyAction(s1, 'Champ1'), 'Champ2');
    const a2 = applyAction(applyAction(s2, 'Champ1'), 'Champ2');

    expect(a1).toEqual(a2);
    // Original state unchanged
    expect(currentGame(s1).actions).toHaveLength(0);
    expect(currentGame(a1).actions).toHaveLength(2);
    expect(currentGame(a1).actions[0]).toEqual({
      index: 0,
      gameNumber: 1,
      format: 'bo5',
      phase: 'ban1',
      kind: 'ban',
      side: 'blue',
      slot: 1,
      championId: 'Champ1',
      teamId: 'Cloud9 Kia',
    });
    expect(currentGame(a1).actions[1]).toEqual({
      index: 1,
      gameNumber: 1,
      format: 'bo5',
      phase: 'ban1',
      kind: 'ban',
      side: 'red',
      slot: 1,
      championId: 'Champ2',
      teamId: 'Demo Opponent',
    });
  });
});

describe('Fearless variants across G1..G5', () => {
  it('variant none allows reusing all picks and bans across all 5 games of a Bo5', () => {
    const pool = makePool(25);
    let state = createSeries({
      format: 'bo5',
      variant: 'none',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'Demo Opponent',
      championPool: pool,
    });
    const same20 = pool.slice(0, 20);
    const winners: readonly Side[] = ['blue', 'red', 'blue', 'red', 'blue'];

    for (let g = 0; g < winners.length; g += 1) {
      const winner = winners[g];
      if (winner === undefined) {
        throw new Error('Missing winner');
      }
      expect(currentGame(state).gameNumber).toBe(g + 1);
      expect(legalActions(state)).toEqual(pool);
      for (const c of same20) {
        expect(lockoutReason(state, c)).toBeNull();
      }
      state = draftFullGame(state, same20);
      expect(canFinishGame(state)).toBe(true);
      expect(currentStep(state)).toBeNull();
      expect(legalActions(state)).toEqual([]);
      state = finishGame(state, winner);
    }

    expect(isSeriesComplete(state)).toBe(true);
    expect(state.seriesWinner).toBe('blue');
    expect(seriesScore(state)).toEqual({ blue: 3, red: 2 });
    expect(canFinishGame(state)).toBe(false);
    expect(currentStep(state)).toBeNull();
  });

  it('variant global locks out all 10 picks per game for both teams across G1..G5 while bans never consume', () => {
    const pool = makePool(80);
    let state = createSeries({
      format: 'bo5',
      variant: 'global',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'Demo Opponent',
      championPool: pool,
    });

    const winners: readonly Side[] = ['blue', 'red', 'blue', 'red', 'red'];
    const allLockedPicks = new Map<string, { gameNumber: number; side: Side }>();
    let previousBans: string[] = [];

    for (let g = 0; g < winners.length; g += 1) {
      const winner = winners[g];
      if (winner === undefined) {
        throw new Error('Missing winner');
      }
      const gameNum = g + 1;
      expect(currentGame(state).gameNumber).toBe(gameNum);

      // Ban steps allow banning locked-out picks because bans never consume champions.
      const legalAtStart = new Set(legalActions(state));
      expect(legalAtStart.size).toBe(pool.length);

      for (const [champ, info] of allLockedPicks.entries()) {
        expect(legalAtStart.has(champ)).toBe(true);
        expect(lockoutReason(state, champ)).toEqual({
          gameNumber: info.gameNumber,
          teamSide: info.side,
          teamName: info.side === 'blue' ? 'Cloud9 Kia' : 'Demo Opponent',
        });
        const banned = applyAction(state, champ);
        expect(currentGame(banned).actions[0]?.kind).toBe('ban');
        expect(currentGame(banned).actions[0]?.championId).toBe(champ);
      }

      // Verify all prior bans are still legal (bans never consume)
      for (const banned of previousBans) {
        if (!allLockedPicks.has(banned)) {
          expect(legalAtStart.has(banned)).toBe(true);
          expect(lockoutReason(state, banned)).toBeNull();
        }
      }

      const chosen = pick20Legal(state);
      let afterBans = state;
      for (let i = 0; i < 6; i += 1) {
        const ban = chosen[i];
        if (ban === undefined) {
          throw new Error('Missing ban');
        }
        afterBans = applyAction(afterBans, ban);
      }
      const pickLegal = new Set(legalActions(afterBans));
      for (const champ of allLockedPicks.keys()) {
        expect(pickLegal.has(champ)).toBe(false);
        expectRuleError(() => applyAction(afterBans, champ), 'LOCKED_OUT');
      }
      state = draftFullGame(state, chosen);

      // Record this game's bans and picks
      const finishedActions = currentGame(state).actions;
      expect(finishedActions.every((a) => a.gameNumber === gameNum && a.format === 'bo5')).toBe(
        true,
      );
      previousBans = finishedActions.filter((a) => a.kind === 'ban').map((a) => a.championId);
      for (const action of finishedActions) {
        if (action.kind === 'pick') {
          allLockedPicks.set(action.championId, { gameNumber: gameNum, side: action.side });
        }
      }

      state = finishGame(state, winner);
    }

    // By end of G5, 50 champions were picked across G1..G5
    expect(allLockedPicks.size).toBe(50);
    expect(state.seriesWinner).toBe('red');
    expect(seriesScore(state)).toEqual({ blue: 2, red: 3 });
  });

  it('variant team blocks own earlier picks, allows opponent reuse, allows banning own earlier picks, and ignores bans', () => {
    const pool = makePool(40);
    let state = createSeries({
      format: 'bo5',
      variant: 'team',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'Demo Opponent',
      championPool: pool,
    });

    // Draft G1 with known champions
    const g1Champs = pool.slice(0, 20);
    state = draftFullGame(state, g1Champs);
    const g1Actions = currentGame(state).actions;
    const g1BlueBans = g1Actions
      .filter((a) => a.kind === 'ban' && a.side === 'blue')
      .map((a) => a.championId);
    const g1BluePicks = g1Actions
      .filter((a) => a.kind === 'pick' && a.side === 'blue')
      .map((a) => a.championId);
    const g1RedPicks = g1Actions
      .filter((a) => a.kind === 'pick' && a.side === 'red')
      .map((a) => a.championId);

    const bluePick1 = g1BluePicks[0];
    const bluePick2 = g1BluePicks[1];
    const redPick1 = g1RedPicks[0];
    const blueBan1 = g1BlueBans[0];
    if (!bluePick1 || !bluePick2 || !redPick1 || !blueBan1) {
      throw new Error('Expected G1 picks and bans');
    }

    state = finishGame(state, 'blue');

    // G2 step 0 is Blue Ban 1: Blue CAN ban bluePick1 (to deny Red from picking it!)
    expect(currentStep(state)?.kind).toBe('ban');
    expect(currentStep(state)?.side).toBe('blue');
    expect(lockoutReason(state, bluePick1)).toEqual({
      gameNumber: 1,
      teamSide: 'blue',
      teamName: 'Cloud9 Kia',
    });
    // Explicit side query reports Blue's pick lockout from G1
    expect(lockoutReason(state, bluePick1, 'blue')).toEqual({
      gameNumber: 1,
      teamSide: 'blue',
      teamName: 'Cloud9 Kia',
    });
    expect(lockoutReason(state, bluePick1, 'red')).toBeNull();

    // Blue bans bluePick1 on step 0, then complete Ban Phase 1 (steps 1..5) with fresh champs
    state = applyAction(state, bluePick1);
    state = applyAction(state, 'Champ21');
    state = applyAction(state, 'Champ22');
    state = applyAction(state, 'Champ23');
    state = applyAction(state, 'Champ24');
    state = applyAction(state, 'Champ25');

    // Step 6 is Blue Pick 1:
    // - bluePick2 is locked out for Blue (played G1 by Blue)
    // - redPick1 IS legal for Blue (opponent reuse allowed!)
    // - blueBan1 IS legal for Blue (bans never consume!)
    expect(currentStep(state)?.kind).toBe('pick');
    expect(currentStep(state)?.side).toBe('blue');
    expect(lockoutReason(state, bluePick2)).toEqual({
      gameNumber: 1,
      teamSide: 'blue',
      teamName: 'Cloud9 Kia',
    });
    expect(lockoutReason(state, redPick1)).toBeNull();
    expect(lockoutReason(state, blueBan1)).toBeNull();
    expectRuleError(() => applyAction(state, bluePick2), 'LOCKED_OUT');

    // Blue picks redPick1 (reusing Red's G1 pick!)
    state = applyAction(state, redPick1);

    // Step 7 is Red Pick 1:
    // - bluePick2 IS legal for Red (reusing Blue's G1 pick!)
    // - g1RedPicks[1] is locked out for Red
    const redPick2 = g1RedPicks[1];
    if (!redPick2) {
      throw new Error('Expected redPick2');
    }
    expect(lockoutReason(state, bluePick2)).toBeNull();
    expect(lockoutReason(state, redPick2)).toEqual({
      gameNumber: 1,
      teamSide: 'red',
      teamName: 'Demo Opponent',
    });
    expectRuleError(() => applyAction(state, redPick2), 'LOCKED_OUT');

    // Red picks bluePick2
    state = applyAction(state, bluePick2);

    // Finish remaining G2 actions
    while (currentStep(state) !== null) {
      const nextLegal = legalActions(state)[0];
      if (nextLegal === undefined) {
        throw new Error('Expected legal champion');
      }
      state = applyAction(state, nextLegal);
    }

    // With 20 actions done (currentStep === null), un-sided lockoutReason in team variant returns null
    expect(lockoutReason(state, bluePick2)).toBeNull();

    state = finishGame(state, 'red');

    // In G3, bluePick2 was picked by Blue in G1 AND by Red in G2 -> locked out for BOTH teams!
    expect(lockoutReason(state, bluePick2, 'blue')).toEqual({
      gameNumber: 1,
      teamSide: 'blue',
      teamName: 'Cloud9 Kia',
    });
    expect(lockoutReason(state, bluePick2, 'red')).toEqual({
      gameNumber: 2,
      teamSide: 'red',
      teamName: 'Demo Opponent',
    });
  });

  it('completes bo1 after 1 game and bo3 after 2 wins', () => {
    const pool = makePool(25);
    const bo1 = createSeries({
      format: 'bo1',
      variant: 'global',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'Demo Opponent',
      championPool: pool,
    });
    const bo1Done = finishGame(draftFullGame(bo1, pool.slice(0, 20)), 'red');
    expect(isSeriesComplete(bo1Done)).toBe(true);
    expect(bo1Done.seriesWinner).toBe('red');
    expect(seriesScore(bo1Done)).toEqual({ blue: 0, red: 1 });

    let bo3 = createSeries({
      format: 'bo3',
      variant: 'global',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'Demo Opponent',
      championPool: makePool(50),
    });
    bo3 = finishGame(draftFullGame(bo3, pick20Legal(bo3)), 'blue');
    expect(isSeriesComplete(bo3)).toBe(false);
    bo3 = finishGame(draftFullGame(bo3, pick20Legal(bo3)), 'blue');
    expect(isSeriesComplete(bo3)).toBe(true);
    expect(bo3.seriesWinner).toBe('blue');
    expect(seriesScore(bo3)).toEqual({ blue: 2, red: 0 });
  });
});

describe('undo and redo across action and game boundaries', () => {
  it('handles no-op undo/redo, full game-boundary undo/redo, and redraw truncation', () => {
    const pool = makePool(50);
    const initial = createSeries({
      format: 'bo3',
      variant: 'global',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'Demo Opponent',
      championPool: pool,
    });

    // No-op when empty
    expect(canUndo(initial)).toBe(false);
    expect(canRedo(initial)).toBe(false);
    expect(undo(initial)).toBe(initial);
    expect(redo(initial)).toBe(initial);

    // Complete G1 (20 actions)
    const g1Champs = pool.slice(0, 20);
    const g1BeforeLast = draftFullGame(initial, g1Champs.slice(0, 19));
    const lastChamp = g1Champs[19];
    if (lastChamp === undefined) {
      throw new Error('Expected 20th champ');
    }
    const g1Full = applyAction(g1BeforeLast, lastChamp);
    const g2Start = finishGame(g1Full, 'blue');
    const g2Action1 = applyAction(g2Start, 'Champ21');

    expect(currentGame(g2Action1).gameNumber).toBe(2);
    expect(currentGame(g2Action1).actions).toHaveLength(1);

    // Undo G2 action 1 -> G2 empty
    const u1 = undo(g2Action1);
    expect(currentGame(u1).gameNumber).toBe(2);
    expect(currentGame(u1).actions).toHaveLength(0);
    expect(canRedo(u1)).toBe(true);

    // Undo across game boundary -> G1 full, unfinished
    const u2 = undo(u1);
    expect(u2.games).toHaveLength(1);
    expect(currentGame(u2).gameNumber).toBe(1);
    expect(currentGame(u2).finished).toBe(false);
    expect(currentGame(u2).winnerSide).toBeNull();
    expect(currentGame(u2).actions).toHaveLength(20);
    expect(canFinishGame(u2)).toBe(true);

    // Undo action 20 of G1 -> 19 actions
    const u3 = undo(u2);
    expect(currentGame(u3).actions).toHaveLength(19);
    expect(canFinishGame(u3)).toBe(false);

    // Redo all 3 steps back to exact g2Action1 state
    const r3 = redo(redo(redo(u3)));
    expect(r3).toEqual(g2Action1);
    expect(canRedo(r3)).toBe(false);

    // Redraw after undo: undo to u3 (19 actions), pick a different 20th champion
    const redrawn = applyAction(u3, 'Champ30');
    expect(canRedo(redrawn)).toBe(false);
    expect(currentGame(redrawn).actions[19]?.championId).toBe('Champ30');

    // Finish with Red winning instead of Blue
    const redWonG1 = finishGame(redrawn, 'red');
    expect(seriesScore(redWonG1)).toEqual({ blue: 0, red: 1 });
    expect(canRedo(redWonG1)).toBe(false);
  });
});

describe('remainingPool and poolWarnings', () => {
  const players: readonly PlayerComfort[] = [
    {
      playerId: 'p-mid',
      name: 'MidPlayer',
      role: 'mid',
      champions: ['Champ7', 'Champ8', 'Champ9', 'Champ10', 'Champ7'], // duplicate Champ7 -> 4 unique
      side: 'blue',
    },
    {
      playerId: 'p-top',
      name: 'TopPlayer',
      role: 'top',
      champions: ['Champ11', 'Champ12', 'Champ17', 'Champ18', 'Champ25'],
      side: 'red',
    },
    {
      playerId: 'p-noside',
      name: 'FlexPlayer',
      role: 'jgl',
      champions: ['Champ7', 'Champ10', 'Champ26'],
    },
  ];

  it('shrinks remaining pools under global variant and fires warnings at configured thresholds', () => {
    const pool = makePool(40);
    let state = createSeries({
      format: 'bo5',
      variant: 'global',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'Demo Opponent',
      championPool: pool,
    });

    // Before G1 finishes, full pools available
    const initialPools = remainingPool(state, players);
    expect(initialPools[0]?.totalComfort).toBe(4);
    expect(initialPools[0]?.remainingChampions).toEqual(['Champ7', 'Champ8', 'Champ9', 'Champ10']);
    expect(poolWarnings(state, players)).toEqual([]);

    // Draft G1 where indices 6..11 (picks: Champ7..Champ12) and 16..19 (picks: Champ17..Champ20) are picked
    state = draftFullGame(state, pool.slice(0, 20));
    state = finishGame(state, 'blue');

    const g2Pools = remainingPool(state, players);
    // MidPlayer had Champ7, Champ8, Champ9, Champ10 -> all 4 were picked in G1!
    expect(g2Pools[0]?.remainingChampions).toEqual([]);
    expect(g2Pools[0]?.lockedOutChampions).toHaveLength(4);
    // TopPlayer had Champ11, Champ12, Champ17, Champ18, Champ25 -> only Champ25 remains!
    expect(g2Pools[1]?.remainingChampions).toEqual(['Champ25']);
    // FlexPlayer had Champ7, Champ10, Champ26 -> only Champ26 remains!
    expect(g2Pools[2]?.remainingChampions).toEqual(['Champ26']);

    // Default threshold 3 flags all 3 players
    const defaultWarnings = poolWarnings(state, players);
    expect(defaultWarnings.map((w) => w.playerId)).toEqual(['p-mid', 'p-top', 'p-noside']);
    expect(defaultWarnings[0]?.remainingCount).toBe(0);
    expect(defaultWarnings[0]?.minComfort).toBe(3);

    // Threshold 1 flags only MidPlayer (0 < 1), not TopPlayer or FlexPlayer (1 < 1 is false)
    const strictWarnings = poolWarnings(state, players, 1);
    expect(strictWarnings.map((w) => w.playerId)).toEqual(['p-mid']);

    // Threshold 0 fires no warnings
    expect(poolWarnings(state, players, 0)).toEqual([]);
  });

  it('respects per-side lockouts in team variant', () => {
    const pool = makePool(40);
    let state = createSeries({
      format: 'bo5',
      variant: 'team',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'Demo Opponent',
      championPool: pool,
    });
    // Pick phase 1: idx 6(B)=Champ7, 7(R)=Champ8, 8(R)=Champ9, 9(B)=Champ10, 10(B)=Champ11, 11(R)=Champ12
    // Pick phase 2: idx 16(R)=Champ17, 17(B)=Champ18, 18(B)=Champ19, 19(R)=Champ20
    state = finishGame(draftFullGame(state, pool.slice(0, 20)), 'blue');

    const pools = remainingPool(state, players, 'blue');
    // MidPlayer (blue): Champ7 (B) & Champ10 (B) locked out; Champ8 (R) & Champ9 (R) remain!
    expect(pools[0]?.remainingChampions).toEqual(['Champ8', 'Champ9']);
    // TopPlayer (red): Champ12 (R) & Champ17 (R) locked out; Champ11 (B), Champ18 (B), Champ25 remain!
    expect(pools[1]?.remainingChampions).toEqual(['Champ11', 'Champ18', 'Champ25']);
    // FlexPlayer (no side -> uses explicit side arg): Champ7 (B) & Champ10 (B) locked out
    expect(pools[2]?.remainingChampions).toEqual(['Champ26']);

    // Passing explicit side='red' for players without side is a red-side pool query
    const flexPlayer = players[2];
    if (flexPlayer === undefined) {
      throw new Error('Expected flexPlayer');
    }
    const redPools = remainingPool(state, [flexPlayer], 'red');
    expect(redPools[0]?.remainingChampions).toEqual(['Champ7', 'Champ10', 'Champ26']);

    // A player with teamId resolves by team id even when no side is supplied
    const teamPlayer: PlayerComfort = {
      playerId: 'p-team',
      name: 'TeamPlayer',
      role: 'mid',
      champions: ['Champ7', 'Champ8', 'Champ9', 'Champ10'],
      teamId: 'Cloud9 Kia',
    };
    const teamPools = remainingPool(state, [teamPlayer]);
    expect(teamPools[0]?.remainingChampions).toEqual(['Champ8', 'Champ9']);
    const wrongTeam: PlayerComfort = {
      playerId: 'p-wrong',
      name: 'WrongTeam',
      role: 'mid',
      champions: ['Champ7', 'Champ8', 'Champ9', 'Champ10'],
      teamId: 'Demo Opponent',
    };
    expect(remainingPool(state, [wrongTeam])[0]?.remainingChampions).toEqual([
      'Champ7',
      'Champ10',
    ]);

    // Omitting side and teamId under team variant is rejected instead of defaulting to blue
    expectRuleError(() => remainingPool(state, [flexPlayer]), 'INVALID_STATE');
  });
});

describe('serialization round-trip and validation', () => {
  it('round-trips full series state including undo/redo history', () => {
    const pool = makePool(40);
    let state = createSeries({
      format: 'bo5',
      variant: 'global',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'Demo Opponent',
      championPool: pool,
    });
    state = finishGame(draftFullGame(state, pool.slice(0, 20)), 'blue');
    state = finishGame(draftFullGame(state, pick20Legal(state)), 'red');
    state = applyAction(state, legalActions(state)[0] ?? 'Champ1');
    state = applyAction(state, legalActions(state)[0] ?? 'Champ2');
    state = undo(state); // cursor is mid-history with redo available

    const json = serializeSeries(state);
    const restored = deserializeSeries(json);

    expect(restored).toEqual(state);
    expect(canUndo(restored)).toBe(true);
    expect(canRedo(restored)).toBe(true);
    expect(currentGame(redo(restored)).actions).toHaveLength(2);
  });

  it('rejects malformed JSON and invalid schemas', () => {
    expectRuleError(() => deserializeSeries('{not json'), 'INVALID_STATE');
    expectRuleError(() => deserializeSeries('[]'), 'INVALID_STATE');
    expectRuleError(() => deserializeSeries('null'), 'INVALID_STATE');
    expectRuleError(() => deserializeSeries('{}'), 'INVALID_STATE');
    expectRuleError(
      () =>
        deserializeSeries(
          JSON.stringify({
            format: 'bo7',
            variant: 'global',
            blueTeam: 'A',
            redTeam: 'B',
            championPool: [],
            events: [],
            cursor: 0,
          }),
        ),
      'INVALID_STATE',
    );
    expectRuleError(
      () =>
        deserializeSeries(
          JSON.stringify({
            format: 'bo5',
            variant: 'global',
            blueTeam: 'A',
            redTeam: 'B',
            championPool: ['Azir'],
            events: 'not-an-array',
            cursor: 0,
          }),
        ),
      'INVALID_STATE',
    );
    expectRuleError(
      () =>
        deserializeSeries(
          JSON.stringify({
            format: 'bo5',
            variant: 'global',
            blueTeam: 'A',
            redTeam: 'B',
            championPool: ['Azir'],
            events: ['bad-item'],
            cursor: 0,
          }),
        ),
      'INVALID_STATE',
    );
    expectRuleError(
      () =>
        deserializeSeries(
          JSON.stringify({
            format: 'bo5',
            variant: 'global',
            blueTeam: 'A',
            redTeam: 'B',
            championPool: ['Azir'],
            events: [{ type: 'unknown' }],
            cursor: 0,
          }),
        ),
      'INVALID_STATE',
    );
    expectRuleError(
      () =>
        deserializeSeries(
          JSON.stringify({
            format: 'bo5',
            variant: 'global',
            blueTeam: 'A',
            redTeam: 'B',
            championPool: ['Azir'],
            events: [{ type: 'action', championId: 'Azir' }],
            cursor: 5,
          }),
        ),
      'INVALID_STATE',
    );
  });
});

describe('illegal action and invalid state rejections', () => {
  it('rejects unknown champions, duplicate champions in game, premature finish, and extra actions', () => {
    const pool = makePool(25);
    let state = createSeries({
      format: 'bo1',
      variant: 'none',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'Demo Opponent',
      championPool: pool,
    });

    expectRuleError(() => applyAction(state, 'NotAChamp'), 'UNKNOWN_CHAMPION');
    expectRuleError(() => finishGame(state, 'blue'), 'GAME_INCOMPLETE');

    state = applyAction(state, 'Champ1');
    expectRuleError(() => applyAction(state, 'Champ1'), 'ALREADY_USED_IN_GAME');

    // Fill remaining 19 actions
    state = draftFullGame(state, pool.slice(1, 20));
    expectRuleError(() => applyAction(state, 'Champ21'), 'GAME_COMPLETE');

    // Finish Bo1
    state = finishGame(state, 'blue');
    expectRuleError(() => applyAction(state, 'Champ21'), 'SERIES_COMPLETE');
    expectRuleError(() => finishGame(state, 'red'), 'SERIES_COMPLETE');
  });

  it('rejects corrupted state with out-of-range currentGameIndex or finished game step', () => {
    const base = createSeries({
      format: 'bo3',
      variant: 'global',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'Demo Opponent',
      championPool: makePool(25),
    });

    const badIndex: SeriesState = { ...base, currentGameIndex: 99 };
    expectRuleError(() => currentGame(badIndex), 'INVALID_STATE');

    const finishedWithoutSeriesWinner: SeriesState = {
      ...base,
      games: [{ gameNumber: 1, firstSelection: 'blue', actions: [], winnerSide: 'blue', finished: true }],
    };
    expect(currentStep(finishedWithoutSeriesWinner)).toBeNull();
    expect(canFinishGame(finishedWithoutSeriesWinner)).toBe(false);
    expect(canChangeFirstSelection(finishedWithoutSeriesWinner)).toBe(false);
    expectRuleError(
      () => setGameFirstSelection(finishedWithoutSeriesWinner, 'red'),
      'FIRST_SELECTION_LOCKED',
    );

    const badCursor: SeriesState = {
      ...base,
      events: [],
      cursor: 2,
    };
    expectRuleError(() => undo(badCursor), 'INVALID_STATE');
  });
});

describe('2026 firstSelection support (red-first order, per-game config, undo/redo, serialization)', () => {
  it('swaps all 20 steps across all 4 phases when firstSelection is red', () => {
    expect(draftOrderFor()).toBe(PRO_ORDER);
    expect(draftOrderFor('blue')).toBe(PRO_ORDER);
    expect(draftOrderFor('red')).toBe(PRO_ORDER_RED_FIRST);
    expect(PRO_ORDER_RED_FIRST).toHaveLength(20);
    expect(PRO_ORDER_RED_FIRST.map((s) => s.index)).toEqual(
      Array.from({ length: 20 }, (_, i) => i),
    );

    // Ban phase 1: R1, B1, R2, B2, R3, B3
    const ban1 = PRO_ORDER_RED_FIRST.slice(0, 6);
    expect(ban1.every((s) => s.phase === 'ban1' && s.kind === 'ban')).toBe(true);
    expect(ban1.map((s) => `${s.side[0]?.toUpperCase()}${s.slot}`)).toEqual([
      'R1',
      'B1',
      'R2',
      'B2',
      'R3',
      'B3',
    ]);

    // Pick phase 1: R1, B1, B2, R2, R3, B3
    const pick1 = PRO_ORDER_RED_FIRST.slice(6, 12);
    expect(pick1.every((s) => s.phase === 'pick1' && s.kind === 'pick')).toBe(true);
    expect(pick1.map((s) => `${s.side[0]?.toUpperCase()}${s.slot}`)).toEqual([
      'R1',
      'B1',
      'B2',
      'R2',
      'R3',
      'B3',
    ]);

    // Ban phase 2: B4, R4, B5, R5 (blue = non-first side bans first in phase 2)
    const ban2 = PRO_ORDER_RED_FIRST.slice(12, 16);
    expect(ban2.every((s) => s.phase === 'ban2' && s.kind === 'ban')).toBe(true);
    expect(ban2.map((s) => `${s.side[0]?.toUpperCase()}${s.slot}`)).toEqual([
      'B4',
      'R4',
      'B5',
      'R5',
    ]);

    // Pick phase 2: B4, R4, R5, B5
    const pick2 = PRO_ORDER_RED_FIRST.slice(16, 20);
    expect(pick2.every((s) => s.phase === 'pick2' && s.kind === 'pick')).toBe(true);
    expect(pick2.map((s) => `${s.side[0]?.toUpperCase()}${s.slot}`)).toEqual([
      'B4',
      'R4',
      'R5',
      'B5',
    ]);
  });

  it('supports firstSelection red on bo1, bo3, and bo5 and applies swapped sides to DraftActions', () => {
    const pool = makePool(30);
    const formats: readonly SeriesFormat[] = ['bo1', 'bo3', 'bo5'];
    for (const format of formats) {
      let state = createSeries({
        format,
        variant: 'global',
        blueTeam: 'Cloud9 Kia',
        redTeam: 'LYON',
        championPool: pool,
        firstSelection: 'red',
      });
      expect(state.initialFirstSelection).toBe('red');
      expect(currentGame(state).firstSelection).toBe('red');
      expect(currentStep(state)).toEqual({
        index: 0,
        phase: 'ban1',
        kind: 'ban',
        side: 'red',
        slot: 1,
      });

      state = draftFullGame(state, pool.slice(0, 20));
      const actions = currentGame(state).actions;
      expect(actions).toHaveLength(20);
      expect(actions.map((a) => `${a.kind[0]}:${a.side[0]}${a.slot}`)).toEqual([
        'b:r1',
        'b:b1',
        'b:r2',
        'b:b2',
        'b:r3',
        'b:b3',
        'p:r1',
        'p:b1',
        'p:b2',
        'p:r2',
        'p:r3',
        'p:b3',
        'b:b4',
        'b:r4',
        'b:b5',
        'b:r5',
        'p:b4',
        'p:r4',
        'p:r5',
        'p:b5',
      ]);
    }
  });

  it('allows changing firstSelection before action 1, locks it after action 1, and inherits value into next game', () => {
    const pool = makePool(50);
    let state = createSeries({
      format: 'bo5',
      variant: 'global',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'LYON',
      championPool: pool,
    });

    expect(currentGame(state).firstSelection).toBe('blue');
    expect(canChangeFirstSelection(state)).toBe(true);

    // No-op when setting to same value does not push a redundant history event
    const same = setGameFirstSelection(state, 'blue');
    expect(same).toBe(state);
    expect(canUndo(same)).toBe(false);

    // Toggle to red before action 1
    state = setGameFirstSelection(state, 'red');
    expect(currentGame(state).firstSelection).toBe('red');
    expect(currentStep(state)?.side).toBe('red');
    expect(canUndo(state)).toBe(true);

    // Apply action 1 -> firstSelection is now locked
    state = applyAction(state, 'Champ1');
    expect(canChangeFirstSelection(state)).toBe(false);
    expect(currentGame(state).actions[0]?.side).toBe('red');
    expectRuleError(() => setGameFirstSelection(state, 'blue'), 'FIRST_SELECTION_LOCKED');

    // Finish G1 -> G2 inherits G1's firstSelection ('red') by default
    state = draftFullGame(state, pool.slice(1, 20));
    state = finishGame(state, 'blue');
    expect(currentGame(state).gameNumber).toBe(2);
    expect(currentGame(state).firstSelection).toBe('red');
    expect(canChangeFirstSelection(state)).toBe(true);

    // Finish G2 with explicit nextFirstSelection override -> G3 uses 'blue'
    state = draftFullGame(state, pick20Legal(state));
    state = finishGame(state, 'red', 'blue');
    expect(currentGame(state).gameNumber).toBe(3);
    expect(currentGame(state).firstSelection).toBe('blue');
    expect(currentStep(state)?.side).toBe('blue');

    // Finish series (bo1) -> canChangeFirstSelection false and setGameFirstSelection throws SERIES_COMPLETE
    const bo1 = finishGame(
      draftFullGame(
        createSeries({
          format: 'bo1',
          variant: 'none',
          blueTeam: 'Cloud9 Kia',
          redTeam: 'LYON',
          championPool: pool,
        }),
        pool.slice(0, 20),
      ),
      'blue',
    );
    expect(canChangeFirstSelection(bo1)).toBe(false);
    expectRuleError(() => setGameFirstSelection(bo1, 'red'), 'SERIES_COMPLETE');
  });

  it('tracks team-variant lockouts accurately under red-first and mixed firstSelection games', () => {
    const pool = makePool(50);
    let state = createSeries({
      format: 'bo3',
      variant: 'team',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'LYON',
      championPool: pool,
      firstSelection: 'red',
    });

    // In red-first G1: index 6 is Red Pick 1 (Champ7), index 7 is Blue Pick 1 (Champ8)
    state = draftFullGame(state, pool.slice(0, 20));
    state = finishGame(state, 'red', 'blue');

    // G2 is blue-first: skip Ban Phase 1 (indices 0..5)
    state = draftFullGame(state, pool.slice(20, 26));

    // Index 6 is Blue Pick 1:
    // - Champ7 was picked by Red in G1 -> legal for Blue in G2!
    // - Champ8 was picked by Blue in G1 -> locked out for Blue in G2!
    expect(currentStep(state)?.side).toBe('blue');
    expect(lockoutReason(state, 'Champ7')).toBeNull();
    expect(lockoutReason(state, 'Champ8')).toEqual({
      gameNumber: 1,
      teamSide: 'blue',
      teamName: 'Cloud9 Kia',
    });
    expectRuleError(() => applyAction(state, 'Champ8'), 'LOCKED_OUT');
  });

  it('undoes and redoes mixed firstSelection toggles across games with full fidelity', () => {
    const pool = makePool(60);
    let state = createSeries({
      format: 'bo5',
      variant: 'global',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'LYON',
      championPool: pool,
      firstSelection: 'blue',
    });

    // G1: switch to red, draft all 20, finish G1 (G2 inherits red)
    state = setGameFirstSelection(state, 'red');
    state = draftFullGame(state, pool.slice(0, 20));
    state = finishGame(state, 'blue');
    expect(currentGame(state).firstSelection).toBe('red');

    // G2: switch to blue, draft action 1
    const g2RedBeforeToggle = state;
    state = setGameFirstSelection(state, 'blue');
    const g2BlueBeforeAction = state;
    const g2FirstLegal = legalActions(state)[0];
    if (g2FirstLegal === undefined) {
      throw new Error('Expected legal champion in G2');
    }
    state = applyAction(state, g2FirstLegal);
    const g2BlueAfterAction = state;

    expect(currentGame(state).actions[0]?.side).toBe('blue');

    // Undo G2 action 1 -> G2 blue-first, 0 actions, editable again
    const u1 = undo(state);
    expect(u1).toEqual({ ...g2BlueBeforeAction, events: state.events, cursor: state.cursor - 1 });
    expect(canChangeFirstSelection(u1)).toBe(true);
    expect(currentGame(u1).firstSelection).toBe('blue');

    // Undo G2 firstSelection toggle -> G2 back to inherited red-first
    const u2 = undo(u1);
    expect(u2).toEqual({ ...g2RedBeforeToggle, events: state.events, cursor: state.cursor - 2 });
    expect(currentGame(u2).firstSelection).toBe('red');
    expect(currentStep(u2)?.side).toBe('red');

    // Undo across game boundary -> back to unfinished G1 (red-first, 20 actions)
    const u3 = undo(u2);
    expect(currentGame(u3).gameNumber).toBe(1);
    expect(currentGame(u3).firstSelection).toBe('red');
    expect(currentGame(u3).actions).toHaveLength(20);
    expect(canChangeFirstSelection(u3)).toBe(false);

    // Redo all 3 steps -> exact match with g2BlueAfterAction
    const r3 = redo(redo(redo(u3)));
    expect(r3).toEqual(g2BlueAfterAction);
  });

  it('round-trips mixed firstSelection states and defaults older saved JSON without initialFirstSelection to blue', () => {
    const pool = makePool(50);
    let state = createSeries({
      format: 'bo5',
      variant: 'global',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'LYON',
      championPool: pool,
      firstSelection: 'red',
    });
    state = draftFullGame(state, pool.slice(0, 20));
    state = finishGame(state, 'red', 'blue');
    state = setGameFirstSelection(state, 'red');
    state = setGameFirstSelection(state, 'blue');
    const firstG2Champ = legalActions(state)[0] ?? 'Champ21';
    state = applyAction(state, firstG2Champ);

    const json = serializeSeries(state);
    const restored = deserializeSeries(json);
    expect(restored).toEqual(state);
    expect(restored.initialFirstSelection).toBe('red');
    expect(restored.games[0]?.firstSelection).toBe('red');
    expect(restored.games[1]?.firstSelection).toBe('blue');

    // Older saved state: no initialFirstSelection field, no nextFirstSelection on finishGame
    const legacyPayload = JSON.stringify({
      format: 'bo3',
      variant: 'global',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'LYON',
      championPool: pool,
      events: [
        ...pool.slice(0, 20).map((championId) => ({ type: 'action', championId })),
        { type: 'finishGame', winnerSide: 'blue' },
      ],
      cursor: 21,
    });
    const legacyRestored = deserializeSeries(legacyPayload);
    expect(legacyRestored.initialFirstSelection).toBe('blue');
    expect(legacyRestored.games[0]?.firstSelection).toBe('blue');
    expect(legacyRestored.games[0]?.actions[0]?.side).toBe('blue');
    expect(legacyRestored.games[1]?.firstSelection).toBe('blue');

    // Reject invalid initialFirstSelection, invalid setFirstSelection, and invalid nextFirstSelection
    expectRuleError(
      () =>
        deserializeSeries(
          JSON.stringify({
            format: 'bo5',
            variant: 'global',
            blueTeam: 'A',
            redTeam: 'B',
            initialFirstSelection: 'purple',
            championPool: ['Azir'],
            events: [],
            cursor: 0,
          }),
        ),
      'INVALID_STATE',
    );
    expectRuleError(
      () =>
        deserializeSeries(
          JSON.stringify({
            format: 'bo5',
            variant: 'global',
            blueTeam: 'A',
            redTeam: 'B',
            championPool: ['Azir'],
            events: [{ type: 'setFirstSelection', firstSelection: 'green' }],
            cursor: 1,
          }),
        ),
      'INVALID_STATE',
    );
    expectRuleError(
      () =>
        deserializeSeries(
          JSON.stringify({
            format: 'bo5',
            variant: 'global',
            blueTeam: 'A',
            redTeam: 'B',
            championPool: ['Azir'],
            events: [{ type: 'finishGame', winnerSide: 'blue', nextFirstSelection: 'invalid' }],
            cursor: 1,
          }),
        ),
      'INVALID_STATE',
    );
  });
});

describe('team variant side swaps, pool replacement, and legacy game fields', () => {
  it('keys team lockouts by team id across side swaps, allows banning locked champions, and answers red-side pool queries', () => {
    const pool = makePool(80);
    let state = createSeries({
      format: 'bo3',
      variant: 'team',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'LYON',
      championPool: pool,
    });

    state = draftFullGame(state, pool.slice(0, 20));
    // G1 blue picks: Champ7 (idx 6), Champ10 (idx 9), Champ11 (idx 10), Champ18, Champ19
    // G1 red picks: Champ8 (idx 7), Champ9 (idx 8), Champ12 (idx 11), Champ17, Champ20
    expect(lockoutReason(state, 'Champ7')).toBeNull();
    state = finishGame(state, 'blue');

    // Same sides call is a no-op; changing only one side still records an event
    expect(setGameSides(state, 'Cloud9 Kia', 'LYON')).toBe(state);
    expect(setGameSides(state, 'Cloud9 Kia', 'Other Team')).not.toBe(state);
    expect(setGameSides(state, 'Other Team', 'LYON')).not.toBe(state);

    // Swap sides for G2: LYON is blue, Cloud9 Kia is red
    state = swapGameSides(state);
    expect(currentGame(state).blueTeam).toBe('LYON');
    expect(currentGame(state).redTeam).toBe('Cloud9 Kia');

    // Champ7 was picked by Cloud9 Kia in G1, so it is locked only for Cloud9 Kia (now red)
    expect(lockoutReason(state, 'Champ7', 'red')).toEqual({
      gameNumber: 1,
      teamSide: 'blue',
      teamName: 'Cloud9 Kia',
    });
    expect(lockoutReason(state, 'Champ7', 'blue')).toBeNull();

    // Red-side pool query for a Cloud9 Kia player (current red side) locks their G1 picks
    const c9Player: PlayerComfort = {
      playerId: 'p-c9',
      name: 'C9Player',
      role: 'mid',
      champions: ['Champ7', 'Champ8', 'Champ21'],
    };
    const redPools = remainingPool(state, [c9Player], 'red');
    expect(redPools[0]?.remainingChampions).toEqual(['Champ8', 'Champ21']);
    expect(redPools[0]?.lockedOutChampions).toHaveLength(1);
    expect(poolWarnings(state, [c9Player], 3, 'red')[0]?.playerId).toBe('p-c9');

    // Banning a locked-out champion is legal because bans never consume
    state = applyAction(state, 'Champ7');
    expect(currentGame(state).actions[0]?.kind).toBe('ban');
    expect(currentGame(state).actions[0]?.teamId).toBe('LYON');
    for (const champ of ['Champ21', 'Champ22', 'Champ23', 'Champ24', 'Champ25']) {
      state = applyAction(state, champ);
    }

    // LYON picks fresh, then Cloud9 Kia on red cannot pick its own G1 pick Champ10
    expect(currentStep(state)?.side).toBe('blue');
    state = applyAction(state, 'Champ26');
    expect(currentStep(state)?.side).toBe('red');
    expectRuleError(() => applyAction(state, 'Champ10'), 'LOCKED_OUT');

    // Finish G2 with LYON (blue side) winning, swapping sides back for G3
    while (currentStep(state) !== null) {
      const legal = legalActions(state)[0];
      if (legal === undefined) {
        throw new Error('No legal champion left');
      }
      state = applyAction(state, legal);
    }
    state = finishGame(state, 'blue', undefined, {
      blueTeam: 'Cloud9 Kia',
      redTeam: 'LYON',
    });
    expect(seriesScore(state)).toEqual({ blue: 1, red: 1 });
    expect(currentGame(state).blueTeam).toBe('Cloud9 Kia');
    expect(currentGame(state).redTeam).toBe('LYON');

    // swapSides wrapper swaps the current game sides too
    const swapped = swapSides(state);
    expect(currentGame(swapped).blueTeam).toBe('LYON');
    expect(currentGame(swapped).redTeam).toBe('Cloud9 Kia');

    // Sides lock after action 1
    const first = legalActions(state)[0];
    if (first === undefined) {
      throw new Error('Expected legal action');
    }
    const afterAction = applyAction(state, first);
    expectRuleError(() => setGameSides(afterAction, 'A', 'B'), 'INVALID_STATE');

    // Completed series rejects side changes
    const bo1 = finishGame(
      draftFullGame(
        createSeries({
          format: 'bo1',
          variant: 'global',
          blueTeam: 'Cloud9 Kia',
          redTeam: 'LYON',
          championPool: pool,
        }),
        pool.slice(0, 20),
      ),
      'blue',
    );
    expectRuleError(() => setGameSides(bo1, 'A', 'B'), 'SERIES_COMPLETE');
    expectRuleError(() => swapGameSides(bo1), 'SERIES_COMPLETE');
  });

  it('falls back to series teams for games without per-game side fields', () => {
    const pool = makePool(30);
    const state = createSeries({
      format: 'bo3',
      variant: 'team',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'LYON',
      championPool: pool,
    });
    const game = currentGame(state);
    const legacyGame = {
      gameNumber: game.gameNumber,
      firstSelection: game.firstSelection,
      actions: game.actions,
      winnerSide: game.winnerSide,
      finished: game.finished,
    };
    const legacy: SeriesState = {
      ...state,
      games: [legacyGame],
    };
    const first = applyAction(legacy, 'Champ1');
    const second = applyAction(first, 'Champ2');
    expect(currentGame(second).actions[0]?.teamId).toBe('Cloud9 Kia');
    expect(currentGame(second).actions[1]?.teamId).toBe('LYON');
    const player: PlayerComfort = {
      playerId: 'p',
      name: 'P',
      role: 'mid',
      champions: ['Champ1'],
    };
    expect(remainingPool(legacy, [player], 'blue')[0]?.remainingChampions).toEqual(['Champ1']);
  });

  it('replaceChampionPool keeps events and redo history intact', () => {
    const pool = makePool(30);
    let state = createSeries({
      format: 'bo3',
      variant: 'global',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'LYON',
      championPool: pool,
    });
    state = applyAction(state, 'Champ1');
    state = undo(state);
    expect(canRedo(state)).toBe(true);
    const replaced = replaceChampionPool(state, ['Champ2', 'Champ1', 'Champ2']);
    expect(replaced.championPool).toEqual(['Champ2', 'Champ1']);
    expect(replaced.events).toEqual(state.events);
    expect(replaced.cursor).toBe(state.cursor);
    expect(canRedo(replaced)).toBe(true);
    const redone = redo(replaced);
    expect(currentGame(redone).actions[0]?.championId).toBe('Champ1');
  });

  it('round-trips side swap events and rejects malformed side event fields', () => {
    const pool = makePool(30);
    let state = createSeries({
      format: 'bo3',
      variant: 'team',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'LYON',
      championPool: pool,
    });
    state = draftFullGame(state, pool.slice(0, 20));
    state = finishGame(state, 'blue', undefined, {
      blueTeam: 'LYON',
      redTeam: 'Cloud9 Kia',
    });
    state = swapGameSides(state);
    const restored = deserializeSeries(serializeSeries(state));
    expect(restored).toEqual(state);
    expect(currentGame(restored).blueTeam).toBe('Cloud9 Kia');
    expect(currentGame(restored).redTeam).toBe('LYON');

    let withNextFirstSelection = createSeries({
      format: 'bo3',
      variant: 'team',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'LYON',
      championPool: pool,
    });
    withNextFirstSelection = draftFullGame(withNextFirstSelection, pool.slice(0, 20));
    withNextFirstSelection = finishGame(withNextFirstSelection, 'red', 'blue', {
      blueTeam: 'LYON',
      redTeam: 'Cloud9 Kia',
    });
    const restoredNext = deserializeSeries(serializeSeries(withNextFirstSelection));
    expect(restoredNext).toEqual(withNextFirstSelection);
    expect(currentGame(restoredNext).firstSelection).toBe('blue');

    const basePayload = {
      format: 'bo3',
      variant: 'team',
      blueTeam: 'A',
      redTeam: 'B',
      championPool: pool,
      cursor: 1,
    };
    expectRuleError(
      () =>
        deserializeSeries(
          JSON.stringify({
            ...basePayload,
            events: [{ type: 'setGameSides', blueTeam: 'A' }],
          }),
        ),
      'INVALID_STATE',
    );
    expectRuleError(
      () =>
        deserializeSeries(
          JSON.stringify({
            ...basePayload,
            events: [{ type: 'finishGame', winnerSide: 'blue', nextBlueTeam: 'A' }],
          }),
        ),
      'INVALID_STATE',
    );
  });
});
