import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DD_VERSION,
  DEFAULT_OPPONENT_ID,
  OUR_TEAM_ID,
  OUR_TEAM_NAME,
  createFearlessShiftTable,
  createPlayerChampTable,
  createTeamChampTable,
  loadDraftRoomData,
} from '../data.ts';
import type {
  ChampionRecord,
  DraftRoomData,
  FearlessShiftRowTuple,
  FirstPickStat,
  FlexStat,
  PlayerChampRowTuple,
  PlayerRecord,
  TargetBanStat,
  TeamChampRowTuple,
  TeamRecord,
} from '../data.ts';
import {
  LOW_SAMPLE_THRESHOLD,
  clamp,
  computeComfortScore,
  computeRecencyMeta,
  createDefaultScoutFilters,
  formatPercent,
  formatSignedPp,
  isLowSample,
  parseEventYear,
  patchWindowMatchesEvent,
  resolveDefaultEvent,
  selectBanPatterns,
  selectFearlessShift,
  selectFirstPickPriority,
  selectFlexPicks,
  selectPlayerPools,
  selectScoutFilterOptions,
  selectScoutViewModel,
  wilsonInterval,
} from './index.ts';
import type { ScoutFilters, ScoutViewModel } from './index.ts';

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

function buildEmptyDataset(): DraftRoomData {
  return {
    source: 'fixture',
    manifest: {
      coverage: {
        byLeagueYear: [],
        champions: 0,
        games: 0,
        players: 0,
        series: 0,
        teams: 0,
      },
      ddVersion: DEFAULT_DD_VERSION,
      demoSeriesId: '',
      fearlessFindings: [],
      fileSizes: {},
      generatedAt: 'test',
      lcs2026FearlessVariant: 'global',
      patchWindows: [],
      pruned: false,
      prunedRows: 0,
      rulesFindings: {},
    },
    teams: [],
    players: [],
    champions: [],
    teamChamp: createTeamChampTable([]),
    playerChamp: createPlayerChampTable([]),
    flex: [],
    fearlessShift: {
      playerPoolDepth: [],
      teamShifts: createFearlessShiftTable([]),
    },
    firstPick: [],
    targetBans: [],
    howToWin: [],
    macroPaths: { gridSize: 24, mapMax: 15000, entries: [] },
    macroObjectives: { binSeconds: 30, maxSeconds: 1200, teams: [] },
    demoSeries: null,
    diagnostics: [],
  };
}

