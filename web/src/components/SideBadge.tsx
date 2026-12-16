import type { Side } from '../core/rules';
import styles from './SideBadge.module.css';

export interface SideBadgeProps {
  readonly side: Side;
  readonly compact?: boolean;
  readonly label?: string;
}

export function SideBadge({ side, compact = false, label }: SideBadgeProps) {
  const displayLabel = label ?? (side === 'blue' ? 'BLUE' : 'RED');
  const className = [
    styles['badge'],
    side === 'blue' ? styles['blue'] : styles['red'],
    compact ? styles['compact'] : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span className={className}>
      {side === 'blue' ? (
        <svg
          className={styles['shape']}
          viewBox="0 0 10 10"
          width="10"
          height="10"
          aria-hidden="true"
        >
          <rect x="1" y="1" width="8" height="8" rx="1" fill="currentColor" />
        </svg>
      ) : (
        <svg
          className={styles['shape']}
          viewBox="0 0 10 10"
          width="10"
          height="10"
          aria-hidden="true"
        >
          <polygon points="5,1 9.5,9 0.5,9" fill="currentColor" />
        </svg>
      )}
      <span>{displayLabel}</span>
    </span>
  );
}
