import {
  OUR_TEAM_ID,
  OUR_TEAM_NAME,
  getChampionRolesMap,
  getTeamPlayersComfort,
} from '../data.ts';
import type { ChampionRecord, DataRole, DraftRoomData, TeamRecord } from '../data.ts';
import {
  PRO_ORDER,
  ROLE_LABELS,
  ROLE_ORDER,
  applyAction,
  createSeries,
  finishGame,
  legalActions,
  remainingPool,
} from '../rules';
import type {
  FearlessVariant,
  PlayerComfort,
  Role,
  SeriesState,
  Side,
} from '../rules';
import {
  buildChampionLookup,
  clamp,
  computeComfortScore,
  computeRecencyMeta,
  formatPercent,
  formatSignedPp,
  isLowSample,
  patchWindowMatchesEvent,
  resolveChampionMeta,
  resolveDefaultEvent,
  wilsonInterval,
} from './stats.ts';
import type {
  BanHeatRow,
  BanPatternsViewModel,
  FearlessMoverRow,
  FearlessShiftViewModel,
  FirstBanOpenerRow,
  FirstPickEntry,
  FirstPickSideGroup,
  FirstPickViewModel,
  FlexPickRow,
  FlexPicksViewModel,
  FlexRoleDistribution,
  JudgeSummaryViewModel,
  PatchWindowOption,
  Phase2BanRow,
  PlayerChampionPoolRow,
  PlayerDepthCurve,
  PlayerPoolGroup,
  PlayerPoolsViewModel,
  RecencyMeta,
  RepeatedHabitCardItem,
  ScoutFilterOptions,
  ScoutFilters,
  ScoutViewModel,
  SeriesDepthPoint,
  TargetBanChampionEntry,
  TargetBanPlayerRow,
} from './types.ts';

interface TeamChampSliceTotals {
  readonly totalGames: number;
  readonly totalRwGames: number;
  readonly blueGames: number;
  readonly blueRwGames: number;
  readonly redGames: number;
  readonly redRwGames: number;
}

interface TeamChampAgg {
  picks: number;
  bans: number;
  wins: number;
  rwPicks: number;
  rwBans: number;
  rwWins: number;
  bluePicks: number;
  blueBans: number;
  blueRwPicks: number;
  blueRwBans: number;
  redPicks: number;
  redBans: number;
  redRwPicks: number;
  redRwBans: number;
}

interface TeamChampSummary {
  readonly totals: TeamChampSliceTotals;
  readonly byChamp: ReadonlyMap<string, TeamChampAgg>;
}

function findTeam(teams: readonly TeamRecord[], teamId: string): TeamRecord | undefined {
  return teams.find((team) => team.id === teamId);
}

function buildTeamNameMap(data: DraftRoomData): ReadonlyMap<string, string> {
  const map = new Map<string, string>();
  for (const team of data.teams) {
    map.set(team.id, team.name);
  }
  return map;
}

function matchesTeamChampFilters(
  patchWindow: string,
  side: Side,
  bucket: string,
  filters: ScoutFilters,
): boolean {
  if (filters.patchWindow !== 'all' && patchWindow !== filters.patchWindow) {
    return false;
  }
  if (!patchWindowMatchesEvent(patchWindow, filters.event)) {
    return false;
  }
  if (filters.side !== 'all' && side !== filters.side) {
    return false;
  }
  if (filters.bucket !== 'all' && bucket !== filters.bucket) {
    return false;
  }
  return true;
}

function aggregateTeamChamp(
  data: DraftRoomData,
  filters: ScoutFilters,
): TeamChampSummary {
  const slices = new Map<string, { games: number; rwGames: number; side: Side }>();
  const byChamp = new Map<string, TeamChampAgg>();

  for (const row of data.teamChamp.iterRows()) {
    if (row.teamId !== filters.teamId) {
      continue;
    }
    if (!matchesTeamChampFilters(row.patchWindow, row.side, row.bucket, filters)) {
      continue;
    }

    const sliceKey = `${row.patch}|${row.side}|${row.bucket}`;
    const existingSlice = slices.get(sliceKey);
    if (existingSlice === undefined) {
      slices.set(sliceKey, {
        games: row.games,
        rwGames: row.rwGames,
        side: row.side,
      });
    } else {
      if (row.games > existingSlice.games) {
        existingSlice.games = row.games;
      }
      if (row.rwGames > existingSlice.rwGames) {
        existingSlice.rwGames = row.rwGames;
      }
    }

    if (row.championId === 'other') {
      continue;
    }

    let agg = byChamp.get(row.championId);
    if (agg === undefined) {
      agg = {
        picks: 0,
        bans: 0,
        wins: 0,
        rwPicks: 0,
        rwBans: 0,
        rwWins: 0,
        bluePicks: 0,
        blueBans: 0,
        blueRwPicks: 0,
        blueRwBans: 0,
        redPicks: 0,
        redBans: 0,
        redRwPicks: 0,
        redRwBans: 0,
      };
      byChamp.set(row.championId, agg);
    }

    agg.picks += row.picks;
    agg.bans += row.bans;
    agg.wins += row.wins;
    agg.rwPicks += row.rwPicks;
    agg.rwBans += row.rwBans;
    agg.rwWins += row.rwWins;
    if (row.side === 'blue') {
      agg.bluePicks += row.picks;
      agg.blueBans += row.bans;
      agg.blueRwPicks += row.rwPicks;
      agg.blueRwBans += row.rwBans;
    } else {
      agg.redPicks += row.picks;
      agg.redBans += row.bans;
      agg.redRwPicks += row.rwPicks;
      agg.redRwBans += row.rwBans;
    }
  }

  let totalGames = 0;
  let totalRwGames = 0;
  let blueGames = 0;
  let blueRwGames = 0;
  let redGames = 0;
  let redRwGames = 0;

  for (const slice of slices.values()) {
    totalGames += slice.games;
    totalRwGames += slice.rwGames;
    if (slice.side === 'blue') {
      blueGames += slice.games;
      blueRwGames += slice.rwGames;
    } else {
      redGames += slice.games;
      redRwGames += slice.rwGames;
    }
  }

  return {
    totals: {
      totalGames,
      totalRwGames,
      blueGames,
      blueRwGames,
      redGames,
      redRwGames,
    },
    byChamp,
  };
}

function buildAllSplitsChampRecency(
  data: DraftRoomData,
  teamId: string,
): ReadonlyMap<string, { rawActions: number; rwActions: number; blueRaw: number; blueRw: number; redRaw: number; redRw: number }> {
  const map = new Map<
    string,
    { rawActions: number; rwActions: number; blueRaw: number; blueRw: number; redRaw: number; redRw: number }
  >();
  for (const row of data.teamChamp.iterRows()) {
    if (row.teamId !== teamId || row.championId === 'other') {
      continue;
    }
    const raw = row.picks + row.bans;
    const rw = row.rwPicks + row.rwBans;
    let entry = map.get(row.championId);
    if (entry === undefined) {
      entry = { rawActions: 0, rwActions: 0, blueRaw: 0, blueRw: 0, redRaw: 0, redRw: 0 };
      map.set(row.championId, entry);
    }
    entry.rawActions += raw;
    entry.rwActions += rw;
    if (row.side === 'blue') {
      entry.blueRaw += raw;
      entry.blueRw += rw;
    } else {
      entry.redRaw += raw;
      entry.redRw += rw;
    }
  }
  return map;
}

