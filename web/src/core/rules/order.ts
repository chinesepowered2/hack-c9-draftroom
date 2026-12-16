import type { DraftStep, Role, SeriesFormat, Side } from './types.ts';

function swapSide(side: Side): Side {
  return side === 'blue' ? 'red' : 'blue';
}

export const PRO_ORDER: readonly DraftStep[] = [
  // Ban phase 1: B, R, B, R, B, R
  { index: 0, phase: 'ban1', kind: 'ban', side: 'blue', slot: 1 },
  { index: 1, phase: 'ban1', kind: 'ban', side: 'red', slot: 1 },
  { index: 2, phase: 'ban1', kind: 'ban', side: 'blue', slot: 2 },
  { index: 3, phase: 'ban1', kind: 'ban', side: 'red', slot: 2 },
  { index: 4, phase: 'ban1', kind: 'ban', side: 'blue', slot: 3 },
  { index: 5, phase: 'ban1', kind: 'ban', side: 'red', slot: 3 },
  // Pick phase 1: B1, R1, R2, B2, B3, R3
  { index: 6, phase: 'pick1', kind: 'pick', side: 'blue', slot: 1 },
  { index: 7, phase: 'pick1', kind: 'pick', side: 'red', slot: 1 },
  { index: 8, phase: 'pick1', kind: 'pick', side: 'red', slot: 2 },
  { index: 9, phase: 'pick1', kind: 'pick', side: 'blue', slot: 2 },
  { index: 10, phase: 'pick1', kind: 'pick', side: 'blue', slot: 3 },
  { index: 11, phase: 'pick1', kind: 'pick', side: 'red', slot: 3 },
  // Ban phase 2: R4, B4, R5, B5 (non-first side bans first in phase 2)
  { index: 12, phase: 'ban2', kind: 'ban', side: 'red', slot: 4 },
  { index: 13, phase: 'ban2', kind: 'ban', side: 'blue', slot: 4 },
  { index: 14, phase: 'ban2', kind: 'ban', side: 'red', slot: 5 },
  { index: 15, phase: 'ban2', kind: 'ban', side: 'blue', slot: 5 },
  // Pick phase 2: R4, B4, B5, R5
  { index: 16, phase: 'pick2', kind: 'pick', side: 'red', slot: 4 },
  { index: 17, phase: 'pick2', kind: 'pick', side: 'blue', slot: 4 },
  { index: 18, phase: 'pick2', kind: 'pick', side: 'blue', slot: 5 },
  { index: 19, phase: 'pick2', kind: 'pick', side: 'red', slot: 5 },
];

export const PRO_ORDER_RED_FIRST: readonly DraftStep[] = PRO_ORDER.map((step) => ({
  ...step,
  side: swapSide(step.side),
}));

export function draftOrderFor(firstSelection: Side = 'blue'): readonly DraftStep[] {
  return firstSelection === 'red' ? PRO_ORDER_RED_FIRST : PRO_ORDER;
}

export interface FormatLimits {
  readonly maxGames: number;
  readonly winsToClinch: number;
}

export const SERIES_LIMITS: Readonly<Record<SeriesFormat, FormatLimits>> = {
  bo1: { maxGames: 1, winsToClinch: 1 },
  bo3: { maxGames: 3, winsToClinch: 2 },
  bo5: { maxGames: 5, winsToClinch: 3 },
};

export const ROLE_ORDER: readonly Role[] = ['top', 'jgl', 'mid', 'bot', 'sup'];

export const ROLE_LABELS: Readonly<Record<Role, string>> = {
  top: 'Top',
  jgl: 'Jgl',
  mid: 'Mid',
  bot: 'Bot',
  sup: 'Sup',
};
