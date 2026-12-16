import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChampionIcon } from '../../components/ChampionIcon.tsx';
import { SideBadge } from '../../components/SideBadge.tsx';
import { WinProbabilityBar } from '../../components/WinProbabilityBar.tsx';
import { getTeamPlayersComfort } from '../../core/data.ts';
import type { ChampionRecord, DemoSeriesRecord, DraftRoomData } from '../../core/data.ts';
import { currentGame, draftOrderFor } from '../../core/rules';
import type { Role } from '../../core/rules';
import { getTeamShortName } from '../../store/draftStore.ts';
import { BanStrips } from './BanStrips.tsx';
import { PickColumn } from './PickColumn.tsx';
import { RemainingPoolsPanel } from './RemainingPoolsPanel.tsx';
import {
  buildReplaySeriesState,
  canReplayNext,
  canReplayPrev,
  collectReplayLockouts,
  formatReplayChipLabel,
  getReplayGameOurSide,
  stepReplayNext,
  stepReplayPrev,
} from './replayState.ts';
import type { ReplayPosition } from './replayState.ts';
import { useWinModelBarState } from './winModelBridge.ts';
import styles from './Replay.module.css';

export interface ReplayProps {
  readonly data: DraftRoomData;
  readonly demoSeries: DemoSeriesRecord;
  readonly championMap: ReadonlyMap<string, ChampionRecord>;
  readonly championRolesMap: ReadonlyMap<string, readonly Role[]>;
  readonly minComfort: number;
  readonly onExit: () => void;
}

const AUTO_INTERVAL_MS = 1500;

const PHASE_LABELS: Readonly<Record<string, string>> = {
  ban1: 'Ban 1',
  pick1: 'Pick 1',
  ban2: 'Ban 2',
  pick2: 'Pick 2',
};