export function selectScoutFilterOptions(
  data: DraftRoomData,
  teamId: string,
): ScoutFilterOptions {
  const team = findTeam(data.teams, teamId);
  const slicesByWindow = new Map<string, Map<string, number>>();

  for (const row of data.teamChamp.iterRows()) {
    if (row.teamId !== teamId) {
      continue;
    }
    let windowMap = slicesByWindow.get(row.patchWindow);
    if (windowMap === undefined) {
      windowMap = new Map<string, number>();
      slicesByWindow.set(row.patchWindow, windowMap);
    }
    const sliceKey = `${row.patch}|${row.side}|${row.bucket}`;
    const prev = windowMap.get(sliceKey) ?? 0;
    if (row.games > prev) {
      windowMap.set(sliceKey, row.games);
    }
  }

  const teamGamesByWindow = new Map<string, number>();
  for (const [pw, sliceMap] of slicesByWindow.entries()) {
    let sum = 0;
    for (const g of sliceMap.values()) {
      sum += g;
    }
    teamGamesByWindow.set(pw, sum);
  }

  // Fallback check on playerChamp when teamChamp has no rows (e.g. fixture)
  if (teamGamesByWindow.size === 0) {
    const teamPlayerIds = new Set<string>(
      data.players.filter((p) => p.teamId === teamId).map((p) => p.id),
    );
    const maxPlayerGamesByWindow = new Map<string, number>();
    const playerWindowGames = new Map<string, number>();
    for (const row of data.playerChamp.iterRows()) {
      if (!teamPlayerIds.has(row.playerId)) {
        continue;
      }
      const key = `${row.patchWindow}|${row.playerId}`;
      const next = (playerWindowGames.get(key) ?? 0) + row.games;
      playerWindowGames.set(key, next);
      const prevMax = maxPlayerGamesByWindow.get(row.patchWindow) ?? 0;
      if (next > prevMax) {
        maxPlayerGamesByWindow.set(row.patchWindow, next);
      }
    }
    for (const [pw, g] of maxPlayerGamesByWindow.entries()) {
      teamGamesByWindow.set(pw, g);
    }
  }

  const knownWindowIds = new Set<string>();
  const orderedWindows: PatchWindowOption[] = [];

  // Manifest windows are chronological; expose latest first
  const manifestWindows = [...data.manifest.patchWindows].reverse();
  for (const meta of manifestWindows) {
    knownWindowIds.add(meta.id);
    const teamGames = teamGamesByWindow.get(meta.id) ?? 0;
    orderedWindows.push({
      id: meta.id,
      label: `${meta.id} (${teamGames}g)`,
      teamGames,
      minDate: meta.minDate,
      maxDate: meta.maxDate,
    });
  }

  const extraWindows = [...teamGamesByWindow.keys()]
    .filter((id) => !knownWindowIds.has(id))
    .sort((a, b) => b.localeCompare(a));
  for (const id of extraWindows) {
    const teamGames = teamGamesByWindow.get(id) ?? 0;
    orderedWindows.push({
      id,
      label: `${id} (${teamGames}g)`,
      teamGames,
      minDate: '',
      maxDate: '',
    });
  }

  const latestWithData = orderedWindows.find((opt) => opt.teamGames > 0);
  const defaultPatchWindow = latestWithData?.id ?? 'all';

  const events = team?.leagues ?? [];
  const defaultEvent = resolveDefaultEvent(events);

  return {
    patchWindows: orderedWindows,
    events,
    defaultPatchWindow,
    defaultEvent,
  };
}

export function createDefaultScoutFilters(
  data: DraftRoomData,
  teamId: string,
  referenceTeamId: string,
  isSelfScout: boolean,
  variant: FearlessVariant,
  minComfort: number,
): ScoutFilters {
  const options = selectScoutFilterOptions(data, teamId);
  return {
    teamId,
    referenceTeamId,
    isSelfScout,
    patchWindow: options.defaultPatchWindow,
    event: options.defaultEvent,
    side: 'all',
    bucket: 'all',
    variant,
    minComfort,
  };
}

