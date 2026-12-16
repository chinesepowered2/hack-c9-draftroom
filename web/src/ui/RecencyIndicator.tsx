import type { RecencyMeta } from '../core/scout';
import styles from './RecencyIndicator.module.css';

export interface RecencyIndicatorProps {
  readonly recency: RecencyMeta;
  readonly showLabel?: boolean;
}

export function RecencyIndicator({
  recency,
  showLabel = true,
}: RecencyIndicatorProps) {
  const activeBars =
    recency.tier === 'high' ? 3 : recency.tier === 'medium' ? 2 : recency.tier === 'low' ? 1 : 0;

  const tierClass = styles[`tier_${recency.tier}`] ?? '';
  const scopePart =
    recency.scopeNote !== undefined ? ` (${recency.scopeNote})` : '';
  const tooltip = `Recency weight (120-day half-life): avg ${recency.avgWeight.toFixed(2)}, effective rw=${recency.rwTotal.toFixed(2)}${scopePart}`;

  return (
    <span
      className={`${styles['wrap']} ${tierClass}`}
      title={tooltip}
      aria-label={tooltip}
    >
      <span className={styles['bars']} aria-hidden="true">
        <span className={`${styles['bar']} ${styles['bar1']} ${activeBars >= 1 ? styles['active'] : ''}`} />
        <span className={`${styles['bar']} ${styles['bar2']} ${activeBars >= 2 ? styles['active'] : ''}`} />
        <span className={`${styles['bar']} ${styles['bar3']} ${activeBars >= 3 ? styles['active'] : ''}`} />
      </span>
      {showLabel && <span className={styles['label']}>{recency.label}</span>}
    </span>
  );
}
