import { useEffect, useRef, useState } from 'react';
import { SideBadge } from '../../components/SideBadge.tsx';
import {
  SERIES_LIMITS,
  canChangeFirstSelection,
  canFinishGame,
  canRedo,
  canUndo,
  currentGame,
  seriesScore,
} from '../../core/rules';
import { getTeamShortName, useDraftStore } from '../../store/draftStore.ts';
import styles from './SeriesStrip.module.css';

export function SeriesStrip() {
  const data = useDraftStore((s) => s.data);
  const series = useDraftStore((s) => s.series);
  const ourSide = useDraftStore((s) => s.ourSide);
  const setFirstSelection = useDraftStore((s) => s.setFirstSelection);
  const recordGameWinner = useDraftStore((s) => s.recordGameWinner);
  const undoAction = useDraftStore((s) => s.undoAction);
  const redoAction = useDraftStore((s) => s.redoAction);
  const resetSeries = useDraftStore((s) => s.resetSeries);

  const [confirmingReset, setConfirmingReset] = useState(false);
  const resetTriggerRef = useRef<HTMLButtonElement | null>(null);
  const stripRef = useRef<HTMLElement | null>(null);
  const restoreResetFocusRef = useRef(false);

  useEffect(() => {
    if (!confirmingReset && restoreResetFocusRef.current) {
      restoreResetFocusRef.current = false;
      if (resetTriggerRef.current !== null) {
        resetTriggerRef.current.focus();
      } else {
        stripRef.current?.focus();
      }
    }
  }, [confirmingReset]);

  const limits = SERIES_LIMITS[series.format];
  const score = seriesScore(series);
  const activeGame = currentGame(series);
  const finishReady = canFinishGame(series);
  const firstSelEditable = canChangeFirstSelection(series);
  const undoEnabled = canUndo(series);
  const redoEnabled = canRedo(series);

  const blueShort = getTeamShortName(data, series.blueTeam);
  const redShort = getTeamShortName(data, series.redTeam);
  const ourShort = ourSide === 'blue' ? blueShort : redShort;

  const gameNumbers = Array.from({ length: limits.maxGames }, (_, idx) => idx + 1);

  return (
    <section
      ref={stripRef}
      className={styles['strip']}
      aria-label="Series progression and controls"
      tabIndex={-1}
    >
      <div className={styles['gamesRow']}>
        <div className={styles['scoreSummary']} data-testid="series-score">
          <span className={styles['scoreTeamBlue']}>{blueShort}</span>
          <strong className={styles['scoreNumbers']}>
            {score.blue} - {score.red}
          </strong>
          <span className={styles['scoreTeamRed']}>{redShort}</span>
        </div>

        <ol className={styles['gameList']} aria-label="Series games">
          {gameNumbers.map((gameNum) => {
            const gameState = series.games.find((g) => g.gameNumber === gameNum);
            const isCurrent =
              series.seriesWinner === null && activeGame.gameNumber === gameNum;
            const isFinished = gameState?.finished === true;
            const winnerSide = gameState?.winnerSide ?? null;
            const firstSelShort =
              gameState !== undefined
                ? gameState.firstSelection === 'blue'
                  ? blueShort
                  : redShort
                : null;

            const cardClass = [
              styles['gamePill'],
              isCurrent ? styles['gameCurrent'] : '',
              isFinished ? styles['gameFinished'] : '',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <li
                key={gameNum}
                className={cardClass}
                data-testid={`series-game-${gameNum}`}
                aria-current={isCurrent ? 'step' : undefined}
              >
                {gameState !== undefined && firstSelShort !== null ? (
                  <>
                    <span className={styles['gameLabel']}>G{gameNum}:</span>{' '}
                    <span className={styles['gameMeta']}>
                      {ourShort} {ourSide}, first sel. {firstSelShort}
                    </span>{' '}
                  </>
                ) : (
                  <>
                    <span className={styles['gameLabel']}>G{gameNum}</span>{' '}
                  </>
                )}
                {winnerSide !== null ? (
                  <SideBadge
                    side={winnerSide}
                    compact
                    label={winnerSide === 'blue' ? blueShort : redShort}
                  />
                ) : isCurrent ? (
                  <span className={styles['liveTag']}>
                    {activeGame.actions.length}/20
                  </span>
                ) : (
                  <span className={styles['pendingTag']}>--</span>
                )}
              </li>
            );
          })}
        </ol>

        {series.seriesWinner !== null && (
          <div className={styles['seriesWinner']} data-testid="series-winner">
            <span>Series winner:</span>
            <SideBadge
              side={series.seriesWinner}
              compact
              label={
                series.seriesWinner === 'blue' ? series.blueTeam : series.redTeam
              }
            />
          </div>
        )}
      </div>

      <div className={styles['actionsRow']}>
        <div
          className={styles['firstSelectionControl']}
          role="group"
          aria-label={`First selection for Game ${activeGame.gameNumber}`}
          data-testid="first-selection-control"
        >
          <span className={styles['firstSelLabel']}>First selection</span>
          <div className={styles['segmented']}>
            <button
              type="button"
              className={`${styles['segBtn']} ${
                activeGame.firstSelection === 'blue' ? styles['segBtnActiveBlue'] : ''
              }`}
              disabled={!firstSelEditable}
              aria-pressed={activeGame.firstSelection === 'blue'}
              data-testid="first-selection-blue"
              title={
                firstSelEditable
                  ? `Give first selection in Game ${activeGame.gameNumber} to Blue (${series.blueTeam})`
                  : 'First selection is locked after action 1'
              }
              onClick={() => {
                setConfirmingReset(false);
                setFirstSelection('blue');
              }}
            >
              <SideBadge side="blue" compact />
            </button>
            <button
              type="button"
              className={`${styles['segBtn']} ${
                activeGame.firstSelection === 'red' ? styles['segBtnActiveRed'] : ''
              }`}
              disabled={!firstSelEditable}
              aria-pressed={activeGame.firstSelection === 'red'}
              data-testid="first-selection-red"
              title={
                firstSelEditable
                  ? `Give first selection in Game ${activeGame.gameNumber} to Red (${series.redTeam})`
                  : 'First selection is locked after action 1'
              }
              onClick={() => {
                setConfirmingReset(false);
                setFirstSelection('red');
              }}
            >
              <SideBadge side="red" compact />
            </button>
          </div>
          {!firstSelEditable && (
            <span className={styles['lockHint']} data-testid="first-selection-locked">
              Locked
            </span>
          )}
        </div>

        <div className={styles['finishGroup']}>
          <button
            type="button"
            className={`${styles['btn']} ${styles['btnBlue']}`}
            disabled={!finishReady}
            data-testid="finish-blue-btn"
            onClick={() => {
              setConfirmingReset(false);
              recordGameWinner('blue');
            }}
          >
            <SideBadge side="blue" compact />
            <span>Blue wins G{activeGame.gameNumber}</span>
          </button>
          <button
            type="button"
            className={`${styles['btn']} ${styles['btnRed']}`}
            disabled={!finishReady}
            data-testid="finish-red-btn"
            onClick={() => {
              setConfirmingReset(false);
              recordGameWinner('red');
            }}
          >
            <SideBadge side="red" compact />
            <span>Red wins G{activeGame.gameNumber}</span>
          </button>
        </div>

        <div className={styles['historyGroup']}>
          <button
            type="button"
            className={styles['btn']}
            disabled={!undoEnabled}
            data-testid="undo-btn"
            title="Undo last action (Ctrl+Z)"
            onClick={() => {
              setConfirmingReset(false);
              undoAction();
            }}
          >
            Undo
          </button>
          <button
            type="button"
            className={styles['btn']}
            disabled={!redoEnabled}
            data-testid="redo-btn"
            title="Redo action (Ctrl+Shift+Z or Ctrl+Y)"
            onClick={() => {
              setConfirmingReset(false);
              redoAction();
            }}
          >
            Redo
          </button>

          {confirmingReset ? (
            <div className={styles['confirmGroup']} role="group" aria-label="Confirm series reset">
              <button
                type="button"
                className={`${styles['btn']} ${styles['btnDanger']}`}
                data-testid="confirm-reset-btn"
                onClick={() => {
                  resetSeries();
                  restoreResetFocusRef.current = true;
                  setConfirmingReset(false);
                }}
              >
                Confirm reset
              </button>
              <button
                type="button"
                className={styles['btn']}
                onClick={() => {
                  restoreResetFocusRef.current = true;
                  setConfirmingReset(false);
                }}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              ref={resetTriggerRef}
              type="button"
              className={styles['btn']}
              data-testid="reset-series-btn"
              onClick={() => {
                setConfirmingReset(true);
              }}
            >
              Reset series
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
