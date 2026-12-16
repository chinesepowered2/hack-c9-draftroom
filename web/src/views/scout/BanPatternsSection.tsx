import { useMemo, useState } from 'react';
import { ChampionIcon } from '../../components/ChampionIcon.tsx';
import { SideBadge } from '../../components/SideBadge.tsx';
import { formatPercent } from '../../core/scout';
import type { BanHeatRow, BanPatternsViewModel, SideFilter } from '../../core/scout';
import { RecencyIndicator, RoleBadge, StatBadge, WilsonBar } from '../../ui';
import styles from './ScoutView.module.css';

export interface BanPatternsSectionProps {
  readonly model: BanPatternsViewModel;
  readonly sideFilter: SideFilter;
  readonly ddVersion: string;
  readonly referenceTeamName: string;
  readonly isSelfScout: boolean;
}

type BanSubTab = 'phase1' | 'phase2' | 'targets';
type HeatSortKey = 'weightedShare' | 'bans' | 'firstBan' | 'phase2' | 'recency' | 'name';
type SortDir = 'asc' | 'desc';

const DEFAULT_ROW_LIMIT = 12;

export function BanPatternsSection({
  model,
  sideFilter,
  ddVersion,
  referenceTeamName,
  isSelfScout,
}: BanPatternsSectionProps) {
  const [subTab, setSubTab] = useState<BanSubTab>('phase1');
  const [sortKey, setSortKey] = useState<HeatSortKey>('weightedShare');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [showAllHeat, setShowAllHeat] = useState(false);
  const [onlyReferenceTargets, setOnlyReferenceTargets] = useState(false);

  function toggleSort(key: HeatSortKey): void {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' ? 'asc' : 'desc');
    }
  }

  function ariaSortFor(key: HeatSortKey): 'ascending' | 'descending' | 'none' {
    if (sortKey !== key) {
      return 'none';
    }
    return sortDir === 'asc' ? 'ascending' : 'descending';
  }

  const sortHeatRows = useMemo(() => {
    return (rows: readonly BanHeatRow[]): readonly BanHeatRow[] => {
      const sorted = [...rows].sort((a, b) => {
        let cmp = 0;
        switch (sortKey) {
          case 'weightedShare':
            cmp = a.weightedShare - b.weightedShare || a.bans - b.bans;
            break;
          case 'bans':
            cmp = a.bans - b.bans || a.weightedShare - b.weightedShare;
            break;
          case 'firstBan':
            cmp = a.firstBanCount - b.firstBanCount || a.bans - b.bans;
            break;
          case 'phase2':
            cmp = a.phase2TargetHits - b.phase2TargetHits || a.bans - b.bans;
            break;
          case 'recency':
            cmp = a.recency.avgWeight - b.recency.avgWeight || a.bans - b.bans;
            break;
          case 'name':
            cmp = a.champion.name.localeCompare(b.champion.name);
            break;
        }
        return sortDir === 'asc' ? cmp : -cmp;
      });
      return showAllHeat ? sorted : sorted.slice(0, DEFAULT_ROW_LIMIT);
    };
  }, [sortKey, sortDir, showAllHeat]);

  const displayedHeatAll = useMemo(() => sortHeatRows(model.heatAll), [sortHeatRows, model.heatAll]);
  const displayedHeatBlue = useMemo(
    () => sortHeatRows(model.heatBlue),
    [sortHeatRows, model.heatBlue],
  );
  const displayedHeatRed = useMemo(
    () => sortHeatRows(model.heatRed),
    [sortHeatRows, model.heatRed],
  );

  const visibleTargetPlayers = useMemo(
    () =>
      onlyReferenceTargets
        ? model.targetPlayers.filter((row) => row.isReferenceTeam)
        : model.targetPlayers,
    [model.targetPlayers, onlyReferenceTargets],
  );

  const renderHeatTable = (
    rows: readonly BanHeatRow[],
    totalRows: number,
    tone: 'blue' | 'red' | 'c9',
    caption: string,
  ) => {
    if (rows.length === 0) {
      return <div className={styles['emptyState']}>No bans recorded for this filter (n=0).</div>;
    }

    return (
      <>
        <div className={`${styles['tableWrap']} ${showAllHeat ? styles['tableScroll'] : ''}`}>
          <table className={styles['table']} aria-label={caption}>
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
                      <span className={styles['sortArrow']}>{sortDir === 'asc' ? '▲' : '▼'}</span>
                    )}
                  </button>
                </th>
                <th aria-sort={ariaSortFor('weightedShare')}>
                  <button
                    type="button"
                    className={styles['sortBtn']}
                    onClick={() => {
                      toggleSort('weightedShare');
                    }}
                  >
                    Weighted share (95% CI)
                    {sortKey === 'weightedShare' && (
                      <span className={styles['sortArrow']}>{sortDir === 'asc' ? '▲' : '▼'}</span>
                    )}
                  </button>
                </th>
                <th aria-sort={ariaSortFor('bans')}>
                  <button
                    type="button"
                    className={styles['sortBtn']}
                    onClick={() => {
                      toggleSort('bans');
                    }}
                  >
                    Bans / n
                    {sortKey === 'bans' && (
                      <span className={styles['sortArrow']}>{sortDir === 'asc' ? '▲' : '▼'}</span>
                    )}
                  </button>
                </th>
                <th aria-sort={ariaSortFor('firstBan')}>
                  <button
                    type="button"
                    className={styles['sortBtn']}
                    onClick={() => {
                      toggleSort('firstBan');
                    }}
                  >
                    B1/R1 opener
                    {sortKey === 'firstBan' && (
                      <span className={styles['sortArrow']}>{sortDir === 'asc' ? '▲' : '▼'}</span>
                    )}
                  </button>
                </th>
                <th aria-sort={ariaSortFor('phase2')}>
                  <button
                    type="button"
                    className={styles['sortBtn']}
                    onClick={() => {
                      toggleSort('phase2');
                    }}
                  >
                    P2 target
                    {sortKey === 'phase2' && (
                      <span className={styles['sortArrow']}>{sortDir === 'asc' ? '▲' : '▼'}</span>
                    )}
                  </button>
                </th>
                <th aria-sort={ariaSortFor('recency')}>
                  <button
                    type="button"
                    className={styles['sortBtn']}
                    onClick={() => {
                      toggleSort('recency');
                    }}
                  >
                    Recency
                    {sortKey === 'recency' && (
                      <span className={styles['sortArrow']}>{sortDir === 'asc' ? '▲' : '▼'}</span>
                    )}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={`${tone}-${row.champion.id}`}>
                  <td>
                    <span className={styles['champCell']}>
                      <ChampionIcon
                        name={row.champion.name}
                        ddKey={row.champion.ddKey}
                        ddVersion={ddVersion}
                        {...(row.champion.primaryRole !== undefined
                          ? { primaryRole: row.champion.primaryRole }
                          : {})}
                        size="sm"
                      />
                      <span className={styles['champName']}>{row.champion.name}</span>
                    </span>
                  </td>
                  <td>
                    <WilsonBar
                      value={row.weightedShare}
                      ci={row.ci}
                      count={row.bans}
                      n={row.n}
                      tone={tone}
                    />
                  </td>
                  <td>
                    <StatBadge n={row.n} label={`${row.bans} bans,`} compact forceLowSample={row.lowSample} />
                  </td>
                  <td>
                    {row.firstBanCount > 0 ? (
                      <span>
                        {row.firstBanCount} ({row.firstSelectionBanCount} #1)
                      </span>
                    ) : (
                      <span className={styles['muted']}>0</span>
                    )}
                  </td>
                  <td>
                    {row.phase2TargetHits > 0 ? (
                      <span>{row.phase2TargetHits} hits</span>
                    ) : (
                      <span className={styles['muted']}>0</span>
                    )}
                  </td>
                  <td>
                    <RecencyIndicator recency={row.recency} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {totalRows > DEFAULT_ROW_LIMIT && (
          <button
            type="button"
            className={styles['showMoreBtn']}
            onClick={() => {
              setShowAllHeat((prev) => !prev);
            }}
          >
            {showAllHeat
              ? `Show top ${DEFAULT_ROW_LIMIT}`
              : `Show all ${totalRows} banned champions`}
          </button>
        )}
      </>
    );
  };

  return (
    <section
      id="scout-bans"
      className={styles['section']}
      aria-labelledby="heading-ban-patterns"
      data-testid="section-ban-patterns"
    >
      <div className={styles['sectionHeader']}>
        <div className={styles['sectionTitleGroup']}>
          <h2 id="heading-ban-patterns" className={styles['sectionTitle']}>
            1. Ban patterns and target bans
          </h2>
          <p className={styles['sectionDesc']}>
            First-phase B1-B3 ban heat by side, second-phase B4-B5 bans, and target bans hitting opposing top-5 pools. Bars show recency-weighted ban share with 95% Wilson whiskers.
          </p>
        </div>
        <div className={styles['sectionControls']}>
          <StatBadge n={model.totalGames} label="Filtered" />
          <div className={styles['segmented']} role="tablist" aria-label="Ban pattern views">
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'phase1'}
              className={`${styles['segBtn']} ${subTab === 'phase1' ? styles['segBtnActive'] : ''}`}
              onClick={() => {
                setSubTab('phase1');
              }}
            >
              B1-B3 &amp; Heat
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'phase2'}
              className={`${styles['segBtn']} ${subTab === 'phase2' ? styles['segBtnActive'] : ''}`}
              onClick={() => {
                setSubTab('phase2');
              }}
            >
              Phase 2 (B4-B5)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'targets'}
              className={`${styles['segBtn']} ${subTab === 'targets' ? styles['segBtnActive'] : ''}`}
              onClick={() => {
                setSubTab('targets');
              }}
              data-testid="ban-subtab-targets"
            >
              Target bans ({model.targetPlayers.length})
            </button>
          </div>
        </div>
      </div>

      {/* Always surface headline target-ban callouts against Cloud9 Kia (or selected opponent in self-scout) */}
      {model.referenceCallouts.length > 0 && (
        <div className={styles['calloutList']} data-testid="target-ban-callouts">
          {model.referenceCallouts.slice(0, 3).map((callout) => (
            <div key={callout.targetPlayerId} className={styles['calloutCard']}>
              <p className={styles['calloutSentence']}>{callout.summarySentence}</p>
              <div className={styles['calloutMeta']}>
                <RoleBadge role={callout.targetRole} />
                <StatBadge n={callout.n} compact forceLowSample={callout.lowSample} />
                <RecencyIndicator recency={callout.recency} />
                <span className={styles['champChipList']}>
                  {callout.champions.slice(0, 4).map((c) => (
                    <span key={c.champion.id} className={styles['champChip']}>
                      {c.champion.name} ({c.hits}/{c.n})
                    </span>
                  ))}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {subTab === 'phase1' && (
        <>
          {sideFilter === 'all' ? (
            <div className={styles['twoCol']}>
              <div className={styles['subPanel']}>
                <div className={styles['subPanelHeader']}>
                  <h3 className={styles['subPanelTitle']}>
                    <SideBadge side="blue" compact />
                    <span>Blue side ban heat (B1-B3 openers tagged)</span>
                  </h3>
                  <StatBadge n={model.blueGames} compact />
                </div>
                {renderHeatTable(displayedHeatBlue, model.heatBlue.length, 'blue', 'Blue side ban heat list')}
              </div>

              <div className={styles['subPanel']}>
                <div className={styles['subPanelHeader']}>
                  <h3 className={styles['subPanelTitle']}>
                    <SideBadge side="red" compact />
                    <span>Red side ban heat (R1-R3 openers tagged)</span>
                  </h3>
                  <StatBadge n={model.redGames} compact />
                </div>
                {renderHeatTable(displayedHeatRed, model.heatRed.length, 'red', 'Red side ban heat list')}
              </div>
            </div>
          ) : (
            <div className={styles['subPanel']}>
              <div className={styles['subPanelHeader']}>
                <h3 className={styles['subPanelTitle']}>
                  <SideBadge side={sideFilter} compact />
                  <span>{sideFilter === 'blue' ? 'Blue' : 'Red'} side ban heat</span>
                </h3>
                <StatBadge n={model.totalGames} compact />
              </div>
              {renderHeatTable(
                displayedHeatAll,
                model.heatAll.length,
                sideFilter,
                `${sideFilter} side ban heat list`,
              )}
            </div>
          )}
        </>
      )}

      {subTab === 'phase2' && (
        <div className={styles['subPanel']}>
          <div className={styles['subPanelHeader']}>
            <h3 className={styles['subPanelTitle']}>
              Second-phase bans (B4-B5) landing on opposing comfort pools
            </h3>
            <StatBadge n={model.totalPhase2BansN} label="P2 bans" compact />
          </div>
          {model.phase2Bans.length === 0 ? (
            <div className={styles['emptyState']}>
              No Phase-2 target ban records found for this team (n=0).
            </div>
          ) : (
            <div className={`${styles['tableWrap']} ${styles['tableScroll']}`}>
              <table className={styles['table']} aria-label="Phase 2 target ban champions">
                <thead>
                  <tr>
                    <th>Champion</th>
                    <th>P2 hit share (95% CI)</th>
                    <th>Hits / n</th>
                    <th>Targeted roles</th>
                    <th>Players targeted</th>
                    <th>Recency</th>
                  </tr>
                </thead>
                <tbody>
                  {model.phase2Bans.map((row) => (
                    <tr key={row.champion.id}>
                      <td>
                        <span className={styles['champCell']}>
                          <ChampionIcon
                            name={row.champion.name}
                            ddKey={row.champion.ddKey}
                            ddVersion={ddVersion}
                            {...(row.champion.primaryRole !== undefined
                              ? { primaryRole: row.champion.primaryRole }
                              : {})}
                            size="sm"
                          />
                          <span className={styles['champName']}>{row.champion.name}</span>
                        </span>
                      </td>
                      <td>
                        <WilsonBar
                          value={row.share}
                          ci={row.ci}
                          count={row.hits}
                          n={row.n}
                          tone="c9"
                        />
                      </td>
                      <td>
                        <StatBadge n={row.n} label={`${row.hits} hits,`} compact forceLowSample={row.lowSample} />
                      </td>
                      <td>
                        <span className={styles['champChipList']}>
                          {row.targetedRoles.map((role) => (
                            <RoleBadge key={role} role={role} />
                          ))}
                        </span>
                      </td>
                      <td>{row.targetedPlayers.join(', ')}</td>
                      <td>
                        <RecencyIndicator recency={row.recency} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === 'targets' && (
        <div className={styles['subPanel']}>
          <div className={styles['subPanelHeader']}>
            <h3 className={styles['subPanelTitle']}>
              Target bans per opposing player (Phase-2 bans hitting top-5 comfort pool)
            </h3>
            <div className={styles['sectionControls']}>
              <button
                type="button"
                className={`${styles['sectionTab']} ${onlyReferenceTargets ? styles['sectionTabActive'] : ''}`}
                onClick={() => {
                  setOnlyReferenceTargets((prev) => !prev);
                }}
              >
                {onlyReferenceTargets
                  ? `Showing vs ${referenceTeamName}`
                  : `Filter vs ${referenceTeamName} (${model.referenceCallouts.length})`}
              </button>
              <StatBadge n={model.totalPhase2BansN} label="Total P2" compact />
            </div>
          </div>

          {visibleTargetPlayers.length === 0 ? (
            <div className={styles['emptyState']}>
              No Phase-2 target bans recorded against{' '}
              {onlyReferenceTargets ? referenceTeamName : 'opposing players'} (n=0).
            </div>
          ) : (
            <div className={`${styles['tableWrap']} ${styles['tableScroll']}`}>
              <table className={styles['table']} aria-label="Target bans by opposing player">
                <thead>
                  <tr>
                    <th>Target player</th>
                    <th>Role</th>
                    <th>Team</th>
                    <th>Pool hit rate (95% CI)</th>
                    <th>Sample</th>
                    <th>Most targeted champions</th>
                    <th>Recency</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleTargetPlayers.map((row) => (
                    <tr key={row.targetPlayerId}>
                      <td>
                        <span className={styles['champName']}>{row.targetPlayerName}</span>
                        {row.isReferenceTeam && (
                          <span className={styles['muted']}>
                            {' '}
                            ({isSelfScout ? 'selected opp' : 'our roster'})
                          </span>
                        )}
                      </td>
                      <td>
                        <RoleBadge role={row.targetRole} />
                      </td>
                      <td>{row.targetTeamName}</td>
                      <td>
                        <WilsonBar
                          value={row.hitRate}
                          ci={row.ci}
                          count={row.hits}
                          n={row.n}
                          tone={row.isReferenceTeam ? 'red' : 'c9'}
                        />
                      </td>
                      <td>
                        <StatBadge n={row.n} compact forceLowSample={row.lowSample} />
                      </td>
                      <td>
                        <span className={styles['champChipList']}>
                          {row.champions.slice(0, 4).map((c) => (
                            <span key={c.champion.id} className={styles['champChip']}>
                              {c.champion.name}: {c.hits} ({formatPercent(c.share, 0)})
                            </span>
                          ))}
                        </span>
                      </td>
                      <td>
                        <RecencyIndicator recency={row.recency} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