export function selectBanPatterns(
  data: DraftRoomData,
  filters: ScoutFilters,
  championMap: ReadonlyMap<string, ChampionRecord> = buildChampionLookup(data),
  championRolesMap: ReadonlyMap<string, readonly Role[]> = getChampionRolesMap(data),
  precomputedSummary?: TeamChampSummary,
): BanPatternsViewModel {
  const summary = precomputedSummary ?? aggregateTeamChamp(data, filters);
  const { totals, byChamp } = summary;
  const allSplitsRecency = buildAllSplitsChampRecency(data, filters.teamId);
  const teamNames = buildTeamNameMap(data);

  // Index first bans by champion + side
  const firstBanCountsAll = new Map<string, { count: number; firstSel: number }>();
  const firstBanCountsSide = new Map<string, { count: number; firstSel: number }>();
  const firstBanBlue: FirstBanOpenerRow[] = [];
  const firstBanRed: FirstBanOpenerRow[] = [];

  for (const row of data.firstPick) {
    if (row.teamId !== filters.teamId || row.kind !== 'first_ban') {
      continue;
    }
    const existingAll = firstBanCountsAll.get(row.championId);
    if (existingAll === undefined) {
      firstBanCountsAll.set(row.championId, {
        count: row.count,
        firstSel: row.firstSelectionCount,
      });
    } else {
      existingAll.count += row.count;
      existingAll.firstSel += row.firstSelectionCount;
    }
    firstBanCountsSide.set(`${row.side}|${row.championId}`, {
      count: row.count,
      firstSel: row.firstSelectionCount,
    });

    if (filters.side !== 'all' && row.side !== filters.side) {
      continue;
    }
    const rec = allSplitsRecency.get(row.championId);
    const recency = computeRecencyMeta(
      row.side === 'blue' ? (rec?.blueRw ?? 0) : (rec?.redRw ?? 0),
      row.side === 'blue' ? (rec?.blueRaw ?? 0) : (rec?.redRaw ?? 0),
      'All splits for side',
    );
    const opener: FirstBanOpenerRow = {
      champion: resolveChampionMeta(row.championId, championMap, championRolesMap),
      side: row.side,
      count: row.count,
      n: row.teamSideGames,
      share: row.teamSideGames > 0 ? clamp(row.count / row.teamSideGames, 0, 1) : 0,
      ci: wilsonInterval(row.count, row.teamSideGames),
      firstSelectionCount: row.firstSelectionCount,
      recency,
      lowSample: isLowSample(row.teamSideGames),
    };
    if (row.side === 'blue') {
      firstBanBlue.push(opener);
    } else {
      firstBanRed.push(opener);
    }
  }

  firstBanBlue.sort(
    (a, b) => b.share - a.share || b.count - a.count || a.champion.name.localeCompare(b.champion.name),
  );
  firstBanRed.sort(
    (a, b) => b.share - a.share || b.count - a.count || a.champion.name.localeCompare(b.champion.name),
  );

  // Aggregate target bans (Phase 2 bans against opposing top-5 pools)
  const targetHitsByChamp = new Map<string, number>();
  const phase2ChampAgg = new Map<
    string,
    { hits: number; players: Set<string>; roles: Set<Role> }
  >();
  const targetByPlayer = new Map<
    string,
    {
      targetPlayerId: string;
      targetPlayerName: string;
      targetRole: Role;
      targetTeamId: string;
      hits: number;
      phase2BansVsPlayer: number;
      champs: Map<string, number>;
    }
  >();

  for (const row of data.targetBans) {
    if (row.teamId !== filters.teamId) {
      continue;
    }
    targetHitsByChamp.set(
      row.championId,
      (targetHitsByChamp.get(row.championId) ?? 0) + row.hits,
    );

    let p2Champ = phase2ChampAgg.get(row.championId);
    if (p2Champ === undefined) {
      p2Champ = { hits: 0, players: new Set(), roles: new Set() };
      phase2ChampAgg.set(row.championId, p2Champ);
    }
    p2Champ.hits += row.hits;
    if (row.targetPlayerName !== '') {
      p2Champ.players.add(row.targetPlayerName);
    }
    p2Champ.roles.add(row.targetRole);

    let pAgg = targetByPlayer.get(row.targetPlayerId);
    if (pAgg === undefined) {
      pAgg = {
        targetPlayerId: row.targetPlayerId,
        targetPlayerName: row.targetPlayerName,
        targetRole: row.targetRole,
        targetTeamId: row.targetTeamId,
        hits: 0,
        phase2BansVsPlayer: row.phase2BansVsPlayer,
        champs: new Map(),
      };
      targetByPlayer.set(row.targetPlayerId, pAgg);
    }
    pAgg.hits += row.hits;
    if (row.phase2BansVsPlayer > pAgg.phase2BansVsPlayer) {
      pAgg.phase2BansVsPlayer = row.phase2BansVsPlayer;
    }
    pAgg.champs.set(row.championId, (pAgg.champs.get(row.championId) ?? 0) + row.hits);
  }

  let totalPhase2BansN = 0;
  for (const pAgg of targetByPlayer.values()) {
    totalPhase2BansN += pAgg.phase2BansVsPlayer;
  }

  const teamOverallRecency = computeRecencyMeta(
    totals.totalRwGames,
    totals.totalGames,
    'Phase-2 across splits',
  );

  const phase2Bans: Phase2BanRow[] = [];
  for (const [championId, agg] of phase2ChampAgg.entries()) {
    const safeN = Math.max(totalPhase2BansN, agg.hits);
    const share = safeN > 0 ? clamp(agg.hits / safeN, 0, 1) : 0;
    const rec = allSplitsRecency.get(championId);
    const recency = computeRecencyMeta(
      rec?.rwActions ?? 0,
      rec?.rawActions ?? 0,
      'Phase-2 target hits',
    );
    phase2Bans.push({
      champion: resolveChampionMeta(championId, championMap, championRolesMap),
      hits: agg.hits,
      n: safeN,
      share,
      ci: wilsonInterval(agg.hits, safeN),
      targetedPlayers: [...agg.players].sort((a, b) => a.localeCompare(b)),
      targetedRoles: ROLE_ORDER.filter((r) => agg.roles.has(r)),
      recency,
      lowSample: isLowSample(safeN),
    });
  }
  phase2Bans.sort(
    (a, b) => b.hits - a.hits || b.share - a.share || a.champion.name.localeCompare(b.champion.name),
  );

  const targetPlayers: TargetBanPlayerRow[] = [];
  for (const pAgg of targetByPlayer.values()) {
    const n = pAgg.phase2BansVsPlayer;
    const safeHits = n > 0 ? Math.min(pAgg.hits, n) : pAgg.hits;
    const hitRate = n > 0 ? clamp(safeHits / n, 0, 1) : 0;
    const targetTeamName = teamNames.get(pAgg.targetTeamId) ?? pAgg.targetTeamId;
    const isReferenceTeam = pAgg.targetTeamId === filters.referenceTeamId;
    const roleLower = ROLE_LABELS[pAgg.targetRole].toLowerCase();
    const pctText = formatPercent(hitRate, 0);

    let summarySentence: string;
    if (isReferenceTeam && !filters.isSelfScout) {
      summarySentence = `Their bans hit our ${roleLower} (${pAgg.targetPlayerName}) pool ${pctText} of P2 bans (${safeHits}/${n}, n=${n}).`;
    } else if (isReferenceTeam && filters.isSelfScout) {
      summarySentence = `Our bans hit ${targetTeamName} ${roleLower} (${pAgg.targetPlayerName}) pool ${pctText} of P2 bans (${safeHits}/${n}, n=${n}).`;
    } else {
      const subject = filters.isSelfScout ? 'Our' : 'Their';
      summarySentence = `${subject} bans hit ${targetTeamName} ${roleLower} (${pAgg.targetPlayerName}) pool ${pctText} of P2 bans (${safeHits}/${n}, n=${n}).`;
    }

    const champions: TargetBanChampionEntry[] = [...pAgg.champs.entries()]
      .map(([champId, cHits]): TargetBanChampionEntry => ({
        champion: resolveChampionMeta(champId, championMap, championRolesMap),
        hits: cHits,
        n,
        share: n > 0 ? clamp(cHits / n, 0, 1) : 0,
      }))
      .sort((a, b) => b.hits - a.hits || a.champion.name.localeCompare(b.champion.name));

    targetPlayers.push({
      targetPlayerId: pAgg.targetPlayerId,
      targetPlayerName: pAgg.targetPlayerName,
      targetRole: pAgg.targetRole,
      targetTeamId: pAgg.targetTeamId,
      targetTeamName,
      isReferenceTeam,
      hits: safeHits,
      n,
      hitRate,
      ci: wilsonInterval(safeHits, n),
      recency: teamOverallRecency,
      lowSample: isLowSample(n),
      summarySentence,
      champions,
    });
  }

  targetPlayers.sort(
    (a, b) =>
      Number(b.isReferenceTeam) - Number(a.isReferenceTeam) ||
      b.hitRate - a.hitRate ||
      b.hits - a.hits ||
      a.targetPlayerName.localeCompare(b.targetPlayerName),
  );

  const referenceCallouts = targetPlayers.filter((row) => row.isReferenceTeam);

  // Build filtered ban heat lists (All, Blue, Red)
  const heatAll: BanHeatRow[] = [];
  const heatBlue: BanHeatRow[] = [];
  const heatRed: BanHeatRow[] = [];

  for (const [championId, agg] of byChamp.entries()) {
    const champion = resolveChampionMeta(championId, championMap, championRolesMap);
    const fbAll = firstBanCountsAll.get(championId);
    const fbBlue = firstBanCountsSide.get(`blue|${championId}`);
    const fbRed = firstBanCountsSide.get(`red|${championId}`);
    const p2Hits = targetHitsByChamp.get(championId) ?? 0;

    if (agg.bans > 0 && totals.totalGames > 0) {
      const rawShare = clamp(agg.bans / totals.totalGames, 0, 1);
      const weightedShare =
        totals.totalRwGames > 0 ? clamp(agg.rwBans / totals.totalRwGames, 0, 1) : rawShare;
      heatAll.push({
        champion,
        side: filters.side,
        bans: agg.bans,
        n: totals.totalGames,
        rawShare,
        weightedShare,
        ci: wilsonInterval(agg.bans, totals.totalGames),
        rwBans: Math.round(agg.rwBans * 100) / 100,
        recency: computeRecencyMeta(agg.rwBans, agg.bans),
        lowSample: isLowSample(totals.totalGames),
        blueBans: agg.blueBans,
        blueN: totals.blueGames,
        redBans: agg.redBans,
        redN: totals.redGames,
        firstBanCount: fbAll?.count ?? 0,
        firstSelectionBanCount: fbAll?.firstSel ?? 0,
        phase2TargetHits: p2Hits,
      });
    }

    if (agg.blueBans > 0 && totals.blueGames > 0) {
      const rawShare = clamp(agg.blueBans / totals.blueGames, 0, 1);
      const weightedShare =
        totals.blueRwGames > 0 ? clamp(agg.blueRwBans / totals.blueRwGames, 0, 1) : rawShare;
      heatBlue.push({
        champion,
        side: 'blue',
        bans: agg.blueBans,
        n: totals.blueGames,
        rawShare,
        weightedShare,
        ci: wilsonInterval(agg.blueBans, totals.blueGames),
        rwBans: Math.round(agg.blueRwBans * 100) / 100,
        recency: computeRecencyMeta(agg.blueRwBans, agg.blueBans),
        lowSample: isLowSample(totals.blueGames),
        blueBans: agg.blueBans,
        blueN: totals.blueGames,
        redBans: agg.redBans,
        redN: totals.redGames,
        firstBanCount: fbBlue?.count ?? 0,
        firstSelectionBanCount: fbBlue?.firstSel ?? 0,
        phase2TargetHits: p2Hits,
      });
    }

    if (agg.redBans > 0 && totals.redGames > 0) {
      const rawShare = clamp(agg.redBans / totals.redGames, 0, 1);
      const weightedShare =
        totals.redRwGames > 0 ? clamp(agg.redRwBans / totals.redRwGames, 0, 1) : rawShare;
      heatRed.push({
        champion,
        side: 'red',
        bans: agg.redBans,
        n: totals.redGames,
        rawShare,
        weightedShare,
        ci: wilsonInterval(agg.redBans, totals.redGames),
        rwBans: Math.round(agg.redRwBans * 100) / 100,
        recency: computeRecencyMeta(agg.redRwBans, agg.redBans),
        lowSample: isLowSample(totals.redGames),
        blueBans: agg.blueBans,
        blueN: totals.blueGames,
        redBans: agg.redBans,
        redN: totals.redGames,
        firstBanCount: fbRed?.count ?? 0,
        firstSelectionBanCount: fbRed?.firstSel ?? 0,
        phase2TargetHits: p2Hits,
      });
    }
  }

  const sortHeat = (a: BanHeatRow, b: BanHeatRow): number =>
    b.weightedShare - a.weightedShare ||
    b.bans - a.bans ||
    a.champion.name.localeCompare(b.champion.name);

  heatAll.sort(sortHeat);
  heatBlue.sort(sortHeat);
  heatRed.sort(sortHeat);

  return {
    totalGames: totals.totalGames,
    blueGames: totals.blueGames,
    redGames: totals.redGames,
    lowSample: isLowSample(totals.totalGames),
    heatAll,
    heatBlue,
    heatRed,
    firstBanBlue,
    firstBanRed,
    phase2Bans,
    targetPlayers,
    referenceCallouts,
    totalPhase2BansN,
  };
}

