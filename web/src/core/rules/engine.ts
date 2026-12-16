import { PRO_ORDER, SERIES_LIMITS, draftOrderFor } from './order.ts';
import type {
  DraftAction,
  DraftRuleErrorCode,
  FearlessVariant,
  GameState,
  LockedOutChampion,
  LockoutReason,
  PlayerComfort,
  PlayerRemainingPool,
  PoolWarning,
  SeriesConfig,
  SeriesEvent,
  SeriesFormat,
  SeriesScore,
  SeriesState,
  Side,
} from './types.ts';

export class DraftRuleError extends Error {
  readonly code: DraftRuleErrorCode;

  constructor(code: DraftRuleErrorCode, message: string) {
    super(message);
    this.name = 'DraftRuleError';
    this.code = code;
  }
}

function createEmptyGame(
  gameNumber: number,
  firstSelection: Side,
  blueTeam: string,
  redTeam: string,
): GameState {
  return {
    gameNumber,
    firstSelection,
    actions: [],
    winnerSide: null,
    finished: false,
    blueTeam,
    redTeam,
  };
}

function deduplicate(items: readonly string[]): readonly string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    if (!seen.has(item)) {
      seen.add(item);
      result.push(item);
    }
  }
  return result;
}

function resolveVariant(format: SeriesFormat, variant: FearlessVariant): FearlessVariant {
  return format === 'bo1' ? 'none' : variant;
}

function teamForSide(state: SeriesState, game: GameState, side: Side): string {
  const blueTeam = game.blueTeam ?? state.blueTeam;
  const redTeam = game.redTeam ?? state.redTeam;
  return side === 'blue' ? blueTeam : redTeam;
}

function findFinishedLockout(
  state: SeriesState,
  championId: string,
  restrictToTeam: string | null,
): LockoutReason | null {
  for (const game of state.games) {
    if (!game.finished) {
      continue;
    }
    for (const action of game.actions) {
      if (action.kind !== 'pick' || action.championId !== championId) {
        continue;
      }
      if (restrictToTeam !== null && action.teamId !== restrictToTeam) {
        continue;
      }
      return {
        gameNumber: game.gameNumber,
        teamSide: action.side,
        teamName: action.teamId,
      };
    }
  }
  return null;
}

export function createSeries(config: SeriesConfig): SeriesState {
  const initialFirstSelection: Side = config.firstSelection ?? 'blue';
  return {
    format: config.format,
    variant: resolveVariant(config.format, config.variant),
    blueTeam: config.blueTeam,
    redTeam: config.redTeam,
    initialFirstSelection,
    championPool: deduplicate(config.championPool),
    games: [createEmptyGame(1, initialFirstSelection, config.blueTeam, config.redTeam)],
    currentGameIndex: 0,
    seriesWinner: null,
    events: [],
    cursor: 0,
  };
}

export function currentGame(state: SeriesState): GameState {
  const game = state.games[state.currentGameIndex];
  if (game === undefined) {
    throw new DraftRuleError('INVALID_STATE', 'Series state has no active game at currentGameIndex.');
  }
  return game;
}

export function currentStep(state: SeriesState) {
  if (state.seriesWinner !== null) {
    return null;
  }
  const game = currentGame(state);
  if (game.finished) {
    return null;
  }
  const order = draftOrderFor(game.firstSelection);
  const step = order[game.actions.length];
  return step ?? null;
}

export function seriesScore(state: SeriesState): SeriesScore {
  let blue = 0;
  let red = 0;
  for (const game of state.games) {
    if (game.winnerSide === null) {
      continue;
    }
    const winnerTeam = teamForSide(state, game, game.winnerSide);
    if (winnerTeam === state.blueTeam) {
      blue += 1;
    } else {
      red += 1;
    }
  }
  return { blue, red };
}

export function isSeriesComplete(state: SeriesState): boolean {
  return state.seriesWinner !== null;
}

export function canFinishGame(state: SeriesState): boolean {
  if (state.seriesWinner !== null) {
    return false;
  }
  const game = currentGame(state);
  return !game.finished && game.actions.length === PRO_ORDER.length;
}

export function canChangeFirstSelection(state: SeriesState): boolean {
  if (state.seriesWinner !== null) {
    return false;
  }
  const game = currentGame(state);
  return !game.finished && game.actions.length === 0;
}

