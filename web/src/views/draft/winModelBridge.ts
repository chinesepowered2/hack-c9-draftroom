import { useEffect, useMemo, useState } from 'react';
import type { ChampionRecord, DraftRoomData } from '../../core/data.ts';
import type { DraftAction, SeriesState, Side } from '../../core/rules';

export interface WinPrediction {
  readonly p: number;
  readonly lo: number;
  readonly hi: number;
}

export interface WinModelDraftContext {
  readonly series: SeriesState;
  readonly data: DraftRoomData;
  readonly model: Readonly<Record<string, unknown>>;
  readonly elo: Readonly<Record<string, unknown>> | null;
  readonly champStrength: Readonly<Record<string, unknown>> | null;
  readonly matchups: Readonly<Record<string, unknown>> | null;
  readonly blueTeamId: string;
  readonly redTeamId: string;
  readonly gameNumber: number;
  readonly firstSelection: Side;
  readonly firstSelectionSide: Side;
  readonly actions: readonly DraftAction[];
  readonly bans: readonly string[];
  readonly lockedOutChampions: readonly string[];
  readonly bluePicks: readonly string[];
  readonly redPicks: readonly string[];
  readonly blueBans: readonly string[];
  readonly redBans: readonly string[];
}

export type WinModelSelector = (context: WinModelDraftContext) => WinPrediction | null;

export interface WinBarSnapshotInput {
  readonly series: SeriesState;
  readonly data: DraftRoomData;
  readonly blueTeamId: string;
  readonly redTeamId: string;
  readonly gameNumber: number;
  readonly firstSelection: Side;
  readonly actions: readonly DraftAction[];
  readonly championMap: ReadonlyMap<string, ChampionRecord>;
}

export interface WinBarSnapshot {
  readonly blueWinProb: number | null;
  readonly bandLo: number | null;
  readonly bandHi: number | null;
  readonly lastDelta: number | null;
  readonly lastActionLabel: string | null;
}

type RawSelectorFn = (arg0: unknown, arg1?: unknown) => unknown;

const SELECTOR_EXPORT_NAMES: readonly string[] = [
  'selectWinProbability',
  'selectDraftWinProbability',
  'predictWinProbability',
  'predictDraftWin',
  'predict',
  'scoreDraft',
  'default',
];

