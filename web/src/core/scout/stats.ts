import type { ChampionRecord, ConfidenceInterval, DraftRoomData } from '../data.ts';
import type { Role } from '../rules';
import type { ChampionMeta, RecencyMeta, RecencyTier } from './types.ts';

export const LOW_SAMPLE_THRESHOLD = 5;
export const WILSON_Z_95 = 1.959963984540054;
const COMFORT_PRIOR_WEIGHT = 4;
const COMFORT_VOLUME_HALF_POINT = 2.5;

export function isLowSample(n: number): boolean {
  return !Number.isFinite(n) || n < LOW_SAMPLE_THRESHOLD;
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

export function wilsonInterval(
  k: number,
  n: number,
  z = WILSON_Z_95,
): ConfidenceInterval {
  if (!Number.isFinite(n) || n <= 0) {
    return [0, 0];
  }
  const safeK = clamp(k, 0, n);
  const phat = safeK / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (phat + z2 / (2 * n)) / denom;
  const margin = (z * Math.sqrt((phat * (1 - phat) + z2 / (4 * n)) / n)) / denom;
  return [clamp(center - margin, 0, 1), clamp(center + margin, 0, 1)];
}

export function computeRecencyMeta(
  rwTotal: number,
  rawN: number,
  scopeNote?: string,
): RecencyMeta {
  if (!Number.isFinite(rawN) || rawN <= 0 || !Number.isFinite(rwTotal) || rwTotal <= 0) {
    const base: RecencyMeta = {
      rwTotal: 0,
      avgWeight: 0,
      tier: 'none',
      label: 'rw 0.00',
    };
    return scopeNote !== undefined ? { ...base, scopeNote } : base;
  }
  const avgWeight = clamp(rwTotal / rawN, 0, 1);
  let tier: RecencyTier = 'low';
  if (avgWeight >= 0.7) {
    tier = 'high';
  } else if (avgWeight >= 0.35) {
    tier = 'medium';
  }
  const base: RecencyMeta = {
    rwTotal: Math.round(rwTotal * 100) / 100,
    avgWeight: Math.round(avgWeight * 100) / 100,
    tier,
    label: `rw ${avgWeight.toFixed(2)}`,
  };
  return scopeNote !== undefined ? { ...base, scopeNote } : base;
}

/**
 * Empirical-Bayes comfort score (0..100).
 * Combines recency-weighted volume, win rate shrunk toward the player's overall
 * recency-weighted win rate so one lucky game never dominates, and share of the
 * player's window games.
 */
export function computeComfortScore(
  rwGames: number,
  rwWins: number,
  playerPriorWr: number,
  playerTotalRwGames: number,
): number {
  if (!Number.isFinite(rwGames) || rwGames <= 0) {
    return 0;
  }
  const safePrior = clamp(playerPriorWr, 0, 1);
  const safeWins = clamp(rwWins, 0, rwGames);
  const shrunkWr = (safeWins + COMFORT_PRIOR_WEIGHT * safePrior) / (rwGames + COMFORT_PRIOR_WEIGHT);
  const volume = rwGames / (rwGames + COMFORT_VOLUME_HALF_POINT);
  const share =
    playerTotalRwGames > 0 ? clamp(rwGames / playerTotalRwGames / 0.25, 0, 1) : 0;
  const raw = 100 * (0.55 * volume + 0.3 * shrunkWr + 0.15 * share);
  return Math.round(clamp(raw, 0, 100));
}

export function parseEventYear(eventName: string): string | null {
  const match = /\b(20\d{2})\b/.exec(eventName);
  return match?.[1] ?? null;
}

export function patchWindowMatchesEvent(patchWindow: string, eventFilter: string): boolean {
  if (eventFilter === 'all' || eventFilter === '') {
    return true;
  }
  const year = parseEventYear(eventFilter);
  if (year === null) {
    return true;
  }
  return patchWindow.startsWith(`${year}-`);
}

export function formatPercent(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) {
    return '0.0%';
  }
  return `${(value * 100).toFixed(decimals)}%`;
}

export function formatSignedPp(delta: number, decimals = 1): string {
  if (!Number.isFinite(delta) || Math.abs(delta) < 0.0005) {
    return '0.0pp';
  }
  const sign = delta > 0 ? '+' : '';
  return `${sign}${(delta * 100).toFixed(decimals)}pp`;
}

export function buildChampionLookup(
  data: DraftRoomData,
): ReadonlyMap<string, ChampionRecord> {
  const map = new Map<string, ChampionRecord>();
  for (const champ of data.champions) {
    map.set(champ.id, champ);
  }
  return map;
}

export function resolveChampionMeta(
  championId: string,
  championMap: ReadonlyMap<string, ChampionRecord>,
  championRolesMap: ReadonlyMap<string, readonly Role[]>,
  fallbackName?: string,
): ChampionMeta {
  const record = championMap.get(championId);
  const roles = championRolesMap.get(championId);
  const primaryRole = roles?.[0];
  const base: ChampionMeta = {
    id: championId,
    name: record?.name ?? (fallbackName !== undefined && fallbackName !== '' ? fallbackName : championId),
    ddKey: record?.ddKey ?? '',
  };
  return primaryRole !== undefined ? { ...base, primaryRole } : base;
}

export function resolveDefaultEvent(leagues: readonly string[]): string {
  if (leagues.length === 0) {
    return 'all';
  }
  const sorted = [...leagues].sort((a, b) => {
    const yearA = Number.parseInt(parseEventYear(a) ?? '0', 10);
    const yearB = Number.parseInt(parseEventYear(b) ?? '0', 10);
    if (yearA !== yearB) {
      return yearB - yearA;
    }
    return a.localeCompare(b);
  });
  return sorted[0] ?? 'all';
}
