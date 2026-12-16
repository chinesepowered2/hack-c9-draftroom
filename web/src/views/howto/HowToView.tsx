import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { HowToCard as HowToCardModel, HowToRoleFilter } from '../../core/howto';
import { selectHowToViewModel } from '../../core/howto';
import { ROLE_LABELS, ROLE_ORDER } from '../../core/rules';
import type { Role } from '../../core/rules';
import { useDraftStore } from '../../store/draftStore.ts';
import { HowToCard } from './HowToCard.tsx';
import styles from './HowToView.module.css';

const ROLE_FILTERS: readonly { readonly id: HowToRoleFilter; readonly label: string }[] = [
  { id: 'all', label: 'All roles' },
  ...ROLE_ORDER.map((role: Role) => ({ id: role, label: ROLE_LABELS[role] })),
];

export function HowToView() {
  const data = useDraftStore((s) => s.data);
  const opponentTeamId = useDraftStore((s) => s.opponentTeamId);
  const [roleFilter, setRoleFilter] = useState<HowToRoleFilter>('all');
  const [copiedChampionId, setCopiedChampionId] = useState<string | null>(null);
  const copyTimer = useRef<number | null>(null);

  const viewModel = useMemo(
    () => selectHowToViewModel(data, opponentTeamId, roleFilter),
    [data, opponentTeamId, roleFilter],
  );

  useEffect(
    () => () => {
      if (copyTimer.current !== null) {
        window.clearTimeout(copyTimer.current);
      }
    },
    [],
  );

  const handleCopy = useCallback((card: HowToCardModel) => {
    void navigator.clipboard
      .writeText(card.fullText)
      .then(() => {
        setCopiedChampionId(card.championId);
        if (copyTimer.current !== null) {
          window.clearTimeout(copyTimer.current);
        }
        copyTimer.current = window.setTimeout(() => {
          setCopiedChampionId((current) => (current === card.championId ? null : current));
        }, 2000);
      })
      .catch(() => {
        setCopiedChampionId(null);
      });
  }, []);

  return (
    <section className={styles['page']} data-testid="howto-view">
      <div className={styles['headerCard']}>
        <div className={styles['headerTop']}>
          <div className={styles['headerText']}>
            <span className={styles['eyebrow']}>How to win</span>
            <h1 className={styles['heading']} data-testid="howto-team-heading">
              {viewModel.teamName}
            </h1>
            <p className={styles['subheading']}>
              Game 1 pick habits compared with Game 2 outcomes when the champion was picked in
              Game 1 or unavailable.
            </p>
          </div>
          <div className={styles['headerMeta']}>
            <span data-testid="howto-recency">{viewModel.recencyText}</span>
            <span>
              {viewModel.totalCount} champions, {viewModel.lowSampleCount} low sample
            </span>
          </div>
        </div>

        <p className={styles['correlationNote']} data-testid="howto-correlation-note">
          Correlation, not causation: these historical patterns do not prove that a pick causes a
          win.
        </p>

        <div className={styles['filterRow']} role="group" aria-label="Filter cards by role">
          {ROLE_FILTERS.map((filter) => {
            const isActive = roleFilter === filter.id;
            const count = viewModel.roleCounts[filter.id];
            return (
              <button
                key={filter.id}
                type="button"
                className={`${styles['filterChip']} ${isActive ? styles['filterChipActive'] : ''}`}
                aria-pressed={isActive}
                data-testid={`howto-role-${filter.id}`}
                onClick={() => {
                  setRoleFilter(filter.id);
                }}
              >
                {filter.label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {viewModel.cards.length === 0 ? (
        <p className={styles['emptyState']} data-testid="howto-empty">
          No How-to-win cards for {viewModel.teamName} in this role filter.
        </p>
      ) : (
        <div className={styles['cardList']}>
          {viewModel.cards.map((card, index) => (
            <HowToCard
              key={card.championId}
              card={card}
              rank={index + 1}
              copied={copiedChampionId === card.championId}
              onCopy={handleCopy}
            />
          ))}
        </div>
      )}
    </section>
  );
}
