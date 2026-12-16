import type { PlanNode, PlanOutcome, SeriesPlan } from '../../core/planner';
import type { GameState, SeriesState } from '../../core/rules';

export interface PathEntry {
  readonly node: PlanNode;
  readonly outcome: PlanOutcome | null;
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}

export function pathToNode(root: PlanNode, nodeId: string): readonly PathEntry[] {
  function walk(node: PlanNode, outcome: PlanOutcome | null): PathEntry[] | null {
    if (node.id === nodeId) {
      return [{ node, outcome }];
    }
    if (node.children.win !== undefined) {
      const winPath = walk(node.children.win, 'win');
      if (winPath !== null) {
        return [{ node, outcome }, ...winPath];
      }
    }
    if (node.children.lose !== undefined) {
      const losePath = walk(node.children.lose, 'lose');
      if (losePath !== null) {
        return [{ node, outcome }, ...losePath];
      }
    }
    return null;
  }
  return walk(root, null) ?? [];
}

export function teamNamesById(plan: SeriesPlan): ReadonlyMap<string, string> {
  return new Map<string, string>([
    [plan.teams.ourTeam.id, plan.teams.ourTeam.name],
    [plan.teams.opponentTeam.id, plan.teams.opponentTeam.name],
  ]);
}

export function mapSeriesTeamNames(
  series: SeriesState,
  namesById: ReadonlyMap<string, string>,
): SeriesState {
  function mapTeam(teamId: string): string {
    return namesById.get(teamId) ?? teamId;
  }

  const games: readonly GameState[] = series.games.map((game) => ({
    ...game,
    ...(game.blueTeam !== undefined ? { blueTeam: mapTeam(game.blueTeam) } : {}),
    ...(game.redTeam !== undefined ? { redTeam: mapTeam(game.redTeam) } : {}),
    actions: game.actions.map((action) => ({
      ...action,
      teamId: mapTeam(action.teamId),
    })),
  }));

  return {
    ...series,
    blueTeam: mapTeam(series.blueTeam),
    redTeam: mapTeam(series.redTeam),
    games,
  };
}

export function sanitizeFileStem(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned === '' ? 'series-plan' : cleaned;
}

export function formatFormatLabel(format: SeriesPlan['format']): string {
  return format === 'bo3' ? 'Bo3' : 'Bo5';
}

export function formatSideLabel(side: SeriesPlan['root']['ourSide']): string {
  return side === 'blue' ? 'Blue side' : 'Red side';
}
