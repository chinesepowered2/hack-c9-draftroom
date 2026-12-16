export {
    CHAMP_PATCH_MIN_GAMES,
    CHAMP_STRENGTH_K,
    COMFORT_K,
    COMFORT_TOP_N,
    ELO_START,
    EMPTY_CHAMP_STRENGTH,
    EMPTY_MATCHUPS,
    ENGAGE_TAGS,
    FEATURE_NAMES,
    FEATURE_SPEC_VERSION,
    MATCHUP_K,
    MATCHUP_MIN_GAMES,
    apAdWeights,
    buildFeatures,
    champStrengthRate,
    lookupMatchupEdge,
    playerTopComfortChampions,
    shrunkRate,
    sideCompositionFeatures,
} from './features.ts';

export {DEFAULT_SIGMOID_CLIP, predict, quantileLinear, sigmoid} from './predict.ts';

export {
    buildDatasetsFromDraftRoomData,
    loadWinModelArtifacts,
    parseChampStrengthDataset,
    parseEloDataset,
    parseMatchupsDataset,
    parseWinModelArtifact,
    roleToCanonical,
} from './loader.ts';
export type {LoadWinModelOptions} from './loader.ts';

export {selectWinProbability, selectWinProbabilityForInput} from './selector.ts';
export type {WinSelectorContext} from './selector.ts';

export {CANONICAL_ROLES} from './types.ts';
export type {
    CalibrationBin,
    CanonicalRole,
    ChampStrengthDataset,
    ChampionMeta,
    DraftPickInput,
    EloDataset,
    GamesWinsPair,
    HoldoutWindow,
    LoadedWinModelArtifacts,
    MatchupsDataset,
    MetricsSplit,
    ModelConstants,
    ModelMember,
    ModelScaler,
    PlayerComfortEntry,
    RosterPlayer,
    TeamEloEntry,
    WinBarReading,
    WinFeatureInput,
    WinModelArtifact,
    WinModelDatasets,
    WinModelDiagnostic,
    WinPrediction,
} from './types.ts';
