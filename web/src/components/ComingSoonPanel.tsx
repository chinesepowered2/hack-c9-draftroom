import type { NavItem } from '../core/navigation.ts';
import styles from './ComingSoonPanel.module.css';

export interface ComingSoonPanelProps {
  readonly item: NavItem;
  readonly onOpenDraft: () => void;
}

export function ComingSoonPanel({ item, onOpenDraft }: ComingSoonPanelProps) {
  return (
    <section className={styles['panel']} aria-labelledby="coming-soon-heading">
      <div className={styles['card']}>
        <span className={styles['tag']}>Coming in this build</span>
        <h1 id="coming-soon-heading" className={styles['title']}>
          {item.label}
        </h1>
        <p className={styles['description']}>{item.description}</p>
        <p className={styles['note']}>
          This view is coming in this build once the pipeline exports and stage 2 modules land.
          The Fearless Draft board is live now.
        </p>
        <button type="button" className={styles['cta']} onClick={onOpenDraft}>
          Open Draft board
        </button>
      </div>
    </section>
  );
}
