import type {
  FearlessVariant,
  LockedOutChampion,
  PlayerComfort,
  PoolWarning,
  Role,
  Side,
} from '../rules';

export const PLAN_VERSION = 1;

export type PlanVersion = typeof PLAN_VERSION;

export type SeriesPlanFormat = 'bo3' | 'bo5';

export type PlanOutcome = 'win' | 'lose';

export interface PlanTeam {
  readonly id: string;
  readonly name: string;
}

export interface PlanTeams {
  readonly ourTeam: PlanTeam;
  readonly opponentTeam: PlanTeam;
}

export interface PlanTeamsInput extends PlanTeams {
  readonly championPool?: readonly string[];
}

export interface PlanChildren {
  readonly win?: PlanNode;
  readonly lose?: PlanNode;
}

export interface PlanNode {
  readonly id: string;
  readonly gameNumber: number;
  readonly ourSide: Side;
  readonly firstSelection: Side;
  readonly draft: string;
  readonly notes: string;
  readonly children: PlanChildren;
}

export interface SeriesPlan {
  readonly version: PlanVersion;
  readonly id: string;
  readonly name: string;
  readonly format: SeriesPlanFormat;
  readonly variant: FearlessVariant;
  readonly teams: PlanTeams;
  readonly championPool: readonly string[];
  readonly seed: number;
  readonly root: PlanNode;
}

export interface CreatePlanOptions {
  readonly championPool?: readonly string[];
  readonly seed?: number;
  readonly ourSide?: Side;
  readonly firstSelection?: Side;
  readonly name?: string;
  readonly id?: string;
}

export interface BranchOptions {
  readonly ourSide?: Side;
  readonly firstSelection?: Side;
}

export interface PlannerDatasets {
  readonly players: readonly PlayerComfort[];
}

export interface PlayerPoolProjection {
  readonly playerId: string;
  readonly name: string;
  readonly role: Role;
  readonly totalComfort: number;
  readonly remainingChampions: readonly string[];
  readonly lockedOutChampions: readonly LockedOutChampion[];
  readonly remainingCount: number;
  readonly warning: boolean;
  readonly minComfort: number;
}

export interface PoolsProjection {
  readonly nodeId: string;
  readonly gameNumber: number;
  readonly ourSide: Side;
  readonly minComfort: number;
  readonly players: readonly PlayerPoolProjection[];
  readonly warnings: readonly PoolWarning[];
}

export interface PlanStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
