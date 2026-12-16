import { getChampionRolesMap } from '../data.ts';
import type {
  ConfidenceInterval,
  DraftRoomData,
  HowToWinRow,
} from '../data.ts';
import { ROLE_ORDER } from '../rules';
import type { Role } from '../rules';
import { LOW_SAMPLE_THRESHOLD } from '../scout';

export type HowToRoleFilter = 'all' | Role;

export interface HowToStat {
  readonly value: number;
  readonly count: number;
  readonly n: number;
  readonly ci: ConfidenceInterval;
  readonly lowSample: boolean;
}

export interface HowToCard {
  readonly championId: string;
  readonly championName: string;
  readonly roles: readonly Role[];
  readonly g1Pick: HowToStat;
  readonly g2AfterG1Pick: HowToStat;
  readonly g2Unavail: HowToStat;
  readonly g2Open: HowToStat;
  readonly overallG1: HowToStat;
  readonly score: number;
  readonly lowSample: boolean;
  readonly summaryText: string;
  readonly openContextText: string;
  readonly overallContextText: string;
  readonly fullText: string;
}

export interface HowToViewModel {
  readonly teamId: string;
  readonly teamName: string;
  readonly recencyText: string;
  readonly cards: readonly HowToCard[];
  readonly totalCount: number;
  readonly lowSampleCount: number;
  readonly roleCounts: Readonly<Record<HowToRoleFilter, number>>;
}

export function formatIntegerPercent(value: number): string {
  if (!Number.isFinite(value)) {
    return 'n/a';
  }
  return `${Math.round(value * 100)}%`;
}

export function formatCiRange(ci: ConfidenceInterval): string {
  if (!Number.isFinite(ci[0]) || !Number.isFinite(ci[1])) {
    return 'n/a';
  }
  return `${formatIntegerPercent(ci[0])} to ${formatIntegerPercent(ci[1])}`;
}

export function exploitScore(row: HowToWinRow): number {
  const lift = Math.max(0, row.g2AfterG1PickWr - row.g2UnavailWr);
  return row.g1PickRate * lift;
}

export function isHowToCardLowSample(row: HowToWinRow): boolean {
  return (
    row.g1AvailableN < LOW_SAMPLE_THRESHOLD ||
    row.g2AfterG1PickN < LOW_SAMPLE_THRESHOLD ||
    row.g2UnavailN < LOW_SAMPLE_THRESHOLD
  );
}

export function buildSummaryText(teamName: string, row: HowToWinRow): string {
  const pickRate = formatIntegerPercent(row.g1PickRate);
  const afterRate = formatIntegerPercent(row.g2AfterG1PickWr);
  const unavailRate = formatIntegerPercent(row.g2UnavailWr);
  const prioritySentence =
    row.g2AfterG1PickWr > row.g2UnavailWr
      ? 'Consider an early ban or first pick.'
      : 'No ban priority from this pattern.';
  return `${teamName} pick ${row.championName} in ${pickRate} of game 1s (${row.g1Picks}/${row.g1AvailableN}). When they picked it, their G2 win rate was ${afterRate} (${row.g2AfterG1PickWins}/${row.g2AfterG1PickN}); when it was unavailable, ${unavailRate} (${row.g2UnavailWins}/${row.g2UnavailN}). ${prioritySentence}`;
}

export function buildOpenContextText(row: HowToWinRow): string {
  return `when left open: ${formatIntegerPercent(row.g2OpenWr)}, ${row.g2OpenWins}/${row.g2OpenN}`;
}

export function buildOverallContextText(row: HowToWinRow): string {
  return `all games G1 pick rate: ${formatIntegerPercent(row.overallG1PickRate)}, ${row.overallG1Picks}/${row.overallG1Games}`;
}

function makeStat(
  value: number,
  count: number,
  n: number,
  ci: ConfidenceInterval,
): HowToStat {
  return {
    value,
    count,
    n,
    ci,
    lowSample: n < LOW_SAMPLE_THRESHOLD,
  };
}

export function buildHowToCard(
  teamName: string,
  row: HowToWinRow,
  roles: readonly Role[],
): HowToCard {
  const summaryText = buildSummaryText(teamName, row);
  const openContextText = buildOpenContextText(row);
  const overallContextText = buildOverallContextText(row);
  return {
    championId: row.championId,
    championName: row.championName,
    roles,
    g1Pick: makeStat(row.g1PickRate, row.g1Picks, row.g1AvailableN, row.g1PickCi),
    g2AfterG1Pick: makeStat(
      row.g2AfterG1PickWr,
      row.g2AfterG1PickWins,
      row.g2AfterG1PickN,
      row.g2AfterG1PickCi,
    ),
    g2Unavail: makeStat(
      row.g2UnavailWr,
      row.g2UnavailWins,
      row.g2UnavailN,
      row.g2UnavailCi,
    ),
    g2Open: makeStat(row.g2OpenWr, row.g2OpenWins, row.g2OpenN, row.g2OpenCi),
    overallG1: makeStat(
      row.overallG1PickRate,
      row.overallG1Picks,
      row.overallG1Games,
      row.overallG1Ci,
    ),
    score: exploitScore(row),
    lowSample: isHowToCardLowSample(row),
    summaryText,
    openContextText,
    overallContextText,
    fullText: `${summaryText}\n${openContextText}\n${overallContextText}`,
  };
}

export function createHowToCards(
  teamName: string,
  rows: readonly HowToWinRow[],
  rolesMap: ReadonlyMap<string, readonly Role[]>,
): readonly HowToCard[] {
  return rows.map((row) =>
    buildHowToCard(teamName, row, rolesMap.get(row.championId) ?? []),
  );
}

export function sortHowToCards(cards: readonly HowToCard[]): readonly HowToCard[] {
  return [...cards].sort((a, b) => {
    if (a.lowSample !== b.lowSample) {
      return a.lowSample ? 1 : -1;
    }
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    if (b.g1Pick.value !== a.g1Pick.value) {
      return b.g1Pick.value - a.g1Pick.value;
    }
    return a.championName.localeCompare(b.championName);
  });
}

export function filterCardsByRole(
  cards: readonly HowToCard[],
  roleFilter: HowToRoleFilter,
): readonly HowToCard[] {
  if (roleFilter === 'all') {
    return cards;
  }
  return cards.filter((card) => card.roles.includes(roleFilter));
}

export function selectHowToViewModel(
  data: DraftRoomData,
  teamId: string,
  roleFilter: HowToRoleFilter,
): HowToViewModel {
  const team = data.teams.find((entry) => entry.id === teamId);
  const teamName = team?.name ?? 'Opponent';
  const rolesMap = getChampionRolesMap(data);
  const rows = data.howToWin.filter((row) => row.teamId === teamId);
  const allCards = sortHowToCards(createHowToCards(teamName, rows, rolesMap));
  const filteredCards = filterCardsByRole(allCards, roleFilter);

  const roleCounts: Record<HowToRoleFilter, number> = {
    all: allCards.length,
    top: 0,
    jgl: 0,
    mid: 0,
    bot: 0,
    sup: 0,
  };
  for (const role of ROLE_ORDER) {
    roleCounts[role] = allCards.filter((card) => card.roles.includes(role)).length;
  }

  const recencyText =
    team === undefined
      ? 'No team recency record'
      : `${team.leagues.join(', ')} | latest patch ${team.latestPatch}`;

  return {
    teamId,
    teamName,
    recencyText,
    cards: filteredCards,
    totalCount: allCards.length,
    lowSampleCount: allCards.filter((card) => card.lowSample).length,
    roleCounts,
  };
}
