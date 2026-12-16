import { describe, expect, it } from 'vitest';
import {
  PRO_ORDER,
  applyAction,
  currentGame,
  deserializeSeries,
  legalActions,
  lockoutReason,
  serializeSeries,
} from '../rules';
import type { PlayerComfort, SeriesState } from '../rules';
import {
  PLAN_STORAGE_KEY,
  PLAN_VERSION,
  PlanError,
  branch,
  branchAt,
  createPlan,
  deletePlan,
  deleteSubtree,
  deserializePlan,
  exportPlan,
  findNode,
  importPlan,
  listPlans,
  loadPlan,
  nodeEngineState,
  poolsProjection,
  serializePlan,
  setNodeDraft,
  setNodeDraftAt,
  setNodeNotes,
  setNodeNotesAt,
  savePlan,
} from './index.ts';
import type {
  CreatePlanOptions,
  PlanNode,
  PlanStorage,
  SeriesPlan,
} from './index.ts';

const OUR_TEAM = { id: '47351', name: 'Cloud9 Kia' };
const FOE_TEAM = { id: '54198', name: 'Team Liquid' };
const TEAMS = { ourTeam: OUR_TEAM, opponentTeam: FOE_TEAM };
const BANS = [
  'Ban01',
  'Ban02',
  'Ban03',
  'Ban04',
  'Ban05',
  'Ban06',
  'Ban07',
  'Ban08',
  'Ban09',
  'Ban10',
];

function makePool(): readonly string[] {
  const pool: string[] = [...BANS];
  for (let gameNumber = 1; gameNumber <= 5; gameNumber += 1) {
    for (let pickNumber = 1; pickNumber <= 10; pickNumber += 1) {
      pool.push(pickChampion(gameNumber, pickNumber));
    }
  }
  return pool;
}

function pickChampion(gameNumber: number, pickNumber: number): string {
  return `G${gameNumber}P${String(pickNumber).padStart(2, '0')}`;
}

function picksForGame(gameNumber: number): readonly string[] {
  const picks: string[] = [];
  for (let pickNumber = 1; pickNumber <= 10; pickNumber += 1) {
    picks.push(pickChampion(gameNumber, pickNumber));
  }
  return picks;
}

function gameActions(gameNumber: number): readonly string[] {
  const picks = picksForGame(gameNumber);
  const actions: string[] = [];
  let pickIndex = 0;
  let banIndex = 0;
  for (const step of PRO_ORDER) {
    if (step.kind === 'ban') {
      actions.push(requireString(BANS[banIndex], `ban ${banIndex}`));
      banIndex += 1;
    } else {
      actions.push(requireString(picks[pickIndex], `pick ${pickIndex}`));
      pickIndex += 1;
    }
  }
  return actions;
}

function requireString(value: string | undefined, label: string): string {
  if (value === undefined) {
    throw new Error(`Missing ${label}`);
  }
  return value;
}

function requireNode(value: PlanNode | null | undefined, label: string): PlanNode {
  if (value === undefined || value === null) {
    throw new Error(`Missing ${label}`);
  }
  return value;
}

function makePlan(
  format: 'bo3' | 'bo5' = 'bo5',
  options: CreatePlanOptions = {},
): SeriesPlan {
  return createPlan(
    format,
    { ...TEAMS, championPool: makePool() },
    'global',
    options,
  );
}

function advance(state: SeriesState, actions: readonly string[]): SeriesState {
  let current = state;
  for (let index = 0; index < actions.length; index += 1) {
    const championId = actions[index];
    if (championId === undefined) {
      throw new Error(`Missing action at ${index}`);
    }
    current = applyAction(current, championId);
  }
  return current;
}

function createMemoryStorage(): PlanStorage {
  const data = new Map<string, string>();
  return {
    getItem(key: string): string | null {
      return data.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      data.set(key, value);
    },
    removeItem(key: string): void {
      data.delete(key);
    },
  };
}

