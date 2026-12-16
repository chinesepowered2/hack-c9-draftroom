import type {DraftRoomData} from '../data.ts';
import type {Role} from '../rules';
import {
    CHAMP_PATCH_MIN_GAMES,
    CHAMP_STRENGTH_K,
    EMPTY_CHAMP_STRENGTH,
    EMPTY_MATCHUPS,
    MATCHUP_K,
    MATCHUP_MIN_GAMES,
} from './features.ts';
import {CANONICAL_ROLES} from './types.ts';
import type {
    CalibrationBin,
    CanonicalRole,
    ChampStrengthDataset,
    ChampionMeta,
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
    WinModelArtifact,
    WinModelDatasets,
    WinModelDiagnostic,
} from './types.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
}

function isString(value: unknown): value is string {
    return typeof value === 'string';
}

function parseStringArray(value: unknown): readonly string[] | null {
    if (!Array.isArray(value)) {
        return null;
    }
    const out: string[] = [];
    for (const item of value) {
        if (!isString(item)) {
            return null;
        }
        out.push(item);
    }
    return out;
}

function parseNumberArray(value: unknown): readonly number[] | null {
    if (!Array.isArray(value)) {
        return null;
    }
    const out: number[] = [];
    for (const item of value) {
        if (!isFiniteNumber(item)) {
            return null;
        }
        out.push(item);
    }
    return out;
}

function parseGamesWinsPair(value: unknown): GamesWinsPair | null {
    if (!Array.isArray(value) || value.length !== 2) {
        return null;
    }
    const g: unknown = value[0];
    const w: unknown = value[1];
    if (!isFiniteNumber(g) || !isFiniteNumber(w)) {
        return null;
    }
    return [g, w];
}

function parseGamesWinsMap(value: unknown): Readonly<Record<string, GamesWinsPair>> | null {
    if (!isRecord(value)) {
        return null;
    }
    const out: Record<string, GamesWinsPair> = {};
    for (const [key, rawPair] of Object.entries(value)) {
        const pair = parseGamesWinsPair(rawPair);
        if (pair !== null) {
            out[key] = pair;
        }
    }
    return out;
}

function parseCalibrationBin(value: unknown): CalibrationBin | null {
    if (!isRecord(value)) {
        return null;
    }
    const binLow = value['binLow'];
    const binHigh = value['binHigh'];
    const count = value['count'];
    const meanPredicted = value['meanPredicted'];
    const empiricalRate = value['empiricalRate'];
    if (
        !isFiniteNumber(binLow) ||
        !isFiniteNumber(binHigh) ||
        !isFiniteNumber(count) ||
        !isFiniteNumber(meanPredicted) ||
        !isFiniteNumber(empiricalRate)
    ) {
        return null;
    }
    return {binLow, binHigh, count, meanPredicted, empiricalRate};
}

function parseMetricsSplit(value: unknown): MetricsSplit | null {
    if (!isRecord(value)) {
        return null;
    }
    const n = value['n'];
    const accuracy = value['accuracy'];
    const logLoss = value['logLoss'];
    const brier = value['brier'];
    const ece = value['ece'];
    const calibrationSlope = value['calibrationSlope'];
    if (
        !isFiniteNumber(n) ||
        !isFiniteNumber(accuracy) ||
        !isFiniteNumber(logLoss) ||
        !isFiniteNumber(brier) ||
        !isFiniteNumber(ece) ||
        !isFiniteNumber(calibrationSlope)
    ) {
        return null;
    }

    const rawBandWidth = value['meanBandWidth'];
    const rawBins = value['calibrationBins'];
    let calibrationBins: readonly CalibrationBin[] | undefined;
    if (Array.isArray(rawBins)) {
        const parsedBins: CalibrationBin[] = [];
        for (const item of rawBins) {
            const bin = parseCalibrationBin(item);
            if (bin !== null) {
                parsedBins.push(bin);
            }
        }
        calibrationBins = parsedBins;
    }

    return {
        n,
        accuracy,
        logLoss,
        brier,
        ece,
        calibrationSlope,
        ...(isFiniteNumber(rawBandWidth) ? {meanBandWidth: rawBandWidth} : {}),
        ...(calibrationBins !== undefined ? {calibrationBins} : {}),
    };
}

