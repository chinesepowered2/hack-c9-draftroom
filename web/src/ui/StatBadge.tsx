import { isLowSample } from '../core/scout';
import styles from './StatBadge.module.css';

export interface StatBadgeProps {
  readonly n: number;
  readonly label?: string;
  readonly compact?: boolean;
  readonly forceLowSample?: boolean;
}

export function StatBadge({
  n,
  label,
  compact = false,
  forceLowSample,
}: StatBadgeProps) {
  const low = forceLowSample ?? isLowSample(n);
  const text = label !== undefined ? `${label} n=${n}` : `n=${n}`;
  const className = [styles['wrap'], compact ? styles['compact'] : '']
    .filter(Boolean)
    .join(' ');

  return (
    <span className={className}>
      <span
        className={styles['nPill']}
        title={`Sample size: ${n} observations`}
        aria-label={`Sample size ${n}`}
      >
        {text}
      </span>
      {low && (
        <span
          className={styles['lowBadge']}
          data-low-sample="true"
          title={`Low sample warning: fewer than 5 observations (n=${n})`}
          aria-label={`Low sample warning, n equals ${n}`}
        >
          LOW SAMPLE
        </span>
      )}
    </span>
  );
}
