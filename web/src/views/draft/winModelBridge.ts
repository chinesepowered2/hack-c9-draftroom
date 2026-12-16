import { useEffect, useMemo, useState } from 'react';
import type { ChampionRecord, DraftRoomData } from '../../core/data.ts';
import type { DraftAction, SeriesState, Side } from '../../core/rules';
import {
  buildDatasetsFromDraftRoomData,
  loadWinModelArtifacts,
  selectWinProbability,
} from '../../core/winmodel';
import type { LoadedWinModelArtifacts, WinModelDatasets } from '../../core/winmodel';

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

export function useWinModelBarState(input: WinBarSnapshotInput): WinBarSnapshot {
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

  const datasets = useMemo(
    () => (artifacts === null ? null : assembleWinModelDatasets(artifacts, input.data)),
    [artifacts, input.data],
  );

  return useMemo(
    () => computeWinBarSnapshotFromDatasets(input, datasets),
    [input, datasets],
  );
}
