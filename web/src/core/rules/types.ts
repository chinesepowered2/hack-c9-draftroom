export type Side = 'blue' | 'red';

export type ActionKind = 'ban' | 'pick';

export type DraftPhase = 'ban1' | 'pick1' | 'ban2' | 'pick2';

export type SeriesFormat = 'bo1' | 'bo3' | 'bo5';

export type FearlessVariant = 'none' | 'team' | 'global';

export type Role = 'top' | 'jgl' | 'mid' | 'bot' | 'sup';

export interface DraftStep {
  readonly index: number;
  readonly phase: DraftPhase;
  readonly kind: ActionKind;
  readonly side: Side;
  readonly slot: number;
}

export interface DraftAction {
  readonly index: number;
  readonly gameNumber: number;
  readonly format: SeriesFormat;
  readonly phase: DraftPhase;
  readonly kind: ActionKind;
  readonly side: Side;
  readonly slot: number;
  readonly championId: string;
  readonly teamId: string;
}

export interface GameState {
  readonly gameNumber: number;
  readonly firstSelection: Side;
  readonly actions: readonly DraftAction[];
  readonly winnerSide: Side | null;
  readonly finished: boolean;
  readonly blueTeam?: string;
  readonly redTeam?: string;
}

export interface SeriesConfig {
  readonly format: SeriesFormat;
  readonly variant: FearlessVariant;
  readonly blueTeam: string;
  readonly redTeam: string;
  readonly championPool: readonly string[];
  readonly firstSelection?: Side;
}

export type SeriesEvent =
  | { readonly type: 'action'; readonly championId: string }
  | {
      readonly type: 'finishGame';
      readonly winnerSide: Side;
      readonly nextFirstSelection?: Side;
      readonly nextBlueTeam?: string;
      readonly nextRedTeam?: string;
    }
  | { readonly type: 'setFirstSelection'; readonly firstSelection: Side }
  | { readonly type: 'setGameSides'; readonly blueTeam: string; readonly redTeam: string };

export interface SeriesState {
  readonly format: SeriesFormat;
  readonly variant: FearlessVariant;
  readonly blueTeam: string;
  readonly redTeam: string;
  readonly initialFirstSelection: Side;
  readonly championPool: readonly string[];
  readonly games: readonly GameState[];
  readonly currentGameIndex: number;
  readonly seriesWinner: Side | null;
  readonly events: readonly SeriesEvent[];
  readonly cursor: number;
}

export interface LockoutReason {
  readonly gameNumber: number;
  readonly teamSide: Side;
  readonly teamName: string;
}

export interface PlayerComfort {
  readonly playerId: string;
  readonly name: string;
  readonly role: Role;
  readonly champions: readonly string[];
  readonly side?: Side;
  readonly teamId?: string;
  readonly games?: number;
  readonly patchWindow?: string;
}

export interface LockedOutChampion {
  readonly championId: string;
  readonly reason: LockoutReason;
}

export interface PlayerRemainingPool {
  readonly playerId: string;
  readonly name: string;
  readonly role: Role;
  readonly totalComfort: number;
  readonly remainingChampions: readonly string[];
  readonly lockedOutChampions: readonly LockedOutChampion[];
}

export interface PoolWarning {
  readonly playerId: string;
  readonly name: string;
  readonly role: Role;
  readonly remainingCount: number;
  readonly minComfort: number;
  readonly remainingChampions: readonly string[];
}

export interface SeriesScore {
  readonly blue: number;
  readonly red: number;
}

export type DraftRuleErrorCode =
  | 'SERIES_COMPLETE'
  | 'GAME_COMPLETE'
  | 'GAME_INCOMPLETE'
  | 'FIRST_SELECTION_LOCKED'
  | 'UNKNOWN_CHAMPION'
  | 'ALREADY_USED_IN_GAME'
  | 'LOCKED_OUT'
  | 'INVALID_STATE';