describe('plan tree branching and Fearless lockouts', () => {
  it('inherits lockouts along a hand-computed five-game path', () => {
    const plan = makePlan('bo5', { seed: 42 });
    let root = setNodeDraft(plan.root, gameActions(1));
    expect(currentGame(nodeEngineState(root)).actions).toHaveLength(20);

    root = branch(root, 'win');
    const node2 = requireNode(root.children.win, 'G2 win branch');
    expect(node2.id).toBe('node-42-1-win');
    expect(node2.gameNumber).toBe(2);
    expect(node2.ourSide).toBe('blue');
    expect(node2.firstSelection).toBe('blue');

    const state2 = nodeEngineState(node2);
    expect(state2.games).toHaveLength(2);
    expect(state2.currentGameIndex).toBe(1);
    expect(state2.games[0]?.finished).toBe(true);
    expect(state2.games[0]?.winnerSide).toBe('blue');
    expect(currentGame(state2).actions).toHaveLength(0);
    expect(lockoutReason(state2, 'G1P01')).toEqual({
      gameNumber: 1,
      teamSide: 'blue',
      teamName: OUR_TEAM.id,
    });
    expect(lockoutReason(state2, 'G1P02')).toEqual({
      gameNumber: 1,
      teamSide: 'red',
      teamName: FOE_TEAM.id,
    });
    expect(lockoutReason(state2, 'Ban01')).toBeNull();

    const state2AfterBans = advance(state2, gameActions(2).slice(0, 6));
    const legal2 = legalActions(state2AfterBans);
    expect(legal2).toHaveLength(44);
    expect(legal2).toContain('G2P01');
    expect(legal2).toContain('Ban07');
    expect(legal2).not.toContain('G1P01');
    expect(legal2).not.toContain('Ban01');
    expect(legal2.filter((championId) => championId.startsWith('G1P'))).toEqual([]);

    const illegalG2 = [...gameActions(2)];
    illegalG2[6] = 'G1P01';
    expect(() => setNodeDraft(node2, illegalG2)).toThrowError(PlanError);
    expect(() => setNodeDraft(node2, illegalG2)).toThrowError(/locked out/i);

    root = setNodeDraftAt(root, node2.id, gameActions(2));
    root = branchAt(root, node2.id, 'lose');
    const node3 = requireNode(findNode(root, 'node-42-1-win-lose'), 'G3');
    expect(node3.gameNumber).toBe(3);

    root = setNodeDraftAt(root, node3.id, gameActions(3));
    root = branchAt(root, node3.id, 'win');
    const node4 = requireNode(findNode(root, 'node-42-1-win-lose-win'), 'G4');
    expect(node4.gameNumber).toBe(4);

    root = setNodeDraftAt(root, node4.id, gameActions(4));
    root = branchAt(root, node4.id, 'lose');
    const node5 = requireNode(findNode(root, 'node-42-1-win-lose-win-lose'), 'G5');
    expect(node5.gameNumber).toBe(5);
    root = setNodeDraftAt(root, node5.id, gameActions(5));
    const updatedNode5 = requireNode(findNode(root, node5.id), 'updated G5');

    const state5 = nodeEngineState(updatedNode5);
    expect(state5.games).toHaveLength(5);
    expect(lockoutReasonCheck(state5, 'G1P01', 1, 'blue')).toBe(true);
    expect(lockoutReasonCheck(state5, 'G4P01', 4, 'blue')).toBe(true);
    expect(lockoutReason(state5, 'G5P01')).toBeNull();
    expect(lockoutReason(state5, 'Ban01')).toBeNull();

    const state5AfterBans = advance(nodeEngineState(node5), gameActions(5).slice(0, 6));
    const legal5 = legalActions(state5AfterBans);
    expect(legal5).toHaveLength(14);
    expect(legal5).toContain('G5P01');
    expect(legal5).toContain('Ban07');
    expect(legal5).not.toContain('Ban01');
    for (let gameNumber = 1; gameNumber <= 4; gameNumber += 1) {
      for (const championId of picksForGame(gameNumber)) {
        expect(legal5).not.toContain(championId);
      }
    }

    const illegalG5 = [...gameActions(5)];
    illegalG5[6] = 'G4P01';
    expect(() => setNodeDraft(updatedNode5, illegalG5)).toThrowError(/locked out/i);

    expect(() => branch(updatedNode5, 'win')).toThrowError(PlanError);
    expect(() => branch(updatedNode5, 'win')).toThrowError(/ends the series/i);
    expect(root.children.win?.children.lose?.children.win?.children.lose?.id).toBe(updatedNode5.id);
  });

  it('keeps sides by default and honors coach side overrides', () => {
    const plan = makePlan('bo5', { seed: 5 });
    const root = setNodeDraft(plan.root, gameActions(1));

    const keep = requireNode(branch(root, 'win').children.win, 'kept sides node');
    const keepState = nodeEngineState(keep);
    expect(keep.ourSide).toBe('blue');
    expect(keep.firstSelection).toBe('blue');
    expect(currentGame(keepState).blueTeam).toBe(OUR_TEAM.id);
    expect(currentGame(keepState).redTeam).toBe(FOE_TEAM.id);
    expect(currentGame(keepState).firstSelection).toBe('blue');

    const swapped = requireNode(
      branch(root, 'win', { ourSide: 'red', firstSelection: 'red' }).children.win,
      'swapped sides node',
    );
    const swappedState = nodeEngineState(swapped);
    expect(swapped.ourSide).toBe('red');
    expect(swapped.firstSelection).toBe('red');
    expect(currentGame(swappedState).blueTeam).toBe(FOE_TEAM.id);
    expect(currentGame(swappedState).redTeam).toBe(OUR_TEAM.id);
    expect(currentGame(swappedState).firstSelection).toBe('red');
  });

  it('rejects branching before the draft has twenty actions and duplicate branches', () => {
    const plan = makePlan('bo3', { seed: 8 });
    expect(() => branch(plan.root, 'win')).toThrowError(/20 actions|draft has 0/i);

    const complete = setNodeDraft(plan.root, gameActions(1));
    const branched = branch(complete, 'win');
    expect(() => branch(branched, 'win')).toThrowError(PlanError);
    expect(() => branch(branched, 'win')).toThrowError(/already has a "win" branch/i);
  });

  it('revalidates descendant drafts when a parent draft changes', () => {
    const plan = makePlan('bo5', { seed: 11 });
    let root = setNodeDraft(plan.root, gameActions(1));
    root = branch(root, 'win');
    const node2 = requireNode(root.children.win, 'G2');
    root = setNodeDraftAt(root, node2.id, gameActions(2));

    const changedG1 = [...gameActions(1)];
    changedG1[6] = 'G2P01';
    expect(() => setNodeDraft(root, changedG1)).toThrowError(PlanError);
    expect(() => setNodeDraft(root, changedG1)).toThrowError(/no longer legal/i);
  });
});