function parseModelConstants(value: unknown): ModelConstants | null {
    if (!isRecord(value)) {
        return null;
    }
    const eloStart = value['eloStart'];
    const eloK = value['eloK'];
    const eloHalfLifeDays = value['eloHalfLifeDays'];
    const champStrengthK = value['champStrengthK'];
    const champPatchMinGames = value['champPatchMinGames'];
    const comfortHalfLifeDays = value['comfortHalfLifeDays'];
    const comfortK = value['comfortK'];
    const comfortTopN = value['comfortTopN'];
    const matchupK = value['matchupK'];
    const matchupMinGames = value['matchupMinGames'];
    const sigmoidClip = value['sigmoidClip'];

    if (
        !isFiniteNumber(eloStart) ||
        !isFiniteNumber(eloK) ||
        !isFiniteNumber(eloHalfLifeDays) ||
        !isFiniteNumber(champStrengthK) ||
        !isFiniteNumber(champPatchMinGames) ||
        !isFiniteNumber(comfortHalfLifeDays) ||
        !isFiniteNumber(comfortK) ||
        !isFiniteNumber(comfortTopN) ||
        !isFiniteNumber(matchupK) ||
        !isFiniteNumber(matchupMinGames) ||
        !isFiniteNumber(sigmoidClip)
    ) {
        return null;
    }

    return {
        eloStart,
        eloK,
        eloHalfLifeDays,
        champStrengthK,
        champPatchMinGames,
        comfortHalfLifeDays,
        comfortK,
        comfortTopN,
        matchupK,
        matchupMinGames,
        sigmoidClip,
    };
}

function parseModelScaler(value: unknown, expectedLen: number): ModelScaler | null {
    if (!isRecord(value)) {
        return null;
    }
    const mu = parseNumberArray(value['mu']);
    const sigma = parseNumberArray(value['sigma']);
    if (mu === null || sigma === null || mu.length !== expectedLen || sigma.length !== expectedLen) {
        return null;
    }
    return {mu, sigma};
}

function parseModelMember(value: unknown, expectedLen: number): ModelMember | null {
    if (!isRecord(value)) {
        return null;
    }
    const coef = parseNumberArray(value['coef']);
    const intercept = value['intercept'];
    const calA = value['calA'];
    const calB = value['calB'];
    if (
        coef?.length !== expectedLen ||
        !isFiniteNumber(intercept) ||
        !isFiniteNumber(calA) ||
        !isFiniteNumber(calB)
    ) {
        return null;
    }
    return {coef, intercept, calA, calB};
}

function parseHoldoutWindow(value: unknown): HoldoutWindow | null {
    if (!isRecord(value)) {
        return null;
    }
    const trainGames = value['trainGames'];
    const holdoutGames = value['holdoutGames'];
    const trainStartDate = value['trainStartDate'];
    const trainEndDate = value['trainEndDate'];
    const holdoutStartDate = value['holdoutStartDate'];
    const holdoutEndDate = value['holdoutEndDate'];
    if (
        !isFiniteNumber(trainGames) ||
        !isFiniteNumber(holdoutGames) ||
        !isString(trainStartDate) ||
        !isString(trainEndDate) ||
        !isString(holdoutStartDate) ||
        !isString(holdoutEndDate)
    ) {
        return null;
    }
    const innerTrainGames = value['innerTrainGames'];
    const innerValGames = value['innerValGames'];
    return {
        trainGames,
        holdoutGames,
        trainStartDate,
        trainEndDate,
        holdoutStartDate,
        holdoutEndDate,
        ...(isFiniteNumber(innerTrainGames) ? {innerTrainGames} : {}),
        ...(isFiniteNumber(innerValGames) ? {innerValGames} : {}),
    };
}

