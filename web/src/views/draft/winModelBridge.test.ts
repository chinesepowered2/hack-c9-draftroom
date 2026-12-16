import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEV_FIXTURE_DATA, loadDraftRoomData } from '../../core/data.ts';
import type { ChampionRecord } from '../../core/data.ts';
import { applyAction, createSeries, currentGame } from '../../core/rules';
import { loadWinModelArtifacts } from '../../core/winmodel';
import type { LoadedWinModelArtifacts } from '../../core/winmodel';
import { computeWinBarSnapshot } from './winModelBridge.ts';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DATA_DIR = path.resolve(CURRENT_DIR, '../../../public/data');

function createFsFetcher(dataDir: string): typeof fetch {
  return async (input: string | URL | Request): Promise<Response> => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.pathname
          : input.url;
    const filename = path.basename(rawUrl);
    const fullPath = path.join(dataDir, filename);
    try {
      const text = await readFile(fullPath, 'utf-8');
      return new Response(text, {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  };
}

function buildChampionMap(champions: readonly ChampionRecord[]): ReadonlyMap<string, ChampionRecord> {
  const map = new Map<string, ChampionRecord>();
  for (const champ of champions) {
    map.set(champ.id, champ);
  }
  return map;
}

async function loadRealArtifacts(): Promise<LoadedWinModelArtifacts> {
  return loadWinModelArtifacts({
    baseUrl: '/data',
    fetchFn: createFsFetcher(PUBLIC_DATA_DIR),
  });
}

describe('winModelBridge', () => {
  it('returns placeholder snapshot only when model artifacts are missing', async () => {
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
    const champMap = buildChampionMap(DEV_FIXTURE_DATA.champions);
    const game = currentGame(series);
    const input = {
      series,
      data: DEV_FIXTURE_DATA,
      blueTeamId: '47351',
      redTeamId: '54198',
      gameNumber: game.gameNumber,
      firstSelection: game.firstSelection,
      actions: game.actions,
      championMap: champMap,
    };

    const missingFetch: typeof fetch = () =>
      Promise.resolve(new Response('Not Found', { status: 404 }));
    const missingArtifacts = await loadWinModelArtifacts({
      baseUrl: '/data',
      fetchFn: missingFetch,
    });
    expect(missingArtifacts.model).toBeNull();

    for (const artifacts of [null, missingArtifacts]) {
      const snapshot = computeWinBarSnapshot(input, artifacts);
      expect(snapshot.blueWinProb).toBeNull();
      expect(snapshot.bandLo).toBeNull();
      expect(snapshot.bandHi).toBeNull();
      expect(snapshot.lastDelta).toBeNull();
      expect(snapshot.lastActionLabel).toBe(champMap.get(firstChamp)?.name ?? firstChamp);
    }
  });

  it('computes deterministic p, lo..hi band, and delta vs previous action', async () => {
    const artifacts = await loadRealArtifacts();
    expect(artifacts.model).not.toBeNull();
    expect(artifacts.diagnostics).toEqual([]);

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
    const after2 = applyAction(applyAction(baseSeries, champ1), champ2);
    const champMap = buildChampionMap(DEV_FIXTURE_DATA.champions);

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
      artifacts,
    );
    expect(snap0.blueWinProb).not.toBeNull();
    expect(snap0.bandLo).not.toBeNull();
    expect(snap0.bandHi).not.toBeNull();
    expect(snap0.lastDelta).toBeNull();
    expect(snap0.lastActionLabel).toBeNull();
    if (snap0.blueWinProb !== null && snap0.bandLo !== null && snap0.bandHi !== null) {
      expect(snap0.bandLo).toBeLessThanOrEqual(snap0.blueWinProb);
      expect(snap0.bandHi).toBeGreaterThanOrEqual(snap0.blueWinProb);
    }

    const gameAfter2 = currentGame(after2);
    const inputAfter2 = {
      series: after2,
      data: DEV_FIXTURE_DATA,
      blueTeamId: '47351',
      redTeamId: '54198',
      gameNumber: gameAfter2.gameNumber,
      firstSelection: gameAfter2.firstSelection,
      actions: gameAfter2.actions,
      championMap: champMap,
    };
    const snap2a = computeWinBarSnapshot(inputAfter2, artifacts);
    const snap2b = computeWinBarSnapshot(inputAfter2, artifacts);

    expect(snap2a).toEqual(snap2b);
    expect(snap2a.lastDelta).not.toBeNull();
    expect(snap2a.lastActionLabel).toBe(champMap.get(champ2)?.name ?? champ2);
    if (snap2a.blueWinProb !== null && snap2a.bandLo !== null && snap2a.bandHi !== null) {
      expect(snap2a.bandLo).toBeLessThanOrEqual(snap2a.blueWinProb);
      expect(snap2a.bandHi).toBeGreaterThanOrEqual(snap2a.blueWinProb);
    }
  });

  it('uses real exported artifacts to score a sample 6-action draft', async () => {
    const artifacts = await loadRealArtifacts();
    expect(artifacts.model).not.toBeNull();
    expect(artifacts.diagnostics).toEqual([]);

    const data = await loadDraftRoomData('/data', createFsFetcher(PUBLIC_DATA_DIR));
    const pool = data.champions.map((c) => c.id);
    let series = createSeries({
      format: 'bo5',
      variant: 'global',
      blueTeam: 'Cloud9 Kia',
      redTeam: 'LYON',
      championPool: pool,
    });
    for (const championId of pool.slice(0, 6)) {
      series = applyAction(series, championId);
    }
    const game = currentGame(series);
    const championMap = buildChampionMap(data.champions);

    const snapshot = computeWinBarSnapshot(
      {
        series,
        data,
        blueTeamId: '47351',
        redTeamId: '54198',
        gameNumber: game.gameNumber,
        firstSelection: game.firstSelection,
        actions: game.actions,
        championMap,
      },
      artifacts,
    );

    const p = snapshot.blueWinProb;
    const lo = snapshot.bandLo;
    const hi = snapshot.bandHi;
    expect(p).not.toBeNull();
    expect(lo).not.toBeNull();
    expect(hi).not.toBeNull();
    if (p === null || lo === null || hi === null) {
      throw new Error('Expected numeric win probability band');
    }
    expect(Number.isFinite(p)).toBe(true);
    expect(p).toBeGreaterThan(0);
    expect(p).toBeLessThan(1);
    expect(lo).toBeLessThanOrEqual(p);
    expect(p).toBeLessThanOrEqual(hi);
    expect(snapshot.lastActionLabel).not.toBeNull();
  });
});
