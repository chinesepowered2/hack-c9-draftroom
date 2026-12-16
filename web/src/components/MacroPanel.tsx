import {useMemo, useState} from 'react';
import type {ChampionRecord, DraftRoomData, MacroPathEntry} from '../core/data.ts';
import {
  MACRO_OBJECTIVE_KEYS,
  MACRO_OBJECTIVE_LABELS,
  firstsRates,
  laneSwapRate,
  macroWindowLabel,
  modalPathArrows,
  objectiveDistribution,
  startSideSplit,
  timingHistogram,
  topCells,
} from '../core/macro';
import type {FirstEventStat, MacroObjectiveKey} from '../core/macro';
import {currentGame} from '../core/rules';
import type {SeriesState} from '../core/rules';
import styles from './MacroPanel.module.css';

const GRID_SIZE = 24;
const ARROW_MARKER_ID = 'macro-arrowhead';

interface JunglerOption {
  readonly id: string;
  readonly name: string;
  readonly games: number;
}

interface ChampionOption {
  readonly id: string;
  readonly name: string;
  readonly games: number;
  readonly entries: readonly MacroPathEntry[];
}

export interface MacroPanelProps {
  readonly data: DraftRoomData;
  readonly opponentTeamId: string;
  readonly opponentTeamName: string;
  readonly series: SeriesState;
  readonly championMap: ReadonlyMap<string, ChampionRecord>;
}

function formatPercent(share: number | null): string {
  if (share === null) {
    return 'no games in window';
  }
  if (!Number.isFinite(share)) {
    return 'n/a';
  }
  return `${Math.round(share * 100)}%`;
}

function formatSeconds(seconds: number): string {
  return `${Math.round(seconds)}s`;
}

function parseObjectiveKey(value: string): MacroObjectiveKey {
  if (value === 'dragon' || value === 'herald') {
    return value;
  }
  return 'grub';
}

function LowSampleBadge() {
  return (
    <span className={styles['lowSampleBadge']} title="Low sample: fewer than 5 observations">
      LOW SAMPLE
    </span>
  );
}

interface FirstEventRowProps {
  readonly label: string;
  readonly stat: FirstEventStat;
  readonly testId: string;
}

function FirstEventRow({label, stat, testId}: FirstEventRowProps) {
  return (
    <div className={styles['statRow']} data-testid={testId}>
      <span className={styles['statLabel']}>{label}</span>
      <span className={styles['statValue']}>{`${formatPercent(stat.rate)} (${stat.count}/${stat.n})`}</span>
      <span className={styles['nText']}>{`n=${stat.n}`}</span>
      {stat.lowSample && <LowSampleBadge />}
      <span className={styles['avgText']}>
        {stat.avgTime === null
          ? `avg n/a (n=${stat.avgTimeN})`
          : `avg ${formatSeconds(stat.avgTime)} (n=${stat.avgTimeN})`}
      </span>
      {stat.avgTimeLowSample && <LowSampleBadge />}
    </div>
  );
}