export function parseWinModelArtifact(raw: unknown): WinModelArtifact | null {
    if (!isRecord(raw)) {
        return null;
    }
    const specVersion = raw['specVersion'];
    const trainedAt = raw['trainedAt'];
    const selectedC = raw['selectedC'];
    const ensembleSize = raw['ensembleSize'];
    const featureNames = parseStringArray(raw['featureNames']);
    const engageTags = parseStringArray(raw['engageTags']);
    const constants = parseModelConstants(raw['constants']);
    const holdoutWindow = parseHoldoutWindow(raw['holdoutWindow']);
    const rawMetrics = raw['metrics'];

    if (
        !isString(specVersion) ||
        !isString(trainedAt) ||
        !isFiniteNumber(selectedC) ||
        !isFiniteNumber(ensembleSize) ||
        featureNames === null ||
        featureNames.length === 0 ||
        engageTags === null ||
        constants === null ||
        holdoutWindow === null ||
        !isRecord(rawMetrics)
    ) {
        return null;
    }

    const scaler = parseModelScaler(raw['scaler'], featureNames.length);
    if (scaler === null) {
        return null;
    }

    const rawMembers = raw['members'];
    if (!Array.isArray(rawMembers) || rawMembers.length === 0) {
        return null;
    }
    const members: ModelMember[] = [];
    for (const item of rawMembers) {
        const m = parseModelMember(item, featureNames.length);
        if (m === null) {
            return null;
        }
        members.push(m);
    }

    const fullDraft = parseMetricsSplit(rawMetrics['fullDraft']);
    const prefix5 = parseMetricsSplit(rawMetrics['prefix5']);
    const eloBaseline = parseMetricsSplit(rawMetrics['eloBaseline']);
    if (fullDraft === null || prefix5 === null || eloBaseline === null) {
        return null;
    }

    return {
        specVersion,
        trainedAt,
        selectedC,
        ensembleSize,
        featureNames,
        engageTags,
        constants,
        scaler,
        members,
        holdoutWindow,
        metrics: {
            fullDraft,
            prefix5,
            eloBaseline,
        },
    };
}

export function parseEloDataset(raw: unknown): EloDataset | null {
    if (!isRecord(raw)) {
        return null;
    }
    const out: Record<string, TeamEloEntry> = {};
    for (const [teamId, entry] of Object.entries(raw)) {
        if (!isRecord(entry)) {
            continue;
        }
        const elo = entry['elo'];
        const games = entry['games'];
        const lastPlayed = entry['lastPlayed'];
        if (isFiniteNumber(elo) && isFiniteNumber(games) && isString(lastPlayed)) {
            out[teamId] = {elo, games, lastPlayed};
        }
    }
    return out;
}

export function parseChampStrengthDataset(raw: unknown): ChampStrengthDataset | null {
    if (!isRecord(raw)) {
        return null;
    }
    const minPatchGames = raw['minPatchGames'];
    const shrinkageK = raw['shrinkageK'];
    const rawByPatch = raw['byPatch'];
    const rawBySeason = raw['bySeason'];
    const rawOverall = raw['overall'];

    if (!isRecord(rawByPatch) || !isRecord(rawBySeason)) {
        return null;
    }
    const overall = parseGamesWinsMap(rawOverall);
    if (overall === null) {
        return null;
    }

    const byPatch: Record<string, Readonly<Record<string, GamesWinsPair>>> = {};
    for (const [patchKey, patchMap] of Object.entries(rawByPatch)) {
        const parsed = parseGamesWinsMap(patchMap);
        if (parsed !== null) {
            byPatch[patchKey] = parsed;
        }
    }

    const bySeason: Record<string, Readonly<Record<string, GamesWinsPair>>> = {};
    for (const [seasonKey, seasonMap] of Object.entries(rawBySeason)) {
        const parsed = parseGamesWinsMap(seasonMap);
        if (parsed !== null) {
            bySeason[seasonKey] = parsed;
        }
    }

    return {
        minPatchGames: isFiniteNumber(minPatchGames) ? minPatchGames : CHAMP_PATCH_MIN_GAMES,
        shrinkageK: isFiniteNumber(shrinkageK) ? shrinkageK : CHAMP_STRENGTH_K,
        byPatch,
        bySeason,
        overall,
    };
}