function buildSyntheticDataset(): DraftRoomData {
  const champions: readonly ChampionRecord[] = [
    { id: 'c-azir', name: 'Azir', ddKey: 'Azir', partype: 'Mana', resource: 'mana', tags: ['Mage'] },
    { id: 'c-ori', name: 'Orianna', ddKey: 'Orianna', partype: 'Mana', resource: 'mana', tags: ['Mage'] },
    { id: 'c-poppy', name: 'Poppy', ddKey: 'Poppy', partype: 'Mana', resource: 'mana', tags: ['Tank'] },
    { id: 'c-vi', name: 'Vi', ddKey: 'Vi', partype: 'Mana', resource: 'mana', tags: ['Fighter'] },
    { id: 'c-ksante', name: "K'Sante", ddKey: 'KSante', partype: 'Mana', resource: 'mana', tags: ['Tank'] },
    { id: 'c-gnar', name: 'Gnar', ddKey: 'Gnar', partype: 'Rage', resource: 'other', tags: ['Fighter'] },
    { id: 'c-jinx', name: 'Jinx', ddKey: 'Jinx', partype: 'Mana', resource: 'mana', tags: ['Marksman'] },
    { id: 'c-varus', name: 'Varus', ddKey: 'Varus', partype: 'Mana', resource: 'mana', tags: ['Marksman'] },
    { id: 'c-rell', name: 'Rell', ddKey: 'Rell', partype: 'Mana', resource: 'mana', tags: ['Tank'] },
    { id: 'c-naut', name: 'Nautilus', ddKey: 'Nautilus', partype: 'Mana', resource: 'mana', tags: ['Tank'] },
    { id: 'c-corki', name: 'Corki', ddKey: 'Corki', partype: 'Mana', resource: 'mana', tags: ['Marksman'] },
    { id: 'c-aurora', name: 'Aurora', ddKey: 'Aurora', partype: 'Mana', resource: 'mana', tags: ['Mage'] },
    { id: 'c-sej', name: 'Sejuani', ddKey: 'Sejuani', partype: 'Mana', resource: 'mana', tags: ['Tank'] },
    { id: 'c-syndra', name: 'Syndra', ddKey: 'Syndra', partype: 'Mana', resource: 'mana', tags: ['Mage'] },
    { id: 'c-sylas', name: 'Sylas', ddKey: 'Sylas', partype: 'Mana', resource: 'mana', tags: ['Mage'] },
  ];

  const teams: readonly TeamRecord[] = [
    {
      id: OUR_TEAM_ID,
      name: OUR_TEAM_NAME,
      games: 20,
      wins: 14,
      latestPatch: '16.17',
      leagues: ['LCS 2026', 'LTA North 2025'],
    },
    {
      id: 'opp-1',
      name: 'Alpha Esports',
      games: 18,
      wins: 10,
      latestPatch: '16.17',
      leagues: ['LTA North 2025', 'LCS 2026'],
    },
  ];

  const players: readonly PlayerRecord[] = [
    // Opponent roster (including a former/sub top laner)
    { id: 'p-opp-top', name: 'ApexTop', teamId: 'opp-1', primaryRole: 'top', games: 15, wins: 9 },
    { id: 'p-opp-top-sub', name: 'SubTop', teamId: 'opp-1', primaryRole: 'top', games: 3, wins: 1 },
    { id: 'p-opp-jgl', name: 'ApexJgl', teamId: 'opp-1', primaryRole: 'jgl', games: 18, wins: 10 },
    { id: 'p-opp-mid', name: 'ApexMid', teamId: 'opp-1', primaryRole: 'mid', games: 18, wins: 10 },
    { id: 'p-opp-bot', name: 'ApexBot', teamId: 'opp-1', primaryRole: 'bot', games: 18, wins: 10 },
    { id: 'p-opp-sup', name: 'ApexSup', teamId: 'opp-1', primaryRole: 'sup', games: 18, wins: 10 },
    // Cloud9 roster
    { id: 'p-c9-top', name: 'Thanatos', teamId: OUR_TEAM_ID, primaryRole: 'top', games: 20, wins: 14 },
    { id: 'p-c9-jgl', name: 'Blaber', teamId: OUR_TEAM_ID, primaryRole: 'jgl', games: 20, wins: 14 },
    { id: 'p-c9-mid', name: 'APA', teamId: OUR_TEAM_ID, primaryRole: 'mid', games: 20, wins: 14 },
    { id: 'p-c9-bot', name: 'Zven', teamId: OUR_TEAM_ID, primaryRole: 'bot', games: 20, wins: 14 },
    { id: 'p-c9-sup', name: 'Vulcan', teamId: OUR_TEAM_ID, primaryRole: 'sup', games: 20, wins: 14 },
  ];

  // Note: games & rwGames repeat per (patch, side, bucket) slice across champions.
  // 2026-S3 has 6 blue G1 games + 4 red G1 games + 2 red G3+ games = 12 total games.
  // 2025-S2 has 3 blue G1 games (low sample!).
  const teamChampRows: readonly TeamChampRowTuple[] = [
    // Slice 1: 16.17 | blue | 1 -> 6 games, rwGames 5.4
    ['opp-1', 'c-poppy', '16.17', '2026-S3', 'blue', '1', 1, 5, 1, 6, 0.9, 4.5, 0.9, 5.4],
    ['opp-1', 'c-azir', '16.17', '2026-S3', 'blue', '1', 4, 1, 3, 6, 3.6, 0.9, 2.7, 5.4],
    ['opp-1', 'c-corki', '16.17', '2026-S3', 'blue', '1', 3, 0, 2, 6, 2.7, 0.0, 1.8, 5.4],
    // Slice 2: 16.17 | red | 1 -> 4 games, rwGames 3.6
    ['opp-1', 'c-poppy', '16.17', '2026-S3', 'red', '1', 0, 3, 0, 4, 0.0, 2.7, 0.0, 3.6],
    ['opp-1', 'c-vi', '16.17', '2026-S3', 'red', '1', 3, 1, 2, 4, 2.7, 0.9, 1.8, 3.6],
    // Slice 3: 16.17 | red | 3+ -> 2 games, rwGames 1.8 (low sample on its own)
    ['opp-1', 'c-aurora', '16.17', '2026-S3', 'red', '3+', 2, 0, 1, 2, 1.8, 0.0, 0.9, 1.8],
    ['opp-1', 'c-syndra', '16.17', '2026-S3', 'red', '3+', 0, 2, 0, 2, 0.0, 1.8, 0.0, 1.8],
    // Older 2025-S2 slice: 15.10 | blue | 1 -> 3 games, rwGames 0.6 (low recency + low sample)
    ['opp-1', 'c-gnar', '15.10', '2025-S2', 'blue', '1', 2, 1, 1, 3, 0.4, 0.2, 0.2, 0.6],
    // C9 self-scout rows in 2026-S3 (5 blue G1 games)
    [OUR_TEAM_ID, 'c-azir', '16.17', '2026-S3', 'blue', '1', 4, 1, 3, 5, 3.6, 0.9, 2.7, 4.5],
    [OUR_TEAM_ID, 'c-vi', '16.17', '2026-S3', 'blue', '1', 3, 2, 2, 5, 2.7, 1.8, 1.8, 4.5],
  ];

  const playerChampRows: readonly PlayerChampRowTuple[] = [
    // Opponent Top
    ['p-opp-top', 'top', 'c-ksante', '16.17', '2026-S3', 6, 4, 5.4, 3.6],
    ['p-opp-top', 'top', 'c-gnar', '16.17', '2026-S3', 4, 3, 3.6, 2.7],
    ['p-opp-top', 'top', 'c-aurora', '16.17', '2026-S3', 3, 2, 2.7, 1.8],
    ['p-opp-top', 'top', 'c-poppy', '16.17', '2026-S3', 1, 1, 0.9, 0.9],
    ['p-opp-top-sub', 'top', 'c-gnar', '15.10', '2025-S2', 3, 1, 0.6, 0.2],
    // Opponent Jungle
    ['p-opp-jgl', 'jgl', 'c-vi', '16.17', '2026-S3', 6, 4, 5.4, 3.6],
    ['p-opp-jgl', 'jgl', 'c-poppy', '16.17', '2026-S3', 4, 3, 3.6, 2.7],
    ['p-opp-jgl', 'jgl', 'c-sej', '16.17', '2026-S3', 3, 1, 2.7, 0.9],
    // Opponent Mid (overlapping comfort with C9 mid on Azir & Orianna)
    ['p-opp-mid', 'mid', 'c-azir', '16.17', '2026-S3', 7, 5, 6.3, 4.5],
    ['p-opp-mid', 'mid', 'c-ori', '16.17', '2026-S3', 5, 3, 4.5, 2.7],
    ['p-opp-mid', 'mid', 'c-corki', '16.17', '2026-S3', 4, 2, 3.6, 1.8],
    ['p-opp-mid', 'mid', 'c-syndra', '16.17', '2026-S3', 3, 2, 2.7, 1.8],
    ['p-opp-mid', 'mid', 'c-sylas', '16.17', '2026-S3', 3, 1, 2.7, 0.9],
    // Opponent Bot
    ['p-opp-bot', 'bot', 'c-jinx', '16.17', '2026-S3', 6, 4, 5.4, 3.6],
    ['p-opp-bot', 'bot', 'c-varus', '16.17', '2026-S3', 5, 3, 4.5, 2.7],
    ['p-opp-bot', 'bot', 'c-corki', '16.17', '2026-S3', 3, 2, 2.7, 1.8],
    // Opponent Sup
    ['p-opp-sup', 'sup', 'c-rell', '16.17', '2026-S3', 6, 4, 5.4, 3.6],
    ['p-opp-sup', 'sup', 'c-naut', '16.17', '2026-S3', 5, 3, 4.5, 2.7],
    ['p-opp-sup', 'sup', 'c-poppy', '16.17', '2026-S3', 3, 2, 2.7, 1.8],
    // C9 roster (shares Azir & Orianna in mid, Vi in jgl)
    ['p-c9-top', 'top', 'c-ksante', '16.17', '2026-S3', 6, 4, 5.4, 3.6],
    ['p-c9-top', 'top', 'c-gnar', '16.17', '2026-S3', 4, 3, 3.6, 2.7],
    ['p-c9-jgl', 'jgl', 'c-vi', '16.17', '2026-S3', 7, 5, 6.3, 4.5],
    ['p-c9-jgl', 'jgl', 'c-sej', '16.17', '2026-S3', 5, 3, 4.5, 2.7],
    ['p-c9-mid', 'mid', 'c-azir', '16.17', '2026-S3', 8, 6, 7.2, 5.4],
    ['p-c9-mid', 'mid', 'c-ori', '16.17', '2026-S3', 6, 4, 5.4, 3.6],
    ['p-c9-mid', 'mid', 'c-syndra', '16.17', '2026-S3', 4, 3, 3.6, 2.7],
    ['p-c9-bot', 'bot', 'c-jinx', '16.17', '2026-S3', 6, 4, 5.4, 3.6],
    ['p-c9-bot', 'bot', 'c-varus', '16.17', '2026-S3', 5, 4, 4.5, 3.6],
    ['p-c9-sup', 'sup', 'c-rell', '16.17', '2026-S3', 6, 4, 5.4, 3.6],
    ['p-c9-sup', 'sup', 'c-naut', '16.17', '2026-S3', 5, 4, 4.5, 3.6],
  ];

  const firstPick: readonly FirstPickStat[] = [
    {
      teamId: 'opp-1',
      side: 'blue',
      kind: 'first_ban',
      championId: 'c-poppy',
      count: 6,
      teamSideGames: 10,
      share: 0.6,
      firstSelectionCount: 5,
    },
    {
      teamId: 'opp-1',
      side: 'blue',
      kind: 'first_pick',
      championId: 'c-azir',
      count: 5,
      teamSideGames: 10,
      share: 0.5,
      firstSelectionCount: 4,
    },
    {
      teamId: 'opp-1',
      side: 'red',
      kind: 'first_ban',
      championId: 'c-syndra',
      count: 2,
      teamSideGames: 4,
      share: 0.5,
      firstSelectionCount: 1,
    },
    {
      teamId: 'opp-1',
      side: 'red',
      kind: 'first_pick',
      championId: 'c-vi',
      count: 3,
      teamSideGames: 4,
      share: 0.75,
      firstSelectionCount: 2,
    },
  ];

  const targetBans: readonly TargetBanStat[] = [
    {
      teamId: 'opp-1',
      targetTeamId: OUR_TEAM_ID,
      targetPlayerId: 'p-c9-mid',
      targetPlayerName: 'APA',
      targetRole: 'mid',
      championId: 'c-azir',
      hits: 3,
      phase2BansVsPlayer: 10,
    },
    {
      teamId: 'opp-1',
      targetTeamId: OUR_TEAM_ID,
      targetPlayerId: 'p-c9-mid',
      targetPlayerName: 'APA',
      targetRole: 'mid',
      championId: 'c-ori',
      hits: 2,
      phase2BansVsPlayer: 10,
    },
    {
      teamId: 'opp-1',
      targetTeamId: OUR_TEAM_ID,
      targetPlayerId: 'p-c9-top',
      targetPlayerName: 'Thanatos',
      targetRole: 'top',
      championId: 'c-ksante',
      hits: 1,
      phase2BansVsPlayer: 3,
    },
    // C9 self-scout target bans against opp-1
    {
      teamId: OUR_TEAM_ID,
      targetTeamId: 'opp-1',
      targetPlayerId: 'p-opp-mid',
      targetPlayerName: 'ApexMid',
      targetRole: 'mid',
      championId: 'c-azir',
      hits: 4,
      phase2BansVsPlayer: 8,
    },
  ];

  const flex: readonly FlexStat[] = [
    {
      championId: 'c-corki',
      name: 'Corki',
      totalGames: 19,
      roles: [
        { role: 'mid', games: 11, wins: 7, share: 11 / 19 },
        { role: 'bot', games: 8, wins: 4, share: 8 / 19 },
      ],
    },
    {
      championId: 'c-aurora',
      name: 'Aurora',
      totalGames: 4,
      roles: [
        { role: 'mid', games: 2, wins: 1, share: 0.5 },
        { role: 'top', games: 2, wins: 1, share: 0.5 },
      ],
    },
    {
      championId: 'c-jinx',
      name: 'Jinx',
      totalGames: 30,
      roles: [{ role: 'bot', games: 30, wins: 18, share: 1 }],
    },
  ];

  const shiftRows: readonly FearlessShiftRowTuple[] = [
    // G1 (n=10): Azir picked heavily (6/10), Aurora never picked (0/10)
    ['opp-1', '1', 'c-azir', 6, 1, 4, 10, 0.6, 0.1, 5.4, 0.9],
    ['opp-1', '1', 'c-vi', 4, 2, 3, 10, 0.4, 0.2, 3.6, 1.8],
    ['opp-1', '1', 'c-poppy', 1, 5, 1, 10, 0.1, 0.5, 0.9, 4.5],
    // G2 (n=10)
    ['opp-1', '2', 'c-ori', 4, 2, 2, 10, 0.4, 0.2, 3.6, 1.8],
    ['opp-1', '2', 'c-aurora', 2, 1, 1, 10, 0.2, 0.1, 1.8, 0.9],
    // G3+ (n=8): Aurora spikes (5/8), Azir drops to 0/8
    ['opp-1', '3+', 'c-aurora', 5, 1, 3, 8, 0.625, 0.125, 4.5, 0.9],
    ['opp-1', '3+', 'c-syndra', 3, 4, 2, 8, 0.375, 0.5, 2.7, 3.6],
    ['opp-1', '3+', 'c-poppy', 2, 1, 1, 8, 0.25, 0.125, 1.8, 0.9],
  ];

  return {
    source: 'fixture',
    manifest: {
      coverage: {
        byLeagueYear: [
          { league: 'LTA North', year: 2025, series: 2, games: 3 },
          { league: 'LCS', year: 2026, series: 4, games: 12 },
        ],
        champions: champions.length,
        games: 15,
        players: players.length,
        series: 6,
        teams: teams.length,
      },
      ddVersion: DEFAULT_DD_VERSION,
      demoSeriesId: '',
      fearlessFindings: [],
      fileSizes: {},
      generatedAt: 'synthetic',
      lcs2026FearlessVariant: 'global',
      patchWindows: [
        { id: '2025-S2', games: 3, minDate: '2025-04-01', maxDate: '2025-06-01', patches: ['15.10'] },
        { id: '2026-S3', games: 12, minDate: '2026-08-01', maxDate: '2026-10-01', patches: ['16.17'] },
      ],
      pruned: false,
      prunedRows: 0,
      rulesFindings: {},
    },
    teams,
    players,
    champions,
    teamChamp: createTeamChampTable(teamChampRows),
    playerChamp: createPlayerChampTable(playerChampRows),
    flex,
    fearlessShift: {
      playerPoolDepth: [
        {
          playerId: 'p-opp-mid',
          name: 'ApexMid',
          teamId: 'opp-1',
          primaryRole: 'mid',
          totalGames: 18,
          uniqueChamps: 8,
          champsG1: 3,
          champsG2: 4,
          champsG3Plus: 5,
          g3PlusGames: 8,
          comfortChampsN: 5,
        },
      ],
      teamShifts: createFearlessShiftTable(shiftRows),
    },
    firstPick,
    targetBans,
    howToWin: [],
    macroPaths: { gridSize: 24, mapMax: 15000, entries: [] },
    macroObjectives: { binSeconds: 30, maxSeconds: 1200, teams: [] },
    demoSeries: null,
    diagnostics: [],
  };
}

