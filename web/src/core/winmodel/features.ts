import {CANONICAL_ROLES} from './types.ts';
import type {
    CanonicalRole,
    ChampStrengthDataset,
    ChampionMeta,
    DraftPickInput,
    GamesWinsPair,
    MatchupsDataset,
    PlayerComfortEntry,
    RosterPlayer,
    WinFeatureInput,
    WinModelDatasets,
} from './types.ts';

export const FEATURE_SPEC_VERSION = '1.0.0';

export const ELO_START = 1500.0;
export const CHAMP_STRENGTH_K = 20.0;
export const CHAMP_PATCH_MIN_GAMES = 30;
export const COMFORT_K = 8.0;
export const COMFORT_TOP_N = 8;
export const MATCHUP_K = 10.0;
export const MATCHUP_MIN_GAMES = 3;

// Documented engage tag rule matching pipeline/src/draftroom/train.py.
// Champions carrying the Riot Data Dragon "Tank" tag provide primary frontline initiation.
export const ENGAGE_TAGS: readonly string[] = ['Tank'];

export const FEATURE_NAMES: readonly string[] = [
    'elo_diff',
    'first_selection_blue',
    'champ_strength_diff',
    'comfort_games_diff',
    'comfort_wr_diff',
    'blue_tank',
    'blue_fighter',
    'blue_mage',
    'blue_marksman',
    'blue_assassin',
    'blue_support',
    'red_tank',
    'red_fighter',
    'red_mage',
    'red_marksman',
    'red_assassin',
    'red_support',
    'blue_ap_ad_balance',
    'red_ap_ad_balance',
    'blue_engage',
    'red_engage',
    'matchup_edge',
    'game_number',
    'blue_remaining_comfort',
    'red_remaining_comfort',
    'blue_comfort_banned',
    'red_comfort_banned',
];

export const EMPTY_CHAMP_STRENGTH: ChampStrengthDataset = {
    minPatchGames: CHAMP_PATCH_MIN_GAMES,
    shrinkageK: CHAMP_STRENGTH_K,
    byPatch: {},
    bySeason: {},
    overall: {},
};

export const EMPTY_MATCHUPS: MatchupsDataset = {
    minGames: MATCHUP_MIN_GAMES,
    shrinkageK: MATCHUP_K,
    byRole: {
        top: {},
        jungle: {},
        mid: {},
        bot: {},
        support: {},
    },
};

export function shrunkRate(wins: number, games: number, k: number, prior = 0.5): number {
    if (games <= 0) {
        return prior;
    }
    return (wins + prior * k) / (games + k);
}

export function apAdWeights(tags: readonly string[], partype: string): readonly [number, number] {
    const primary = tags[0];
    if (primary === undefined) {
        return [0.5, 0.5];
    }
    const tagSet = new Set(tags);
    if (primary === 'Mage') {
        return [1.0, 0.0];
    }
    if (primary === 'Marksman') {
        return tagSet.has('Mage') ? [0.25, 0.75] : [0.0, 1.0];
    }
    if (primary === 'Fighter') {
        return tagSet.has('Mage') ? [0.75, 0.25] : [0.1, 0.9];
    }
    if (primary === 'Assassin') {
        if (tagSet.has('Mage')) {
            return [0.85, 0.15];
        }
        if (partype === 'Energy' && !tagSet.has('Fighter')) {
            return [0.5, 0.5];
        }
        return [0.1, 0.9];
    }
    if (primary === 'Tank') {
        return tagSet.has('Mage') ? [0.75, 0.25] : [0.4, 0.3];
    }
    // Support or fallback
    if (tagSet.has('Mage')) {
        return [0.8, 0.1];
    }
    if (tagSet.has('Marksman')) {
        return [0.15, 0.85];
    }
    return [0.4, 0.2];
}

interface SideCompSummary {
    readonly tank: number;
    readonly fighter: number;
    readonly mage: number;
    readonly marksman: number;
    readonly assassin: number;
    readonly support: number;
    readonly apAdBalance: number;
    readonly engage: number;
}

