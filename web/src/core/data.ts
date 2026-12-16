import {ROLE_ORDER} from './rules';
import type {ActionKind, FearlessVariant, PlayerComfort, Role, Side} from './rules';

export type DataSource = 'live' | 'fixture';

export type PipelineRole = 'top' | 'jungle' | 'mid' | 'bot' | 'support';

export type DataRole = Role | 'unassigned';

export type GameNoBucket = '1' | '2' | '3+';

export type FirstPickActionKind = 'first_pick' | 'first_ban';

export type ConfidenceInterval = readonly [low: number, high: number];

export const OUR_TEAM_ID = '47351';
export const OUR_TEAM_NAME = 'Cloud9 Kia';
export const DEFAULT_OPPONENT_ID = '54198';
export const DEFAULT_DD_VERSION = '16.24.1';

export const PIPELINE_ROLE_MAP: Readonly<Record<PipelineRole, Role>> = {
    top: 'top',
    jungle: 'jgl',
    mid: 'mid',
    bot: 'bot',
    support: 'sup',
};

export function mapPipelineRole(raw: unknown): DataRole | null {
    switch (raw) {
        case 'top':
            return PIPELINE_ROLE_MAP.top;
        case 'jungle':
            return PIPELINE_ROLE_MAP.jungle;
        case 'mid':
            return PIPELINE_ROLE_MAP.mid;
        case 'bot':
            return PIPELINE_ROLE_MAP.bot;
        case 'support':
            return PIPELINE_ROLE_MAP.support;
        case 'unassigned':
            return 'unassigned';
        default:
            return null;
    }
}

export interface DataDiagnostic {
    readonly file: string;
    readonly reason: string;
}

export interface LeagueYearCoverage {
    readonly league: string;
    readonly year: number;
    readonly series: number;
    readonly games: number;
}

export interface ManifestCoverage {
    readonly byLeagueYear: readonly LeagueYearCoverage[];
    readonly champions: number;
    readonly games: number;
    readonly players: number;
    readonly series: number;
    readonly teams: number;
}

export interface FearlessFinding {
    readonly league: string;
    readonly year: number;
    readonly seriesN: number;
    readonly sameTeamReusePicks: number;
    readonly oppTeamReusePicks: number;
    readonly totalLatePicks: number;
    readonly variant: FearlessVariant;
}

export interface PatchWindowMeta {
    readonly id: string;
    readonly games: number;
    readonly minDate: string;
    readonly maxDate: string;
    readonly patches: readonly string[];
}

export interface DataManifest {
    readonly coverage: ManifestCoverage;
    readonly ddVersion: string;
    readonly demoSeriesId: string;
    readonly fearlessFindings: readonly FearlessFinding[];
    readonly fileSizes: Readonly<Record<string, number>>;
    readonly generatedAt: string;
    readonly lcs2026FearlessVariant: FearlessVariant;
    readonly patchWindows: readonly PatchWindowMeta[];
    readonly pruned: boolean;
    readonly prunedRows: number;
    readonly rulesFindings: Readonly<Record<string, string>>;
}

export interface TeamRecord {
    readonly id: string;
    readonly name: string;
    readonly games: number;
    readonly wins: number;
    readonly latestPatch: string;
    readonly leagues: readonly string[];
}

export interface PlayerRecord {
    readonly id: string;
    readonly name: string;
    readonly teamId: string;
    readonly primaryRole: DataRole;
    readonly games: number;
    readonly wins: number;
}

export interface ChampionRecord {
    readonly id: string;
    readonly name: string;
    readonly ddKey: string;
    readonly partype: string;
    readonly resource: string;
    readonly tags: readonly string[];
}

export const TEAM_CHAMP_COLUMNS: readonly string[] = [
    'teamId',
    'championId',
    'patch',
    'patchWindow',
    'side',
    'bucket',
    'picks',
    'bans',
    'wins',
    'games',
    'rwPicks',
    'rwBans',
    'rwWins',
    'rwGames',
];

export type TeamChampRowTuple = readonly [
    teamId: string,
    championId: string,
    patch: string,
    patchWindow: string,
    side: Side,
    bucket: GameNoBucket,
    picks: number,
    bans: number,
    wins: number,
    games: number,
    rwPicks: number,
    rwBans: number,
    rwWins: number,
    rwGames: number,
];

export interface TeamChampRowView {
    readonly teamId: string;
    readonly championId: string;
    readonly patch: string;
    readonly patchWindow: string;
    readonly side: Side;
    readonly bucket: GameNoBucket;
    readonly picks: number;
    readonly bans: number;
    readonly wins: number;
    readonly games: number;
    readonly rwPicks: number;
    readonly rwBans: number;
    readonly rwWins: number;
    readonly rwGames: number;
}

export type TeamChampColumn = keyof TeamChampRowView;

export interface TeamChampTable {
    readonly columns: readonly string[];
    readonly rows: readonly TeamChampRowTuple[];
    readonly length: number;
    readonly getRow: (index: number) => TeamChampRowView | undefined;
    readonly iterRows: () => IterableIterator<TeamChampRowView>;
    readonly getCell: <K extends TeamChampColumn>(
        index: number,
        column: K,
    ) => TeamChampRowView[K] | undefined;
}

export const PLAYER_CHAMP_COLUMNS: readonly string[] = [
    'playerId',
    'primaryRole',
    'championId',
    'patch',
    'patchWindow',
    'games',
    'wins',
    'rwGames',
    'rwWins',
];

export type PlayerChampRowTuple = readonly [
    playerId: string,
    primaryRole: DataRole,
    championId: string,
    patch: string,
    patchWindow: string,
    games: number,
    wins: number,
    rwGames: number,
    rwWins: number,
];

export interface PlayerChampRowView {
    readonly playerId: string;
    readonly primaryRole: DataRole;
    readonly championId: string;
    readonly patch: string;
    readonly patchWindow: string;
    readonly games: number;
    readonly wins: number;
    readonly rwGames: number;
    readonly rwWins: number;
}

export type PlayerChampColumn = keyof PlayerChampRowView;

export interface PlayerChampTable {
    readonly columns: readonly string[];
    readonly rows: readonly PlayerChampRowTuple[];
    readonly length: number;
    readonly getRow: (index: number) => PlayerChampRowView | undefined;
    readonly iterRows: () => IterableIterator<PlayerChampRowView>;
    readonly getCell: <K extends PlayerChampColumn>(
        index: number,
        column: K,
    ) => PlayerChampRowView[K] | undefined;
}

export interface FlexRoleEntry {
    readonly role: Role;
    readonly games: number;
    readonly wins: number;
    readonly share: number;
}

export interface FlexStat {
    readonly championId: string;
    readonly name: string;
    readonly totalGames: number;
    readonly roles: readonly FlexRoleEntry[];
}

export const FEARLESS_SHIFT_COLUMNS: readonly string[] = [
    'teamId',
    'bucket',
    'championId',
    'picks',
    'bans',
    'wins',
    'gamesInBucket',
    'pickRate',
    'banRate',
    'rwPicks',
    'rwBans',
];

export type FearlessShiftRowTuple = readonly [
    teamId: string,
    bucket: GameNoBucket,
    championId: string,
    picks: number,
    bans: number,
    wins: number,
    gamesInBucket: number,
    pickRate: number,
    banRate: number,
    rwPicks: number,
    rwBans: number,
];

export interface FearlessShiftRowView {
    readonly teamId: string;
    readonly bucket: GameNoBucket;
    readonly championId: string;
    readonly picks: number;
    readonly bans: number;
    readonly wins: number;
    readonly gamesInBucket: number;
    readonly pickRate: number;
    readonly banRate: number;
    readonly rwPicks: number;
    readonly rwBans: number;
}

export type FearlessShiftColumn = keyof FearlessShiftRowView;

export interface FearlessShiftTable {
    readonly columns: readonly string[];
    readonly rows: readonly FearlessShiftRowTuple[];
    readonly length: number;
    readonly getRow: (index: number) => FearlessShiftRowView | undefined;
    readonly iterRows: () => IterableIterator<FearlessShiftRowView>;
    readonly getCell: <K extends FearlessShiftColumn>(
        index: number,
        column: K,
    ) => FearlessShiftRowView[K] | undefined;
}

export interface PlayerPoolDepthRecord {
    readonly playerId: string;
    readonly name: string;
    readonly teamId: string;
    readonly primaryRole: DataRole;
    readonly totalGames: number;
    readonly uniqueChamps: number;
    readonly champsG1: number;
    readonly champsG2: number;
    readonly champsG3Plus: number;
    readonly g3PlusGames: number;
    readonly comfortChampsN: number;
}

export interface FearlessShiftDataset {
    readonly playerPoolDepth: readonly PlayerPoolDepthRecord[];
    readonly teamShifts: FearlessShiftTable;
}

export interface FirstPickStat {
    readonly teamId: string;
    readonly side: Side;
    readonly kind: FirstPickActionKind;
    readonly championId: string;
    readonly count: number;
    readonly teamSideGames: number;
    readonly share: number;
    readonly firstSelectionCount: number;
}

export interface TargetBanStat {
    readonly teamId: string;
    readonly targetTeamId: string;
    readonly targetPlayerId: string;
    readonly targetPlayerName: string;
    readonly targetRole: Role;
    readonly championId: string;
    readonly hits: number;
    readonly phase2BansVsPlayer: number;
}

export interface HowToWinRow {
    readonly teamId: string;
    readonly championId: string;
    readonly championName: string;
    readonly g1Picks: number;
    readonly g1AvailableN: number;
    readonly g1TotalN: number;
    readonly g1PickRate: number;
    readonly g1PickCi: ConfidenceInterval;
    readonly g1PickWins: number;
    readonly g1PickWr: number;
    readonly g1PickWrCi: ConfidenceInterval;
    readonly g2AfterG1PickWins: number;
    readonly g2AfterG1PickN: number;
    readonly g2AfterG1PickWr: number;
    readonly g2AfterG1PickCi: ConfidenceInterval;
    readonly g2OpenWins: number;
    readonly g2OpenN: number;
    readonly g2OpenWr: number;
    readonly g2OpenCi: ConfidenceInterval;
    readonly g2UnavailWins: number;
    readonly g2UnavailN: number;
    readonly g2UnavailWr: number;
    readonly g2UnavailCi: ConfidenceInterval;
    readonly overallG1Picks: number;
    readonly overallG1Games: number;
    readonly overallG1PickRate: number;
    readonly overallG1Ci: ConfidenceInterval;
}

export type MacroGridCellTuple = readonly [gx: number, gy: number, count: number];

export interface MacroPathEntry {
    readonly playerId: string;
    readonly teamId: string;
    readonly championId: string;
    readonly side: Side;
    readonly games: number;
    readonly topStarts: number;
    readonly botStarts: number;
    readonly unknownStarts: number;
    readonly cells: readonly MacroGridCellTuple[];
}

export interface MacroPathsDataset {
    readonly gridSize: number;
    readonly mapMax: number;
    readonly entries: readonly MacroPathEntry[];
}

export interface FirstObjectiveCounts {
    readonly dragon: number;
    readonly grub: number;
    readonly herald: number;
    readonly none: number;
}

export interface MacroObjectiveTeamRecord {
    readonly teamId: string;
    readonly games: number;
    readonly firstObj: FirstObjectiveCounts;
    readonly timingHist: Readonly<Record<string, Readonly<Record<string, number>>>>;
    readonly firstBloodN: number;
    readonly firstBloodGames: number;
    readonly firstBloodRate: number;
    readonly avgFirstBloodT: number;
    readonly firstTowerN: number;
    readonly firstTowerGames: number;
    readonly firstTowerRate: number;
    readonly avgFirstTowerT: number | null;
    readonly laneSwapN: number;
    readonly laneSwapGames: number;
    readonly laneSwapRate: number;
}

