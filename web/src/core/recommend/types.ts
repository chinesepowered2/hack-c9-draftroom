import type { DraftRoomData } from '../data.ts';
import type { ActionKind, PlayerComfort, SeriesState, Side } from '../rules';
import type { MatchupsDataset, WinPrediction } from '../winmodel';

export const LOW_SAMPLE_N = 5;
export const THINNESS_REF = 4.0;

export type PredictFn = (state: SeriesState) => WinPrediction | null;

export interface RecommendWeights {
  readonly opponentPriorityBan: number;
  readonly opponentPriorityPick: number;
  readonly comfortHitBan: number;
  readonly comfortHitPick: number;
  readonly denial: number;
  readonly winDeltaPick: number;
  readonly counterRiskPick: number;
  readonly ourComfortPick: number;
  readonly flexBonusPick: number;
}

export interface EvidenceEntry {
  readonly label: string;
  readonly value: number;
  readonly n: number;
  readonly detail: string;
  readonly lowSample: boolean;
}

export interface Recommendation {
  readonly championId: string;
  readonly championName: string;
  readonly kind: ActionKind;
  readonly score: number;
  readonly evidence: readonly EvidenceEntry[];
}

export interface RecommendInput {
  readonly state: SeriesState;
  readonly data: DraftRoomData;
  readonly predictFn: PredictFn | null;
  readonly ourTeamId: string;
  readonly weights: RecommendWeights;
  readonly matchups?: MatchupsDataset | null;
  readonly ourPlayers?: readonly PlayerComfort[] | null;
  readonly opponentPlayers?: readonly PlayerComfort[] | null;
  readonly patchWindow?: string;
}

export interface RecommendResult {
  readonly stepIndex: number | null;
  readonly kind: ActionKind | null;
  readonly actorTeamId: string | null;
  readonly actorSide: Side | null;
  readonly isOurTurn: boolean;
  readonly recommendations: readonly Recommendation[];
}

export interface OpponentLikelyEntry {
  readonly championId: string;
  readonly championName: string;
  readonly score: number;
  readonly propensity: number;
  readonly comfortHit: number;
  readonly n: number;
  readonly lowSample: boolean;
  readonly detail: string;
}
