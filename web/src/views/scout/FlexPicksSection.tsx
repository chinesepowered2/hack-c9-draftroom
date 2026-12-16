import { useMemo, useState } from 'react';
import { ChampionIcon } from '../../components/ChampionIcon.tsx';
import { ROLE_LABELS } from '../../core/rules';
import { formatPercent } from '../../core/scout';
import type { FlexPicksViewModel } from '../../core/scout';
import { RecencyIndicator, StatBadge } from '../../ui';
import styles from './ScoutView.module.css';

export interface FlexPicksSectionProps {
  readonly model: FlexPicksViewModel;
  readonly teamName: string;
  readonly ddVersion: string;
}

type FlexScope = 'team' | 'all';
const DEFAULT_LIMIT = 15;

export function FlexPicksSection({
  model,
  teamName,
  ddVersion,
}: FlexPicksSectionProps) {
  const [scope, setScope] = useState<FlexScope>(
    model.teamFlex.length > 0 ? 'team' : 'all',
  );
  const [showAll, setShowAll] = useState(false);

  const activeRows = useMemo(() => {
    const source = scope === 'team' ? model.teamFlex : model.allProFlex;
    return showAll ? source : source.slice(0, DEFAULT_LIMIT);
  }, [scope, model.teamFlex, model.allProFlex, showAll]);

  const totalCount = scope === 'team' ? model.teamFlex.length : model.allProFlex.length;

  return (
    <section
      id="scout-flex"
      className={styles['section']}
      aria-labelledby="heading-flex-picks"
      data-testid="section-flex-picks"
    >
      <div className={styles['sectionHeader']}>
        <div className={styles['sectionTitleGroup']}>
          <h2 id="heading-flex-picks" className={styles['sectionTitle']}>
            4. Flex picks and role distributions
          </h2>
          <p className={styles['sectionDesc']}>
            Multi-role champions with inferred role shares from pro play, cross-referenced against {teamName}&apos;s picks in the active window.
          </p>
        </div>
        <div className={styles['sectionControls']}>
          <div className={styles['segmented']} role="tablist" aria-label="Flex pick scope">
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'team'}
              className={`${styles['segBtn']} ${scope === 'team' ? styles['segBtnActive'] : ''}`}
              onClick={() => {
                setScope('team');
                setShowAll(false);
              }}
            >
              Played by {teamName} ({model.teamFlex.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'all'}
              className={`${styles['segBtn']} ${scope === 'all' ? styles['segBtnActive'] : ''}`}
              onClick={() => {
                setScope('all');
                setShowAll(false);
              }}
            >
              All pro flex ({model.allProFlex.length})
            </button>
          </div>
        </div>
      </div>

      {activeRows.length === 0 ? (
        <div className={styles['emptyState']}>
          No multi-role flex picks found for {scope === 'team' ? teamName : 'this dataset'} in this filter (n=0).
        </div>
      ) : (
        <>
          <div className={`${styles['tableWrap']} ${showAll ? styles['tableScroll'] : ''}`}>
            <table className={styles['table']} aria-label="Flex pick role distributions">
              <thead>
                <tr>
                  <th>Champion</th>
                  <th>Role distribution (stacked)</th>
                  <th>Readout</th>
                  <th>Team picks</th>
                  <th>Corpus n</th>
                  <th>Recency</th>
                </tr>
              </thead>
              <tbody>
                {activeRows.map((row) => (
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
                      <div className={styles['flexBarWrap']}>
                        <div
                          className={styles['flexBarTrack']}
                          role="img"
                          aria-label={`${row.champion.name}: ${row.summarySentence}`}
                        >
                          {row.roles.map((r) => {
                            const segClass = styles[`flex_${r.role}`] ?? '';
                            const pct = Math.round(r.share * 100);
                            return (
                              <span
                                key={r.role}
                                className={`${styles['flexSeg']} ${segClass}`}
                                style={{ width: `${r.share * 100}%` }}
                                title={`${ROLE_LABELS[r.role]}: ${formatPercent(r.share, 1)} (${r.games}/${r.n}, WR ${formatPercent(r.winRate, 0)})`}
                              >
                                {pct >= 18 ? `${ROLE_LABELS[r.role]} ${pct}%` : ''}
                              </span>
                            );
                          })}
                        </div>
                        <div className={styles['flexLegend']}>
                          {row.roles.map((r) => {
                            const swatchClass = styles[`flex_${r.role}`] ?? '';
                            return (
                              <span key={r.role} className={styles['flexLegendItem']}>
                                <span
                                  className={`${styles['flexSwatch']} ${swatchClass}`}
                                  aria-hidden="true"
                                />
                                <span>
                                  {ROLE_LABELS[r.role]} {formatPercent(r.share, 0)} ({r.games})
                                </span>
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    </td>
                    <td>{row.summarySentence}</td>
                    <td>
                      {row.playedByTeam ? (
                        <StatBadge n={row.teamN} label={`${row.teamPicks} picks,`} compact />
                      ) : (
                        <span className={styles['muted']}>0 picks (n={row.teamN})</span>
                      )}
                    </td>
                    <td>
                      <StatBadge n={row.n} compact forceLowSample={row.lowSample} />
                    </td>
                    <td>
                      <RecencyIndicator recency={row.recency} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalCount > DEFAULT_LIMIT && (
            <button
              type="button"
              className={styles['showMoreBtn']}
              onClick={() => {
                setShowAll((prev) => !prev);
              }}
            >
              {showAll ? `Show top ${DEFAULT_LIMIT}` : `Show all ${totalCount} flex champions`}
            </button>
          )}
        </>
      )}
    </section>
  );
}