export interface MacroObjectivesDataset {
    readonly binSeconds: number;
    readonly maxSeconds: number;
    readonly teams: readonly MacroObjectiveTeamRecord[];
}

export interface DemoSeriesAction {
    readonly seq: number;
    readonly kind: ActionKind;
    readonly side: Side;
    readonly championId: string;
    readonly championName: string;
}

export interface DemoSeriesGame {
    readonly gameNumber: number;
    readonly patch: string;
    readonly blueTeamId: string;
    readonly blueTeamName: string;
    readonly redTeamId: string;
    readonly redTeamName: string;
    readonly firstSelectionSide: Side;
    readonly winnerSide: Side | '';
    readonly actions: readonly DemoSeriesAction[];
}

export interface DemoSeriesRecord {
    readonly seriesId: string;
    readonly event: string;
    readonly stage: string;
    readonly startedAt: string;
    readonly format: string;
    readonly team1Id: string;
    readonly team1Name: string;
    readonly team2Id: string;
    readonly team2Name: string;
    readonly score1: number;
    readonly score2: number;
    readonly games: readonly DemoSeriesGame[];
}

export interface DraftRoomDataBase {
    readonly manifest: DataManifest;
    readonly teams: readonly TeamRecord[];
    readonly players: readonly PlayerRecord[];
    readonly champions: readonly ChampionRecord[];
    readonly teamChamp: TeamChampTable;
    readonly playerChamp: PlayerChampTable;
    readonly flex: readonly FlexStat[];
    readonly fearlessShift: FearlessShiftDataset;
    readonly firstPick: readonly FirstPickStat[];
    readonly targetBans: readonly TargetBanStat[];
    readonly howToWin: readonly HowToWinRow[];
    readonly macroPaths: MacroPathsDataset;
    readonly macroObjectives: MacroObjectivesDataset;
    readonly demoSeries: DemoSeriesRecord | null;
    readonly diagnostics: readonly DataDiagnostic[];
}

export interface LiveDraftRoomData extends DraftRoomDataBase {
    readonly source: 'live';
}

export interface FixtureDraftRoomData extends DraftRoomDataBase {
    readonly source: 'fixture';
}

export type DraftRoomData = LiveDraftRoomData | FixtureDraftRoomData;

export interface ArrayParseResult<T> {
    readonly items: readonly T[];
    readonly rejected: number;
    readonly error: string | null;
}

export interface TableParseResult<T> {
    readonly table: T;
    readonly rejected: number;
    readonly error: string | null;
}

export interface DatasetParseResult<T> {
    readonly data: T;
    readonly rejected: number;
    readonly error: string | null;
}

export interface ValueParseResult<T> {
    readonly value: T | null;
    readonly error: string | null;
    readonly note?: string | null;
}

const TEAM_CHAMP_GETTERS: {
    readonly [K in TeamChampColumn]: (row: TeamChampRowTuple) => TeamChampRowView[K];
} = {
    teamId: (row) => row[0],
    championId: (row) => row[1],
    patch: (row) => row[2],
    patchWindow: (row) => row[3],
    side: (row) => row[4],
    bucket: (row) => row[5],
    picks: (row) => row[6],
    bans: (row) => row[7],
    wins: (row) => row[8],
    games: (row) => row[9],
    rwPicks: (row) => row[10],
    rwBans: (row) => row[11],
    rwWins: (row) => row[12],
    rwGames: (row) => row[13],
};

function teamChampRowToView(row: TeamChampRowTuple): TeamChampRowView {
    return {
        teamId: row[0],
        championId: row[1],
        patch: row[2],
        patchWindow: row[3],
        side: row[4],
        bucket: row[5],
        picks: row[6],
        bans: row[7],
        wins: row[8],
        games: row[9],
        rwPicks: row[10],
        rwBans: row[11],
        rwWins: row[12],
        rwGames: row[13],
    };
}

export function createTeamChampTable(
    rows: readonly TeamChampRowTuple[],
): TeamChampTable {
    return {
        columns: TEAM_CHAMP_COLUMNS,
        rows,
        length: rows.length,
        getRow(index: number): TeamChampRowView | undefined {
            const row = rows[index];
            return row !== undefined ? teamChampRowToView(row) : undefined;
        },
        * iterRows(): IterableIterator<TeamChampRowView> {
            for (const row of rows) {
                yield teamChampRowToView(row);
            }
        },
        getCell<K extends TeamChampColumn>(
            index: number,
            column: K,
        ): TeamChampRowView[K] | undefined {
            const row = rows[index];
            if (row === undefined) {
                return undefined;
            }
            return TEAM_CHAMP_GETTERS[column](row);
        },
    };
}

const PLAYER_CHAMP_GETTERS: {
    readonly [K in PlayerChampColumn]: (row: PlayerChampRowTuple) => PlayerChampRowView[K];
} = {
    playerId: (row) => row[0],
    primaryRole: (row) => row[1],
    championId: (row) => row[2],
    patch: (row) => row[3],
    patchWindow: (row) => row[4],
    games: (row) => row[5],
    wins: (row) => row[6],
    rwGames: (row) => row[7],
    rwWins: (row) => row[8],
};

function playerChampRowToView(row: PlayerChampRowTuple): PlayerChampRowView {
    return {
        playerId: row[0],
        primaryRole: row[1],
        championId: row[2],
        patch: row[3],
        patchWindow: row[4],
        games: row[5],
        wins: row[6],
        rwGames: row[7],
        rwWins: row[8],
    };
}

export function createPlayerChampTable(
    rows: readonly PlayerChampRowTuple[],
): PlayerChampTable {
    return {
        columns: PLAYER_CHAMP_COLUMNS,
        rows,
        length: rows.length,
        getRow(index: number): PlayerChampRowView | undefined {
            const row = rows[index];
            return row !== undefined ? playerChampRowToView(row) : undefined;
        },
        * iterRows(): IterableIterator<PlayerChampRowView> {
            for (const row of rows) {
                yield playerChampRowToView(row);
            }
        },
        getCell<K extends PlayerChampColumn>(
            index: number,
            column: K,
        ): PlayerChampRowView[K] | undefined {
            const row = rows[index];
            if (row === undefined) {
                return undefined;
            }
            return PLAYER_CHAMP_GETTERS[column](row);
        },
    };
}

const FEARLESS_SHIFT_GETTERS: {
    readonly [K in FearlessShiftColumn]: (
        row: FearlessShiftRowTuple,
    ) => FearlessShiftRowView[K];
} = {
    teamId: (row) => row[0],
    bucket: (row) => row[1],
    championId: (row) => row[2],
    picks: (row) => row[3],
    bans: (row) => row[4],
    wins: (row) => row[5],
    gamesInBucket: (row) => row[6],
    pickRate: (row) => row[7],
    banRate: (row) => row[8],
    rwPicks: (row) => row[9],
    rwBans: (row) => row[10],
};

function fearlessShiftRowToView(row: FearlessShiftRowTuple): FearlessShiftRowView {
    return {
        teamId: row[0],
        bucket: row[1],
        championId: row[2],
        picks: row[3],
        bans: row[4],
        wins: row[5],
        gamesInBucket: row[6],
        pickRate: row[7],
        banRate: row[8],
        rwPicks: row[9],
        rwBans: row[10],
    };
}

export function createFearlessShiftTable(
    rows: readonly FearlessShiftRowTuple[],
): FearlessShiftTable {
    return {
        columns: FEARLESS_SHIFT_COLUMNS,
        rows,
        length: rows.length,
        getRow(index: number): FearlessShiftRowView | undefined {
            const row = rows[index];
            return row !== undefined ? fearlessShiftRowToView(row) : undefined;
        },
        * iterRows(): IterableIterator<FearlessShiftRowView> {
            for (const row of rows) {
                yield fearlessShiftRowToView(row);
            }
        },
        getCell<K extends FearlessShiftColumn>(
            index: number,
            column: K,
        ): FearlessShiftRowView[K] | undefined {
            const row = rows[index];
            if (row === undefined) {
                return undefined;
            }
            return FEARLESS_SHIFT_GETTERS[column](row);
        },
    };
}

const EMPTY_TEAM_CHAMP_TABLE: TeamChampTable = createTeamChampTable([]);
const EMPTY_PLAYER_CHAMP_TABLE: PlayerChampTable = createPlayerChampTable([]);
const EMPTY_FEARLESS_SHIFT_TABLE: FearlessShiftTable = createFearlessShiftTable([]);

const EMPTY_FEARLESS_SHIFT: FearlessShiftDataset = {
    playerPoolDepth: [],
    teamShifts: EMPTY_FEARLESS_SHIFT_TABLE,
};

const EMPTY_MACRO_PATHS: MacroPathsDataset = {
    gridSize: 24,
    mapMax: 15000,
    entries: [],
};

const EMPTY_MACRO_OBJECTIVES: MacroObjectivesDataset = {
    binSeconds: 30,
    maxSeconds: 1200,
    teams: [],
};

interface FixtureChampSpec {
    readonly id: string;
    readonly name: string;
    readonly ddKey: string;
    readonly roles: readonly Role[];
    readonly tags: readonly string[];
    readonly partype: string;
    readonly resource: string;
}

