import type { ConfidenceInterval, DataRole, GameNoBucket } from '../data.ts';
import type { FearlessVariant, Role, Side } from '../rules';

export type SideFilter = 'all' | Side;
export type BucketFilter = 'all' | GameNoBucket;
export type RecencyTier = 'high' | 'medium' | 'low' | 'none';
export type ShiftMetricKind = 'picks' | 'bans' | 'combined';

export interface ScoutFilters {
  readonly teamId: string;
  readonly referenceTeamId: string;
  readonly isSelfScout: boolean;
  readonly patchWindow: string;
  readonly event: string;
  readonly side: SideFilter;
  readonly bucket: BucketFilter;
  readonly variant: FearlessVariant;
  readonly minComfort: number;
}

export interface PatchWindowOption {
  readonly id: string;
  readonly label: string;
  readonly teamGames: number;
  readonly minDate: string;
  readonly maxDate: string;
}

export interface ScoutFilterOptions {
  readonly patchWindows: readonly PatchWindowOption[];
  readonly events: readonly string[];
  readonly defaultPatchWindow: string;
  readonly defaultEvent: string;
}

export interface ChampionMeta {
  readonly id: string;
  readonly name: string;
  readonly ddKey: string;
  readonly primaryRole?: Role;
}

export interface RecencyMeta {
  readonly rwTotal: number;
  readonly avgWeight: number;
  readonly tier: RecencyTier;
  readonly label: string;
  readonly scopeNote?: string;
}

export interface BanHeatRow {
  readonly champion: ChampionMeta;
  readonly side: SideFilter;
  readonly bans: number;
  readonly n: number;
  readonly rawShare: number;
  readonly weightedShare: number;
  readonly ci: ConfidenceInterval;
  readonly rwBans: number;
  readonly recency: RecencyMeta;
  readonly lowSample: boolean;
  readonly blueBans: number;
  readonly blueN: number;
  readonly redBans: number;
  readonly redN: number;
  readonly firstBanCount: number;
  readonly firstSelectionBanCount: number;
  readonly phase2TargetHits: number;
}

export interface FirstBanOpenerRow {
  readonly champion: ChampionMeta;
  readonly side: Side;
  readonly count: number;
  readonly n: number;
  readonly share: number;
  readonly ci: ConfidenceInterval;
  readonly firstSelectionCount: number;
  readonly recency: RecencyMeta;
  readonly lowSample: boolean;
}

export interface Phase2BanRow {
  readonly champion: ChampionMeta;
  readonly hits: number;
  readonly n: number;
  readonly share: number;
  readonly ci: ConfidenceInterval;
  readonly targetedPlayers: readonly string[];
  readonly targetedRoles: readonly Role[];
  readonly recency: RecencyMeta;
  readonly lowSample: boolean;
}

export interface TargetBanChampionEntry {
  readonly champion: ChampionMeta;
  readonly hits: number;
  readonly n: number;
  readonly share: number;
}

export interface TargetBanPlayerRow {
  readonly targetPlayerId: string;
  readonly targetPlayerName: string;
  readonly targetRole: Role;
  readonly targetTeamId: string;
  readonly targetTeamName: string;
  readonly isReferenceTeam: boolean;
  readonly hits: number;
  readonly n: number;
  readonly hitRate: number;
  readonly ci: ConfidenceInterval;
  readonly recency: RecencyMeta;
  readonly lowSample: boolean;
  readonly summarySentence: string;
  readonly champions: readonly TargetBanChampionEntry[];
}

export interface BanPatternsViewModel {
  readonly totalGames: number;
  readonly blueGames: number;
  readonly redGames: number;
  readonly lowSample: boolean;
  readonly heatAll: readonly BanHeatRow[];
  readonly heatBlue: readonly BanHeatRow[];
  readonly heatRed: readonly BanHeatRow[];
  readonly firstBanBlue: readonly FirstBanOpenerRow[];
  readonly firstBanRed: readonly FirstBanOpenerRow[];
  readonly phase2Bans: readonly Phase2BanRow[];
  readonly targetPlayers: readonly TargetBanPlayerRow[];
  readonly referenceCallouts: readonly TargetBanPlayerRow[];
  readonly totalPhase2BansN: number;
}

