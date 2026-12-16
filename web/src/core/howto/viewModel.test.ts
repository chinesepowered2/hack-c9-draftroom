import { describe, expect, it } from 'vitest';
import type { HowToWinRow } from '../data.ts';
import {
  buildHowToCard,
  buildOpenContextText,
  buildOverallContextText,
  buildSummaryText,
  createHowToCards,
  filterCardsByRole,
  formatCiRange,
  formatIntegerPercent,
  isHowToCardLowSample,
  sortHowToCards,
} from './viewModel.ts';

function makeRow(overrides: Partial<HowToWinRow> = {}): HowToWinRow {
  return {
    teamId: 'team-lyon',
    championId: 'champ-xin',
    championName: 'Xin Zhao',
    g1Picks: 8,
    g1AvailableN: 19,
    g1TotalN: 30,
    g1PickRate: 0.4211,
    g1PickCi: [0.2314, 0.6372],
    g1PickWins: 5,
    g1PickWr: 0.625,
    g1PickWrCi: [0.3057, 0.8632],
    g2AfterG1PickWins: 6,
    g2AfterG1PickN: 8,
    g2AfterG1PickWr: 0.75,
    g2AfterG1PickCi: [0.4093, 0.9285],
    g2OpenWins: 4,
    g2OpenN: 9,
    g2OpenWr: 0.4444,
    g2OpenCi: [0.1888, 0.7333],
    g2UnavailWins: 8,
    g2UnavailN: 13,
    g2UnavailWr: 0.6154,
    g2UnavailCi: [0.3552, 0.8229],
    overallG1Picks: 200,
    overallG1Games: 556,
    overallG1PickRate: 0.3597,
    overallG1Ci: [0.3209, 0.4004],
    ...overrides,
  };
}

describe('how-to-win card view model', () => {
  it('generates the exact card text on the LYON Xin Zhao fixture', () => {
    const row = makeRow();
    expect(buildSummaryText('LYON', row)).toBe(
      'LYON pick Xin Zhao in 42% of game 1s (8/19). When they picked it, their G2 win rate was 75% (6/8); when it was unavailable, 62% (8/13). Consider an early ban or first pick.',
    );
    expect(buildOpenContextText(row)).toBe('when left open: 44%, 4/9');
  });

  it('formats percentages and CI ranges as whole percents', () => {
    expect(formatIntegerPercent(0.4211)).toBe('42%');
    expect(formatIntegerPercent(Number.NaN)).toBe('n/a');
    expect(formatIntegerPercent(Number.POSITIVE_INFINITY)).toBe('n/a');
    expect(formatCiRange([0.2314, 0.6372])).toBe('23% to 64%');
  });

  it('renders non-finite CI bounds as n/a instead of 0% facts', () => {
    expect(formatCiRange([Number.NaN, 0.5])).toBe('n/a');
    expect(formatCiRange([0.2, Number.POSITIVE_INFINITY])).toBe('n/a');
    expect(formatCiRange([Number.NaN, Number.NaN])).toBe('n/a');
  });

  it('ends with no ban priority when the G2 lift is flat or negative', () => {
    const flat = buildSummaryText(
      'LYON',
      makeRow({ g2AfterG1PickWr: 0.5, g2UnavailWr: 0.5 }),
    );
    expect(flat.endsWith('No ban priority from this pattern.')).toBe(true);
    expect(flat).not.toContain('Consider an early ban or first pick.');
    const negative = buildSummaryText(
      'LYON',
      makeRow({ g2AfterG1PickWr: 0.4, g2UnavailWr: 0.6 }),
    );
    expect(negative.endsWith('No ban priority from this pattern.')).toBe(true);
    expect(negative).not.toContain('Consider an early ban or first pick.');
  });

  it('includes the overall context line in fullText and marks low-sample open and overall stats', () => {
    const row = makeRow({ g2OpenN: 4, overallG1Games: 4 });
    const card = buildHowToCard('LYON', row, []);
    expect(card.fullText).toContain(buildOverallContextText(row));
    expect(card.fullText).toBe(
      `${card.summaryText}\n${card.openContextText}\n${card.overallContextText}`,
    );
    expect(card.g2Open.lowSample).toBe(true);
    expect(card.overallG1.lowSample).toBe(true);
    expect(card.lowSample).toBe(false);
  });

  it('badges low sample when any cohort has n under 5', () => {
    expect(isHowToCardLowSample(makeRow())).toBe(false);
    expect(isHowToCardLowSample(makeRow({ g1AvailableN: 4 }))).toBe(true);
    expect(isHowToCardLowSample(makeRow({ g2AfterG1PickN: 4 }))).toBe(true);
    expect(isHowToCardLowSample(makeRow({ g2UnavailN: 4 }))).toBe(true);
  });

  it('sorts by pick rate times positive G2 lift, tie-breaks by pick rate, and puts low sample last', () => {
    const roles = new Map<string, readonly ('top' | 'jgl' | 'mid' | 'bot' | 'sup')[]>([
      ['champ-xin', ['jgl']],
      ['champ-azir', ['mid']],
      ['champ-varus', ['bot']],
      ['champ-low', ['top']],
      ['champ-tie-low-rate', ['sup']],
    ]);
    const rows: readonly HowToWinRow[] = [
      makeRow({
        championId: 'champ-tie-low-rate',
        championName: 'Karma',
        g1PickRate: 0.2,
        g2AfterG1PickWr: 0.6,
        g2UnavailWr: 0.6,
      }),
      makeRow({
        championId: 'champ-varus',
        championName: 'Varus',
        g1PickRate: 0.3846,
        g2AfterG1PickWr: 0.4,
        g2UnavailWr: 0.5,
      }),
      makeRow({
        championId: 'champ-xin',
        championName: 'Xin Zhao',
        g1PickRate: 0.4211,
        g2AfterG1PickWr: 0.75,
        g2UnavailWr: 0.6154,
      }),
      makeRow({
        championId: 'champ-low',
        championName: 'Low Sample Star',
        g1PickRate: 0.9,
        g1Picks: 4,
        g1AvailableN: 4,
        g2AfterG1PickWins: 4,
        g2AfterG1PickN: 4,
        g2AfterG1PickWr: 1,
        g2UnavailWr: 0.1,
      }),
      makeRow({
        championId: 'champ-azir',
        championName: 'Azir',
        g1PickRate: 0.1304,
        g2AfterG1PickWr: 0.75,
        g2UnavailWr: 0.4,
      }),
    ];
    const cards = sortHowToCards(createHowToCards('LYON', rows, roles));
    expect(cards.map((card) => card.championName)).toEqual([
      'Xin Zhao',
      'Azir',
      'Varus',
      'Karma',
      'Low Sample Star',
    ]);
    expect(cards[cards.length - 1]?.lowSample).toBe(true);
    expect(cards[cards.length - 1]?.summaryText).toContain('(4/4)');
  });

  it('filters cards by role while keeping all cards available', () => {
    const roles = new Map<string, readonly ('top' | 'jgl' | 'mid' | 'bot' | 'sup')[]>([
      ['champ-xin', ['jgl']],
      ['champ-azir', ['mid']],
    ]);
    const cards = createHowToCards('LYON', [
      makeRow(),
      makeRow({ championId: 'champ-azir', championName: 'Azir' }),
    ], roles);
    expect(filterCardsByRole(cards, 'all')).toHaveLength(2);
    expect(filterCardsByRole(cards, 'jgl').map((card) => card.championName)).toEqual(['Xin Zhao']);
    expect(filterCardsByRole(cards, 'top')).toEqual([]);
  });
});