export function sideCompositionFeatures(
    pickChampionIds: readonly string[],
    championsById: ReadonlyMap<string, ChampionMeta>,
): SideCompSummary {
    let tank = 0;
    let fighter = 0;
    let mage = 0;
    let marksman = 0;
    let assassin = 0;
    let support = 0;
    let apSum = 0;
    let adSum = 0;
    let engage = 0;

    for (const cid of pickChampionIds) {
        const info = championsById.get(cid);
        if (info === undefined) {
            continue;
        }
        for (const tag of info.tags) {
            if (tag === 'Tank') {
                tank += 1;
            } else if (tag === 'Fighter') {
                fighter += 1;
            } else if (tag === 'Mage') {
                mage += 1;
            } else if (tag === 'Marksman') {
                marksman += 1;
            } else if (tag === 'Assassin') {
                assassin += 1;
            } else if (tag === 'Support') {
                support += 1;
            }
        }
        for (const engageTag of ENGAGE_TAGS) {
            if (info.tags.includes(engageTag)) {
                engage = 1;
                break;
            }
        }
        const [apW, adW] = apAdWeights(info.tags, info.partype);
        apSum += apW;
        adSum += adW;
    }

    const totalDmg = apSum + adSum;
    let apAdBalance = 0;
    if (pickChampionIds.length >= 2 && totalDmg > 0) {
        const apShare = apSum / totalDmg;
        const adShare = adSum / totalDmg;
        apAdBalance = 4.0 * apShare * adShare;
    }

    return {
        tank,
        fighter,
        mage,
        marksman,
        assassin,
        support,
        apAdBalance,
        engage,
    };
}

function getRecordEntry<V>(
    record: Readonly<Record<string, V>> | undefined,
    key: string,
): V | undefined {
    if (record === undefined) {
        return undefined;
    }
    if (!Object.prototype.hasOwnProperty.call(record, key)) {
        return undefined;
    }
    return record[key];
}

export function champStrengthRate(
    championId: string,
    patch: string,
    champStrength: ChampStrengthDataset,
): number {
    const minPatchGames = champStrength.minPatchGames;
    const k = champStrength.shrinkageK;

    const patchMap = getRecordEntry(champStrength.byPatch, patch);
    const patchEntry: GamesWinsPair | undefined = getRecordEntry(patchMap, championId);
    if (patchEntry !== undefined && patchEntry[0] >= minPatchGames) {
        return shrunkRate(patchEntry[1], patchEntry[0], k);
    }

    const dotIdx = patch.indexOf('.');
    const season = dotIdx >= 0 ? patch.slice(0, dotIdx) : patch;
    if (season.length > 0) {
        const seasonMap = getRecordEntry(champStrength.bySeason, season);
        const seasonEntry: GamesWinsPair | undefined = getRecordEntry(seasonMap, championId);
        if (seasonEntry !== undefined && seasonEntry[0] > 0) {
            return shrunkRate(seasonEntry[1], seasonEntry[0], k);
        }
    }

    const overallEntry: GamesWinsPair | undefined = getRecordEntry(
        champStrength.overall,
        championId,
    );
    if (overallEntry !== undefined && overallEntry[0] > 0) {
        return shrunkRate(overallEntry[1], overallEntry[0], k);
    }

    return 0.5;
}

export function lookupMatchupEdge(
    role: CanonicalRole,
    blueChampId: string,
    redChampId: string,
    matchups: MatchupsDataset,
): number {
    if (blueChampId.length === 0 || redChampId.length === 0 || blueChampId === redChampId) {
        return 0;
    }
    const roleMap = matchups.byRole[role];
    const minGames = matchups.minGames;
    const k = matchups.shrinkageK;

    if (blueChampId < redChampId) {
        const entry = getRecordEntry(roleMap, `${blueChampId}|${redChampId}`);
        if (entry === undefined || entry[0] < minGames) {
            return 0;
        }
        return shrunkRate(entry[1], entry[0], k) - 0.5;
    }

    const entry = getRecordEntry(roleMap, `${redChampId}|${blueChampId}`);
    if (entry === undefined || entry[0] < minGames) {
        return 0;
    }
    const blueWins = entry[0] - entry[1];
    return shrunkRate(blueWins, entry[0], k) - 0.5;
}

export function playerTopComfortChampions(
    playerId: string,
    playerComfort: ReadonlyMap<string, ReadonlyMap<string, PlayerComfortEntry>>,
    topN = COMFORT_TOP_N,
): readonly string[] {
    const champMap = playerComfort.get(playerId);
    if (champMap === undefined || champMap.size === 0) {
        return [];
    }
    const entries: { readonly cid: string; readonly rwGames: number; readonly rwWins: number }[] =
        [];
    for (const [cid, stats] of champMap.entries()) {
        entries.push({cid, rwGames: stats.rwGames, rwWins: stats.rwWins});
    }
    entries.sort((a, b) => {
        if (b.rwGames !== a.rwGames) {
            return b.rwGames - a.rwGames;
        }
        if (b.rwWins !== a.rwWins) {
            return b.rwWins - a.rwWins;
        }
        if (a.cid < b.cid) {
            return -1;
        }
        if (a.cid > b.cid) {
            return 1;
        }
        return 0;
    });
    return entries.slice(0, topN).map((item) => item.cid);
}

