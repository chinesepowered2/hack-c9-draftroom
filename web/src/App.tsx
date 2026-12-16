import { useEffect, useRef, useState } from 'react';
import { ComingSoonPanel } from './components/ComingSoonPanel.tsx';
import { ContextBar } from './components/ContextBar.tsx';
import { NAV_ITEMS, parseHashToView } from './core/navigation.ts';
import type { AppView } from './core/navigation.ts';
import { useDraftStore } from './store/draftStore.ts';
import { DraftView } from './views/draft/DraftView.tsx';
import { ScoutView } from './views/scout/ScoutView.tsx';
import styles from './App.module.css';

export function App() {
  const initData = useDraftStore((s) => s.initData);
  const mainRef = useRef<HTMLElement | null>(null);
  const [activeView, setActiveView] = useState<AppView>(() =>
    parseHashToView(window.location.hash),
  );

  useEffect(() => {
    void initData();
  }, [initData]);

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
        {activeView === 'draft' || activeNavItem === undefined ? (
          <DraftView />
        ) : activeView === 'scout' ? (
          <ScoutView key="scout" defaultSelfScout={false} />
        ) : activeView === 'self-scout' ? (
          <ScoutView key="self-scout" defaultSelfScout={true} />
        ) : (
          <ComingSoonPanel
            item={activeNavItem}
            onOpenDraft={() => {
              selectView('draft');
            }}
          />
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