export function selectFirstPickPriority(
  data: DraftRoomData,
  filters: ScoutFilters,
  championMap: ReadonlyMap<string, ChampionRecord> = buildChampionLookup(data),
  championRolesMap: ReadonlyMap<string, readonly Role[]> = getChampionRolesMap(data),
): FirstPickViewModel {
  const allSplitsRecency = buildAllSplitsChampRecency(data, filters.teamId);

  const buildSideGroup = (side: Side): FirstPickSideGroup => {
    if (filters.side !== 'all' && filters.side !== side) {
      return {
        side,
        teamSideGames: 0,
        lowSample: true,
        firstPicks: [],
        firstBans: [],
      };
    }

    let teamSideGames = 0;
    const firstPicks: FirstPickEntry[] = [];
    const firstBans: FirstPickEntry[] = [];

    for (const row of data.firstPick) {
      if (row.teamId !== filters.teamId || row.side !== side) {
        continue;
      }
      if (row.teamSideGames > teamSideGames) {
        teamSideGames = row.teamSideGames;
      }
      const rec = allSplitsRecency.get(row.championId);
      const recency = computeRecencyMeta(
        side === 'blue' ? (rec?.blueRw ?? 0) : (rec?.redRw ?? 0),
        side === 'blue' ? (rec?.blueRaw ?? 0) : (rec?.redRaw ?? 0),
        'All splits',
      );
      const entry: FirstPickEntry = {
        champion: resolveChampionMeta(row.championId, championMap, championRolesMap),
        side,
        kind: row.kind,
        count: row.count,
        n: row.teamSideGames,
        share: row.teamSideGames > 0 ? clamp(row.count / row.teamSideGames, 0, 1) : 0,
        ci: wilsonInterval(row.count, row.teamSideGames),
        firstSelectionCount: row.firstSelectionCount,
        recency,
        lowSample: isLowSample(row.teamSideGames),
      };
      if (row.kind === 'first_pick') {
        firstPicks.push(entry);
      } else {
        firstBans.push(entry);
      }
    }

    const sortEntries = (a: FirstPickEntry, b: FirstPickEntry): number =>
      b.share - a.share ||
      b.count - a.count ||
      b.firstSelectionCount - a.firstSelectionCount ||
      a.champion.name.localeCompare(b.champion.name);

    firstPicks.sort(sortEntries);
    firstBans.sort(sortEntries);

    return {
      side,
      teamSideGames,
      lowSample: isLowSample(teamSideGames),
      firstPicks,
      firstBans,
    };
  };

  const hasSubFilter = filters.patchWindow !== 'all' || filters.bucket !== 'all';
  const scopeNote = hasSubFilter
    ? 'First-pick and first-ban priority aggregates all splits for this team (filtered by side).'
    : 'Aggregated across all team games by side.';

  return {
    blue: buildSideGroup('blue'),
    red: buildSideGroup('red'),
    scopeNote,
  };
}

export function selectPlayerPools(
  data: DraftRoomData,
  filters: ScoutFilters,
  championMap: ReadonlyMap<string, ChampionRecord> = buildChampionLookup(data),
  championRolesMap: ReadonlyMap<string, readonly Role[]> = getChampionRolesMap(data),
): PlayerPoolsViewModel {
  const teamPlayers = data.players.filter((player) => player.teamId === filters.teamId);
  const teamPlayerIds = new Set<string>(teamPlayers.map((p) => p.id));

  // Track overall recency meta (for active starter selection) + filtered window stats
  const overallMeta = new Map<string, { maxWindow: string; totalRw: number }>();
  const filteredAgg = new Map<
    string,
    {
      games: number;
      wins: number;
      rwGames: number;
      rwWins: number;
      champs: Map<string, { games: number; wins: number; rwGames: number; rwWins: number }>;
    }
  >();

  for (const row of data.playerChamp.iterRows()) {
    if (!teamPlayerIds.has(row.playerId)) {
      continue;
    }

    let oMeta = overallMeta.get(row.playerId);
    if (oMeta === undefined) {
      oMeta = { maxWindow: '', totalRw: 0 };
      overallMeta.set(row.playerId, oMeta);
    }
    if (row.patchWindow > oMeta.maxWindow) {
      oMeta.maxWindow = row.patchWindow;
    }
    oMeta.totalRw += row.rwGames;

    if (filters.patchWindow !== 'all' && row.patchWindow !== filters.patchWindow) {
      continue;
    }
    if (!patchWindowMatchesEvent(row.patchWindow, filters.event)) {
      continue;
    }

    let pAgg = filteredAgg.get(row.playerId);
    if (pAgg === undefined) {
      pAgg = { games: 0, wins: 0, rwGames: 0, rwWins: 0, champs: new Map() };
      filteredAgg.set(row.playerId, pAgg);
    }
    pAgg.games += row.games;
    pAgg.wins += row.wins;
    pAgg.rwGames += row.rwGames;
    pAgg.rwWins += row.rwWins;

    if (row.championId !== 'other') {
      const prevChamp = pAgg.champs.get(row.championId);
      if (prevChamp === undefined) {
        pAgg.champs.set(row.championId, {
          games: row.games,
          wins: row.wins,
          rwGames: row.rwGames,
          rwWins: row.rwWins,
        });
      } else {
        prevChamp.games += row.games;
        prevChamp.wins += row.wins;
        prevChamp.rwGames += row.rwGames;
        prevChamp.rwWins += row.rwWins;
      }
    }
  }

  // Pick one starter per role: prefer player active in filtered window first, then latest window, then rwGames, then games
  const starterIdByRole = new Map<Role, string>();
  for (const role of ROLE_ORDER) {
    const candidates = teamPlayers.filter((p) => p.primaryRole === role);
    if (candidates.length === 0) {
      continue;
    }
    candidates.sort((a, b) => {
      const aFilt = filteredAgg.get(a.id)?.rwGames ?? 0;
      const bFilt = filteredAgg.get(b.id)?.rwGames ?? 0;
      if ((bFilt > 0) !== (aFilt > 0)) {
        return bFilt > 0 ? 1 : -1;
      }
      if (bFilt !== aFilt) {
        return bFilt - aFilt;
      }
      const aMeta = overallMeta.get(a.id);
      const bMeta = overallMeta.get(b.id);
      const aWin = aMeta?.maxWindow ?? '';
      const bWin = bMeta?.maxWindow ?? '';
      if (aWin !== bWin) {
        return bWin.localeCompare(aWin);
      }
      const aRw = aMeta?.totalRw ?? 0;
      const bRw = bMeta?.totalRw ?? 0;
      if (aRw !== bRw) {
        return bRw - aRw;
      }
      return b.games - a.games || a.name.localeCompare(b.name);
    });
    const best = candidates[0];
    if (best !== undefined) {
      starterIdByRole.set(role, best.id);
    }
  }

  let totalTeamPlayerGames = 0;
  const players: PlayerPoolGroup[] = [];

  for (const player of teamPlayers) {
    const isStarter =
      player.primaryRole !== 'unassigned' && starterIdByRole.get(player.primaryRole) === player.id;
    const pAgg = filteredAgg.get(player.id);
    const games = pAgg?.games ?? 0;
    const wins = pAgg?.wins ?? 0;
    const rwGames = pAgg?.rwGames ?? 0;
    const rwWins = pAgg?.rwWins ?? 0;

    // Include players who played in the selected window OR are the active starter for their role
    if (games === 0 && !isStarter) {
      continue;
    }

    totalTeamPlayerGames += games;
    const priorWr = rwGames > 0 ? clamp(rwWins / rwGames, 0, 1) : 0.5;
    const champions: PlayerChampionPoolRow[] = [];

    if (pAgg !== undefined) {
      for (const [champId, stats] of pAgg.champs.entries()) {
        const winRate = stats.games > 0 ? clamp(stats.wins / stats.games, 0, 1) : 0;
        const comfortScore = computeComfortScore(
          stats.rwGames,
          stats.rwWins,
          priorWr,
          rwGames,
        );
        const shareOfPlayerGames = games > 0 ? clamp(stats.games / games, 0, 1) : 0;
        champions.push({
          champion: resolveChampionMeta(champId, championMap, championRolesMap),
          games: stats.games,
          n: stats.games,
          wins: stats.wins,
          winRate,
          winRateCi: wilsonInterval(stats.wins, stats.games),
          rwGames: Math.round(stats.rwGames * 100) / 100,
          rwWins: Math.round(stats.rwWins * 100) / 100,
          recency: computeRecencyMeta(stats.rwGames, stats.games),
          comfortScore,
          shareOfPlayerGames,
          lowSample: isLowSample(stats.games),
        });
      }
    }

    champions.sort(
      (a, b) =>
        b.comfortScore - a.comfortScore ||
        b.rwGames - a.rwGames ||
        b.games - a.games ||
        a.champion.name.localeCompare(b.champion.name),
    );

    const comfortCount = champions.filter((c) => c.games >= 3).length;
    const playerWr = games > 0 ? clamp(wins / games, 0, 1) : 0;

    players.push({
      playerId: player.id,
      name: player.name,
      role: player.primaryRole,
      isStarter,
      games,
      n: games,
      wins,
      winRate: playerWr,
      winRateCi: wilsonInterval(wins, games),
      rwGames: Math.round(rwGames * 100) / 100,
      recency: computeRecencyMeta(rwGames, games),
      uniqueChampions: champions.length,
      comfortCount,
      lowSample: isLowSample(games),
      champions,
    });
  }

  const dataRoleOrder: readonly DataRole[] = [...ROLE_ORDER, 'unassigned'];
  const roleIndex = (role: DataRole): number => dataRoleOrder.indexOf(role);
  players.sort(
    (a, b) =>
      roleIndex(a.role) - roleIndex(b.role) ||
      Number(b.isStarter) - Number(a.isStarter) ||
      b.rwGames - a.rwGames ||
      b.games - a.games ||
      a.name.localeCompare(b.name),
  );

  const starters = players.filter((p) => p.isStarter);
  const roleGroups = dataRoleOrder.map((role) => ({
    role,
    players: players.filter((p) => p.role === role),
  })).filter((group) => group.players.length > 0);

  const hasSideOrBucket = filters.side !== 'all' || filters.bucket !== 'all';
  const scopeNote = hasSideOrBucket
    ? 'Filtered by patch window and event (player pool export aggregates across sides and game buckets).'
    : 'Filtered by patch window and event.';

  return {
    totalTeamPlayerGames,
    players,
    starters,
    roleGroups,
    scopeNote,
  };
}

