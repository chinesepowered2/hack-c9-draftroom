import {
  DraftRuleError,
  PRO_ORDER,
  applyAction,
  canUndo,
  createSeries,
  currentGame,
  deserializeSeries,
  finishGame,
  remainingPool,
  serializeSeries,
  undo,
} from '../rules';
import type {
  FearlessVariant,
  GameSides,
  PlayerComfort,
  PlayerRemainingPool,
  PoolWarning,
  SeriesState,
  Side,
} from '../rules';
import { PlanError } from './errors.ts';
import { PLAN_VERSION } from './types.ts';
import type {
  BranchOptions,
  CreatePlanOptions,
  PlanChildren,
  PlanNode,
  PlannerDatasets,
  PlanOutcome,
  PlanTeams,
  PlanTeamsInput,
  PlayerPoolProjection,
  PoolsProjection,
  SeriesPlan,
  SeriesPlanFormat,
} from './types.ts';

function oppositeSide(side: Side): Side {
  return side === 'blue' ? 'red' : 'blue';
}

function dedupeChampions(champions: readonly string[]): readonly string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const championId of champions) {
    if (!seen.has(championId)) {
      seen.add(championId);
      result.push(championId);
    }
  }
  return result;
}

function sidesForOurSide(
  ourTeamId: string,
  opponentTeamId: string,
  ourSide: Side,
): GameSides {
  return ourSide === 'blue'
    ? { blueTeam: ourTeamId, redTeam: opponentTeamId }
    : { blueTeam: opponentTeamId, redTeam: ourTeamId };
}

function teamIdsForSide(
  state: SeriesState,
  ourSide: Side,
): { readonly ourTeamId: string; readonly opponentTeamId: string } {
  const game = currentGame(state);
  const blueTeam = game.blueTeam ?? state.blueTeam;
  const redTeam = game.redTeam ?? state.redTeam;
  return ourSide === 'blue'
    ? { ourTeamId: blueTeam, opponentTeamId: redTeam }
    : { ourTeamId: redTeam, opponentTeamId: blueTeam };
}

export function nodeEngineState(node: PlanNode): SeriesState {
  try {
    return deserializeSeries(node.draft);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'invalid serialized state.';
    throw new PlanError('INVALID_PLAN', `Plan node "${node.id}" has an invalid draft: ${detail}`);
  }
}

export function createPlan(
  format: SeriesPlanFormat,
  teams: PlanTeamsInput,
  variant: FearlessVariant,
  options: CreatePlanOptions = {},
): SeriesPlan {
  const seed = options.seed ?? 1;
  if (!Number.isFinite(seed)) {
    throw new PlanError('INVALID_OPERATION', 'Plan seed must be a finite number.');
  }
  const planTeams: PlanTeams = { ourTeam: teams.ourTeam, opponentTeam: teams.opponentTeam };
  const championPool = dedupeChampions(options.championPool ?? teams.championPool ?? []);
  const ourSide = options.ourSide ?? 'blue';
  const firstSelection = options.firstSelection ?? 'blue';
  const sides = sidesForOurSide(planTeams.ourTeam.id, planTeams.opponentTeam.id, ourSide);
  const state = createSeries({
    format,
    variant,
    blueTeam: sides.blueTeam,
    redTeam: sides.redTeam,
    championPool,
    firstSelection,
  });
  const root: PlanNode = {
    id: `node-${seed}-1`,
    gameNumber: 1,
    ourSide,
    firstSelection,
    draft: serializeSeries(state),
    notes: '',
    children: {},
  };
  return {
    version: PLAN_VERSION,
    id: options.id ?? `plan-${seed}`,
    name: options.name ?? 'Untitled series plan',
    format,
    variant,
    teams: planTeams,
    championPool,
    seed,
    root,
  };
}