const FIXTURE_CHAMP_SPECS: readonly FixtureChampSpec[] = [
    // Top (8)
    {
        id: 'KSante',
        name: "K'Sante",
        ddKey: 'KSante',
        roles: ['top'],
        tags: ['Tank', 'Fighter'],
        partype: 'Mana',
        resource: 'mana'
    },
    {
        id: 'Renekton',
        name: 'Renekton',
        ddKey: 'Renekton',
        roles: ['top'],
        tags: ['Fighter', 'Tank'],
        partype: 'Fury',
        resource: 'fury'
    },
    {
        id: 'Gnar',
        name: 'Gnar',
        ddKey: 'Gnar',
        roles: ['top'],
        tags: ['Fighter', 'Tank'],
        partype: 'Rage',
        resource: 'fury'
    },
    {
        id: 'Rumble',
        name: 'Rumble',
        ddKey: 'Rumble',
        roles: ['top', 'mid'],
        tags: ['Fighter', 'Mage'],
        partype: 'Heat',
        resource: 'other'
    },
    {
        id: 'Aatrox',
        name: 'Aatrox',
        ddKey: 'Aatrox',
        roles: ['top'],
        tags: ['Fighter'],
        partype: 'Blood Well',
        resource: 'fury'
    },
    {id: 'Jax', name: 'Jax', ddKey: 'Jax', roles: ['top'], tags: ['Fighter'], partype: 'Mana', resource: 'mana'},
    {id: 'Ornn', name: 'Ornn', ddKey: 'Ornn', roles: ['top'], tags: ['Tank'], partype: 'Mana', resource: 'mana'},
    {
        id: 'Camille',
        name: 'Camille',
        ddKey: 'Camille',
        roles: ['top'],
        tags: ['Fighter'],
        partype: 'Mana',
        resource: 'mana'
    },
    // Jungle (8)
    {
        id: 'Vi',
        name: 'Vi',
        ddKey: 'Vi',
        roles: ['jgl'],
        tags: ['Fighter', 'Assassin'],
        partype: 'Mana',
        resource: 'mana'
    },
    {
        id: 'Sejuani',
        name: 'Sejuani',
        ddKey: 'Sejuani',
        roles: ['jgl'],
        tags: ['Tank'],
        partype: 'Mana',
        resource: 'mana'
    },
    {
        id: 'LeeSin',
        name: 'Lee Sin',
        ddKey: 'LeeSin',
        roles: ['jgl'],
        tags: ['Fighter', 'Assassin'],
        partype: 'Energy',
        resource: 'energy'
    },
    {
        id: 'Maokai',
        name: 'Maokai',
        ddKey: 'Maokai',
        roles: ['jgl', 'sup'],
        tags: ['Tank', 'Support'],
        partype: 'Mana',
        resource: 'mana'
    },
    {
        id: 'Viego',
        name: 'Viego',
        ddKey: 'Viego',
        roles: ['jgl'],
        tags: ['Fighter', 'Assassin'],
        partype: 'None',
        resource: 'none'
    },
    {
        id: 'XinZhao',
        name: 'Xin Zhao',
        ddKey: 'XinZhao',
        roles: ['jgl'],
        tags: ['Fighter', 'Tank'],
        partype: 'Mana',
        resource: 'mana'
    },
    {
        id: 'Skarner',
        name: 'Skarner',
        ddKey: 'Skarner',
        roles: ['jgl', 'top'],
        tags: ['Tank', 'Fighter'],
        partype: 'Mana',
        resource: 'mana'
    },
    {
        id: 'Poppy',
        name: 'Poppy',
        ddKey: 'Poppy',
        roles: ['jgl', 'sup', 'top'],
        tags: ['Tank', 'Fighter'],
        partype: 'Mana',
        resource: 'mana'
    },
    // Mid (8)
    {
        id: 'Azir',
        name: 'Azir',
        ddKey: 'Azir',
        roles: ['mid'],
        tags: ['Mage', 'Marksman'],
        partype: 'Mana',
        resource: 'mana'
    },
    {
        id: 'Orianna',
        name: 'Orianna',
        ddKey: 'Orianna',
        roles: ['mid'],
        tags: ['Mage', 'Support'],
        partype: 'Mana',
        resource: 'mana'
    },
    {
        id: 'Ahri',
        name: 'Ahri',
        ddKey: 'Ahri',
        roles: ['mid'],
        tags: ['Mage', 'Assassin'],
        partype: 'Mana',
        resource: 'mana'
    },
    {
        id: 'Corki',
        name: 'Corki',
        ddKey: 'Corki',
        roles: ['mid', 'bot'],
        tags: ['Marksman', 'Mage'],
        partype: 'Mana',
        resource: 'mana'
    },
    {
        id: 'Taliyah',
        name: 'Taliyah',
        ddKey: 'Taliyah',
        roles: ['mid', 'jgl'],
        tags: ['Mage', 'Support'],
        partype: 'Mana',
        resource: 'mana'
    },
    {
        id: 'Sylas',
        name: 'Sylas',
        ddKey: 'Sylas',
        roles: ['mid'],
        tags: ['Mage', 'Assassin'],
        partype: 'Mana',
        resource: 'mana'
    },
    {
        id: 'Yone',
        name: 'Yone',
        ddKey: 'Yone',
        roles: ['mid', 'top'],
        tags: ['Fighter', 'Assassin'],
        partype: 'Flow',
        resource: 'other'
    },
    {
        id: 'Hwei',
        name: 'Hwei',
        ddKey: 'Hwei',
        roles: ['mid'],
        tags: ['Mage', 'Support'],
        partype: 'Mana',
        resource: 'mana'
    },
    // Bot (8)
    {id: 'Jinx', name: 'Jinx', ddKey: 'Jinx', roles: ['bot'], tags: ['Marksman'], partype: 'Mana', resource: 'mana'},
    {
        id: 'Varus',
        name: 'Varus',
        ddKey: 'Varus',
        roles: ['bot'],
        tags: ['Marksman', 'Mage'],
        partype: 'Mana',
        resource: 'mana'
    },
    {id: 'Xayah', name: 'Xayah', ddKey: 'Xayah', roles: ['bot'], tags: ['Marksman'], partype: 'Mana', resource: 'mana'},
    {
        id: 'Kaisa',
        name: "Kai'Sa",
        ddKey: 'Kaisa',
        roles: ['bot'],
        tags: ['Marksman', 'Mage'],
        partype: 'Mana',
        resource: 'mana'
    },
    {
        id: 'Ezreal',
        name: 'Ezreal',
        ddKey: 'Ezreal',
        roles: ['bot'],
        tags: ['Marksman', 'Mage'],
        partype: 'Mana',
        resource: 'mana'
    },
    {
        id: 'Ashe',
        name: 'Ashe',
        ddKey: 'Ashe',
        roles: ['bot'],
        tags: ['Marksman', 'Support'],
        partype: 'Mana',
        resource: 'mana'
    },
    {
        id: 'Kalista',
        name: 'Kalista',
        ddKey: 'Kalista',
        roles: ['bot'],
        tags: ['Marksman'],
        partype: 'Mana',
        resource: 'mana'
    },
    {id: 'Zeri', name: 'Zeri', ddKey: 'Zeri', roles: ['bot'], tags: ['Marksman'], partype: 'Mana', resource: 'mana'},
    // Support (8)
    {
        id: 'Rell',
        name: 'Rell',
        ddKey: 'Rell',
        roles: ['sup'],
        tags: ['Tank', 'Support'],
        partype: 'Mana',
        resource: 'mana'
    },
    {
        id: 'Nautilus',
        name: 'Nautilus',
        ddKey: 'Nautilus',
        roles: ['sup'],
        tags: ['Tank', 'Support'],
        partype: 'Mana',
        resource: 'mana'
    },
    {id: 'Rakan', name: 'Rakan', ddKey: 'Rakan', roles: ['sup'], tags: ['Support'], partype: 'Mana', resource: 'mana'},
    {
        id: 'Alistar',
        name: 'Alistar',
        ddKey: 'Alistar',
        roles: ['sup'],
        tags: ['Tank', 'Support'],
        partype: 'Mana',
        resource: 'mana'
    },
    {
        id: 'Leona',
        name: 'Leona',
        ddKey: 'Leona',
        roles: ['sup'],
        tags: ['Tank', 'Support'],
        partype: 'Mana',
        resource: 'mana'
    },
    {
        id: 'Braum',
        name: 'Braum',
        ddKey: 'Braum',
        roles: ['sup'],
        tags: ['Tank', 'Support'],
        partype: 'Mana',
        resource: 'mana'
    },
    {
        id: 'Renata',
        name: 'Renata Glasc',
        ddKey: 'Renata',
        roles: ['sup'],
        tags: ['Support', 'Mage'],
        partype: 'Mana',
        resource: 'mana'
    },
    {
        id: 'Lulu',
        name: 'Lulu',
        ddKey: 'Lulu',
        roles: ['sup'],
        tags: ['Support', 'Mage'],
        partype: 'Mana',
        resource: 'mana'
    },
];

const FIXTURE_CHAMPIONS: readonly ChampionRecord[] = FIXTURE_CHAMP_SPECS.map((spec) => ({
    id: spec.id,
    name: spec.name,
    ddKey: spec.ddKey,
    partype: spec.partype,
    resource: spec.resource,
    tags: spec.tags,
}));

const FIXTURE_FLEX: readonly FlexStat[] = FIXTURE_CHAMP_SPECS.map((spec) => {
    const share = Number((1 / spec.roles.length).toFixed(4));
    return {
        championId: spec.id,
        name: spec.name,
        totalGames: 10 * spec.roles.length,
        roles: spec.roles.map((role) => ({
            role,
            games: 10,
            wins: 5,
            share,
        })),
    };
});

const FIXTURE_TEAMS: readonly TeamRecord[] = [
    {
        id: OUR_TEAM_ID,
        name: OUR_TEAM_NAME,
        games: 24,
        wins: 17,
        latestPatch: '16.17',
        leagues: ['LCS 2026'],
    },
    {
        id: 'demo-opp',
        name: 'Demo Opponent',
        games: 22,
        wins: 14,
        latestPatch: '16.17',
        leagues: ['LCS 2026'],
    },
];

interface FixturePlayerSpec {
    readonly id: string;
    readonly teamId: string;
    readonly name: string;
    readonly primaryRole: Role;
    readonly games: number;
    readonly wins: number;
    readonly comfortChampions: readonly string[];
}

const FIXTURE_PLAYER_SPECS: readonly FixturePlayerSpec[] = [
    {
        id: 'c9-top',
        teamId: OUR_TEAM_ID,
        name: 'C9 Top',
        primaryRole: 'top',
        games: 24,
        wins: 17,
        comfortChampions: ['KSante', 'Renekton', 'Gnar', 'Rumble', 'Jax'],
    },
    {
        id: 'c9-jgl',
        teamId: OUR_TEAM_ID,
        name: 'C9 Jungle',
        primaryRole: 'jgl',
        games: 24,
        wins: 17,
        comfortChampions: ['Vi', 'Sejuani', 'LeeSin', 'Maokai', 'XinZhao'],
    },
    {
        id: 'c9-mid',
        teamId: OUR_TEAM_ID,
        name: 'C9 Mid',
        primaryRole: 'mid',
        games: 24,
        wins: 17,
        comfortChampions: ['Azir', 'Orianna', 'Ahri', 'Taliyah'],
    },
    {
        id: 'c9-bot',
        teamId: OUR_TEAM_ID,
        name: 'C9 Bot',
        primaryRole: 'bot',
        games: 24,
        wins: 17,
        comfortChampions: ['Jinx', 'Varus', 'Xayah', 'Kaisa'],
    },
    {
        id: 'c9-sup',
        teamId: OUR_TEAM_ID,
        name: 'C9 Support',
        primaryRole: 'sup',
        games: 24,
        wins: 17,
        comfortChampions: ['Rell', 'Nautilus', 'Rakan', 'Alistar'],
    },
    {
        id: 'opp-top',
        teamId: 'demo-opp',
        name: 'OPP Top',
        primaryRole: 'top',
        games: 22,
        wins: 14,
        comfortChampions: ['KSante', 'Aatrox', 'Rumble', 'Ornn'],
    },
    {
        id: 'opp-jgl',
        teamId: 'demo-opp',
        name: 'OPP Jungle',
        primaryRole: 'jgl',
        games: 22,
        wins: 14,
        comfortChampions: ['Sejuani', 'Skarner', 'Viego', 'Poppy'],
    },
    {
        id: 'opp-mid',
        teamId: 'demo-opp',
        name: 'OPP Mid',
        primaryRole: 'mid',
        games: 22,
        wins: 14,
        comfortChampions: ['Orianna', 'Corki', 'Sylas', 'Yone'],
    },
    {
        id: 'opp-bot',
        teamId: 'demo-opp',
        name: 'OPP Bot',
        primaryRole: 'bot',
        games: 22,
        wins: 14,
        comfortChampions: ['Varus', 'Ezreal', 'Ashe', 'Kalista'],
    },
    {
        id: 'opp-sup',
        teamId: 'demo-opp',
        name: 'OPP Support',
        primaryRole: 'sup',
        games: 22,
        wins: 14,
        comfortChampions: ['Nautilus', 'Leona', 'Braum', 'Renata'],
    },
];

const FIXTURE_PLAYERS: readonly PlayerRecord[] = FIXTURE_PLAYER_SPECS.map((spec) => ({
    id: spec.id,
    name: spec.name,
    teamId: spec.teamId,
    primaryRole: spec.primaryRole,
    games: spec.games,
    wins: spec.wins,
}));

const FIXTURE_PLAYER_CHAMP_ROWS: readonly PlayerChampRowTuple[] = FIXTURE_PLAYER_SPECS.flatMap(
    (spec) =>
        spec.comfortChampions.map((champId, idx): PlayerChampRowTuple => {
            const games = Math.max(3, 6 - idx);
            const wins = Math.ceil(games * 0.6);
            return [spec.id, spec.primaryRole, champId, '16.17', '2026-S3', games, wins, games, wins];
        }),
);

