import { describe, expect, it } from 'vitest';
import {
  DEV_FIXTURE_DATA,
  createFearlessShiftTable,
  createPlayerChampTable,
  createTeamChampTable,
} from '../data.ts';
import type {
  ChampionRecord,
  DataRole,
  DraftRoomData,
  FlexStat,
  PlayerChampRowTuple,
  PlayerRecord,
  TeamChampRowTuple,
} from '../data.ts';
import {
  applyAction,
  createSeries,
  currentStep,
  finishGame,
  legalActions,
} from '../rules';
import type { PlayerComfort, SeriesState, Side } from '../rules';
import type { MatchupsDataset, WinPrediction } from '../winmodel';
import {
  COMFORT_FIRST_WEIGHTS,
  DENIAL_HEAVY_WEIGHTS,
  LOW_SAMPLE_N,
  STANDARD_WEIGHTS,
  opponentMostLikely,
  recommendActions,
} from './index.ts';
import { buildPropensityIndex, formatPropensity, opponentPriority } from './components.ts';
import type { EvidenceEntry, Recommendation } from './index.ts';

const OUR_ID = '47351';
const FOE_ID = '999';
const OUR_NAME = 'Cloud9';
const FOE_NAME = 'Villains';

const CORE_CHAMPIONS = [
  'Aatrox',
  'Rumble',
  'Azir',
  'Orianna',
  'Vi',
  'Jinx',
  'Nautilus',
  'Sona',
  'Sion',
  'Zed',
  'Hecarim',
];

function fillerNames(): string[] {
  const names: string[] = [];
  for (let i = 1; i <= 10; i += 1) {
    names.push(`BanFill${String(i).padStart(2, '0')}`);
  }
  for (let i = 1; i <= 40; i += 1) {
    names.push(`PickFill${String(i).padStart(2, '0')}`);
  }
  return names;
}

function makeChampion(id: string): ChampionRecord {
  return { id, name: id, ddKey: id, partype: 'Mana', resource: 'Mana', tags: [] };
}

function makeTeamChampRow(
  championId: string,
  patch: string,
  side: Side,
  bucket: '1' | '2' | '3+',
  picks: number,
  games: number,
  rwPicks: number,
  rwGames: number,
): TeamChampRowTuple {
  return [FOE_ID, championId, patch, '26.1', side, bucket, picks, 0, 0, games, rwPicks, 0, 0, rwGames];
}

function makeWindowTeamChampRow(
  championId: string,
  patch: string,
  patchWindow: string,
  side: Side,
  bucket: '1' | '2' | '3+',
  picks: number,
  games: number,
  rwPicks: number,
  rwGames: number,
): TeamChampRowTuple {
  return [
    FOE_ID,
    championId,
    patch,
    patchWindow,
    side,
    bucket,
    picks,
    0,
    0,
    games,
    rwPicks,
    0,
    0,
    rwGames,
  ];
}

function makePlayerRow(
  playerId: string,
  role: DataRole,
  championId: string,
  rwGames: number,
): PlayerChampRowTuple {
  return [playerId, role, championId, '26.1', '26.1', rwGames, rwGames / 2, rwGames, rwGames / 2];
}

function makePlayer(id: string, name: string, teamId: string, role: DataRole): PlayerRecord {
  return { id, name, teamId, primaryRole: role, games: 10, wins: 5 };
}

function makeData(options: {
  readonly players?: readonly PlayerRecord[];
  readonly teamChamp?: readonly TeamChampRowTuple[];
  readonly playerChamp?: readonly PlayerChampRowTuple[];
  readonly flex?: readonly FlexStat[];
  readonly champions?: readonly ChampionRecord[];
}): DraftRoomData {
  return {
    ...DEV_FIXTURE_DATA,
    teams: [
      { id: OUR_ID, name: OUR_NAME, games: 10, wins: 6, latestPatch: '26.1', leagues: ['LCS'] },
      { id: FOE_ID, name: FOE_NAME, games: 10, wins: 4, latestPatch: '26.1', leagues: ['LCS'] },
    ],
    players: options.players ?? [],
    champions: options.champions ?? [],
    teamChamp: createTeamChampTable(options.teamChamp ?? []),
    playerChamp: createPlayerChampTable(options.playerChamp ?? []),
    flex: options.flex ?? [],
    fearlessShift: {
      playerPoolDepth: [],
      teamShifts: createFearlessShiftTable([]),
    },
    firstPick: [],
    targetBans: [],
    howToWin: [],
  };
}