function lockoutReasonCheck(
  state: SeriesState,
  championId: string,
  gameNumber: number,
  teamSide: 'blue' | 'red',
): boolean {
  const reason = lockoutReason(state, championId);
  return reason?.gameNumber === gameNumber && reason.teamSide === teamSide;
}

describe('deleteSubtree', () => {
  it('removes a branch with all descendants and keeps sibling branches', () => {
    const plan = makePlan('bo3', { seed: 21 });
    let root = setNodeDraft(plan.root, gameActions(1));
    root = branch(root, 'win');
    const g2WinId = 'node-21-1-win';
    root = setNodeDraftAt(root, g2WinId, gameActions(2));
    root = branchAt(root, g2WinId, 'lose');
    const g3Id = 'node-21-1-win-lose';
    expect(findNode(root, g3Id)).not.toBeNull();

    root = branch(root, 'lose');
    const g2LoseId = 'node-21-1-lose';
    expect(root.children.win).toBeDefined();
    expect(root.children.lose).toBeDefined();

    const withoutWin = deleteSubtree(root, g2WinId);
    expect(withoutWin.children.win).toBeUndefined();
    expect(withoutWin.children.lose?.id).toBe(g2LoseId);
    expect(findNode(withoutWin, g3Id)).toBeNull();

    const withoutLose = deleteSubtree(root, g2LoseId);
    expect(withoutLose.children.lose).toBeUndefined();
    expect(withoutLose.children.win?.id).toBe(g2WinId);
    expect(findNode(withoutLose, g3Id)).not.toBeNull();

    const withoutG3 = deleteSubtree(root, g3Id);
    expect(withoutG3.children.win?.children.lose).toBeUndefined();

    expect(() => deleteSubtree(root, root.id)).toThrowError(/root node/i);
    expect(() => deleteSubtree(root, 'missing-node')).toThrowError(/not found/i);
  });
});

