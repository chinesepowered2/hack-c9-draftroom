import { OUR_TEAM_ID } from '../../core/data.ts';
import type { DemoSeriesGame, DemoSeriesRecord } from '../../core/data.ts';
import {
  applyAction,
  createSeries,
  currentGame,
  finishGame,
  setGameFirstSelection,
} from '../../core/rules';
import type { SeriesFormat, SeriesState, Side } from '../../core/rules';

export interface ReplayPosition {
  readonly gameIndex: number;
  readonly actionCount: number;
}

export interface ReplayLockoutEntry {
  readonly championId: string;
  readonly championName: string;
  readonly gameNumber: number;
  readonly teamSide: Side;
  readonly teamId: string;
  readonly teamName: string;
}

function resolveReplayFormat(raw: string, gameCount: number): SeriesFormat {
  if (raw === 'bo1' || raw === 'bo3' || raw === 'bo5') {
    if (raw === 'bo1' && gameCount > 1) {
      return 'bo5';
    }
    if (raw === 'bo3' && gameCount > 3) {
      return 'bo5';
    }
    return raw;
  }
  return gameCount > 3 ? 'bo5' : gameCount > 1 ? 'bo3' : 'bo1';
}

export function canReplayPrev(pos: ReplayPosition): boolean {
  return pos.gameIndex > 0 || pos.actionCount > 0;
}

export function canReplayNext(series: DemoSeriesRecord, pos: ReplayPosition): boolean {
  const lastIndex = series.games.length - 1;
  if (lastIndex < 0) {
    return false;
  }
  if (pos.gameIndex < lastIndex) {
    return true;
  }
  const lastGame = series.games[lastIndex];
  return lastGame !== undefined && pos.actionCount < lastGame.actions.length;
}

export function stepReplayNext(
  series: DemoSeriesRecord,
  pos: ReplayPosition,
): ReplayPosition {
  const game = series.games[pos.gameIndex];
  if (game === undefined) {
    return pos;
  }
  if (pos.actionCount < game.actions.length) {
    return { gameIndex: pos.gameIndex, actionCount: pos.actionCount + 1 };
  }
  if (pos.gameIndex < series.games.length - 1) {
    return { gameIndex: pos.gameIndex + 1, actionCount: 0 };
  }
  return pos;
}

export function stepReplayPrev(
  series: DemoSeriesRecord,
  pos: ReplayPosition,
): ReplayPosition {
  if (pos.actionCount > 0) {
    return { gameIndex: pos.gameIndex, actionCount: pos.actionCount - 1 };
  }
  if (pos.gameIndex > 0) {
    const prevGame = series.games[pos.gameIndex - 1];
    return {
      gameIndex: pos.gameIndex - 1,
      actionCount: prevGame?.actions.length ?? 0,
    };
  }
  return pos;
}

export function formatReplayChipLabel(
  series: DemoSeriesRecord,
  gameNumber: number,
): string {
  const match = /^(.+?)\s*-\s*(.+?)\s+(\d{4})$/.exec(series.event.trim());
  if (match !== null) {
    const league = match[1]?.trim() ?? '';
    const split = match[2]?.trim() ?? '';
    const year = match[3]?.trim() ?? '';
    const stagePart = series.stage.trim() !== '' ? ` ${series.stage.trim()}` : '';
    return `REPLAY: ${league} ${split}${stagePart} ${year}, G${gameNumber}`;
  }
  const stagePart = series.stage.trim() !== '' ? ` ${series.stage.trim()}` : '';
  return `REPLAY: ${series.event.trim()}${stagePart}, G${gameNumber}`;
}