function makeFixture(): { data: DraftRoomData; matchups: MatchupsOrNull } {
  const players: PlayerRecord[] = [
    makePlayer('c9top', 'CloudTop', OUR_ID, 'top'),
    makePlayer('c9jgl', 'CloudJungle', OUR_ID, 'jgl'),
    makePlayer('c9mid', 'CloudMid', OUR_ID, 'mid'),
    makePlayer('c9bot', 'CloudBot', OUR_ID, 'bot'),
    makePlayer('c9sup', 'CloudSup', OUR_ID, 'sup'),
    makePlayer('c9sub', 'CloudSub', OUR_ID, 'top'),
    makePlayer('c9staff', 'CloudStaff', OUR_ID, 'unassigned'),
    makePlayer('otop', 'FoeTop', FOE_ID, 'top'),
    makePlayer('ojgl', 'FoeJungle', FOE_ID, 'jgl'),
    makePlayer('omid', 'FoeMid', FOE_ID, 'mid'),
    makePlayer('obot', 'FoeBot', FOE_ID, 'bot'),
    makePlayer('osup', 'FoeSup', FOE_ID, 'sup'),
  ];
  const playerChamp: PlayerChampRowTuple[] = [
    makePlayerRow('c9top', 'top', 'Aatrox', 8),
    makePlayerRow('c9top', 'top', 'Aatrox', 0),
    makePlayerRow('c9top', 'top', 'FillZero', 0),
    makePlayerRow('c9top', 'top', 'other', 5),
    makePlayerRow('c9top', 'top', 'Rumble', 2),
    makePlayerRow('c9top', 'top', 'Zed', 2),
    makePlayerRow('c9jgl', 'jgl', 'Vi', 6),
    makePlayerRow('c9mid', 'mid', 'Azir', 6),
    makePlayerRow('c9mid', 'mid', 'Orianna', 4),
    makePlayerRow('c9mid', 'mid', 'Zed', 2),
    makePlayerRow('c9bot', 'bot', 'Jinx', 5),
    makePlayerRow('c9bot', 'bot', 'Sion', 1),
    makePlayerRow('c9sup', 'sup', 'Nautilus', 5),
    makePlayerRow('c9sup', 'sup', 'Sion', 1),
    makePlayerRow('otop', 'top', 'Aatrox', 6),
    makePlayerRow('otop', 'top', 'ZeroChamp', 0),
    makePlayerRow('otop', 'top', 'Rumble', 2),
    makePlayerRow('ojgl', 'jgl', 'Vi', 8),
    makePlayerRow('ojgl', 'jgl', 'Hecarim', 2),
    makePlayerRow('omid', 'mid', 'Azir', 5),
    makePlayerRow('omid', 'mid', 'Orianna', 5),
    makePlayerRow('obot', 'bot', 'Jinx', 2),
    makePlayerRow('obot', 'bot', 'Sona', 2),
    makePlayerRow('osup', 'sup', 'Nautilus', 4),
  ];
  const teamChamp: TeamChampRowTuple[] = [
    makeTeamChampRow('Aatrox', '26.1', 'red', '1', 4, 10, 2, 10),
    makeTeamChampRow('Azir', '26.1', 'red', '1', 1, 10, 0.5, 10),
    makeTeamChampRow('Vi', '26.1', 'red', '1', 2, 10, 1.5, 10),
    makeTeamChampRow('Vi', '26.2', 'red', '1', 2, 5, 1.5, 5),
    makeTeamChampRow('Jinx', '26.1', 'red', '1', 2, 10, 1, 10),
    makeTeamChampRow('Nautilus', '26.1', 'red', '1', 1, 10, 1, 10),
    makeTeamChampRow('Hecarim', '26.1', 'red', '1', 6, 10, 6, 10),
    makeTeamChampRow('Hecarim', '26.1', 'red', '2', 4, 10, 4, 10),
    makeTeamChampRow('Hecarim', '26.1', 'red', '3+', 5, 10, 5, 10),
    makeTeamChampRow('Sona', '26.1', 'red', '1', 1, 10, 0.5, 10),
  ];
  const flex: FlexStat[] = [
    {
      championId: 'Aatrox',
      name: 'Aatrox',
      totalGames: 20,
      roles: [
        { role: 'top', games: 14, wins: 8, share: 0.7 },
        { role: 'mid', games: 6, wins: 3, share: 0.3 },
      ],
    },
    {
      championId: 'Rumble',
      name: 'Rumble',
      totalGames: 4,
      roles: [{ role: 'top', games: 4, wins: 2, share: 1 }],
    },
    {
      championId: 'Hecarim',
      name: 'Hecarim',
      totalGames: 6,
      roles: [{ role: 'jgl', games: 6, wins: 3, share: 1 }],
    },
    {
      championId: 'Sion',
      name: 'Sion',
      totalGames: 5,
      roles: [
        { role: 'bot', games: 3, wins: 2, share: 0.6 },
        { role: 'sup', games: 1, wins: 0, share: 0.2 },
        { role: 'top', games: 1, wins: 0, share: 0.2 },
      ],
    },
    {
      championId: 'Zed',
      name: 'Zed',
      totalGames: 10,
      roles: [
        { role: 'top', games: 5, wins: 2, share: 0.5 },
        { role: 'mid', games: 5, wins: 3, share: 0.5 },
      ],
    },
    {
      championId: 'PickFill01',
      name: 'PickFill01',
      totalGames: 0,
      roles: [],
    },
  ];
  const champions = [...CORE_CHAMPIONS, ...fillerNames()].map(makeChampion);
  const data = makeData({ players, teamChamp, playerChamp, flex, champions });
  const matchups: MatchupsDataset = {
    minGames: 5,
    shrinkageK: 1,
    byRole: {
      top: { 'Aatrox|Rumble': [10, 8] },
      jungle: {},
      mid: {},
      bot: {},
      support: {},
    },
  };
  return { data, matchups };
}

type MatchupsOrNull = MatchupsDataset | null;

function makeSeries(format: 'bo1' | 'bo3' | 'bo5' = 'bo5'): SeriesState {
  return createSeries({
    format,
    variant: 'global',
    blueTeam: OUR_ID,
    redTeam: FOE_ID,
    championPool: [...CORE_CHAMPIONS, ...fillerNames()],
  });
}

function predictByPicks(state: SeriesState): WinPrediction {
  const game = state.games[state.currentGameIndex];
  let bluePicks = 0;
  let redPicks = 0;
  for (const action of game?.actions ?? []) {
    if (action.kind !== 'pick') {
      continue;
    }
    if (action.side === 'blue') {
      bluePicks += 1;
    } else {
      redPicks += 1;
    }
  }
  const p = 0.5 + 0.03 * bluePicks - 0.02 * redPicks;
  return { p, lo: p - 0.05, hi: p + 0.05 };
}

function evidenceOf(recommendation: Recommendation, label: string): EvidenceEntry {
  const found = recommendation.evidence.find((entry) => entry.label === label);
  if (found === undefined) {
    throw new Error(`Missing evidence ${label} for ${recommendation.championId}`);
  }
  return found;
}

function pickOf(result: { recommendations: readonly Recommendation[] }, championId: string): Recommendation {
  const found = result.recommendations.find((entry) => entry.championId === championId);
  if (found === undefined) {
    throw new Error(`Champion ${championId} not in recommendations`);
  }
  return found;
}

function playGame(
  state: SeriesState,
  bluePicks: readonly string[],
  redPicks: readonly string[],
  winner: Side,
): SeriesState {
  let current = state;
  let banIndex = 1;
  let blueIndex = 0;
  let redIndex = 0;
  for (let i = 0; i < 20; i += 1) {
    const step = currentStep(current);
    if (step === null) {
      break;
    }
    if (step.kind === 'ban') {
      current = applyAction(current, `BanFill${String(banIndex).padStart(2, '0')}`);
      banIndex += 1;
    } else if (step.side === 'blue') {
      const pick = bluePicks[blueIndex];
      if (pick === undefined) {
        throw new Error('Not enough blue picks');
      }
      current = applyAction(current, pick);
      blueIndex += 1;
    } else {
      const pick = redPicks[redIndex];
      if (pick === undefined) {
        throw new Error('Not enough red picks');
      }
      current = applyAction(current, pick);
      redIndex += 1;
    }
  }
  return finishGame(current, winner);
}

function pickRange(start: number, count: number): string[] {
  const result: string[] = [];
  for (let i = start; i < start + count; i += 1) {
    result.push(`PickFill${String(i).padStart(2, '0')}`);
  }
  return result;
}