function revalidateDescendants(node: PlanNode): PlanNode {
  if (node.children.win === undefined && node.children.lose === undefined) {
    return node;
  }
  const state = nodeEngineState(node);
  if (currentGame(state).actions.length < PRO_ORDER.length) {
    throw new PlanError(
      'ILLEGAL_DRAFT',
      `Game ${node.gameNumber} has branches, so its draft must stay complete with ${PRO_ORDER.length} actions.`,
    );
  }
  let winChild: PlanNode | undefined;
  let loseChild: PlanNode | undefined;
  if (node.children.win !== undefined) {
    winChild = rebuildChild(node, state, node.children.win, 'win');
  }
  if (node.children.lose !== undefined) {
    loseChild = rebuildChild(node, state, node.children.lose, 'lose');
  }
  const children: PlanChildren = {
    ...(winChild !== undefined ? { win: winChild } : {}),
    ...(loseChild !== undefined ? { lose: loseChild } : {}),
  };
  return { ...node, children };
}

export function deriveChildState(
  parent: PlanNode,
  parentState: SeriesState,
  child: PlanNode,
  outcome: PlanOutcome,
): SeriesState {
  const oldChildState = nodeEngineState(child);
  const oldActions = currentGame(oldChildState).actions.map((action) => action.championId);
  const winnerSide = outcome === 'win' ? parent.ourSide : oppositeSide(parent.ourSide);
  const teamIds = teamIdsForSide(parentState, parent.ourSide);
  const sides = sidesForOurSide(teamIds.ourTeamId, teamIds.opponentTeamId, child.ourSide);
  let childState: SeriesState;
  try {
    childState = finishGame(parentState, winnerSide, child.firstSelection, sides);
  } catch (error) {
    if (error instanceof DraftRuleError) {
      throw new PlanError(
        'ILLEGAL_DRAFT',
        `Branch "${outcome}" from game ${parent.gameNumber} is no longer legal: ${error.message}`,
      );
    }
    throw error;
  }
  if (childState.seriesWinner !== null) {
    throw new PlanError(
      'SERIES_COMPLETE',
      `Branch "${outcome}" from game ${parent.gameNumber} would end the series.`,
    );
  }
  for (let index = 0; index < oldActions.length; index += 1) {
    const championId = oldActions[index];
    if (championId === undefined) {
      continue;
    }
    try {
      childState = applyAction(childState, championId);
    } catch (error) {
      if (error instanceof DraftRuleError) {
        throw new PlanError(
          'ILLEGAL_DRAFT',
          `Branch "${outcome}" game ${child.gameNumber} action ${index + 1} ("${championId}") is no longer legal: ${error.message}`,
        );
      }
      throw error;
    }
  }
  return childState;
}

export function rebuildChild(
  parent: PlanNode,
  parentState: SeriesState,
  child: PlanNode,
  outcome: PlanOutcome,
): PlanNode {
  const childState = deriveChildState(parent, parentState, child, outcome);
  const rebuilt: PlanNode = { ...child, draft: serializeSeries(childState) };
  return revalidateDescendants(rebuilt);
}

export function branch(
  node: PlanNode,
  outcome: PlanOutcome,
  options: BranchOptions = {},
): PlanNode {
  const existing = outcome === 'win' ? node.children.win : node.children.lose;
  if (existing !== undefined) {
    throw new PlanError(
      'BRANCH_EXISTS',
      `Game ${node.gameNumber} already has a "${outcome}" branch. Delete it first to create a new one.`,
    );
  }
  const state = nodeEngineState(node);
  const game = currentGame(state);
  if (game.actions.length < PRO_ORDER.length) {
    throw new PlanError(
      'ILLEGAL_DRAFT',
      `Cannot branch after game ${node.gameNumber}: the draft has ${game.actions.length} of ${PRO_ORDER.length} actions.`,
    );
  }
  const ourSide = options.ourSide ?? node.ourSide;
  const firstSelection = options.firstSelection ?? node.firstSelection;
  const winnerSide = outcome === 'win' ? node.ourSide : oppositeSide(node.ourSide);
  const teamIds = teamIdsForSide(state, node.ourSide);
  const sides = sidesForOurSide(teamIds.ourTeamId, teamIds.opponentTeamId, ourSide);
  let nextState: SeriesState;
  try {
    nextState = finishGame(state, winnerSide, firstSelection, sides);
  } catch (error) {
    if (error instanceof DraftRuleError) {
      throw new PlanError(
        'ILLEGAL_DRAFT',
        `Cannot branch after game ${node.gameNumber}: ${error.message}`,
      );
    }
    throw error;
  }
  if (nextState.seriesWinner !== null) {
    throw new PlanError(
      'SERIES_COMPLETE',
      `Game ${node.gameNumber} result "${outcome}" ends the series, so there is no game ${node.gameNumber + 1}.`,
    );
  }
  const child: PlanNode = {
    id: `${node.id}-${outcome}`,
    gameNumber: node.gameNumber + 1,
    ourSide,
    firstSelection,
    draft: serializeSeries(nextState),
    notes: '',
    children: {},
  };
  const children: PlanChildren =
    outcome === 'win'
      ? { ...node.children, win: child }
      : { ...node.children, lose: child };
  return { ...node, children };
}

