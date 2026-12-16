import type {
  DataManifest,
  FirstObjectiveCounts,
  MacroObjectiveTeamRecord,
  MacroPathEntry,
} from '../data.ts';

export const MACRO_LOW_SAMPLE_N = 5;
export const MACRO_BIN_SECONDS = 30;
export const MACRO_MAX_SECONDS = 1200;
export const DEFAULT_MACRO_WINDOW_LABEL = 'All patches';

export type MacroObjectiveKey = 'grub' | 'dragon' | 'herald';
export const MACRO_OBJECTIVE_KEYS: readonly MacroObjectiveKey[] = ['grub', 'dragon', 'herald'];

export const MACRO_OBJECTIVE_LABELS: Readonly<Record<MacroObjectiveKey, string>> = {
  grub: 'Grubs',
  dragon: 'Dragons',
  herald: 'Heralds',
};

export interface MacroWindowMeta {
  readonly windowLabel: string;
  readonly n: number;
  readonly lowSample: boolean;
}

export function isMacroLowSample(n: number): boolean {
  return !Number.isFinite(n) || n < MACRO_LOW_SAMPLE_N;
}

export function macroWindowLabel(manifest: Pick<DataManifest, 'patchWindows'>): string {
  const windows = manifest.patchWindows;
  if (windows.length === 0) {
    return DEFAULT_MACRO_WINDOW_LABEL;
  }
  const first = windows[0];
  const last = windows[windows.length - 1];
  if (first === undefined || last === undefined) {
    return DEFAULT_MACRO_WINDOW_LABEL;
  }
  if (first.id === last.id) {
    return first.id;
  }
  return `${first.id} to ${last.id}`;
}

export interface MacroCell {
  readonly gx: number;
  readonly gy: number;
  readonly count: number;
  readonly share: number;
}

export interface TopCellsViewModel extends MacroWindowMeta {
  readonly cells: readonly MacroCell[];
  readonly maxCount: number;
  readonly totalCount: number;
}

export function topCells(
  entry: MacroPathEntry,
  k: number,
  windowLabel: string = DEFAULT_MACRO_WINDOW_LABEL,
): TopCellsViewModel {
  const limit = Number.isFinite(k) ? Math.max(0, Math.floor(k)) : 0;
  let totalCount = 0;
  for (const cell of entry.cells) {
    if (cell[2] > 0) {
      totalCount += cell[2];
    }
  }
  const sorted = [...entry.cells]
    .filter((cell) => cell[2] > 0)
    .sort((a, b) => b[2] - a[2] || a[1] - b[1] || a[0] - b[0]);
  const cells = sorted.slice(0, limit).map(([gx, gy, count]) => ({
    gx,
    gy,
    count,
    share: totalCount > 0 ? count / totalCount : 0,
  }));
  return {
    windowLabel,
    n: entry.games,
    lowSample: isMacroLowSample(entry.games),
    cells,
    maxCount: cells[0]?.count ?? 0,
    totalCount,
  };
}

export interface ModalPathArrow {
  readonly fromGx: number;
  readonly fromGy: number;
  readonly toGx: number;
  readonly toGy: number;
}

export type ModalPathMode = 'top' | 'bot' | 'tie' | 'unknown';

export interface ModalPathViewModel extends MacroWindowMeta {
  readonly nodes: readonly MacroCell[];
  readonly arrows: readonly ModalPathArrow[];
  readonly mode: ModalPathMode;
  readonly startSide: 'top' | 'bot' | null;
}

function startAnchor(entry: MacroPathEntry, startSide: 'top' | 'bot'): MacroCell {
  const gx = startSide === 'top' ? 4 : 14;
  const gy = startSide === 'top' ? 14 : 4;
  if (entry.side === 'blue') {
    return {gx, gy, count: 0, share: 0};
  }
  return {
    gx: startSide === 'top' ? 14 : 18,
    gy: startSide === 'top' ? 18 : 14,
    count: 0,
    share: 0,
  };
}

function orderFromAnchor(cells: readonly MacroCell[], anchor: MacroCell): readonly MacroCell[] {
  const remaining = [...cells];
  const ordered: MacroCell[] = [];
  let current: MacroCell = anchor;
  while (remaining.length > 0) {
    let bestIndex = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let i = 0; i < remaining.length; i += 1) {
      const candidate = remaining[i];
      if (candidate === undefined) {
        continue;
      }
      const distance = Math.hypot(candidate.gx - current.gx, candidate.gy - current.gy);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = i;
      }
    }
    const next = remaining.splice(bestIndex, 1)[0];
    if (next === undefined) {
      break;
    }
    ordered.push(next);
    current = next;
  }
  return ordered;
}