export const DEV_FIXTURE_DATA: FixtureDraftRoomData = {
    source: 'fixture',
    manifest: {
        coverage: {
            byLeagueYear: [{league: 'LCS Demo', year: 2026, series: 0, games: 0}],
            champions: FIXTURE_CHAMPIONS.length,
            games: 0,
            players: FIXTURE_PLAYERS.length,
            series: 0,
            teams: FIXTURE_TEAMS.length,
        },
        ddVersion: DEFAULT_DD_VERSION,
        demoSeriesId: '',
        fearlessFindings: [],
        fileSizes: {},
        generatedAt: 'fixture',
        lcs2026FearlessVariant: 'global',
        patchWindows: [],
        pruned: false,
        prunedRows: 0,
        rulesFindings: {},
    },
    teams: FIXTURE_TEAMS,
    players: FIXTURE_PLAYERS,
    champions: FIXTURE_CHAMPIONS,
    teamChamp: EMPTY_TEAM_CHAMP_TABLE,
    playerChamp: createPlayerChampTable(FIXTURE_PLAYER_CHAMP_ROWS),
    flex: FIXTURE_FLEX,
    fearlessShift: EMPTY_FEARLESS_SHIFT,
    firstPick: [],
    targetBans: [],
    howToWin: [],
    macroPaths: EMPTY_MACRO_PATHS,
    macroObjectives: EMPTY_MACRO_OBJECTIVES,
    demoSeries: null,
    diagnostics: [],
};

export function championIconUrl(ddVersion: string, ddKey: string): string {
    return `https://ddragon.leagueoflegends.com/cdn/${ddVersion}/img/champion/${ddKey}.png`;
}

export function getChampionRolesMap(
    data: DraftRoomData,
    minShare = 0.05,
): ReadonlyMap<string, readonly Role[]> {
    const map = new Map<string, readonly Role[]>();
    for (const entry of data.flex) {
        const sorted = [...entry.roles].sort((a, b) => b.games - a.games);
        const significant = sorted.filter((r) => r.share >= minShare).map((r) => r.role);
        if (significant.length > 0) {
            map.set(entry.championId, significant);
        } else if (sorted[0] !== undefined) {
            map.set(entry.championId, [sorted[0].role]);
        }
    }
    return map;
}

interface PlayerAggregateMeta {
    maxPatchWindow: string;
    totalRwGames: number;
    champs: Map<string, { games: number; rwGames: number }>;
}

function patchWindowRank(patchWindow: string): readonly [number, number] {
    const match = /^(\d{4})-S(\d+)$/i.exec(patchWindow);
    if (match === null) {
        return [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
    }
    const year = Number(match[1]);
    const split = Number(match[2]);
    if (!Number.isFinite(year) || !Number.isFinite(split)) {
        return [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
    }
    return [year, split];
}

function comparePatchWindows(a: string, b: string): number {
    const [aYear, aSplit] = patchWindowRank(a);
    const [bYear, bSplit] = patchWindowRank(b);
    return aYear - bYear || aSplit - bSplit;
}

export function getTeamPlayersComfort(
    data: DraftRoomData,
    teamId: string,
    side: Side,
    minComfortGames = 3,
): readonly PlayerComfort[] {
    const teamPlayers = data.players.filter((player) => player.teamId === teamId);
    if (teamPlayers.length === 0) {
        return [];
    }

    const teamPlayerIds = new Set<string>(teamPlayers.map((p) => p.id));
    const metaByPlayer = new Map<string, PlayerAggregateMeta>();

    for (const row of data.playerChamp.rows) {
        const playerId = row[0];
        if (!teamPlayerIds.has(playerId)) {
            continue;
        }
        const championId = row[2];
        const patchWindow = row[4];
        const games = row[5];
        const rwGames = row[7];

        let meta = metaByPlayer.get(playerId);
        if (meta === undefined) {
            meta = {
                maxPatchWindow: '',
                totalRwGames: 0,
                champs: new Map(),
            };
            metaByPlayer.set(playerId, meta);
        }
        if (comparePatchWindows(patchWindow, meta.maxPatchWindow) > 0) {
            meta.maxPatchWindow = patchWindow;
        }
        meta.totalRwGames += rwGames;

        if (championId !== 'other') {
            const prev = meta.champs.get(championId);
            if (prev === undefined) {
                meta.champs.set(championId, {games, rwGames});
            } else {
                prev.games += games;
                prev.rwGames += rwGames;
            }
        }
    }

    const starterByRole = new Map<Role, { player: PlayerRecord; meta: PlayerAggregateMeta }>();
    for (const player of teamPlayers) {
        if (player.primaryRole === 'unassigned') {
            continue;
        }
        const meta = metaByPlayer.get(player.id) ?? {
            maxPatchWindow: '',
            totalRwGames: 0,
            champs: new Map(),
        };
        const existing = starterByRole.get(player.primaryRole);
        if (existing === undefined) {
            starterByRole.set(player.primaryRole, {player, meta});
            continue;
        }
        const isNewerWindow = comparePatchWindows(meta.maxPatchWindow, existing.meta.maxPatchWindow) > 0;
        const isSameWindow = meta.maxPatchWindow === existing.meta.maxPatchWindow;
        const hasMoreRw = isSameWindow && meta.totalRwGames > existing.meta.totalRwGames;
        const isSameRw = isSameWindow && meta.totalRwGames === existing.meta.totalRwGames;
        const hasMoreGames = isSameRw && player.games > existing.player.games;
        if (isNewerWindow || hasMoreRw || hasMoreGames) {
            starterByRole.set(player.primaryRole, {player, meta});
        }
    }

    const result: PlayerComfort[] = [];
    for (const role of ROLE_ORDER) {
        const chosen = starterByRole.get(role);
        if (chosen === undefined) {
            continue;
        }
        const champions = [...chosen.meta.champs.entries()]
            .filter(([, stats]) => stats.games >= minComfortGames)
            .sort(
                (a, b) =>
                    b[1].rwGames - a[1].rwGames ||
                    b[1].games - a[1].games ||
                    a[0].localeCompare(b[0]),
            )
            .map(([champId]) => champId);

        result.push({
            playerId: chosen.player.id,
            name: chosen.player.name,
            role,
            champions,
            side,
            games: chosen.player.games,
            patchWindow: chosen.meta.maxPatchWindow,
        });
    }

    return result;
}

// --- Runtime validation primitives ---

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
}

function isSide(value: unknown): value is Side {
    return value === 'blue' || value === 'red';
}

function isActionKind(value: unknown): value is ActionKind {
    return value === 'ban' || value === 'pick';
}

function isFirstPickActionKind(value: unknown): value is FirstPickActionKind {
    return value === 'first_pick' || value === 'first_ban';
}

function isVariant(value: unknown): value is FearlessVariant {
    return value === 'none' || value === 'team' || value === 'global';
}

function isGameNoBucket(value: unknown): value is GameNoBucket {
    return value === '1' || value === '2' || value === '3+';
}

function parseStringArray(value: unknown): readonly string[] | null {
    if (!Array.isArray(value)) {
        return null;
    }
    const out: string[] = [];
    for (const item of value) {
        if (typeof item !== 'string') {
            return null;
        }
        out.push(item);
    }
    return out;
}

function parseConfidenceInterval(value: unknown): ConfidenceInterval | null {
    if (!Array.isArray(value) || value.length !== 2) {
        return null;
    }
    const low: unknown = value[0];
    const high: unknown = value[1];
    if (!isFiniteNumber(low) || !isFiniteNumber(high)) {
        return null;
    }
    return [low, high];
}

function parseNumberRecord(value: unknown): Readonly<Record<string, number>> | null {
    if (!isRecord(value)) {
        return null;
    }
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(value)) {
        if (!isFiniteNumber(v)) {
            return null;
        }
        out[k] = v;
    }
    return out;
}

function parseStringRecord(value: unknown): Readonly<Record<string, string>> | null {
    if (!isRecord(value)) {
        return null;
    }
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(value)) {
        if (typeof v !== 'string') {
            return null;
        }
        out[k] = v;
    }
    return out;
}

function parseArrayWithCount<T>(
    raw: unknown,
    itemParser: (item: unknown) => T | null,
): ArrayParseResult<T> {
    if (!Array.isArray(raw)) {
        return {items: [], rejected: 0, error: 'Expected JSON array'};
    }
    const items: T[] = [];
    let rejected = 0;
    for (const entry of raw) {
        const parsed = itemParser(entry);
        if (parsed !== null) {
            items.push(parsed);
        } else {
            rejected += 1;
        }
    }
    return {items, rejected, error: null};
}

function buildColumnIndexMap(
    rawColumns: unknown,
    requiredColumns: readonly string[],
): { readonly indices: ReadonlyMap<string, number> | null; readonly error: string | null } {
    const cols = parseStringArray(rawColumns);
    if (cols === null) {
        return {indices: null, error: 'Missing or invalid columns array'};
    }
    const indices = new Map<string, number>();
    for (let i = 0; i < cols.length; i += 1) {
        const name = cols[i];
        if (name !== undefined && !indices.has(name)) {
            indices.set(name, i);
        }
    }
    const missing = requiredColumns.filter((col) => !indices.has(col));
    if (missing.length > 0) {
        return {
            indices: null,
            error: `Missing required column(s): ${missing.join(', ')}`,
        };
    }
    return {indices, error: null};
}

// --- Dataset parsers (exact export.py schema) ---

function parseLeagueYearCoverage(raw: unknown): LeagueYearCoverage | null {
    if (!isRecord(raw)) {
        return null;
    }
    const league = raw['league'];
    const year = raw['year'];
    const series = raw['series'];
    const games = raw['games'];
    if (
        typeof league !== 'string' ||
        !isFiniteNumber(year) ||
        !isFiniteNumber(series) ||
        !isFiniteNumber(games)
    ) {
        return null;
    }
    return {league, year, series, games};
}

function parseFearlessFinding(raw: unknown): FearlessFinding | null {
    if (!isRecord(raw)) {
        return null;
    }
    const league = raw['league'];
    const year = raw['year'];
    const seriesN = raw['seriesN'];
    const sameTeamReusePicks = raw['sameTeamReusePicks'];
    const oppTeamReusePicks = raw['oppTeamReusePicks'];
    const totalLatePicks = raw['totalLatePicks'];
    const variant = raw['variant'];
    if (
        typeof league !== 'string' ||
        !isFiniteNumber(year) ||
        !isFiniteNumber(seriesN) ||
        !isFiniteNumber(sameTeamReusePicks) ||
        !isFiniteNumber(oppTeamReusePicks) ||
        !isFiniteNumber(totalLatePicks) ||
        !isVariant(variant)
    ) {
        return null;
    }
    return {
        league,
        year,
        seriesN,
        sameTeamReusePicks,
        oppTeamReusePicks,
        totalLatePicks,
        variant,
    };
}

function parsePatchWindowMeta(raw: unknown): PatchWindowMeta | null {
    if (!isRecord(raw)) {
        return null;
    }
    const id = raw['id'];
    const games = raw['games'];
    const minDate = raw['minDate'];
    const maxDate = raw['maxDate'];
    const patches = parseStringArray(raw['patches']);
    if (
        typeof id !== 'string' ||
        !isFiniteNumber(games) ||
        typeof minDate !== 'string' ||
        typeof maxDate !== 'string' ||
        patches === null
    ) {
        return null;
    }
    return {id, games, minDate, maxDate, patches};
}

