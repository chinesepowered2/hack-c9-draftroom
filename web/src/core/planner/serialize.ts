import {
  DraftRuleError,
  PRO_ORDER,
  SERIES_LIMITS,
  applyAction,
  currentGame,
  deserializeSeries,
  serializeSeries,
} from '../rules';
import type {
  FearlessVariant,
  SeriesState,
  Side,
} from '../rules';
import { PlanError } from './errors.ts';
import { createPlan, deriveChildState, nodeEngineState } from './plan.ts';
import { PLAN_VERSION } from './types.ts';
import type {
  PlanChildren,
  PlanNode,
  PlanOutcome,
  PlanTeam,
  PlanTeams,
  SeriesPlan,
  SeriesPlanFormat,
} from './types.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSide(value: unknown): value is Side {
  return value === 'blue' || value === 'red';
}

function isPlanFormat(value: unknown): value is SeriesPlanFormat {
  return value === 'bo3' || value === 'bo5';
}

function isVariant(value: unknown): value is FearlessVariant {
  return value === 'none' || value === 'team' || value === 'global';
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function invalidPlan(path: string, reason: string): never {
  throw new PlanError('INVALID_PLAN', `Plan JSON is invalid at "${path}": ${reason}`);
}

function fieldPath(prefix: string, field: string): string {
  return prefix.length === 0 ? field : `${prefix}.${field}`;
}

function readString(
  record: Record<string, unknown>,
  field: string,
  prefix: string,
): string {
  const value = record[field];
  if (typeof value !== 'string') {
    invalidPlan(fieldPath(prefix, field), `"${field}" must be a string.`);
  }
  return value;
}

function readNonEmptyString(
  record: Record<string, unknown>,
  field: string,
  prefix: string,
): string {
  const value = readString(record, field, prefix);
  if (value.trim().length === 0) {
    invalidPlan(fieldPath(prefix, field), `"${field}" must not be empty.`);
  }
  return value;
}

function parseTeam(value: unknown, path: string): PlanTeam {
  if (!isRecord(value)) {
    invalidPlan(path, 'must be an object with "id" and "name".');
  }
  const id = readNonEmptyString(value, 'id', path);
  const name = readString(value, 'name', path);
  return { id, name };
}

function parseDraftState(draft: string, path: string): SeriesState {
  try {
    return deserializeSeries(draft);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'invalid serialized state.';
    return invalidPlan(`${path}.draft`, `could not be read as an engine state: ${detail}`);
  }
}

interface ValidationContext {
  readonly format: SeriesPlanFormat;
  readonly variant: FearlessVariant;
  readonly teams: PlanTeams;
  readonly maxGames: number;
  readonly seenNodeIds: Set<string>;
}

function sameStringArray(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) {
    return false;
  }
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) {
      return false;
    }
  }
  return true;
}