function assertEveryStatHasN(vm: ScoutViewModel): void {
  expect(Number.isFinite(vm.filteredGamesN) && vm.filteredGamesN >= 0).toBe(true);
  expect(vm.filteredLowSample).toBe(vm.filteredGamesN < LOW_SAMPLE_THRESHOLD);

  for (const item of vm.judgeSummary.repeatsMost) {
    expect(Number.isFinite(item.n) && item.n >= 0).toBe(true);
    expect(item.lowSample).toBe(item.n < LOW_SAMPLE_THRESHOLD);
  }
  for (const row of [...vm.banPatterns.heatAll, ...vm.banPatterns.heatBlue, ...vm.banPatterns.heatRed]) {
    expect(Number.isFinite(row.n) && row.n >= 0).toBe(true);
    expect(row.lowSample).toBe(row.n < LOW_SAMPLE_THRESHOLD);
    expect(row.ci[0]).toBeLessThanOrEqual(row.ci[1]);
  }
  for (const row of [...vm.banPatterns.firstBanBlue, ...vm.banPatterns.firstBanRed]) {
    expect(Number.isFinite(row.n) && row.n >= 0).toBe(true);
    expect(row.lowSample).toBe(row.n < LOW_SAMPLE_THRESHOLD);
  }
  for (const row of vm.banPatterns.targetPlayers) {
    expect(Number.isFinite(row.n) && row.n >= 0).toBe(true);
    expect(row.lowSample).toBe(row.n < LOW_SAMPLE_THRESHOLD);
    expect(row.summarySentence).toContain(`n=${row.n}`);
  }
  for (const row of [
    ...vm.firstPick.blue.firstPicks,
    ...vm.firstPick.blue.firstBans,
    ...vm.firstPick.red.firstPicks,
    ...vm.firstPick.red.firstBans,
  ]) {
    expect(Number.isFinite(row.n) && row.n >= 0).toBe(true);
    expect(row.lowSample).toBe(row.n < LOW_SAMPLE_THRESHOLD);
  }
  for (const player of vm.playerPools.players) {
    expect(Number.isFinite(player.n) && player.n >= 0).toBe(true);
    expect(player.lowSample).toBe(player.n < LOW_SAMPLE_THRESHOLD);
    for (const champ of player.champions) {
      expect(Number.isFinite(champ.n) && champ.n >= 0).toBe(true);
      expect(champ.lowSample).toBe(champ.n < LOW_SAMPLE_THRESHOLD);
    }
  }
  for (const row of vm.flexPicks.allProFlex) {
    expect(Number.isFinite(row.n) && row.n >= 0).toBe(true);
    expect(row.lowSample).toBe(row.n < LOW_SAMPLE_THRESHOLD);
    expect(row.summarySentence).toContain(`n=${row.n}`);
    for (const role of row.roles) {
      expect(Number.isFinite(role.n) && role.n >= 0).toBe(true);
    }
  }
  for (const row of vm.fearlessShift.moversByCombined) {
    expect(Number.isFinite(row.g1N) && row.g1N >= 0).toBe(true);
    expect(Number.isFinite(row.g2N) && row.g2N >= 0).toBe(true);
    expect(Number.isFinite(row.g3N) && row.g3N >= 0).toBe(true);
    expect(row.lowSample).toBe(row.g1N < LOW_SAMPLE_THRESHOLD || row.g3N < LOW_SAMPLE_THRESHOLD);
  }
  for (const curve of vm.fearlessShift.depthCurves) {
    expect(Number.isFinite(curve.totalGamesN) && curve.totalGamesN >= 0).toBe(true);
    expect(curve.lowSample).toBe(curve.totalGamesN < LOW_SAMPLE_THRESHOLD);
    expect(curve.points).toHaveLength(5);
  }
}