export function canUndo(state: SeriesState): boolean {
  return state.cursor > 0;
}

export function canRedo(state: SeriesState): boolean {
  return state.cursor < state.events.length;
}

export function lockoutReason(
  state: SeriesState,
  championId: string,
  forSide?: Side,
): LockoutReason | null {
  if (state.variant === 'none') {
    return null;
  }
  if (state.variant === 'global') {
    return findFinishedLockout(state, championId, null);
  }
  // 'team' variant: a team cannot pick a champion that team picked in an earlier game.
  const game = currentGame(state);
  if (forSide !== undefined) {
    return findFinishedLockout(state, championId, teamForSide(state, game, forSide));
  }
  const step = currentStep(state);
  if (step === null) {
    return null;
  }
  return findFinishedLockout(state, championId, teamForSide(state, game, step.side));
}

export function legalActions(state: SeriesState): readonly string[] {
  const step = currentStep(state);
  if (step === null) {
    return [];
  }
  const game = currentGame(state);
  const usedThisGame = new Set<string>(game.actions.map((action) => action.championId));
  const available = state.championPool.filter((championId) => !usedThisGame.has(championId));
  if (step.kind === 'ban') {
    return available;
  }
  return available.filter((championId) => lockoutReason(state, championId, step.side) === null);
}

function applySingleAction(state: SeriesState, championId: string): SeriesState {
  if (state.seriesWinner !== null) {
    throw new DraftRuleError('SERIES_COMPLETE', 'Cannot apply draft action after series is complete.');
  }
  const game = currentGame(state);
  const step = draftOrderFor(game.firstSelection)[game.actions.length];
  if (step === undefined || game.finished) {
    throw new DraftRuleError('GAME_COMPLETE', 'Current game draft already has all 20 actions.');
  }
  if (!state.championPool.includes(championId)) {
    throw new DraftRuleError('UNKNOWN_CHAMPION', `Champion "${championId}" is not in the champion pool.`);
  }
  if (game.actions.some((action) => action.championId === championId)) {
    throw new DraftRuleError(
      'ALREADY_USED_IN_GAME',
      `Champion "${championId}" was already picked or banned in game ${game.gameNumber}.`,
    );
  }
  if (step.kind === 'pick') {
    const lockout = lockoutReason(state, championId, step.side);
    if (lockout !== null) {
      throw new DraftRuleError(
        'LOCKED_OUT',
        `Champion "${championId}" is locked out (played in G${lockout.gameNumber} by ${lockout.teamName}).`,
      );
    }
  }

  const nextAction: DraftAction = {
    index: step.index,
    gameNumber: game.gameNumber,
    format: state.format,
    phase: step.phase,
    kind: step.kind,
    side: step.side,
    slot: step.slot,
    championId,
    teamId: teamForSide(state, game, step.side),
  };

  const updatedGame: GameState = {
    ...game,
    actions: [...game.actions, nextAction],
  };

  const updatedGames = state.games.map((g, idx) =>
    idx === state.currentGameIndex ? updatedGame : g,
  );

  return {
    ...state,
    games: updatedGames,
  };
}

function applySingleSetFirstSelection(state: SeriesState, firstSelection: Side): SeriesState {
  if (state.seriesWinner !== null) {
    throw new DraftRuleError(
      'SERIES_COMPLETE',
      'Cannot change first selection after series is complete.',
    );
  }
  const game = currentGame(state);
  if (game.finished || game.actions.length > 0) {
    throw new DraftRuleError(
      'FIRST_SELECTION_LOCKED',
      `First selection for game ${game.gameNumber} is locked after action 1.`,
    );
  }

  const updatedGame: GameState = {
    ...game,
    firstSelection,
  };

  const updatedGames = state.games.map((g, idx) =>
    idx === state.currentGameIndex ? updatedGame : g,
  );

  return {
    ...state,
    games: updatedGames,
  };
}