export function parseManifest(raw: unknown): ValueParseResult<DataManifest> {
    if (!isRecord(raw)) {
        return {value: null, error: 'Manifest must be a JSON object'};
    }

    const coverageRaw = raw['coverage'];
    const ddVersion = raw['ddVersion'];
    const demoSeriesId = raw['demoSeriesId'];
    const fearlessFindingsRaw = raw['fearlessFindings'];
    const fileSizes = parseNumberRecord(raw['fileSizes']);
    const generatedAt = raw['generatedAt'];
    const rawLcs2026FearlessVariant = raw['lcs2026FearlessVariant'];
    const hasValidVariant = isVariant(rawLcs2026FearlessVariant);
    const lcs2026FearlessVariant: FearlessVariant = hasValidVariant
        ? rawLcs2026FearlessVariant
        : 'global';
    const variantNote = hasValidVariant
        ? null
        : `Invalid lcs2026FearlessVariant (${String(rawLcs2026FearlessVariant)}); defaulted to global`;
    const patchWindowsRaw = raw['patchWindows'];
    const pruned = raw['pruned'];
    const prunedRows = raw['prunedRows'];
    const rulesFindings = parseStringRecord(raw['rulesFindings']);

    if (
        !isRecord(coverageRaw) ||
        typeof ddVersion !== 'string' ||
        typeof demoSeriesId !== 'string' ||
        !Array.isArray(fearlessFindingsRaw) ||
        fileSizes === null ||
        typeof generatedAt !== 'string' ||
        !Array.isArray(patchWindowsRaw) ||
        typeof pruned !== 'boolean' ||
        !isFiniteNumber(prunedRows) ||
        rulesFindings === null
    ) {
        return {value: null, error: 'Manifest is missing required fields or has invalid types'};
    }

    const byLeagueYearRaw = coverageRaw['byLeagueYear'];
    const covChampions = coverageRaw['champions'];
    const covGames = coverageRaw['games'];
    const covPlayers = coverageRaw['players'];
    const covSeries = coverageRaw['series'];
    const covTeams = coverageRaw['teams'];

    if (
        !Array.isArray(byLeagueYearRaw) ||
        !isFiniteNumber(covChampions) ||
        !isFiniteNumber(covGames) ||
        !isFiniteNumber(covPlayers) ||
        !isFiniteNumber(covSeries) ||
        !isFiniteNumber(covTeams)
    ) {
        return {value: null, error: 'Manifest coverage object is invalid'};
    }

    const byLeagueYear: LeagueYearCoverage[] = [];
    for (const item of byLeagueYearRaw) {
        const parsed = parseLeagueYearCoverage(item);
        if (parsed === null) {
            return {value: null, error: 'Manifest coverage.byLeagueYear contains an invalid entry'};
        }
        byLeagueYear.push(parsed);
    }

    const fearlessFindings: FearlessFinding[] = [];
    for (const item of fearlessFindingsRaw) {
        const parsed = parseFearlessFinding(item);
        if (parsed === null) {
            return {value: null, error: 'Manifest fearlessFindings contains an invalid entry'};
        }
        fearlessFindings.push(parsed);
    }

    const patchWindows: PatchWindowMeta[] = [];
    for (const item of patchWindowsRaw) {
        const parsed = parsePatchWindowMeta(item);
        if (parsed === null) {
            return {value: null, error: 'Manifest patchWindows contains an invalid entry'};
        }
        patchWindows.push(parsed);
    }

    return {
        value: {
            coverage: {
                byLeagueYear,
                champions: covChampions,
                games: covGames,
                players: covPlayers,
                series: covSeries,
                teams: covTeams,
            },
            ddVersion,
            demoSeriesId,
            fearlessFindings,
            fileSizes,
            generatedAt,
            lcs2026FearlessVariant,
            patchWindows,
            pruned,
            prunedRows,
            rulesFindings,
        },
        error: null,
        note: variantNote,
    };
}

function parseTeamItem(raw: unknown): TeamRecord | null {
    if (!isRecord(raw)) {
        return null;
    }
    const id = raw['id'];
    const name = raw['name'];
    const games = raw['games'];
    const wins = raw['wins'];
    const latestPatch = raw['latestPatch'];
    const leagues = parseStringArray(raw['leagues']);
    if (
        typeof id !== 'string' ||
        typeof name !== 'string' ||
        !isFiniteNumber(games) ||
        !isFiniteNumber(wins) ||
        typeof latestPatch !== 'string' ||
        leagues === null
    ) {
        return null;
    }
    return {id, name, games, wins, latestPatch, leagues};
}

export function parseTeams(raw: unknown): ArrayParseResult<TeamRecord> {
    return parseArrayWithCount(raw, parseTeamItem);
}

function parsePlayerItem(raw: unknown): PlayerRecord | null {
    if (!isRecord(raw)) {
        return null;
    }
    const id = raw['id'];
    const name = raw['name'];
    const teamId = raw['teamId'];
    const primaryRole = mapPipelineRole(raw['primaryRole']);
    const games = raw['games'];
    const wins = raw['wins'];
    if (
        typeof id !== 'string' ||
        typeof name !== 'string' ||
        typeof teamId !== 'string' ||
        primaryRole === null ||
        !isFiniteNumber(games) ||
        !isFiniteNumber(wins)
    ) {
        return null;
    }
    return {id, name, teamId, primaryRole, games, wins};
}

export function parsePlayers(raw: unknown): ArrayParseResult<PlayerRecord> {
    return parseArrayWithCount(raw, parsePlayerItem);
}

function parseChampionItem(raw: unknown): ChampionRecord | null {
    if (!isRecord(raw)) {
        return null;
    }
    const id = raw['id'];
    const name = raw['name'];
    const ddKey = raw['ddKey'];
    const partype = raw['partype'];
    const resource = raw['resource'];
    const tags = parseStringArray(raw['tags']);
    if (
        typeof id !== 'string' ||
        typeof name !== 'string' ||
        typeof ddKey !== 'string' ||
        typeof partype !== 'string' ||
        typeof resource !== 'string' ||
        tags === null
    ) {
        return null;
    }
    return {id, name, ddKey, partype, resource, tags};
}

export function parseChampions(raw: unknown): ArrayParseResult<ChampionRecord> {
    return parseArrayWithCount(raw, parseChampionItem);
}

export function parseTeamChampTable(raw: unknown): TableParseResult<TeamChampTable> {
    if (!isRecord(raw)) {
        return {
            table: EMPTY_TEAM_CHAMP_TABLE,
            rejected: 0,
            error: 'Expected JSON object with columns and rows',
        };
    }
    const {indices, error} = buildColumnIndexMap(raw['columns'], TEAM_CHAMP_COLUMNS);
    const rawRows = raw['rows'];
    if (indices === null) {
        return {table: EMPTY_TEAM_CHAMP_TABLE, rejected: 0, error};
    }
    if (!Array.isArray(rawRows)) {
        return {
            table: EMPTY_TEAM_CHAMP_TABLE,
            rejected: 0,
            error: 'Missing or invalid rows array',
        };
    }

    const iTeamId = indices.get('teamId');
    const iChampionId = indices.get('championId');
    const iPatch = indices.get('patch');
    const iPatchWindow = indices.get('patchWindow');
    const iSide = indices.get('side');
    const iBucket = indices.get('bucket');
    const iPicks = indices.get('picks');
    const iBans = indices.get('bans');
    const iWins = indices.get('wins');
    const iGames = indices.get('games');
    const iRwPicks = indices.get('rwPicks');
    const iRwBans = indices.get('rwBans');
    const iRwWins = indices.get('rwWins');
    const iRwGames = indices.get('rwGames');

    if (
        iTeamId === undefined ||
        iChampionId === undefined ||
        iPatch === undefined ||
        iPatchWindow === undefined ||
        iSide === undefined ||
        iBucket === undefined ||
        iPicks === undefined ||
        iBans === undefined ||
        iWins === undefined ||
        iGames === undefined ||
        iRwPicks === undefined ||
        iRwBans === undefined ||
        iRwWins === undefined ||
        iRwGames === undefined
    ) {
        return {
            table: EMPTY_TEAM_CHAMP_TABLE,
            rejected: 0,
            error: 'Failed to resolve required team_champ columns',
        };
    }

    const validRows: TeamChampRowTuple[] = [];
    let rejected = 0;

    for (const entry of rawRows) {
        if (!Array.isArray(entry)) {
            rejected += 1;
            continue;
        }
        const teamId: unknown = entry[iTeamId];
        const championId: unknown = entry[iChampionId];
        const patch: unknown = entry[iPatch];
        const patchWindow: unknown = entry[iPatchWindow];
        const side: unknown = entry[iSide];
        const bucket: unknown = entry[iBucket];
        const picks: unknown = entry[iPicks];
        const bans: unknown = entry[iBans];
        const wins: unknown = entry[iWins];
        const games: unknown = entry[iGames];
        const rwPicks: unknown = entry[iRwPicks];
        const rwBans: unknown = entry[iRwBans];
        const rwWins: unknown = entry[iRwWins];
        const rwGames: unknown = entry[iRwGames];

        if (
            typeof teamId !== 'string' ||
            typeof championId !== 'string' ||
            typeof patch !== 'string' ||
            typeof patchWindow !== 'string' ||
            !isSide(side) ||
            !isGameNoBucket(bucket) ||
            !isFiniteNumber(picks) ||
            !isFiniteNumber(bans) ||
            !isFiniteNumber(wins) ||
            !isFiniteNumber(games) ||
            !isFiniteNumber(rwPicks) ||
            !isFiniteNumber(rwBans) ||
            !isFiniteNumber(rwWins) ||
            !isFiniteNumber(rwGames)
        ) {
            rejected += 1;
            continue;
        }

        validRows.push([
            teamId,
            championId,
            patch,
            patchWindow,
            side,
            bucket,
            picks,
            bans,
            wins,
            games,
            rwPicks,
            rwBans,
            rwWins,
            rwGames,
        ]);
    }

    return {
        table: createTeamChampTable(validRows),
        rejected,
        error: null,
    };
}

export function parsePlayerChampTable(raw: unknown): TableParseResult<PlayerChampTable> {
    if (!isRecord(raw)) {
        return {
            table: EMPTY_PLAYER_CHAMP_TABLE,
            rejected: 0,
            error: 'Expected JSON object with columns and rows',
        };
    }
    const {indices, error} = buildColumnIndexMap(raw['columns'], PLAYER_CHAMP_COLUMNS);
    const rawRows = raw['rows'];
    if (indices === null) {
        return {table: EMPTY_PLAYER_CHAMP_TABLE, rejected: 0, error};
    }
    if (!Array.isArray(rawRows)) {
        return {
            table: EMPTY_PLAYER_CHAMP_TABLE,
            rejected: 0,
            error: 'Missing or invalid rows array',
        };
    }

    const iPlayerId = indices.get('playerId');
    const iPrimaryRole = indices.get('primaryRole');
    const iChampionId = indices.get('championId');
    const iPatch = indices.get('patch');
    const iPatchWindow = indices.get('patchWindow');
    const iGames = indices.get('games');
    const iWins = indices.get('wins');
    const iRwGames = indices.get('rwGames');
    const iRwWins = indices.get('rwWins');

    if (
        iPlayerId === undefined ||
        iPrimaryRole === undefined ||
        iChampionId === undefined ||
        iPatch === undefined ||
        iPatchWindow === undefined ||
        iGames === undefined ||
        iWins === undefined ||
        iRwGames === undefined ||
        iRwWins === undefined
    ) {
        return {
            table: EMPTY_PLAYER_CHAMP_TABLE,
            rejected: 0,
            error: 'Failed to resolve required player_champ columns',
        };
    }

    const validRows: PlayerChampRowTuple[] = [];
    let rejected = 0;

    for (const entry of rawRows) {
        if (!Array.isArray(entry)) {
            rejected += 1;
            continue;
        }
        const playerId: unknown = entry[iPlayerId];
        const primaryRole = mapPipelineRole(entry[iPrimaryRole]);
        const championId: unknown = entry[iChampionId];
        const patch: unknown = entry[iPatch];
        const patchWindow: unknown = entry[iPatchWindow];
        const games: unknown = entry[iGames];
        const wins: unknown = entry[iWins];
        const rwGames: unknown = entry[iRwGames];
        const rwWins: unknown = entry[iRwWins];

        if (
            typeof playerId !== 'string' ||
            primaryRole === null ||
            typeof championId !== 'string' ||
            typeof patch !== 'string' ||
            typeof patchWindow !== 'string' ||
            !isFiniteNumber(games) ||
            !isFiniteNumber(wins) ||
            !isFiniteNumber(rwGames) ||
            !isFiniteNumber(rwWins)
        ) {
            rejected += 1;
            continue;
        }

        validRows.push([
            playerId,
            primaryRole,
            championId,
            patch,
            patchWindow,
            games,
            wins,
            rwGames,
            rwWins,
        ]);
    }

    return {
        table: createPlayerChampTable(validRows),
        rejected,
        error: null,
    };
}