describe('core/scout statistical helpers', () => {
  it('computes Wilson 95% confidence intervals with edge-case guards', () => {
    expect(wilsonInterval(0, 0)).toEqual([0, 0]);
    expect(wilsonInterval(5, -2)).toEqual([0, 0]);
    const [lo, hi] = wilsonInterval(5, 10);
    expect(lo).toBeGreaterThan(0.2);
    expect(lo).toBeLessThan(0.5);
    expect(hi).toBeGreaterThan(0.5);
    expect(hi).toBeLessThan(0.8);
    // Clamps k > n safely
    const [loMax, hiMax] = wilsonInterval(15, 10);
    expect(hiMax).toBeCloseTo(1, 5);
    expect(loMax).toBeGreaterThan(0.65);
  });

  it('badges low sample strictly for n < 5', () => {
    expect(isLowSample(0)).toBe(true);
    expect(isLowSample(4)).toBe(true);
    expect(isLowSample(5)).toBe(false);
    expect(isLowSample(20)).toBe(false);
    expect(isLowSample(Number.NaN)).toBe(true);
  });

  it('computes recency tiers and comfort shrinkage so one lucky game never dominates', () => {
    expect(computeRecencyMeta(0, 0).tier).toBe('none');
    expect(computeRecencyMeta(4.5, 5).tier).toBe('high');
    expect(computeRecencyMeta(2.5, 5).tier).toBe('medium');
    expect(computeRecencyMeta(1.0, 5).tier).toBe('low');

    const oneLuckyWin = computeComfortScore(0.9, 0.9, 0.5, 20);
    const veteranPick = computeComfortScore(10, 6.5, 0.5, 40);
    expect(computeComfortScore(0, 0, 0.5, 20)).toBe(0);
    expect(oneLuckyWin).toBeLessThan(45);
    expect(veteranPick).toBeGreaterThan(70);
    expect(veteranPick).toBeGreaterThan(oneLuckyWin);
  });

  it('parses event years, matches patch windows, and formats percentages', () => {
    expect(parseEventYear('LCS 2026')).toBe('2026');
    expect(parseEventYear('Unknown Event')).toBeNull();
    expect(patchWindowMatchesEvent('2026-S3', 'LCS 2026')).toBe(true);
    expect(patchWindowMatchesEvent('2025-S2', 'LCS 2026')).toBe(false);
    expect(patchWindowMatchesEvent('2025-S2', 'all')).toBe(true);
    expect(resolveDefaultEvent(['LTA North 2025', 'LCS 2026'])).toBe('LCS 2026');
    expect(resolveDefaultEvent([])).toBe('all');
    expect(formatPercent(0.583, 1)).toBe('58.3%');
    expect(formatPercent(Number.NaN)).toBe('0.0%');
    expect(formatSignedPp(0.142)).toBe('+14.2pp');
    expect(formatSignedPp(-0.085)).toBe('-8.5pp');
    expect(formatSignedPp(0)).toBe('0.0pp');
    expect(clamp(Number.NaN, 0, 1)).toBe(0);
  });
});

