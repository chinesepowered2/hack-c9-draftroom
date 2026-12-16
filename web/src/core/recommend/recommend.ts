import type { DraftRoomData } from '../data.ts';
import { OUR_TEAM_ID } from '../data.ts';
import type { ActionKind, PlayerComfort, Role, SeriesState, Side } from '../rules';
import { applyAction, currentGame, currentStep, legalActions, lockoutReason, remainingPool } from '../rules';
import { selectScoutFilterOptions } from '../scout';
import type { WinPrediction } from '../winmodel';
import {
  buildPropensityIndex,
  comfortShares,
  counterRisk,
  flexEntropy,
  formatComfort,
  formatPropensity,
  gameBucketFor,
  remainingGamesWeight,
  roleForPick,
  thinPoolFactor,
} from './components.ts';
import { buildPlayerChampIndex, buildTeamPlayerComfort, championName, playerChampionGames } from './players.ts';
import type { PlayerChampIndex } from './players.ts';
import { LOW_SAMPLE_N } from './types.ts';
import type {
  EvidenceEntry,
  OpponentLikelyEntry,
  RecommendInput,
  RecommendResult,
  Recommendation,
} from './types.ts';

function teamIdForSide(state: SeriesState, side: Side): string {
  const game = currentGame(state);
  if (side === 'blue') {
    return game.blueTeam ?? state.blueTeam;
  }
  return game.redTeam ?? state.redTeam;
}

function emptyResult(
  stepIndex: number | null,
  kind: ActionKind | null,
  actorTeamId: string | null,
  actorSide: Side | null,
): RecommendResult {
  return {
    stepIndex,
    kind,
    actorTeamId,
    actorSide,
    isOurTurn: false,
    recommendations: [],
  };
}

function rankedComfortChampions(
  players: readonly PlayerComfort[],
  index: PlayerChampIndex,
): readonly string[] {
  const totals = new Map<string, number>();
  for (const player of players) {
    const champions = new Set(player.champions);
    for (const championId of champions) {
      const games = playerChampionGames(index, player.playerId, championId);
      if (games.rwGames <= 0) {
        continue;
      }
      totals.set(championId, (totals.get(championId) ?? 0) + games.rwGames);
    }
  }
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map((entry) => entry[0]);
}

function ourProbability(reading: WinPrediction, ourSide: Side): number {
  return ourSide === 'blue' ? reading.p : 1 - reading.p;
}

function winDeltaReading(
  state: SeriesState,
  championId: string,
  ourSide: Side,
  opponentSide: Side,
  opponentPlayers: readonly PlayerComfort[],
  index: PlayerChampIndex,
  predictFn: NonNullable<RecommendInput['predictFn']>,
): {value: number; readings: number} | null {
  const afterOurs = applyAction(state, championId);
  const nextStep = currentStep(afterOurs);
  const values: number[] = [];
  if (nextStep?.side === opponentSide && nextStep.kind === 'pick') {
    const legal = new Set(legalActions(afterOurs));
    const replies = rankedComfortChampions(opponentPlayers, index)
      .filter((candidate) => legal.has(candidate))
      .slice(0, 2);
    for (const reply of replies) {
      const replyState = applyAction(afterOurs, reply);
      const reading = predictFn(replyState);
      if (reading !== null) {
        values.push(ourProbability(reading, ourSide));
      }
    }
  }
  if (values.length === 0) {
    const reading = predictFn(afterOurs);
    if (reading === null) {
      return null;
    }
    values.push(ourProbability(reading, ourSide));
  }
  const mean = values.reduce((acc, value) => acc + value, 0) / values.length;
  return {value: mean, readings: values.length};
}

