import {readFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {performance} from 'node:perf_hooks';
import {describe, expect, it} from 'vitest';
import {applyAction, createSeries, finishGame} from '../rules';
import {
    EMPTY_CHAMP_STRENGTH,
    EMPTY_MATCHUPS,
    FEATURE_NAMES,
    buildFeatures,
    champStrengthRate,
    loadWinModelArtifacts,
    lookupMatchupEdge,
    parseChampStrengthDataset,
    parseEloDataset,
    parseMatchupsDataset,
    parseWinModelArtifact,
    predict,
    selectWinProbability,
} from './index.ts';
import type {
    CanonicalRole,
    ChampStrengthDataset,
    ChampionMeta,
    DraftPickInput,
    MatchupsDataset,
    PlayerComfortEntry,
    WinFeatureInput,
    WinModelDatasets,
} from './types.ts';
import type {WinSelectorContext} from './selector.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_DATA_DIR = resolve(HERE, '../../../public/data');
const PARITY_FIXTURE_PATH = resolve(HERE, '__fixtures__/parity.json');

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
    return typeof value === 'string';
}

function isNumber(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
}

function parseCanonicalRole(raw: unknown): CanonicalRole | undefined {
    switch (raw) {
        case 'top':
        case 'jungle':
        case 'mid':
        case 'bot':
        case 'support':
            return raw;
        default:
            return undefined;
    }
}

function readJson(filePath: string): unknown {
    return JSON.parse(readFileSync(filePath, 'utf-8'));
}

function parseChampionsMap(raw: unknown): ReadonlyMap<string, ChampionMeta> {
    const map = new Map<string, ChampionMeta>();
    if (!Array.isArray(raw)) {
        return map;
    }
    for (const item of raw) {
        if (!isRecord(item)) {
            continue;
        }
        const id = item['id'];
        const partype = item['partype'];
        const rawTags = item['tags'];
        if (!isString(id) || !isString(partype) || !Array.isArray(rawTags)) {
            continue;
        }
        const tags: string[] = [];
        for (const t of rawTags) {
            if (isString(t)) {
                tags.push(t);
            }
        }
        map.set(id, {id, tags, partype});
    }
    return map;
}

function parsePlayerComfortMap(
    raw: unknown,
): ReadonlyMap<string, ReadonlyMap<string, PlayerComfortEntry>> {
    const map = new Map<string, Map<string, PlayerComfortEntry>>();
    if (!isRecord(raw) || !Array.isArray(raw['rows'])) {
        return map;
    }
    for (const row of raw['rows']) {
        if (!Array.isArray(row) || row.length < 9) {
            continue;
        }
        const playerId: unknown = row[0];
        const championId: unknown = row[2];
        const rwGames: unknown = row[7];
        const rwWins: unknown = row[8];
        if (!isString(playerId) || !isString(championId) || !isNumber(rwGames) || !isNumber(rwWins)) {
            continue;
        }
        let champMap = map.get(playerId);
        if (champMap === undefined) {
            champMap = new Map<string, PlayerComfortEntry>();
            map.set(playerId, champMap);
        }
        const prev = champMap.get(championId);
        if (prev === undefined) {
            champMap.set(championId, {rwGames, rwWins});
        } else {
            champMap.set(championId, {
                rwGames: prev.rwGames + rwGames,
                rwWins: prev.rwWins + rwWins,
            });
        }
    }
    return map;
}

interface ParityCase {
    readonly id: string;
    readonly pickStep: number;
    readonly input: WinFeatureInput;
    readonly expectedFeatures: readonly number[];
    readonly expectedPrediction: { readonly p: number; readonly lo: number; readonly hi: number };
}

function parsePickList(raw: unknown): readonly DraftPickInput[] {
    if (!Array.isArray(raw)) {
        return [];
    }
    const out: DraftPickInput[] = [];
    for (const item of raw) {
        if (!isRecord(item) || !isString(item['championId'])) {
            continue;
        }
        const playerId = item['playerId'];
        const role = parseCanonicalRole(item['role']);
        out.push({
            championId: item['championId'],
            ...(isString(playerId) ? {playerId} : {}),
            ...(role !== undefined ? {role} : {}),
        });
    }
    return out;
}

function parseStringList(raw: unknown): readonly string[] {
    if (!Array.isArray(raw)) {
        return [];
    }
    const out: string[] = [];
    for (const item of raw) {
        if (isString(item)) {
            out.push(item);
        }
    }
    return out;
}

function parseNumberList(raw: unknown): readonly number[] {
    if (!Array.isArray(raw)) {
        return [];
    }
    const out: number[] = [];
    for (const item of raw) {
        if (isNumber(item)) {
            out.push(item);
        }
    }
    return out;
}