function parseFlexRoleEntry(raw: unknown): FlexRoleEntry | null {
    if (!isRecord(raw)) {
        return null;
    }
    const role = mapPipelineRole(raw['role']);
    const games = raw['games'];
    const wins = raw['wins'];
    const share = raw['share'];
    if (
        role === null ||
        role === 'unassigned' ||
        !isFiniteNumber(games) ||
        !isFiniteNumber(wins) ||
        !isFiniteNumber(share)
    ) {
        return null;
    }
    return {role, games, wins, share};
}

function parseFlexItem(raw: unknown): FlexStat | null {
    if (!isRecord(raw)) {
        return null;
    }
    const championId = raw['championId'];
    const name = raw['name'];
    const totalGames = raw['totalGames'];
    const rolesRaw = raw['roles'];
    if (
        typeof championId !== 'string' ||
        typeof name !== 'string' ||
        !isFiniteNumber(totalGames) ||
        !Array.isArray(rolesRaw)
    ) {
        return null;
    }
    const roles: FlexRoleEntry[] = [];
    for (const roleItem of rolesRaw) {
        const parsed = parseFlexRoleEntry(roleItem);
        if (parsed === null) {
            return null;
        }
        roles.push(parsed);
    }
    return {championId, name, totalGames, roles};
}

export function parseFlex(raw: unknown): ArrayParseResult<FlexStat> {
    return parseArrayWithCount(raw, parseFlexItem);
}

function parsePlayerPoolDepthItem(raw: unknown): PlayerPoolDepthRecord | null {
    if (!isRecord(raw)) {
        return null;
    }
    const playerId = raw['playerId'];
    const name = raw['name'];
    const teamId = raw['teamId'];
    const primaryRole = mapPipelineRole(raw['primaryRole']);
    const totalGames = raw['totalGames'];
    const uniqueChamps = raw['uniqueChamps'];
    const champsG1 = raw['champsG1'];
    const champsG2 = raw['champsG2'];
    const champsG3Plus = raw['champsG3Plus'];
    const g3PlusGames = raw['g3PlusGames'];
    const comfortChampsN = raw['comfortChampsN'];

    if (
        typeof playerId !== 'string' ||
        typeof name !== 'string' ||
        typeof teamId !== 'string' ||
        primaryRole === null ||
        !isFiniteNumber(totalGames) ||
        !isFiniteNumber(uniqueChamps) ||
        !isFiniteNumber(champsG1) ||
        !isFiniteNumber(champsG2) ||
        !isFiniteNumber(champsG3Plus) ||
        !isFiniteNumber(g3PlusGames) ||
        !isFiniteNumber(comfortChampsN)
    ) {
        return null;
    }

    return {
        playerId,
        name,
        teamId,
        primaryRole,
        totalGames,
        uniqueChamps,
        champsG1,
        champsG2,
        champsG3Plus,
        g3PlusGames,
        comfortChampsN,
    };
}

export function parseFearlessShift(raw: unknown): DatasetParseResult<FearlessShiftDataset> {
    if (!isRecord(raw)) {
        return {
            data: EMPTY_FEARLESS_SHIFT,
            rejected: 0,
            error: 'Expected JSON object for fearless_shift',
        };
    }

    const poolResult = parseArrayWithCount(raw['playerPoolDepth'], parsePlayerPoolDepthItem);
    if (poolResult.error !== null) {
        return {
            data: EMPTY_FEARLESS_SHIFT,
            rejected: 0,
            error: `Invalid playerPoolDepth: ${poolResult.error}`,
        };
    }

    const {indices, error: colError} = buildColumnIndexMap(
        raw['teamShiftColumns'],
        FEARLESS_SHIFT_COLUMNS,
    );
    const rawShifts = raw['teamShifts'];
    if (indices === null) {
        return {
            data: EMPTY_FEARLESS_SHIFT,
            rejected: 0,
            error: `Invalid teamShiftColumns: ${colError ?? 'unknown error'}`,
        };
    }
    if (!Array.isArray(rawShifts)) {
        return {
            data: EMPTY_FEARLESS_SHIFT,
            rejected: 0,
            error: 'Missing or invalid teamShifts array',
        };
    }

    const iTeamId = indices.get('teamId');
    const iBucket = indices.get('bucket');
    const iChampionId = indices.get('championId');
    const iPicks = indices.get('picks');
    const iBans = indices.get('bans');
    const iWins = indices.get('wins');
    const iGamesInBucket = indices.get('gamesInBucket');
    const iPickRate = indices.get('pickRate');
    const iBanRate = indices.get('banRate');
    const iRwPicks = indices.get('rwPicks');
    const iRwBans = indices.get('rwBans');

    if (
        iTeamId === undefined ||
        iBucket === undefined ||
        iChampionId === undefined ||
        iPicks === undefined ||
        iBans === undefined ||
        iWins === undefined ||
        iGamesInBucket === undefined ||
        iPickRate === undefined ||
        iBanRate === undefined ||
        iRwPicks === undefined ||
        iRwBans === undefined
    ) {
        return {
            data: EMPTY_FEARLESS_SHIFT,
            rejected: 0,
            error: 'Failed to resolve required teamShiftColumns',
        };
    }

    const validShifts: FearlessShiftRowTuple[] = [];
    let rejectedShifts = 0;

    for (const entry of rawShifts) {
        if (!Array.isArray(entry)) {
            rejectedShifts += 1;
            continue;
        }
        const teamId: unknown = entry[iTeamId];
        const bucket: unknown = entry[iBucket];
        const championId: unknown = entry[iChampionId];
        const picks: unknown = entry[iPicks];
        const bans: unknown = entry[iBans];
        const wins: unknown = entry[iWins];
        const gamesInBucket: unknown = entry[iGamesInBucket];
        const pickRate: unknown = entry[iPickRate];
        const banRate: unknown = entry[iBanRate];
        const rwPicks: unknown = entry[iRwPicks];
        const rwBans: unknown = entry[iRwBans];

        if (
            typeof teamId !== 'string' ||
            !isGameNoBucket(bucket) ||
            typeof championId !== 'string' ||
            !isFiniteNumber(picks) ||
            !isFiniteNumber(bans) ||
            !isFiniteNumber(wins) ||
            !isFiniteNumber(gamesInBucket) ||
            !isFiniteNumber(pickRate) ||
            !isFiniteNumber(banRate) ||
            !isFiniteNumber(rwPicks) ||
            !isFiniteNumber(rwBans)
        ) {
            rejectedShifts += 1;
            continue;
        }

        validShifts.push([
            teamId,
            bucket,
            championId,
            picks,
            bans,
            wins,
            gamesInBucket,
            pickRate,
            banRate,
            rwPicks,
            rwBans,
        ]);
    }

    return {
        data: {
            playerPoolDepth: poolResult.items,
            teamShifts: createFearlessShiftTable(validShifts),
        },
        rejected: poolResult.rejected + rejectedShifts,
        error: null,
    };
}

function parseFirstPickItem(raw: unknown): FirstPickStat | null {
    if (!isRecord(raw)) {
        return null;
    }
    const teamId = raw['teamId'];
    const side = raw['side'];
    const kind = raw['kind'];
    const championId = raw['championId'];
    const count = raw['count'];
    const teamSideGames = raw['teamSideGames'];
    const share = raw['share'];
    const firstSelectionCount = raw['firstSelectionCount'];

    if (
        typeof teamId !== 'string' ||
        !isSide(side) ||
        !isFirstPickActionKind(kind) ||
        typeof championId !== 'string' ||
        !isFiniteNumber(count) ||
        !isFiniteNumber(teamSideGames) ||
        !isFiniteNumber(share) ||
        !isFiniteNumber(firstSelectionCount)
    ) {
        return null;
    }

    return {
        teamId,
        side,
        kind,
        championId,
        count,
        teamSideGames,
        share,
        firstSelectionCount,
    };
}

export function parseFirstPick(raw: unknown): ArrayParseResult<FirstPickStat> {
    return parseArrayWithCount(raw, parseFirstPickItem);
}

function parseTargetBanItem(raw: unknown): TargetBanStat | null {
    if (!isRecord(raw)) {
        return null;
    }
    const teamId = raw['teamId'];
    const targetTeamId = raw['targetTeamId'];
    const targetPlayerId = raw['targetPlayerId'];
    const targetPlayerName = raw['targetPlayerName'];
    const targetRole = mapPipelineRole(raw['targetRole']);
    const championId = raw['championId'];
    const hits = raw['hits'];
    const phase2BansVsPlayer = raw['phase2BansVsPlayer'];

    if (
        typeof teamId !== 'string' ||
        typeof targetTeamId !== 'string' ||
        typeof targetPlayerId !== 'string' ||
        typeof targetPlayerName !== 'string' ||
        targetRole === null ||
        targetRole === 'unassigned' ||
        typeof championId !== 'string' ||
        !isFiniteNumber(hits) ||
        !isFiniteNumber(phase2BansVsPlayer)
    ) {
        return null;
    }

    return {
        teamId,
        targetTeamId,
        targetPlayerId,
        targetPlayerName,
        targetRole,
        championId,
        hits,
        phase2BansVsPlayer,
    };
}

export function parseTargetBans(raw: unknown): ArrayParseResult<TargetBanStat> {
    return parseArrayWithCount(raw, parseTargetBanItem);
}