export interface FirstPickEntry {
  readonly champion: ChampionMeta;
  readonly side: Side;
  readonly kind: 'first_pick' | 'first_ban';
  readonly count: number;
  readonly n: number;
  readonly share: number;
  readonly ci: ConfidenceInterval;
  readonly firstSelectionCount: number;
  readonly recency: RecencyMeta;
  readonly lowSample: boolean;
}

export interface FirstPickSideGroup {
  readonly side: Side;
  readonly teamSideGames: number;
  readonly lowSample: boolean;
  readonly firstPicks: readonly FirstPickEntry[];
  readonly firstBans: readonly FirstPickEntry[];
}

export interface FirstPickViewModel {
  readonly blue: FirstPickSideGroup;
  readonly red: FirstPickSideGroup;
  readonly scopeNote: string;
}

export interface PlayerChampionPoolRow {
  readonly champion: ChampionMeta;
  readonly games: number;
  readonly n: number;
  readonly wins: number;
  readonly winRate: number;
  readonly winRateCi: ConfidenceInterval;
  readonly rwGames: number;
  readonly rwWins: number;
  readonly recency: RecencyMeta;
  readonly comfortScore: number;
  readonly shareOfPlayerGames: number;
  readonly lowSample: boolean;
}

export interface PlayerPoolGroup {
  readonly playerId: string;
  readonly name: string;
  readonly role: DataRole;
  readonly isStarter: boolean;
  readonly games: number;
  readonly n: number;
  readonly wins: number;
  readonly winRate: number;
  readonly winRateCi: ConfidenceInterval;
  readonly rwGames: number;
  readonly recency: RecencyMeta;
  readonly uniqueChampions: number;
  readonly comfortCount: number;
  readonly lowSample: boolean;
  readonly champions: readonly PlayerChampionPoolRow[];
}

export interface PlayerPoolsViewModel {
  readonly totalTeamPlayerGames: number;
  readonly players: readonly PlayerPoolGroup[];
  readonly starters: readonly PlayerPoolGroup[];
  readonly roleGroups: readonly {
    readonly role: DataRole;
    readonly players: readonly PlayerPoolGroup[];
  }[];
  readonly scopeNote: string;
}

export interface FlexRoleDistribution {
  readonly role: Role;
  readonly games: number;
  readonly n: number;
  readonly wins: number;
  readonly winRate: number;
  readonly share: number;
  readonly lowSample: boolean;
}

export interface FlexPickRow {
  readonly champion: ChampionMeta;
  readonly totalGames: number;
  readonly n: number;
  readonly teamPicks: number;
  readonly teamN: number;
  readonly playedByTeam: boolean;
  readonly secondaryShare: number;
  readonly roles: readonly FlexRoleDistribution[];
  readonly summarySentence: string;
  readonly recency: RecencyMeta;
  readonly lowSample: boolean;
}

export interface FlexPicksViewModel {
  readonly teamFlex: readonly FlexPickRow[];
  readonly allProFlex: readonly FlexPickRow[];
  readonly totalMultiRoleCount: number;
}