function applySingleSetGameSides(
  state: SeriesState,
  blueTeam: string,
  redTeam: string,
): SeriesState {
  if (state.seriesWinner !== null) {
    throw new DraftRuleError('SERIES_COMPLETE', 'Cannot change game sides after series is complete.');
  }
  const game = currentGame(state);
  if (game.finished || game.actions.length > 0) {
    throw new DraftRuleError(
      'INVALID_STATE',
      `Sides for game ${game.gameNumber} are locked after action 1.`,
    );
  }

  const updatedGame: GameState = {
    ...game,
    blueTeam,
    redTeam,
  };

  const updatedGames = state.games.map((g, idx) =>
    idx === state.currentGameIndex ? updatedGame : g,
  );

  return {
    ...state,
    games: updatedGames,
  };
}

function applySingleFinishGame(
  state: SeriesState,
  winnerSide: Side,
  nextFirstSelection?: Side,
  nextBlueTeam?: string,
  nextRedTeam?: string,
): SeriesState {
  if (state.seriesWinner !== null) {
    throw new DraftRuleError('SERIES_COMPLETE', 'Cannot finish game after series is complete.');
  }
  const game = currentGame(state);
  if (game.finished || game.actions.length !== PRO_ORDER.length) {
    throw new DraftRuleError(
      'GAME_INCOMPLETE',
      `Game ${game.gameNumber} needs ${PRO_ORDER.length} actions before finishing (has ${game.actions.length}).`,
    );
  }

  const finishedGame: GameState = {
    ...game,
    winnerSide,
    finished: true,
  };

  const updatedGames = state.games.map((g, idx) =>
    idx === state.currentGameIndex ? finishedGame : g,
  );

  const limits = SERIES_LIMITS[state.format];
  const score = seriesScore({ ...state, games: updatedGames });
  const winningTeam = teamForSide(state, game, winnerSide);
  const seriesWinnerSide: Side = winningTeam === state.blueTeam ? 'blue' : 'red';
  const winnerCount = seriesWinnerSide === 'blue' ? score.blue : score.red;

  if (winnerCount >= limits.winsToClinch || updatedGames.length >= limits.maxGames) {
    return {
      ...state,
      games: updatedGames,
      seriesWinner: seriesWinnerSide,
    };
  }

  const nextGame = createEmptyGame(
    game.gameNumber + 1,
    nextFirstSelection ?? game.firstSelection,
    nextBlueTeam ?? teamForSide(state, game, 'blue'),
    nextRedTeam ?? teamForSide(state, game, 'red'),
  );
  return {
    ...state,
    games: [...updatedGames, nextGame],
    currentGameIndex: state.currentGameIndex + 1,
    seriesWinner: null,
  };
}

function replayEvents(base: SeriesState, events: readonly SeriesEvent[], cursor: number): SeriesState {
  let state: SeriesState = {
    format: base.format,
    variant: base.variant,
    blueTeam: base.blueTeam,
    redTeam: base.redTeam,
    initialFirstSelection: base.initialFirstSelection,
    championPool: base.championPool,
    games: [createEmptyGame(1, base.initialFirstSelection, base.blueTeam, base.redTeam)],
    currentGameIndex: 0,
    seriesWinner: null,
    events,
    cursor,
  };

  for (let i = 0; i < cursor; i += 1) {
    const event = events[i];
    if (event === undefined) {
      throw new DraftRuleError('INVALID_STATE', `Missing history event at index ${i}.`);
    }
    if (event.type === 'action') {
      state = applySingleAction(state, event.championId);
    } else if (event.type === 'setFirstSelection') {
      state = applySingleSetFirstSelection(state, event.firstSelection);
    } else if (event.type === 'setGameSides') {
      state = applySingleSetGameSides(state, event.blueTeam, event.redTeam);
    } else {
      state = applySingleFinishGame(
        state,
        event.winnerSide,
        event.nextFirstSelection,
        event.nextBlueTeam,
        event.nextRedTeam,
      );
    }
  }

  return {
    ...state,
    events,
    cursor,
  };
}

export function applyAction(state: SeriesState, championId: string): SeriesState {
  const nextState = applySingleAction(state, championId);
  const nextEvents: readonly SeriesEvent[] = [
    ...state.events.slice(0, state.cursor),
    { type: 'action', championId },
  ];
  return {
    ...nextState,
    events: nextEvents,
    cursor: nextEvents.length,
  };
}

