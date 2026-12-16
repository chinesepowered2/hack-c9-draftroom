import { useEffect, useMemo, useState } from 'react';
import type { ChampionRecord, DraftRoomData } from '../../core/data.ts';
import type { PredictFn } from '../../core/recommend';
import type { DraftAction, SeriesState, Side } from '../../core/rules';
import {
  buildDatasetsFromDraftRoomData,
  loadWinModelArtifacts,
  selectWinProbability,
} from '../../core/winmodel';
import type {
  LoadedWinModelArtifacts,
  MatchupsDataset,
  WinModelDatasets,
  WinPrediction,
  WinSelectorContext,
} from '../../core/winmodel';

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

export interface WinModelBridgeState {
  readonly snapshot: WinBarSnapshot;
  readonly predictFn: PredictFn | null;
  readonly matchups: MatchupsDataset | null;
}

let cachedArtifactsPromise: Promise<LoadedWinModelArtifacts> | null = null;

function resolveDataBaseUrl(): string {
  const baseUrl = import.meta.env.BASE_URL;
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}data`;
}

export function loadWinModelArtifactsForApp(): Promise<LoadedWinModelArtifacts> {
  cachedArtifactsPromise ??= loadWinModelArtifacts({ baseUrl: resolveDataBaseUrl() });
  return cachedArtifactsPromise;
}

export function resetWinModelCacheForTests(): void {
  cachedArtifactsPromise = null;
}

function emptySnapshot(lastActionLabel: string | null): WinBarSnapshot {
  return {
    blueWinProb: null,
    bandLo: null,
    bandHi: null,
    lastDelta: null,
    lastActionLabel,
  };
}

function lastActionLabelFromInput(input: WinBarSnapshotInput): string | null {
  const lastAction = input.actions[input.actions.length - 1];
  if (lastAction === undefined) {
    return null;
  }
  return input.championMap.get(lastAction.championId)?.name ?? lastAction.championId;
}

export function assembleWinModelDatasets(
  artifacts: LoadedWinModelArtifacts,
  data: DraftRoomData,
): WinModelDatasets {
  return buildDatasetsFromDraftRoomData(artifacts, data);
}

export function computeWinBarSnapshotFromDatasets(
  input: WinBarSnapshotInput,
  datasets: WinModelDatasets | null,
): WinBarSnapshot {
  if (datasets === null || datasets.model === null) {
    return emptySnapshot(lastActionLabelFromInput(input));
  }

  const reading = selectWinProbability(input.series, datasets, {
    blueTeamId: input.blueTeamId,
    redTeamId: input.redTeamId,
    firstSelectionSide: input.firstSelection,
  });

  if (!reading.available) {
    return emptySnapshot(lastActionLabelFromInput(input));
  }

  const lastActionLabel =
    reading.lastActionChampionId === null
      ? null
      : (input.championMap.get(reading.lastActionChampionId)?.name ??
        reading.lastActionChampionId);

  return {
    blueWinProb: reading.p,
    bandLo: reading.lo,
    bandHi: reading.hi,
    lastDelta: reading.delta,
    lastActionLabel,
  };
}

export function computeWinBarSnapshot(
  input: WinBarSnapshotInput,
  artifacts: LoadedWinModelArtifacts | null,
): WinBarSnapshot {
  if (artifacts === null) {
    return emptySnapshot(lastActionLabelFromInput(input));
  }
  const datasets = assembleWinModelDatasets(artifacts, input.data);
  return computeWinBarSnapshotFromDatasets(input, datasets);
}

export function createWinPredictFn(
  datasets: WinModelDatasets | null,
  context: WinSelectorContext,
): PredictFn | null {
  if (datasets === null || datasets.model === null) {
    return null;
  }
  return (state: SeriesState): WinPrediction | null => {
    const reading = selectWinProbability(state, datasets, context);
    if (!reading.available) {
      return null;
    }
    return { p: reading.p, lo: reading.lo, hi: reading.hi };
  };
}

function useWinModelDatasets(data: DraftRoomData): WinModelDatasets | null {
  const [artifacts, setArtifacts] = useState<LoadedWinModelArtifacts | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadWinModelArtifactsForApp().then((loaded) => {
      if (!cancelled) {
        setArtifacts(loaded);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return useMemo(
    () => (artifacts === null ? null : assembleWinModelDatasets(artifacts, data)),
    [artifacts, data],
  );
}

export function useWinModelBridge(input: WinBarSnapshotInput): WinModelBridgeState {
  const datasets = useWinModelDatasets(input.data);
  const snapshot = useMemo(
    () => computeWinBarSnapshotFromDatasets(input, datasets),
    [input, datasets],
  );
  const predictFn = useMemo(
    () =>
      createWinPredictFn(datasets, {
        blueTeamId: input.blueTeamId,
        redTeamId: input.redTeamId,
        firstSelectionSide: input.firstSelection,
      }),
    [datasets, input.blueTeamId, input.redTeamId, input.firstSelection],
  );
  const matchups = datasets === null ? null : datasets.matchups;
  return useMemo(
    () => ({ snapshot, predictFn, matchups }),
    [snapshot, predictFn, matchups],
  );
}

export function useWinModelBarState(input: WinBarSnapshotInput): WinBarSnapshot {
  return useWinModelBridge(input).snapshot;
}
