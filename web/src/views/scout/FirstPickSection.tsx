import { ChampionIcon } from '../../components/ChampionIcon.tsx';
import { SideBadge } from '../../components/SideBadge.tsx';
import type { FirstPickEntry, FirstPickSideGroup, FirstPickViewModel, SideFilter } from '../../core/scout';
import { RecencyIndicator, StatBadge, WilsonBar } from '../../ui';
import styles from './ScoutView.module.css';

export interface FirstPickSectionProps {
  readonly model: FirstPickViewModel;
  readonly sideFilter: SideFilter;
  readonly ddVersion: string;
}

const MAX_ROWS_PER_LIST = 8;

export function FirstPickSection({
  model,
  sideFilter,
  ddVersion,
}: FirstPickSectionProps) {
  const renderEntryTable = (
    entries: readonly FirstPickEntry[],
    side: 'blue' | 'red',
    kindLabel: string,
  ) => {
    const sliced = entries.slice(0, MAX_ROWS_PER_LIST);
    if (sliced.length === 0) {
      return <div className={styles['emptyState']}>No {kindLabel.toLowerCase()} records (n=0).</div>;
    }

    return (
      <div className={styles['tableWrap']}>
        <table className={styles['table']} aria-label={`${side} side ${kindLabel}`}>
          <thead>
            <tr>
              <th>Champion</th>
              <th>Share (95% CI)</th>
              <th>Sample</th>
              <th>#1 Overall</th>
              <th>Recency</th>
            </tr>
          </thead>
          <tbody>
            {sliced.map((entry) => (
              <tr key={`${entry.side}-${entry.kind}-${entry.champion.id}`}>
                <td>
                  <span className={styles['champCell']}>
                    <ChampionIcon
                      name={entry.champion.name}
                      ddKey={entry.champion.ddKey}
                      ddVersion={ddVersion}
                      {...(entry.champion.primaryRole !== undefined
                        ? { primaryRole: entry.champion.primaryRole }
                        : {})}
                      size="sm"
                    />
                    <span className={styles['champName']}>{entry.champion.name}</span>
                  </span>
                </td>
                <td>
                  <WilsonBar
                    value={entry.share}
                    ci={entry.ci}
                    count={entry.count}
                    n={entry.n}
                    tone={side}
                  />
                </td>
                <td>
                  <StatBadge n={entry.n} compact forceLowSample={entry.lowSample} />
                </td>
                <td>
                  <span>
                    {entry.firstSelectionCount}/{entry.count}
                  </span>
                </td>
                <td>
                  <RecencyIndicator recency={entry.recency} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const renderSidePanel = (group: FirstPickSideGroup) => (
    <div className={styles['subPanel']} key={group.side}>
      <div className={styles['subPanelHeader']}>
        <h3 className={styles['subPanelTitle']}>
          <SideBadge side={group.side} compact />
          <span>{group.side === 'blue' ? 'Blue' : 'Red'} side openers</span>
        </h3>
        <StatBadge n={group.teamSideGames} label="Side games" compact forceLowSample={group.lowSample} />
      </div>

      <h4 className={styles['filterLabel']}>Top first picks (P1 / team first pick)</h4>
      {renderEntryTable(group.firstPicks, group.side, 'First picks')}

      <h4 className={styles['filterLabel']}>Top first bans (B1 / R1 opener)</h4>
      {renderEntryTable(group.firstBans, group.side, 'First bans')}
    </div>
  );

  return (
    <section
      id="scout-first-pick"
      className={styles['section']}
      aria-labelledby="heading-first-pick"
      data-testid="section-first-pick"
    >
      <div className={styles['sectionHeader']}>
        <div className={styles['sectionTitleGroup']}>
          <h2 id="heading-first-pick" className={styles['sectionTitle']}>
            2. First-pick and first-ban priority
          </h2>
          <p className={styles['sectionDesc']}>
            {model.scopeNote} &ldquo;#1 Overall&rdquo; tracks when this side held 2026 First Selection.
          </p>
        </div>
        <div className={styles['sectionControls']}>
          {sideFilter !== 'red' && <StatBadge n={model.blue.teamSideGames} label="Blue" compact />}
          {sideFilter !== 'blue' && <StatBadge n={model.red.teamSideGames} label="Red" compact />}
        </div>
      </div>

      {sideFilter === 'all' ? (
        <div className={styles['twoCol']}>
          {renderSidePanel(model.blue)}
          {renderSidePanel(model.red)}
        </div>
      ) : sideFilter === 'blue' ? (
        renderSidePanel(model.blue)
      ) : (
        renderSidePanel(model.red)
      )}
    </section>
  );
}
