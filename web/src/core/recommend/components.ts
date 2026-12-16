import type { DraftRoomData, FlexStat, GameNoBucket } from '../data.ts';
import type { PlayerComfort, Role, SeriesState, Side } from '../rules';
import { remainingPool } from '../rules';
import type { MatchupsDataset } from '../winmodel';
import { lookupMatchupEdge, roleToCanonical } from '../winmodel';
import { playerChampionGames } from './players.ts';
import type { PlayerChampIndex } from './players.ts';
import { THINNESS_REF } from './types.ts';

export function gameBucketFor(gameNumber: number): GameNoBucket {
  if (gameNumber <= 1) {
    return '1';
  }
  if (gameNumber === 2) {
    return '2';
  }
  return '3+';
}

const SHRINKAGE_K = 5;

export interface PropensityResult {
  readonly value: number;
  readonly n: number;
  readonly picks: number;
  readonly games: number;
  readonly rwPicks: number;
  readonly rwGames: number;
  readonly prior: number;
  readonly priorGames: number;
}

export function opponentPriority(
  data: DraftRoomData,
  teamId: string,
  championId: string,
  side: Side,
  bucket: GameNoBucket,
  patchWindow?: string,
): PropensityResult {
  return buildPropensityIndex(data, patchWindow).get(teamId, championId, side, bucket);
}

export interface PropensityIndex {
  get(teamId: string, championId: string, side: Side, bucket: GameNoBucket): PropensityResult;
}

interface SliceTotal {
  readonly teamId: string;
  readonly side: Side;
  readonly bucket: GameNoBucket;
  games: number;
  rwGames: number;
}

interface BucketTotal {
  games: number;
  rwGames: number;
}

interface ChampionBucketNumerator {
  picks: number;
  rwPicks: number;
}

interface ChampionSideNumerator {
  rwPicks: number;
}

export function buildPropensityIndex(data: DraftRoomData, patchWindow?: string): PropensityIndex {
  const windowFilter = patchWindow !== undefined && patchWindow !== 'all' ? patchWindow : null;
  const slices = new Map<string, SliceTotal>();
  const champBuckets = new Map<string, ChampionBucketNumerator>();
  const champSides = new Map<string, ChampionSideNumerator>();
  for (const row of data.teamChamp.iterRows()) {
    if (windowFilter !== null && row.patchWindow !== windowFilter) {
      continue;
    }
    const sliceKey = `${row.teamId}|${row.patch}|${row.side}|${row.bucket}`;
    const slice = slices.get(sliceKey);
    if (slice === undefined) {
      slices.set(sliceKey, {
        teamId: row.teamId,
        side: row.side,
        bucket: row.bucket,
        games: row.games,
        rwGames: row.rwGames,
      });
    } else {
      if (row.games > slice.games) {
        slice.games = row.games;
      }
      if (row.rwGames > slice.rwGames) {
        slice.rwGames = row.rwGames;
      }
    }
    const bucketKey = `${row.teamId}|${row.championId}|${row.side}|${row.bucket}`;
    const bucketNumerator = champBuckets.get(bucketKey);
    if (bucketNumerator === undefined) {
      champBuckets.set(bucketKey, {picks: row.picks, rwPicks: row.rwPicks});
    } else {
      bucketNumerator.picks += row.picks;
      bucketNumerator.rwPicks += row.rwPicks;
    }
    const sideKey = `${row.teamId}|${row.championId}|${row.side}`;
    const sideNumerator = champSides.get(sideKey);
    if (sideNumerator === undefined) {
      champSides.set(sideKey, {rwPicks: row.rwPicks});
    } else {
      sideNumerator.rwPicks += row.rwPicks;
    }
  }
  const teamBuckets = new Map<string, BucketTotal>();
  const teamSides = new Map<string, BucketTotal>();
  for (const slice of slices.values()) {
    const bucketKey = `${slice.teamId}|${slice.side}|${slice.bucket}`;
    const bucketTotal = teamBuckets.get(bucketKey);
    if (bucketTotal === undefined) {
      teamBuckets.set(bucketKey, {games: slice.games, rwGames: slice.rwGames});
    } else {
      bucketTotal.games += slice.games;
      bucketTotal.rwGames += slice.rwGames;
    }
    const sideKey = `${slice.teamId}|${slice.side}`;
    const sideTotal = teamSides.get(sideKey);
    if (sideTotal === undefined) {
      teamSides.set(sideKey, {games: slice.games, rwGames: slice.rwGames});
    } else {
      sideTotal.games += slice.games;
      sideTotal.rwGames += slice.rwGames;
    }
  }
  return {
    get(teamId: string, championId: string, side: Side, bucket: GameNoBucket): PropensityResult {
      const bucketTotal = teamBuckets.get(`${teamId}|${side}|${bucket}`);
      const sideTotal = teamSides.get(`${teamId}|${side}`);
      const bucketNumerator = champBuckets.get(`${teamId}|${championId}|${side}|${bucket}`);
      const sideNumerator = champSides.get(`${teamId}|${championId}|${side}`);
      const games = bucketTotal?.games ?? 0;
      const rwGames = bucketTotal?.rwGames ?? 0;
      const picks = bucketNumerator?.picks ?? 0;
      const rwPicks = bucketNumerator?.rwPicks ?? 0;
      const sideGames = sideTotal?.games ?? 0;
      const sideRwGames = sideTotal?.rwGames ?? 0;
      const sideRwPicks = sideNumerator?.rwPicks ?? 0;
      const prior = sideRwGames > 0 ? sideRwPicks / sideRwGames : 0;
      let value = 0;
      if (sideRwGames > 0) {
        value = (rwPicks + SHRINKAGE_K * prior) / (rwGames + SHRINKAGE_K);
      }
      return {
        value,
        n: games,
        picks,
        games,
        rwPicks,
        rwGames,
        prior,
        priorGames: sideGames,
      };
    },
  };
}

