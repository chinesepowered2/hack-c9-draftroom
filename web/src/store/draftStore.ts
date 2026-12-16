import {create} from 'zustand';
import {
    DEFAULT_OPPONENT_ID,
    DEV_FIXTURE_DATA,
    OUR_TEAM_ID,
    OUR_TEAM_NAME,
    loadDraftRoomData,
} from '../core/data.ts';
import type {DraftRoomData, TeamRecord} from '../core/data.ts';
import {
    DraftRuleError,
    applyAction,
    createSeries,
    finishGame,
    redo,
    replaceChampionPool,
    setGameFirstSelection,
    undo,
} from '../core/rules';
import type {FearlessVariant, SeriesFormat, SeriesState, Side} from '../core/rules';

const TEAM_SHORT_NAMES: Readonly<Record<string, string>> = {
    'Cloud9 Kia': 'C9',
    'Demo Opponent': 'OPP',
    LYON: 'LYON',
    'Team Liquid Alienware': 'TL',
    FlyQuest: 'FLY',
    'Shopify Rebellion': 'SR',
    Dignitas: 'DIG',
    '100 Thieves': '100T',
    Disguised: 'DSG',
    Sentinels: 'SEN',
    'G2 Esports': 'G2',
    Fnatic: 'FNC',
    'Gen.G Esports': 'GEN',
    'Hanwha Life Esports': 'HLE',
    'KT Rolster': 'KT',
    'Dplus KIA': 'DK',
    'Karmine Corp': 'KC',
    'Karmine Corp Blue': 'KCB',
    'Movistar KOI': 'MKOI',
    'Team Vitality': 'VIT',
    'Team Heretics': 'TH',
    'SK Gaming': 'SK',
    'BNK FearX': 'BFX',
    'DN FREECS': 'DNF',
    'NONGSHIM RED FORCE': 'NS',
    'OKSavingsBank BRION': 'BRO',
    'Natus Vincere': 'NAVI',
    'Vivo Keyd Stars': 'VKS',
    'Pain Gaming': 'PNG',
    'RED Kalunga': 'RED',
    'Los Ratones': 'LR',
};

function findTeam(teams: readonly TeamRecord[], teamId: string): TeamRecord | undefined {
    return teams.find((team) => team.id === teamId);
}

function defaultOpponentId(data: DraftRoomData): string {
    const preferred = findTeam(data.teams, DEFAULT_OPPONENT_ID);
    if (preferred !== undefined) {
        return preferred.id;
    }
    const opp = data.teams.find((team) => team.id !== OUR_TEAM_ID);
    return opp?.id ?? 'demo-opp';
}

function reconcileChampionPool(series: SeriesState, data: DraftRoomData): readonly string[] {
    const loaded = data.champions.map((champ) => champ.id);
    const included = new Set(loaded);
    const used = new Set<string>();
    for (const event of series.events) {
        if (event.type === 'action') {
            used.add(event.championId);
        }
    }
    for (const game of series.games) {
        for (const action of game.actions) {
            used.add(action.championId);
        }
    }
    const merged = [...loaded];
    for (const championId of series.championPool) {
        if (used.has(championId) && !included.has(championId)) {
            included.add(championId);
            merged.push(championId);
        }
    }
    return merged;
}

function buildSeries(
    data: DraftRoomData,
    opponentTeamId: string,
    ourSide: Side,
    format: SeriesFormat,
    variant: FearlessVariant,
): SeriesState {
    const ourTeam = findTeam(data.teams, OUR_TEAM_ID)?.name ?? OUR_TEAM_NAME;
    const oppTeam = findTeam(data.teams, opponentTeamId)?.name ?? 'Demo Opponent';
    const blueTeam = ourSide === 'blue' ? ourTeam : oppTeam;
    const redTeam = ourSide === 'red' ? ourTeam : oppTeam;
    return createSeries({
        format,
        variant,
        blueTeam,
        redTeam,
        championPool: data.champions.map((champ) => champ.id),
    });
}

export interface DraftStoreState {
    readonly data: DraftRoomData;
    readonly dataLoaded: boolean;
    readonly opponentTeamId: string;
    readonly ourSide: Side;
    readonly format: SeriesFormat;
    readonly variant: FearlessVariant;
    readonly variantTouched: boolean;
    readonly minComfort: number;
    readonly series: SeriesState;
    readonly lastError: string | null;
    readonly initData: () => Promise<void>;
    readonly setOpponent: (teamId: string) => void;
    readonly setOurSide: (side: Side) => void;
    readonly setFormat: (format: SeriesFormat) => void;
    readonly setVariant: (variant: FearlessVariant) => void;
    readonly setMinComfort: (minComfort: number) => void;
    readonly setFirstSelection: (side: Side) => void;
    readonly draftChampion: (championId: string) => void;
    readonly recordGameWinner: (winnerSide: Side) => void;
    readonly undoAction: () => void;
    readonly redoAction: () => void;
    readonly resetSeries: () => void;
    readonly clearError: () => void;
}

