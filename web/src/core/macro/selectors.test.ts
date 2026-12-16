import {describe, expect, it} from 'vitest';
import type {MacroObjectiveTeamRecord, MacroPathEntry} from '../data.ts';
import {
  firstsRates,
  laneSwapRate,
  macroWindowLabel,
  modalPathArrows,
  objectiveDistribution,
  startSideSplit,
  timingHistogram,
  topCells,
} from './selectors.ts';

function makeEntry(overrides: Partial<MacroPathEntry> = {}): MacroPathEntry {
  return {
    teamId: 'team-1',
    playerId: 'player-1',
    championId: 'champ-1',
    side: 'blue',
    games: 10,
    topStarts: 7,
    botStarts: 3,
    unknownStarts: 0,
    cells: [
      [1, 2, 5],
      [3, 4, 2],
      [0, 0, 1],
      [5, 5, 2],
    ],
    ...overrides,
  };
}

function makeTeam(overrides: Partial<MacroObjectiveTeamRecord> = {}): MacroObjectiveTeamRecord {
  return {
    teamId: 'team-1',
    games: 94,
    firstObj: {grub: 16, dragon: 33, herald: 0, none: 45},
    timingHist: {
      grub: {'0': 1, '29': 2, '30': 3, '1200': 4, '1201': 9, '-30': 9, bad: 9},
    },
    firstBloodN: 57,
    firstBloodGames: 94,
    firstBloodRate: 0.6064,
    avgFirstBloodT: 332.6,
    firstTowerN: 44,
    firstTowerGames: 94,
    firstTowerRate: 0.4681,
    avgFirstTowerT: null,
    laneSwapN: 2,
    laneSwapGames: 94,
    laneSwapRate: 0.0213,
    ...overrides,
  };
}

describe('macroWindowLabel', () => {
  it('uses the first and last manifest patch window', () => {
    const manifest = {
      patchWindows: [
        {id: '2025-S1', games: 10, minDate: '2025-01-01', maxDate: '2025-03-01', patches: ['15.1']},
        {id: '2026-S3', games: 20, minDate: '2026-06-01', maxDate: '2026-08-01', patches: ['16.17']},
      ],
    };
    expect(macroWindowLabel(manifest)).toBe('2025-S1 to 2026-S3');
  });

  it('keeps a single window id and falls back when empty', () => {
    expect(
      macroWindowLabel({
        patchWindows: [
          {id: '2026-S1', games: 5, minDate: '', maxDate: '', patches: []},
        ],
      }),
    ).toBe('2026-S1');
    expect(macroWindowLabel({patchWindows: []})).toBe('All patches');
  });
});

describe('topCells', () => {
  it('returns the k highest-count cells with shares and sample metadata', () => {
    const result = topCells(makeEntry(), 3, '2025-S1 to 2026-S3');
    expect(result.cells).toEqual([
      {gx: 1, gy: 2, count: 5, share: 0.5},
      {gx: 3, gy: 4, count: 2, share: 0.2},
      {gx: 5, gy: 5, count: 2, share: 0.2},
    ]);
    expect(result.maxCount).toBe(5);
    expect(result.totalCount).toBe(10);
    expect(result.n).toBe(10);
    expect(result.lowSample).toBe(false);
    expect(result.windowLabel).toBe('2025-S1 to 2026-S3');
  });

  it('is safe for empty cells and non-positive k', () => {
    const empty = topCells(makeEntry({cells: [], games: 0}), 3);
    expect(empty.cells).toEqual([]);
    expect(empty.maxCount).toBe(0);
    expect(empty.totalCount).toBe(0);
    expect(empty.n).toBe(0);
    expect(empty.lowSample).toBe(true);
    expect(topCells(makeEntry(), 0).cells).toEqual([]);
    expect(topCells(makeEntry(), -2).cells).toEqual([]);
  });

  it('flags low sample entries', () => {
    expect(topCells(makeEntry({games: 4}), 1).lowSample).toBe(true);
    expect(topCells(makeEntry({games: 5}), 1).lowSample).toBe(false);
  });
});