function parsePlanNode(
  value: unknown,
  path: string,
  context: ValidationContext,
  expectedGameNumber: number,
): PlanNode {
  if (!isRecord(value)) {
    invalidPlan(path, 'must be a node object.');
  }
  const id = readNonEmptyString(value, 'id', path);
  if (context.seenNodeIds.has(id)) {
    invalidPlan(`${path}.id`, `node id "${id}" is duplicated; every node id must be unique.`);
  }
  context.seenNodeIds.add(id);
  const gameNumber = value['gameNumber'];
  if (
    typeof gameNumber !== 'number' ||
    !Number.isInteger(gameNumber) ||
    gameNumber < 1
  ) {
    invalidPlan(`${path}.gameNumber`, '"gameNumber" must be a positive integer.');
  }
  if (gameNumber !== expectedGameNumber) {
    invalidPlan(
      `${path}.gameNumber`,
      `"gameNumber" must be ${expectedGameNumber} at this position in the tree.`,
    );
  }
  if (gameNumber > context.maxGames) {
    invalidPlan(
      `${path}.gameNumber`,
      `"gameNumber" must not exceed ${context.maxGames} for a ${context.format} plan.`,
    );
  }
  const ourSide = value['ourSide'];
  if (!isSide(ourSide)) {
    invalidPlan(`${path}.ourSide`, '"ourSide" must be "blue" or "red".');
  }
  const firstSelection = value['firstSelection'];
  if (!isSide(firstSelection)) {
    invalidPlan(`${path}.firstSelection`, '"firstSelection" must be "blue" or "red".');
  }
  const draft = readString(value, 'draft', path);
  if (draft.length === 0) {
    invalidPlan(`${path}.draft`, '"draft" must be a serialized engine state.');
  }
  const state = parseDraftState(draft, path);
  if (state.format !== context.format) {
    invalidPlan(
      `${path}.draft`,
      `engine format "${state.format}" does not match plan format "${context.format}".`,
    );
  }
  if (state.variant !== context.variant) {
    invalidPlan(
      `${path}.draft`,
      `engine variant "${state.variant}" does not match plan variant "${context.variant}".`,
    );
  }
  if (state.games.length !== gameNumber || state.currentGameIndex !== gameNumber - 1) {
    invalidPlan(`${path}.draft`, `engine state must be positioned on game ${gameNumber}.`);
  }
  const game = currentGame(state);
  if (game.gameNumber !== gameNumber) {
    invalidPlan(
      `${path}.draft`,
      `engine game number ${game.gameNumber} does not match node gameNumber ${gameNumber}.`,
    );
  }
  if (game.firstSelection !== firstSelection) {
    invalidPlan(
      `${path}.firstSelection`,
      `must match the engine state first selection "${game.firstSelection}".`,
    );
  }
  const blueTeam = game.blueTeam ?? state.blueTeam;
  const redTeam = game.redTeam ?? state.redTeam;
  const ourTeamOnSide = ourSide === 'blue' ? blueTeam : redTeam;
  if (ourTeamOnSide !== context.teams.ourTeam.id) {
    invalidPlan(
      `${path}.ourSide`,
      `engine teams do not place "${context.teams.ourTeam.id}" on the "${ourSide}" side.`,
    );
  }
  const opponentSide: Side = ourSide === 'blue' ? 'red' : 'blue';
  const opponentTeamOnSide = ourSide === 'blue' ? redTeam : blueTeam;
  if (opponentTeamOnSide !== context.teams.opponentTeam.id) {
    invalidPlan(
      `${path}.ourSide`,
      `engine teams do not place "${context.teams.opponentTeam.id}" on the "${opponentSide}" side.`,
    );
  }
  const notes = readString(value, 'notes', path);
  const rawChildren = value['children'];
  if (!isRecord(rawChildren)) {
    invalidPlan(`${path}.children`, 'must be an object with optional "win" and "lose" branches.');
  }
  for (const key of Object.keys(rawChildren)) {
    if (key !== 'win' && key !== 'lose') {
      invalidPlan(`${path}.children`, `unexpected branch "${key}"; only "win" and "lose" are allowed.`);
    }
  }
  const rawWin = rawChildren['win'];
  const rawLose = rawChildren['lose'];
  const hasChildren = rawWin !== undefined || rawLose !== undefined;
  if (hasChildren && game.actions.length !== PRO_ORDER.length) {
    invalidPlan(
      `${path}.children`,
      `game ${gameNumber} must have ${PRO_ORDER.length} draft actions before it can have branches.`,
    );
  }
  let winChild: PlanNode | undefined;
  let loseChild: PlanNode | undefined;
  if (rawWin !== undefined) {
    if (gameNumber >= context.maxGames) {
      invalidPlan(
        `${path}.children.win`,
        `game ${gameNumber} is the last game of a ${context.format} series and cannot have a next game.`,
      );
    }
    winChild = parsePlanNode(rawWin, `${path}.children.win`, context, gameNumber + 1);
  }
  if (rawLose !== undefined) {
    if (gameNumber >= context.maxGames) {
      invalidPlan(
        `${path}.children.lose`,
        `game ${gameNumber} is the last game of a ${context.format} series and cannot have a next game.`,
      );
    }
    loseChild = parsePlanNode(rawLose, `${path}.children.lose`, context, gameNumber + 1);
  }
  const children: PlanChildren = {
    ...(winChild !== undefined ? { win: winChild } : {}),
    ...(loseChild !== undefined ? { lose: loseChild } : {}),
  };
  return { id, gameNumber, ourSide, firstSelection, draft, notes, children };
}