export interface FearlessMoverRow {
  readonly champion: ChampionMeta;
  readonly g1Picks: number;
  readonly g1Bans: number;
  readonly g1N: number;
  readonly g1PickRate: number;
  readonly g1BanRate: number;
  readonly g1RwPickShare: number;
  readonly g1RwBanShare: number;
  readonly g2Picks: number;
  readonly g2Bans: number;
  readonly g2N: number;
  readonly g2PickRate: number;
  readonly g2BanRate: number;
  readonly g3Picks: number;
  readonly g3Bans: number;
  readonly g3N: number;
  readonly g3PickRate: number;
  readonly g3BanRate: number;
  readonly g3RwPickShare: number;
  readonly g3RwBanShare: number;
  readonly pickRateDelta: number;
  readonly weightedPickShareDelta: number;
  readonly banRateDelta: number;
  readonly weightedBanShareDelta: number;
  readonly combinedDelta: number;
  readonly recency: RecencyMeta;
  readonly lowSample: boolean;
}

export interface SeriesDepthPoint {
  readonly gameNumber: number;
  readonly label: string;
  readonly remainingCount: number;
  readonly totalComfort: number;
  readonly newlyLockedChampions: readonly string[];
  readonly cumulativeLockedChampions: readonly string[];
  readonly belowWarning: boolean;
}

export interface PlayerDepthCurve {
  readonly playerId: string;
  readonly name: string;
  readonly role: Role;
  readonly totalGamesN: number;
  readonly historicalUniqueChamps: number;
  readonly historicalG3PlusGames: number;
  readonly historicalG3PlusChamps: number;
  readonly initialComfort: number;
  readonly lowSample: boolean;
  readonly points: readonly SeriesDepthPoint[];
}

export interface FearlessShiftViewModel {
  readonly g1N: number;
  readonly g2N: number;
  readonly g3PlusN: number;
  readonly lowSampleG1: boolean;
  readonly lowSampleG2: boolean;
  readonly lowSampleG3Plus: boolean;
  readonly moversByPick: readonly FearlessMoverRow[];
  readonly moversByBan: readonly FearlessMoverRow[];
  readonly moversByCombined: readonly FearlessMoverRow[];
  readonly depthCurves: readonly PlayerDepthCurve[];
  readonly variant: FearlessVariant;
  readonly minComfort: number;
  readonly opposingReferenceName: string;
  readonly avgRemainingByGame: readonly {
    readonly gameNumber: number;
    readonly label: string;
    readonly avgRemaining: number;
    readonly playersN: number;
  }[];
}

export interface RepeatedHabitCardItem {
  readonly champion: ChampionMeta;
  readonly habitLabel: string;
  readonly contextLabel: string;
  readonly side: SideFilter;
  readonly count: number;
  readonly n: number;
  readonly share: number;
  readonly ci: ConfidenceInterval;
  readonly recency: RecencyMeta;
  readonly lowSample: boolean;
}

export interface JudgeSummaryViewModel {
  readonly repeatsMost: readonly RepeatedHabitCardItem[];
  readonly repeatsScopeNote: string;
  readonly shiftSentence: string;
  readonly shiftHeadlineMetrics: {
    readonly g1N: number;
    readonly g3PlusN: number;
    readonly topRiserLabel: string | null;
    readonly topDropperLabel: string | null;
    readonly shallowestRoleG4Label: string | null;
    readonly avgComfortLeftG4: number;
    readonly startersN: number;
  };
}

export interface ScoutViewModel {
  readonly teamId: string;
  readonly teamName: string;
  readonly referenceTeamId: string;
  readonly referenceTeamName: string;
  readonly isSelfScout: boolean;
  readonly teamTotalGames: number;
  readonly teamTotalWins: number;
  readonly teamLeagues: readonly string[];
  readonly latestPatch: string;
  readonly ddVersion: string;
  readonly filters: ScoutFilters;
  readonly filterOptions: ScoutFilterOptions;
  readonly filteredGamesN: number;
  readonly filteredLowSample: boolean;
  readonly judgeSummary: JudgeSummaryViewModel;
  readonly banPatterns: BanPatternsViewModel;
  readonly firstPick: FirstPickViewModel;
  readonly playerPools: PlayerPoolsViewModel;
  readonly flexPicks: FlexPicksViewModel;
  readonly fearlessShift: FearlessShiftViewModel;
}
