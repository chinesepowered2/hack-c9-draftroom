import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseDemoSeries } from '../../core/data.ts';
import { currentGame, currentStep, lockoutReason } from '../../core/rules';
import {
  buildReplaySeriesState,
  canReplayNext,
  canReplayPrev,
  collectReplayLockouts,
  formatReplayChipLabel,
  formatReplayOptionLabel,
  getReplayGameOurSide,
  stepReplayNext,
  stepReplayPrev,
} from './replayState.ts';

function loadRealDemoSeries() {
  const filePath = resolve(process.cwd(), 'public/data/demo_series.json');
  const raw: unknown = JSON.parse(readFileSync(filePath, 'utf8'));
  const parsed = parseDemoSeries(raw);
  if (parsed.value === null) {
    throw new Error(`Failed to parse demo_series.json: ${parsed.error ?? 'unknown error'}`);
  }
  return parsed.value;
}

describe('replayState against real demo_series.json', () => {
  const demoSeries = loadRealDemoSeries();

  it('formats the replay chip and picker option labels accurately', () => {
    expect(formatReplayChipLabel(demoSeries, 1)).toBe('REPLAY: LCS Split 3 Playoffs 2026, G1');
    expect(formatReplayChipLabel(demoSeries, 4)).toBe('REPLAY: LCS Split 3 Playoffs 2026, G4');
    expect(formatReplayOptionLabel(demoSeries)).toBe('C9 Kia vs LYON, Split 3 Playoffs');
  });

  it('steps next and prev across all 4 games and boundaries cleanly', () => {
    const start = { gameIndex: 0, actionCount: 0 };
    expect(canReplayPrev(start)).toBe(false);
    expect(canReplayNext(demoSeries, start)).toBe(true);
    expect(stepReplayPrev(demoSeries, start)).toEqual(start);

    const after1 = stepReplayNext(demoSeries, start);
    expect(after1).toEqual({ gameIndex: 0, actionCount: 1 });
    expect(stepReplayPrev(demoSeries, after1)).toEqual(start);

    // Stepping next from G1 20/20 moves to G2 0/20
    const endG1 = { gameIndex: 0, actionCount: 20 };
    const startG2 = stepReplayNext(demoSeries, endG1);
    expect(startG2).toEqual({ gameIndex: 1, actionCount: 0 });
    expect(stepReplayPrev(demoSeries, startG2)).toEqual(endG1);

    // End of G4 is terminal
    const endG4 = { gameIndex: 3, actionCount: 20 };
    expect(canReplayNext(demoSeries, endG4)).toBe(false);
    expect(stepReplayNext(demoSeries, endG4)).toEqual(endG4);
  });

  it('replays all 4 games with exact red-first order, side swaps, and cumulative Fearless lockouts', () => {
    // G1: LYON blue, C9 red, red-first
    const g1Game = demoSeries.games[0];
    const g2Game = demoSeries.games[1];
    if (g1Game === undefined || g2Game === undefined) {
      throw new Error('Expected G1 and G2 in demo_series.json');
    }
    expect(getReplayGameOurSide(g1Game)).toBe('red');
    expect(getReplayGameOurSide(g2Game)).toBe('blue');

    const g1Step1 = buildReplaySeriesState(demoSeries, { gameIndex: 0, actionCount: 1 }, []);
    expect(currentGame(g1Step1).firstSelection).toBe('red');
    expect(currentGame(g1Step1).actions[0]?.side).toBe('red');
    expect(currentGame(g1Step1).actions[0]?.kind).toBe('ban');
    expect(currentStep(g1Step1)?.side).toBe('blue');

    // G2 start: 10 global lockouts from G1, exact team attribution in collectReplayLockouts
    const g2Start = buildReplaySeriesState(demoSeries, { gameIndex: 1, actionCount: 0 }, []);
    expect(currentGame(g2Start).gameNumber).toBe(2);
    expect(currentGame(g2Start).firstSelection).toBe('red');
    const g2Lockouts = collectReplayLockouts(demoSeries, 1);
    expect(g2Lockouts).toHaveLength(10);
    // Lucian was picked by LYON on blue in G1
    const lucian = g2Lockouts.find((e) => e.championName === 'Lucian');
    expect(lucian?.teamName).toBe('LYON');
    expect(lucian?.gameNumber).toBe(1);
    if (lucian !== undefined) {
      expect(lockoutReason(g2Start, lucian.championId)).not.toBeNull();
    }

    // G4 full: 30 prior lockouts from G1..G3 and all 20 G4 actions applied cleanly
    const g4Full = buildReplaySeriesState(demoSeries, { gameIndex: 3, actionCount: 20 }, []);
    expect(currentGame(g4Full).gameNumber).toBe(4);
    expect(currentGame(g4Full).actions).toHaveLength(20);
    expect(collectReplayLockouts(demoSeries, 3)).toHaveLength(30);
  });
});