describe('plan serialization, import and export', () => {
  it('round-trips plans with version 1 and notes', () => {
    const plan = makePlan('bo5', { seed: 31 });
    let root = setNodeDraft(plan.root, gameActions(1));
    root = branch(root, 'win');
    root = setNodeNotes(root, 'G1 draft plan');
    root = setNodeNotesAt(root, 'node-31-1-win', 'If we win G1, pressure mid');
    const fullPlan: SeriesPlan = { ...plan, root };

    const json = serializePlan(fullPlan);
    const raw: unknown = JSON.parse(json);
    expect(raw).toMatchObject({ version: 1 });
    expect(json).toContain('"version":1');
    expect(PLAN_VERSION).toBe(1);

    const deserialized = deserializePlan(json);
    expect(deserialized).toEqual(fullPlan);
    expect(deserialized.root.children.win?.notes).toBe('If we win G1, pressure mid');

    const exported = exportPlan(fullPlan);
    expect(importPlan(exported)).toEqual(fullPlan);
  });

  it('rejects malformed imports with friendly messages', () => {
    expect(() => importPlan('{not json')).toThrowError(PlanError);
    expect(() => importPlan('{not json')).toThrowError(/valid JSON/i);
    expect(() => importPlan('{"id":"plan-1"}')).toThrowError(/version/i);
    expect(() => importPlan('{"version":2}')).toThrowError(/unsupported plan version 2/i);
    expect(() => importPlan(JSON.stringify({ version: 1, id: 'plan-1' }))).toThrowError(/name/i);

    const plan = makePlan('bo5', { seed: 33 });
    const malformedDraft = { ...plan, root: { ...plan.root, draft: 'not-a-state' } };
    expect(() => importPlan(JSON.stringify(malformedDraft))).toThrowError(/root\.draft/i);
    expect(() => importPlan(JSON.stringify(malformedDraft))).toThrowError(/engine state/i);

    const wrongGameNumber = {
      ...plan,
      root: { ...plan.root, gameNumber: 2 },
    };
    expect(() => importPlan(JSON.stringify(wrongGameNumber))).toThrowError(/gameNumber/i);
  });

  it('rejects a tampered child state whose lockouts differ from the derived branch', () => {
    const plan = makePlan('bo5', { seed: 34 });
    let root = setNodeDraft(plan.root, gameActions(1));
    root = branch(root, 'win');
    const child = requireNode(root.children.win, 'G2 child');
    const childState = deserializeSeries(child.draft);
    const tamperedEvents = childState.events.map((event) => {
      if (event.type === 'action' && event.championId === 'G1P01') {
        return { ...event, championId: 'G2P01' };
      }
      return event;
    });
    const tamperedChild: PlanNode = {
      ...child,
      draft: serializeSeries({ ...childState, events: tamperedEvents }),
    };
    const tamperedPlan: SeriesPlan = {
      ...plan,
      root: {
        ...root,
        children: { ...root.children, win: tamperedChild },
      },
    };
    expect(() => importPlan(JSON.stringify(tamperedPlan))).toThrowError(PlanError);
    expect(() => importPlan(JSON.stringify(tamperedPlan))).toThrowError(
      /children\.win\.draft/i,
    );
    expect(() => importPlan(JSON.stringify(tamperedPlan))).toThrowError(
      /does not match the state derived/i,
    );
  });

  it('rejects an extra branch after a series is decided', () => {
    const plan = makePlan('bo3', { seed: 35 });
    let root = setNodeDraft(plan.root, gameActions(1));
    root = branch(root, 'win');
    const node2Id = 'node-35-1-win';
    root = setNodeDraftAt(root, node2Id, gameActions(2));
    root = branchAt(root, node2Id, 'lose');
    const node2 = requireNode(findNode(root, node2Id), 'G2');
    const game3 = requireNode(node2.children.lose, 'G3');
    const tamperedNode2: PlanNode = {
      ...node2,
      children: { win: game3 },
    };
    const tamperedPlan: SeriesPlan = {
      ...plan,
      root: {
        ...root,
        children: { ...root.children, win: tamperedNode2 },
      },
    };
    expect(() => importPlan(JSON.stringify(tamperedPlan))).toThrowError(PlanError);
    expect(() => importPlan(JSON.stringify(tamperedPlan))).toThrowError(
      /children\.win\.children\.win/i,
    );
    expect(() => importPlan(JSON.stringify(tamperedPlan))).toThrowError(/end the series/i);
  });

  it('rejects duplicate node ids, wrong team placement and a mismatched champion pool', () => {
    const plan = makePlan('bo5', { seed: 36 });
    let root = setNodeDraft(plan.root, gameActions(1));
    root = branch(root, 'win');
    const child = requireNode(root.children.win, 'G2 child');

    const duplicateIdPlan: SeriesPlan = {
      ...plan,
      root: {
        ...root,
        children: { ...root.children, win: { ...child, id: root.id } },
      },
    };
    expect(() => importPlan(JSON.stringify(duplicateIdPlan))).toThrowError(PlanError);
    expect(() => importPlan(JSON.stringify(duplicateIdPlan))).toThrowError(/duplicated/i);

    const wrongOpponentPlan: SeriesPlan = {
      ...plan,
      teams: {
        ...plan.teams,
        opponentTeam: { ...plan.teams.opponentTeam, id: '99999' },
      },
    };
    expect(() => importPlan(JSON.stringify(wrongOpponentPlan))).toThrowError(PlanError);
    expect(() => importPlan(JSON.stringify(wrongOpponentPlan))).toThrowError(
      /opponent|99999/i,
    );

    const wrongOurTeamPlan: SeriesPlan = {
      ...plan,
      teams: {
        ...plan.teams,
        ourTeam: { ...plan.teams.ourTeam, id: '99998' },
      },
    };
    expect(() => importPlan(JSON.stringify(wrongOurTeamPlan))).toThrowError(PlanError);
    expect(() => importPlan(JSON.stringify(wrongOurTeamPlan))).toThrowError(/99998/i);

    const poolMismatchPlan: SeriesPlan = {
      ...plan,
      championPool: plan.championPool.filter((championId) => championId !== 'Ban01'),
    };
    expect(() => importPlan(JSON.stringify(poolMismatchPlan))).toThrowError(PlanError);
    expect(() => importPlan(JSON.stringify(poolMismatchPlan))).toThrowError(
      /championPool/i,
    );
    expect(() => importPlan(JSON.stringify(poolMismatchPlan))).toThrowError(
      /root engine state/i,
    );
  });

  it('round-trips a branched plan through export and import with equal canonical state', () => {
    const plan = makePlan('bo5', { seed: 37 });
    let root = setNodeDraft(plan.root, gameActions(1));
    root = branch(root, 'win');
    const node2Id = 'node-37-1-win';
    root = setNodeDraftAt(root, node2Id, gameActions(2));
    root = branchAt(root, node2Id, 'lose');
    const node3Id = 'node-37-1-win-lose';
    root = setNodeDraftAt(root, node3Id, gameActions(3));
    root = branch(root, 'lose');
    const fullPlan: SeriesPlan = { ...plan, root };

    const imported = importPlan(exportPlan(fullPlan));
    expect(imported).toEqual(fullPlan);
    expect(serializePlan(imported)).toBe(serializePlan(fullPlan));
    const importedNode3 = requireNode(findNode(imported.root, node3Id), 'imported G3');
    const originalNode3 = requireNode(findNode(fullPlan.root, node3Id), 'original G3');
    expect(serializeSeries(nodeEngineState(importedNode3))).toBe(
      serializeSeries(nodeEngineState(originalNode3)),
    );
  });
});