export function selectFlexPicks(
  data: DraftRoomData,
  filters: ScoutFilters,
  championMap: ReadonlyMap<string, ChampionRecord> = buildChampionLookup(data),
  championRolesMap: ReadonlyMap<string, readonly Role[]> = getChampionRolesMap(data),
  precomputedSummary?: TeamChampSummary,
): FlexPicksViewModel {
  const summary = precomputedSummary ?? aggregateTeamChamp(data, filters);
  const teamTotalGames = summary.totals.totalGames;

  const allProFlex: FlexPickRow[] = [];

  for (const entry of data.flex) {
    const nonZeroRoles = entry.roles.filter((r) => r.games > 0);
    if (nonZeroRoles.length < 2) {
      continue;
    }

    const sortedRoles = [...nonZeroRoles].sort(
      (a, b) => b.share - a.share || b.games - a.games || ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role),
    );
    const secondaryShare = sortedRoles[1]?.share ?? 0;

    const roles: FlexRoleDistribution[] = sortedRoles.map((r) => ({
      role: r.role,
      games: r.games,
      n: entry.totalGames,
      wins: r.wins,
      winRate: r.games > 0 ? clamp(r.wins / r.games, 0, 1) : 0,
      share: clamp(r.share, 0, 1),
      lowSample: isLowSample(r.games),
    }));

    const topRole = roles[0];
    const secondRole = roles[1];
    const thirdRole = roles[2];
    const parts: string[] = [];
    if (topRole !== undefined) {
      parts.push(
        `Ends up ${ROLE_LABELS[topRole.role].toLowerCase()} ${formatPercent(topRole.share, 0)} (n=${entry.totalGames})`,
      );
    }
    if (secondRole !== undefined) {
      parts.push(
        `${ROLE_LABELS[secondRole.role].toLowerCase()} ${formatPercent(secondRole.share, 0)} (${secondRole.games}/${entry.totalGames})`,
      );
    }
    if (thirdRole !== undefined && thirdRole.share >= 0.08) {
      parts.push(
        `${ROLE_LABELS[thirdRole.role].toLowerCase()} ${formatPercent(thirdRole.share, 0)}`,
      );
    }

    const teamAgg = summary.byChamp.get(entry.championId);
    const teamPicks = teamAgg?.picks ?? 0;
    const teamRwPicks = teamAgg?.rwPicks ?? 0;
    const playedByTeam = teamPicks > 0;
    const recency: RecencyMeta = playedByTeam
      ? computeRecencyMeta(teamRwPicks, teamPicks, 'Team pick recency')
      : computeRecencyMeta(0, 0, 'Pro corpus flex split');

    allProFlex.push({
      champion: resolveChampionMeta(entry.championId, championMap, championRolesMap, entry.name),
      totalGames: entry.totalGames,
      n: entry.totalGames,
      teamPicks,
      teamN: teamTotalGames,
      playedByTeam,
      secondaryShare,
      roles,
      summarySentence: parts.join(', '),
      recency,
      lowSample: isLowSample(entry.totalGames),
    });
  }

  allProFlex.sort(
    (a, b) =>
      Number(b.playedByTeam) - Number(a.playedByTeam) ||
      b.teamPicks - a.teamPicks ||
      b.secondaryShare - a.secondaryShare ||
      b.totalGames - a.totalGames ||
      a.champion.name.localeCompare(b.champion.name),
  );

  const teamFlex = allProFlex
    .filter((row) => row.playedByTeam)
    .sort(
      (a, b) =>
        b.teamPicks - a.teamPicks ||
        b.secondaryShare - a.secondaryShare ||
        b.totalGames - a.totalGames ||
        a.champion.name.localeCompare(b.champion.name),
    );

  return {
    teamFlex,
    allProFlex,
    totalMultiRoleCount: allProFlex.length,
  };
}

function simulateHypotheticalBo5Depth(
  data: DraftRoomData,
  filters: ScoutFilters,
  teamName: string,
  opposingReferenceName: string,
  championMap: ReadonlyMap<string, ChampionRecord>,
): readonly PlayerDepthCurve[] {
  const scoutedComfort = getTeamPlayersComfort(data, filters.teamId, 'blue', 3);
  if (scoutedComfort.length === 0) {
    return [];
  }

  const opposingComfort = getTeamPlayersComfort(data, filters.referenceTeamId, 'red', 3);

  // Build champion pool large enough for 5 full 20-action games (100 actions)
  const poolSet = new Set<string>();
  for (const champ of data.champions) {
    poolSet.add(champ.id);
  }
  for (const player of scoutedComfort) {
    for (const champId of player.champions) {
      poolSet.add(champId);
    }
  }
  for (const player of opposingComfort) {
    for (const champId of player.champions) {
      poolSet.add(champId);
    }
  }
  let fillerIdx = 0;
  while (poolSet.size < 110) {
    poolSet.add(`__sim_filler_${fillerIdx}`);
    fillerIdx += 1;
  }

  const allComfortIds = new Set<string>();
  for (const p of scoutedComfort) {
    for (const c of p.champions) {
      allComfortIds.add(c);
    }
  }
  for (const p of opposingComfort) {
    for (const c of p.champions) {
      allComfortIds.add(c);
    }
  }

  let series: SeriesState = createSeries({
    format: 'bo5',
    variant: filters.variant,
    blueTeam: teamName,
    redTeam: opposingReferenceName,
    championPool: [...poolSet],
  });

  const formatChamp = (id: string): string => championMap.get(id)?.name ?? id;

  const snapshotsByPlayer = new Map<string, SeriesDepthPoint[]>();
  const prevLockedByPlayer = new Map<string, Set<string>>();

  const recordSnapshot = (gameNumber: number, currentSeries: SeriesState): void => {
    const pools = remainingPool(currentSeries, scoutedComfort, 'blue');
    for (const pool of pools) {
      const prevLocked = prevLockedByPlayer.get(pool.playerId) ?? new Set<string>();
      const cumulativeIds = pool.lockedOutChampions.map((entry) => entry.championId);
      const newlyLocked = cumulativeIds
        .filter((id) => !prevLocked.has(id))
        .map(formatChamp);
      const nextLockedSet = new Set<string>(cumulativeIds);
      prevLockedByPlayer.set(pool.playerId, nextLockedSet);

      const list = snapshotsByPlayer.get(pool.playerId) ?? [];
      list.push({
        gameNumber,
        label: `G${gameNumber}`,
        remainingCount: pool.remainingChampions.length,
        totalComfort: pool.totalComfort,
        newlyLockedChampions: newlyLocked,
        cumulativeLockedChampions: cumulativeIds.map(formatChamp),
        belowWarning: pool.remainingChampions.length < filters.minComfort,
      });
      snapshotsByPlayer.set(pool.playerId, list);
    }
  };

  // G1 start snapshot (0 lockouts)
  recordSnapshot(1, series);

  // Simulate games 1..4 so we observe remaining pools entering G2, G3, G4, G5
  for (let gameNum = 1; gameNum <= 4; gameNum += 1) {
    const pickedRolesBlue = new Set<Role>();
    const pickedRolesRed = new Set<Role>();

    const choosePick = (
      roster: readonly PlayerComfort[],
      pickedRoles: Set<Role>,
      legalSet: ReadonlySet<string>,
      legalList: readonly string[],
    ): string => {
      const nextPlayer = roster.find((p) => !pickedRoles.has(p.role));
      if (nextPlayer !== undefined) {
        pickedRoles.add(nextPlayer.role);
        const topComfort = nextPlayer.champions.find((c) => legalSet.has(c));
        if (topComfort !== undefined) {
          return topComfort;
        }
      }
      // Fallback: pick a non-comfort legal champion if available
      const neutral = legalList.find((c) => !allComfortIds.has(c));
      if (neutral !== undefined) {
        return neutral;
      }
      return legalList[0] ?? '';
    };

    const chooseBan = (legalList: readonly string[]): string => {
      const nonComfort = legalList.find((c) => !allComfortIds.has(c));
      return nonComfort ?? legalList[0] ?? '';
    };

    for (const step of PRO_ORDER) {
      const legalList = legalActions(series);
      if (legalList.length === 0) {
        break;
      }
      const legalSet = new Set<string>(legalList);
      let chosen: string;
      if (step.kind === 'ban') {
        chosen = chooseBan(legalList);
      } else if (step.side === 'blue') {
        chosen = choosePick(scoutedComfort, pickedRolesBlue, legalSet, legalList);
      } else {
        chosen = choosePick(opposingComfort, pickedRolesRed, legalSet, legalList);
      }
      if (chosen !== '') {
        series = applyAction(series, chosen);
      }
    }

    // Alternate game winners (1-0, 1-1, 2-1, 2-2) so Bo5 reaches Game 5
    const winnerSide: Side = gameNum % 2 === 1 ? 'blue' : 'red';
    series = finishGame(series, winnerSide);
    recordSnapshot(gameNum + 1, series);
  }

  const depthRecordMap = new Map(
    data.fearlessShift.playerPoolDepth.map((rec) => [rec.playerId, rec]),
  );
  const playerRecordMap = new Map(data.players.map((p) => [p.id, p]));

  return scoutedComfort.map((player): PlayerDepthCurve => {
    const depthRec = depthRecordMap.get(player.playerId);
    const pRec = playerRecordMap.get(player.playerId);
    const totalGamesN = depthRec?.totalGames ?? pRec?.games ?? 0;
    const points = snapshotsByPlayer.get(player.playerId) ?? [];
    return {
      playerId: player.playerId,
      name: player.name,
      role: player.role,
      totalGamesN,
      historicalUniqueChamps: depthRec?.uniqueChamps ?? player.champions.length,
      historicalG3PlusGames: depthRec?.g3PlusGames ?? 0,
      historicalG3PlusChamps: depthRec?.champsG3Plus ?? 0,
      initialComfort: player.champions.length,
      lowSample: isLowSample(totalGamesN),
      points,
    };
  });
}