export function formatReplayOptionLabel(series: DemoSeriesRecord): string {
  const isTeam1C9 = series.team1Id === OUR_TEAM_ID;
  const isTeam2C9 = series.team2Id === OUR_TEAM_ID;
  const matchup = isTeam1C9
    ? `C9 Kia vs ${series.team2Name}`
    : isTeam2C9
      ? `C9 Kia vs ${series.team1Name}`
      : `${series.team1Name} vs ${series.team2Name}`;

  const match = /^.+?\s*-\s*(.+?)\s+\d{4}$/.exec(series.event.trim());
  const splitLabel = match?.[1]?.trim() ?? series.event.trim();
  const stagePart = series.stage.trim() !== '' ? ` ${series.stage.trim()}` : '';
  return `${matchup}, ${splitLabel}${stagePart}`;
}

export function getReplayGameOurSide(game: DemoSeriesGame): Side {
  return game.blueTeamId === OUR_TEAM_ID ? 'blue' : 'red';
}

export function collectReplayLockouts(
  series: DemoSeriesRecord,
  upToGameIndex: number,
): readonly ReplayLockoutEntry[] {
  const entries: ReplayLockoutEntry[] = [];
  const limit = Math.min(upToGameIndex, series.games.length);
  for (let i = 0; i < limit; i += 1) {
    const game = series.games[i];
    if (game === undefined) {
      continue;
    }
    for (const action of game.actions) {
      if (action.kind !== 'pick') {
        continue;
      }
      entries.push({
        championId: action.championId,
        championName: action.championName,
        gameNumber: game.gameNumber,
        teamSide: action.side,
        teamId: action.side === 'blue' ? game.blueTeamId : game.redTeamId,
        teamName: action.side === 'blue' ? game.blueTeamName : game.redTeamName,
      });
    }
  }
  return entries;
}

export function buildReplaySeriesState(
  demoSeries: DemoSeriesRecord,
  pos: ReplayPosition,
  championIds: readonly string[],
): SeriesState {
  const poolIds: string[] = [...championIds];
  for (const game of demoSeries.games) {
    for (const action of game.actions) {
      poolIds.push(action.championId);
    }
  }

  const clampedGameIdx = Math.max(0, Math.min(pos.gameIndex, demoSeries.games.length - 1));
  const targetGame = demoSeries.games[clampedGameIdx];
  const firstGame = demoSeries.games[0];

  let state = createSeries({
    format: resolveReplayFormat(demoSeries.format, demoSeries.games.length),
    variant: 'global',
    blueTeam: targetGame?.blueTeamName ?? demoSeries.team1Name,
    redTeam: targetGame?.redTeamName ?? demoSeries.team2Name,
    championPool: poolIds,
    firstSelection: firstGame?.firstSelectionSide ?? 'blue',
  });

  if (targetGame === undefined) {
    return state;
  }

  for (let g = 0; g < clampedGameIdx; g += 1) {
    const game = demoSeries.games[g];
    if (game === undefined) {
      continue;
    }
    if (currentGame(state).firstSelection !== game.firstSelectionSide) {
      state = setGameFirstSelection(state, game.firstSelectionSide);
    }
    for (const action of game.actions) {
      state = applyAction(state, action.championId);
    }
    const nextGame = demoSeries.games[g + 1];
    // Alternate internal winner sides when advancing prior replay games so a 3-game streak
    // with per-game side swaps never prematurely clinches the lockout-tracking SeriesState.
    const placeholderWinner: Side = g % 2 === 0 ? 'blue' : 'red';
    state = finishGame(
      state,
      placeholderWinner,
      nextGame?.firstSelectionSide ?? game.firstSelectionSide,
    );
  }

  if (currentGame(state).firstSelection !== targetGame.firstSelectionSide) {
    state = setGameFirstSelection(state, targetGame.firstSelectionSide);
  }

  const clampedActions = Math.max(0, Math.min(pos.actionCount, targetGame.actions.length));
  for (let i = 0; i < clampedActions; i += 1) {
    const action = targetGame.actions[i];
    if (action !== undefined) {
      state = applyAction(state, action.championId);
    }
  }

  return state;
}