describe('modalPathArrows', () => {
  it('connects top-3 cells in start-side order', () => {
    const entry = makeEntry({
      games: 12,
      topStarts: 10,
      botStarts: 0,
      cells: [
        [10, 10, 9],
        [3, 13, 7],
        [5, 12, 5],
        [1, 1, 1],
      ],
    });
    const result = modalPathArrows(entry, 'window-a');
    expect(result.mode).toBe('top');
    expect(result.startSide).toBe('top');
    expect(result.nodes.map((node) => [node.gx, node.gy])).toEqual([
      [3, 13],
      [5, 12],
      [10, 10],
    ]);
    expect(result.arrows).toEqual([
      {fromGx: 3, fromGy: 13, toGx: 5, toGy: 12},
      {fromGx: 5, fromGy: 12, toGx: 10, toGy: 10},
    ]);
    expect(result.n).toBe(12);
    expect(result.windowLabel).toBe('window-a');
  });

  it('reorders nodes from the bot-side anchor', () => {
    const entry = makeEntry({
      topStarts: 0,
      botStarts: 10,
      cells: [
        [3, 13, 5],
        [14, 4, 9],
        [10, 2, 7],
      ],
    });
    const result = modalPathArrows(entry);
    expect(result.mode).toBe('bot');
    expect(result.startSide).toBe('bot');
    expect(result.nodes.map((node) => [node.gx, node.gy])).toEqual([
      [14, 4],
      [10, 2],
      [3, 13],
    ]);
    expect(result.arrows).toHaveLength(2);
  });

  it('handles empty and single-cell entries without arrows', () => {
    const empty = modalPathArrows(
      makeEntry({cells: [], games: 0, topStarts: 0, botStarts: 0, unknownStarts: 0}),
    );
    expect(empty.nodes).toEqual([]);
    expect(empty.arrows).toEqual([]);
    expect(empty.mode).toBe('tie');
    expect(empty.startSide).toBeNull();
    expect(empty.lowSample).toBe(true);
    const single = modalPathArrows(makeEntry({cells: [[4, 4, 3]]}));
    expect(single.nodes).toHaveLength(1);
    expect(single.arrows).toEqual([]);
  });

  it('returns an explicit tie mode without arrows when top and bot starts tie', () => {
    const result = modalPathArrows(
      makeEntry({
        games: 6,
        topStarts: 3,
        botStarts: 3,
        unknownStarts: 0,
        cells: [
          [10, 10, 5],
          [3, 13, 3],
          [5, 12, 2],
        ],
      }),
      'window-tie',
    );
    expect(result.mode).toBe('tie');
    expect(result.startSide).toBeNull();
    expect(result.arrows).toEqual([]);
    expect(result.nodes.map((node) => [node.gx, node.gy])).toEqual([
      [10, 10],
      [3, 13],
      [5, 12],
    ]);
    expect(result.n).toBe(6);
    expect(result.windowLabel).toBe('window-tie');
  });

  it('returns unknown mode when unknown starts dominate and keeps a clear top majority', () => {
    const unknown = modalPathArrows(
      makeEntry({
        games: 8,
        topStarts: 2,
        botStarts: 1,
        unknownStarts: 5,
        cells: [
          [4, 4, 4],
          [8, 8, 3],
          [12, 12, 2],
        ],
      }),
    );
    expect(unknown.mode).toBe('unknown');
    expect(unknown.startSide).toBeNull();
    expect(unknown.arrows).toEqual([]);
    expect(unknown.nodes.map((node) => [node.gx, node.gy])).toEqual([
      [4, 4],
      [8, 8],
      [12, 12],
    ]);
    expect(unknown.n).toBe(8);
    const clearTop = modalPathArrows(
      makeEntry({topStarts: 5, botStarts: 2, unknownStarts: 3}),
    );
    expect(clearTop.mode).toBe('top');
    expect(clearTop.startSide).toBe('top');
    expect(clearTop.arrows).toHaveLength(2);
  });
});