function parseHowToWinItem(raw: unknown): HowToWinRow | null {
    if (!isRecord(raw)) {
        return null;
    }
    const teamId = raw['teamId'];
    const championId = raw['championId'];
    const championName = raw['championName'];
    const g1Picks = raw['g1Picks'];
    const g1AvailableN = raw['g1AvailableN'];
    const g1TotalN = raw['g1TotalN'];
    const g1PickRate = raw['g1PickRate'];
    const g1PickCi = parseConfidenceInterval(raw['g1PickCi']);
    const g1PickWins = raw['g1PickWins'];
    const g1PickWr = raw['g1PickWr'];
    const g1PickWrCi = parseConfidenceInterval(raw['g1PickWrCi']);
    const g2AfterG1PickWins = raw['g2AfterG1PickWins'];
    const g2AfterG1PickN = raw['g2AfterG1PickN'];
    const g2AfterG1PickWr = raw['g2AfterG1PickWr'];
    const g2AfterG1PickCi = parseConfidenceInterval(raw['g2AfterG1PickCi']);
    const g2OpenWins = raw['g2OpenWins'];
    const g2OpenN = raw['g2OpenN'];
    const g2OpenWr = raw['g2OpenWr'];
    const g2OpenCi = parseConfidenceInterval(raw['g2OpenCi']);
    const g2UnavailWins = raw['g2UnavailWins'];
    const g2UnavailN = raw['g2UnavailN'];
    const g2UnavailWr = raw['g2UnavailWr'];
    const g2UnavailCi = parseConfidenceInterval(raw['g2UnavailCi']);
    const overallG1Picks = raw['overallG1Picks'];
    const overallG1Games = raw['overallG1Games'];
    const overallG1PickRate = raw['overallG1PickRate'];
    const overallG1Ci = parseConfidenceInterval(raw['overallG1Ci']);

    if (
        typeof teamId !== 'string' ||
        typeof championId !== 'string' ||
        typeof championName !== 'string' ||
        !isFiniteNumber(g1Picks) ||
        !isFiniteNumber(g1AvailableN) ||
        !isFiniteNumber(g1TotalN) ||
        !isFiniteNumber(g1PickRate) ||
        g1PickCi === null ||
        !isFiniteNumber(g1PickWins) ||
        !isFiniteNumber(g1PickWr) ||
        g1PickWrCi === null ||
        !isFiniteNumber(g2AfterG1PickWins) ||
        !isFiniteNumber(g2AfterG1PickN) ||
        !isFiniteNumber(g2AfterG1PickWr) ||
        g2AfterG1PickCi === null ||
        !isFiniteNumber(g2OpenWins) ||
        !isFiniteNumber(g2OpenN) ||
        !isFiniteNumber(g2OpenWr) ||
        g2OpenCi === null ||
        !isFiniteNumber(g2UnavailWins) ||
        !isFiniteNumber(g2UnavailN) ||
        !isFiniteNumber(g2UnavailWr) ||
        g2UnavailCi === null ||
        !isFiniteNumber(overallG1Picks) ||
        !isFiniteNumber(overallG1Games) ||
        !isFiniteNumber(overallG1PickRate) ||
        overallG1Ci === null
    ) {
        return null;
    }

    return {
        teamId,
        championId,
        championName,
        g1Picks,
        g1AvailableN,
        g1TotalN,
        g1PickRate,
        g1PickCi,
        g1PickWins,
        g1PickWr,
        g1PickWrCi,
        g2AfterG1PickWins,
        g2AfterG1PickN,
        g2AfterG1PickWr,
        g2AfterG1PickCi,
        g2OpenWins,
        g2OpenN,
        g2OpenWr,
        g2OpenCi,
        g2UnavailWins,
        g2UnavailN,
        g2UnavailWr,
        g2UnavailCi,
        overallG1Picks,
        overallG1Games,
        overallG1PickRate,
        overallG1Ci,
    };
}

export function parseHowToWin(raw: unknown): ArrayParseResult<HowToWinRow> {
    return parseArrayWithCount(raw, parseHowToWinItem);
}

function parseMacroPathEntry(raw: unknown): MacroPathEntry | null {
    if (!isRecord(raw)) {
        return null;
    }
    const playerId = raw['playerId'];
    const teamId = raw['teamId'];
    const championId = raw['championId'];
    const side = raw['side'];
    const games = raw['games'];
    const topStarts = raw['topStarts'];
    const botStarts = raw['botStarts'];
    const unknownStarts = raw['unknownStarts'];
    const cellsRaw = raw['cells'];

    if (
        typeof playerId !== 'string' ||
        typeof teamId !== 'string' ||
        typeof championId !== 'string' ||
        !isSide(side) ||
        !isFiniteNumber(games) ||
        !isFiniteNumber(topStarts) ||
        !isFiniteNumber(botStarts) ||
        !isFiniteNumber(unknownStarts) ||
        !Array.isArray(cellsRaw)
    ) {
        return null;
    }

    const cells: MacroGridCellTuple[] = [];
    for (const cell of cellsRaw) {
        if (!Array.isArray(cell) || cell.length !== 3) {
            return null;
        }
        const gx: unknown = cell[0];
        const gy: unknown = cell[1];
        const count: unknown = cell[2];
        if (!isFiniteNumber(gx) || !isFiniteNumber(gy) || !isFiniteNumber(count)) {
            return null;
        }
        cells.push([gx, gy, count]);
    }

    return {
        playerId,
        teamId,
        championId,
        side,
        games,
        topStarts,
        botStarts,
        unknownStarts,
        cells,
    };
}

export function parseMacroPaths(raw: unknown): DatasetParseResult<MacroPathsDataset> {
    if (!isRecord(raw)) {
        return {
            data: EMPTY_MACRO_PATHS,
            rejected: 0,
            error: 'Expected JSON object for macro_paths',
        };
    }
    const gridSize = raw['gridSize'];
    const mapMax = raw['mapMax'];
    if (!isFiniteNumber(gridSize) || !isFiniteNumber(mapMax)) {
        return {
            data: EMPTY_MACRO_PATHS,
            rejected: 0,
            error: 'Missing or invalid gridSize/mapMax in macro_paths',
        };
    }
    const entriesResult = parseArrayWithCount(raw['entries'], parseMacroPathEntry);
    if (entriesResult.error !== null) {
        return {
            data: EMPTY_MACRO_PATHS,
            rejected: 0,
            error: `Invalid entries in macro_paths: ${entriesResult.error}`,
        };
    }
    return {
        data: {
            gridSize,
            mapMax,
            entries: entriesResult.items,
        },
        rejected: entriesResult.rejected,
        error: null,
    };
}

function parseTimingHist(
    raw: unknown,
): Readonly<Record<string, Readonly<Record<string, number>>>> | null {
    if (!isRecord(raw)) {
        return null;
    }
    const out: Record<string, Readonly<Record<string, number>>> = {};
    for (const [objKey, binsRaw] of Object.entries(raw)) {
        const bins = parseNumberRecord(binsRaw);
        if (bins === null) {
            return null;
        }
        out[objKey] = bins;
    }
    return out;
}

function parseMacroObjectiveTeam(raw: unknown): MacroObjectiveTeamRecord | null {
    if (!isRecord(raw)) {
        return null;
    }
    const teamId = raw['teamId'];
    const games = raw['games'];
    const firstObjRaw = raw['firstObj'];
    const timingHist = parseTimingHist(raw['timingHist']);
    const firstBloodN = raw['firstBloodN'];
    const firstBloodGames = raw['firstBloodGames'];
    const firstBloodRate = raw['firstBloodRate'];
    const avgFirstBloodT = raw['avgFirstBloodT'];
    const firstTowerN = raw['firstTowerN'];
    const firstTowerGames = raw['firstTowerGames'];
    const firstTowerRate = raw['firstTowerRate'];
    const avgFirstTowerT = raw['avgFirstTowerT'];
    const laneSwapN = raw['laneSwapN'];
    const laneSwapGames = raw['laneSwapGames'];
    const laneSwapRate = raw['laneSwapRate'];

    if (
        typeof teamId !== 'string' ||
        !isFiniteNumber(games) ||
        !isRecord(firstObjRaw) ||
        timingHist === null ||
        !isFiniteNumber(firstBloodN) ||
        !isFiniteNumber(firstBloodGames) ||
        !isFiniteNumber(firstBloodRate) ||
        !isFiniteNumber(avgFirstBloodT) ||
        !isFiniteNumber(firstTowerN) ||
        !isFiniteNumber(firstTowerGames) ||
        !isFiniteNumber(firstTowerRate) ||
        !(avgFirstTowerT === null || isFiniteNumber(avgFirstTowerT)) ||
        !isFiniteNumber(laneSwapN) ||
        !isFiniteNumber(laneSwapGames) ||
        !isFiniteNumber(laneSwapRate)
    ) {
        return null;
    }

    const dragon = firstObjRaw['dragon'];
    const grub = firstObjRaw['grub'];
    const herald = firstObjRaw['herald'];
    const none = firstObjRaw['none'];

    if (
        !isFiniteNumber(dragon) ||
        !isFiniteNumber(grub) ||
        !isFiniteNumber(herald) ||
        !isFiniteNumber(none)
    ) {
        return null;
    }

    return {
        teamId,
        games,
        firstObj: {dragon, grub, herald, none},
        timingHist,
        firstBloodN,
        firstBloodGames,
        firstBloodRate,
        avgFirstBloodT,
        firstTowerN,
        firstTowerGames,
        firstTowerRate,
        avgFirstTowerT,
        laneSwapN,
        laneSwapGames,
        laneSwapRate,
    };
}

export function parseMacroObjectives(
    raw: unknown,
): DatasetParseResult<MacroObjectivesDataset> {
    if (!isRecord(raw)) {
        return {
            data: EMPTY_MACRO_OBJECTIVES,
            rejected: 0,
            error: 'Expected JSON object for macro_objectives',
        };
    }
    const binSeconds = raw['binSeconds'];
    const maxSeconds = raw['maxSeconds'];
    if (!isFiniteNumber(binSeconds) || !isFiniteNumber(maxSeconds)) {
        return {
            data: EMPTY_MACRO_OBJECTIVES,
            rejected: 0,
            error: 'Missing or invalid binSeconds/maxSeconds in macro_objectives',
        };
    }
    const teamsResult = parseArrayWithCount(raw['teams'], parseMacroObjectiveTeam);
    if (teamsResult.error !== null) {
        return {
            data: EMPTY_MACRO_OBJECTIVES,
            rejected: 0,
            error: `Invalid teams in macro_objectives: ${teamsResult.error}`,
        };
    }
    return {
        data: {
            binSeconds,
            maxSeconds,
            teams: teamsResult.items,
        },
        rejected: teamsResult.rejected,
        error: null,
    };
}

function parseDemoSeriesAction(raw: unknown): DemoSeriesAction | null {
    if (!isRecord(raw)) {
        return null;
    }
    const seq = raw['seq'];
    const kind = raw['kind'];
    const side = raw['side'];
    const championId = raw['championId'];
    const championName = raw['championName'];
    if (
        !isFiniteNumber(seq) ||
        !isActionKind(kind) ||
        !isSide(side) ||
        typeof championId !== 'string' ||
        typeof championName !== 'string'
    ) {
        return null;
    }
    return {seq, kind, side, championId, championName};
}

function parseDemoSeriesGame(raw: unknown): DemoSeriesGame | null {
    if (!isRecord(raw)) {
        return null;
    }
    const gameNumber = raw['gameNumber'];
    const patch = raw['patch'];
    const blueTeamId = raw['blueTeamId'];
    const blueTeamName = raw['blueTeamName'];
    const redTeamId = raw['redTeamId'];
    const redTeamName = raw['redTeamName'];
    const firstSelectionSide = raw['firstSelectionSide'];
    const winnerSide = raw['winnerSide'];
    const actionsRaw = raw['actions'];

    if (
        !isFiniteNumber(gameNumber) ||
        typeof patch !== 'string' ||
        typeof blueTeamId !== 'string' ||
        typeof blueTeamName !== 'string' ||
        typeof redTeamId !== 'string' ||
        typeof redTeamName !== 'string' ||
        !isSide(firstSelectionSide) ||
        !(winnerSide === '' || isSide(winnerSide)) ||
        !Array.isArray(actionsRaw)
    ) {
        return null;
    }

    const actions: DemoSeriesAction[] = [];
    for (const item of actionsRaw) {
        const parsed = parseDemoSeriesAction(item);
        if (parsed === null) {
            return null;
        }
        actions.push(parsed);
    }

    return {
        gameNumber,
        patch,
        blueTeamId,
        blueTeamName,
        redTeamId,
        redTeamName,
        firstSelectionSide,
        winnerSide,
        actions,
    };
}