describe('recommendActions ban scoring', () => {
  const { data, matchups } = makeFixture();

  it('computes hand-checked evidence for a blue ban in game 1', () => {
    const result = recommendActions({
      state: makeSeries(),
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups,
    });
    expect(result.isOurTurn).toBe(true);
    expect(result.kind).toBe('ban');
    expect(result.actorTeamId).toBe(OUR_ID);
    expect(result.actorSide).toBe('blue');
    expect(result.stepIndex).toBe(0);

    const aatrox = pickOf(result, 'Aatrox');
    expect(evidenceOf(aatrox, 'Opponent priority').value).toBeCloseTo(4 / 35, 12);
    expect(evidenceOf(aatrox, 'Opponent priority').n).toBe(15);
    expect(evidenceOf(aatrox, 'Opponent priority').lowSample).toBe(false);
    expect(evidenceOf(aatrox, 'Comfort hit').value).toBeCloseTo(0.75, 12);
    expect(evidenceOf(aatrox, 'Comfort hit').n).toBe(6);
    expect(evidenceOf(aatrox, 'Comfort hit').detail).toContain('FoeTop');
    expect(evidenceOf(aatrox, 'Denial').value).toBeCloseTo(16 / 175, 12);
    expect(evidenceOf(aatrox, 'Denial').n).toBe(15);
    expect(evidenceOf(aatrox, 'Denial').detail).toContain('tightest player 1 picks left');
    expect(aatrox.evidence.some((entry) => entry.label === 'Win delta')).toBe(false);
    expect(aatrox.evidence.some((entry) => entry.label === 'Our comfort')).toBe(false);
    expect(aatrox.score).toBeCloseTo(4 / 35 + 1.2 * 0.75 + 0.8 * (16 / 175), 12);

    const vi = pickOf(result, 'Vi');
    expect(evidenceOf(vi, 'Opponent priority').value).toBeCloseTo(6 / 35, 12);
    expect(evidenceOf(vi, 'Comfort hit').value).toBeCloseTo(0.8, 12);
    expect(evidenceOf(vi, 'Denial').value).toBeCloseTo(24 / 175, 12);
    expect(vi.score).toBeCloseTo(6 / 35 + 1.2 * 0.8 + 0.8 * (24 / 175), 12);

    const sonaProp = opponentPriority(data, FOE_ID, 'Sona', 'red', '1');
    expect(sonaProp.value).toBeCloseTo(1 / 35, 12);
    expect(sonaProp.n).toBe(15);
    expect(sonaProp.games).toBe(15);
    expect(result.recommendations.some((entry) => entry.championId === 'Sona')).toBe(false);

    const jinx = pickOf(result, 'Jinx');
    expect(evidenceOf(jinx, 'Opponent priority').n).toBe(15);
    expect(evidenceOf(jinx, 'Opponent priority').lowSample).toBe(false);
    expect(evidenceOf(jinx, 'Denial').n).toBe(15);
    expect(evidenceOf(jinx, 'Denial').lowSample).toBe(false);
  });

  it('ranks deterministically and caps at five entries', () => {
    const first = recommendActions({
      state: makeSeries(),
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups,
    });
    const second = recommendActions({
      state: makeSeries(),
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups,
    });
    expect(first.recommendations).toHaveLength(5);
    expect(first.recommendations.map((entry) => entry.championId)).toEqual([
      'Nautilus',
      'Vi',
      'Aatrox',
      'Hecarim',
      'Jinx',
    ]);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });

  it('changes order with the denial-heavy preset', () => {
    const standard = recommendActions({
      state: makeSeries(),
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups,
    });
    const denialHeavy = recommendActions({
      state: makeSeries(),
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: DENIAL_HEAVY_WEIGHTS,
      matchups,
    });
    expect(standard.recommendations[0]?.championId).toBe('Nautilus');
    expect(denialHeavy.recommendations[0]?.championId).toBe('Hecarim');
    const hecarim = pickOf(denialHeavy, 'Hecarim');
    expect(hecarim.score).toBeCloseTo(1.2 * (57 / 140) + 1.0 * 0.2 + 1.8 * (57 / 175), 12);
  });

  it('changes scores with the comfort-first preset', () => {
    const comfortFirst = recommendActions({
      state: makeSeries(),
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: COMFORT_FIRST_WEIGHTS,
      matchups,
    });
    const vi = pickOf(comfortFirst, 'Vi');
    expect(vi.score).toBeCloseTo(1.0 * (6 / 35) + 1.4 * 0.8 + 0.8 * (24 / 175), 12);
    expect(comfortFirst.recommendations.map((entry) => entry.championId)).toEqual([
      'Nautilus',
      'Vi',
      'Aatrox',
      'Hecarim',
      'Jinx',
    ]);
  });

  it('returns no recommendations when it is the opponent turn or series is complete', () => {
    const afterBan = applyAction(makeSeries(), 'Sona');
    const opponentTurn = recommendActions({
      state: afterBan,
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups,
    });
    expect(opponentTurn.isOurTurn).toBe(false);
    expect(opponentTurn.actorTeamId).toBe(FOE_ID);
    expect(opponentTurn.recommendations).toEqual([]);

    const bo1 = makeSeries('bo1');
    const done = playGame(bo1, pickRange(1, 5), pickRange(11, 5), 'blue');
    const complete = recommendActions({
      state: done,
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups,
    });
    expect(complete.isOurTurn).toBe(false);
    expect(complete.stepIndex).toBeNull();
    expect(complete.recommendations).toEqual([]);
  });
});