function resetCurrentGameDraft(state: SeriesState): SeriesState {
  let current = state;
  while (currentGame(current).actions.length > 0 && canUndo(current)) {
    const before = current.cursor;
    current = undo(current);
    if (current.cursor === before) {
      break;
    }
  }
  return current;
}

export function setNodeDraft(node: PlanNode, actions: readonly string[]): PlanNode {
  const state = nodeEngineState(node);
  let next = resetCurrentGameDraft(state);
  for (let index = 0; index < actions.length; index += 1) {
    const championId = actions[index];
    if (championId === undefined) {
      continue;
    }
    try {
      next = applyAction(next, championId);
    } catch (error) {
      if (error instanceof DraftRuleError) {
        throw new PlanError(
          'ILLEGAL_DRAFT',
          `Game ${node.gameNumber} action ${index + 1} ("${championId}") is illegal: ${error.message}`,
        );
      }
      throw error;
    }
  }
  const updated: PlanNode = { ...node, draft: serializeSeries(next) };
  return revalidateDescendants(updated);
}

export function setNodeNotes(node: PlanNode, notes: string): PlanNode {
  return { ...node, notes };
}

export function findNode(root: PlanNode, nodeId: string): PlanNode | null {
  if (root.id === nodeId) {
    return root;
  }
  if (root.children.win !== undefined) {
    const found = findNode(root.children.win, nodeId);
    if (found !== null) {
      return found;
    }
  }
  if (root.children.lose !== undefined) {
    const found = findNode(root.children.lose, nodeId);
    if (found !== null) {
      return found;
    }
  }
  return null;
}

function updateNodeRecursive(
  node: PlanNode,
  nodeId: string,
  update: (current: PlanNode) => PlanNode,
): PlanNode | null {
  if (node.id === nodeId) {
    return update(node);
  }
  if (node.children.win !== undefined) {
    const updatedWin = updateNodeRecursive(node.children.win, nodeId, update);
    if (updatedWin !== null) {
      return { ...node, children: { ...node.children, win: updatedWin } };
    }
  }
  if (node.children.lose !== undefined) {
    const updatedLose = updateNodeRecursive(node.children.lose, nodeId, update);
    if (updatedLose !== null) {
      return { ...node, children: { ...node.children, lose: updatedLose } };
    }
  }
  return null;
}

export function updateNode(
  root: PlanNode,
  nodeId: string,
  update: (node: PlanNode) => PlanNode,
): PlanNode {
  const result = updateNodeRecursive(root, nodeId, update);
  if (result === null) {
    throw new PlanError('NODE_NOT_FOUND', `Plan node "${nodeId}" was not found.`);
  }
  return result;
}

export function branchAt(
  root: PlanNode,
  nodeId: string,
  outcome: PlanOutcome,
  options: BranchOptions = {},
): PlanNode {
  return updateNode(root, nodeId, (node) => branch(node, outcome, options));
}