describe('core/scout pure selectors on synthetic fixtures', () => {
  it('selects latest patch window with data and latest league by default', () => {
    const data = buildSyntheticDataset();
    const options = selectScoutFilterOptions(data, 'opp-1');

    expect(options.defaultPatchWindow).toBe('2026-S3');
    expect(options.defaultEvent).toBe('LCS 2026');
    expect(options.patchWindows[0]?.id).toBe('2026-S3');
    expect(options.patchWindows[0]?.teamGames).toBe(12);
    expect(options.patchWindows[1]?.id).toBe('2025-S2');
    expect(options.patchWindows[1]?.teamGames).toBe(3);
  });

  it('deduplicates teamChamp slice totals and computes ban patterns & target bans accurately', () => {
    const data = buildSyntheticDataset();
    const filters = createDefaultScoutFilters(data, 'opp-1', OUR_TEAM_ID, false, 'global', 3);
    const bans = selectBanPatterns(data, filters);

    // 6 blue G1 + 4 red G1 + 2 red G3+ = 12 games (NOT summed per champion row!)
    expect(bans.totalGames).toBe(12);
    expect(bans.blueGames).toBe(6);
    expect(bans.redGames).toBe(6);
    expect(bans.lowSample).toBe(false);

    // Poppy banned 5 on blue + 3 on red = 8/12
    const poppyAll = bans.heatAll.find((r) => r.champion.id === 'c-poppy');
    expect(poppyAll).toBeDefined();
    expect(poppyAll?.bans).toBe(8);
    expect(poppyAll?.n).toBe(12);
    expect(poppyAll?.rawShare).toBeCloseTo(8 / 12, 4);
    expect(poppyAll?.firstBanCount).toBe(6);
    expect(poppyAll?.firstSelectionBanCount).toBe(5);

    // Target bans against Cloud9 Kia APA: 3 Azir + 2 Orianna = 5/10 = 50%
    expect(bans.referenceCallouts).toHaveLength(2);
    const apaCallout = bans.referenceCallouts.find((c) => c.targetPlayerId === 'p-c9-mid');
    expect(apaCallout).toBeDefined();
    expect(apaCallout?.hits).toBe(5);
    expect(apaCallout?.n).toBe(10);
    expect(apaCallout?.hitRate).toBeCloseTo(0.5, 4);
    expect(apaCallout?.lowSample).toBe(false);
    expect(apaCallout?.summarySentence).toContain('Their bans hit our mid (APA) pool 50% of P2 bans');

    // Thanatos has n=3 -> badged lowSample
    const thanatosCallout = bans.referenceCallouts.find((c) => c.targetPlayerId === 'p-c9-top');
    expect(thanatosCallout?.lowSample).toBe(true);
    expect(thanatosCallout?.n).toBe(3);
  });

  it('applies side, bucket, and low-sample patch window filters cleanly', () => {
    const data = buildSyntheticDataset();
    const lowWindowFilters: ScoutFilters = {
      teamId: 'opp-1',
      referenceTeamId: OUR_TEAM_ID,
      isSelfScout: false,
      patchWindow: '2025-S2',
      event: 'LTA North 2025',
      side: 'all',
      bucket: 'all',
      variant: 'global',
      minComfort: 3,
    };
    const vmLow = selectScoutViewModel(data, lowWindowFilters);
    expect(vmLow.filteredGamesN).toBe(3);
    expect(vmLow.filteredLowSample).toBe(true);
    expect(vmLow.banPatterns.lowSample).toBe(true);
    expect(vmLow.banPatterns.heatAll[0]?.recency.tier).toBe('low');

    // Red side + G3+ bucket -> 2 games only
    const g3RedFilters: ScoutFilters = {
      ...lowWindowFilters,
      patchWindow: '2026-S3',
      event: 'LCS 2026',
      side: 'red',
      bucket: '3+',
    };
    const bansG3Red = selectBanPatterns(data, g3RedFilters);
    expect(bansG3Red.totalGames).toBe(2);
    expect(bansG3Red.blueGames).toBe(0);
    expect(bansG3Red.redGames).toBe(2);
    expect(bansG3Red.lowSample).toBe(true);
    expect(bansG3Red.heatRed[0]?.champion.name).toBe('Syndra');
  });

  it('computes first-pick priority per side with first-selection counts and low-sample badges', () => {
    const data = buildSyntheticDataset();
    const filters = createDefaultScoutFilters(data, 'opp-1', OUR_TEAM_ID, false, 'global', 3);
    const fp = selectFirstPickPriority(data, filters);

    expect(fp.blue.teamSideGames).toBe(10);
    expect(fp.blue.lowSample).toBe(false);
    expect(fp.blue.firstPicks[0]?.champion.name).toBe('Azir');
    expect(fp.blue.firstPicks[0]?.firstSelectionCount).toBe(4);
    expect(fp.red.teamSideGames).toBe(4);
    expect(fp.red.lowSample).toBe(true);

    // Side filter hides opposite side
    const blueOnly = selectFirstPickPriority(data, { ...filters, side: 'blue' });
    expect(blueOnly.blue.firstPicks).toHaveLength(1);
    expect(blueOnly.red.firstPicks).toHaveLength(0);
  });

  it('groups player champion pools by role with shrunk comfort scores and starter badges', () => {
    const data = buildSyntheticDataset();
    const filters = createDefaultScoutFilters(data, 'opp-1', OUR_TEAM_ID, false, 'global', 3);
    const pools = selectPlayerPools(data, filters);

    expect(pools.starters).toHaveLength(5);
    expect(pools.roleGroups.map((g) => g.role)).toEqual(['top', 'jgl', 'mid', 'bot', 'sup']);

    const topPlayer = pools.starters.find((p) => p.role === 'top');
    expect(topPlayer?.name).toBe('ApexTop');
    // 6-game K'Sante (66.7% WR) must beat 1-game 100% WR Poppy in comfort score!
    const ksante = topPlayer?.champions.find((c) => c.champion.id === 'c-ksante');
    const poppy = topPlayer?.champions.find((c) => c.champion.id === 'c-poppy');
    expect(ksante).toBeDefined();
    expect(poppy).toBeDefined();
    expect((ksante?.comfortScore ?? 0) > (poppy?.comfortScore ?? 0)).toBe(true);
    expect(ksante?.lowSample).toBe(false);
    expect(poppy?.lowSample).toBe(true);
  });

  it('builds flex pick multi-role distributions and summary sentences', () => {
    const data = buildSyntheticDataset();
    const filters = createDefaultScoutFilters(data, 'opp-1', OUR_TEAM_ID, false, 'global', 3);
    const flex = selectFlexPicks(data, filters);

    // Jinx has only 1 role -> excluded from flex
    expect(flex.allProFlex.find((f) => f.champion.id === 'c-jinx')).toBeUndefined();
    expect(flex.allProFlex).toHaveLength(2);
    expect(flex.teamFlex).toHaveLength(2);

    const corki = flex.teamFlex.find((f) => f.champion.id === 'c-corki');
    expect(corki?.teamPicks).toBe(3);
    expect(corki?.summarySentence).toContain('Ends up mid 58% (n=19)');
    expect(corki?.lowSample).toBe(false);

    const aurora = flex.teamFlex.find((f) => f.champion.id === 'c-aurora');
    expect(aurora?.lowSample).toBe(true);
  });

  it('computes Fearless shift deltas and Bo5 remainingPool curves across variants', () => {
    const data = buildSyntheticDataset();
    const globalFilters = createDefaultScoutFilters(data, 'opp-1', OUR_TEAM_ID, false, 'global', 3);
    const shiftGlobal = selectFearlessShift(data, globalFilters);

    expect(shiftGlobal.g1N).toBe(10);
    expect(shiftGlobal.g2N).toBe(10);
    expect(shiftGlobal.g3PlusN).toBe(8);
    expect(shiftGlobal.moversByPick[0]?.champion.name).toBe('Aurora');
    expect(shiftGlobal.moversByPick[0]?.pickRateDelta).toBeCloseTo(0.625, 3);
    const azirMover = shiftGlobal.moversByPick.find((m) => m.champion.id === 'c-azir');
    expect(azirMover?.pickRateDelta).toBeCloseTo(-0.6, 3);

    // Mid (ApexMid) has 5 comfort picks; shares Azir & Orianna with C9 APA.
    // Under global Fearless, pool drains faster than under team Fearless, and under 'none' it stays flat!
    const midGlobal = shiftGlobal.depthCurves.find((c) => c.role === 'mid');
    expect(midGlobal?.initialComfort).toBe(5);
    expect(midGlobal?.points[0]?.remainingCount).toBe(5); // G1 start
    // After G1 where ApexMid takes Azir and APA takes Orianna -> 2 locked out from ApexMid's pool under global!
    expect(midGlobal?.points[1]?.remainingCount).toBe(3); // G2 start

    const shiftTeam = selectFearlessShift(data, { ...globalFilters, variant: 'team' });
    const midTeam = shiftTeam.depthCurves.find((c) => c.role === 'mid');
    // Under team Fearless, only ApexMid's own pick (Azir) locks out -> 4 remaining at G2!
    expect(midTeam?.points[1]?.remainingCount).toBe(4);

    const shiftNone = selectFearlessShift(data, { ...globalFilters, variant: 'none' });
    const midNone = shiftNone.depthCurves.find((c) => c.role === 'mid');
    expect(midNone?.points[4]?.remainingCount).toBe(5);
  });

  it('supports Self-scout mode on Cloud9 Kia and generates both judge summary cards', () => {
    const data = buildSyntheticDataset();
    const selfFilters = createDefaultScoutFilters(data, OUR_TEAM_ID, 'opp-1', true, 'global', 3);
    const vm = selectScoutViewModel(data, selfFilters);

    expect(vm.isSelfScout).toBe(true);
    expect(vm.teamName).toBe(OUR_TEAM_NAME);
    expect(vm.judgeSummary.repeatsMost.length).toBeGreaterThan(0);
    expect(vm.judgeSummary.shiftSentence.length).toBeGreaterThan(20);
    expect(vm.banPatterns.referenceCallouts[0]?.summarySentence).toContain(
      'Our bans hit Alpha Esports mid (ApexMid)',
    );
    assertEveryStatHasN(vm);
  });

  it('handles empty datasets and unknown teams without crashing', () => {
    const empty = buildEmptyDataset();
    const filters = createDefaultScoutFilters(empty, 'unknown-team', OUR_TEAM_ID, false, 'global', 3);
    expect(filters.patchWindow).toBe('all');
    expect(filters.event).toBe('all');

    const vm = selectScoutViewModel(empty, filters);
    expect(vm.filteredGamesN).toBe(0);
    expect(vm.filteredLowSample).toBe(true);
    expect(vm.banPatterns.heatAll).toEqual([]);
    expect(vm.playerPools.players).toEqual([]);
    expect(vm.flexPicks.allProFlex).toEqual([]);
    expect(vm.fearlessShift.depthCurves).toEqual([]);
    expect(vm.judgeSummary.repeatsMost).toEqual([]);
    expect(vm.judgeSummary.shiftSentence).toContain('n=0');
    assertEveryStatHasN(vm);
  });
});

