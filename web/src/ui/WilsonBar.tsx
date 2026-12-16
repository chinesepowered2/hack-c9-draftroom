import type { ConfidenceInterval } from '../core/data.ts';
import { clamp, formatPercent } from '../core/scout';
import styles from './WilsonBar.module.css';

export interface WilsonBarProps {
  readonly value: number;
  readonly ci: ConfidenceInterval;
  readonly count: number;
  readonly n: number;
  readonly tone?: 'blue' | 'red' | 'c9' | 'ok';
  readonly valueSuffix?: string;
}

export function WilsonBar({
  value,
  ci,
  count,
  n,
  tone = 'c9',
  valueSuffix,
}: WilsonBarProps) {
  const safeVal = clamp(value, 0, 1);
  const low = clamp(ci[0], 0, 1);
  const high = clamp(ci[1], 0, 1);

  const barWidth = safeVal * 100;
  const xLow = low * 100;
  const xHigh = high * 100;

  const ciText = `95% Wilson CI: ${formatPercent(low, 0)} to ${formatPercent(high, 0)}`;
  const fillClass = styles[`fill_${tone}`] ?? styles['fill_c9'];

  return (
    <div
      className={styles['wrap']}
      title={`${formatPercent(safeVal, 1)} (${count}/${n}, n=${n}). ${ciText}`}
    >
      <div className={styles['topRow']}>
        <span className={styles['pct']}>
          {formatPercent(safeVal, 1)}
          {valueSuffix !== undefined ? ` ${valueSuffix}` : ''}
        </span>
        <span className={styles['sub']}>
          {count}/{n}
        </span>
      </div>
      <svg
        className={styles['svg']}
        viewBox="0 0 100 12"
        preserveAspectRatio="none"
        role="img"
        aria-label={`${formatPercent(safeVal, 1)}, ${count} of ${n}, ${ciText}`}
      >
        <rect className={styles['track']} x="0.5" y="2" width="99" height="8" rx="2" />
        {barWidth > 0 && (
          <rect
            className={fillClass}
            x="0.5"
            y="2"
            width={Math.max(1, barWidth - 0.5)}
            height="8"
            rx="2"
          />
        )}
        {n > 0 && (
          <g className={styles['whisker']}>
            <line x1={xLow} y1="6" x2={xHigh} y2="6" />
            <line x1={xLow} y1="3" x2={xLow} y2="9" />
            <line x1={xHigh} y1="3" x2={xHigh} y2="9" />
          </g>
        )}
      </svg>
    </div>
  );
}
