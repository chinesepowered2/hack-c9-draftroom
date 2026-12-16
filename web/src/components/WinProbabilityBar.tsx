import { SideBadge } from './SideBadge.tsx';
import styles from './WinProbabilityBar.module.css';

export interface WinProbabilityBarProps {
  readonly blueWinProb: number | null;
  readonly blueTeamName: string;
  readonly redTeamName: string;
  readonly lastDelta?: number | null;
  readonly lastActionLabel?: string | null;
  readonly uncertaintyBand?: number | null;
}

function clampProb(value: number): number {
  return Math.max(0.02, Math.min(0.98, value));
}

function formatPct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function formatDelta(delta: number): string {
  const sign = delta >= 0 ? '+' : '';
  return `${sign}${(delta * 100).toFixed(1)}%`;
}

export function WinProbabilityBar({
  blueWinProb,
  blueTeamName,
  redTeamName,
  lastDelta = null,
  lastActionLabel = null,
  uncertaintyBand = null,
}: WinProbabilityBarProps) {
  const isLoaded = blueWinProb !== null;
  const clampedBlue = isLoaded ? clampProb(blueWinProb) : 0.5;
  const blueWidthPct = `${(clampedBlue * 100).toFixed(2)}%`;

  const blueText = isLoaded ? formatPct(clampedBlue) : '--';
  const redText = isLoaded ? formatPct(1 - clampedBlue) : '--';

  const deltaToneClass =
    lastDelta === null
      ? styles['deltaNeutral']
      : lastDelta > 0
        ? styles['deltaUp']
        : lastDelta < 0
          ? styles['deltaDown']
          : styles['deltaNeutral'];

  return (
    <section
      className={styles['wrapper']}
      aria-label="Live draft win probability"
      data-testid="win-probability-bar"
    >
      <div className={styles['headerRow']}>
        <div className={styles['teamSide']}>
          <SideBadge side="blue" compact />
          <span className={styles['teamName']}>{blueTeamName}</span>
          <strong className={styles['pctBlue']} data-testid="win-prob-blue">
            {blueText}
          </strong>
        </div>

        <div className={styles['centerMeta']}>
          {isLoaded ? (
            <span className={styles['statusText']}>
              Win prob
              {uncertaintyBand !== null ? ` (+/- ${(uncertaintyBand * 100).toFixed(1)}%)` : ''}
            </span>
          ) : (
            <span className={styles['statusMuted']} data-testid="win-prob-status">
              model not loaded
            </span>
          )}
          {lastActionLabel !== null && (
            <span
              className={`${styles['deltaChip']} ${deltaToneClass ?? ''}`}
              data-testid="win-prob-delta"
            >
              {lastDelta !== null ? `${formatDelta(lastDelta)} after ${lastActionLabel}` : `-- after ${lastActionLabel}`}
            </span>
          )}
        </div>

        <div className={`${styles['teamSide']} ${styles['teamSideRight']}`}>
          <strong className={styles['pctRed']} data-testid="win-prob-red">
            {redText}
          </strong>
          <span className={styles['teamName']}>{redTeamName}</span>
          <SideBadge side="red" compact />
        </div>
      </div>

      <div
        className={styles['track']}
        role="progressbar"
        aria-label={`${blueTeamName} win probability`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={isLoaded ? Math.round(clampedBlue * 100) : undefined}
        aria-valuetext={isLoaded ? `${blueText} ${blueTeamName}` : 'Model not loaded'}
      >
        <div
          className={`${styles['blueFill']} ${!isLoaded ? styles['unloadedFill'] : ''}`}
          style={{ width: blueWidthPct }}
        />
        <div className={styles['midline']} aria-hidden="true" />
      </div>
    </section>
  );
}
