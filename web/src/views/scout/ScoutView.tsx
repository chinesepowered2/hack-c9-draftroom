import { useMemo, useState } from 'react';
import { SideBadge } from '../../components/SideBadge.tsx';
import { OUR_TEAM_ID, OUR_TEAM_NAME } from '../../core/data.ts';
import type { GameNoBucket } from '../../core/data.ts';
import {
  formatPercent,
  patchWindowMatchesEvent,
  selectScoutFilterOptions,
  selectScoutViewModel,
} from '../../core/scout';
import type { BucketFilter, ScoutFilters, SideFilter } from '../../core/scout';
import { useDraftStore } from '../../store/draftStore.ts';
import { StatBadge } from '../../ui';
import { BanPatternsSection } from './BanPatternsSection.tsx';
import { FearlessShiftSection } from './FearlessShiftSection.tsx';
import { FirstPickSection } from './FirstPickSection.tsx';
import { FlexPicksSection } from './FlexPicksSection.tsx';
import { JudgeSummaryCards } from './JudgeSummaryCards.tsx';
import { PlayerPoolsSection } from './PlayerPoolsSection.tsx';
import styles from './ScoutView.module.css';

export interface ScoutViewProps {
  readonly defaultSelfScout?: boolean;
}

type ScoutSectionTab =
  | 'all'
  | 'bans'
  | 'first-pick'
  | 'pools'
  | 'flex'
  | 'fearless';

const SECTION_TABS: readonly { readonly id: ScoutSectionTab; readonly label: string }[] = [
  { id: 'all', label: 'All sections' },
  { id: 'bans', label: '1. Ban patterns' },
  { id: 'first-pick', label: '2. First pick' },
  { id: 'pools', label: '3. Player pools' },
  { id: 'flex', label: '4. Flex picks' },
  { id: 'fearless', label: '5. Fearless shift' },
];

const BUCKET_OPTIONS: readonly { readonly value: BucketFilter; readonly label: string }[] = [
  { value: 'all', label: 'All' },
  { value: '1', label: 'G1' },
  { value: '2', label: 'G2' },
  { value: '3+', label: 'G3+' },
];

function isBucketFilter(value: string): value is BucketFilter {
  const valid: readonly string[] = ['all', '1', '2', '3+'];
  return valid.includes(value);
}

function formatGameBucket(bucket: GameNoBucket): string {
  return `G${bucket}`;
}