export function parseMatchupsDataset(raw: unknown): MatchupsDataset | null {
    if (!isRecord(raw)) {
        return null;
    }
    const minGames = raw['minGames'];
    const shrinkageK = raw['shrinkageK'];
    const rawByRole = raw['byRole'];
    if (!isRecord(rawByRole)) {
        return null;
    }

    const top = parseGamesWinsMap(rawByRole['top']) ?? {};
    const jungle = parseGamesWinsMap(rawByRole['jungle']) ?? {};
    const mid = parseGamesWinsMap(rawByRole['mid']) ?? {};
    const bot = parseGamesWinsMap(rawByRole['bot']) ?? {};
    const support = parseGamesWinsMap(rawByRole['support']) ?? {};

    return {
        minGames: isFiniteNumber(minGames) ? minGames : MATCHUP_MIN_GAMES,
        shrinkageK: isFiniteNumber(shrinkageK) ? shrinkageK : MATCHUP_K,
        byRole: {
            top,
            jungle,
            mid,
            bot,
            support,
        },
    };
}

export interface LoadWinModelOptions {
    readonly baseUrl?: string;
    readonly fetchFn?: typeof fetch;
}

type FetchJsonResult =
    | { readonly ok: true; readonly data: unknown }
    | { readonly ok: false; readonly reason: string };

async function fetchJsonOptional(url: string, fetchFn: typeof fetch): Promise<FetchJsonResult> {
    try {
        const response = await fetchFn(url);
        if (!response.ok) {
            return {ok: false, reason: `HTTP ${response.status}`};
        }
        const data: unknown = await response.json();
        return {ok: true, data};
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Network error';
        return {ok: false, reason: message};
    }
}

function joinBaseUrl(baseUrl: string, file: string): string {
    const trimmed = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
    return `${trimmed}/${file}`;
}

export async function loadWinModelArtifacts(
    options?: LoadWinModelOptions,
): Promise<LoadedWinModelArtifacts> {
    const baseUrl = options?.baseUrl ?? '/data';
    const fetchFn = options?.fetchFn ?? globalThis.fetch;
    const diagnostics: WinModelDiagnostic[] = [];

    if (typeof fetchFn !== 'function') {
        diagnostics.push({file: 'model.json', reason: 'fetch unavailable in environment'});
        return {
            model: null,
            elo: {},
            champStrength: EMPTY_CHAMP_STRENGTH,
            matchups: EMPTY_MATCHUPS,
            diagnostics,
        };
    }

    const [modelRes, eloRes, csRes, matchupsRes] = await Promise.all([
        fetchJsonOptional(joinBaseUrl(baseUrl, 'model.json'), fetchFn),
        fetchJsonOptional(joinBaseUrl(baseUrl, 'elo.json'), fetchFn),
        fetchJsonOptional(joinBaseUrl(baseUrl, 'champ_strength.json'), fetchFn),
        fetchJsonOptional(joinBaseUrl(baseUrl, 'matchups.json'), fetchFn),
    ]);

    let model: WinModelArtifact | null = null;
    if (!modelRes.ok) {
        diagnostics.push({file: 'model.json', reason: modelRes.reason});
    } else {
        model = parseWinModelArtifact(modelRes.data);
        if (model === null) {
            diagnostics.push({file: 'model.json', reason: 'Invalid model.json schema'});
        }
    }

    let elo: EloDataset = {};
    if (!eloRes.ok) {
        diagnostics.push({file: 'elo.json', reason: eloRes.reason});
    } else {
        const parsed = parseEloDataset(eloRes.data);
        if (parsed === null) {
            diagnostics.push({file: 'elo.json', reason: 'Invalid elo.json schema'});
        } else {
            elo = parsed;
        }
    }

    let champStrength: ChampStrengthDataset = EMPTY_CHAMP_STRENGTH;
    if (!csRes.ok) {
        diagnostics.push({file: 'champ_strength.json', reason: csRes.reason});
    } else {
        const parsed = parseChampStrengthDataset(csRes.data);
        if (parsed === null) {
            diagnostics.push({
                file: 'champ_strength.json',
                reason: 'Invalid champ_strength.json schema',
            });
        } else {
            champStrength = parsed;
        }
    }

    let matchups: MatchupsDataset = EMPTY_MATCHUPS;
    if (!matchupsRes.ok) {
        diagnostics.push({file: 'matchups.json', reason: matchupsRes.reason});
    } else {
        const parsed = parseMatchupsDataset(matchupsRes.data);
        if (parsed === null) {
            diagnostics.push({file: 'matchups.json', reason: 'Invalid matchups.json schema'});
        } else {
            matchups = parsed;
        }
    }

    return {
        model,
        elo,
        champStrength,
        matchups,
        diagnostics,
    };
}

