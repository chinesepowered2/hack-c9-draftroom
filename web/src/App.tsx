import { useEffect, useRef, useState } from 'react';
import { ContextBar } from './components/ContextBar.tsx';
import { DataStateCard } from './components/DataStateCard.tsx';
import { NAV_ITEMS, parseHashToView } from './core/navigation.ts';
import type { AppView } from './core/navigation.ts';
import { useDraftStore } from './store/draftStore.ts';
import { DraftView } from './views/draft/DraftView.tsx';
import { HowToView } from './views/howto/HowToView.tsx';
import { PlannerView } from './views/planner/PlannerView.tsx';
import { ScoutView } from './views/scout/ScoutView.tsx';
import styles from './App.module.css';

export function App() {
  const initData = useDraftStore((s) => s.initData);
  const dataLoaded = useDraftStore((s) => s.dataLoaded);
  const mainRef = useRef<HTMLElement | null>(null);
  const [activeView, setActiveView] = useState<AppView>(() =>
    parseHashToView(window.location.hash),
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    initData().catch((err: unknown) => {
      if (!cancelled) {
        setLoadError(err instanceof Error ? err.message : 'Unknown loading error');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [initData, retryCount]);

  useEffect(() => {
    function handleHashChange(): void {
      setActiveView(parseHashToView(window.location.hash));
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, []);

  function selectView(view: AppView): void {
    const targetHash = `#${view}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    setActiveView(view);
  }

  const activeNavItem =
    NAV_ITEMS.find((item) => item.id === activeView) ?? NAV_ITEMS[1];

  return (
    <div className={styles['shell']}>
      <a
        href="#main-content"
        className={styles['skipLink']}
        onClick={(event) => {
          event.preventDefault();
          mainRef.current?.focus();
        }}
      >
        Skip to main content
      </a>

      <ContextBar activeView={activeView} onSelectView={selectView} />

      <main ref={mainRef} id="main-content" tabIndex={-1} className={styles['main']}>
        {loadError !== null ? (
          <DataStateCard
            kind="error"
            title="Could not load draft data"
            message={`The data files could not be loaded (${loadError}). Check the connection to the preview server, then retry.`}
            actionLabel="Retry"
            onAction={() => {
              setRetryCount((count) => count + 1);
            }}
          />
        ) : !dataLoaded ? (
          <DataStateCard
            kind="loading"
            title="Loading draft data"
            message="Preparing teams, champions, and model data for this session."
          />
        ) : activeView === 'draft' || activeNavItem === undefined ? (
          <DraftView />
        ) : activeView === 'scout' ? (
          <ScoutView key="scout" defaultSelfScout={false} />
        ) : activeView === 'self-scout' ? (
          <ScoutView key="self-scout" defaultSelfScout={true} />
        ) : activeView === 'planner' ? (
          <PlannerView />
        ) : (
          <HowToView />
        )}
      </main>

      <footer className={styles['footer']}>
        <div className={styles['footerInner']}>
          <span>
            Champion icons (c) Riot Games. Draft Room isn&apos;t endorsed by Riot Games.
          </span>
          <span>Match data by GRID.</span>
        </div>
      </footer>
    </div>
  );
}