export function parseDemoSeries(raw: unknown): ValueParseResult<DemoSeriesRecord> {
    if (!isRecord(raw)) {
        return {value: null, error: 'Expected JSON object for demo_series'};
    }
    const seriesId = raw['seriesId'];
    const event = raw['event'];
    const stage = raw['stage'];
    const startedAt = raw['startedAt'];
    const format = raw['format'];
    const team1Id = raw['team1Id'];
    const team1Name = raw['team1Name'];
    const team2Id = raw['team2Id'];
    const team2Name = raw['team2Name'];
    const score1 = raw['score1'];
    const score2 = raw['score2'];
    const gamesRaw = raw['games'];

    if (
        typeof seriesId !== 'string' ||
        typeof event !== 'string' ||
        typeof stage !== 'string' ||
        typeof startedAt !== 'string' ||
        typeof format !== 'string' ||
        typeof team1Id !== 'string' ||
        typeof team1Name !== 'string' ||
        typeof team2Id !== 'string' ||
        typeof team2Name !== 'string' ||
        !isFiniteNumber(score1) ||
        !isFiniteNumber(score2) ||
        !Array.isArray(gamesRaw)
    ) {
        return {value: null, error: 'demo_series is missing required fields or has invalid types'};
    }

    const games: DemoSeriesGame[] = [];
    for (const item of gamesRaw) {
        const parsed = parseDemoSeriesGame(item);
        if (parsed === null) {
            return {value: null, error: 'demo_series contains an invalid game entry'};
        }
        games.push(parsed);
    }

    return {
        value: {
            seriesId,
            event,
            stage,
            startedAt,
            format,
            team1Id,
            team1Name,
            team2Id,
            team2Name,
            score1,
            score2,
            games,
        },
        error: null,
    };
}

// --- Fetcher + loader with full diagnostics ---

type FetchJsonResult =
    | { readonly ok: true; readonly data: unknown }
    | { readonly ok: false; readonly reason: string };

async function fetchJson(url: string, fetcher: typeof fetch): Promise<FetchJsonResult> {
    try {
        const response = await fetcher(url);
        if (!response.ok) {
            return {ok: false, reason: `HTTP ${response.status}`};
        }
        const contentType = response.headers.get('content-type') ?? '';
        if (contentType !== '' && !contentType.includes('json')) {
            return {ok: false, reason: `Unexpected content-type: ${contentType}`};
        }
        const data: unknown = await response.json();
        return {ok: true, data};
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Network or JSON parse error';
        return {ok: false, reason: message};
    }
}

function recordRowRejections(
    diagnostics: DataDiagnostic[],
    file: string,
    rejected: number,
): void {
    if (rejected > 0) {
        diagnostics.push({
            file,
            reason: `Rejected ${rejected} malformed row(s)`,
        });
    }
}

export async function loadDraftRoomData(
    basePath = '/data',
    fetcher: typeof fetch = fetch,
): Promise<DraftRoomData> {
    const diagnostics: DataDiagnostic[] = [];

    const manifestFetch = await fetchJson(`${basePath}/manifest.json`, fetcher);
    if (!manifestFetch.ok) {
        diagnostics.push({file: 'manifest.json', reason: manifestFetch.reason});
        return {...DEV_FIXTURE_DATA, diagnostics};
    }

    const manifestParsed = parseManifest(manifestFetch.data);
    if (manifestParsed.value === null) {
        diagnostics.push({
            file: 'manifest.json',
            reason: manifestParsed.error ?? 'Invalid manifest schema',
        });
        return {...DEV_FIXTURE_DATA, diagnostics};
    }

    const manifest = manifestParsed.value;
    const shouldLoadDemo = manifest.demoSeriesId !== '';

    const [
        teamsFetch,
        playersFetch,
        championsFetch,
        teamChampFetch,
        playerChampFetch,
        flexFetch,
        fearlessShiftFetch,
        firstPickFetch,
        targetBansFetch,
        howToWinFetch,
        macroPathsFetch,
        macroObjectivesFetch,
        demoSeriesFetch,
    ] = await Promise.all([
        fetchJson(`${basePath}/teams.json`, fetcher),
        fetchJson(`${basePath}/players.json`, fetcher),
        fetchJson(`${basePath}/champions.json`, fetcher),
        fetchJson(`${basePath}/team_champ.json`, fetcher),
        fetchJson(`${basePath}/player_champ.json`, fetcher),
        fetchJson(`${basePath}/flex.json`, fetcher),
        fetchJson(`${basePath}/fearless_shift.json`, fetcher),
        fetchJson(`${basePath}/first_pick.json`, fetcher),
        fetchJson(`${basePath}/target_bans.json`, fetcher),
        fetchJson(`${basePath}/how_to_win.json`, fetcher),
        fetchJson(`${basePath}/macro_paths.json`, fetcher),
        fetchJson(`${basePath}/macro_objectives.json`, fetcher),
        shouldLoadDemo
            ? fetchJson(`${basePath}/demo_series.json`, fetcher)
            : Promise.resolve<FetchJsonResult>({ok: true, data: null}),
    ]);

    let teams: readonly TeamRecord[] = [];
    if (!teamsFetch.ok) {
        diagnostics.push({file: 'teams.json', reason: teamsFetch.reason});
    } else {
        const parsed = parseTeams(teamsFetch.data);
        if (parsed.error !== null) {
            diagnostics.push({file: 'teams.json', reason: parsed.error});
        } else {
            teams = parsed.items;
            recordRowRejections(diagnostics, 'teams.json', parsed.rejected);
        }
    }

    let players: readonly PlayerRecord[] = [];
    if (!playersFetch.ok) {
        diagnostics.push({file: 'players.json', reason: playersFetch.reason});
    } else {
        const parsed = parsePlayers(playersFetch.data);
        if (parsed.error !== null) {
            diagnostics.push({file: 'players.json', reason: parsed.error});
        } else {
            players = parsed.items;
            recordRowRejections(diagnostics, 'players.json', parsed.rejected);
        }
    }

    let champions: readonly ChampionRecord[] = [];
    if (!championsFetch.ok) {
        diagnostics.push({file: 'champions.json', reason: championsFetch.reason});
    } else {
        const parsed = parseChampions(championsFetch.data);
        if (parsed.error !== null) {
            diagnostics.push({file: 'champions.json', reason: parsed.error});
        } else {
            champions = parsed.items;
            recordRowRejections(diagnostics, 'champions.json', parsed.rejected);
        }
    }

    if (teams.length === 0 || champions.length < 20) {
        if (teams.length === 0 && !diagnostics.some((d) => d.file === 'teams.json')) {
            diagnostics.push({file: 'teams.json', reason: 'No valid teams found'});
        }
        if (champions.length < 20 && !diagnostics.some((d) => d.file === 'champions.json')) {
            diagnostics.push({
                file: 'champions.json',
                reason: `Expected at least 20 champions, found ${champions.length}`,
            });
        }
        return {...DEV_FIXTURE_DATA, diagnostics};
    }

    let teamChamp: TeamChampTable = EMPTY_TEAM_CHAMP_TABLE;
    if (!teamChampFetch.ok) {
        diagnostics.push({file: 'team_champ.json', reason: teamChampFetch.reason});
    } else {
        const parsed = parseTeamChampTable(teamChampFetch.data);
        if (parsed.error !== null) {
            diagnostics.push({file: 'team_champ.json', reason: parsed.error});
        } else {
            teamChamp = parsed.table;
            recordRowRejections(diagnostics, 'team_champ.json', parsed.rejected);
        }
    }

    let playerChamp: PlayerChampTable = EMPTY_PLAYER_CHAMP_TABLE;
    if (!playerChampFetch.ok) {
        diagnostics.push({file: 'player_champ.json', reason: playerChampFetch.reason});
    } else {
        const parsed = parsePlayerChampTable(playerChampFetch.data);
        if (parsed.error !== null) {
            diagnostics.push({file: 'player_champ.json', reason: parsed.error});
        } else {
            playerChamp = parsed.table;
            recordRowRejections(diagnostics, 'player_champ.json', parsed.rejected);
        }
    }

    let flex: readonly FlexStat[] = [];
    if (!flexFetch.ok) {
        diagnostics.push({file: 'flex.json', reason: flexFetch.reason});
    } else {
        const parsed = parseFlex(flexFetch.data);
        if (parsed.error !== null) {
            diagnostics.push({file: 'flex.json', reason: parsed.error});
        } else {
            flex = parsed.items;
            recordRowRejections(diagnostics, 'flex.json', parsed.rejected);
        }
    }

    let fearlessShift: FearlessShiftDataset = EMPTY_FEARLESS_SHIFT;
    if (!fearlessShiftFetch.ok) {
        diagnostics.push({file: 'fearless_shift.json', reason: fearlessShiftFetch.reason});
    } else {
        const parsed = parseFearlessShift(fearlessShiftFetch.data);
        if (parsed.error !== null) {
            diagnostics.push({file: 'fearless_shift.json', reason: parsed.error});
        } else {
            fearlessShift = parsed.data;
            recordRowRejections(diagnostics, 'fearless_shift.json', parsed.rejected);
        }
    }

    let firstPick: readonly FirstPickStat[] = [];
    if (!firstPickFetch.ok) {
        diagnostics.push({file: 'first_pick.json', reason: firstPickFetch.reason});
    } else {
        const parsed = parseFirstPick(firstPickFetch.data);
        if (parsed.error !== null) {
            diagnostics.push({file: 'first_pick.json', reason: parsed.error});
        } else {
            firstPick = parsed.items;
            recordRowRejections(diagnostics, 'first_pick.json', parsed.rejected);
        }
    }

    let targetBans: readonly TargetBanStat[] = [];
    if (!targetBansFetch.ok) {
        diagnostics.push({file: 'target_bans.json', reason: targetBansFetch.reason});
    } else {
        const parsed = parseTargetBans(targetBansFetch.data);
        if (parsed.error !== null) {
            diagnostics.push({file: 'target_bans.json', reason: parsed.error});
        } else {
            targetBans = parsed.items;
            recordRowRejections(diagnostics, 'target_bans.json', parsed.rejected);
        }
    }

    let howToWin: readonly HowToWinRow[] = [];
    if (!howToWinFetch.ok) {
        diagnostics.push({file: 'how_to_win.json', reason: howToWinFetch.reason});
    } else {
        const parsed = parseHowToWin(howToWinFetch.data);
        if (parsed.error !== null) {
            diagnostics.push({file: 'how_to_win.json', reason: parsed.error});
        } else {
            howToWin = parsed.items;
            recordRowRejections(diagnostics, 'how_to_win.json', parsed.rejected);
        }
    }

    let macroPaths: MacroPathsDataset = EMPTY_MACRO_PATHS;
    if (!macroPathsFetch.ok) {
        diagnostics.push({file: 'macro_paths.json', reason: macroPathsFetch.reason});
    } else {
        const parsed = parseMacroPaths(macroPathsFetch.data);
        if (parsed.error !== null) {
            diagnostics.push({file: 'macro_paths.json', reason: parsed.error});
        } else {
            macroPaths = parsed.data;
            recordRowRejections(diagnostics, 'macro_paths.json', parsed.rejected);
        }
    }

    let macroObjectives: MacroObjectivesDataset = EMPTY_MACRO_OBJECTIVES;
    if (!macroObjectivesFetch.ok) {
        diagnostics.push({file: 'macro_objectives.json', reason: macroObjectivesFetch.reason});
    } else {
        const parsed = parseMacroObjectives(macroObjectivesFetch.data);
        if (parsed.error !== null) {
            diagnostics.push({file: 'macro_objectives.json', reason: parsed.error});
        } else {
            macroObjectives = parsed.data;
            recordRowRejections(diagnostics, 'macro_objectives.json', parsed.rejected);
        }
    }

    let demoSeries: DemoSeriesRecord | null = null;
    if (shouldLoadDemo) {
        if (!demoSeriesFetch.ok) {
            diagnostics.push({file: 'demo_series.json', reason: demoSeriesFetch.reason});
        } else {
            const parsed = parseDemoSeries(demoSeriesFetch.data);
            if (parsed.value === null) {
                diagnostics.push({
                    file: 'demo_series.json',
                    reason: parsed.error ?? 'Invalid demo_series schema',
                });
            } else {
                demoSeries = parsed.value;
            }
        }
    }

    return {
        source: 'live',
        manifest,
        teams,
        players,
        champions,
        teamChamp,
        playerChamp,
        flex,
        fearlessShift,
        firstPick,
        targetBans,
        howToWin,
        macroPaths,
        macroObjectives,
        demoSeries,
        diagnostics,
    };
}