export function formatPropensity(
  result: PropensityResult,
  side: Side,
  bucket: GameNoBucket,
  patchWindow?: string,
): string {
  const windowLabel = patchWindow === undefined || patchWindow === 'all' ? 'all windows' : patchWindow;
  const priorDetail =
    result.priorGames === 0
      ? 'no games on this side in window'
      : `shrunk toward overall ${result.prior.toFixed(2)} (n=${result.priorGames})`;
  return (
    `rw ${result.rwPicks} of ${result.rwGames} games, ` +
    `raw ${result.picks} of ${result.games} team games, side ${side}, bucket ${bucket}, ` +
    `window ${windowLabel}, ${priorDetail}`
  );
}

export interface ComfortShare {
  readonly name: string;
  readonly share: number;
  readonly rwGames: number;
  readonly games: number;
}

export interface ComfortResult {
  readonly value: number;
  readonly n: number;
  readonly entries: readonly ComfortShare[];
}

export function comfortShares(
  championId: string,
  players: readonly PlayerComfort[],
  index: PlayerChampIndex,
): ComfortResult {
  const entries: ComfortShare[] = [];
  let value = 0;
  let n = 0;
  for (const player of players) {
    const byChamp = index.get(player.playerId);
    if (byChamp === undefined) {
      continue;
    }
    const games = byChamp.get(championId);
    if (games === undefined || games.rwGames <= 0) {
      continue;
    }
    let total = 0;
    for (const entry of byChamp.values()) {
      total += entry.rwGames;
    }
    const share = games.rwGames / total;
    value += share;
    n += games.games;
    entries.push({name: player.name, share, rwGames: games.rwGames, games: games.games});
  }
  entries.sort((a, b) => b.share - a.share || a.name.localeCompare(b.name));
  return {value, n, entries};
}

export function formatComfort(result: ComfortResult): string {
  if (result.entries.length === 0) {
    return 'no player comfort';
  }
  const parts = result.entries.map(
    (entry) => `${entry.name} ${entry.share.toFixed(2)} (${entry.rwGames.toFixed(1)} rw games)`,
  );
  return parts.join(', ');
}

export interface ThinPoolResult {
  readonly factor: number;
  readonly remainingAfter: number;
  readonly detail: string;
}

export function thinPoolFactor(
  state: SeriesState,
  championId: string,
  players: readonly PlayerComfort[],
  side: Side,
  index: PlayerChampIndex,
): ThinPoolResult {
  if (players.length === 0) {
    return {factor: 1, remainingAfter: 0, detail: 'no opponent roster known'};
  }
  const pools = remainingPool(state, players, side);
  let relevantCount = 0;
  let maxAfter = -1;
  let totalRemaining = 0;
  for (const pool of pools) {
    const remaining = pool.remainingChampions;
    totalRemaining += remaining.length;
    const games = playerChampionGames(index, pool.playerId, championId);
    if (games.rwGames <= 0) {
      continue;
    }
    relevantCount += 1;
    const after = remaining.length - (remaining.includes(championId) ? 1 : 0);
    if (after > maxAfter) {
      maxAfter = after;
    }
  }
  if (relevantCount === 0) {
    const meanRemaining = totalRemaining / players.length;
    const factor = 1 / (1 + meanRemaining / THINNESS_REF);
    return {
      factor,
      remainingAfter: meanRemaining,
      detail: `roster mean ${meanRemaining.toFixed(1)} picks left`,
    };
  }
  const factor = 1 / (1 + maxAfter / THINNESS_REF);
  return {
    factor,
    remainingAfter: maxAfter,
    detail: `tightest player ${maxAfter} picks left`,
  };
}