describe('startSideSplit', () => {
  it('sums top, bot and unknown starts across entries', () => {
    const result = startSideSplit(
      [
        makeEntry({topStarts: 7, botStarts: 3, unknownStarts: 0}),
        makeEntry({topStarts: 3, botStarts: 6, unknownStarts: 1}),
      ],
      'window-b',
    );
    expect(result.topStarts).toBe(10);
    expect(result.botStarts).toBe(9);
    expect(result.unknownStarts).toBe(1);
    expect(result.n).toBe(20);
    expect(result.topShare).toBeCloseTo(0.5);
    expect(result.botShare).toBeCloseTo(0.45);
    expect(result.lowSample).toBe(false);
    expect(result.windowLabel).toBe('window-b');
  });

  it('returns null shares for empty entries and keeps low-sample numeric shares', () => {
    const empty = startSideSplit([], 'window-empty');
    expect(empty.n).toBe(0);
    expect(empty.topShare).toBeNull();
    expect(empty.botShare).toBeNull();
    expect(empty.lowSample).toBe(true);
    expect(empty.windowLabel).toBe('window-empty');
    const small = startSideSplit([makeEntry({topStarts: 4, botStarts: 0, unknownStarts: 0})]);
    expect(small.n).toBe(4);
    expect(small.topShare).toBe(1);
    expect(small.botShare).toBe(0);
    expect(small.lowSample).toBe(true);
  });
});

describe('objectiveDistribution', () => {
  it('returns counts and shares with total n', () => {
    const result = objectiveDistribution(makeTeam(), 'window-c');
    expect(result.n).toBe(94);
    expect(result.lowSample).toBe(false);
    expect(result.items.map((item) => item.key)).toEqual(['grub', 'dragon', 'herald', 'none']);
    expect(result.items[0]).toEqual({
      key: 'grub',
      label: 'Grubs',
      count: 16,
      share: 16 / 94,
    });
    expect(result.grubShare).toBeCloseTo(16 / 94);
    expect(result.windowLabel).toBe('window-c');
  });

  it('returns null shares for zero totals while keeping counts and window metadata', () => {
    const result = objectiveDistribution(
      makeTeam({firstObj: {grub: 0, dragon: 0, herald: 0, none: 0}}),
      'window-empty',
    );
    expect(result.n).toBe(0);
    expect(result.lowSample).toBe(true);
    expect(result.items.every((item) => item.share === null)).toBe(true);
    expect(result.items.map((item) => item.count)).toEqual([0, 0, 0, 0]);
    expect(result.grubShare).toBeNull();
    expect(result.windowLabel).toBe('window-empty');
  });

  it('keeps numeric shares for low-sample totals', () => {
    const result = objectiveDistribution(
      makeTeam({firstObj: {grub: 1, dragon: 0, herald: 0, none: 3}}),
    );
    expect(result.n).toBe(4);
    expect(result.lowSample).toBe(true);
    expect(result.items[0]?.share).toBe(0.25);
    expect(result.grubShare).toBe(0.25);
  });
});

describe('timingHistogram', () => {
  it('bins counts into 30s buckets and clamps the max edge', () => {
    const result = timingHistogram(makeTeam(), 'grub', 'window-d');
    expect(result.bins).toHaveLength(40);
    expect(result.binSeconds).toBe(30);
    expect(result.maxSeconds).toBe(1200);
    expect(result.bins[0]).toEqual({startSeconds: 0, endSeconds: 30, count: 3, share: 0.3});
    expect(result.bins[1]?.count).toBe(3);
    expect(result.bins[39]).toEqual({
      startSeconds: 1170,
      endSeconds: 1200,
      count: 4,
      share: 0.4,
    });
    expect(result.n).toBe(10);
    expect(result.maxCount).toBe(4);
    expect(result.peakStartSeconds).toBe(1170);
    expect(result.lowSample).toBe(false);
    expect(result.windowLabel).toBe('window-d');
  });

  it('merges 1170 and 1200 into the final bin and ignores out-of-range keys', () => {
    const result = timingHistogram(
      makeTeam({timingHist: {grub: {'1170': 2, '1200': 3, '1201': 10}}}),
      'grub',
    );
    expect(result.bins[39]?.count).toBe(5);
    expect(result.n).toBe(5);
  });

  it('returns zero bins with null shares for a missing objective', () => {
    const result = timingHistogram(makeTeam(), 'dragon', 'window-empty');
    expect(result.bins).toHaveLength(40);
    expect(result.n).toBe(0);
    expect(result.maxCount).toBe(0);
    expect(result.peakStartSeconds).toBeNull();
    expect(result.lowSample).toBe(true);
    expect(result.bins.every((bin) => bin.share === null)).toBe(true);
    expect(result.windowLabel).toBe('window-empty');
  });

  it('keeps numeric shares for low-sample histograms', () => {
    const result = timingHistogram(
      makeTeam({timingHist: {grub: {'0': 1, '30': 3}}}),
      'grub',
    );
    expect(result.n).toBe(4);
    expect(result.lowSample).toBe(true);
    expect(result.bins[0]?.share).toBe(0.25);
    expect(result.bins[1]?.share).toBe(0.75);
  });
});

