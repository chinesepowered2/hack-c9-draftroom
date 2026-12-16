import type { RecommendWeights } from './types.ts';

export const STANDARD_WEIGHTS: RecommendWeights = {
  opponentPriorityBan: 1.0,
  opponentPriorityPick: 0.4,
  comfortHitBan: 1.2,
  comfortHitPick: 0.0,
  denial: 0.8,
  winDeltaPick: 2.0,
  counterRiskPick: 0.6,
  ourComfortPick: 1.0,
  flexBonusPick: 0.3,
};

export const DENIAL_HEAVY_WEIGHTS: RecommendWeights = {
  ...STANDARD_WEIGHTS,
  opponentPriorityBan: 1.2,
  comfortHitBan: 1.0,
  denial: 1.8,
};

export const COMFORT_FIRST_WEIGHTS: RecommendWeights = {
  ...STANDARD_WEIGHTS,
  opponentPriorityPick: 0.2,
  comfortHitBan: 1.4,
  ourComfortPick: 2.0,
  flexBonusPick: 0.6,
};

export const WEIGHT_PRESETS: Readonly<Record<string, RecommendWeights>> = {
  standard: STANDARD_WEIGHTS,
  'denial-heavy': DENIAL_HEAVY_WEIGHTS,
  'comfort-first': COMFORT_FIRST_WEIGHTS,
};
