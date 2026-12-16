import { useMemo, useState } from 'react';
import { ChampionIcon } from '../../components/ChampionIcon.tsx';
import { formatPercent } from '../../core/scout';
import type { PlayerChampionPoolRow, PlayerPoolGroup, PlayerPoolsViewModel } from '../../core/scout';
import { RecencyIndicator, RoleBadge, StatBadge, WilsonBar } from '../../ui';
import styles from './ScoutView.module.css';

export interface PlayerPoolsSectionProps {
  readonly model: PlayerPoolsViewModel;
  readonly ddVersion: string;
}

type PoolSortKey = 'comfortScore' | 'games' | 'winRate' | 'rwGames' | 'share' | 'name';
type SortDir = 'asc' | 'desc';

export function PlayerPoolsSection({ model, ddVersion }: PlayerPoolsSectionProps) {
  const [showSubs, setShowSubs] = useState(false);
  const [sortKey, setSortKey] = useState<PoolSortKey>('comfortScore');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [expandedOverrides, setExpandedOverrides] = useState<Readonly<Record<string, boolean>>>({});

  const visibleRoleGroups = useMemo(() => {
    return model.roleGroups
      .map((group) => ({
        role: group.role,
        players: showSubs ? group.players : group.players.filter((p) => p.isStarter),
      }))
      .filter((group) => group.players.length > 0);
  }, [model.roleGroups, showSubs]);

  const hiddenSubCount = model.players.length - model.starters.length;

  function isExpanded(player: PlayerPoolGroup): boolean {
    const override = expandedOverrides[player.playerId];
    if (override !== undefined) {
      return override;
    }
    return player.isStarter;
  }

  function togglePlayer(player: PlayerPoolGroup): void {
    const current = isExpanded(player);
    setExpandedOverrides((prev) => ({
      ...prev,
      [player.playerId]: !current,
    }));
  }

  function setAllExpanded(nextState: boolean): void {
    const next: Record<string, boolean> = {};
    for (const player of model.players) {
      next[player.playerId] = nextState;
    }
    setExpandedOverrides(next);
  }

  function toggleSort(key: PoolSortKey): void {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' ? 'asc' : 'desc');
    }
  }

  function ariaSortFor(key: PoolSortKey): 'ascending' | 'descending' | 'none' {
    if (sortKey !== key) {
      return 'none';
    }
    return sortDir === 'asc' ? 'ascending' : 'descending';
  }

  function sortChampions(rows: readonly PlayerChampionPoolRow[]): readonly PlayerChampionPoolRow[] {
    return [...rows].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'comfortScore':
          cmp = a.comfortScore - b.comfortScore || a.rwGames - b.rwGames;
          break;
        case 'games':
          cmp = a.games - b.games || a.comfortScore - b.comfortScore;
          break;
        case 'winRate':
          cmp = a.winRate - b.winRate || a.games - b.games;
          break;
        case 'rwGames':
          cmp = a.rwGames - b.rwGames || a.games - b.games;
          break;
        case 'share':
          cmp = a.shareOfPlayerGames - b.shareOfPlayerGames || a.games - b.games;
          break;
        case 'name':
          cmp = a.champion.name.localeCompare(b.champion.name);
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }

  return (
    <section
      id="scout-pools"
      className={styles['section']}
      aria-labelledby="heading-player-pools"
      data-testid="section-player-pools"
    >
      <div className={styles['sectionHeader']}>
        <div className={styles['sectionTitleGroup']}>
          <h2 id="heading-player-pools" className={styles['sectionTitle']}>
            3. Champion pools per player
          </h2>
          <p className={styles['sectionDesc']}>
            Role-grouped pools (Top, Jgl, Mid, Bot, Sup). Comfort score (0-100) shrinks recency-weighted win rate toward the player&apos;s prior so one lucky win never dominates. {model.scopeNote}
          </p>
        </div>
        <div className={styles['sectionControls']}>
          <StatBadge n={model.players.length} label="Players" compact />
          {hiddenSubCount > 0 && (
            <button
              type="button"
              className={`${styles['sectionTab']} ${showSubs ? styles['sectionTabActive'] : ''}`}
              onClick={() => {
                setShowSubs((prev) => !prev);
              }}
            >
              {showSubs ? 'Starters only' : `Show subs/former (+${hiddenSubCount})`}
            </button>
          )}
          <button
            type="button"
            className={styles['sectionTab']}
            onClick={() => {
              setAllExpanded(true);
            }}
          >
            Expand all
          </button>
          <button
            type="button"
            className={styles['sectionTab']}
            onClick={() => {
              setAllExpanded(false);
            }}
          >
            Collapse all
          </button>
        </div>
      </div>

      {visibleRoleGroups.length === 0 ? (
        <div className={styles['emptyState']}>
          No player champion pool data found for this team and filter window (n=0).
        </div>
      ) : (
        <div className={styles['playerStack']}>
          {visibleRoleGroups.map((group) => (
            <div key={group.role} className={styles['roleGroup']}>
              {group.players.map((player) => {
                const expanded = isExpanded(player);
                const sortedChamps = sortChampions(player.champions);
                const panelId = `player-pool-body-${player.playerId}`;

                return (
                  <div
                    key={player.playerId}
                    className={styles['playerCard']}
                    data-testid={`player-pool-card-${player.role}-${player.name}`}
                  >
                    <button
                      type="button"
                      className={styles['playerHeaderBtn']}
                      aria-expanded={expanded}
                      aria-controls={panelId}
                      onClick={() => {
                        togglePlayer(player);
                      }}
                    >
                      <span className={styles['playerIdentity']}>
                        <span className={styles['expandChevron']} aria-hidden="true">
                          {expanded ? '▼' : '▶'}
                        </span>
                        <RoleBadge role={player.role} />
                        <span className={styles['playerName']}>{player.name}</span>
                        {player.isStarter ? (
                          <span className={styles['starterPill']}>Starter</span>
                        ) : (
                          <span className={styles['subPill']}>Sub / Roster</span>
                        )}
                      </span>

                      <span className={styles['playerStats']}>
                        <StatBadge n={player.n} label="Games" compact forceLowSample={player.lowSample} />
                        <span>
                          WR {formatPercent(player.winRate, 0)} ({player.wins}/{player.n})
                        </span>
                        <span>
                          {player.uniqueChampions} unique, {player.comfortCount} comfort (3+g)
                        </span>
                        <RecencyIndicator recency={player.recency} />
                      </span>
                    </button>

                    {expanded && (
                      <div id={panelId} className={styles['playerBody']}>
                        {sortedChamps.length === 0 ? (
                          <div className={styles['emptyState']}>
                            No games recorded for {player.name} in this patch window (n=0).
                          </div>
                        ) : (
                          <div className={styles['tableWrap']}>
                            <table
                              className={styles['table']}
                              aria-label={`${player.name} champion pool`}
                            >
                              <thead>
                                <tr>
                                  <th aria-sort={ariaSortFor('name')}>
                                    <button
                                      type="button"
                                      className={styles['sortBtn']}
                                      onClick={() => {
                                        toggleSort('name');
                                      }}
                                    >
                                      Champion
                                      {sortKey === 'name' && (
                                        <span className={styles['sortArrow']}>
                                          {sortDir === 'asc' ? '▲' : '▼'}
                                        </span>
                                      )}
                                    </button>
                                  </th>
                                  <th aria-sort={ariaSortFor('games')}>
                                    <button
                                      type="button"
                                      className={styles['sortBtn']}
                                      onClick={() => {
                                        toggleSort('games');
                                      }}
                                    >
                                      Games (n)
                                      {sortKey === 'games' && (
                                        <span className={styles['sortArrow']}>
                                          {sortDir === 'asc' ? '▲' : '▼'}
                                        </span>
                                      )}
                                    </button>
                                  </th>
                                  <th aria-sort={ariaSortFor('winRate')}>
                                    <button
                                      type="button"
                                      className={styles['sortBtn']}
                                      onClick={() => {
                                        toggleSort('winRate');
                                      }}
                                    >
                                      Win rate (95% CI)
                                      {sortKey === 'winRate' && (
                                        <span className={styles['sortArrow']}>
                                          {sortDir === 'asc' ? '▲' : '▼'}
                                        </span>
                                      )}
                                    </button>
                                  </th>
                                  <th aria-sort={ariaSortFor('rwGames')}>
                                    <button
                                      type="button"
                                      className={styles['sortBtn']}
                                      onClick={() => {
                                        toggleSort('rwGames');
                                      }}
                                    >
                                      Recency weight
                                      {sortKey === 'rwGames' && (
                                        <span className={styles['sortArrow']}>
                                          {sortDir === 'asc' ? '▲' : '▼'}
                                        </span>
                                      )}
                                    </button>
                                  </th>
                                  <th aria-sort={ariaSortFor('comfortScore')}>
                                    <button
                                      type="button"
                                      className={styles['sortBtn']}
                                      onClick={() => {
                                        toggleSort('comfortScore');
                                      }}
                                    >
                                      Comfort score
                                      {sortKey === 'comfortScore' && (
                                        <span className={styles['sortArrow']}>
                                          {sortDir === 'asc' ? '▲' : '▼'}
                                        </span>
                                      )}
                                    </button>
                                  </th>
                                  <th aria-sort={ariaSortFor('share')}>
                                    <button
                                      type="button"
                                      className={styles['sortBtn']}
                                      onClick={() => {
                                        toggleSort('share');
                                      }}
                                    >
                                      Share of games
                                      {sortKey === 'share' && (
                                        <span className={styles['sortArrow']}>
                                          {sortDir === 'asc' ? '▲' : '▼'}
                                        </span>
                                      )}
                                    </button>
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {sortedChamps.map((row) => (
                                  <tr key={`${player.playerId}-${row.champion.id}`}>
                                    <td>
                                      <span className={styles['champCell']}>
                                        <ChampionIcon
                                          name={row.champion.name}
                                          ddKey={row.champion.ddKey}
                                          ddVersion={ddVersion}
                                          {...(player.role === 'unassigned'
                                            ? {}
                                            : {primaryRole: player.role})}
                                          size="sm"
                                        />
                                        <span className={styles['champName']}>
                                          {row.champion.name}
                                        </span>
                                      </span>
                                    </td>
                                    <td>
                                      <StatBadge
                                        n={row.n}
                                        compact
                                        forceLowSample={row.lowSample}
                                      />
                                    </td>
                                    <td>
                                      <WilsonBar
                                        value={row.winRate}
                                        ci={row.winRateCi}
                                        count={row.wins}
                                        n={row.n}
                                        tone={row.winRate >= 0.5 ? 'ok' : 'red'}
                                      />
                                    </td>
                                    <td>
                                      <RecencyIndicator recency={row.recency} />
                                      <span className={styles['muted']}>
                                        {' '}
                                        (eff {row.rwGames.toFixed(1)})
                                      </span>
                                    </td>
                                    <td>
                                      <div className={styles['comfortWrap']}>
                                        <div
                                          className={styles['comfortTrack']}
                                          aria-hidden="true"
                                        >
                                          <div
                                            className={styles['comfortFill']}
                                            style={{ width: `${row.comfortScore}%` }}
                                          />
                                        </div>
                                        <span className={styles['comfortVal']}>
                                          {row.comfortScore}
                                        </span>
                                      </div>
                                    </td>
                                    <td>
                                      <span>
                                        {formatPercent(row.shareOfPlayerGames, 1)} ({row.games}/
                                        {player.n})
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