describe('firstsRates', () => {
  it('returns first blood and first tower rates with null-safe averages', () => {
    const result = firstsRates(makeTeam(), 'window-e');
    expect(result.n).toBe(94);
    expect(result.lowSample).toBe(false);
    expect(result.firstBlood).toEqual({
      rate: 0.6064,
      count: 57,
      n: 94,
      avgTime: 332.6,
      avgTimeN: 57,
      lowSample: false,
      avgTimeLowSample: false,
    });
    expect(result.firstTower.avgTime).toBeNull();
    expect(result.firstTower.n).toBe(94);
    expect(result.windowLabel).toBe('window-e');
  });

  it('returns null rates and averages for zero inputs and flags low sample', () => {
    const result = firstsRates(
      makeTeam({
        firstBloodN: 0,
        firstBloodGames: 0,
        firstBloodRate: 0,
        avgFirstBloodT: Number.NaN,
        firstTowerN: 0,
        firstTowerGames: 0,
        firstTowerRate: 0,
        avgFirstTowerT: null,
      }),
      'window-empty',
    );
    expect(result.firstBlood.rate).toBeNull();
    expect(result.firstTower.rate).toBeNull();
    expect(result.firstBlood.avgTime).toBeNull();
    expect(result.firstTower.avgTime).toBeNull();
    expect(result.firstBlood.lowSample).toBe(true);
    expect(result.firstBlood.avgTimeLowSample).toBe(true);
    expect(result.firstTower.lowSample).toBe(true);
    expect(result.windowLabel).toBe('window-empty');
  });

  it('keeps numeric rates for low-sample games and zero counts with games', () => {
    const result = firstsRates(
      makeTeam({
        firstBloodN: 1,
        firstBloodGames: 4,
        firstBloodRate: 0.25,
        firstTowerN: 0,
        firstTowerGames: 4,
        firstTowerRate: 0,
      }),
    );
    expect(result.firstBlood.rate).toBe(0.25);
    expect(result.firstBlood.lowSample).toBe(true);
    expect(result.firstTower.rate).toBe(0);
    expect(result.firstTower.lowSample).toBe(true);
  });
});

describe('laneSwapRate', () => {
  it('returns lane swap count, rate and sample size', () => {
    const result = laneSwapRate(makeTeam(), 'window-f');
    expect(result.count).toBe(2);
    expect(result.rate).toBe(0.0213);
    expect(result.n).toBe(94);
    expect(result.lowSample).toBe(false);
    expect(result.windowLabel).toBe('window-f');
  });

  it('flags low sample lane swap rates and keeps them numeric', () => {
    const result = laneSwapRate(
      makeTeam({laneSwapN: 1, laneSwapGames: 4, laneSwapRate: 0.25}),
    );
    expect(result.n).toBe(4);
    expect(result.rate).toBe(0.25);
    expect(result.lowSample).toBe(true);
  });

  it('returns a null rate when there are no lane swap games', () => {
    const result = laneSwapRate(
      makeTeam({laneSwapN: 0, laneSwapGames: 0, laneSwapRate: 0}),
      'window-empty',
    );
    expect(result.n).toBe(0);
    expect(result.count).toBe(0);
    expect(result.rate).toBeNull();
    expect(result.lowSample).toBe(true);
    expect(result.windowLabel).toBe('window-empty');
  });
});
