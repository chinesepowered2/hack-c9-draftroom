import type {Side} from '../rules';

export type CanonicalRole = 'top' | 'jungle' | 'mid' | 'bot' | 'support';

export const CANONICAL_ROLES: readonly CanonicalRole[] = [
    'top',
    'jungle',
    'mid',
    'bot',
    'support',
];

export interface ModelMember {
    readonly coef: readonly number[];
    readonly intercept: number;
    readonly calA: number;
    readonly calB: number;
}

export interface ModelScaler {
    readonly mu: readonly number[];
    readonly sigma: readonly number[];
}

export interface ModelConstants {
    readonly eloStart: number;
    readonly eloK: number;
    readonly eloHalfLifeDays: number;
    readonly champStrengthK: number;
    readonly champPatchMinGames: number;
    readonly comfortHalfLifeDays: number;
    readonly comfortK: number;
    readonly comfortTopN: number;
    readonly matchupK: number;
    readonly matchupMinGames: number;
    readonly sigmoidClip: number;
}

export interface CalibrationBin {
    readonly binLow: number;
    readonly binHigh: number;
    readonly count: number;
    readonly meanPredicted: number;
    readonly empiricalRate: number;
}

export interface MetricsSplit {
    readonly n: number;
    readonly accuracy: number;
    readonly logLoss: number;
    readonly brier: number;
    readonly ece: number;
    readonly calibrationSlope: number;
    readonly meanBandWidth?: number;
    readonly calibrationBins?: readonly CalibrationBin[];
}

export interface HoldoutWindow {
    readonly trainGames: number;
    readonly innerTrainGames?: number;
    readonly innerValGames?: number;
    readonly holdoutGames: number;
    readonly trainStartDate: string;
    readonly trainEndDate: string;
    readonly holdoutStartDate: string;
    readonly holdoutEndDate: string;
}

export interface WinModelArtifact {
    readonly specVersion: string;
    readonly trainedAt: string;
    readonly selectedC: number;
    readonly ensembleSize: number;
    readonly featureNames: readonly string[];
    readonly engageTags: readonly string[];
    readonly constants: ModelConstants;
    readonly scaler: ModelScaler;
    readonly members: readonly ModelMember[];
    readonly holdoutWindow: HoldoutWindow;
    readonly metrics: {
        readonly fullDraft: MetricsSplit;
        readonly prefix5: MetricsSplit;
        readonly eloBaseline: MetricsSplit;
    };
}

export interface TeamEloEntry {
    readonly elo: number;
    readonly games: number;
    readonly lastPlayed: string;
}

export type EloDataset = Readonly<Record<string, TeamEloEntry>>;

export type GamesWinsPair = readonly [games: number, wins: number];

export interface ChampStrengthDataset {
    readonly minPatchGames: number;
    readonly shrinkageK: number;
    readonly byPatch: Readonly<Record<string, Readonly<Record<string, GamesWinsPair>>>>;
    readonly bySeason: Readonly<Record<string, Readonly<Record<string, GamesWinsPair>>>>;
    readonly overall: Readonly<Record<string, GamesWinsPair>>;
}

export interface MatchupsDataset {
    readonly minGames: number;
    readonly shrinkageK: number;
    readonly byRole: Readonly<Record<CanonicalRole, Readonly<Record<string, GamesWinsPair>>>>;
}

export interface ChampionMeta {
    readonly id: string;
    readonly tags: readonly string[];
    readonly partype: string;
}

export interface PlayerComfortEntry {
    readonly rwGames: number;
    readonly rwWins: number;
}

export interface RosterPlayer {
    readonly playerId: string;
    readonly role: CanonicalRole;
}

export interface WinModelDatasets {
    readonly model: WinModelArtifact | null;
    readonly elo: EloDataset;
    readonly champStrength: ChampStrengthDataset;
    readonly matchups: MatchupsDataset;
    readonly championsById: ReadonlyMap<string, ChampionMeta>;
    readonly playerComfort: ReadonlyMap<string, ReadonlyMap<string, PlayerComfortEntry>>;
    readonly flexPrimaryRole?: ReadonlyMap<string, CanonicalRole>;
    readonly teamRosters?: ReadonlyMap<string, readonly RosterPlayer[]>;
    readonly teamNameToId?: ReadonlyMap<string, string>;
}

export interface DraftPickInput {
    readonly championId: string;
    readonly playerId?: string;
    readonly role?: CanonicalRole;
}

export interface WinFeatureInput {
    readonly blueTeamId: string;
    readonly redTeamId: string;
    readonly gameNumber: number;
    readonly firstSelectionSide: Side;
    readonly patch: string;
    readonly bluePicks: readonly DraftPickInput[];
    readonly redPicks: readonly DraftPickInput[];
    readonly bans: readonly string[];
    readonly lockedOutChampions: readonly string[];
    readonly blueRoster?: readonly string[];
    readonly redRoster?: readonly string[];
}

export interface WinPrediction {
    readonly p: number;
    readonly lo: number;
    readonly hi: number;
}

export interface WinBarReading {
    readonly p: number;
    readonly lo: number;
    readonly hi: number;
    readonly delta: number | null;
    readonly lastActionChampionId: string | null;
    readonly available: boolean;
}

export interface WinModelDiagnostic {
    readonly file: string;
    readonly reason: string;
}

export interface LoadedWinModelArtifacts {
    readonly model: WinModelArtifact | null;
    readonly elo: EloDataset;
    readonly champStrength: ChampStrengthDataset;
    readonly matchups: MatchupsDataset;
    readonly diagnostics: readonly WinModelDiagnostic[];
}