export function selectFearlessShift(
  data: DraftRoomData,
  filters: ScoutFilters,
  championMap: ReadonlyMap<string, ChampionRecord> = buildChampionLookup(data),
  championRolesMap: ReadonlyMap<string, readonly Role[]> = getChampionRolesMap(data),
): FearlessShiftViewModel {
  const teamNames = buildTeamNameMap(data);
  const teamName = teamNames.get(filters.teamId) ?? filters.teamId;
  const opposingReferenceName =
    teamNames.get(filters.referenceTeamId) ??
    (filters.referenceTeamId === OUR_TEAM_ID ? OUR_TEAM_NAME : filters.referenceTeamId);

  let g1N = 0;
  let g2N = 0;
  let g3PlusN = 0;

  let g1TotalRwPicks = 0;
  let g1TotalRwBans = 0;
  let g3TotalRwPicks = 0;
  let g3TotalRwBans = 0;

  interface BucketStats {
    g1Picks: number;
    g1Bans: number;
    g1PickRate: number;
    g1BanRate: number;
    g1RwPicks: number;
    g1RwBans: number;
    g2Picks: number;
    g2Bans: number;
    g2PickRate: number;
    g2BanRate: number;
    g2RwPicks: number;
    g2RwBans: number;
    g3Picks: number;
    g3Bans: number;
    g3PickRate: number;
    g3BanRate: number;
    g3RwPicks: number;
    g3RwBans: number;
  }

  const byChamp = new Map<string, BucketStats>();

  for (const row of data.fearlessShift.teamShifts.iterRows()) {
    if (row.teamId !== filters.teamId || row.championId === 'other') {
      continue;
    }

    let entry = byChamp.get(row.championId);
    if (entry === undefined) {
      entry = {
        g1Picks: 0,
        g1Bans: 0,
        g1PickRate: 0,
        g1BanRate: 0,
        g1RwPicks: 0,
        g1RwBans: 0,
        g2Picks: 0,
        g2Bans: 0,
        g2PickRate: 0,
        g2BanRate: 0,
        g2RwPicks: 0,
        g2RwBans: 0,
        g3Picks: 0,
        g3Bans: 0,
        g3PickRate: 0,
        g3BanRate: 0,
        g3RwPicks: 0,
        g3RwBans: 0,
      };
      byChamp.set(row.championId, entry);
    }

    if (row.bucket === '1') {
      if (row.gamesInBucket > g1N) {
        g1N = row.gamesInBucket;
      }
      entry.g1Picks += row.picks;
      entry.g1Bans += row.bans;
      entry.g1PickRate = row.pickRate;
      entry.g1BanRate = row.banRate;
      entry.g1RwPicks += row.rwPicks;
      entry.g1RwBans += row.rwBans;
      g1TotalRwPicks += row.rwPicks;
      g1TotalRwBans += row.rwBans;
    } else if (row.bucket === '2') {
      if (row.gamesInBucket > g2N) {
        g2N = row.gamesInBucket;
      }
      entry.g2Picks += row.picks;
      entry.g2Bans += row.bans;
      entry.g2PickRate = row.pickRate;
      entry.g2BanRate = row.banRate;
      entry.g2RwPicks += row.rwPicks;
      entry.g2RwBans += row.rwBans;
    } else {
      if (row.gamesInBucket > g3PlusN) {
        g3PlusN = row.gamesInBucket;
      }
      entry.g3Picks += row.picks;
      entry.g3Bans += row.bans;
      entry.g3PickRate = row.pickRate;
      entry.g3BanRate = row.banRate;
      entry.g3RwPicks += row.rwPicks;
      entry.g3RwBans += row.rwBans;
      g3TotalRwPicks += row.rwPicks;
      g3TotalRwBans += row.rwBans;
    }
  }

  // 5 picks and 5 bans per team-game -> divide sum(rw) by 5 for effective rw games per bucket
  const g1EffPickGames = g1TotalRwPicks / 5;
  const g1EffBanGames = g1TotalRwBans / 5;
  const g3EffPickGames = g3TotalRwPicks / 5;
  const g3EffBanGames = g3TotalRwBans / 5;

  const movers: FearlessMoverRow[] = [];
  for (const [championId, st] of byChamp.entries()) {
    const g1PickRate = g1N > 0 ? clamp(st.g1Picks / g1N, 0, 1) : 0;
    const g1BanRate = g1N > 0 ? clamp(st.g1Bans / g1N, 0, 1) : 0;
    const g2PickRate = g2N > 0 ? clamp(st.g2Picks / g2N, 0, 1) : 0;
    const g2BanRate = g2N > 0 ? clamp(st.g2Bans / g2N, 0, 1) : 0;
    const g3PickRate = g3PlusN > 0 ? clamp(st.g3Picks / g3PlusN, 0, 1) : 0;
    const g3BanRate = g3PlusN > 0 ? clamp(st.g3Bans / g3PlusN, 0, 1) : 0;

    const g1RwPickShare =
      g1EffPickGames > 0 ? clamp(st.g1RwPicks / g1EffPickGames, 0, 1) : g1PickRate;
    const g1RwBanShare =
      g1EffBanGames > 0 ? clamp(st.g1RwBans / g1EffBanGames, 0, 1) : g1BanRate;
    const g3RwPickShare =
      g3EffPickGames > 0 ? clamp(st.g3RwPicks / g3EffPickGames, 0, 1) : g3PickRate;
    const g3RwBanShare =
      g3EffBanGames > 0 ? clamp(st.g3RwBans / g3EffBanGames, 0, 1) : g3BanRate;

    const pickRateDelta = g3PickRate - g1PickRate;
    const weightedPickShareDelta = g3RwPickShare - g1RwPickShare;
    const banRateDelta = g3BanRate - g1BanRate;
    const weightedBanShareDelta = g3RwBanShare - g1RwBanShare;
    const combinedDelta = weightedPickShareDelta + weightedBanShareDelta;

    const totalRaw =
      st.g1Picks + st.g1Bans + st.g2Picks + st.g2Bans + st.g3Picks + st.g3Bans;
    const totalRw =
      st.g1RwPicks + st.g1RwBans + st.g2RwPicks + st.g2RwBans + st.g3RwPicks + st.g3RwBans;

    movers.push({
      champion: resolveChampionMeta(championId, championMap, championRolesMap),
      g1Picks: st.g1Picks,
      g1Bans: st.g1Bans,
      g1N,
      g1PickRate,
      g1BanRate,
      g1RwPickShare,
      g1RwBanShare,
      g2Picks: st.g2Picks,
      g2Bans: st.g2Bans,
      g2N,
      g2PickRate,
      g2BanRate,
      g3Picks: st.g3Picks,
      g3Bans: st.g3Bans,
      g3N: g3PlusN,
      g3PickRate,
      g3BanRate,
      g3RwPickShare,
      g3RwBanShare,
      pickRateDelta,
      weightedPickShareDelta,
      banRateDelta,
      weightedBanShareDelta,
      combinedDelta,
      recency: computeRecencyMeta(totalRw, totalRaw, 'Fearless multi-game series'),
      lowSample: isLowSample(g1N) || isLowSample(g3PlusN),
    });
  }

  const moversByPick = [...movers]
    .filter((m) => m.g1Picks > 0 || m.g2Picks > 0 || m.g3Picks > 0)
    .sort(
      (a, b) =>
        Math.abs(b.weightedPickShareDelta) - Math.abs(a.weightedPickShareDelta) ||
        Math.abs(b.pickRateDelta) - Math.abs(a.pickRateDelta) ||
        a.champion.name.localeCompare(b.champion.name),
    );

  const moversByBan = [...movers]
    .filter((m) => m.g1Bans > 0 || m.g2Bans > 0 || m.g3Bans > 0)
    .sort(
      (a, b) =>
        Math.abs(b.weightedBanShareDelta) - Math.abs(a.weightedBanShareDelta) ||
        Math.abs(b.banRateDelta) - Math.abs(a.banRateDelta) ||
        a.champion.name.localeCompare(b.champion.name),
    );

  const moversByCombined = [...movers].sort(
    (a, b) =>
      Math.abs(b.combinedDelta) - Math.abs(a.combinedDelta) ||
      a.champion.name.localeCompare(b.champion.name),
  );

  const depthCurves = simulateHypotheticalBo5Depth(
    data,
    filters,
    teamName,
    opposingReferenceName,
    championMap,
  );

  const avgRemainingByGame = [1, 2, 3, 4, 5].map((gameNumber) => {
    const counts: number[] = [];
    for (const curve of depthCurves) {
      const pt = curve.points.find((p) => p.gameNumber === gameNumber);
      if (pt !== undefined) {
        counts.push(pt.remainingCount);
      }
    }
    const avg =
      counts.length > 0
        ? Math.round((counts.reduce((acc, v) => acc + v, 0) / counts.length) * 10) / 10
        : 0;
    return {
      gameNumber,
      label: `G${gameNumber}`,
      avgRemaining: avg,
      playersN: counts.length,
    };
  });

  return {
    g1N,
    g2N,
    g3PlusN,
    lowSampleG1: isLowSample(g1N),
    lowSampleG2: isLowSample(g2N),
    lowSampleG3Plus: isLowSample(g3PlusN),
    moversByPick,
    moversByBan,
    moversByCombined,
    depthCurves,
    variant: filters.variant,
    minComfort: filters.minComfort,
    opposingReferenceName,
    avgRemainingByGame,
  };
}