function loadParityCases(): readonly ParityCase[] {
    const raw = readJson(PARITY_FIXTURE_PATH);
    if (!isRecord(raw) || !Array.isArray(raw['cases'])) {
        throw new Error('Invalid parity.json fixture');
    }
    const cases: ParityCase[] = [];
    for (const item of raw['cases']) {
        if (!isRecord(item) || !isRecord(item['input']) || !isRecord(item['expectedPrediction'])) {
            continue;
        }
        const id = item['id'];
        const pickStep = item['pickStep'];
        const inp = item['input'];
        const pred = item['expectedPrediction'];
        const blueTeamId = inp['blueTeamId'];
        const redTeamId = inp['redTeamId'];
        const gameNumber = inp['gameNumber'];
        const fsRaw = inp['firstSelectionSide'];
        const patch = inp['patch'];
        const p = pred['p'];
        const lo = pred['lo'];
        const hi = pred['hi'];

        if (
            !isString(id) ||
            !isNumber(pickStep) ||
            !isString(blueTeamId) ||
            !isString(redTeamId) ||
            !isNumber(gameNumber) ||
            (fsRaw !== 'blue' && fsRaw !== 'red') ||
            !isString(patch) ||
            !isNumber(p) ||
            !isNumber(lo) ||
            !isNumber(hi)
        ) {
            continue;
        }

        cases.push({
            id,
            pickStep,
            input: {
                blueTeamId,
                redTeamId,
                gameNumber,
                firstSelectionSide: fsRaw,
                patch,
                bluePicks: parsePickList(inp['bluePicks']),
                redPicks: parsePickList(inp['redPicks']),
                bans: parseStringList(inp['bans']),
                lockedOutChampions: parseStringList(inp['lockedOutChampions']),
                blueRoster: parseStringList(inp['blueRoster']),
                redRoster: parseStringList(inp['redRoster']),
            },
            expectedFeatures: parseNumberList(item['expectedFeatures']),
            expectedPrediction: {p, lo, hi},
        });
    }
    return cases;
}

function loadRealDatasets(): WinModelDatasets {
    const model = parseWinModelArtifact(readJson(resolve(WEB_DATA_DIR, 'model.json')));
    const elo = parseEloDataset(readJson(resolve(WEB_DATA_DIR, 'elo.json')));
    const champStrength = parseChampStrengthDataset(
        readJson(resolve(WEB_DATA_DIR, 'champ_strength.json')),
    );
    const matchups = parseMatchupsDataset(readJson(resolve(WEB_DATA_DIR, 'matchups.json')));
    const championsById = parseChampionsMap(readJson(resolve(WEB_DATA_DIR, 'champions.json')));
    const playerComfort = parsePlayerComfortMap(readJson(resolve(WEB_DATA_DIR, 'player_champ.json')));

    if (model === null || elo === null || champStrength === null || matchups === null) {
        throw new Error('Failed to parse real exported win model JSON files');
    }

    return {
        model,
        elo,
        champStrength,
        matchups,
        championsById,
        playerComfort,
    };
}

describe('winmodel Python-to-TypeScript parity', () => {
    it('reproduces all 12 real-derived feature vectors and calibrated probabilities within 1e-6', () => {
        const datasets = loadRealDatasets();
        const model = datasets.model;
        expect(model).not.toBeNull();
        if (model === null) {
            return;
        }

        const cases = loadParityCases();
        expect(cases.length).toBe(12);
        expect(model.featureNames).toEqual(FEATURE_NAMES);
        expect(model.ensembleSize).toBe(24);
        expect(model.members.length).toBe(24);

        for (const c of cases) {
            const features = buildFeatures(c.input, datasets);
            expect(features.length).toBe(FEATURE_NAMES.length);
            expect(c.expectedFeatures.length).toBe(FEATURE_NAMES.length);

            for (let i = 0; i < features.length; i += 1) {
                const actual = features[i] ?? Number.NaN;
                const expected = c.expectedFeatures[i] ?? Number.NaN;
                expect(Math.abs(actual - expected), `${c.id} feature[${i}] (${FEATURE_NAMES[i] ?? ''})`).toBeLessThan(
                    1e-9,
                );
            }

            const pred = predict(features, model);
            expect(Math.abs(pred.p - c.expectedPrediction.p), `${c.id} p`).toBeLessThan(1e-6);
            expect(Math.abs(pred.lo - c.expectedPrediction.lo), `${c.id} lo`).toBeLessThan(1e-6);
            expect(Math.abs(pred.hi - c.expectedPrediction.hi), `${c.id} hi`).toBeLessThan(1e-6);
            expect(pred.lo).toBeLessThanOrEqual(pred.p);
            expect(pred.p).toBeLessThanOrEqual(pred.hi);
        }
    });

    it('runs B=24 ensemble inference well under 2ms per prediction', () => {
        const datasets = loadRealDatasets();
        const model = datasets.model;
        expect(model).not.toBeNull();
        if (model === null) {
            return;
        }
        const cases = loadParityCases();
        const sampleFeatures = cases[0]?.expectedFeatures ?? [];

        // Warm up JIT
        for (let i = 0; i < 50; i += 1) {
            predict(sampleFeatures, model);
        }

        const iterations = 1000;
        const start = performance.now();
        for (let i = 0; i < iterations; i += 1) {
            predict(sampleFeatures, model);
        }
        const avgMs = (performance.now() - start) / iterations;
        expect(avgMs).toBeLessThan(2.0);
    });
});

