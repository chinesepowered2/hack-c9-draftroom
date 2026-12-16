export type AppView = 'scout' | 'draft' | 'planner' | 'how-to-win' | 'self-scout';

export interface NavItem {
  readonly id: AppView;
  readonly label: string;
  readonly hash: string;
  readonly description: string;
}

export const NAV_ITEMS: readonly NavItem[] = [
  {
    id: 'scout',
    label: 'Scout',
    hash: '#scout',
    description:
      'Opponent ban patterns, first-pick priority, player comfort pools, flex splits, and Fearless shifts with sample sizes.',
  },
  {
    id: 'draft',
    label: 'Draft',
    hash: '#draft',
    description:
      'Live 20-action Fearless Draft simulator with series lockouts, shrinking pools, and keyboard-first controls.',
  },
  {
    id: 'planner',
    label: 'Series planner',
    hash: '#planner',
    description:
      'Branching G1 to G5 draft plans with notes, local persistence, JSON import/export, and printable coaching sheets.',
  },
  {
    id: 'how-to-win',
    label: 'How to win',
    hash: '#how-to-win',
    description:
      'Evidence-backed Fearless exploitation cards with G1 pick rates, G2 unavailable win rates, sample sizes, and confidence intervals.',
  },
  {
    id: 'self-scout',
    label: 'Self-scout',
    hash: '#self-scout',
    description:
      'Cloud9 Kia self-scouting audit highlighting draft predictability, side priority, and Fearless comfort pressure.',
  },
];

export function parseHashToView(hash: string): AppView {
  const normalized = hash.replace(/^#\/?/, '').trim().toLowerCase();
  for (const item of NAV_ITEMS) {
    if (item.id === normalized) {
      return item.id;
    }
  }
  return 'draft';
}
