import { useMemo, useState } from 'react';
import { ChampionIcon } from '../../components/ChampionIcon.tsx';
import type { Role } from '../../core/rules';
import { clamp, formatPercent, formatSignedPp } from '../../core/scout';
import type { FearlessMoverRow, FearlessShiftViewModel, ShiftMetricKind } from '../../core/scout';
import { RecencyIndicator, RoleBadge, StatBadge } from '../../ui';
import styles from './ScoutView.module.css';

export interface FearlessShiftSectionProps {
  readonly model: FearlessShiftViewModel;
  readonly teamName: string;
  readonly ddVersion: string;
}

type MoverSortKey = 'delta' | 'g1' | 'g2' | 'g3' | 'name';
type SortDir = 'asc' | 'desc';

const DEFAULT_MOVER_LIMIT = 12;

const ROLE_STROKE_COLORS: Readonly<Record<Role, string>> = {
  top: '#f59e0b',
  jgl: '#22c55e',
  mid: '#38bdf8',
  bot: '#f45b69',
  sup: '#c084fc',
};

function renderMarker(role: Role, cx: number, cy: number, color: string) {
  switch (role) {
    case 'top':
      return <rect x={cx - 4} y={cy - 4} width="8" height="8" fill={color} stroke="#090e17" strokeWidth="1" />;
    case 'jgl':
      return (
        <polygon
          points={`${cx},${cy - 5} ${cx + 5},${cy} ${cx},${cy + 5} ${cx - 5},${cy}`}
          fill={color}
          stroke="#090e17"
          strokeWidth="1"
        />
      );
    case 'mid':
      return <circle cx={cx} cy={cy} r="4.5" fill={color} stroke="#090e17" strokeWidth="1" />;
    case 'bot':
      return (
        <polygon
          points={`${cx},${cy - 5} ${cx + 4.5},${cy + 4} ${cx - 4.5},${cy + 4}`}
          fill={color}
          stroke="#090e17"
          strokeWidth="1"
        />
      );
    case 'sup':
      return (
        <polygon
          points={`${cx - 4.5},${cy - 4} ${cx + 4.5},${cy - 4} ${cx},${cy + 5}`}
          fill={color}
          stroke="#090e17"
          strokeWidth="1"
        />
      );
  }
}