export function selectJudgeSummaries(
  data: DraftRoomData,
  filters: ScoutFilters,
  teamName: string,
  banPatterns: BanPatternsViewModel,
  firstPick: FirstPickViewModel,
  fearlessShift: FearlessShiftViewModel,
  championMap: ReadonlyMap<string, ChampionRecord>,
  championRolesMap: ReadonlyMap<string, readonly Role[]>,
  teamSummary: TeamChampSummary,
): JudgeSummaryViewModel {
  const candidates: RepeatedHabitCardItem[] = [];
  const windowLabel =
    filters.patchWindow === 'all' ? 'all windows' : filters.patchWindow;
  const bucketLabel =
    filters.bucket === 'all' ? 'all games' : `G${filters.bucket}`;

  // 1. Filtered team picks (side-specific when available)
  for (const [champId, agg] of teamSummary.byChamp.entries()) {
    const champ = resolveChampionMeta(champId, championMap, championRolesMap);
    if (agg.bluePicks > 0 && teamSummary.totals.blueGames > 0) {
      const share = clamp(agg.bluePicks / teamSummary.totals.blueGames, 0, 1);
      candidates.push({
        champion: champ,
        habitLabel: 'Blue pick',
        contextLabel: `Blue side, ${windowLabel}, ${bucketLabel}`,
        side: 'blue',
        count: agg.bluePicks,
        n: teamSummary.totals.blueGames,
        share,
        ci: wilsonInterval(agg.bluePicks, teamSummary.totals.blueGames),
        recency: computeRecencyMeta(agg.blueRwPicks, agg.bluePicks),
        lowSample: isLowSample(teamSummary.totals.blueGames),
      });
    }
    if (agg.redPicks > 0 && teamSummary.totals.redGames > 0) {
      const share = clamp(agg.redPicks / teamSummary.totals.redGames, 0, 1);
      candidates.push({
        champion: champ,
        habitLabel: 'Red pick',
        contextLabel: `Red side, ${windowLabel}, ${bucketLabel}`,
        side: 'red',
        count: agg.redPicks,
        n: teamSummary.totals.redGames,
        share,
        ci: wilsonInterval(agg.redPicks, teamSummary.totals.redGames),
        recency: computeRecencyMeta(agg.redRwPicks, agg.redPicks),
        lowSample: isLowSample(teamSummary.totals.redGames),
      });
    }
  }

  // 2. Filtered team bans by side
  for (const row of banPatterns.heatBlue.slice(0, 6)) {
    candidates.push({
      champion: row.champion,
      habitLabel: 'Blue ban',
      contextLabel: `Blue bans, ${windowLabel}, ${bucketLabel}`,
      side: 'blue',
      count: row.bans,
      n: row.n,
      share: row.rawShare,
      ci: row.ci,
      recency: row.recency,
      lowSample: row.lowSample,
    });
  }
  for (const row of banPatterns.heatRed.slice(0, 6)) {
    candidates.push({
      champion: row.champion,
      habitLabel: 'Red ban',
      contextLabel: `Red bans, ${windowLabel}, ${bucketLabel}`,
      side: 'red',
      count: row.bans,
      n: row.n,
      share: row.rawShare,
      ci: row.ci,
      recency: row.recency,
      lowSample: row.lowSample,
    });
  }

  // 3. First-pick and first-ban priority openers
  for (const entry of firstPick.blue.firstPicks.slice(0, 4)) {
    candidates.push({
      champion: entry.champion,
      habitLabel: 'Blue first pick (P1)',
      contextLabel: 'Blue opener, all splits',
      side: 'blue',
      count: entry.count,
      n: entry.n,
      share: entry.share,
      ci: entry.ci,
      recency: entry.recency,
      lowSample: entry.lowSample,
    });
  }
  for (const entry of firstPick.red.firstPicks.slice(0, 4)) {
    candidates.push({
      champion: entry.champion,
      habitLabel: 'Red first pick (P1)',
      contextLabel: 'Red opener, all splits',
      side: 'red',
      count: entry.count,
      n: entry.n,
      share: entry.share,
      ci: entry.ci,
      recency: entry.recency,
      lowSample: entry.lowSample,
    });
  }
  for (const entry of firstPick.blue.firstBans.slice(0, 4)) {
    candidates.push({
      champion: entry.champion,
      habitLabel: 'Blue first ban (B1)',
      contextLabel: 'Blue B1 opener, all splits',
      side: 'blue',
      count: entry.count,
      n: entry.n,
      share: entry.share,
      ci: entry.ci,
      recency: entry.recency,
      lowSample: entry.lowSample,
    });
  }
  for (const entry of firstPick.red.firstBans.slice(0, 4)) {
    candidates.push({
      champion: entry.champion,
      habitLabel: 'Red first ban (R1)',
      contextLabel: 'Red R1 opener, all splits',
      side: 'red',
      count: entry.count,
      n: entry.n,
      share: entry.share,
      ci: entry.ci,
      recency: entry.recency,
      lowSample: entry.lowSample,
    });
  }

  // Prefer habits with n >= 5 and count >= 2, sorted by share then count; deduplicate by championId
  candidates.sort((a, b) => {
    const aSolid = !a.lowSample && a.count >= 2 ? 1 : 0;
    const bSolid = !b.lowSample && b.count >= 2 ? 1 : 0;
    if (aSolid !== bSolid) {
      return bSolid - aSolid;
    }
    return (
      b.share - a.share ||
      b.count - a.count ||
      b.n - a.n ||
      a.champion.name.localeCompare(b.champion.name)
    );
  });

  const seenChamps = new Set<string>();
  const repeatsMost: RepeatedHabitCardItem[] = [];
  for (const item of candidates) {
    if (seenChamps.has(item.champion.id)) {
      continue;
    }
    seenChamps.add(item.champion.id);
    repeatsMost.push(item);
    if (repeatsMost.length >= 3) {
      break;
    }
  }

  const repeatsScopeNote = `Window: ${windowLabel}, side: ${filters.side}, bucket: ${bucketLabel} (filtered n=${teamSummary.totals.totalGames}).`;

  // Compute Question 2 sentence: "How does their draft shift in G3/G4/G5?"
  const pickRisers = fearlessShift.moversByPick.filter((m) => m.weightedPickShareDelta > 0.005);
  const pickDroppers = fearlessShift.moversByPick.filter((m) => m.weightedPickShareDelta < -0.005);
  const topRiser = pickRisers[0] ?? fearlessShift.moversByBan.find((m) => m.weightedBanShareDelta > 0.005);
  const topDropper =
    pickDroppers[0] ?? fearlessShift.moversByBan.find((m) => m.weightedBanShareDelta < -0.005);

  const g4Summary = fearlessShift.avgRemainingByGame.find((g) => g.gameNumber === 4);
  const avgComfortLeftG4 = g4Summary?.avgRemaining ?? 0;
  const startersN = g4Summary?.playersN ?? 0;

  let shallowestPlayer: { curve: PlayerDepthCurve; g4Remaining: number } | null = null;
  for (const curve of fearlessShift.depthCurves) {
    const g4 = curve.points.find((p) => p.gameNumber === 4);
    if (g4 === undefined) {
      continue;
    }
    if (
      shallowestPlayer === null ||
      g4.remainingCount < shallowestPlayer.g4Remaining ||
      (g4.remainingCount === shallowestPlayer.g4Remaining &&
        curve.initialComfort < shallowestPlayer.curve.initialComfort)
    ) {
      shallowestPlayer = { curve, g4Remaining: g4.remainingCount };
    }
  }

  const topRiserLabel =
    topRiser !== undefined
      ? `${topRiser.champion.name} (${formatSignedPp(topRiser.weightedPickShareDelta !== 0 ? topRiser.weightedPickShareDelta : topRiser.weightedBanShareDelta)})`
      : null;
  const topDropperLabel =
    topDropper !== undefined
      ? `${topDropper.champion.name} (${formatSignedPp(topDropper.weightedPickShareDelta !== 0 ? topDropper.weightedPickShareDelta : topDropper.weightedBanShareDelta)})`
      : null;
  const shallowestRoleG4Label =
    shallowestPlayer !== null
      ? `${ROLE_LABELS[shallowestPlayer.curve.role]} (${shallowestPlayer.curve.name}): ${shallowestPlayer.g4Remaining} left`
      : null;

  const sentenceParts: string[] = [];
  if (fearlessShift.g3PlusN > 0 && fearlessShift.g1N > 0) {
    const moverBits: string[] = [];
    if (topRiser !== undefined) {
      const isPick = topRiser.weightedPickShareDelta > 0.005;
      const delta = isPick ? topRiser.weightedPickShareDelta : topRiser.weightedBanShareDelta;
      const g3Rate = isPick ? topRiser.g3PickRate : topRiser.g3BanRate;
      moverBits.push(
        `shifts toward ${topRiser.champion.name} (${formatSignedPp(delta)}, ${formatPercent(g3Rate, 0)} in G3+)`,
      );
    }
    if (topDropper !== undefined) {
      const isPick = topDropper.weightedPickShareDelta < -0.005;
      const delta = isPick ? topDropper.weightedPickShareDelta : topDropper.weightedBanShareDelta;
      moverBits.push(
        `away from ${topDropper.champion.name} (${formatSignedPp(delta)})`,
      );
    }
    if (moverBits.length > 0) {
      sentenceParts.push(
        `From G1 (n=${fearlessShift.g1N}) to G3+ (n=${fearlessShift.g3PlusN}), ${teamName} ${moverBits.join(' and ')}.`,
      );
    } else {
      sentenceParts.push(
        `${teamName} has n=${fearlessShift.g1N} G1 games and n=${fearlessShift.g3PlusN} G3+ Fearless games with flat pick shares.`,
      );
    }
  } else {
    sentenceParts.push(
      `No multi-game Fearless G3+ shift sample recorded for ${teamName} (G1 n=${fearlessShift.g1N}, G3+ n=${fearlessShift.g3PlusN}).`,
    );
  }

  if (shallowestPlayer !== null && startersN > 0) {
    const roleLower = ROLE_LABELS[shallowestPlayer.curve.role].toLowerCase();
    const pronoun = filters.isSelfScout ? 'Our' : 'Their';
    sentenceParts.push(
      `Under ${filters.variant} Fearless Bo5, ${pronoun.toLowerCase()} starters average ${avgComfortLeftG4.toFixed(1)} comfort picks left by G4 (n=${startersN} roles), tightest at ${roleLower} (${shallowestPlayer.curve.name}, ${shallowestPlayer.g4Remaining} of ${shallowestPlayer.curve.initialComfort} left, n=${shallowestPlayer.curve.totalGamesN} games).`,
    );
  } else if (data.players.filter((p) => p.teamId === filters.teamId).length === 0) {
    sentenceParts.push('No player comfort history available to project Bo5 pool depth (n=0).');
  }

  return {
    repeatsMost,
    repeatsScopeNote,
    shiftSentence: sentenceParts.join(' '),
    shiftHeadlineMetrics: {
      g1N: fearlessShift.g1N,
      g3PlusN: fearlessShift.g3PlusN,
      topRiserLabel,
      topDropperLabel,
      shallowestRoleG4Label,
      avgComfortLeftG4,
      startersN,
    },
  };
}

