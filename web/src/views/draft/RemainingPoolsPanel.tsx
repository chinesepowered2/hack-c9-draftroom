import type { ChampionRecord } from '../../core/data.ts';
import {
  ROLE_LABELS,
  poolWarnings,
  remainingPool,
} from '../../core/rules';
import type { PlayerComfort, SeriesState, Side } from '../../core/rules';
import styles from './RemainingPoolsPanel.module.css';

export interface RemainingPoolsPanelProps {
  readonly side: Side;
  readonly teamName: string;
  readonly series: SeriesState;
  readonly players: readonly PlayerComfort[];
  readonly championMap: ReadonlyMap<string, ChampionRecord>;
  readonly minComfort: number;
  readonly onChangeMinComfort?: (value: number) => void;
}

export function RemainingPoolsPanel({
  side,
  teamName,
  series,
  players,
  championMap,
  minComfort,
  onChangeMinComfort,
}: RemainingPoolsPanelProps) {
  const pools = remainingPool(series, players, side);
  const warnings = poolWarnings(series, players, minComfort, side);
  const warnedIds = new Set<string>(warnings.map((w) => w.playerId));

  function formatChampionName(id: string): string {
    return championMap.get(id)?.name ?? id;
  }

  return (
    <section
      className={styles['panel']}
      aria-label={`${teamName} remaining comfort pools`}
      data-testid={`remaining-pools-${side}`}
    >
      <div className={styles['header']}>
        <div className={styles['titleGroup']}>
          <h3 className={styles['title']}>Remaining pools</h3>
          <span className={styles['subtitle']}>n={players.length} players</span>
        </div>

        {onChangeMinComfort !== undefined && (
          <label className={styles['thresholdLabel']}>
            <span>Warn &lt;</span>
            <input
              type="number"
              className={styles['thresholdInput']}
              min={1}
              max={10}
              value={minComfort}
              aria-label="Comfort pool warning threshold"
              onChange={(event) => {
                const parsed = Number.parseInt(event.target.value, 10);
                if (!Number.isNaN(parsed)) {
                  onChangeMinComfort(parsed);
                }
              }}
            />
          </label>
        )}
      </div>

      <ul className={styles['list']}>
        {pools.map((pool) => {
          const isWarn = warnedIds.has(pool.playerId);
          const remainingNames = pool.remainingChampions.map(formatChampionName);
          const lockedNames = pool.lockedOutChampions.map(
            (entry) => `${formatChampionName(entry.championId)} (G${entry.reason.gameNumber})`,
          );

          const tooltipParts = [
            remainingNames.length > 0
              ? `Remaining (${remainingNames.length}): ${remainingNames.join(', ')}`
              : 'Remaining (0): none left',
          ];
          if (lockedNames.length > 0) {
            tooltipParts.push(`Locked out: ${lockedNames.join(', ')}`);
          }
          const tooltipText = tooltipParts.join(' | ');

          return (
            <li
              key={pool.playerId}
              className={`${styles['row']} ${isWarn ? styles['rowWarn'] : ''}`}
              title={tooltipText}
              tabIndex={0}
              data-testid={`pool-row-${pool.playerId}`}
              data-warning={isWarn ? 'true' : 'false'}
              aria-label={`${pool.name} (${ROLE_LABELS[pool.role]}): ${pool.remainingChampions.length} of ${pool.totalComfort} comfort champions remaining. ${tooltipText}`}
            >
              <div className={styles['rowMain']}>
                <span className={styles['rolePill']}>{ROLE_LABELS[pool.role]}</span>
                <span className={styles['playerName']}>{pool.name}</span>
                <div className={styles['counts']}>
                  <span
                    className={`${styles['countValue']} ${isWarn ? styles['countWarn'] : ''}`}
                    data-testid={`pool-count-${pool.playerId}`}
                  >
                    {pool.remainingChampions.length}/{pool.totalComfort}
                  </span>
                  {isWarn && (
                    <span className={styles['warnBadge']} data-testid={`pool-warn-${pool.playerId}`}>
                      LOW (&lt;{minComfort})
                    </span>
                  )}
                </div>
              </div>
              <div className={styles['champsLine']}>
                {remainingNames.length > 0 ? remainingNames.join(', ') : 'No comfort picks left'}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