describe('recommendActions pick scoring', () => {
  const { data, matchups } = makeFixture();

  function pickState(): SeriesState {
    let state = makeSeries();
    const bans = ['Sona', 'Nautilus', 'Jinx', 'Orianna', 'Vi', 'Azir'];
    for (const championId of bans) {
      state = applyAction(state, championId);
    }
    return state;
  }

  it('computes hand-checked pick evidence including win delta and counter risk', () => {
    const result = recommendActions({
      state: pickState(),
      data,
      predictFn: predictByPicks,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups,
    });
    expect(result.kind).toBe('pick');
    expect(result.stepIndex).toBe(6);
    expect(result.recommendations.map((entry) => entry.championId)).toEqual([
      'Aatrox',
      'Zed',
      'Sion',
      'Hecarim',
      'Rumble',
    ]);

    const hecarim = pickOf(result, 'Hecarim');
    expect(hecarim.score).toBeCloseTo(0.4 * (57 / 140) + 0.8 * (57 / 175) + 2.0 * 0.01, 12);
    expect(evidenceOf(hecarim, 'Win delta').value).toBeCloseTo(0.01, 12);
    expect(evidenceOf(hecarim, 'Win delta').n).toBe(2);
    expect(evidenceOf(hecarim, 'Win delta').lowSample).toBe(true);
    expect(evidenceOf(hecarim, 'Counter risk').n).toBe(0);
    expect(evidenceOf(hecarim, 'Counter risk').value).toBe(0);
    expect(evidenceOf(hecarim, 'Our comfort').value).toBe(0);
    expect(evidenceOf(hecarim, 'Our comfort').n).toBe(0);
    expect(evidenceOf(hecarim, 'Our comfort').detail).toBe('no player comfort');
    expect(evidenceOf(hecarim, 'Flex bonus').value).toBe(0);
    expect(evidenceOf(hecarim, 'Flex bonus').n).toBe(6);

    const aatrox = pickOf(result, 'Aatrox');
    const edge = 8.5 / 11 - 0.5;
    expect(evidenceOf(aatrox, 'Counter risk').value).toBeCloseTo(-edge, 12);
    expect(evidenceOf(aatrox, 'Counter risk').n).toBe(1);
    expect(evidenceOf(aatrox, 'Our comfort').value).toBeCloseTo(8 / 12, 12);
    expect(evidenceOf(aatrox, 'Our comfort').n).toBe(8);
    expect(evidenceOf(aatrox, 'Flex bonus').value).toBe(0);
    expect(evidenceOf(aatrox, 'Flex bonus').n).toBe(20);
    expect(aatrox.score).toBeCloseTo(
      0.4 * (4 / 35) + 0.8 * (16 / 175) + 2.0 * 0.01 + 0.6 * edge + 8 / 12,
      12,
    );

    const rumble = pickOf(result, 'Rumble');
    expect(evidenceOf(rumble, 'Counter risk').value).toBeCloseTo(edge, 12);
    expect(evidenceOf(rumble, 'Counter risk').n).toBe(1);
    expect(rumble.score).toBeCloseTo(
      2.0 * 0.01 - 0.6 * edge + 2 / 12,
      12,
    );

    const zed = pickOf(result, 'Zed');
    expect(evidenceOf(zed, 'Flex bonus').value).toBeCloseTo(1, 12);
    expect(evidenceOf(zed, 'Flex bonus').n).toBe(10);
    expect(evidenceOf(zed, 'Our comfort').value).toBeCloseTo(2 / 12 + 2 / 12, 12);
    expect(zed.score).toBeCloseTo(2.0 * 0.01 + 0.3 + 2 / 12 + 2 / 12, 12);

    const sion = pickOf(result, 'Sion');
    const sionFlex = (() => {
      const p1 = 0.75;
      const p2 = 0.25;
      return (-(p1 * Math.log(p1) + p2 * Math.log(p2))) / Math.log(2);
    })();
    expect(evidenceOf(sion, 'Flex bonus').value).toBeCloseTo(sionFlex, 12);
    expect(evidenceOf(sion, 'Flex bonus').n).toBe(5);
    expect(sion.score).toBeCloseTo(2.0 * 0.01 + 1 / 6 + 1 / 6 + 0.3 * sionFlex, 12);

    for (const recommendation of result.recommendations) {
      for (const entry of recommendation.evidence) {
        expect(typeof entry.n).toBe('number');
        expect(entry.lowSample).toBe(entry.n < LOW_SAMPLE_N);
      }
    }
  });

  it('counterRisk only counts legal opponent champions', () => {
    const result = recommendActions({
      state: pickState(),
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups,
    });
    const hecarim = pickOf(result, 'Hecarim');
    expect(evidenceOf(hecarim, 'Counter risk').n).toBe(0);
    const aatrox = pickOf(result, 'Aatrox');
    expect(evidenceOf(aatrox, 'Counter risk').n).toBe(1);
    const zed = pickOf(result, 'Zed');
    expect(evidenceOf(zed, 'Counter risk').n).toBe(0);
    const sion = pickOf(result, 'Sion');
    expect(evidenceOf(sion, 'Counter risk').n).toBe(0);
    expect(hecarim.evidence.some((entry) => entry.label === 'Win delta')).toBe(false);
  });

  it('is null-safe when predictFn returns null and omits win delta', () => {
    const result = recommendActions({
      state: pickState(),
      data,
      predictFn: () => null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups,
    });
    for (const recommendation of result.recommendations) {
      expect(recommendation.evidence.some((entry) => entry.label === 'Win delta')).toBe(false);
    }
    const hecarim = pickOf(result, 'Hecarim');
    expect(hecarim.score).toBeCloseTo(0.4 * (57 / 140) + 0.8 * (57 / 175), 12);
  });

  it('handles red side win delta and matchup orientation', () => {
    const swapped = createSeries({
      format: 'bo5',
      variant: 'global',
      blueTeam: FOE_ID,
      redTeam: OUR_ID,
      championPool: [...CORE_CHAMPIONS, ...fillerNames()],
    });
    let state = swapped;
    const bans = ['Sona', 'Nautilus', 'Jinx', 'Orianna', 'Vi', 'Azir'];
    for (const championId of bans) {
      state = applyAction(state, championId);
    }
    const redResult = recommendActions({
      state,
      data,
      predictFn: predictByPicks,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups,
    });
    expect(redResult.isOurTurn).toBe(false);
    const afterOpponentBan = applyAction(state, 'Rumble');
    const redPickState = applyAction(afterOpponentBan, 'Sion');
    const redPick = recommendActions({
      state: redPickState,
      data,
      predictFn: predictByPicks,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups,
    });
    expect(redPick.isOurTurn).toBe(true);
    expect(redPick.actorSide).toBe('red');
    const aatrox = pickOf(redPick, 'Aatrox');
    expect(evidenceOf(aatrox, 'Win delta').value).toBeCloseTo(-0.01, 12);
  });
});