export function selectScoutViewModel(
  data: DraftRoomData,
  filters: ScoutFilters,
): ScoutViewModel {
  const championMap = buildChampionLookup(data);
  const championRolesMap = getChampionRolesMap(data);
  const team = findTeam(data.teams, filters.teamId);
  const referenceTeam = findTeam(data.teams, filters.referenceTeamId);

  const teamName =
    team?.name ?? (filters.teamId === OUR_TEAM_ID ? OUR_TEAM_NAME : filters.teamId);
  const referenceTeamName =
    referenceTeam?.name ??
    (filters.referenceTeamId === OUR_TEAM_ID ? OUR_TEAM_NAME : filters.referenceTeamId);

  const filterOptions = selectScoutFilterOptions(data, filters.teamId);
  const teamSummary = aggregateTeamChamp(data, filters);

  const banPatterns = selectBanPatterns(
    data,
    filters,
    championMap,
    championRolesMap,
    teamSummary,
  );
  const firstPick = selectFirstPickPriority(
    data,
    filters,
    championMap,
    championRolesMap,
  );
  const playerPools = selectPlayerPools(
    data,
    filters,
    championMap,
    championRolesMap,
  );
  const flexPicks = selectFlexPicks(
    data,
    filters,
    championMap,
    championRolesMap,
    teamSummary,
  );
  const fearlessShift = selectFearlessShift(
    data,
    filters,
    championMap,
    championRolesMap,
  );
  const judgeSummary = selectJudgeSummaries(
    data,
    filters,
    teamName,
    banPatterns,
    firstPick,
    fearlessShift,
    championMap,
    championRolesMap,
    teamSummary,
  );

  return {
    teamId: filters.teamId,
    teamName,
    referenceTeamId: filters.referenceTeamId,
    referenceTeamName,
    isSelfScout: filters.isSelfScout,
    teamTotalGames: team?.games ?? 0,
    teamTotalWins: team?.wins ?? 0,
    teamLeagues: team?.leagues ?? [],
    latestPatch: team?.latestPatch ?? '',
    ddVersion: data.manifest.ddVersion,
    filters,
    filterOptions,
    filteredGamesN: teamSummary.totals.totalGames,
    filteredLowSample: isLowSample(teamSummary.totals.totalGames),
    judgeSummary,
    banPatterns,
    firstPick,
    playerPools,
    flexPicks,
    fearlessShift,
  };
}