export function setNodeDraftAt(
  root: PlanNode,
  nodeId: string,
  actions: readonly string[],
): PlanNode {
  return updateNode(root, nodeId, (node) => setNodeDraft(node, actions));
}

export function setNodeNotesAt(root: PlanNode, nodeId: string, notes: string): PlanNode {
  return updateNode(root, nodeId, (node) => setNodeNotes(node, notes));
}

function removeNodeRecursive(node: PlanNode, nodeId: string): PlanNode | null {
  if (node.children.win !== undefined) {
    if (node.children.win.id === nodeId) {
      const children: PlanChildren =
        node.children.lose !== undefined ? { lose: node.children.lose } : {};
      return { ...node, children };
    }
    const updatedWin = removeNodeRecursive(node.children.win, nodeId);
    if (updatedWin !== null) {
      return { ...node, children: { ...node.children, win: updatedWin } };
    }
  }
  if (node.children.lose !== undefined) {
    if (node.children.lose.id === nodeId) {
      const children: PlanChildren =
        node.children.win !== undefined ? { win: node.children.win } : {};
      return { ...node, children };
    }
    const updatedLose = removeNodeRecursive(node.children.lose, nodeId);
    if (updatedLose !== null) {
      return { ...node, children: { ...node.children, lose: updatedLose } };
    }
  }
  return null;
}

export function deleteSubtree(root: PlanNode, nodeId: string): PlanNode {
  if (root.id === nodeId) {
    throw new PlanError('INVALID_OPERATION', 'Cannot delete the root node of a plan.');
  }
  const result = removeNodeRecursive(root, nodeId);
  if (result === null) {
    throw new PlanError('NODE_NOT_FOUND', `Plan node "${nodeId}" was not found.`);
  }
  return result;
}

function resolvePlayerSide(player: PlayerComfort, state: SeriesState, fallback: Side): Side {
  if (player.side !== undefined) {
    return player.side;
  }
  const game = currentGame(state);
  const blueTeam = game.blueTeam ?? state.blueTeam;
  const redTeam = game.redTeam ?? state.redTeam;
  if (player.teamId !== undefined) {
    if (player.teamId === blueTeam) {
      return 'blue';
    }
    if (player.teamId === redTeam) {
      return 'red';
    }
  }
  return fallback;
}

export function poolsProjection(
  node: PlanNode,
  datasets: PlannerDatasets,
  minComfort = 3,
): PoolsProjection {
  const state = nodeEngineState(node);
  const players: PlayerPoolProjection[] = [];
  const warnings: PoolWarning[] = [];
  for (const player of datasets.players) {
    const side = resolvePlayerSide(player, state, node.ourSide);
    let remaining: PlayerRemainingPool | undefined;
    try {
      remaining = remainingPool(state, [player], side)[0];
    } catch (error) {
      if (error instanceof DraftRuleError) {
        throw new PlanError(
          'ILLEGAL_DRAFT',
          `Could not project pools for "${player.name}": ${error.message}`,
        );
      }
      throw error;
    }
    if (remaining === undefined) {
      throw new PlanError('INVALID_OPERATION', `Could not project pools for "${player.name}".`);
    }
    const remainingCount = remaining.remainingChampions.length;
    const warning = remainingCount < minComfort;
    players.push({
      playerId: remaining.playerId,
      name: remaining.name,
      role: remaining.role,
      totalComfort: remaining.totalComfort,
      remainingChampions: remaining.remainingChampions,
      lockedOutChampions: remaining.lockedOutChampions,
      remainingCount,
      warning,
      minComfort,
    });
    if (warning) {
      warnings.push({
        playerId: remaining.playerId,
        name: remaining.name,
        role: remaining.role,
        remainingCount,
        minComfort,
        remainingChampions: remaining.remainingChampions,
      });
    }
  }
  return {
    nodeId: node.id,
    gameNumber: node.gameNumber,
    ourSide: node.ourSide,
    minComfort,
    players,
    warnings,
  };
}
