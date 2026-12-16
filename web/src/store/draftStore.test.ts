import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEV_FIXTURE_DATA, loadDraftRoomData } from '../core/data.ts';
import type { LiveDraftRoomData } from '../core/data.ts';
import type { FearlessVariant } from '../core/rules';
import { useDraftStore } from './draftStore.ts';

vi.mock('../core/data.ts', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../core/data.ts')>();
    return {...actual, loadDraftRoomData: vi.fn()};
});

const mockedLoad = vi.mocked(loadDraftRoomData);
const initialState = useDraftStore.getState();

function makeLiveData(
    championIds: readonly string[],
    variant: FearlessVariant,
): LiveDraftRoomData {
    const baseChampion = DEV_FIXTURE_DATA.champions[0];
    if (baseChampion === undefined) {
        throw new Error('Fixture must contain champions');
    }
    const champions = championIds.map((id) => ({
        ...baseChampion,
        id,
        name: `Champion ${id}`,
        ddKey: id,
    }));
    return {
        ...DEV_FIXTURE_DATA,
        source: 'live',
        manifest: {...DEV_FIXTURE_DATA.manifest, lcs2026FearlessVariant: variant},
        champions,
    };
}

beforeEach(() => {
    mockedLoad.mockReset();
    useDraftStore.setState({
        data: DEV_FIXTURE_DATA,
        dataLoaded: false,
        opponentTeamId: initialState.opponentTeamId,
        ourSide: initialState.ourSide,
        format: initialState.format,
        variant: initialState.variant,
        variantTouched: false,
        minComfort: initialState.minComfort,
        series: initialState.series,
        lastError: null,
    });
});

describe('draftStore initData', () => {
    it('rebuilds an empty series while preserving a user-chosen variant', async () => {
        useDraftStore.getState().setVariant('team');
        const loaded = makeLiveData(['Azir', 'Vi', 'Jinx'], 'none');
        mockedLoad.mockResolvedValue(loaded);

        await useDraftStore.getState().initData();

        const state = useDraftStore.getState();
        expect(state.data).toEqual(loaded);
        expect(state.dataLoaded).toBe(true);
        expect(state.variant).toBe('team');
        expect(state.variantTouched).toBe(true);
        expect(state.series.variant).toBe('team');
        expect(state.series.events).toHaveLength(0);
        expect(state.series.championPool).toEqual(['Azir', 'Vi', 'Jinx']);
    });

    it('adopts the live manifest variant when the user has not chosen one', async () => {
        const loaded = makeLiveData(['Azir', 'Vi', 'Jinx'], 'none');
        mockedLoad.mockResolvedValue(loaded);

        await useDraftStore.getState().initData();

        const state = useDraftStore.getState();
        expect(state.variant).toBe('none');
        expect(state.variantTouched).toBe(false);
        expect(state.series.variant).toBe('none');
    });

    it('keeps the current variant for non-live data', async () => {
        useDraftStore.getState().setVariant('team');
        mockedLoad.mockResolvedValue({
            ...DEV_FIXTURE_DATA,
            manifest: {...DEV_FIXTURE_DATA.manifest, lcs2026FearlessVariant: 'none'},
        });

        await useDraftStore.getState().initData();

        const state = useDraftStore.getState();
        expect(state.variant).toBe('team');
        expect(state.series.variant).toBe('team');
    });

    it('reconciles championPool mid-draft without wiping actions', async () => {
        useDraftStore.getState().setVariant('team');
        const usedChampion = useDraftStore.getState().series.championPool[0];
        if (usedChampion === undefined) {
            throw new Error('Expected a champion in the pool');
        }
        useDraftStore.getState().draftChampion(usedChampion);
        const before = useDraftStore.getState().series;
        expect(before.events).toHaveLength(1);
        expect(before.games[0]?.actions).toHaveLength(1);

        const loaded = makeLiveData(['NewChamp', 'Azir', 'Vi'], 'none');
        mockedLoad.mockResolvedValue(loaded);

        await useDraftStore.getState().initData();

        const state = useDraftStore.getState();
        expect(state.variant).toBe('team');
        expect(state.data).toEqual(loaded);
        expect(state.dataLoaded).toBe(true);
        expect(state.series.variant).toBe('team');
        expect(state.series.events).toEqual(before.events);
        expect(state.series.cursor).toBe(before.cursor);
        expect(state.series.games[0]?.actions).toHaveLength(1);
        expect(state.series.games[0]?.actions[0]?.championId).toBe(usedChampion);
        expect(state.series.championPool).toEqual(['NewChamp', 'Azir', 'Vi', usedChampion]);
    });

    it('preserves the redo stack when events exist but cursor is zero', async () => {
        useDraftStore.getState().setVariant('team');
        const usedChampion = useDraftStore.getState().series.championPool[0];
        if (usedChampion === undefined) {
            throw new Error('Expected a champion in the pool');
        }
        useDraftStore.getState().draftChampion(usedChampion);
        useDraftStore.getState().undoAction();
        const before = useDraftStore.getState().series;
        expect(before.cursor).toBe(0);
        expect(before.events).toHaveLength(1);

        const loaded = makeLiveData(['Azir', 'Vi'], 'none');
        mockedLoad.mockResolvedValue(loaded);

        await useDraftStore.getState().initData();

        const state = useDraftStore.getState();
        expect(state.variant).toBe('team');
        expect(state.series.events).toEqual(before.events);
        expect(state.series.cursor).toBe(0);
        expect(state.series.championPool).toEqual(['Azir', 'Vi', usedChampion]);
        expect(state.series.events).toHaveLength(1);

        useDraftStore.getState().redoAction();
        expect(useDraftStore.getState().series.games[0]?.actions[0]?.championId).toBe(usedChampion);
    });
});

describe('draftStore setMinComfort', () => {
    it('ignores non-finite input and keeps the previous value', () => {
        useDraftStore.getState().setMinComfort(5);
        expect(useDraftStore.getState().minComfort).toBe(5);

        useDraftStore.getState().setMinComfort(Number.NaN);
        expect(useDraftStore.getState().minComfort).toBe(5);
        useDraftStore.getState().setMinComfort(Number.POSITIVE_INFINITY);
        expect(useDraftStore.getState().minComfort).toBe(5);
        useDraftStore.getState().setMinComfort(Number.NEGATIVE_INFINITY);
        expect(useDraftStore.getState().minComfort).toBe(5);
    });

    it('clamps finite input to the supported range', () => {
        useDraftStore.getState().setMinComfort(0);
        expect(useDraftStore.getState().minComfort).toBe(1);
        useDraftStore.getState().setMinComfort(99);
        expect(useDraftStore.getState().minComfort).toBe(10);
        useDraftStore.getState().setMinComfort(4.6);
        expect(useDraftStore.getState().minComfort).toBe(5);
    });
});