describe('core/scout live export integration (LYON and Cloud9 Kia self-scout)', () => {
  it('builds complete, evidence-backed view-models for LYON and Cloud9 Kia from web/public/data', async () => {
    const data = await loadDraftRoomData('/data', createFsFetcher(PUBLIC_DATA_DIR));
    expect(data.source).toBe('live');

    const lyonFilters = createDefaultScoutFilters(
      data,
      DEFAULT_OPPONENT_ID,
      OUR_TEAM_ID,
      false,
      data.manifest.lcs2026FearlessVariant,
      3,
    );
    expect(lyonFilters.patchWindow).toBe('2026-S3');
    expect(lyonFilters.event).toBe('LCS 2026');

    const lyonVm = selectScoutViewModel(data, lyonFilters);
    expect(lyonVm.teamName).toBe('LYON');
    expect(lyonVm.filteredGamesN).toBe(10);
    expect(lyonVm.judgeSummary.repeatsMost).toHaveLength(3);
    expect(lyonVm.judgeSummary.shiftSentence).toContain('LYON');
    expect(lyonVm.banPatterns.heatAll.length).toBeGreaterThan(5);
    expect(lyonVm.banPatterns.referenceCallouts.length).toBeGreaterThan(0);
    expect(lyonVm.firstPick.blue.firstPicks.length).toBeGreaterThan(0);
    expect(lyonVm.firstPick.red.firstPicks.length).toBeGreaterThan(0);
    expect(lyonVm.playerPools.starters).toHaveLength(5);
    expect(lyonVm.flexPicks.teamFlex.length).toBeGreaterThan(0);
    expect(lyonVm.fearlessShift.moversByPick.length).toBeGreaterThan(5);
    expect(lyonVm.fearlessShift.depthCurves).toHaveLength(5);
    assertEveryStatHasN(lyonVm);

    const c9Filters = createDefaultScoutFilters(
      data,
      OUR_TEAM_ID,
      DEFAULT_OPPONENT_ID,
      true,
      data.manifest.lcs2026FearlessVariant,
      3,
    );
    expect(c9Filters.patchWindow).toBe('2026-S3');
    expect(c9Filters.event).toBe('LCS 2026');

    const c9Vm = selectScoutViewModel(data, c9Filters);
    expect(c9Vm.teamName).toBe(OUR_TEAM_NAME);
    expect(c9Vm.filteredGamesN).toBe(32);
    expect(c9Vm.judgeSummary.repeatsMost).toHaveLength(3);
    expect(c9Vm.playerPools.starters).toHaveLength(5);
    expect(c9Vm.fearlessShift.depthCurves).toHaveLength(5);
    assertEveryStatHasN(c9Vm);
  });
});
