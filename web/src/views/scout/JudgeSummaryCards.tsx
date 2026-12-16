import { ChampionIcon } from '../../components/ChampionIcon.tsx';
import { SideBadge } from '../../components/SideBadge.tsx';
import type { JudgeSummaryViewModel } from '../../core/scout';
import { RecencyIndicator, StatBadge, WilsonBar } from '../../ui';
import styles from './ScoutView.module.css';

export interface JudgeSummaryCardsProps {
  readonly summary: JudgeSummaryViewModel;
  readonly ddVersion: string;
  readonly teamName: string;
}

export function JudgeSummaryCards({
  summary,
  ddVersion,
  teamName,
}: JudgeSummaryCardsProps) {
  const { shiftHeadlineMetrics } = summary;

  return (
    <section
      className={styles['summaryGrid']}
      aria-label="Key scouting answers"
      data-testid="scout-judge-summaries"
    >
      <article className={styles['summaryCard']} data-testid="summary-repeats-most">
        <div className={styles['summaryHeader']}>
          <h2 className={styles['summaryQuestion']}>What repeats most?</h2>
          <span className={styles['summaryScope']}>{summary.repeatsScopeNote}</span>
        </div>

        {summary.repeatsMost.length === 0 ? (
          <div className={styles['emptyState']}>
            No repeated pick or ban habits recorded for {teamName} in this filter window (n=0).
          </div>
        ) : (
          <ol className={styles['habitList']}>
            {summary.repeatsMost.map((item, idx) => (
              <li
                key={`${item.champion.id}-${item.habitLabel}-${idx}`}
                className={styles['habitRow']}
                data-testid={`repeat-habit-${idx}`}
              >
                <div className={styles['habitLeft']}>
                  <ChampionIcon
                    name={item.champion.name}
                    ddKey={item.champion.ddKey}
                    ddVersion={ddVersion}
                    {...(item.champion.primaryRole !== undefined
                      ? { primaryRole: item.champion.primaryRole }
                      : {})}
                    size="sm"
                  />
                  <div className={styles['habitTitle']}>
                    <span className={styles['habitChamp']}>
                      #{idx + 1} {item.champion.name}: {item.habitLabel}
                    </span>
                    <span className={styles['habitSub']}>
                      {item.side !== 'all' && <SideBadge side={item.side} compact />}
                      <span>{item.contextLabel}</span>
                    </span>
                  </div>
                </div>

                <div className={styles['habitRight']}>
                  <WilsonBar
                    value={item.share}
                    ci={item.ci}
                    count={item.count}
                    n={item.n}
                    tone={item.side === 'blue' ? 'blue' : item.side === 'red' ? 'red' : 'c9'}
                  />
                  <StatBadge n={item.n} compact forceLowSample={item.lowSample} />
                  <RecencyIndicator recency={item.recency} />
                </div>
              </li>
            ))}
          </ol>
        )}
      </article>

      <article className={styles['summaryCard']} data-testid="summary-fearless-shift">
        <div className={styles['summaryHeader']}>
          <h2 className={styles['summaryQuestion']}>
            How does their draft shift in G3/G4/G5?
          </h2>
          <div className={styles['metricChips']}>
            <StatBadge n={shiftHeadlineMetrics.g1N} label="G1" compact />
            <StatBadge n={shiftHeadlineMetrics.g3PlusN} label="G3+" compact />
          </div>
        </div>

        <p className={styles['shiftSentence']} data-testid="shift-summary-sentence">
          {summary.shiftSentence}
        </p>

        <div className={styles['metricChips']}>
          {shiftHeadlineMetrics.topRiserLabel !== null && (
            <span className={styles['metricChip']}>
              <span>G3+ riser:</span>
              <strong>{shiftHeadlineMetrics.topRiserLabel}</strong>
              <StatBadge n={shiftHeadlineMetrics.g3PlusN} compact />
            </span>
          )}
          {shiftHeadlineMetrics.topDropperLabel !== null && (
            <span className={styles['metricChip']}>
              <span>G1 drop:</span>
              <strong>{shiftHeadlineMetrics.topDropperLabel}</strong>
              <StatBadge n={shiftHeadlineMetrics.g1N} compact />
            </span>
          )}
          {shiftHeadlineMetrics.shallowestRoleG4Label !== null && (
            <span className={styles['metricChip']}>
              <span>G4 pool pressure:</span>
              <strong>{shiftHeadlineMetrics.shallowestRoleG4Label}</strong>
              <StatBadge n={shiftHeadlineMetrics.startersN} label="roles" compact />
            </span>
          )}
        </div>
      </article>
    </section>
  );
}