export function remainingGamesWeight(state: SeriesState): {weight: number; gamesLeft: number; maxGames: number} {
  const maxGames = state.format === 'bo1' ? 1 : state.format === 'bo3' ? 3 : 5;
  let finished = 0;
  for (const game of state.games) {
    if (game.winnerSide !== null) {
      finished += 1;
    }
  }
  const gamesLeft = Math.max(0, maxGames - finished);
  return {weight: gamesLeft / maxGames, gamesLeft, maxGames};
}

export function findFlexStat(data: DraftRoomData, championId: string): FlexStat | null {
  const found = data.flex.find((entry) => entry.championId === championId);
  return found ?? null;
}

export function flexEntropy(
  data: DraftRoomData,
  championId: string,
  fieldableRoles: ReadonlySet<Role>,
): {value: number; n: number; detail: string} {
  const stat = findFlexStat(data, championId);
  if (stat === null) {
    return {value: 0, n: 0, detail: 'no flex data'};
  }
  const filtered = stat.roles.filter((entry) => entry.share > 0 && fieldableRoles.has(entry.role));
  if (filtered.length <= 1) {
    return {value: 0, n: stat.totalGames, detail: `single fieldable role, n ${stat.totalGames}`};
  }
  const sum = filtered.reduce((acc, entry) => acc + entry.share, 0);
  let entropy = 0;
  for (const entry of filtered) {
    const p = entry.share / sum;
    entropy -= p * Math.log(p);
  }
  const value = entropy / Math.log(filtered.length);
  const rolesText = filtered.map((entry) => entry.role).join('/');
  return {
    value,
    n: stat.totalGames,
    detail: `roles ${rolesText}, normalized entropy ${value.toFixed(2)}`,
  };
}

export function roleForPick(
  data: DraftRoomData,
  championId: string,
  players: readonly PlayerComfort[],
  index: PlayerChampIndex,
): Role | null {
  let bestRole: Role | null = null;
  let bestRw = 0;
  const ordered = [...players].sort((a, b) => a.name.localeCompare(b.name));
  for (const player of ordered) {
    const games = playerChampionGames(index, player.playerId, championId);
    if (games.rwGames <= 0) {
      continue;
    }
    if (games.rwGames > bestRw) {
      bestRw = games.rwGames;
      bestRole = player.role;
    }
  }
  if (bestRole !== null) {
    return bestRole;
  }
  const stat = findFlexStat(data, championId);
  if (stat === null) {
    return null;
  }
  const sorted = [...stat.roles].sort((a, b) => b.share - a.share);
  return sorted[0]?.role ?? null;
}

export interface CounterRiskResult {
  readonly value: number;
  readonly n: number;
  readonly detail: string;
}

export function counterRisk(
  state: SeriesState,
  championId: string,
  role: Role,
  opponentPlayers: readonly PlayerComfort[],
  opponentSide: Side,
  ourSide: Side,
  matchups: MatchupsDataset | null | undefined,
): CounterRiskResult {
  if (matchups === null || matchups === undefined) {
    return {value: 0, n: 0, detail: 'no matchup data'};
  }
  const canonical = roleToCanonical(role);
  const pools = remainingPool(state, opponentPlayers, opponentSide);
  const game = state.games[state.currentGameIndex];
  const used = new Set<string>(game?.actions.map((action) => action.championId) ?? []);
  const poolSet = new Set(state.championPool);
  const counters = new Set<string>();
  for (const pool of pools) {
    if (pool.role !== role) {
      continue;
    }
    for (const candidate of pool.remainingChampions) {
      if (candidate === championId || used.has(candidate) || !poolSet.has(candidate)) {
        continue;
      }
      counters.add(candidate);
    }
  }
  if (counters.size === 0) {
    return {value: 0, n: 0, detail: 'no legal same-role counters'};
  }
  let total = 0;
  for (const counter of counters) {
    const blueEdge = lookupMatchupEdge(canonical, championId, counter, matchups);
    const opponentEdge =
      ourSide === 'blue'
        ? -blueEdge
        : lookupMatchupEdge(canonical, counter, championId, matchups);
    total += opponentEdge;
  }
  const value = total / counters.size;
  return {
    value,
    n: counters.size,
    detail: `mean opponent edge ${value.toFixed(3)} over ${counters.size} legal same-role counters`,
  };
}
