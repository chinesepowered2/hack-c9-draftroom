import type { Side } from '../core/rules';
import { SideBadge } from './SideBadge.tsx';
import styles from './WinProbabilityBar.module.css';

export interface WinProbabilityBarProps {
  readonly blueWinProb: number | null;
  readonly blueTeamName: string;
  readonly redTeamName: string;
  readonly ourSide?: Side;
  readonly lastDelta?: number | null;
  readonly lastActionLabel?: string | null;
  readonly bandLo?: number | null;
  readonly bandHi?: number | null;
  readonly uncertaintyBand?: number | null;
}

function clampProb(value: number): number {
  return Math.max(0.02, Math.min(0.98, value));
}

function clampBand(value: number): number {
  return Math.max(0.0, Math.min(1.0, value));
}

function formatPct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function formatDelta(delta: number): string {
  const pct = delta * 100;
  const rounded = Math.abs(pct) < 0.05 ? 0 : pct;
  const sign = rounded >= 0 ? '+' : '';
  return `${sign}${rounded.toFixed(1)}%`;
}

export function WinProbabilityBar({
  blueWinProb,
  blueTeamName,
  redTeamName,
  ourSide = 'blue',
  lastDelta = null,
  lastActionLabel = null,
  bandLo = null,
  bandHi = null,
  uncertaintyBand = null,
}: WinProbabilityBarProps) {
  const isLoaded = blueWinProb !== null;
  const c9Side: Side = ourSide;
  const oppSide: Side = c9Side === 'blue' ? 'red' : 'blue';
  const c9TeamName = c9Side === 'blue' ? blueTeamName : redTeamName;
  const oppTeamName = c9Side === 'blue' ? redTeamName : blueTeamName;

  const rawC9 = isLoaded ? (c9Side === 'blue' ? blueWinProb : 1 - blueWinProb) : 0.5;
  const clampedC9 = isLoaded ? clampProb(rawC9) : 0.5;
  const c9WidthPct = `${(clampedC9 * 100).toFixed(2)}%`;

  const c9Text = isLoaded ? formatPct(clampedC9) : '--';
  const oppText = isLoaded ? formatPct(1 - clampedC9) : '--';

  let resolvedLo: number | null = null;
  let resolvedHi: number | null = null;
  if (isLoaded) {
    if (bandLo !== null && bandHi !== null) {
      const orientedLo = c9Side === 'blue' ? bandLo : 1 - bandHi;
      const orientedHi = c9Side === 'blue' ? bandHi : 1 - bandLo;
      resolvedLo = clampBand(Math.min(orientedLo, orientedHi));
      resolvedHi = clampBand(Math.max(orientedLo, orientedHi));
    } else if (uncertaintyBand !== null) {
      resolvedLo = clampBand(clampedC9 - uncertaintyBand);
      resolvedHi = clampBand(clampedC9 + uncertaintyBand);
    }
  }

  const c9Delta =
    lastDelta === null ? null : c9Side === 'blue' ? lastDelta : -lastDelta;

  const deltaToneClass =
    c9Delta === null
      ? styles['deltaNeutral']
      : c9Delta > 0.0005
        ? styles['deltaUp']
        : c9Delta < -0.0005
          ? styles['deltaDown']
          : styles['deltaNeutral'];

  const bandLeftPct =
    resolvedLo !== null ? `${(resolvedLo * 100).toFixed(2)}%` : undefined;
  const bandWidthPct =
    resolvedLo !== null && resolvedHi !== null
      ? `${Math.max(0, (resolvedHi - resolvedLo) * 100).toFixed(2)}%`
      : undefined;

  return (
    <section
      className={styles['wrapper']}
      aria-label="C9 win probability"
      data-testid="win-probability-bar"
    >
      <div className={styles['headerRow']}>
        <div className={styles['teamSide']}>
          <SideBadge side={c9Side} compact />
          <span className={styles['teamName']}>{c9TeamName}</span>
          <strong
            className={c9Side === 'blue' ? styles['pctBlue'] : styles['pctRed']}
            data-testid={c9Side === 'blue' ? 'win-prob-blue' : 'win-prob-red'}
            data-c9-prob="true"
          >
            {c9Text}
          </strong>
        </div>

        <div className={styles['centerMeta']}>
          {isLoaded ? (
            <>
              <span className={styles['statusText']} data-testid="win-prob-label">
                C9 win probability
              </span>
              <strong className={styles['c9ProbValue']} data-testid="win-prob-c9">
                {c9Text}
              </strong>
              {resolvedLo !== null && resolvedHi !== null && (
                <span className={styles['bandRange']} data-testid="win-prob-band">
                  {formatPct(resolvedLo)}..{formatPct(resolvedHi)}
                </span>
              )}
            </>
          ) : (
            <>
              <span className={styles['statusText']} data-testid="win-prob-label">
                C9 win probability:
              </span>
              <span className={styles['statusMuted']} data-testid="win-prob-status">
                model not loaded
              </span>
            </>
          )}
          {lastActionLabel !== null && (
            <span
              className={`${styles['deltaChip']} ${deltaToneClass ?? ''}`}
              data-testid="win-prob-delta"
            >
              {c9Delta !== null
                ? `${formatDelta(c9Delta)} after ${lastActionLabel}`
                : `-- after ${lastActionLabel}`}
            </span>
          )}
        </div>

        <div className={`${styles['teamSide']} ${styles['teamSideRight']}`}>
          <strong
            className={oppSide === 'blue' ? styles['pctBlue'] : styles['pctRed']}
            data-testid={oppSide === 'blue' ? 'win-prob-blue' : 'win-prob-red'}
          >
            {oppText}
          </strong>
          <span className={styles['teamName']}>{oppTeamName}</span>
          <SideBadge side={oppSide} compact />
        </div>
      </div>

      <div
        className={styles['track']}
        role="progressbar"
        aria-label="C9 win probability"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={isLoaded ? Math.round(clampedC9 * 100) : undefined}
        aria-valuetext={
          isLoaded
            ? resolvedLo !== null && resolvedHi !== null
              ? `${c9Text} (${formatPct(resolvedLo)} to ${formatPct(resolvedHi)})`
              : `${c9Text} ${c9TeamName}`
            : 'Model not loaded'
        }
      >
        <div
          className={`${styles['blueFill']} ${!isLoaded ? styles['unloadedFill'] : ''}`}
          style={{ width: c9WidthPct }}
        />
        {isLoaded && bandLeftPct !== undefined && bandWidthPct !== undefined && (
          <div
            className={styles['bandOverlay']}
            style={{ left: bandLeftPct, width: bandWidthPct }}
            aria-hidden="true"
          />
        )}
        <div className={styles['midline']} aria-hidden="true" />
      </div>
    </section>
  );
}