export function recommendActions(input: RecommendInput): RecommendResult {
  const { state, data, predictFn, ourTeamId, weights } = input;
  const step = currentStep(state);
  if (step === null) {
    return emptyResult(null, null, null, null);
  }
  const actorTeamId = teamIdForSide(state, step.side);
  if (actorTeamId !== ourTeamId) {
    return emptyResult(step.index, step.kind, actorTeamId, step.side);
  }

  const ourSide = step.side;
  const opponentSide: Side = ourSide === 'blue' ? 'red' : 'blue';
  const opponentTeamId = teamIdForSide(state, opponentSide);
  const index = buildPlayerChampIndex(data);
  const ourPlayers =
    input.ourPlayers ?? buildTeamPlayerComfort(data, index, ourTeamId, ourSide);
  const opponentPlayers =
    input.opponentPlayers ?? buildTeamPlayerComfort(data, index, opponentTeamId, opponentSide);
  const bucket = gameBucketFor(currentGame(state).gameNumber);
  const patchWindow =
    input.patchWindow ?? selectScoutFilterOptions(data, opponentTeamId).defaultPatchWindow;
  const propensityIndex = buildPropensityIndex(data, patchWindow);
  const gamesWeight = remainingGamesWeight(state);
  const baseline = predictFn !== null ? predictFn(state) : null;
  const baseOurP = baseline !== null ? ourProbability(baseline, ourSide) : null;
  const legal = legalActions(state);
  const fieldableByChampion = new Map<string, Set<Role>>();
  for (const pool of remainingPool(state, ourPlayers, ourSide)) {
    for (const candidate of pool.remainingChampions) {
      let roles = fieldableByChampion.get(candidate);
      if (roles === undefined) {
        roles = new Set<Role>();
        fieldableByChampion.set(candidate, roles);
      }
      roles.add(pool.role);
    }
  }

  const recommendations: Recommendation[] = [];
  for (const championId of legal) {
    const name = championName(data, championId);
    const evidence: EvidenceEntry[] = [];
    let score = 0;

    const prop = propensityIndex.get(opponentTeamId, championId, opponentSide, bucket);
    const propWeight = step.kind === 'ban' ? weights.opponentPriorityBan : weights.opponentPriorityPick;
    score += propWeight * prop.value;
    evidence.push({
      label: 'Opponent priority',
      value: prop.value,
      n: prop.n,
      detail: formatPropensity(prop, opponentSide, bucket, patchWindow),
      lowSample: prop.n < LOW_SAMPLE_N,
    });

    const oppComfort = comfortShares(championId, opponentPlayers, index);
    const comfortWeight = step.kind === 'ban' ? weights.comfortHitBan : weights.comfortHitPick;
    score += comfortWeight * oppComfort.value;
    evidence.push({
      label: 'Comfort hit',
      value: oppComfort.value,
      n: oppComfort.n,
      detail: formatComfort(oppComfort),
      lowSample: oppComfort.n < LOW_SAMPLE_N,
    });

    const thin = thinPoolFactor(state, championId, opponentPlayers, opponentSide, index);
    const denialValue = prop.value * gamesWeight.weight * thin.factor;
    score += weights.denial * denialValue;
    evidence.push({
      label: 'Denial',
      value: denialValue,
      n: prop.n,
      detail:
        `propensity ${prop.value.toFixed(2)} x ${gamesWeight.weight.toFixed(2)} games left ` +
        `(${gamesWeight.gamesLeft}/${gamesWeight.maxGames}) x ${thin.factor.toFixed(2)} thin ` +
        `(${thin.detail})`,
      lowSample: prop.n < LOW_SAMPLE_N,
    });

    if (step.kind === 'pick') {
      if (predictFn !== null && baseOurP !== null) {
        const reading = winDeltaReading(
          state,
          championId,
          ourSide,
          opponentSide,
          opponentPlayers,
          index,
          predictFn,
        );
        if (reading !== null) {
          const delta = reading.value - baseOurP;
          score += weights.winDeltaPick * delta;
          evidence.push({
            label: 'Win delta',
            value: delta,
            n: reading.readings,
            detail:
              `our win prob ${(reading.value * 100).toFixed(1)}% vs ` +
              `${(baseOurP * 100).toFixed(1)}% now, ${reading.readings} reading(s)`,
            lowSample: reading.readings < LOW_SAMPLE_N,
          });
        }
      }

      const role = roleForPick(data, championId, ourPlayers, index);
      if (role === null) {
        evidence.push({
          label: 'Counter risk',
          value: 0,
          n: 0,
          detail: 'no role evidence',
          lowSample: true,
        });
      } else {
        const risk = counterRisk(
          state,
          championId,
          role,
          opponentPlayers,
          opponentSide,
          ourSide,
          input.matchups,
        );
        score -= weights.counterRiskPick * risk.value;
        evidence.push({
          label: 'Counter risk',
          value: risk.value,
          n: risk.n,
          detail: risk.detail,
          lowSample: risk.n < LOW_SAMPLE_N,
        });
      }

      const ownComfort = comfortShares(championId, ourPlayers, index);
      score += weights.ourComfortPick * ownComfort.value;
      evidence.push({
        label: 'Our comfort',
        value: ownComfort.value,
        n: ownComfort.n,
        detail: formatComfort(ownComfort),
        lowSample: ownComfort.n < LOW_SAMPLE_N,
      });

      const fieldable = fieldableByChampion.get(championId) ?? new Set<Role>();
      const flex = flexEntropy(data, championId, fieldable);
      score += weights.flexBonusPick * flex.value;
      evidence.push({
        label: 'Flex bonus',
        value: flex.value,
        n: flex.n,
        detail: flex.detail,
        lowSample: flex.n < LOW_SAMPLE_N,
      });
    }

    recommendations.push({
      championId,
      championName: name,
      kind: step.kind,
      score,
      evidence,
    });
  }

  recommendations.sort(
    (a, b) =>
      b.score - a.score ||
      a.championName.localeCompare(b.championName) ||
      a.championId.localeCompare(b.championId),
  );

  return {
    stepIndex: step.index,
    kind: step.kind,
    actorTeamId,
    actorSide: ourSide,
    isOurTurn: true,
    recommendations: recommendations.slice(0, 5),
  };
}