describe('denial across games and lockouts', () => {
  const { data, matchups } = makeFixture();

  it('shrinks denial from G1 to G5 as lockouts and remaining games change', () => {
    const g1 = makeSeries('bo5');
    const g1Result = recommendActions({
      state: g1,
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups,
    });
    const g1Denial = evidenceOf(pickOf(g1Result, 'Hecarim'), 'Denial');
    expect(g1Denial.value).toBeCloseTo((57 / 140) * 1.0 * 0.8, 12);
    expect(g1Denial.detail).toContain('5/5');
    expect(g1Denial.detail).toContain('tightest player 1 picks left');

    const afterG1 = playGame(
      g1,
      ['Aatrox', 'Sion', 'Zed', 'Rumble', 'PickFill01'],
      ['Vi', 'Jinx', 'Nautilus', 'Azir', 'Orianna'],
      'blue',
    );
    const g2 = afterG1;
    const g2Result = recommendActions({
      state: g2,
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups,
    });
    const g2Denial = evidenceOf(pickOf(g2Result, 'Hecarim'), 'Denial');
    expect(g2Denial.value).toBeCloseTo((43 / 105) * 0.8 * 1.0, 12);
    expect(g2Denial.detail).toContain('4/5');
    expect(g2Denial.detail).toContain('tightest player 0 picks left');

    const afterG2 = playGame(
      g2,
      pickRange(2, 5),
      pickRange(7, 5),
      'red',
    );
    const g3Result = recommendActions({
      state: afterG2,
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups,
    });
    const g3Denial = evidenceOf(pickOf(g3Result, 'Hecarim'), 'Denial');
    expect(g3Denial.value).toBeCloseTo((10 / 21) * 0.6 * 1.0, 12);
    expect(g3Denial.detail).toContain('3/5');

    const afterG3 = playGame(afterG2, pickRange(12, 5), pickRange(17, 5), 'blue');
    const g4Result = recommendActions({
      state: afterG3,
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups,
    });
    const g4Denial = evidenceOf(pickOf(g4Result, 'Hecarim'), 'Denial');
    expect(g4Denial.value).toBeCloseTo((10 / 21) * 0.4 * 1.0, 12);
    expect(g4Denial.detail).toContain('2/5');

    const afterG4 = playGame(afterG3, pickRange(22, 5), pickRange(27, 5), 'red');
    const g5Result = recommendActions({
      state: afterG4,
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups,
    });
    const g5Denial = evidenceOf(pickOf(g5Result, 'Hecarim'), 'Denial');
    expect(g5Denial.value).toBeCloseTo((10 / 21) * 0.2 * 1.0, 12);
    expect(g5Denial.detail).toContain('1/5');
  });
});

