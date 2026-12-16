import { useState } from 'react';
import { SideBadge } from '../../components/SideBadge.tsx';
import {
  SERIES_LIMITS,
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
  const recordGameWinner = useDraftStore((s) => s.recordGameWinner);
  const undoAction = useDraftStore((s) => s.undoAction);
  const redoAction = useDraftStore((s) => s.redoAction);
  const resetSeries = useDraftStore((s) => s.resetSeries);

  const [confirmingReset, setConfirmingReset] = useState(false);

  const limits = SERIES_LIMITS[series.format];
  const score = seriesScore(series);
  const activeGame = currentGame(series);
  const finishReady = canFinishGame(series);
  const undoEnabled = canUndo(series);
  const redoEnabled = canRedo(series);

  const blueShort = getTeamShortName(data, series.blueTeam);
  const redShort = getTeamShortName(data, series.redTeam);

  const gameNumbers = Array.from({ length: limits.maxGames }, (_, idx) => idx + 1);

  return (
    <section className={styles['strip']} aria-label="Series progression and controls">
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
                <span className={styles['gameLabel']}>G{gameNum}</span>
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
                  setConfirmingReset(false);
                }}
              >
                Confirm reset
              </button>
              <button
                type="button"
                className={styles['btn']}
                onClick={() => {
                  setConfirmingReset(false);
                }}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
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
