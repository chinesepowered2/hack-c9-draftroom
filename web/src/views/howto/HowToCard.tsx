import type { HowToCard as HowToCardModel, HowToStat } from '../../core/howto';
import { formatCiRange, formatIntegerPercent } from '../../core/howto';
import { clamp } from '../../core/scout';
import { RoleBadge } from '../../ui';
import styles from './HowToView.module.css';

export interface HowToCardProps {
  readonly card: HowToCardModel;
  readonly rank: number;
  readonly copied: boolean;
  readonly onCopy: (card: HowToCardModel) => void;
}

interface StatBlockProps {
  readonly label: string;
  readonly stat: HowToStat;
  readonly tone?: 'c9' | 'ok' | 'warn';
}

function StatBlock({ label, stat, tone = 'c9' }: StatBlockProps) {
  const low = clamp(stat.ci[0], 0, 1) * 100;
  const high = clamp(stat.ci[1], 0, 1) * 100;
  const point = clamp(stat.value, 0, 1) * 100;
  const rangeWidth = Math.max(1, high - low);
  return (
    <div className={styles['statBlock']}>
      <span className={styles['statLabel']}>{label}</span>
      <div className={styles['statValueRow']}>
        <span
          className={`${styles['statValue']} ${styles[`statValue_${tone}`] ?? ''}`}
        >
          {formatIntegerPercent(stat.value)}
        </span>
        <span className={styles['statCount']}>
          {stat.count}/{stat.n}, n={stat.n}
        </span>
      </div>
      <div
        className={styles['ciBar']}
        role="img"
        aria-label={`${label}: ${formatIntegerPercent(stat.value)}, ${stat.count} of ${stat.n}, 95% Wilson CI ${formatCiRange(stat.ci)}`}
      >
        <span
          className={`${styles['ciRange']} ${styles[`ciRange_${tone}`] ?? ''}`}
          style={{ left: `${low}%`, width: `${rangeWidth}%` }}
        />
        <span className={styles['ciPoint']} style={{ left: `${point}%` }} />
      </div>
      <span className={styles['ciText']}>95% CI {formatCiRange(stat.ci)}</span>
      {stat.lowSample ? (
        <span className={styles['statLowSample']} data-low-sample="true">
          Low sample
        </span>
      ) : null}
    </div>
  );
}

export function HowToCard({ card, rank, copied, onCopy }: HowToCardProps) {
  return (
    <article
      className={`${styles['card']} ${card.lowSample ? styles['cardLowSample'] : ''}`}
      data-testid={`howto-card-${card.championId}`}
      data-low-sample={card.lowSample ? 'true' : 'false'}
    >
      <header className={styles['cardHeader']}>
        <span className={styles['rank']} aria-label={`Rank ${rank}`}>
          #{rank}
        </span>
        <div className={styles['cardTitleBlock']}>
          <h2 className={styles['cardTitle']}>{card.championName}</h2>
          <div className={styles['roleRow']}>
            {card.roles.length > 0 ? (
              card.roles.map((role) => <RoleBadge key={role} role={role} />)
            ) : (
              <span className={styles['roleFallback']}>Flex role unknown</span>
            )}
          </div>
        </div>
        <div className={styles['cardActions']}>
          {card.lowSample ? (
            <span className={styles['lowSampleBadge']} data-testid="howto-low-sample-badge">
              Low sample, n under 5
            </span>
          ) : null}
          <button
            type="button"
            className={styles['copyButton']}
            onClick={() => {
              onCopy(card);
            }}
            aria-label={`Copy card for ${card.championName}`}
            data-testid={`howto-copy-${card.championId}`}
          >
            {copied ? 'Copied' : 'Copy card'}
          </button>
        </div>
      </header>

      <p className={styles['summary']} data-testid={`howto-summary-${card.championId}`}>
        {card.summaryText}
      </p>

      <div className={styles['statGrid']}>
        <StatBlock label="G1 pick rate" stat={card.g1Pick} />
        <StatBlock label="G2 after G1 pick" stat={card.g2AfterG1Pick} tone="ok" />
        <StatBlock label="G2 unavailable" stat={card.g2Unavail} tone="warn" />
      </div>

      <div className={styles['contextRow']}>
        <span className={styles['openContext']} data-testid={`howto-open-${card.championId}`}>
          {card.openContextText}
        </span>
        {card.g2Open.lowSample ? (
          <span
            className={styles['statLowSample']}
            data-testid={`howto-open-low-sample-${card.championId}`}
            data-low-sample="true"
          >
            Low sample
          </span>
        ) : null}
        <span className={styles['overallContext']} data-testid={`howto-overall-${card.championId}`}>
          {card.overallContextText}
        </span>
        {card.overallG1.lowSample ? (
          <span
            className={styles['statLowSample']}
            data-testid={`howto-overall-low-sample-${card.championId}`}
            data-low-sample="true"
          >
            Low sample
          </span>
        ) : null}
      </div>
    </article>
  );
}
