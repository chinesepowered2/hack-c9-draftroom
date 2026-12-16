export {recommendActions, opponentMostLikely} from './recommend.ts';
export {
  STANDARD_WEIGHTS,
  DENIAL_HEAVY_WEIGHTS,
  COMFORT_FIRST_WEIGHTS,
  WEIGHT_PRESETS,
} from './weights.ts';
export {LOW_SAMPLE_N, THINNESS_REF} from './types.ts';
export type {
  EvidenceEntry,
  OpponentLikelyEntry,
  PredictFn,
  RecommendInput,
  RecommendResult,
  Recommendation,
  RecommendWeights,
} from './types.ts';