describe('missing datasets and opponentMostLikely', () => {
  it('is safe with empty datasets and missing matchups', () => {
    const empty = makeData({});
    const banResult = recommendActions({
      state: makeSeries(),
      data: empty,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups: null,
    });
    expect(banResult.recommendations).toHaveLength(5);
    expect(banResult.recommendations.map((entry) => entry.championId)).toEqual([
      'Aatrox',
      'Azir',
      'BanFill01',
      'BanFill02',
      'BanFill03',
    ]);
    for (const recommendation of banResult.recommendations) {
      expect(recommendation.score).toBe(0);
      for (const entry of recommendation.evidence) {
        expect(entry.n).toBe(0);
        expect(entry.lowSample).toBe(true);
      }
    }

    let pickState = makeSeries();
    const bans = ['Sona', 'Nautilus', 'Jinx', 'Orianna', 'Vi', 'Azir'];
    for (const championId of bans) {
      pickState = applyAction(pickState, championId);
    }
    const pickResult = recommendActions({
      state: pickState,
      data: empty,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
    });
    const aatrox = pickOf(pickResult, 'Aatrox');
    expect(evidenceOf(aatrox, 'Counter risk').n).toBe(0);
    expect(evidenceOf(aatrox, 'Counter risk').detail).toBe('no role evidence');
    expect(evidenceOf(aatrox, 'Flex bonus').detail).toBe('no flex data');
  });

  it('handles missing matchups when role evidence exists', () => {
    const { data } = makeFixture();
    let pickState = makeSeries();
    const bans = ['Sona', 'Nautilus', 'Jinx', 'Orianna', 'Vi', 'Azir'];
    for (const championId of bans) {
      pickState = applyAction(pickState, championId);
    }
    const result = recommendActions({
      state: pickState,
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups: null,
    });
    const aatrox = pickOf(result, 'Aatrox');
    expect(evidenceOf(aatrox, 'Counter risk').detail).toBe('no matchup data');
    expect(evidenceOf(aatrox, 'Counter risk').n).toBe(0);
  });

  it('uses explicit player overrides and team variant pools', () => {
    const { data } = makeFixture();
    const ourPlayers: PlayerComfort[] = [
      { playerId: 'c9top', name: 'OverrideTop', role: 'top', champions: ['Aatrox'] },
      { playerId: 'ghost', name: 'Ghost', role: 'mid', champions: ['Aatrox'] },
    ];
    const opponentPlayers: PlayerComfort[] = [
      {
        playerId: 'otop',
        name: 'OverrideFoe',
        role: 'top',
        champions: ['Aatrox', 'Rumble', 'GhostChamp', 'ZeroChamp'],
        teamId: FOE_ID,
      },
      {
        playerId: 'otop2',
        name: 'OverrideFoe2',
        role: 'top',
        champions: ['Aatrox'],
        teamId: FOE_ID,
      },
    ];
    const teamSeries = createSeries({
      format: 'bo3',
      variant: 'team',
      blueTeam: OUR_ID,
      redTeam: FOE_ID,
      championPool: [...CORE_CHAMPIONS, ...fillerNames()],
    });
    let pickState = teamSeries;
    const bans = ['Sona', 'Nautilus', 'Jinx', 'Orianna', 'Vi', 'Azir'];
    for (const championId of bans) {
      pickState = applyAction(pickState, championId);
    }
    const result = recommendActions({
      state: pickState,
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      ourPlayers,
      opponentPlayers,
    });
    const aatrox = pickOf(result, 'Aatrox');
    expect(evidenceOf(aatrox, 'Comfort hit').detail).toContain('OverrideFoe');
    expect(evidenceOf(aatrox, 'Comfort hit').value).toBeCloseTo(6 / 8, 12);
    expect(evidenceOf(aatrox, 'Our comfort').detail).toContain('OverrideTop');
  });

  it('skips opponent counters outside the champion pool', () => {
    const { data, matchups } = makeFixture();
    const ourPlayers: PlayerComfort[] = [
      { playerId: 'c9top', name: 'OverrideTop', role: 'top', champions: ['Aatrox'] },
    ];
    const opponentPlayers: PlayerComfort[] = [
      {
        playerId: 'otop',
        name: 'OverrideFoe',
        role: 'top',
        champions: ['GhostChamp'],
        teamId: FOE_ID,
      },
    ];
    let pickState = makeSeries();
    const bans = ['Sona', 'Nautilus', 'Jinx', 'Orianna', 'Vi', 'Azir'];
    for (const championId of bans) {
      pickState = applyAction(pickState, championId);
    }
    const result = recommendActions({
      state: pickState,
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups,
      ourPlayers,
      opponentPlayers,
    });
    const aatrox = pickOf(result, 'Aatrox');
    expect(evidenceOf(aatrox, 'Counter risk').detail).toBe('no legal same-role counters');
    expect(evidenceOf(aatrox, 'Counter risk').n).toBe(0);
  });

  it('covers win delta fallbacks for null replies and same-side next steps', () => {
    const { data, matchups } = makeFixture();
    let state = makeSeries();
    for (const championId of ['Sona', 'Nautilus', 'Jinx', 'Orianna', 'Vi', 'Azir']) {
      state = applyAction(state, championId);
    }
    state = applyAction(state, 'Rumble');
    state = applyAction(state, 'Sion');
    state = applyAction(state, 'Zed');
    const sameSide = recommendActions({
      state,
      data,
      predictFn: predictByPicks,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups,
    });
    const aatrox = pickOf(sameSide, 'Aatrox');
    expect(evidenceOf(aatrox, 'Win delta').n).toBe(1);
    expect(evidenceOf(aatrox, 'Win delta').value).toBeCloseTo(0.03, 12);

    let pickState = makeSeries();
    for (const championId of ['Sona', 'Nautilus', 'Jinx', 'Orianna', 'Vi', 'Azir']) {
      pickState = applyAction(pickState, championId);
    }
    const nullReplies = recommendActions({
      state: pickState,
      data,
      predictFn: (current) => {
        const game = current.games[current.currentGameIndex];
        if ((game?.actions.length ?? 0) >= 8) {
          return null;
        }
        return predictByPicks(current);
      },
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups,
    });
    const fallback = pickOf(nullReplies, 'Aatrox');
    expect(evidenceOf(fallback, 'Win delta').n).toBe(1);
    expect(evidenceOf(fallback, 'Win delta').value).toBeCloseTo(0.03, 12);

    const nullAfter = recommendActions({
      state: pickState,
      data,
      predictFn: (current) => {
        const game = current.games[current.currentGameIndex];
        if ((game?.actions.length ?? 0) >= 7) {
          return null;
        }
        return predictByPicks(current);
      },
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups,
    });
    const omitted = pickOf(nullAfter, 'Aatrox');
    expect(omitted.evidence.some((entry) => entry.label === 'Win delta')).toBe(false);
  });

  it('handles red side counter risk and opponent lockouts across games', () => {
    const { data, matchups } = makeFixture();
    let state = createSeries({
      format: 'bo5',
      variant: 'global',
      blueTeam: FOE_ID,
      redTeam: OUR_ID,
      championPool: [...CORE_CHAMPIONS, ...fillerNames()],
    });
    for (const championId of ['Sona', 'Nautilus', 'Jinx', 'Orianna', 'Vi', 'Azir']) {
      state = applyAction(state, championId);
    }
    state = applyAction(state, 'Sion');
    const redPick = recommendActions({
      state,
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      matchups,
    });
    expect(redPick.actorSide).toBe('red');
    const aatrox = pickOf(redPick, 'Aatrox');
    expect(evidenceOf(aatrox, 'Counter risk').n).toBe(1);
    expect(evidenceOf(aatrox, 'Counter risk').value).toBeCloseTo(-3 / 11, 12);

    const g1 = playGame(
      makeSeries(),
      ['Aatrox', 'Sion', 'Zed', 'Rumble', 'PickFill01'],
      ['Vi', 'Jinx', 'Nautilus', 'Azir', 'Orianna'],
      'blue',
    );
    const likely = opponentMostLikely(g1, data);
    expect(likely.every((entry) => entry.championId !== 'Aatrox')).toBe(true);
    expect(likely.every((entry) => entry.championId !== 'Vi')).toBe(true);
  });

  it('ranks the opponent most likely actions on their turn', () => {
    const { data } = makeFixture();
    const state = applyAction(makeSeries(), 'Sona');
    const entries = opponentMostLikely(state, data);
    expect(entries.map((entry) => entry.championId)).toEqual([
      'Nautilus',
      'Vi',
      'Aatrox',
      'Hecarim',
      'Jinx',
    ]);
    const vi = entries.find((entry) => entry.championId === 'Vi');
    expect(vi?.propensity).toBeCloseTo(6 / 35, 12);
    expect(vi?.comfortHit).toBeCloseTo(0.8, 12);
    expect(vi?.n).toBe(15);
    expect(vi?.lowSample).toBe(false);
    expect(entries.some((entry) => entry.championId === 'Sona')).toBe(false);
  });

  it('returns empty opponentMostLikely on series end and handles our turn', () => {
    const { data } = makeFixture();
    const onOurTurn = opponentMostLikely(makeSeries(), data);
    expect(onOurTurn[0]?.championId).toBe('Nautilus');
    expect(legalActions(makeSeries()).length).toBeGreaterThan(0);
    const bo1 = makeSeries('bo1');
    const done = playGame(bo1, pickRange(1, 5), pickRange(11, 5), 'blue');
    expect(opponentMostLikely(done, data)).toEqual([]);
  });

  it('works with an opponent without players or flex data', () => {
    const data = makeData({});
    const entries = opponentMostLikely(makeSeries(), data);
    expect(entries).toHaveLength(5);
    for (const entry of entries) {
      expect(entry.score).toBe(0);
      expect(entry.n).toBe(0);
      expect(entry.lowSample).toBe(true);
    }
  });
});