/**
 * Exported cells aggregate the first 240 seconds of the path. The arrow chain
 * connects the top-3 density cells in start-side order so the overlay stays
 * readable without inventing per-minute timestamps.
 *
 * Mode is deterministic from clamped start counts:
 * - unknownStarts strictly greater than both topStarts and botStarts -> 'unknown'
 * - topStarts > botStarts -> 'top'
 * - botStarts > topStarts -> 'bot'
 * - otherwise (including equal top and bot counts, and all-zero samples) -> 'tie'
 *
 * Only 'top' and 'bot' order nodes from a side anchor and emit arrows. Tie and
 * unknown samples keep the density cells in count order and emit no arrows so
 * the selector never invents a direction.
 */
export function modalPathArrows(
  entry: MacroPathEntry,
  windowLabel: string = DEFAULT_MACRO_WINDOW_LABEL,
): ModalPathViewModel {
  const topStarts = Math.max(0, entry.topStarts);
  const botStarts = Math.max(0, entry.botStarts);
  const unknownStarts = Math.max(0, entry.unknownStarts);
  let mode: ModalPathMode;
  if (unknownStarts > topStarts && unknownStarts > botStarts) {
    mode = 'unknown';
  } else if (topStarts > botStarts) {
    mode = 'top';
  } else if (botStarts > topStarts) {
    mode = 'bot';
  } else {
    mode = 'tie';
  }
  const top = topCells(entry, 3, windowLabel);
  const startSide: 'top' | 'bot' | null =
    mode === 'top' || mode === 'bot' ? mode : null;
  const nodes =
    startSide === null ? top.cells : orderFromAnchor(top.cells, startAnchor(entry, startSide));
  const arrows: ModalPathArrow[] = [];
  if (startSide !== null) {
    for (let i = 1; i < nodes.length; i += 1) {
      const previous = nodes[i - 1];
      const current = nodes[i];
      if (previous === undefined || current === undefined) {
        continue;
      }
      arrows.push({
        fromGx: previous.gx,
        fromGy: previous.gy,
        toGx: current.gx,
        toGy: current.gy,
      });
    }
  }
  return {
    windowLabel,
    n: entry.games,
    lowSample: isMacroLowSample(entry.games),
    nodes,
    arrows,
    mode,
    startSide,
  };
}

export interface StartSideSplitViewModel extends MacroWindowMeta {
  readonly topStarts: number;
  readonly botStarts: number;
  readonly unknownStarts: number;
  readonly topShare: number | null;
  readonly botShare: number | null;
}

export function startSideSplit(
  entries: readonly MacroPathEntry[],
  windowLabel: string = DEFAULT_MACRO_WINDOW_LABEL,
): StartSideSplitViewModel {
  let topStarts = 0;
  let botStarts = 0;
  let unknownStarts = 0;
  for (const entry of entries) {
    topStarts += Math.max(0, entry.topStarts);
    botStarts += Math.max(0, entry.botStarts);
    unknownStarts += Math.max(0, entry.unknownStarts);
  }
  const n = topStarts + botStarts + unknownStarts;
  return {
    windowLabel,
    n,
    lowSample: isMacroLowSample(n),
    topStarts,
    botStarts,
    unknownStarts,
    topShare: n > 0 ? topStarts / n : null,
    botShare: n > 0 ? botStarts / n : null,
  };
}

export type FirstObjectiveKey = keyof FirstObjectiveCounts;

export interface ObjectiveShareItem {
  readonly key: FirstObjectiveKey;
  readonly label: string;
  readonly count: number;
  readonly share: number | null;
}

export interface ObjectiveDistributionViewModel extends MacroWindowMeta {
  readonly counts: FirstObjectiveCounts;
  readonly items: readonly ObjectiveShareItem[];
  readonly grubShare: number | null;
}

const OBJECTIVE_ITEMS: readonly {key: FirstObjectiveKey; label: string}[] = [
  {key: 'grub', label: 'Grubs'},
  {key: 'dragon', label: 'Dragons'},
  {key: 'herald', label: 'Heralds'},
  {key: 'none', label: 'None'},
];

export function objectiveDistribution(
  team: MacroObjectiveTeamRecord,
  windowLabel: string = DEFAULT_MACRO_WINDOW_LABEL,
): ObjectiveDistributionViewModel {
  const counts = team.firstObj;
  const total = counts.grub + counts.dragon + counts.herald + counts.none;
  const items = OBJECTIVE_ITEMS.map((item) => {
    const count = counts[item.key];
    return {
      key: item.key,
      label: item.label,
      count,
      share: total > 0 ? count / total : null,
    };
  });
  const grubItem = items.find((item) => item.key === 'grub');
  return {
    windowLabel,
    n: total,
    lowSample: isMacroLowSample(total),
    counts,
    items,
    grubShare: grubItem?.share ?? null,
  };
}