const initialOpponentId = defaultOpponentId(DEV_FIXTURE_DATA);
const initialFormat: SeriesFormat = 'bo5';
const initialVariant: FearlessVariant = 'global';
const initialOurSide: Side = 'blue';

export const useDraftStore = create<DraftStoreState>((set, get) => ({
    data: DEV_FIXTURE_DATA,
    dataLoaded: false,
    opponentTeamId: initialOpponentId,
    ourSide: initialOurSide,
    format: initialFormat,
    variant: initialVariant,
    variantTouched: false,
    minComfort: 3,
    series: buildSeries(
        DEV_FIXTURE_DATA,
        initialOpponentId,
        initialOurSide,
        initialFormat,
        initialVariant,
    ),
    lastError: null,

    initData: async () => {
        const loaded = await loadDraftRoomData();
        const state = get();
        const nextOpponent =
            findTeam(loaded.teams, state.opponentTeamId) !== undefined
                ? state.opponentTeamId
                : defaultOpponentId(loaded);

        if (state.series.events.length === 0) {
            const nextVariant =
                state.variantTouched || loaded.source !== 'live'
                    ? state.variant
                    : loaded.manifest.lcs2026FearlessVariant;
            set({
                data: loaded,
                dataLoaded: true,
                opponentTeamId: nextOpponent,
                variant: nextVariant,
                series: buildSeries(loaded, nextOpponent, state.ourSide, state.format, nextVariant),
            });
        } else {
            const nextPool = reconcileChampionPool(state.series, loaded);
            set({
                data: loaded,
                dataLoaded: true,
                series: replaceChampionPool(state.series, nextPool),
            });
        }
    },

    setOpponent: (teamId) => {
        const state = get();
        set({
            opponentTeamId: teamId,
            series: buildSeries(state.data, teamId, state.ourSide, state.format, state.variant),
            lastError: null,
        });
    },

    setOurSide: (side) => {
        const state = get();
        set({
            ourSide: side,
            series: buildSeries(state.data, state.opponentTeamId, side, state.format, state.variant),
            lastError: null,
        });
    },

    setFormat: (format) => {
        const state = get();
        set({
            format,
            series: buildSeries(state.data, state.opponentTeamId, state.ourSide, format, state.variant),
            lastError: null,
        });
    },

    setVariant: (variant) => {
        const state = get();
        set({
            variant,
            variantTouched: true,
            series: buildSeries(state.data, state.opponentTeamId, state.ourSide, state.format, variant),
            lastError: null,
        });
    },

    setMinComfort: (minComfort) => {
        if (!Number.isFinite(minComfort)) {
            return;
        }
        const clamped = Math.max(1, Math.min(10, Math.round(minComfort)));
        set({minComfort: clamped});
    },

    setFirstSelection: (side) => {
        const state = get();
        try {
            const next = setGameFirstSelection(state.series, side);
            set({series: next, lastError: null});
        } catch (err: unknown) {
            const message =
                err instanceof DraftRuleError ? err.message : 'Unable to change first selection.';
            set({lastError: message});
        }
    },

    draftChampion: (championId) => {
        const state = get();
        try {
            const next = applyAction(state.series, championId);
            set({series: next, lastError: null});
        } catch (err: unknown) {
            const message =
                err instanceof DraftRuleError ? err.message : 'Unable to apply draft action.';
            set({lastError: message});
        }
    },

    recordGameWinner: (winnerSide) => {
        const state = get();
        try {
            const next = finishGame(state.series, winnerSide);
            set({series: next, lastError: null});
        } catch (err: unknown) {
            const message =
                err instanceof DraftRuleError ? err.message : 'Unable to finish game.';
            set({lastError: message});
        }
    },

    undoAction: () => {
        const state = get();
        set({series: undo(state.series), lastError: null});
    },

    redoAction: () => {
        const state = get();
        set({series: redo(state.series), lastError: null});
    },

    resetSeries: () => {
        const state = get();
        set({
            series: buildSeries(
                state.data,
                state.opponentTeamId,
                state.ourSide,
                state.format,
                state.variant,
            ),
            lastError: null,
        });
    },

    clearError: () => {
        set({lastError: null});
    },
}));

export function getTeamShortName(_data: DraftRoomData, teamName: string): string {
    const known = TEAM_SHORT_NAMES[teamName];
    if (known !== undefined) {
        return known;
    }
    const trimmed = teamName.trim();
    if (trimmed.length <= 4) {
        return trimmed.toUpperCase();
    }
    const compact = trimmed.replace(/[^A-Za-z0-9]/g, '');
    return (compact.length > 0 ? compact : trimmed).slice(0, 3).toUpperCase();
}