describe('propensity window filtering and shrinkage', () => {
  const champions = CORE_CHAMPIONS.map(makeChampion);

  it('counts only rows of the selected window', () => {
    const data = makeData({
      champions,
      teamChamp: [
        makeWindowTeamChampRow('Aatrox', '26.1', '26.1', 'red', '1', 1, 1, 1, 1),
        makeWindowTeamChampRow('Aatrox', '26.2', '26.2', 'red', '1', 4, 4, 0, 4),
      ],
    });
    const first = opponentPriority(data, FOE_ID, 'Aatrox', 'red', '1', '26.1');
    expect(first.n).toBe(1);
    expect(first.picks).toBe(1);
    expect(first.games).toBe(1);
    expect(first.rwPicks).toBe(1);
    expect(first.rwGames).toBe(1);
    expect(first.prior).toBeCloseTo(1, 12);
    expect(first.priorGames).toBe(1);
    expect(first.value).toBeCloseTo(1, 12);

    const second = opponentPriority(data, FOE_ID, 'Aatrox', 'red', '1', '26.2');
    expect(second.n).toBe(4);
    expect(second.prior).toBe(0);
    expect(second.priorGames).toBe(4);
    expect(second.value).toBe(0);

    const all = opponentPriority(data, FOE_ID, 'Aatrox', 'red', '1', 'all');
    expect(all.n).toBe(5);
    expect(all.rwPicks).toBe(1);
    expect(all.rwGames).toBe(5);
    expect(all.prior).toBeCloseTo(0.2, 12);
    expect(all.value).toBeCloseTo(0.2, 12);
  });

  it('shrinks a tiny slice toward the same-side overall rate with K=5', () => {
    const data = makeData({
      champions,
      teamChamp: [
        makeWindowTeamChampRow('Aatrox', '26.1', '26.1', 'red', '1', 1, 1, 0.5, 0.5),
        makeWindowTeamChampRow('Aatrox', '26.1', '26.1', 'red', '2', 9, 9, 0.5, 9.5),
      ],
    });
    const result = opponentPriority(data, FOE_ID, 'Aatrox', 'red', '1', '26.1');
    expect(result.prior).toBeCloseTo(0.1, 12);
    expect(result.priorGames).toBe(10);
    expect(result.n).toBe(1);
    expect(result.value).toBeCloseTo((0.5 + 5 * 0.1) / (0.5 + 5), 9);
    expect(result.value).toBeCloseTo(1 / 5.5, 9);

    const recommendation = recommendActions({
      state: makeSeries(),
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      patchWindow: '26.1',
    });
    const aatrox = pickOf(recommendation, 'Aatrox');
    const priority = evidenceOf(aatrox, 'Opponent priority');
    expect(priority.value).toBeCloseTo(1 / 5.5, 9);
    expect(priority.n).toBe(1);
    expect(priority.lowSample).toBe(true);
    expect(priority.detail).toContain('shrunk toward overall 0.10 (n=10)');
    expect(priority.detail).toContain('window 26.1');
  });

  it('shrinks a slice with no champion rows toward the prior using K', () => {
    const data = makeData({
      champions,
      teamChamp: [
        makeWindowTeamChampRow('Aatrox', '26.1', '26.1', 'red', '2', 6, 10, 6, 10),
        makeWindowTeamChampRow('Sona', '26.1', '26.1', 'red', '1', 2, 10, 2, 10),
      ],
    });
    const result = opponentPriority(data, FOE_ID, 'Aatrox', 'red', '1', '26.1');
    expect(result.n).toBe(10);
    expect(result.games).toBe(10);
    expect(result.rwGames).toBe(10);
    expect(result.picks).toBe(0);
    expect(result.rwPicks).toBe(0);
    expect(result.prior).toBeCloseTo(0.3, 12);
    expect(result.priorGames).toBe(20);
    expect(result.value).toBeCloseTo((0 + 5 * 0.3) / (10 + 5), 12);
    expect(result.value).toBeCloseTo(0.1, 12);
  });

  it('returns zero with no invented signal when the champion was not played on the side', () => {
    const data = makeData({
      champions,
      teamChamp: [
        makeWindowTeamChampRow('Aatrox', '26.1', '26.1', 'blue', '1', 4, 4, 4, 4),
      ],
    });
    const result = opponentPriority(data, FOE_ID, 'Aatrox', 'red', '1', '26.1');
    expect(result.value).toBe(0);
    expect(result.prior).toBe(0);
    expect(result.priorGames).toBe(0);
    expect(result.n).toBe(0);
    expect(formatPropensity(result, 'red', '1', '26.1')).toContain('no games on this side in window');
  });

  it('ranks a broad-rate champion above a one-off pick after shrinkage', () => {
    const data = makeData({
      champions,
      teamChamp: [
        makeWindowTeamChampRow('Aatrox', '26.1', '26.1', 'red', '1', 6, 10, 6, 10),
        makeWindowTeamChampRow('Sona', '26.1', '26.1', 'red', '1', 1, 10, 0.5, 10),
        makeWindowTeamChampRow('Sona', '26.1', '26.1', 'red', '2', 9, 9, 0.5, 9.5),
      ],
    });
    const result = recommendActions({
      state: makeSeries(),
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      patchWindow: '26.1',
    });
    const aatrox = pickOf(result, 'Aatrox');
    const sona = pickOf(result, 'Sona');
    const aatroxPriority = evidenceOf(aatrox, 'Opponent priority');
    const sonaPriority = evidenceOf(sona, 'Opponent priority');
    expect(aatroxPriority.value).toBeCloseTo(98 / 195, 12);
    expect(sonaPriority.value).toBeCloseTo(59 / 1170, 12);
    expect(aatroxPriority.n).toBe(10);
    expect(sonaPriority.n).toBe(10);
    expect(aatrox.score).toBeGreaterThan(sona.score);
    expect(result.recommendations[0]?.championId).toBe('Aatrox');
  });

  it('counts team games across all slices for the prior and bucket denominator', () => {
    const data = makeData({
      champions,
      teamChamp: [
        makeWindowTeamChampRow('Aatrox', '26.1', '26.1', 'red', '1', 1, 1, 1, 1),
        makeWindowTeamChampRow('Sona', '26.2', '26.1', 'red', '1', 1, 1, 1, 1),
        makeWindowTeamChampRow('Sona', '26.3', '26.1', 'red', '1', 1, 1, 1, 1),
      ],
    });
    const result = opponentPriority(data, FOE_ID, 'Aatrox', 'red', '1', '26.1');
    expect(result.n).toBe(3);
    expect(result.games).toBe(3);
    expect(result.rwGames).toBe(3);
    expect(result.picks).toBe(1);
    expect(result.rwPicks).toBe(1);
    expect(result.prior).toBeCloseTo(1 / 3, 12);
    expect(result.priorGames).toBe(3);
    expect(result.value).toBeCloseTo((1 + 5 * (1 / 3)) / (3 + 5), 12);
    expect(result.value).toBeCloseTo(1 / 3, 12);

    const recommendation = recommendActions({
      state: makeSeries(),
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      patchWindow: '26.1',
    });
    const aatrox = pickOf(recommendation, 'Aatrox');
    const priority = evidenceOf(aatrox, 'Opponent priority');
    expect(priority.value).toBeCloseTo(1 / 3, 12);
    expect(priority.n).toBe(3);
    expect(priority.detail).toContain('raw 1 of 3 team games');
    expect(priority.detail).toContain('shrunk toward overall 0.33 (n=3)');
  });

  it('ranks a 6-of-10 habit above a 1-of-1 one-off with realistic numbers', () => {
    const data = makeData({
      champions,
      teamChamp: [
        makeWindowTeamChampRow('Aatrox', '26.1', '26.1', 'red', '1', 6, 10, 6, 10),
        makeWindowTeamChampRow('Sona', '26.2', '26.1', 'red', '1', 1, 1, 1, 1),
      ],
    });
    const aatrox = opponentPriority(data, FOE_ID, 'Aatrox', 'red', '1', '26.1');
    const sona = opponentPriority(data, FOE_ID, 'Sona', 'red', '1', '26.1');
    expect(aatrox.prior).toBeCloseTo(6 / 11, 12);
    expect(sona.prior).toBeCloseTo(1 / 11, 12);
    expect(aatrox.value).toBeCloseTo(6 / 11, 12);
    expect(sona.value).toBeCloseTo(1 / 11, 12);
    expect(aatrox.value).toBeGreaterThan(sona.value);

    const result = recommendActions({
      state: makeSeries(),
      data,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      patchWindow: '26.1',
    });
    expect(pickOf(result, 'Aatrox').score).toBeGreaterThan(pickOf(result, 'Sona').score);
    expect(result.recommendations[0]?.championId).toBe('Aatrox');
  });

  it('wires the window override through recommendActions and opponentMostLikely', () => {
    const data = makeData({
      champions,
      teamChamp: [
        makeWindowTeamChampRow('Aatrox', '26.1', '26.1', 'red', '1', 8, 10, 8, 10),
      ],
    });
    const patched = makeData({
      champions,
      teamChamp: [
        makeWindowTeamChampRow('Aatrox', '26.1', '26.1', 'red', '1', 8, 10, 8, 10),
        makeWindowTeamChampRow('Aatrox', '26.2', '26.2', 'red', '1', 1, 10, 1, 10),
      ],
    });
    const older = recommendActions({
      state: makeSeries(),
      data: patched,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      patchWindow: '26.2',
    });
    const newer = recommendActions({
      state: makeSeries(),
      data: patched,
      predictFn: null,
      ourTeamId: OUR_ID,
      weights: STANDARD_WEIGHTS,
      patchWindow: '26.1',
    });
    expect(evidenceOf(pickOf(newer, 'Aatrox'), 'Opponent priority').value).toBeCloseTo(0.8, 12);
    expect(evidenceOf(pickOf(older, 'Aatrox'), 'Opponent priority').value).toBeCloseTo(0.1, 12);

    const state = applyAction(makeSeries(), 'Sona');
    const likelyNewer = opponentMostLikely(state, patched, OUR_ID, '26.1');
    const likelyOlder = opponentMostLikely(state, patched, OUR_ID, '26.2');
    expect(likelyNewer.find((entry) => entry.championId === 'Aatrox')?.propensity).toBeCloseTo(0.8, 12);
    expect(likelyOlder.find((entry) => entry.championId === 'Aatrox')?.propensity).toBeCloseTo(0.1, 12);
    expect(opponentPriority(data, FOE_ID, 'Aatrox', 'red', '1', '26.2').value).toBe(0);
  });

  it('builds an index matching opponentPriority across windows, teams, sides and buckets', () => {
    const makeRow = (
      teamId: string,
      championId: string,
      patchWindow: string,
      side: Side,
      bucket: '1' | '2' | '3+',
      picks: number,
      games: number,
      rwPicks: number,
      rwGames: number,
    ): TeamChampRowTuple => [
      teamId,
      championId,
      patchWindow,
      patchWindow,
      side,
      bucket,
      picks,
      0,
      0,
      games,
      rwPicks,
      0,
      0,
      rwGames,
    ];
    const data = makeData({
      champions,
      teamChamp: [
        makeRow(FOE_ID, 'Aatrox', '26.1', 'red', '1', 2, 4, 1, 4),
        makeRow(FOE_ID, 'Aatrox', '26.1', 'red', '2', 1, 4, 0.5, 4),
        makeRow(FOE_ID, 'Aatrox', '26.2', 'red', '1', 3, 5, 2, 5),
        makeRow(FOE_ID, 'Sona', '26.1', 'red', '1', 2, 6, 1.5, 6),
        makeRow(FOE_ID, 'Sona', '26.1', 'blue', '1', 1, 2, 1, 2),
        makeRow('888', 'Aatrox', '26.1', 'blue', '2', 1, 3, 1, 3),
        makeRow('888', 'Azir', '26.1', 'blue', '3+', 2, 5, 1.5, 5),
      ],
    });
    const checks: readonly {
      readonly teamId: string;
      readonly championId: string;
      readonly side: Side;
      readonly bucket: '1' | '2' | '3+';
      readonly window: string;
    }[] = [
      {teamId: FOE_ID, championId: 'Aatrox', side: 'red', bucket: '1', window: '26.1'},
      {teamId: FOE_ID, championId: 'Aatrox', side: 'red', bucket: '2', window: '26.1'},
      {teamId: FOE_ID, championId: 'Aatrox', side: 'red', bucket: '3+', window: '26.1'},
      {teamId: FOE_ID, championId: 'Aatrox', side: 'red', bucket: '1', window: '26.2'},
      {teamId: FOE_ID, championId: 'Sona', side: 'red', bucket: '1', window: '26.1'},
      {teamId: FOE_ID, championId: 'Aatrox', side: 'blue', bucket: '1', window: '26.1'},
      {teamId: '888', championId: 'Aatrox', side: 'blue', bucket: '2', window: '26.1'},
      {teamId: '888', championId: 'Azir', side: 'blue', bucket: '1', window: '26.1'},
      {teamId: FOE_ID, championId: 'Zed', side: 'red', bucket: '1', window: '26.1'},
      {teamId: FOE_ID, championId: 'Aatrox', side: 'red', bucket: '1', window: 'all'},
    ];
    for (const check of checks) {
      const index = buildPropensityIndex(data, check.window);
      expect(index.get(check.teamId, check.championId, check.side, check.bucket)).toEqual(
        opponentPriority(
          data,
          check.teamId,
          check.championId,
          check.side,
          check.bucket,
          check.window,
        ),
      );
    }
  });
});