export function setGameFirstSelection(state: SeriesState, firstSelection: Side): SeriesState {
  const nextState = applySingleSetFirstSelection(state, firstSelection);
  if (currentGame(state).firstSelection === firstSelection) {
    return state;
  }
  const nextEvents: readonly SeriesEvent[] = [
    ...state.events.slice(0, state.cursor),
    { type: 'setFirstSelection', firstSelection },
  ];
  return {
    ...nextState,
    events: nextEvents,
    cursor: nextEvents.length,
  };
}

export interface GameSides {
  readonly blueTeam: string;
  readonly redTeam: string;
}

export function setGameSides(
  state: SeriesState,
  blueTeam: string,
  redTeam: string,
): SeriesState {
  const nextState = applySingleSetGameSides(state, blueTeam, redTeam);
  const game = currentGame(state);
  if (teamForSide(state, game, 'blue') === blueTeam && teamForSide(state, game, 'red') === redTeam) {
    return state;
  }
  const nextEvents: readonly SeriesEvent[] = [
    ...state.events.slice(0, state.cursor),
    { type: 'setGameSides', blueTeam, redTeam },
  ];
  return {
    ...nextState,
    events: nextEvents,
    cursor: nextEvents.length,
  };
}

export function swapGameSides(state: SeriesState): SeriesState {
  const game = currentGame(state);
  return setGameSides(state, teamForSide(state, game, 'red'), teamForSide(state, game, 'blue'));
}

export function swapSides(state: SeriesState): SeriesState {
  return swapGameSides(state);
}

export function finishGame(
  state: SeriesState,
  winnerSide: Side,
  nextFirstSelection?: Side,
  nextSides?: GameSides,
): SeriesState {
  const nextState = applySingleFinishGame(
    state,
    winnerSide,
    nextFirstSelection,
    nextSides?.blueTeam,
    nextSides?.redTeam,
  );
  const finishEvent: SeriesEvent = {
    type: 'finishGame',
    winnerSide,
    ...(nextFirstSelection !== undefined ? { nextFirstSelection } : {}),
    ...(nextSides !== undefined
      ? { nextBlueTeam: nextSides.blueTeam, nextRedTeam: nextSides.redTeam }
      : {}),
  };
  const nextEvents: readonly SeriesEvent[] = [...state.events.slice(0, state.cursor), finishEvent];
  return {
    ...nextState,
    events: nextEvents,
    cursor: nextEvents.length,
  };
}

export function undo(state: SeriesState): SeriesState {
  if (!canUndo(state)) {
    return state;
  }
  return replayEvents(state, state.events, state.cursor - 1);
}

export function redo(state: SeriesState): SeriesState {
  if (!canRedo(state)) {
    return state;
  }
  return replayEvents(state, state.events, state.cursor + 1);
}

export function remainingPool(
  state: SeriesState,
  playerHistory: readonly PlayerComfort[],
  side?: Side,
): readonly PlayerRemainingPool[] {
  return playerHistory.map((player) => {
    const uniqueChamps = deduplicate(player.champions);
    const targetSide = player.side ?? side;
    let teamId: string | null = null;
    if (state.variant === 'team') {
      if (player.teamId !== undefined) {
        teamId = player.teamId;
      } else if (targetSide !== undefined) {
        teamId = teamForSide(state, currentGame(state), targetSide);
      } else {
        throw new DraftRuleError(
          'INVALID_STATE',
          'Team variant remainingPool requires an explicit side or teamId.',
        );
      }
    }
    const remainingChampions: string[] = [];
    const lockedOutChampions: LockedOutChampion[] = [];

    for (const championId of uniqueChamps) {
      const reason =
        teamId !== null
          ? findFinishedLockout(state, championId, teamId)
          : lockoutReason(state, championId);
      if (reason !== null) {
        lockedOutChampions.push({ championId, reason });
      } else {
        remainingChampions.push(championId);
      }
    }

    return {
      playerId: player.playerId,
      name: player.name,
      role: player.role,
      totalComfort: uniqueChamps.length,
      remainingChampions,
      lockedOutChampions,
    };
  });
}

export function replaceChampionPool(
  state: SeriesState,
  championPool: readonly string[],
): SeriesState {
  const base: SeriesState = {
    ...state,
    championPool: deduplicate(championPool),
  };
  return replayEvents(base, state.events, state.cursor);
}

