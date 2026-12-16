import { describe, expect, it } from 'vitest';
import { DEV_FIXTURE_DATA } from '../../core/data.ts';
import type { ChampionRecord } from '../../core/data.ts';
import { applyAction, createSeries, currentGame } from '../../core/rules';
import {
  computeWinBarSnapshot,
  loadWinModelDataset,
  parseWinPrediction,
  resetWinModelCacheForTests,
  resolveSelectorFromModule,
} from './winModelBridge.ts';
import type { WinModelDraftContext, WinModelSelector } from './winModelBridge.ts';

function buildChampionMap(): ReadonlyMap<string, ChampionRecord> {
  const map = new Map<string, ChampionRecord>();
  for (const champ of DEV_FIXTURE_DATA.champions) {
    map.set(champ.id, champ);
  }
  return map;
}

describe('winModelBridge', () => {
  it('returns null placeholder snapshot when model dataset or selector is missing', () => {
    const pool = DEV_FIXTURE_DATA.champions.map((c) => c.id);
    const firstChamp = pool[0] ?? 'Azir';
    const series = applyAction(
      createSeries({
        format: 'bo5',
        variant: 'global',
        blueTeam: 'Cloud9 Kia',
        redTeam: 'LYON',
        championPool: pool,
      }),
      firstChamp,
    );
    const champMap = buildChampionMap();
    const game = currentGame(series);

    const snapshot = computeWinBarSnapshot(
      {
        series,
        data: DEV_FIXTURE_DATA,
        blueTeamId: '47351',
        redTeamId: '54198',
        gameNumber: game.gameNumber,
        firstSelection: game.firstSelection,
        actions: game.actions,
        championMap: champMap,
      },
      null,
      null,
    );

    expect(snapshot.blueWinProb).toBeNull();
    expect(snapshot.bandLo).toBeNull();
    expect(snapshot.bandHi).toBeNull();
    expect(snapshot.lastDelta).toBeNull();
    expect(snapshot.lastActionLabel).toBe(champMap.get(firstChamp)?.name ?? firstChamp);
  });

  it('computes deterministic p, lo..hi band, and delta vs previous action', () => {
    const pool = DEV_FIXTURE_DATA.champions.map((c) => c.id);
    const champ1 = pool[0] ?? 'Azir';
    const champ2 = pool[1] ?? 'Vi';
    const baseSeries = createSeries({
      format: 'bo5',
      variant: 'global',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'LYON',
      championPool: pool,
    });
    const after1 = applyAction(baseSeries, champ1);
    const after2 = applyAction(after1, champ2);
    const champMap = buildChampionMap();

    const mockSelector: WinModelSelector = (ctx: WinModelDraftContext) => {
      const p = 0.5 + ctx.actions.length * 0.031;
      return { p, lo: p - 0.06, hi: p + 0.06 };
    };
    const mockModel: Readonly<Record<string, unknown>> = { version: 1 };

    const snap0 = computeWinBarSnapshot(
      {
        series: baseSeries,
        data: DEV_FIXTURE_DATA,
        blueTeamId: '47351',
        redTeamId: '54198',
        gameNumber: 1,
        firstSelection: 'blue',
        actions: currentGame(baseSeries).actions,
        championMap: champMap,
      },
      mockModel,
      mockSelector,
    );
    expect(snap0.blueWinProb).toBeCloseTo(0.5, 6);
    expect(snap0.bandLo).toBeCloseTo(0.44, 6);
    expect(snap0.bandHi).toBeCloseTo(0.56, 6);
    expect(snap0.lastDelta).toBeNull();
    expect(snap0.lastActionLabel).toBeNull();

    const snap2a = computeWinBarSnapshot(
      {
        series: after2,
        data: DEV_FIXTURE_DATA,
        blueTeamId: '47351',
        redTeamId: '54198',
        gameNumber: 1,
        firstSelection: 'blue',
        actions: currentGame(after2).actions,
        championMap: champMap,
      },
      mockModel,
      mockSelector,
    );
    const snap2b = computeWinBarSnapshot(
      {
        series: after2,
        data: DEV_FIXTURE_DATA,
        blueTeamId: '47351',
        redTeamId: '54198',
        gameNumber: 1,
        firstSelection: 'blue',
        actions: currentGame(after2).actions,
        championMap: champMap,
      },
      mockModel,
      mockSelector,
    );

    expect(snap2a).toEqual(snap2b);
    expect(snap2a.blueWinProb).toBeCloseTo(0.562, 6);
    expect(snap2a.bandLo).toBeCloseTo(0.502, 6);
    expect(snap2a.bandHi).toBeCloseTo(0.622, 6);
    expect(snap2a.lastDelta).toBeCloseTo(0.031, 6);
    expect(snap2a.lastActionLabel).toBe(champMap.get(champ2)?.name ?? champ2);
  });

  it('parses win prediction shapes and resolves selector exports safely', () => {
    expect(parseWinPrediction({ p: 0.55, lo: 0.48, hi: 0.62 })).toEqual({
      p: 0.55,
      lo: 0.48,
      hi: 0.62,
    });
    expect(parseWinPrediction({ blueWinProb: 0.6, band: [0.51, 0.69] })).toEqual({
      p: 0.6,
      lo: 0.51,
      hi: 0.69,
    });
    expect(parseWinPrediction({ p: 0.5, uncertaintyBand: 0.05 })).toEqual({
      p: 0.5,
      lo: 0.45,
      hi: 0.55,
    });
    expect(parseWinPrediction(null)).toBeNull();
    expect(parseWinPrediction({ p: 'bad' })).toBeNull();

    const resolved = resolveSelectorFromModule({
      selectWinProbability: () => ({ p: 0.58, lo: 0.5, hi: 0.66 }),
    });
    expect(resolved).not.toBeNull();

    const throwing = resolveSelectorFromModule({
      selectWinProbability: () => {
        throw new Error('boom');
      },
    });
    expect(throwing).not.toBeNull();
    if (throwing !== null) {
      const series = createSeries({
        format: 'bo1',
        variant: 'none',
        blueTeam: 'A',
        redTeam: 'B',
        championPool: [],
      });
      expect(
        throwing({
          series,
          data: DEV_FIXTURE_DATA,
          model: {},
          elo: null,
          champStrength: null,
          matchups: null,
          blueTeamId: '47351',
          redTeamId: '54198',
          gameNumber: 1,
          firstSelection: 'blue',
          firstSelectionSide: 'blue',
          actions: [],
          bans: [],
          lockedOutChampions: [],
          bluePicks: [],
          redPicks: [],
          blueBans: [],
          redBans: [],
        }),
      ).toBeNull();
    }
  });

  it('feature-detects missing model.json without throwing', async () => {
    resetWinModelCacheForTests();
    const missingFetch: typeof fetch = () => Promise.resolve(new Response('Not Found', { status: 404 }));
    const missing = await loadWinModelDataset(missingFetch);
    expect(missing).toBeNull();

    resetWinModelCacheForTests();
    const okFetch: typeof fetch = () =>
      Promise.resolve(
        new Response(JSON.stringify({ intercept: 0.1 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    const loaded = await loadWinModelDataset(okFetch);
    expect(loaded).toEqual({ intercept: 0.1 });
    resetWinModelCacheForTests();
  });
});