export function roleToCanonical(role: Role): CanonicalRole {
    switch (role) {
        case 'top':
            return 'top';
        case 'jgl':
            return 'jungle';
        case 'mid':
            return 'mid';
        case 'bot':
            return 'bot';
        case 'sup':
            return 'support';
    }
}

export function buildDatasetsFromDraftRoomData(
    artifacts: LoadedWinModelArtifacts,
    data: DraftRoomData,
): WinModelDatasets {
    const championsById = new Map<string, ChampionMeta>();
    for (const champ of data.champions) {
        championsById.set(champ.id, {
            id: champ.id,
            tags: champ.tags,
            partype: champ.partype,
        });
    }

    const playerComfort = new Map<string, Map<string, PlayerComfortEntry>>();
    for (const row of data.playerChamp.iterRows()) {
        let champMap = playerComfort.get(row.playerId);
        if (champMap === undefined) {
            champMap = new Map<string, PlayerComfortEntry>();
            playerComfort.set(row.playerId, champMap);
        }
        const existing = champMap.get(row.championId);
        if (existing === undefined) {
            champMap.set(row.championId, {rwGames: row.rwGames, rwWins: row.rwWins});
        } else {
            champMap.set(row.championId, {
                rwGames: existing.rwGames + row.rwGames,
                rwWins: existing.rwWins + row.rwWins,
            });
        }
    }

    const flexPrimaryRole = new Map<string, CanonicalRole>();
    for (const entry of data.flex) {
        let bestRole: CanonicalRole | null = null;
        let bestGames = -1;
        for (const r of entry.roles) {
            if (r.games > bestGames) {
                bestGames = r.games;
                bestRole = roleToCanonical(r.role);
            }
        }
        if (bestRole !== null) {
            flexPrimaryRole.set(entry.championId, bestRole);
        }
    }

    // Pick the highest-games player per (teamId, role) for active 5-man rosters
    const byTeamRole = new Map<string, Map<CanonicalRole, { playerId: string; games: number }>>();
    for (const player of data.players) {
        if (player.primaryRole === 'unassigned') {
            continue;
        }
        const canonical = roleToCanonical(player.primaryRole);
        let roleMap = byTeamRole.get(player.teamId);
        if (roleMap === undefined) {
            roleMap = new Map<CanonicalRole, { playerId: string; games: number }>();
            byTeamRole.set(player.teamId, roleMap);
        }
        const prev = roleMap.get(canonical);
        if (prev === undefined || player.games > prev.games) {
            roleMap.set(canonical, {playerId: player.id, games: player.games});
        }
    }

    const teamRosters = new Map<string, readonly RosterPlayer[]>();
    for (const [teamId, roleMap] of byTeamRole.entries()) {
        const roster: RosterPlayer[] = [];
        for (const role of CANONICAL_ROLES) {
            const picked = roleMap.get(role);
            if (picked !== undefined) {
                roster.push({playerId: picked.playerId, role});
            }
        }
        teamRosters.set(teamId, roster);
    }

    const teamNameToId = new Map<string, string>();
    for (const team of data.teams) {
        teamNameToId.set(team.name, team.id);
        teamNameToId.set(team.id, team.id);
    }

    return {
        model: artifacts.model,
        elo: artifacts.elo,
        champStrength: artifacts.champStrength,
        matchups: artifacts.matchups,
        championsById,
        playerComfort,
        flexPrimaryRole,
        teamRosters,
        teamNameToId,
    };
}