export function poolWarnings(
  state: SeriesState,
  playerHistory: readonly PlayerComfort[],
  minComfort = 3,
  side?: Side,
): readonly PoolWarning[] {
  const pools = remainingPool(state, playerHistory, side);
  const warnings: PoolWarning[] = [];
  for (const pool of pools) {
    if (pool.remainingChampions.length < minComfort) {
      warnings.push({
        playerId: pool.playerId,
        name: pool.name,
        role: pool.role,
        remainingCount: pool.remainingChampions.length,
        minComfort,
        remainingChampions: pool.remainingChampions,
      });
    }
  }
  return warnings;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSide(value: unknown): value is Side {
  return value === 'blue' || value === 'red';
}

function isFormat(value: unknown): value is SeriesFormat {
  return value === 'bo1' || value === 'bo3' || value === 'bo5';
}

function isVariant(value: unknown): value is FearlessVariant {
  return value === 'none' || value === 'team' || value === 'global';
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function parseEvents(value: unknown): readonly SeriesEvent[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const parsed: SeriesEvent[] = [];
  for (const item of value) {
    if (!isRecord(item)) {
      return null;
    }
    const eventType = item['type'];
    if (eventType === 'action' && typeof item['championId'] === 'string') {
      parsed.push({ type: 'action', championId: item['championId'] });
    } else if (eventType === 'setFirstSelection' && isSide(item['firstSelection'])) {
      parsed.push({ type: 'setFirstSelection', firstSelection: item['firstSelection'] });
    } else if (
      eventType === 'setGameSides' &&
      typeof item['blueTeam'] === 'string' &&
      typeof item['redTeam'] === 'string'
    ) {
      parsed.push({
        type: 'setGameSides',
        blueTeam: item['blueTeam'],
        redTeam: item['redTeam'],
      });
    } else if (eventType === 'finishGame' && isSide(item['winnerSide'])) {
      const nextFs = item['nextFirstSelection'];
      if (nextFs !== undefined && !isSide(nextFs)) {
        return null;
      }
      const nextBlueTeam = item['nextBlueTeam'];
      const nextRedTeam = item['nextRedTeam'];
      if (nextBlueTeam === undefined && nextRedTeam === undefined) {
        parsed.push({
          type: 'finishGame',
          winnerSide: item['winnerSide'],
          ...(nextFs !== undefined ? { nextFirstSelection: nextFs } : {}),
        });
      } else if (typeof nextBlueTeam === 'string' && typeof nextRedTeam === 'string') {
        parsed.push({
          type: 'finishGame',
          winnerSide: item['winnerSide'],
          ...(nextFs !== undefined ? { nextFirstSelection: nextFs } : {}),
          nextBlueTeam,
          nextRedTeam,
        });
      } else {
        return null;
      }
    } else {
      return null;
    }
  }
  return parsed;
}

export function serializeSeries(state: SeriesState): string {
  return JSON.stringify(state);
}

export function deserializeSeries(json: string): SeriesState {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new DraftRuleError('INVALID_STATE', 'Series JSON could not be parsed.');
  }
  if (!isRecord(raw)) {
    throw new DraftRuleError('INVALID_STATE', 'Series JSON root must be an object.');
  }

  const format = raw['format'];
  const variant = raw['variant'];
  const blueTeam = raw['blueTeam'];
  const redTeam = raw['redTeam'];
  const rawInitialFirstSelection = raw['initialFirstSelection'];
  const championPool = raw['championPool'];
  const cursor = raw['cursor'];
  const events = parseEvents(raw['events']);

  if (
    !isFormat(format) ||
    !isVariant(variant) ||
    typeof blueTeam !== 'string' ||
    typeof redTeam !== 'string' ||
    (rawInitialFirstSelection !== undefined && !isSide(rawInitialFirstSelection)) ||
    !isStringArray(championPool) ||
    events === null ||
    typeof cursor !== 'number' ||
    !Number.isInteger(cursor) ||
    cursor < 0 ||
    cursor > events.length
  ) {
    throw new DraftRuleError('INVALID_STATE', 'Series JSON is missing required fields or has invalid types.');
  }

  const base = createSeries({
    format,
    variant,
    blueTeam,
    redTeam,
    championPool,
    firstSelection: rawInitialFirstSelection ?? 'blue',
  });

  return replayEvents(base, events, cursor);
}