describe('poolsProjection', () => {
  it('warns when a player has fewer than three remaining comfort picks', () => {
    const plan = makePlan('bo5', { seed: 41 });
    let root = setNodeDraft(plan.root, gameActions(1));
    root = branch(root, 'win');
    const node2 = requireNode(root.children.win, 'G2');

    const players: readonly PlayerComfort[] = [
      {
        playerId: 'p-safe',
        name: 'Safe Mid',
        role: 'mid',
        teamId: OUR_TEAM.id,
        side: 'blue',
        champions: ['G2P01', 'G2P03', 'G2P05'],
      },
      {
        playerId: 'p-low',
        name: 'Low Top',
        role: 'top',
        teamId: OUR_TEAM.id,
        side: 'blue',
        champions: ['G1P01', 'G1P03', 'G2P01'],
      },
      {
        playerId: 'p-foe',
        name: 'Foe Bot',
        role: 'bot',
        teamId: FOE_TEAM.id,
        side: 'red',
        champions: ['G1P02', 'G1P04', 'G1P06'],
      },
    ];

    const projection = poolsProjection(node2, { players });
    expect(projection.nodeId).toBe(node2.id);
    expect(projection.gameNumber).toBe(2);
    expect(projection.ourSide).toBe('blue');
    expect(projection.minComfort).toBe(3);
    expect(projection.players).toHaveLength(3);

    const safe = projection.players.find((player) => player.playerId === 'p-safe');
    expect(safe?.remainingCount).toBe(3);
    expect(safe?.warning).toBe(false);
    expect(safe?.remainingChampions).toEqual(['G2P01', 'G2P03', 'G2P05']);

    const low = projection.players.find((player) => player.playerId === 'p-low');
    expect(low?.remainingCount).toBe(1);
    expect(low?.warning).toBe(true);
    expect(low?.totalComfort).toBe(3);
    expect(low?.lockedOutChampions.map((entry) => entry.championId)).toEqual([
      'G1P01',
      'G1P03',
    ]);

    const foe = projection.players.find((player) => player.playerId === 'p-foe');
    expect(foe?.remainingCount).toBe(0);
    expect(foe?.warning).toBe(true);

    expect(projection.warnings.map((warning) => warning.playerId)).toEqual([
      'p-low',
      'p-foe',
    ]);
    expect(projection.warnings[0]).toMatchObject({
      remainingCount: 1,
      minComfort: 3,
    });
  });
});