export function opponentMostLikely(
  state: SeriesState,
  data: DraftRoomData,
  ourTeamId: string = OUR_TEAM_ID,
  patchWindow?: string,
): readonly OpponentLikelyEntry[] {
  const step = currentStep(state);
  if (step === null) {
    return [];
  }
  const game = currentGame(state);
  const actorTeamId = teamIdForSide(state, step.side);
  const opponentSide: Side =
    actorTeamId === ourTeamId ? (step.side === 'blue' ? 'red' : 'blue') : step.side;
  const opponentTeamId = teamIdForSide(state, opponentSide);
  const bucket = gameBucketFor(game.gameNumber);
  const resolvedWindow =
    patchWindow ?? selectScoutFilterOptions(data, opponentTeamId).defaultPatchWindow;
  const propensityIndex = buildPropensityIndex(data, resolvedWindow);
  const index = buildPlayerChampIndex(data);
  const opponentPlayers = buildTeamPlayerComfort(data, index, opponentTeamId, opponentSide);
  const used = new Set<string>(game.actions.map((action) => action.championId));
  const entries: OpponentLikelyEntry[] = [];
  for (const championId of state.championPool) {
    if (used.has(championId)) {
      continue;
    }
    if (lockoutReason(state, championId, opponentSide) !== null) {
      continue;
    }
    const prop = propensityIndex.get(opponentTeamId, championId, opponentSide, bucket);
    const comfort = comfortShares(championId, opponentPlayers, index);
    const score = prop.value + comfort.value;
    entries.push({
      championId,
      championName: championName(data, championId),
      score,
      propensity: prop.value,
      comfortHit: comfort.value,
      n: prop.n,
      lowSample: prop.n < LOW_SAMPLE_N,
      detail: `${formatPropensity(prop, opponentSide, bucket, resolvedWindow)}; comfort: ${formatComfort(comfort)}`,
    });
  }
  entries.sort(
    (a, b) =>
      b.score - a.score ||
      a.championName.localeCompare(b.championName) ||
      a.championId.localeCompare(b.championId),
  );
  return entries.slice(0, 5);
}