describe('buildFeatures edge cases', () => {
    const emptyDatasets: WinModelDatasets = {
        model: null,
        elo: {},
        champStrength: EMPTY_CHAMP_STRENGTH,
        matchups: EMPTY_MATCHUPS,
        championsById: new Map(),
        playerComfort: new Map(),
    };

    it('handles empty draft and missing datasets with finite neutral priors', () => {
        const features = buildFeatures(
            {
                blueTeamId: 'unknown-blue',
                redTeamId: 'unknown-red',
                gameNumber: 1,
                firstSelectionSide: 'blue',
                patch: '16.10',
                bluePicks: [],
                redPicks: [],
                bans: [],
                lockedOutChampions: [],
            },
            emptyDatasets,
        );

        expect(features.length).toBe(FEATURE_NAMES.length);
        for (const v of features) {
            expect(Number.isFinite(v)).toBe(true);
        }
        expect(features[0]).toBe(0); // elo_diff
        expect(features[1]).toBe(1); // first_selection_blue
        expect(features[2]).toBe(0); // champ_strength_diff
        expect(features[21]).toBe(0); // matchup_edge
        expect(features[22]).toBe(1); // game_number
    });

    it('handles unknown champions without NaNs or exceptions', () => {
        const features = buildFeatures(
            {
                blueTeamId: 'T1',
                redTeamId: 'T2',
                gameNumber: 3,
                firstSelectionSide: 'red',
                patch: '99.9',
                bluePicks: [{championId: 'nonexistent-champ-1', playerId: 'p1', role: 'mid'}],
                redPicks: [{championId: 'nonexistent-champ-2', playerId: 'p2', role: 'mid'}],
                bans: ['nonexistent-ban'],
                lockedOutChampions: ['nonexistent-lock'],
                blueRoster: ['p1'],
                redRoster: ['p2'],
            },
            emptyDatasets,
        );

        expect(features.length).toBe(FEATURE_NAMES.length);
        for (const v of features) {
            expect(Number.isFinite(v)).toBe(true);
        }
        expect(features[1]).toBe(0); // red first selection
        expect(features[22]).toBe(3); // game 3
    });

    it('applies patch-to-season fallback and matchup antisymmetry', () => {
        const cs: ChampStrengthDataset = {
            minPatchGames: 30,
            shrinkageK: 20,
            byPatch: {
                '16.2': {
                    cHot: [30, 24],
                    cLow: [29, 29],
                },
            },
            bySeason: {
                '16': {
                    cLow: [40, 20],
                },
            },
            overall: {
                cLegacy: [10, 8],
            },
        };
        expect(champStrengthRate('cHot', '16.2', cs)).toBeCloseTo(34 / 50, 12);
        expect(champStrengthRate('cLow', '16.2', cs)).toBeCloseTo(30 / 60, 12);
        expect(champStrengthRate('cLegacy', '17.1', cs)).toBeCloseTo(18 / 30, 12);
        expect(champStrengthRate('cMissing', '16.2', cs)).toBe(0.5);

        const m: MatchupsDataset = {
            minGames: 3,
            shrinkageK: 10,
            byRole: {
                top: {},
                jungle: {},
                mid: {
                    'cA|cB': [10, 8],
                    'cA|cSmall': [2, 2],
                },
                bot: {},
                support: {},
            },
        };
        const ab = lookupMatchupEdge('mid', 'cA', 'cB', m);
        const ba = lookupMatchupEdge('mid', 'cB', 'cA', m);
        expect(ab).toBeCloseTo(13 / 20 - 0.5, 12);
        expect(ba).toBeCloseTo(-ab, 12);
        expect(lookupMatchupEdge('mid', 'cA', 'cSmall', m)).toBe(0);
    });
});

