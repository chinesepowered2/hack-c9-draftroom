import type { ChampionRecord } from '../../core/data.ts';
import { poolsProjection } from '../../core/planner';
import type { PlanNode } from '../../core/planner';
import { ROLE_LABELS } from '../../core/rules';
import type { PlayerComfort } from '../../core/rules';
import { isLowSample } from '../../core/scout';
import styles from './PoolsProjectionTable.module.css';

export interface PoolsProjectionTableProps {
  readonly node: PlanNode;
  readonly players: readonly PlayerComfort[];
  readonly championMap: ReadonlyMap<string, ChampionRecord>;
}

const MIN_COMFORT = 3;

export function PoolsProjectionTable({
  node,
  players,
  championMap,
}: PoolsProjectionTableProps) {
  const projection = poolsProjection(node, { players }, MIN_COMFORT);
  const playerById = new Map(players.map((player) => [player.playerId, player]));

  function championName(championId: string): string {
    return championMap.get(championId)?.name ?? championId;
  }

  return (
    <section
      className={styles['section']}
      aria-label={`Comfort pools projection for game ${node.gameNumber}`}
      data-testid="planner-pools"
    >
      <div className={styles['header']}>
        <h4 className={styles['title']}>Pools projection</h4>
        <span className={styles['subtitle']}>
          n={players.length} players, warn below {MIN_COMFORT} comfort picks
        </span>
      </div>

      {projection.warnings.length > 0 && (
        <ul className={styles['warningList']} data-testid="planner-pool-warnings">
          {projection.warnings.map((warning) => (
            <li key={warning.playerId} className={styles['warningItem']}>
              {warning.name} ({ROLE_LABELS[warning.role]}): {warning.remainingCount} remaining,
              below {warning.minComfort}
            </li>
          ))}
        </ul>
      )}

      {players.length === 0 ? (
        <p className={styles['empty']}>No player comfort data for this team.</p>
      ) : (
        <div className={styles['tableWrap']}>
          <table className={styles['table']} data-testid="planner-pools-table">
            <thead>
              <tr>
                <th scope="col">Role</th>
                <th scope="col">Player</th>
                <th scope="col">Remaining</th>
                <th scope="col">Sample</th>
                <th scope="col">Patch window</th>
                <th scope="col">Remaining comfort picks</th>
              </tr>
            </thead>
            <tbody>
              {projection.players.map((pool) => {
                const comfort = playerById.get(pool.playerId);
                const sampleGames = comfort?.games ?? 0;
                const patchWindow =
                  comfort?.patchWindow !== undefined && comfort.patchWindow !== ''
                    ? comfort.patchWindow
                    : 'n/a';
                const lowSample = isLowSample(sampleGames);
                const remainingNames = pool.remainingChampions.map(championName);
                const lockedNames = pool.lockedOutChampions.map(
                  (entry) => `${championName(entry.championId)} (G${entry.reason.gameNumber})`,
                );
                const detail = [
                  remainingNames.length > 0
                    ? `Remaining (${remainingNames.length}): ${remainingNames.join(', ')}`
                    : 'Remaining (0): none left',
                  lockedNames.length > 0 ? `Locked out: ${lockedNames.join(', ')}` : '',
                ]
                  .filter(Boolean)
                  .join(' | ');

                return (
                  <tr
                    key={pool.playerId}
                    className={`${styles['row']} ${pool.warning ? styles['rowWarn'] : ''}`}
                    data-testid={`planner-pool-row-${pool.playerId}`}
                    data-warning={pool.warning ? 'true' : 'false'}
                  >
                    <td>
                      <span className={styles['rolePill']}>{ROLE_LABELS[pool.role]}</span>
                    </td>
                    <td className={styles['playerName']}>{pool.name}</td>
                    <td>
                      <span
                        className={`${styles['count']} ${pool.warning ? styles['countWarn'] : ''}`}
                      >
                        {pool.remainingCount}/{pool.totalComfort}
                      </span>
                      {pool.warning && (
                        <span
                          className={styles['warnBadge']}
                          data-testid={`planner-pool-warning-${pool.playerId}`}
                        >
                          LOW (&lt;{MIN_COMFORT})
                        </span>
                      )}
                    </td>
                    <td>
                      <span>n={sampleGames} games</span>
                      {lowSample && (
                        <span
                          className={styles['lowSampleBadge']}
                          title="Low sample: fewer than 5 games"
                        >
                          LOW SAMPLE
                        </span>
                      )}
                    </td>
                    <td>{patchWindow}</td>
                    <td className={styles['champs']} title={detail}>
                      {remainingNames.length > 0 ? remainingNames.join(', ') : 'No comfort picks left'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