export function parsePlanObject(value: unknown): SeriesPlan {
  if (!isRecord(value)) {
    invalidPlan('root', 'plan JSON must be an object.');
  }
  const rawVersion = value['version'];
  if (rawVersion === undefined) {
    invalidPlan('version', 'missing required field "version".');
  }
  if (typeof rawVersion !== 'number' || rawVersion !== PLAN_VERSION) {
    if (typeof rawVersion === 'number') {
      invalidPlan(
        'version',
        `unsupported plan version ${rawVersion}; this app supports version ${PLAN_VERSION}.`,
      );
    }
    invalidPlan('version', `"version" must be the number ${PLAN_VERSION}.`);
  }
  const id = readNonEmptyString(value, 'id', '');
  const name = readString(value, 'name', '');
  const rawFormat = value['format'];
  if (!isPlanFormat(rawFormat)) {
    invalidPlan('format', '"format" must be "bo3" or "bo5".');
  }
  const rawVariant = value['variant'];
  if (!isVariant(rawVariant)) {
    invalidPlan('variant', '"variant" must be "none", "team" or "global".');
  }
  const rawTeams = value['teams'];
  if (!isRecord(rawTeams)) {
    invalidPlan('teams', '"teams" must be an object with "ourTeam" and "opponentTeam".');
  }
  const ourTeam = parseTeam(rawTeams['ourTeam'], 'teams.ourTeam');
  const opponentTeam = parseTeam(rawTeams['opponentTeam'], 'teams.opponentTeam');
  const teams: PlanTeams = { ourTeam, opponentTeam };
  const rawPool = value['championPool'];
  if (!isStringArray(rawPool)) {
    invalidPlan('championPool', '"championPool" must be an array of champion ids.');
  }
  const championPool = [...rawPool];
  const rawSeed = value['seed'];
  if (typeof rawSeed !== 'number' || !Number.isFinite(rawSeed)) {
    invalidPlan('seed', '"seed" must be a finite number.');
  }
  const context: ValidationContext = {
    format: rawFormat,
    variant: rawVariant,
    teams,
    maxGames: SERIES_LIMITS[rawFormat].maxGames,
    seenNodeIds: new Set<string>(),
  };
  const root = parsePlanNode(value['root'], 'root', context, 1);
  const plan: SeriesPlan = {
    version: PLAN_VERSION,
    id,
    name,
    format: rawFormat,
    variant: rawVariant,
    teams,
    championPool,
    seed: rawSeed,
    root,
  };
  validatePlanTree(plan);
  return plan;
}

function replayActions(
  state: SeriesState,
  actions: readonly string[],
  path: string,
  label: string,
): SeriesState {
  let current = state;
  for (let index = 0; index < actions.length; index += 1) {
    const championId = actions[index];
    if (championId === undefined) {
      continue;
    }
    try {
      current = applyAction(current, championId);
    } catch (error) {
      if (error instanceof DraftRuleError) {
        invalidPlan(
          `${path}.draft`,
          `${label} action ${index + 1} ("${championId}") is illegal: ${error.message}`,
        );
      }
      throw error;
    }
  }
  return current;
}

function validateChild(
  parent: PlanNode,
  parentPath: string,
  parentState: SeriesState,
  child: PlanNode,
  outcome: PlanOutcome,
): void {
  const childPath = `${parentPath}.children.${outcome}`;
  let derivedState: SeriesState;
  try {
    derivedState = deriveChildState(parent, parentState, child, outcome);
  } catch (error) {
    if (error instanceof PlanError) {
      invalidPlan(childPath, error.message);
    }
    throw error;
  }
  const storedState = parseDraftState(child.draft, childPath);
  if (serializeSeries(derivedState) !== serializeSeries(storedState)) {
    invalidPlan(
      `${childPath}.draft`,
      `stored engine state does not match the state derived from game ${parent.gameNumber} "${outcome}" branch and the child actions.`,
    );
  }
  validateNodeChildren(child, childPath, derivedState);
}

function validateNodeChildren(node: PlanNode, path: string, state: SeriesState): void {
  if (node.children.win !== undefined) {
    validateChild(node, path, state, node.children.win, 'win');
  }
  if (node.children.lose !== undefined) {
    validateChild(node, path, state, node.children.lose, 'lose');
  }
}

function validatePlanTree(plan: SeriesPlan): void {
  const created = createPlan(
    plan.format,
    { ...plan.teams, championPool: plan.championPool },
    plan.variant,
    {
      seed: plan.seed,
      ourSide: plan.root.ourSide,
      firstSelection: plan.root.firstSelection,
      championPool: plan.championPool,
    },
  );
  const initialState = nodeEngineState(created.root);
  const storedRootState = parseDraftState(plan.root.draft, 'root');
  if (!sameStringArray(plan.championPool, storedRootState.championPool)) {
    invalidPlan(
      'championPool',
      '"championPool" must match the root engine state championPool.',
    );
  }
  const rootActions = currentGame(storedRootState).actions.map((action) => action.championId);
  const derivedRootState = replayActions(initialState, rootActions, 'root', 'Game 1');
  if (serializeSeries(derivedRootState) !== serializeSeries(storedRootState)) {
    invalidPlan(
      'root.draft',
      'stored engine state does not match the state derived from the plan initial conditions and game 1 actions.',
    );
  }
  validateNodeChildren(plan.root, 'root', derivedRootState);
}

export function serializePlan(plan: SeriesPlan): string {
  return JSON.stringify(plan);
}

export function deserializePlan(json: string): SeriesPlan {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new PlanError(
      'INVALID_PLAN',
      'Plan JSON could not be parsed. Check that the file contains valid JSON.',
    );
  }
  return parsePlanObject(raw);
}

export function exportPlan(plan: SeriesPlan): string {
  return JSON.stringify(plan, null, 2);
}

export function importPlan(json: string): SeriesPlan {
  return deserializePlan(json);
}