export interface TimingHistogramBin {
  readonly startSeconds: number;
  readonly endSeconds: number;
  readonly count: number;
  readonly share: number | null;
}

export interface TimingHistogramViewModel extends MacroWindowMeta {
  readonly objective: MacroObjectiveKey;
  readonly binSeconds: number;
  readonly maxSeconds: number;
  readonly bins: readonly TimingHistogramBin[];
  readonly maxCount: number;
  readonly peakStartSeconds: number | null;
}

export function timingHistogram(
  team: MacroObjectiveTeamRecord,
  objective: MacroObjectiveKey,
  windowLabel: string = DEFAULT_MACRO_WINDOW_LABEL,
): TimingHistogramViewModel {
  const binSeconds = MACRO_BIN_SECONDS;
  const maxSeconds = MACRO_MAX_SECONDS;
  const binCount = Math.ceil(maxSeconds / binSeconds);
  const counts = new Array<number>(binCount).fill(0);
  const histogram = team.timingHist[objective];
  if (histogram !== undefined) {
    for (const [key, rawCount] of Object.entries(histogram)) {
      if (!Number.isFinite(rawCount) || rawCount <= 0) {
        continue;
      }
      const seconds = Number(key);
      if (!Number.isFinite(seconds) || seconds < 0 || seconds > maxSeconds) {
        continue;
      }
      const rawIndex = Math.floor(seconds / binSeconds);
      const index = Math.min(binCount - 1, Math.max(0, rawIndex));
      counts[index] = (counts[index] ?? 0) + rawCount;
    }
  }
  let n = 0;
  let maxCount = 0;
  let peakStartSeconds: number | null = null;
  const bins = counts.map((count, index) => {
    n += count;
    if (count > maxCount) {
      maxCount = count;
      peakStartSeconds = index * binSeconds;
    }
    return {
      startSeconds: index * binSeconds,
      endSeconds: index * binSeconds + binSeconds,
      count,
      share: 0,
    };
  });
  const binsWithShare = bins.map((bin) => ({
    ...bin,
    share: n > 0 ? bin.count / n : null,
  }));
  return {
    windowLabel,
    n,
    lowSample: isMacroLowSample(n),
    objective,
    binSeconds,
    maxSeconds,
    bins: binsWithShare,
    maxCount,
    peakStartSeconds,
  };
}

export interface FirstEventStat {
  readonly rate: number | null;
  readonly count: number;
  readonly n: number;
  readonly avgTime: number | null;
  readonly avgTimeN: number;
  readonly lowSample: boolean;
  readonly avgTimeLowSample: boolean;
}

export interface FirstsRatesViewModel extends MacroWindowMeta {
  readonly firstBlood: FirstEventStat;
  readonly firstTower: FirstEventStat;
}

function safeAverageTime(value: number | null | undefined, n: number): number | null {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(value) ||
    value <= 0 ||
    n <= 0
  ) {
    return null;
  }
  return value;
}

export function firstsRates(
  team: MacroObjectiveTeamRecord,
  windowLabel: string = DEFAULT_MACRO_WINDOW_LABEL,
): FirstsRatesViewModel {
  const firstBloodAvg = safeAverageTime(team.avgFirstBloodT, team.firstBloodN);
  const firstTowerAvg = safeAverageTime(team.avgFirstTowerT, team.firstTowerN);
  return {
    windowLabel,
    n: team.games,
    lowSample: isMacroLowSample(team.games),
    firstBlood: {
      rate: team.firstBloodGames > 0 ? team.firstBloodRate : null,
      count: team.firstBloodN,
      n: team.firstBloodGames,
      avgTime: firstBloodAvg,
      avgTimeN: team.firstBloodN,
      lowSample: isMacroLowSample(team.firstBloodGames),
      avgTimeLowSample: isMacroLowSample(team.firstBloodN),
    },
    firstTower: {
      rate: team.firstTowerGames > 0 ? team.firstTowerRate : null,
      count: team.firstTowerN,
      n: team.firstTowerGames,
      avgTime: firstTowerAvg,
      avgTimeN: team.firstTowerN,
      lowSample: isMacroLowSample(team.firstTowerGames),
      avgTimeLowSample: isMacroLowSample(team.firstTowerN),
    },
  };
}

export interface LaneSwapRateViewModel extends MacroWindowMeta {
  readonly count: number;
  readonly rate: number | null;
}

export function laneSwapRate(
  team: MacroObjectiveTeamRecord,
  windowLabel: string = DEFAULT_MACRO_WINDOW_LABEL,
): LaneSwapRateViewModel {
  return {
    windowLabel,
    n: team.laneSwapGames,
    lowSample: isMacroLowSample(team.laneSwapGames),
    count: team.laneSwapN,
    rate: team.laneSwapGames > 0 ? team.laneSwapRate : null,
  };
}