export function FearlessShiftSection({
  model,
  teamName,
  ddVersion,
}: FearlessShiftSectionProps) {
  const [metric, setMetric] = useState<ShiftMetricKind>('picks');
  const [sortKey, setSortKey] = useState<MoverSortKey>('delta');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [showAllMovers, setShowAllMovers] = useState(false);

  function toggleSort(key: MoverSortKey): void {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' ? 'asc' : 'desc');
    }
  }

  function ariaSortFor(key: MoverSortKey): 'ascending' | 'descending' | 'none' {
    if (sortKey !== key) {
      return 'none';
    }
    return sortDir === 'asc' ? 'ascending' : 'descending';
  }

  const getDelta = (row: FearlessMoverRow, m: ShiftMetricKind): number => {
    if (m === 'picks') {
      return row.weightedPickShareDelta;
    }
    if (m === 'bans') {
      return row.weightedBanShareDelta;
    }
    return row.combinedDelta;
  };

  const getG1Rate = (row: FearlessMoverRow, m: ShiftMetricKind): number => {
    if (m === 'picks') {
      return row.g1PickRate;
    }
    if (m === 'bans') {
      return row.g1BanRate;
    }
    return row.g1PickRate + row.g1BanRate;
  };

  const getG2Rate = (row: FearlessMoverRow, m: ShiftMetricKind): number => {
    if (m === 'picks') {
      return row.g2PickRate;
    }
    if (m === 'bans') {
      return row.g2BanRate;
    }
    return row.g2PickRate + row.g2BanRate;
  };

  const getG3Rate = (row: FearlessMoverRow, m: ShiftMetricKind): number => {
    if (m === 'picks') {
      return row.g3PickRate;
    }
    if (m === 'bans') {
      return row.g3BanRate;
    }
    return row.g3PickRate + row.g3BanRate;
  };

  const rawMovers =
    metric === 'picks'
      ? model.moversByPick
      : metric === 'bans'
        ? model.moversByBan
        : model.moversByCombined;

  const sortedMovers = useMemo(() => {
    const sorted = [...rawMovers].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'delta':
          cmp = Math.abs(getDelta(a, metric)) - Math.abs(getDelta(b, metric));
          break;
        case 'g1':
          cmp = getG1Rate(a, metric) - getG1Rate(b, metric);
          break;
        case 'g2':
          cmp = getG2Rate(a, metric) - getG2Rate(b, metric);
          break;
        case 'g3':
          cmp = getG3Rate(a, metric) - getG3Rate(b, metric);
          break;
        case 'name':
          cmp = a.champion.name.localeCompare(b.champion.name);
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return showAllMovers ? sorted : sorted.slice(0, DEFAULT_MOVER_LIMIT);
  }, [rawMovers, metric, sortKey, sortDir, showAllMovers]);

  // SVG chart dimensions for Bo5 pool depth curve
  const svgW = 620;
  const svgH = 220;
  const padL = 42;
  const padR = 24;
  const padT = 18;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const maxY = useMemo(() => {
    let highest = Math.max(model.minComfort + 2, 6);
    for (const curve of model.depthCurves) {
      if (curve.initialComfort > highest) {
        highest = curve.initialComfort;
      }
    }
    return Math.ceil(highest / 2) * 2;
  }, [model.depthCurves, model.minComfort]);

  const xForGame = (gameNumber: number): number =>
    padL + ((gameNumber - 1) / 4) * plotW;
  const yForCount = (count: number): number =>
    padT + (1 - clamp(count / maxY, 0, 1)) * plotH;

  const yTicks = [0, Math.round(maxY / 2), maxY];

  return (
    <section
      id="scout-fearless"
      className={styles['section']}
      aria-labelledby="heading-fearless-shift"
      data-testid="section-fearless-shift"
    >
      <div className={styles['sectionHeader']}>
        <div className={styles['sectionTitleGroup']}>
          <h2 id="heading-fearless-shift" className={styles['sectionTitle']}>
            5. Fearless shift (G1 vs G2 vs G3+) and Bo5 pool depth curve
          </h2>
          <p className={styles['sectionDesc']}>
            How {teamName}&apos;s draft distribution shifts across multi-game Fearless series, plus a simulated Bo5 remaining-pool curve using the Fearless rules engine ({model.variant} lockouts vs {model.opposingReferenceName}).
          </p>
        </div>
        <div className={styles['sectionControls']}>
          <StatBadge n={model.g1N} label="G1" compact forceLowSample={model.lowSampleG1} />
          <StatBadge n={model.g2N} label="G2" compact forceLowSample={model.lowSampleG2} />
          <StatBadge n={model.g3PlusN} label="G3+" compact forceLowSample={model.lowSampleG3Plus} />
        </div>
      </div>

      {/* Part A: Top movers table */}
      <div className={styles['subPanel']}>
        <div className={styles['subPanelHeader']}>
          <h3 className={styles['subPanelTitle']}>
            Top movers from Game 1 to Game 3+ (weighted share delta)
          </h3>
          <div className={styles['segmented']} role="tablist" aria-label="Shift metric">
            <button
              type="button"
              role="tab"
              aria-selected={metric === 'picks'}
              className={`${styles['segBtn']} ${metric === 'picks' ? styles['segBtnActive'] : ''}`}
              onClick={() => {
                setMetric('picks');
              }}
            >
              Picks
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={metric === 'bans'}
              className={`${styles['segBtn']} ${metric === 'bans' ? styles['segBtnActive'] : ''}`}
              onClick={() => {
                setMetric('bans');
              }}
            >
              Bans
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={metric === 'combined'}
              className={`${styles['segBtn']} ${metric === 'combined' ? styles['segBtnActive'] : ''}`}
              onClick={() => {
                setMetric('combined');
              }}
            >
              Picks + Bans
            </button>
          </div>
        </div>

        {sortedMovers.length === 0 ? (
          <div className={styles['emptyState']}>
            No multi-game Fearless shift records found for {teamName} (G1 n={model.g1N}, G3+ n={model.g3PlusN}).
          </div>
        ) : (
          <>
            <div className={`${styles['tableWrap']} ${showAllMovers ? styles['tableScroll'] : ''}`}>
              <table className={styles['table']} aria-label="Fearless shift top movers">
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
                    <th aria-sort={ariaSortFor('g1')}>
                      <button
                        type="button"
                        className={styles['sortBtn']}
                        onClick={() => {
                          toggleSort('g1');
                        }}
                      >
                        G1 (n={model.g1N})
                        {sortKey === 'g1' && (
                          <span className={styles['sortArrow']}>{sortDir === 'asc' ? '▲' : '▼'}</span>
                        )}
                      </button>
                    </th>
                    <th aria-sort={ariaSortFor('g2')}>
                      <button
                        type="button"
                        className={styles['sortBtn']}
                        onClick={() => {
                          toggleSort('g2');
                        }}
                      >
                        G2 (n={model.g2N})
                        {sortKey === 'g2' && (
                          <span className={styles['sortArrow']}>{sortDir === 'asc' ? '▲' : '▼'}</span>
                        )}
                      </button>
                    </th>
                    <th aria-sort={ariaSortFor('g3')}>
                      <button
                        type="button"
                        className={styles['sortBtn']}
                        onClick={() => {
                          toggleSort('g3');
                        }}
                      >
                        G3+ (n={model.g3PlusN})
                        {sortKey === 'g3' && (
                          <span className={styles['sortArrow']}>{sortDir === 'asc' ? '▲' : '▼'}</span>
                        )}
                      </button>
                    </th>
                    <th aria-sort={ariaSortFor('delta')}>
                      <button
                        type="button"
                        className={styles['sortBtn']}
                        onClick={() => {
                          toggleSort('delta');
                        }}
                      >
                        Weighted shift (G3+ vs G1)
                        {sortKey === 'delta' && (
                          <span className={styles['sortArrow']}>{sortDir === 'asc' ? '▲' : '▼'}</span>
                        )}
                      </button>
                    </th>
                    <th>Sample &amp; Recency</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedMovers.map((row) => {
                    const delta = getDelta(row, metric);
                    const g1Count =
                      metric === 'picks'
                        ? row.g1Picks
                        : metric === 'bans'
                          ? row.g1Bans
                          : row.g1Picks + row.g1Bans;
                    const g2Count =
                      metric === 'picks'
                        ? row.g2Picks
                        : metric === 'bans'
                          ? row.g2Bans
                          : row.g2Picks + row.g2Bans;
                    const g3Count =
                      metric === 'picks'
                        ? row.g3Picks
                        : metric === 'bans'
                          ? row.g3Bans
                          : row.g3Picks + row.g3Bans;

                    const barHalfPct = clamp(Math.abs(delta) * 100, 0, 50);
                    const deltaClass =
                      delta > 0.005
                        ? styles['deltaPos']
                        : delta < -0.005
                          ? styles['deltaNeg']
                          : styles['deltaFlat'];

                    return (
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
                          {formatPercent(getG1Rate(row, metric), 1)}{' '}
                          <span className={styles['muted']}>
                            ({g1Count}/{row.g1N})
                          </span>
                        </td>
                        <td>
                          {formatPercent(getG2Rate(row, metric), 1)}{' '}
                          <span className={styles['muted']}>
                            ({g2Count}/{row.g2N})
                          </span>
                        </td>
                        <td>
                          {formatPercent(getG3Rate(row, metric), 1)}{' '}
                          <span className={styles['muted']}>
                            ({g3Count}/{row.g3N})
                          </span>
                        </td>
                        <td>
                          <div className={styles['deltaCell']}>
                            <div className={styles['deltaBarTrack']} aria-hidden="true">
                              <span className={styles['deltaCenter']} />
                              {delta > 0.005 && (
                                <span
                                  className={styles['deltaBarFillPos']}
                                  style={{ width: `${barHalfPct}%` }}
                                />
                              )}
                              {delta < -0.005 && (
                                <span
                                  className={styles['deltaBarFillNeg']}
                                  style={{ width: `${barHalfPct}%` }}
                                />
                              )}
                            </div>
                            <span className={deltaClass}>{formatSignedPp(delta)}</span>
                          </div>
                        </td>
                        <td>
                          <div className={styles['calloutMeta']}>
                            <StatBadge
                              n={Math.min(row.g1N, row.g3N)}
                              label="min"
                              compact
                              forceLowSample={row.lowSample}
                            />
                            <RecencyIndicator recency={row.recency} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {rawMovers.length > DEFAULT_MOVER_LIMIT && (
              <button
                type="button"
                className={styles['showMoreBtn']}
                onClick={() => {
                  setShowAllMovers((prev) => !prev);
                }}
              >
                {showAllMovers
                  ? `Show top ${DEFAULT_MOVER_LIMIT}`
                  : `Show all ${rawMovers.length} champions`}
              </button>
            )}
          </>
        )}
      </div>

      {/* Part B: Hypothetical Bo5 Remaining Pool Depth Curve */}
      <div className={styles['subPanel']} data-testid="fearless-depth-curve">
        <div className={styles['subPanelHeader']}>
          <h3 className={styles['subPanelTitle']}>
            Projected remaining comfort pool across a Bo5 ({model.variant} Fearless)
          </h3>
          <div className={styles['metricChips']}>
            {model.avgRemainingByGame.map((g) => (
              <span key={g.gameNumber} className={styles['metricChip']}>
                <span>{g.label} avg:</span>
                <strong>{g.avgRemaining.toFixed(1)}</strong>
                <span className={styles['muted']}>(n={g.playersN})</span>
              </span>
            ))}
          </div>
        </div>

        {model.depthCurves.length === 0 ? (
          <div className={styles['emptyState']}>
            No player comfort history available to project Bo5 remaining pools (n=0).
          </div>
        ) : (
          <div className={styles['twoCol']}>
            <div className={styles['chartWrap']}>
              <svg
                className={styles['depthSvg']}
                viewBox={`0 0 ${svgW} ${svgH}`}
                role="img"
                aria-label={`Projected remaining comfort champions per player from Game 1 to Game 5 under ${model.variant} Fearless rules`}
              >
                {/* Horizontal grid lines */}
                {yTicks.map((tick) => {
                  const y = yForCount(tick);
                  return (
                    <g key={tick}>
                      <line
                        x1={padL}
                        y1={y}
                        x2={svgW - padR}
                        y2={y}
                        stroke="#22304a"
                        strokeWidth="1"
                      />
                      <text
                        x={padL - 8}
                        y={y + 4}
                        textAnchor="end"
                        fill="#94a3b8"
                        fontSize="11"
                      >
                        {tick}
                      </text>
                    </g>
                  );
                })}

                {/* Warning threshold line */}
                <line
                  x1={padL}
                  y1={yForCount(model.minComfort)}
                  x2={svgW - padR}
                  y2={yForCount(model.minComfort)}
                  stroke="#f59e0b"
                  strokeWidth="1.5"
                  strokeDasharray="5 4"
                />
                <text
                  x={svgW - padR}
                  y={yForCount(model.minComfort) - 5}
                  textAnchor="end"
                  fill="#f59e0b"
                  fontSize="10"
                  fontWeight="700"
                >
                  Warn &lt; {model.minComfort}
                </text>

                {/* X-axis labels G1..G5 */}
                {[1, 2, 3, 4, 5].map((gNum) => (
                  <text
                    key={gNum}
                    x={xForGame(gNum)}
                    y={svgH - 10}
                    textAnchor="middle"
                    fill="#94a3b8"
                    fontSize="11"
                    fontWeight="600"
                  >
                    G{gNum}
                  </text>
                ))}

                {/* Player curves */}
                {model.depthCurves.map((curve) => {
                  const color = ROLE_STROKE_COLORS[curve.role];
                  const pathD = curve.points
                    .map((pt, idx) => {
                      const x = xForGame(pt.gameNumber);
                      const y = yForCount(pt.remainingCount);
                      return `${idx === 0 ? 'M' : 'L'} ${x} ${y}`;
                    })
                    .join(' ');
                  return (
                    <g key={curve.playerId}>
                      <path
                        d={pathD}
                        fill="none"
                        stroke={color}
                        strokeWidth="2.2"
                        strokeLinejoin="round"
                      />
                      {curve.points.map((pt) => (
                        <g key={`${curve.playerId}-${pt.gameNumber}`}>
                          {renderMarker(
                            curve.role,
                            xForGame(pt.gameNumber),
                            yForCount(pt.remainingCount),
                            color,
                          )}
                        </g>
                      ))}
                    </g>
                  );
                })}
              </svg>

              <div className={styles['chartLegend']}>
                {model.depthCurves.map((curve) => (
                  <span key={curve.playerId} className={styles['chartLegendItem']}>
                    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                      {renderMarker(curve.role, 6, 6, ROLE_STROKE_COLORS[curve.role])}
                    </svg>
                    <RoleBadge role={curve.role} />
                    <span>{curve.name}</span>
                  </span>
                ))}
              </div>
            </div>

            <div className={styles['tableWrap']}>
              <table className={styles['table']} aria-label="Projected Bo5 remaining comfort pool per player">
                <thead>
                  <tr>
                    <th>Player</th>
                    <th>G1</th>
                    <th>G2</th>
                    <th>G3</th>
                    <th>G4</th>
                    <th>G5</th>
                    <th>History (n)</th>
                  </tr>
                </thead>
                <tbody>
                  {model.depthCurves.map((curve) => (
                    <tr key={curve.playerId}>
                      <td>
                        <span className={styles['calloutMeta']}>
                          <RoleBadge role={curve.role} />
                          <span className={styles['champName']}>{curve.name}</span>
                        </span>
                      </td>
                      {curve.points.map((pt) => (
                        <td
                          key={pt.gameNumber}
                          title={
                            pt.cumulativeLockedChampions.length > 0
                              ? `Locked out by ${pt.label}: ${pt.cumulativeLockedChampions.join(', ')}`
                              : 'Full comfort pool available'
                          }
                        >
                          <span
                            className={
                              pt.belowWarning ? styles['warnText'] : styles['okText']
                            }
                          >
                            {pt.remainingCount}
                          </span>
                          <span className={styles['muted']}>/{pt.totalComfort}</span>
                        </td>
                      ))}
                      <td>
                        <div className={styles['calloutMeta']}>
                          <StatBadge
                            n={curve.totalGamesN}
                            compact
                            forceLowSample={curve.lowSample}
                          />
                          <span className={styles['muted']}>
                            {curve.historicalUniqueChamps} uniq
                            {curve.historicalG3PlusGames > 0
                              ? `, G3+ n=${curve.historicalG3PlusGames}`
                              : ''}
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