describe('loadWinModelArtifacts feature detection', () => {
    it('gracefully degrades when model files are missing (404)', async () => {
        const mockFetch: typeof fetch = () =>
            Promise.resolve(new Response('Not Found', {status: 404}));

        const result = await loadWinModelArtifacts({baseUrl: '/data', fetchFn: mockFetch});
        expect(result.model).toBeNull();
        expect(Object.keys(result.elo)).toHaveLength(0);
        expect(result.diagnostics.length).toBe(4);
    });

    it('loads valid artifacts from fetch responses', async () => {
        const files: Readonly<Record<string, string>> = {
            '/data/model.json': readFileSync(resolve(WEB_DATA_DIR, 'model.json'), 'utf-8'),
            '/data/elo.json': readFileSync(resolve(WEB_DATA_DIR, 'elo.json'), 'utf-8'),
            '/data/champ_strength.json': readFileSync(
                resolve(WEB_DATA_DIR, 'champ_strength.json'),
                'utf-8',
            ),
            '/data/matchups.json': readFileSync(resolve(WEB_DATA_DIR, 'matchups.json'), 'utf-8'),
        };
        const mockFetch: typeof fetch = (input) => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
            const body = files[url];
            if (body === undefined) {
                return Promise.resolve(new Response('Not Found', {status: 404}));
            }
            return Promise.resolve(
                new Response(body, {
                    status: 200,
                    headers: {'content-type': 'application/json'},
                }),
            );
        };

        const result = await loadWinModelArtifacts({baseUrl: '/data', fetchFn: mockFetch});
        expect(result.model).not.toBeNull();
        expect(result.diagnostics).toHaveLength(0);
        expect(Object.keys(result.elo).length).toBeGreaterThan(10);
    });
});

describe('selectWinProbability pure selector', () => {
    it('tracks live p, lo, hi, delta across draft actions and Fearless game transitions', () => {
        const datasets = loadRealDatasets();
        const champIds = Array.from(datasets.championsById.keys()).slice(0, 30);
        expect(champIds.length).toBe(30);

        let state = createSeries({
            format: 'bo3',
            variant: 'global',
            blueTeam: 'Cloud9 Kia',
            redTeam: 'LYON',
            championPool: champIds,
        });

        const ctx: WinSelectorContext = {
            blueTeamId: '47351',
            redTeamId: '54198',
            patch: '16.10',
            firstSelectionSide: 'blue',
        };

        const initial = selectWinProbability(state, datasets, ctx);
        expect(initial.available).toBe(true);
        expect(initial.delta).toBeNull();
        expect(initial.lastActionChampionId).toBeNull();
        expect(initial.lo).toBeLessThanOrEqual(initial.p);
        expect(initial.p).toBeLessThanOrEqual(initial.hi);

        // Apply 6 bans + 1 pick (7 actions)
        let prevP = initial.p;
        for (let i = 0; i < 7; i += 1) {
            const cid = champIds[i];
            expect(cid).toBeDefined();
            if (cid === undefined) {
                return;
            }
            state = applyAction(state, cid);
            const reading = selectWinProbability(state, datasets, ctx);
            expect(reading.available).toBe(true);
            expect(reading.lastActionChampionId).toBe(cid);
            expect(reading.delta).not.toBeNull();
            expect(reading.delta ?? Number.NaN).toBeCloseTo(reading.p - prevP, 12);
            prevP = reading.p;
        }

        // Complete Game 1 (20 total actions) and finish game to enter Game 2
        for (let i = 7; i < 20; i += 1) {
            const cid = champIds[i];
            if (cid !== undefined) {
                state = applyAction(state, cid);
            }
        }
        state = finishGame(state, 'blue');
        const g2Start = selectWinProbability(state, datasets, ctx);
        expect(g2Start.available).toBe(true);
        expect(g2Start.delta).toBeNull();
        expect(g2Start.p).toBeGreaterThan(0);
        expect(g2Start.p).toBeLessThan(1);
    });

    it('returns unavailable neutral reading when model is null', () => {
        const state = createSeries({
            format: 'bo1',
            variant: 'none',
            blueTeam: 'A',
            redTeam: 'B',
            championPool: ['c1', 'c2'],
        });
        const reading = selectWinProbability(state, {
            model: null,
            elo: {},
            champStrength: EMPTY_CHAMP_STRENGTH,
            matchups: EMPTY_MATCHUPS,
            championsById: new Map(),
            playerComfort: new Map(),
        });
        expect(reading.available).toBe(false);
        expect(reading.p).toBe(0.5);
        expect(reading.delta).toBeNull();
    });
});
