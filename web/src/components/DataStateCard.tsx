import styles from './DataStateCard.module.css';

export interface DataStateCardProps {
  readonly kind: 'loading' | 'error';
  readonly title: string;
  readonly message: string;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
}

export function DataStateCard({
  kind,
  title,
  message,
  actionLabel,
  onAction,
}: DataStateCardProps) {
  return (
    <section
      className={`${styles['card']} ${kind === 'error' ? styles['error'] : ''}`}
      role={kind === 'error' ? 'alert' : 'status'}
      aria-live={kind === 'error' ? 'assertive' : 'polite'}
      data-testid={kind === 'error' ? 'data-error-card' : 'data-loading-card'}
    >
      <span className={styles['glyph']} aria-hidden="true">
        {kind === 'error' ? '!' : '...'}
      </span>
      <div className={styles['body']}>
        <h2 className={styles['title']}>{title}</h2>
        <p className={styles['message']}>{message}</p>
        {actionLabel !== undefined && onAction !== undefined && (
          <button type="button" className={styles['action']} onClick={onAction}>
            {actionLabel}
          </button>
        )}
      </div>
    </section>
  );
}
