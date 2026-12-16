import type {DraftAction, SeriesState, Side} from '../rules';
import {buildFeatures} from './features.ts';
import {predict} from './predict.ts';
import type {
    DraftPickInput,
    WinBarReading,
    WinFeatureInput,
    WinModelDatasets,
} from './types.ts';

export interface WinSelectorContext {
    readonly blueTeamId?: string;
    readonly redTeamId?: string;
    readonly patch?: string;
    readonly firstSelectionSide?: Side;
    readonly blueRoster?: readonly string[];
    readonly redRoster?: readonly string[];
}

function collectSeriesLockouts(state: SeriesState): readonly string[] {
    if (state.variant === 'none' || state.format === 'bo1') {
        return [];
    }
    const locked = new Set<string>();
    for (let i = 0; i < state.games.length; i += 1) {
        if (i === state.currentGameIndex) {
            continue;
        }
        const game = state.games[i];
        if (!game?.finished) {
            continue;
        }
        for (const action of game.actions) {
            if (action.kind === 'pick') {
                locked.add(action.championId);
            }
        }
    }
    return Array.from(locked);
}

function resolveTeamId(
    explicitId: string | undefined,
    teamLabel: string,
    datasets: WinModelDatasets,
): string {
    if (explicitId !== undefined && explicitId.length > 0) {
        return explicitId;
    }
    const mapped = datasets.teamNameToId?.get(teamLabel);
    return mapped ?? teamLabel;
}

function featureInputFromActions(
    actions: readonly DraftAction[],
    gameNumber: number,
    blueTeamId: string,
    redTeamId: string,
    patch: string,
    firstSelectionSide: Side,
    lockedOutChampions: readonly string[],
    blueRoster: readonly string[] | undefined,
    redRoster: readonly string[] | undefined,
): WinFeatureInput {
    const bluePicks: DraftPickInput[] = [];
    const redPicks: DraftPickInput[] = [];
    const bans: string[] = [];

    for (const action of actions) {
        if (action.kind === 'ban') {
            bans.push(action.championId);
        } else if (action.side === 'blue') {
            bluePicks.push({championId: action.championId});
        } else {
            redPicks.push({championId: action.championId});
        }
    }

    return {
        blueTeamId,
        redTeamId,
        gameNumber,
        firstSelectionSide,
        patch,
        bluePicks,
        redPicks,
        bans,
        lockedOutChampions,
        ...(blueRoster !== undefined ? {blueRoster} : {}),
        ...(redRoster !== undefined ? {redRoster} : {}),
    };
}

export function selectWinProbabilityForInput(
    input: WinFeatureInput,
    datasets: WinModelDatasets,
    previousInput?: WinFeatureInput,
    lastActionChampionId: string | null = null,
): WinBarReading {
    if (datasets.model === null) {
        return {
            p: 0.5,
            lo: 0.5,
            hi: 0.5,
            delta: null,
            lastActionChampionId,
            available: false,
        };
    }

    const currentFeatures = buildFeatures(input, datasets);
    const currentPred = predict(currentFeatures, datasets.model);

    let delta: number | null = null;
    if (previousInput !== undefined) {
        const prevFeatures = buildFeatures(previousInput, datasets);
        const prevPred = predict(prevFeatures, datasets.model);
        delta = currentPred.p - prevPred.p;
    }

    return {
        p: currentPred.p,
        lo: currentPred.lo,
        hi: currentPred.hi,
        delta,
        lastActionChampionId,
        available: true,
    };
}

export function selectWinProbability(
    state: SeriesState,
    datasets: WinModelDatasets,
    context?: WinSelectorContext,
): WinBarReading {
    const activeGame = state.games[state.currentGameIndex];
    const actions = activeGame?.actions ?? [];
    const lastAction = actions.length > 0 ? actions[actions.length - 1] : undefined;
    const lastActionChampionId = lastAction?.championId ?? null;

    if (datasets.model === null || activeGame === undefined) {
        return {
            p: 0.5,
            lo: 0.5,
            hi: 0.5,
            delta: null,
            lastActionChampionId,
            available: false,
        };
    }

    const blueTeamId = resolveTeamId(context?.blueTeamId, state.blueTeam, datasets);
    const redTeamId = resolveTeamId(context?.redTeamId, state.redTeam, datasets);
    const patch = context?.patch ?? '16.10';
    const firstSelectionSide: Side = context?.firstSelectionSide ?? 'blue';
    const lockedOutChampions = collectSeriesLockouts(state);

    const currentInput = featureInputFromActions(
        actions,
        activeGame.gameNumber,
        blueTeamId,
        redTeamId,
        patch,
        firstSelectionSide,
        lockedOutChampions,
        context?.blueRoster,
        context?.redRoster,
    );

    const previousInput =
        actions.length > 0
            ? featureInputFromActions(
                actions.slice(0, actions.length - 1),
                activeGame.gameNumber,
                blueTeamId,
                redTeamId,
                patch,
                firstSelectionSide,
                lockedOutChampions,
                context?.blueRoster,
                context?.redRoster,
            )
            : undefined;

    return selectWinProbabilityForInput(
        currentInput,
        datasets,
        previousInput,
        lastActionChampionId,
    );
}