describe('deterministic ids', () => {
  it('produces identical ids and content for the same seed', () => {
    const first = makePlan('bo5', { seed: 123 });
    const second = makePlan('bo5', { seed: 123 });
    const other = makePlan('bo5', { seed: 124 });

    expect(first).toEqual(second);
    expect(first.id).toBe('plan-123');
    expect(first.root.id).toBe('node-123-1');
    expect(other.id).toBe('plan-124');
    expect(other.root.id).toBe('node-124-1');

    const firstRoot = branch(setNodeDraft(first.root, gameActions(1)), 'win');
    const secondRoot = branch(setNodeDraft(second.root, gameActions(1)), 'win');
    expect(firstRoot).toEqual(secondRoot);
    expect(firstRoot.children.win?.id).toBe('node-123-1-win');
  });
});

describe('plan storage', () => {
  it('lists, saves, loads and deletes plans on injected storage', () => {
    const storage = createMemoryStorage();
    expect(listPlans(storage)).toEqual([]);
    expect(loadPlan(storage, 'plan-1')).toBeNull();

    const planOne = makePlan('bo3', { seed: 1, name: 'Plan one' });
    const planTwo = makePlan('bo5', { seed: 2, name: 'Plan two' });
    savePlan(storage, planOne);
    savePlan(storage, planTwo);

    expect(listPlans(storage).map((plan) => plan.id)).toEqual(['plan-1', 'plan-2']);
    expect(loadPlan(storage, 'plan-1')).toEqual(planOne);
    expect(loadPlan(storage, 'plan-2')).toEqual(planTwo);
    expect(loadPlan(storage, 'missing')).toBeNull();

    const updatedOne = makePlan('bo3', { seed: 1, name: 'Plan one updated' });
    savePlan(storage, updatedOne);
    expect(listPlans(storage)).toHaveLength(2);
    expect(loadPlan(storage, 'plan-1')?.name).toBe('Plan one updated');

    expect(deletePlan(storage, 'plan-1')).toBe(true);
    expect(listPlans(storage).map((plan) => plan.id)).toEqual(['plan-2']);
    expect(deletePlan(storage, 'plan-1')).toBe(false);
  });

  it('reports corrupted storage with a friendly message', () => {
    const storage = createMemoryStorage();
    storage.setItem(PLAN_STORAGE_KEY, '{broken');
    expect(() => listPlans(storage)).toThrowError(PlanError);
    expect(() => listPlans(storage)).toThrowError(/corrupted/i);

    storage.setItem(
      PLAN_STORAGE_KEY,
      JSON.stringify({ version: 2, plans: [] }),
    );
    expect(() => listPlans(storage)).toThrowError(/unsupported storage version/i);
  });

  it('keeps the first duplicate plan id on read and never multiplies plans on save', () => {
    const storage = createMemoryStorage();
    const first = makePlan('bo3', { seed: 51, name: 'First copy' });
    const second = makePlan('bo3', { seed: 51, name: 'Second copy' });
    storage.setItem(
      PLAN_STORAGE_KEY,
      JSON.stringify({ version: PLAN_VERSION, plans: [first, second] }),
    );

    const listed = listPlans(storage);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.name).toBe('First copy');
    expect(loadPlan(storage, 'plan-51')?.name).toBe('First copy');

    const updated = makePlan('bo3', { seed: 51, name: 'Updated copy' });
    savePlan(storage, updated);
    savePlan(storage, updated);

    expect(listPlans(storage)).toHaveLength(1);
    expect(loadPlan(storage, 'plan-51')?.name).toBe('Updated copy');
    const raw = storage.getItem(PLAN_STORAGE_KEY);
    expect(raw).not.toBeNull();
    expect(raw?.match(/"id":"plan-51"/g)).toHaveLength(1);
  });
});