export function Replay({
  data,
  demoSeries,
  championMap,
  championRolesMap,
  minComfort,
  onExit,
}: ReplayProps) {
  const [pos, setPos] = useState<ReplayPosition>({ gameIndex: 0, actionCount: 0 });
  const [isPlaying, setIsPlaying] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    rootRef.current?.focus();
  }, [demoSeries.seriesId]);

  const canPrev = canReplayPrev(pos);
  const canNext = canReplayNext(demoSeries, pos);

  const handleNext = useCallback(() => {
    setPos((prev) => stepReplayNext(demoSeries, prev));
  }, [demoSeries]);

  const handlePrev = useCallback(() => {
    setIsPlaying(false);
    setPos((prev) => stepReplayPrev(demoSeries, prev));
  }, [demoSeries]);

  const handleToggleAuto = useCallback(() => {
    setIsPlaying((prev) => {
      if (!prev && !canReplayNext(demoSeries, pos)) {
        return false;
      }
      return !prev;
    });
  }, [demoSeries, pos]);

  // Auto-advance every 1.5s while playing, and stop automatically at the end
  useEffect(() => {
    if (!isPlaying) {
      return;
    }
    if (!canNext) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setPos((prev) => {
        const next = stepReplayNext(demoSeries, prev);
        if (!canReplayNext(demoSeries, next)) {
          setIsPlaying(false);
        }
        return next;
      });
    }, AUTO_INTERVAL_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [isPlaying, canNext, demoSeries]);

  // Keyboard: Space = next action, Left/Right arrows = prev/next
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLAnchorElement
      ) {
        return;
      }

      if (event.key === 'ArrowRight') {
        event.preventDefault();
        setIsPlaying(false);
        handleNext();
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        handlePrev();
        return;
      }
      if (event.key === ' ') {
        if (target instanceof HTMLButtonElement) {
          return;
        }
        event.preventDefault();
        setIsPlaying(false);
        handleNext();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleNext, handlePrev]);

  const currentDemoGame = demoSeries.games[pos.gameIndex] ?? demoSeries.games[0];
  const championIds = useMemo(() => data.champions.map((c) => c.id), [data.champions]);

  const replaySeries = useMemo(
    () => buildReplaySeriesState(demoSeries, pos, championIds),
    [demoSeries, pos, championIds],
  );

  const activeGame = currentGame(replaySeries);
  const ourSide = currentDemoGame !== undefined ? getReplayGameOurSide(currentDemoGame) : 'blue';
  const blueTeamId = currentDemoGame?.blueTeamId ?? demoSeries.team1Id;
  const redTeamId = currentDemoGame?.redTeamId ?? demoSeries.team2Id;
  const blueTeamName = currentDemoGame?.blueTeamName ?? demoSeries.team1Name;
  const redTeamName = currentDemoGame?.redTeamName ?? demoSeries.team2Name;

  const bluePlayers = useMemo(
    () => getTeamPlayersComfort(data, blueTeamId, 'blue'),
    [data, blueTeamId],
  );
  const redPlayers = useMemo(
    () => getTeamPlayersComfort(data, redTeamId, 'red'),
    [data, redTeamId],
  );

  const winInput = useMemo(
    () => ({
      series: replaySeries,
      data,
      blueTeamId,
      redTeamId,
      gameNumber: activeGame.gameNumber,
      firstSelection: activeGame.firstSelection,
      actions: activeGame.actions,
      championMap,
    }),
    [replaySeries, data, blueTeamId, redTeamId, activeGame, championMap],
  );
  const winSnapshot = useWinModelBarState(winInput);

  const priorLockouts = useMemo(
    () => collectReplayLockouts(demoSeries, pos.gameIndex),
    [demoSeries, pos.gameIndex],
  );

  const draftOrder = draftOrderFor(activeGame.firstSelection);
  const chipLabel = formatReplayChipLabel(demoSeries, activeGame.gameNumber);
  const lastAction = activeGame.actions[activeGame.actions.length - 1];
  const lastChampName =
    lastAction !== undefined
      ? (championMap.get(lastAction.championId)?.name ?? lastAction.championId)
      : null;

  const team1Short = getTeamShortName(data, demoSeries.team1Name);
  const team2Short = getTeamShortName(data, demoSeries.team2Name);

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      className={styles['layout']}
      data-testid="replay-view"
      aria-label="Real draft replay mode"
    >
      <section className={styles['replayBar']} aria-label="Replay controls">
        <div className={styles['replayHeaderLeft']}>
          <span className={styles['replayChip']} data-testid="replay-chip">
            {chipLabel}
          </span>
          <span className={styles['replayMeta']}>
            {demoSeries.team1Name} {demoSeries.score1} - {demoSeries.score2} {demoSeries.team2Name}
            {currentDemoGame !== undefined ? ` | Patch ${currentDemoGame.patch}` : ''}
          </span>
          <span className={styles['stepCounter']} data-testid="replay-step-counter">
            Action {pos.actionCount}/{currentDemoGame?.actions.length ?? 20}
          </span>
        </div>

        <div className={styles['controls']}>
          <button
            type="button"
            className={styles['btn']}
            disabled={!canPrev}
            data-testid="replay-prev-btn"
            title="Previous action (Left arrow)"
            onClick={handlePrev}
          >
            Prev
          </button>
          <button
            type="button"
            className={`${styles['btn']} ${styles['btnPrimary']}`}
            disabled={!canNext}
            data-testid="replay-next-btn"
            title="Next action (Space or Right arrow)"
            onClick={() => {
              setIsPlaying(false);
              handleNext();
            }}
          >
            Next
          </button>
          <button
            type="button"
            className={`${styles['btn']} ${isPlaying ? styles['btnActive'] : ''}`}
            disabled={!canNext && !isPlaying}
            aria-pressed={isPlaying}
            data-testid="replay-auto-btn"
            title="Auto-step every 1.5 seconds"
            onClick={handleToggleAuto}
          >
            {isPlaying ? 'Pause' : 'Auto (1.5s)'}
          </button>
          <button
            type="button"
            className={`${styles['btn']} ${styles['btnExit']}`}
            data-testid="replay-exit-btn"
            onClick={() => {
              setIsPlaying(false);
              onExit();
            }}
          >
            Exit replay
          </button>
        </div>
      </section>

      <section className={styles['seriesStrip']} aria-label="Replay series games">
        <div className={styles['scoreSummary']} data-testid="replay-series-score">
          <span className={styles['scoreTeam']}>{team1Short}</span>
          <strong className={styles['scoreNumbers']}>
            {demoSeries.score1} - {demoSeries.score2}
          </strong>
          <span className={styles['scoreTeam']}>{team2Short}</span>
        </div>

        <ol className={styles['gameList']} aria-label="Replay games">
          {demoSeries.games.map((game, idx) => {
            const isCurrent = idx === pos.gameIndex;
            const c9Side = getReplayGameOurSide(game);
            const gBlueShort = getTeamShortName(data, game.blueTeamName);
            const gRedShort = getTeamShortName(data, game.redTeamName);
            const firstSelShort = game.firstSelectionSide === 'blue' ? gBlueShort : gRedShort;
            const winnerTeamShort =
              game.winnerSide === 'blue'
                ? gBlueShort
                : game.winnerSide === 'red'
                  ? gRedShort
                  : null;

            return (
              <li key={game.gameNumber}>
                <button
                  type="button"
                  className={`${styles['gamePillBtn']} ${isCurrent ? styles['gamePillActive'] : ''}`}
                  data-testid={`replay-game-${game.gameNumber}`}
                  aria-current={isCurrent ? 'step' : undefined}
                  onClick={() => {
                    setIsPlaying(false);
                    setPos({ gameIndex: idx, actionCount: 0 });
                  }}
                >
                  <span className={styles['gameLabel']}>G{game.gameNumber}:</span>{' '}
                  <span className={styles['gameMeta']}>
                    C9 {c9Side}, first sel. {firstSelShort}
                  </span>{' '}
                  {game.winnerSide !== '' && winnerTeamShort !== null && (
                    <SideBadge side={game.winnerSide} compact label={winnerTeamShort} />
                  )}{' '}
                  {isCurrent && (
                    <span className={styles['liveCount']}>
                      {pos.actionCount}/{game.actions.length}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>

        <span className={styles['keyHint']}>Keys: Space / Right = next, Left = prev</span>
      </section>

      <WinProbabilityBar
        blueWinProb={winSnapshot.blueWinProb}
        blueTeamName={blueTeamName}
        redTeamName={redTeamName}
        ourSide={ourSide}
        bandLo={winSnapshot.bandLo}
        bandHi={winSnapshot.bandHi}
        lastDelta={winSnapshot.lastDelta}
        lastActionLabel={winSnapshot.lastActionLabel}
      />

      <BanStrips
        series={replaySeries}
        championMap={championMap}
        championRolesMap={championRolesMap}
        ddVersion={data.manifest.ddVersion}
      />

      <div className={styles['workspace']}>
        <div className={styles['sideStack']}>
          <PickColumn
            side="blue"
            teamName={blueTeamName}
            series={replaySeries}
            championMap={championMap}
            championRolesMap={championRolesMap}
            ddVersion={data.manifest.ddVersion}
          />
          <RemainingPoolsPanel
            side="blue"
            teamName={blueTeamName}
            series={replaySeries}
            players={bluePlayers}
            championMap={championMap}
            minComfort={minComfort}
          />
        </div>

        <section className={styles['centerPanel']} aria-label="Replay action timeline">
          <div className={styles['statusBanner']} data-testid="replay-turn-banner">
            {lastAction !== undefined && lastChampName !== null ? (
              <div className={styles['statusRow']}>
                <SideBadge side={lastAction.side} compact />
                <span>
                  <strong>
                    {lastAction.side === 'blue' ? blueTeamName : redTeamName}
                  </strong>{' '}
                  {lastAction.kind === 'ban' ? 'banned' : 'picked'}{' '}
                  <strong>{lastChampName}</strong> ({PHASE_LABELS[lastAction.phase] ?? lastAction.phase}
                  , action {lastAction.index + 1}/20)
                </span>
              </div>
            ) : (
              <div className={styles['statusRow']}>
                <SideBadge side={activeGame.firstSelection} compact />
                <span>
                  Game {activeGame.gameNumber} ready. First selection:{' '}
                  <strong>
                    {activeGame.firstSelection === 'blue' ? blueTeamName : redTeamName}
                  </strong>
                  . Press Next or Space to step through the draft.
                </span>
              </div>
            )}
          </div>

          <div className={styles['timelineHeader']}>
            <h3 className={styles['sectionTitle']}>Game {activeGame.gameNumber} Draft Order</h3>
            <span className={styles['sectionSub']}>
              First selection: {activeGame.firstSelection === 'blue' ? blueTeamName : redTeamName} (
              {activeGame.firstSelection})
            </span>
          </div>

          <ol className={styles['timelineList']} data-testid="replay-timeline">
            {draftOrder.map((step) => {
              const applied = activeGame.actions[step.index];
              const isLatest = pos.actionCount === step.index + 1;
              const isUpcoming = applied === undefined;
              const champ = applied !== undefined ? championMap.get(applied.championId) : undefined;
              const primaryRole =
                applied !== undefined ? championRolesMap.get(applied.championId)?.[0] : undefined;
              const slotCode = `${step.side === 'blue' ? 'B' : 'R'}${step.slot}`;

              return (
                <li key={step.index}>
                  <button
                    type="button"
                    className={`${styles['timelineRow']} ${isLatest ? styles['timelineRowActive'] : ''} ${
                      isUpcoming ? styles['timelineRowUpcoming'] : ''
                    }`}
                    data-testid={`replay-step-${step.index}`}
                    onClick={() => {
                      setIsPlaying(false);
                      setPos({ gameIndex: pos.gameIndex, actionCount: step.index + 1 });
                    }}
                  >
                    <span className={styles['stepNum']}>{step.index + 1}</span>
                    <SideBadge side={step.side} compact label={slotCode} />
                    <span className={styles['stepKind']}>
                      {step.kind === 'ban' ? 'BAN' : 'PICK'}
                    </span>
                    {applied !== undefined ? (
                      <span className={styles['stepChamp']}>
                        <ChampionIcon
                          name={champ?.name ?? applied.championId}
                          ddKey={champ?.ddKey ?? applied.championId}
                          ddVersion={data.manifest.ddVersion}
                          {...(primaryRole !== undefined ? { primaryRole } : {})}
                          size="sm"
                          dimmed={step.kind === 'ban'}
                        />
                        <span>{champ?.name ?? applied.championId}</span>
                      </span>
                    ) : (
                      <span className={styles['stepPending']}>Upcoming</span>
                    )}
                    <span className={styles['stepPhase']}>
                      {PHASE_LABELS[step.phase] ?? step.phase}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>

          <div className={styles['lockoutsSection']} data-testid="replay-lockouts">
            <div className={styles['timelineHeader']}>
              <h3 className={styles['sectionTitle']}>Fearless Lockouts Active</h3>
              <span className={styles['sectionSub']} data-testid="replay-lockout-count">
                n={priorLockouts.length} locked out
              </span>
            </div>
            {priorLockouts.length === 0 ? (
              <p className={styles['emptyLockouts']}>
                Game 1 has no prior series lockouts. Picks from Game 1 lock out for Game 2 onward.
              </p>
            ) : (
              <ul className={styles['lockoutChips']}>
                {priorLockouts.map((entry) => (
                  <li
                    key={`${entry.gameNumber}-${entry.championId}`}
                    className={styles['lockoutChip']}
                  >
                    <span>{entry.championName}</span>
                    <span className={styles['lockoutOrigin']}>
                      G{entry.gameNumber} {getTeamShortName(data, entry.teamName)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <div className={styles['sideStack']}>
          <PickColumn
            side="red"
            teamName={redTeamName}
            series={replaySeries}
            championMap={championMap}
            championRolesMap={championRolesMap}
            ddVersion={data.manifest.ddVersion}
          />
          <RemainingPoolsPanel
            side="red"
            teamName={redTeamName}
            series={replaySeries}
            players={redPlayers}
            championMap={championMap}
            minComfort={minComfort}
          />
        </div>
      </div>
    </div>
  );
}