export function ScoutView({ defaultSelfScout = false }: ScoutViewProps) {
  const data = useDraftStore((s) => s.data);
  const opponentTeamId = useDraftStore((s) => s.opponentTeamId);
  const variant = useDraftStore((s) => s.variant);
  const minComfort = useDraftStore((s) => s.minComfort);

  const [isSelfScout, setIsSelfScout] = useState<boolean>(defaultSelfScout);
  const [activeSection, setActiveSection] = useState<ScoutSectionTab>('all');
  const [sideFilter, setSideFilter] = useState<SideFilter>('all');
  const [bucketFilter, setBucketFilter] = useState<BucketFilter>('all');

  const scoutedTeamId = isSelfScout ? OUR_TEAM_ID : opponentTeamId;
  const referenceTeamId = isSelfScout ? opponentTeamId : OUR_TEAM_ID;

  const filterOptions = useMemo(
    () => selectScoutFilterOptions(data, scoutedTeamId),
    [data, scoutedTeamId],
  );

  // Scope manual overrides by scoutedTeamId + data source so switching opponent or toggling Self-scout resets cleanly to team defaults
  const scopeKey = `${data.source}:${scoutedTeamId}`;
  const [windowOverride, setWindowOverride] = useState<{
    readonly scope: string;
    readonly value: string;
  } | null>(null);
  const [eventOverride, setEventOverride] = useState<{
    readonly scope: string;
    readonly value: string;
  } | null>(null);

  const activePatchWindow =
    windowOverride?.scope === scopeKey
      ? windowOverride.value
      : filterOptions.defaultPatchWindow;

  const activeEvent =
    eventOverride?.scope === scopeKey
      ? eventOverride.value
      : filterOptions.defaultEvent;

  const filters: ScoutFilters = useMemo(
    () => ({
      teamId: scoutedTeamId,
      referenceTeamId,
      isSelfScout,
      patchWindow: activePatchWindow,
      event: activeEvent,
      side: sideFilter,
      bucket: bucketFilter,
      variant,
      minComfort,
    }),
    [
      scoutedTeamId,
      referenceTeamId,
      isSelfScout,
      activePatchWindow,
      activeEvent,
      sideFilter,
      bucketFilter,
      variant,
      minComfort,
    ],
  );

  const viewModel = useMemo(
    () => selectScoutViewModel(data, filters),
    [data, filters],
  );

  function handlePatchWindowChange(nextWindow: string): void {
    setWindowOverride({ scope: scopeKey, value: nextWindow });
    if (
      nextWindow !== 'all' &&
      activeEvent !== 'all' &&
      !patchWindowMatchesEvent(nextWindow, activeEvent)
    ) {
      // Align event filter when coach explicitly chooses a window from another year
      const matchingEvent = filterOptions.events.find((ev) =>
        patchWindowMatchesEvent(nextWindow, ev),
      );
      setEventOverride({ scope: scopeKey, value: matchingEvent ?? 'all' });
    }
  }

  function handleEventChange(nextEvent: string): void {
    setEventOverride({ scope: scopeKey, value: nextEvent });
    if (
      nextEvent !== 'all' &&
      activePatchWindow !== 'all' &&
      !patchWindowMatchesEvent(activePatchWindow, nextEvent)
    ) {
      const matchingWindow = filterOptions.patchWindows.find(
        (pw) => pw.teamGames > 0 && patchWindowMatchesEvent(pw.id, nextEvent),
      );
      setWindowOverride({ scope: scopeKey, value: matchingWindow?.id ?? 'all' });
    }
  }

  const overallWr =
    viewModel.teamTotalGames > 0
      ? viewModel.teamTotalWins / viewModel.teamTotalGames
      : 0;

  return (
    <div className={styles['page']} data-testid="scout-view" data-self-scout={isSelfScout ? 'true' : 'false'}>
      <header className={styles['headerCard']}>
        <div className={styles['headerTop']}>
          <div className={styles['titleBlock']}>
            <div className={styles['titleRow']}>
              <h1 className={styles['heading']} data-testid="scout-team-heading">
                {viewModel.teamName}
              </h1>
              <span
                className={`${styles['modeBadge']} ${isSelfScout ? styles['modeBadgeSelf'] : ''}`}
                data-testid="scout-mode-badge"
              >
                {isSelfScout ? 'Self-scout mode' : 'Opponent scout'}
              </span>
              <StatBadge
                n={viewModel.filteredGamesN}
                label="Filtered"
                forceLowSample={viewModel.filteredLowSample}
              />
            </div>

            <div className={styles['metaLine']}>
              <span>
                Overall record: {viewModel.teamTotalWins}W-{viewModel.teamTotalGames - viewModel.teamTotalWins}L (
                {formatPercent(overallWr, 1)}, n={viewModel.teamTotalGames})
              </span>
              {viewModel.latestPatch !== '' && <span>Latest patch: {viewModel.latestPatch}</span>}
              {viewModel.teamLeagues.length > 0 && (
                <span>Leagues: {viewModel.teamLeagues.join(', ')}</span>
              )}
              {bucketFilter !== 'all' && (
                <span>Game bucket: {formatGameBucket(bucketFilter)}</span>
              )}
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={isSelfScout}
            className={`${styles['selfToggleBtn']} ${isSelfScout ? styles['selfToggleBtnActive'] : ''}`}
            onClick={() => {
              setIsSelfScout((prev) => !prev);
            }}
            data-testid="self-scout-toggle"
          >
            <span
              className={`${styles['switchTrack']} ${isSelfScout ? styles['switchTrackActive'] : ''}`}
              aria-hidden="true"
            >
              <span className={styles['switchThumb']} />
            </span>
            <span>Self-scout: {OUR_TEAM_NAME}</span>
          </button>
        </div>

        <div className={styles['filterBar']} role="region" aria-label="Scout filters">
          <label className={styles['filterGroup']}>
            <span className={styles['filterLabel']}>Patch window</span>
            <select
              className={styles['select']}
              aria-label="Patch window filter"
              data-testid="filter-patch-window"
              value={activePatchWindow}
              onChange={(event) => {
                handlePatchWindowChange(event.target.value);
              }}
            >
              <option value="all">All patch windows</option>
              {filterOptions.patchWindows.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className={styles['filterGroup']}>
            <span className={styles['filterLabel']}>Event / League</span>
            <select
              className={styles['select']}
              aria-label="Event filter"
              data-testid="filter-event"
              value={activeEvent}
              onChange={(event) => {
                handleEventChange(event.target.value);
              }}
            >
              <option value="all">All events</option>
              {filterOptions.events.map((ev) => (
                <option key={ev} value={ev}>
                  {ev}
                </option>
              ))}
            </select>
          </label>

          <div className={styles['filterGroup']}>
            <span className={styles['filterLabel']}>Side</span>
            <div className={styles['segmented']} role="group" aria-label="Side filter">
              <button
                type="button"
                aria-pressed={sideFilter === 'all'}
                className={`${styles['segBtn']} ${sideFilter === 'all' ? styles['segBtnActive'] : ''}`}
                onClick={() => {
                  setSideFilter('all');
                }}
                data-testid="filter-side-all"
              >
                All
              </button>
              <button
                type="button"
                aria-pressed={sideFilter === 'blue'}
                className={`${styles['segBtn']} ${sideFilter === 'blue' ? styles['segBtnActive'] : ''}`}
                onClick={() => {
                  setSideFilter('blue');
                }}
                data-testid="filter-side-blue"
              >
                <SideBadge side="blue" compact label="Blue" />
              </button>
              <button
                type="button"
                aria-pressed={sideFilter === 'red'}
                className={`${styles['segBtn']} ${sideFilter === 'red' ? styles['segBtnActive'] : ''}`}
                onClick={() => {
                  setSideFilter('red');
                }}
                data-testid="filter-side-red"
              >
                <SideBadge side="red" compact label="Red" />
              </button>
            </div>
          </div>

          <div className={styles['filterGroup']}>
            <span className={styles['filterLabel']}>Game bucket</span>
            <div className={styles['segmented']} role="group" aria-label="Game bucket filter">
              {BUCKET_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={bucketFilter === opt.value}
                  className={`${styles['segBtn']} ${bucketFilter === opt.value ? styles['segBtnActive'] : ''}`}
                  onClick={() => {
                    if (isBucketFilter(opt.value)) {
                      setBucketFilter(opt.value);
                    }
                  }}
                  data-testid={`filter-bucket-${opt.value}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <JudgeSummaryCards
        summary={viewModel.judgeSummary}
        ddVersion={viewModel.ddVersion}
        teamName={viewModel.teamName}
      />

      <nav className={styles['sectionNav']} aria-label="Scout sections">
        {SECTION_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={activeSection === tab.id}
            className={`${styles['sectionTab']} ${activeSection === tab.id ? styles['sectionTabActive'] : ''}`}
            onClick={() => {
              setActiveSection(tab.id);
            }}
            data-testid={`scout-section-tab-${tab.id}`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {(activeSection === 'all' || activeSection === 'bans') && (
        <BanPatternsSection
          model={viewModel.banPatterns}
          sideFilter={sideFilter}
          ddVersion={viewModel.ddVersion}
          referenceTeamName={viewModel.referenceTeamName}
          isSelfScout={isSelfScout}
        />
      )}

      {(activeSection === 'all' || activeSection === 'first-pick') && (
        <FirstPickSection
          model={viewModel.firstPick}
          sideFilter={sideFilter}
          ddVersion={viewModel.ddVersion}
        />
      )}

      {(activeSection === 'all' || activeSection === 'pools') && (
        <PlayerPoolsSection
          model={viewModel.playerPools}
          ddVersion={viewModel.ddVersion}
        />
      )}

      {(activeSection === 'all' || activeSection === 'flex') && (
        <FlexPicksSection
          model={viewModel.flexPicks}
          teamName={viewModel.teamName}
          ddVersion={viewModel.ddVersion}
        />
      )}

      {(activeSection === 'all' || activeSection === 'fearless') && (
        <FearlessShiftSection
          model={viewModel.fearlessShift}
          teamName={viewModel.teamName}
          ddVersion={viewModel.ddVersion}
        />
      )}
    </div>
  );
}