interface ResolvedPick {
    readonly championId: string;
    readonly playerId: string;
    readonly role: CanonicalRole | null;
}

function resolvePicksForSide(
    picks: readonly DraftPickInput[],
    rosterPlayers: readonly RosterPlayer[],
    playerComfort: ReadonlyMap<string, ReadonlyMap<string, PlayerComfortEntry>>,
    flexPrimaryRole: ReadonlyMap<string, CanonicalRole> | undefined,
): readonly ResolvedPick[] {
    const usedPlayers = new Set<string>();
    const usedRoles = new Set<CanonicalRole>();

    for (const pick of picks) {
        if (pick.playerId !== undefined && pick.playerId.length > 0) {
            usedPlayers.add(pick.playerId);
        }
        if (pick.role !== undefined) {
            usedRoles.add(pick.role);
        }
    }

    const resolved: ResolvedPick[] = [];
    for (const pick of picks) {
        let playerId = pick.playerId ?? '';
        let role: CanonicalRole | null = pick.role ?? null;

        if (playerId.length === 0 && rosterPlayers.length > 0) {
            const preferredRole = role ?? flexPrimaryRole?.get(pick.championId) ?? null;
            let bestCandidate: RosterPlayer | null = null;
            let bestScore = -1;

            for (const candidate of rosterPlayers) {
                if (usedPlayers.has(candidate.playerId)) {
                    continue;
                }
                const comfort = playerComfort.get(candidate.playerId)?.get(pick.championId);
                const rwGames = comfort?.rwGames ?? 0;
                const roleBonus = preferredRole !== null && candidate.role === preferredRole ? 100 : 0;
                const score = roleBonus + rwGames;
                if (score > bestScore) {
                    bestScore = score;
                    bestCandidate = candidate;
                }
            }

            if (bestCandidate !== null) {
                playerId = bestCandidate.playerId;
                usedPlayers.add(bestCandidate.playerId);
                if (role === null && !usedRoles.has(bestCandidate.role)) {
                    role = bestCandidate.role;
                    usedRoles.add(bestCandidate.role);
                }
            }
        }

        if (role === null) {
            const flexRole = flexPrimaryRole?.get(pick.championId);
            if (flexRole !== undefined && !usedRoles.has(flexRole)) {
                role = flexRole;
                usedRoles.add(flexRole);
            }
        }

        resolved.push({championId: pick.championId, playerId, role});
    }

    return resolved;
}

function getSideRosterIds(
    explicitRoster: readonly string[] | undefined,
    teamId: string,
    teamRosters: ReadonlyMap<string, readonly RosterPlayer[]> | undefined,
): readonly string[] {
    if (explicitRoster !== undefined) {
        return explicitRoster;
    }
    const roster = teamRosters?.get(teamId);
    if (roster === undefined) {
        return [];
    }
    return roster.map((r) => r.playerId);
}