const SELECTOR_MODULES: Readonly<Record<string, unknown>> = import.meta.glob(
  '../../core/winmodel/selector.ts',
  { eager: true },
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isRawSelectorFn(value: unknown): value is RawSelectorFn {
  return typeof value === 'function';
}

function clampUnit(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function parseWinPrediction(raw: unknown): WinPrediction | null {
  if (!isRecord(raw)) {
    return null;
  }

  const pCandidate = raw['p'] ?? raw['prob'] ?? raw['blueWinProb'];
  if (!isFiniteNumber(pCandidate)) {
    return null;
  }

  let loCandidate: unknown = raw['lo'] ?? raw['low'] ?? raw['bandLo'];
  let hiCandidate: unknown = raw['hi'] ?? raw['high'] ?? raw['bandHi'];

  const band = raw['band'];
  if (Array.isArray(band) && band.length >= 2) {
    loCandidate = loCandidate ?? band[0];
    hiCandidate = hiCandidate ?? band[1];
  }

  const p = clampUnit(pCandidate);
  const halfWidth = raw['uncertaintyBand'];
  if (!isFiniteNumber(loCandidate) || !isFiniteNumber(hiCandidate)) {
    if (isFiniteNumber(halfWidth)) {
      return {
        p,
        lo: clampUnit(p - Math.abs(halfWidth)),
        hi: clampUnit(p + Math.abs(halfWidth)),
      };
    }
    return { p, lo: p, hi: p };
  }

  const lo = clampUnit(Math.min(loCandidate, hiCandidate));
  const hi = clampUnit(Math.max(loCandidate, hiCandidate));
  return { p, lo, hi };
}

export function resolveSelectorFromModule(mod: unknown): WinModelSelector | null {
  if (!isRecord(mod)) {
    return null;
  }
  for (const name of SELECTOR_EXPORT_NAMES) {
    const candidate = mod[name];
    if (isRawSelectorFn(candidate)) {
      return (context: WinModelDraftContext): WinPrediction | null => {
        try {
          const result = candidate(context, context.model);
          return parseWinPrediction(result);
        } catch {
          return null;
        }
      };
    }
  }
  return null;
}

function discoverBundledSelector(): WinModelSelector | null {
  for (const mod of Object.values(SELECTOR_MODULES)) {
    const resolved = resolveSelectorFromModule(mod);
    if (resolved !== null) {
      return resolved;
    }
  }
  return null;
}

const BUNDLED_SELECTOR: WinModelSelector | null = discoverBundledSelector();

export interface LoadedWinModelArtifacts {
  readonly model: Readonly<Record<string, unknown>>;
  readonly elo: Readonly<Record<string, unknown>> | null;
  readonly champStrength: Readonly<Record<string, unknown>> | null;
  readonly matchups: Readonly<Record<string, unknown>> | null;
}

let cachedModelPromise: Promise<LoadedWinModelArtifacts | null> | null = null;

function resolveDataUrl(filename: string): string {
  const baseUrl = import.meta.env.BASE_URL;
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}data/${filename}`;
}

async function fetchJsonRecord(
  fetchImpl: typeof fetch,
  filename: string,
): Promise<Readonly<Record<string, unknown>> | null> {
  try {
    const response = await fetchImpl(resolveDataUrl(filename));
    if (!response.ok) {
      return null;
    }
    const parsed: unknown = await response.json();
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function extractModelFromData(data: DraftRoomData): Readonly<Record<string, unknown>> | null {
  if (isRecord(data)) {
    const embedded = data['model'];
    if (isRecord(embedded)) {
      return embedded;
    }
  }
  return null;
}

export function loadWinModelArtifacts(
  fetchImpl: typeof fetch = fetch,
): Promise<LoadedWinModelArtifacts | null> {
  if (cachedModelPromise !== null) {
    return cachedModelPromise;
  }

  cachedModelPromise = (async () => {
    const model = await fetchJsonRecord(fetchImpl, 'model.json');
    if (model === null) {
      return null;
    }
    const [elo, champStrength, matchups] = await Promise.all([
      fetchJsonRecord(fetchImpl, 'elo.json'),
      fetchJsonRecord(fetchImpl, 'champ_strength.json'),
      fetchJsonRecord(fetchImpl, 'matchups.json'),
    ]);
    return { model, elo, champStrength, matchups };
  })();

  return cachedModelPromise;
}

export async function loadWinModelDataset(
  fetchImpl: typeof fetch = fetch,
): Promise<Readonly<Record<string, unknown>> | null> {
  const artifacts = await loadWinModelArtifacts(fetchImpl);
  return artifacts?.model ?? null;
}

export function resetWinModelCacheForTests(): void {
  cachedModelPromise = null;
}

function collectSeriesLockouts(series: SeriesState): readonly string[] {
  const locked = new Set<string>();
  for (const game of series.games) {
    if (!game.finished) {
      continue;
    }
    for (const action of game.actions) {
      if (action.kind === 'pick') {
        locked.add(action.championId);
      }
    }
  }
  return Array.from(locked);
}

function buildContext(
  input: WinBarSnapshotInput,
  artifacts: LoadedWinModelArtifacts,
  actions: readonly DraftAction[],
): WinModelDraftContext {
  const bluePicks: string[] = [];
  const redPicks: string[] = [];
  const blueBans: string[] = [];
  const redBans: string[] = [];
  const bans: string[] = [];

  for (const action of actions) {
    if (action.kind === 'pick') {
      if (action.side === 'blue') {
        bluePicks.push(action.championId);
      } else {
        redPicks.push(action.championId);
      }
    } else {
      bans.push(action.championId);
      if (action.side === 'blue') {
        blueBans.push(action.championId);
      } else {
        redBans.push(action.championId);
      }
    }
  }

  return {
    series: input.series,
    data: input.data,
    model: artifacts.model,
    elo: artifacts.elo,
    champStrength: artifacts.champStrength,
    matchups: artifacts.matchups,
    blueTeamId: input.blueTeamId,
    redTeamId: input.redTeamId,
    gameNumber: input.gameNumber,
    firstSelection: input.firstSelection,
    firstSelectionSide: input.firstSelection,
    actions,
    bans,
    lockedOutChampions: collectSeriesLockouts(input.series),
    bluePicks,
    redPicks,
    blueBans,
    redBans,
  };
}

function isLoadedWinModelArtifacts(
  value: Readonly<Record<string, unknown>> | LoadedWinModelArtifacts,
): value is LoadedWinModelArtifacts {
  return (
    'model' in value &&
    isRecord(value.model) &&
    'elo' in value &&
    'champStrength' in value &&
    'matchups' in value
  );
}

export function computeWinBarSnapshot(
  input: WinBarSnapshotInput,
  model: Readonly<Record<string, unknown>> | LoadedWinModelArtifacts | null,
  selector: WinModelSelector | null = BUNDLED_SELECTOR,
): WinBarSnapshot {
  const lastAction = input.actions[input.actions.length - 1];
  const lastActionLabel =
    lastAction !== undefined
      ? (input.championMap.get(lastAction.championId)?.name ?? lastAction.championId)
      : null;

  if (model === null || selector === null) {
    return {
      blueWinProb: null,
      bandLo: null,
      bandHi: null,
      lastDelta: null,
      lastActionLabel,
    };
  }

  const artifacts: LoadedWinModelArtifacts = isLoadedWinModelArtifacts(model)
    ? model
    : {
        model,
        elo: null,
        champStrength: null,
        matchups: null,
      };

  const currentPred = selector(buildContext(input, artifacts, input.actions));
  if (currentPred === null) {
    return {
      blueWinProb: null,
      bandLo: null,
      bandHi: null,
      lastDelta: null,
      lastActionLabel,
    };
  }

  let lastDelta: number | null = null;
  if (input.actions.length > 0) {
    const prevActions = input.actions.slice(0, input.actions.length - 1);
    const prevPred = selector(buildContext(input, artifacts, prevActions));
    if (prevPred !== null) {
      lastDelta = currentPred.p - prevPred.p;
    }
  }

  return {
    blueWinProb: currentPred.p,
    bandLo: currentPred.lo,
    bandHi: currentPred.hi,
    lastDelta,
    lastActionLabel,
  };
}

export function useWinModelBarState(
  input: WinBarSnapshotInput,
  selectorOverride?: WinModelSelector | null,
): WinBarSnapshot {
  const embeddedModel = extractModelFromData(input.data);
  const [fetchedArtifacts, setFetchedArtifacts] = useState<LoadedWinModelArtifacts | null>(null);

  useEffect(() => {
    if (embeddedModel !== null) {
      return;
    }
    let cancelled = false;
    void loadWinModelArtifacts().then((loaded) => {
      if (!cancelled) {
        setFetchedArtifacts(loaded);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [embeddedModel]);

  const activeModel: Readonly<Record<string, unknown>> | LoadedWinModelArtifacts | null =
    embeddedModel ?? fetchedArtifacts;
  const activeSelector =
    selectorOverride !== undefined ? selectorOverride : BUNDLED_SELECTOR;

  return useMemo(
    () => computeWinBarSnapshot(input, activeModel, activeSelector),
    [input, activeModel, activeSelector],
  );
}