export function MacroPanel({
  data,
  opponentTeamId,
  opponentTeamName,
  series,
  championMap,
}: MacroPanelProps) {
  const [selectedJunglerId, setSelectedJunglerId] = useState('');
  const [selectedChampionId, setSelectedChampionId] = useState('');
  const [histogramObjective, setHistogramObjective] = useState<MacroObjectiveKey>('grub');

  const junglers = useMemo<readonly JunglerOption[]>(() => {
    const fromPlayers: JunglerOption[] = [];
    for (const player of data.players) {
      if (player.teamId === opponentTeamId && player.primaryRole === 'jgl') {
        fromPlayers.push({id: player.id, name: player.name, games: player.games});
      }
    }
    if (fromPlayers.length > 0) {
      return fromPlayers.sort(
        (a, b) => b.games - a.games || a.name.localeCompare(b.name),
      );
    }
    const totals = new Map<string, number>();
    for (const entry of data.macroPaths.entries) {
      if (entry.teamId !== opponentTeamId) {
        continue;
      }
      totals.set(entry.playerId, (totals.get(entry.playerId) ?? 0) + entry.games);
    }
    const names = new Map<string, string>();
    for (const player of data.players) {
      names.set(player.id, player.name);
    }
    const fallback: JunglerOption[] = [];
    for (const [id, games] of totals.entries()) {
      fallback.push({id, name: names.get(id) ?? id, games});
    }
    return fallback.sort(
      (a, b) => b.games - a.games || a.name.localeCompare(b.name),
    );
  }, [data.players, data.macroPaths.entries, opponentTeamId]);

  const defaultJunglerId = junglers[0]?.id ?? '';
  const effectiveJunglerId = junglers.some((option) => option.id === selectedJunglerId)
    ? selectedJunglerId
    : defaultJunglerId;
  const junglerName =
    junglers.find((option) => option.id === effectiveJunglerId)?.name ?? 'Opponent jungler';

  const playerEntries = useMemo<readonly MacroPathEntry[]>(() => {
    if (effectiveJunglerId === '') {
      return [];
    }
    return data.macroPaths.entries.filter(
      (entry) => entry.playerId === effectiveJunglerId && entry.teamId === opponentTeamId,
    );
  }, [data.macroPaths.entries, effectiveJunglerId, opponentTeamId]);

  const championOptions = useMemo<readonly ChampionOption[]>(() => {
    if (effectiveJunglerId === '') {
      return [];
    }
    const grouped = new Map<string, MacroPathEntry[]>();
    for (const entry of playerEntries) {
      const existing = grouped.get(entry.championId);
      if (existing !== undefined) {
        existing.push(entry);
      } else {
        grouped.set(entry.championId, [entry]);
      }
    }
    const options: ChampionOption[] = [];
    for (const [id, entries] of grouped.entries()) {
      const games = entries.reduce((sum, entry) => sum + entry.games, 0);
      options.push({
        id,
        name: championMap.get(id)?.name ?? id,
        games,
        entries,
      });
    }
    return options.sort((a, b) => b.games - a.games || a.name.localeCompare(b.name));
  }, [playerEntries, championMap, effectiveJunglerId]);

  const defaultChampionId = championOptions[0]?.id ?? '';
  const effectiveChampionId = championOptions.some(
    (option) => option.id === selectedChampionId,
  )
    ? selectedChampionId
    : defaultChampionId;
  const selectedChampion = championOptions.find(
    (option) => option.id === effectiveChampionId,
  );
  const championName = selectedChampion?.name ?? 'No champion';
  const selectedEntries = selectedChampion?.entries ?? [];

  const windowLabel = macroWindowLabel(data.manifest);
  const activeGame = currentGame(series);
  const opponentSide = activeGame.blueTeam === opponentTeamId ? 'blue' : 'red';

  let mapEntry: MacroPathEntry | null = null;
  for (const entry of selectedEntries) {
    if (entry.side === opponentSide) {
      mapEntry = entry;
      break;
    }
  }
  if (mapEntry === null && selectedEntries.length > 0) {
    mapEntry = selectedEntries[0] ?? null;
  }

  const top = mapEntry === null ? null : topCells(mapEntry, 3, windowLabel);
  const path = mapEntry === null ? null : modalPathArrows(mapEntry, windowLabel);
  const split = startSideSplit(selectedEntries, windowLabel);

  const objectiveTeam = data.macroObjectives.teams.find(
    (team) => team.teamId === opponentTeamId,
  );
  const distribution =
    objectiveTeam === undefined ? null : objectiveDistribution(objectiveTeam, windowLabel);
  const histogram =
    objectiveTeam === undefined
      ? null
      : timingHistogram(objectiveTeam, histogramObjective, windowLabel);
  const firsts =
    objectiveTeam === undefined ? null : firstsRates(objectiveTeam, windowLabel);
  const swaps =
    objectiveTeam === undefined ? null : laneSwapRate(objectiveTeam, windowLabel);

  let boardLine: string | null = null;
  let boardLineLowSample = false;
  if (distribution !== null) {
    const championIds = new Set<string>();
    for (const entry of playerEntries) {
      championIds.add(entry.championId);
    }
    for (let i = activeGame.actions.length - 1; i >= 0; i -= 1) {
      const action = activeGame.actions[i];
      if (action === undefined || !championIds.has(action.championId)) {
        continue;
      }
      const actionChampionName = championMap.get(action.championId)?.name ?? action.championId;
      let line = `${opponentTeamName} first objective, all games: grubs first ${formatPercent(distribution.grubShare)} (n=${distribution.n}, ${windowLabel})`;
      let lowSample = distribution.lowSample;
      const sideEntry = playerEntries.find(
        (entry) => entry.championId === action.championId && entry.side === opponentSide,
      );
      if (sideEntry !== undefined) {
        const championSplit = startSideSplit([sideEntry], windowLabel);
        line += `; ${junglerName} on ${actionChampionName}: starts top ${formatPercent(championSplit.topShare)} (n=${championSplit.n})`;
        lowSample = lowSample || championSplit.lowSample;
      }
      boardLine = line;
      boardLineLowSample = lowSample;
      break;
    }
  }

  const mapCells = mapEntry?.cells ?? [];
  const maxCellCount = top?.maxCount ?? 0;
  const splitUnknownShare = split.n > 0 ? split.unknownStarts / split.n : null;

  return (
    <section
      className={styles['panel']}
      aria-label={`${opponentTeamName} macro scouting`}
      data-testid="macro-panel"
    >
      <div className={styles['headerRow']}>
        <span className={styles['title']}>Opponent macro</span>
        <span className={styles['windowLabel']} data-testid="macro-window">
          {windowLabel}
        </span>
      </div>

      <div className={styles['selectRow']}>
        <label className={styles['selectLabel']}>
          <span>Jungler</span>
          <select
            className={styles['select']}
            aria-label="Opponent jungler"
            data-testid="macro-jungler-select"
            value={effectiveJunglerId}
            onChange={(event) => {
              setSelectedJunglerId(event.target.value);
            }}
          >
            {junglers.map((option) => (
              <option key={option.id} value={option.id}>
                {`${option.name} (${option.games}g)`}
              </option>
            ))}
          </select>
        </label>
        <label className={styles['selectLabel']}>
          <span>Champion</span>
          <select
            className={styles['select']}
            aria-label="Macro champion filter"
            data-testid="macro-champion-select"
            value={effectiveChampionId}
            onChange={(event) => {
              setSelectedChampionId(event.target.value);
            }}
          >
            {championOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {`${option.name} (${option.games}g)`}
              </option>
            ))}
          </select>
        </label>
      </div>

      {boardLine !== null && (
        <p className={styles['boardLine']} data-testid="macro-board-line">
          {boardLine}
          {boardLineLowSample && <LowSampleBadge />}
        </p>
      )}

      <div className={styles['mapBlock']}>
        <svg
          className={styles['map']}
          viewBox="0 0 24 24"
          role="img"
          aria-label={`${junglerName} on ${championName} jungle path density, 24 by 24 grid`}
          data-testid="macro-map"
        >
          <defs>
            <marker
              id={ARROW_MARKER_ID}
              viewBox="0 0 6 6"
              refX="5"
              refY="3"
              markerWidth="3"
              markerHeight="3"
              orient="auto-start-reverse"
            >
              <path d="M0,0 L6,3 L0,6 z" className={styles['arrowHead']} />
            </marker>
          </defs>
          <rect x="0" y="0" width="24" height="24" className={styles['mapBackdrop']} />
          <g className={styles['mapGuides']} aria-hidden="true">
            <line x1="0" y1="0" x2="24" y2="24" data-testid="macro-guide-river" />
            <polyline points="4,20 2,5 5,2 20,2" data-testid="macro-guide-top" />
            <polyline points="4,20 20,22 22,19 22,4" data-testid="macro-guide-bot" />
            <line x1="4" y1="20" x2="20" y2="4" data-testid="macro-guide-mid" />
          </g>
          <g>
            {mapCells.map(([gx, gy, count], index) => {
              if (count <= 0) {
                return null;
              }
              const opacity =
                maxCellCount > 0 ? 0.12 + 0.78 * (count / maxCellCount) : 0.12;
              return (
                <rect
                  key={`${gx}-${gy}-${index}`}
                  x={gx}
                  y={GRID_SIZE - gy - 1}
                  width="1"
                  height="1"
                  className={styles['heatCell']}
                  opacity={opacity}
                  data-testid={`macro-cell-${gx}-${gy}`}
                  data-count={count}
                />
              );
            })}
          </g>
          {path !== null && path.nodes.length > 0 && (
            <g aria-hidden="true">
              {(path.mode === 'top' || path.mode === 'bot') &&
                path.arrows.map((arrow, index) => (
                  <line
                    key={`arrow-${index}`}
                    x1={arrow.fromGx + 0.5}
                    y1={GRID_SIZE - arrow.fromGy - 0.5}
                    x2={arrow.toGx + 0.5}
                    y2={GRID_SIZE - arrow.toGy - 0.5}
                    className={styles['pathArrow']}
                    markerEnd={`url(#${ARROW_MARKER_ID})`}
                    data-testid={`macro-arrow-${index}`}
                  />
                ))}
              {path.nodes.map((node, index) => (
                <circle
                  key={`node-${index}`}
                  cx={node.gx + 0.5}
                  cy={GRID_SIZE - node.gy - 0.5}
                  r="0.45"
                  className={styles['pathNode']}
                  data-testid={`macro-path-node-${index}`}
                />
              ))}
            </g>
          )}
        </svg>
        <div className={styles['mapMeta']} data-testid="macro-map-caption">
          <span>
            {mapEntry === null
              ? `No path data on ${championName}, n=0`
              : `${junglerName} on ${championName} (${mapEntry.side} side), n=${mapEntry.games}`}
          </span>
          {mapEntry !== null && path?.lowSample === true && <LowSampleBadge />}
          {path !== null && (path.mode === 'tie' || path.mode === 'unknown') && (
            <span className={styles['nText']} data-testid="macro-path-ambiguous">
              {`path ambiguous (n=${path.n})`}
            </span>
          )}
        </div>
        <div className={styles['mapLegend']}>Top-3 path cells, t &lt;= 240s, 24x24 grid</div>
      </div>

      <div
        className={styles['splitLine']}
        title={`Top ${formatPercent(split.topShare)}, bot ${formatPercent(split.botShare)}, unknown ${split.unknownStarts}`}
        data-testid="macro-start-split"
      >
        <span>
          {`starts top ${formatPercent(split.topShare)}, bot ${formatPercent(split.botShare)}, unknown ${formatPercent(splitUnknownShare)} on ${championName}, n=${split.n}`}
        </span>
        {split.lowSample && <LowSampleBadge />}
      </div>

      {distribution !== null && (
        <section className={styles['section']} aria-label="First objective distribution">
          <div className={styles['sectionHeader']}>
            <span>First objective</span>
            <span className={styles['nText']}>{`n=${distribution.n}`}</span>
            {distribution.lowSample && <LowSampleBadge />}
          </div>
          <div className={styles['barList']}>
            {distribution.items.map((item) => (
              <div
                key={item.key}
                className={styles['barRow']}
                data-testid={`macro-objective-${item.key}`}
              >
                <span className={styles['barLabel']}>{item.label}</span>
                <div className={styles['barTrack']} aria-hidden="true">
                  <div
                    className={styles['barFill']}
                    style={{width: `${(item.share ?? 0) * 100}%`}}
                  />
                </div>
                <span className={styles['barValue']}>
                  {`${item.count} ${formatPercent(item.share)} n=${distribution.n}`}
                </span>
                {distribution.lowSample && <LowSampleBadge />}
              </div>
            ))}
          </div>
        </section>
      )}

      {histogram !== null && (
        <section className={styles['section']} aria-label="Objective timing histogram">
          <div className={styles['sectionHeader']}>
            <span>Timing</span>
            <select
              className={styles['miniSelect']}
              aria-label="Histogram objective"
              data-testid="macro-histogram-objective"
              value={histogramObjective}
              onChange={(event) => {
                setHistogramObjective(parseObjectiveKey(event.target.value));
              }}
            >
              {MACRO_OBJECTIVE_KEYS.map((key) => (
                <option key={key} value={key}>
                  {MACRO_OBJECTIVE_LABELS[key]}
                </option>
              ))}
            </select>
            <span className={styles['nText']}>{`30s bins, n=${histogram.n}`}</span>
            {histogram.lowSample && <LowSampleBadge />}
          </div>
          {histogram.n === 0 ? (
            <div className={styles['sparkMeta']} data-testid="macro-histogram-empty">
              <span>No timing events</span>
              <span>{`n=${histogram.n}`}</span>
            </div>
          ) : (
            <>
              <svg
                className={styles['sparkline']}
                viewBox="0 0 120 30"
                role="img"
                aria-label={`${MACRO_OBJECTIVE_LABELS[histogramObjective]} timing, 30 second bins, n=${histogram.n}`}
                data-testid="macro-histogram"
              >
                <line x1="0" y1="28.5" x2="120" y2="28.5" className={styles['sparkBaseline']} />
                {histogram.bins.map((bin, index) => {
                  const height =
                    histogram.maxCount > 0 ? (bin.count / histogram.maxCount) * 24 : 0;
                  const visibleHeight = Math.max(height, bin.count > 0 ? 1 : 0);
                  return (
                    <rect
                      key={bin.startSeconds}
                      x={index * 3}
                      y={28 - visibleHeight}
                      width="2.4"
                      height={visibleHeight}
                      className={styles['sparkBar']}
                      data-testid={`macro-histogram-bin-${index}`}
                    />
                  );
                })}
              </svg>
              <div className={styles['sparkMeta']}>
                <span>
                  {histogram.peakStartSeconds === null
                    ? 'No timing events'
                    : `Peak ${histogram.peakStartSeconds}s`}
                </span>
                <span>{`n=${histogram.n}`}</span>
              </div>
            </>
          )}
        </section>
      )}

      {firsts !== null && swaps !== null && (
        <section className={styles['section']} aria-label="Firsts and lane swaps">
          <div className={styles['sectionHeader']}>
            <span>Firsts and swaps</span>
            <span className={styles['nText']}>{`n=${firsts.n}`}</span>
            {firsts.lowSample && <LowSampleBadge />}
          </div>
          <FirstEventRow label="First blood" stat={firsts.firstBlood} testId="macro-first-blood" />
          <FirstEventRow label="First tower" stat={firsts.firstTower} testId="macro-first-tower" />
          <div className={styles['statRow']} data-testid="macro-lane-swap">
            <span className={styles['statLabel']}>Lane swap</span>
            <span className={styles['statValue']}>
              {`${formatPercent(swaps.rate)} (${swaps.count}/${swaps.n})`}
            </span>
            <span className={styles['nText']}>{`n=${swaps.n}`}</span>
            {swaps.lowSample && <LowSampleBadge />}
          </div>
        </section>
      )}
    </section>
  );
}