export function buildFeatures(
    input: WinFeatureInput,
    datasets: WinModelDatasets,
): readonly number[] {
    const blueEloEntry = getRecordEntry(datasets.elo, input.blueTeamId);
    const redEloEntry = getRecordEntry(datasets.elo, input.redTeamId);
    const blueElo = blueEloEntry?.elo ?? ELO_START;
    const redElo = redEloEntry?.elo ?? ELO_START;
    const eloDiff = blueElo - redElo;

    const firstSelectionBlue = input.firstSelectionSide === 'blue' ? 1.0 : 0.0;

    const blueRosterPlayers = datasets.teamRosters?.get(input.blueTeamId) ?? [];
    const redRosterPlayers = datasets.teamRosters?.get(input.redTeamId) ?? [];

    const blueResolved = resolvePicksForSide(
        input.bluePicks,
        blueRosterPlayers,
        datasets.playerComfort,
        datasets.flexPrimaryRole,
    );
    const redResolved = resolvePicksForSide(
        input.redPicks,
        redRosterPlayers,
        datasets.playerComfort,
        datasets.flexPrimaryRole,
    );

    let csBlue = 0;
    for (const p of blueResolved) {
        csBlue += champStrengthRate(p.championId, input.patch, datasets.champStrength) - 0.5;
    }
    let csRed = 0;
    for (const p of redResolved) {
        csRed += champStrengthRate(p.championId, input.patch, datasets.champStrength) - 0.5;
    }
    const champStrengthDiff = (csBlue - csRed) / 5.0;

    let cgBlue = 0;
    let cwBlue = 0;
    for (const p of blueResolved) {
        const entry =
            p.playerId.length > 0
                ? datasets.playerComfort.get(p.playerId)?.get(p.championId)
                : undefined;
        const rwGames = entry?.rwGames ?? 0;
        const rwWins = entry?.rwWins ?? 0;
        cgBlue += Math.log1p(rwGames);
        cwBlue += shrunkRate(rwWins, rwGames, COMFORT_K) - 0.5;
    }

    let cgRed = 0;
    let cwRed = 0;
    for (const p of redResolved) {
        const entry =
            p.playerId.length > 0
                ? datasets.playerComfort.get(p.playerId)?.get(p.championId)
                : undefined;
        const rwGames = entry?.rwGames ?? 0;
        const rwWins = entry?.rwWins ?? 0;
        cgRed += Math.log1p(rwGames);
        cwRed += shrunkRate(rwWins, rwGames, COMFORT_K) - 0.5;
    }

    const comfortGamesDiff = (cgBlue - cgRed) / 5.0;
    const comfortWrDiff = (cwBlue - cwRed) / 5.0;

    const bc = sideCompositionFeatures(
        blueResolved.map((p) => p.championId),
        datasets.championsById,
    );
    const rc = sideCompositionFeatures(
        redResolved.map((p) => p.championId),
        datasets.championsById,
    );

    const blueByRole = new Map<CanonicalRole, string>();
    for (const p of blueResolved) {
        if (p.role !== null && p.championId.length > 0) {
            blueByRole.set(p.role, p.championId);
        }
    }
    const redByRole = new Map<CanonicalRole, string>();
    for (const p of redResolved) {
        if (p.role !== null && p.championId.length > 0) {
            redByRole.set(p.role, p.championId);
        }
    }

    let matchupSum = 0;
    let matchupCount = 0;
    for (const role of CANONICAL_ROLES) {
        const bChamp = blueByRole.get(role);
        const rChamp = redByRole.get(role);
        if (bChamp !== undefined && rChamp !== undefined) {
            matchupSum += lookupMatchupEdge(role, bChamp, rChamp, datasets.matchups);
            matchupCount += 1;
        }
    }
    const matchupEdge = matchupCount > 0 ? matchupSum / matchupCount : 0;

    const lockedSet = new Set(input.lockedOutChampions);
    const bansSet = new Set(input.bans);

    const blueRosterIds = getSideRosterIds(input.blueRoster, input.blueTeamId, datasets.teamRosters);
    const redRosterIds = getSideRosterIds(input.redRoster, input.redTeamId, datasets.teamRosters);

    const blueTop8Remaining: string[] = [];
    for (const pid of blueRosterIds) {
        for (const cid of playerTopComfortChampions(pid, datasets.playerComfort, COMFORT_TOP_N)) {
            if (!lockedSet.has(cid)) {
                blueTop8Remaining.push(cid);
            }
        }
    }

    const redTop8Remaining: string[] = [];
    for (const pid of redRosterIds) {
        for (const cid of playerTopComfortChampions(pid, datasets.playerComfort, COMFORT_TOP_N)) {
            if (!lockedSet.has(cid)) {
                redTop8Remaining.push(cid);
            }
        }
    }

    let blueComfortBanned = 0;
    for (const cid of blueTop8Remaining) {
        if (bansSet.has(cid)) {
            blueComfortBanned += 1;
        }
    }

    let redComfortBanned = 0;
    for (const cid of redTop8Remaining) {
        if (bansSet.has(cid)) {
            redComfortBanned += 1;
        }
    }

    return [
        eloDiff,
        firstSelectionBlue,
        champStrengthDiff,
        comfortGamesDiff,
        comfortWrDiff,
        bc.tank,
        bc.fighter,
        bc.mage,
        bc.marksman,
        bc.assassin,
        bc.support,
        rc.tank,
        rc.fighter,
        rc.mage,
        rc.marksman,
        rc.assassin,
        rc.support,
        bc.apAdBalance,
        rc.apAdBalance,
        bc.engage,
        rc.engage,
        matchupEdge,
        input.gameNumber,
        blueTop8Remaining.length,
        redTop8Remaining.length,
        blueComfortBanned,
        redComfortBanned,
    ];
}
