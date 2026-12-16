import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { ChampionRecord, DraftRoomData } from '../../core/data.ts';
import {
  STANDARD_WEIGHTS,
  WEIGHT_PRESETS,
  opponentMostLikely,
  recommendActions,
} from '../../core/recommend';
import type {
  EvidenceEntry,
  PredictFn,
  Recommendation,
  RecommendWeights,
} from '../../core/recommend';
import type { ActionKind, PlayerComfort, SeriesState, Side } from '../../core/rules';
import type { MatchupsDataset } from '../../core/winmodel';
import { MacroPanel } from '../../components/MacroPanel.tsx';
import { RemainingPoolsPanel } from './RemainingPoolsPanel.tsx';
import styles from './RecsPanel.module.css';

type PanelTab = 'recommendations' | 'pools' | 'macro';
type PresetId = 'standard' | 'denial-heavy' | 'comfort-first';

const TAB_ORDER: readonly PanelTab[] = ['recommendations', 'pools', 'macro'];

const STORAGE_KEY = 'draftroom.recs.weightsPreset';

const PRESET_OPTIONS: readonly { readonly id: PresetId; readonly label: string }[] = [
  { id: 'standard', label: 'Standard' },
  { id: 'denial-heavy', label: 'Denial-heavy' },
  { id: 'comfort-first', label: 'Comfort-first' },
];

const WEIGHT_FIELDS: readonly { readonly key: keyof RecommendWeights; readonly label: string }[] = [
  { key: 'opponentPriorityBan', label: 'Opponent priority ban' },
  { key: 'opponentPriorityPick', label: 'Opponent priority pick' },
  { key: 'comfortHitBan', label: 'Comfort hit ban' },
  { key: 'comfortHitPick', label: 'Comfort hit pick' },
  { key: 'denial', label: 'Denial' },
  { key: 'winDeltaPick', label: 'Win delta pick' },
  { key: 'counterRiskPick', label: 'Counter risk pick' },
  { key: 'ourComfortPick', label: 'Our comfort pick' },
  { key: 'flexBonusPick', label: 'Flex bonus pick' },
];

function isPresetId(value: string): value is PresetId {
  return value === 'standard' || value === 'denial-heavy' || value === 'comfort-first';
}

function readStoredPreset(): PresetId {
  if (typeof window === 'undefined') {
    return 'standard';
  }
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored !== null && isPresetId(stored)) {
      return stored;
    }
  } catch {
    return 'standard';
  }
  return 'standard';
}

function storePreset(preset: PresetId): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, preset);
  } catch {
    return;
  }
}

function focusableIn(container: HTMLElement | null): HTMLElement[] {
  if (container === null) {
    return [];
  }
  const candidates = container.querySelectorAll<HTMLElement>(
    'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
  );
  return Array.from(candidates).filter(
    (element) => !element.hasAttribute('disabled') && element.getAttribute('aria-hidden') !== 'true',
  );
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement
  ) {
    return true;
  }
  return target instanceof HTMLElement && target.isContentEditable;
}

function evidenceWeight(label: string, kind: ActionKind, weights: RecommendWeights): number {
  switch (label) {
    case 'Opponent priority':
      return kind === 'ban' ? weights.opponentPriorityBan : weights.opponentPriorityPick;
    case 'Comfort hit':
      return kind === 'ban' ? weights.comfortHitBan : weights.comfortHitPick;
    case 'Denial':
      return weights.denial;
    case 'Win delta':
      return weights.winDeltaPick;
    case 'Counter risk':
      return -weights.counterRiskPick;
    case 'Our comfort':
      return weights.ourComfortPick;
    case 'Flex bonus':
      return weights.flexBonusPick;
    default:
      return 0;
  }
}

function topEvidence(rec: Recommendation, weights: RecommendWeights): EvidenceEntry {
  const first = rec.evidence[0];
  if (first === undefined) {
    return {
      label: 'No evidence',
      value: 0,
      n: 0,
      detail: 'No components available',
      lowSample: true,
    };
  }
  let best = first;
  let bestContribution = evidenceWeight(first.label, rec.kind, weights) * first.value;
  for (const entry of rec.evidence) {
    const contribution = evidenceWeight(entry.label, rec.kind, weights) * entry.value;
    if (contribution > bestContribution) {
      best = entry;
      bestContribution = contribution;
    }
  }
  return best;
}

function scoreBarWidth(score: number, maxScore: number): number {
  if (maxScore <= 0 || score <= 0) {
    return 0;
  }
  return Math.min(100, Math.max(2, (score / maxScore) * 100));
}

function formatEvidenceDetail(entry: EvidenceEntry): string {
  if (entry.label !== 'Win delta') {
    return entry.detail;
  }
  const match = /^our win prob ([\d.]+)% vs ([\d.]+)% now, (\d+) reading\(s\)$/.exec(entry.detail);
  if (match === null) {
    return entry.detail;
  }
  const after = match[1];
  const before = match[2];
  const readings = match[3];
  if (after === undefined || before === undefined || readings === undefined) {
    return entry.detail;
  }
  return `our win probability before ${before}%, after ${after}% (${readings} reading(s))`;
}

function withTeamIds(
  series: SeriesState,
  blueTeamId: string,
  redTeamId: string,
): SeriesState {
  return {
    ...series,
    blueTeam: blueTeamId,
    redTeam: redTeamId,
    games: series.games.map((game) => {
      const gameBlueId = game.blueTeam === series.redTeam ? redTeamId : blueTeamId;
      const gameRedId = game.redTeam === series.blueTeam ? blueTeamId : redTeamId;
      return {
        ...game,
        blueTeam: gameBlueId,
        redTeam: gameRedId,
        actions: game.actions.map((action) => ({
          ...action,
          teamId: action.side === 'blue' ? gameBlueId : gameRedId,
        })),
      };
    }),
  };
}

export interface RecsPanelProps {
  readonly data: DraftRoomData;
  readonly series: SeriesState;
  readonly blueTeamId: string;
  readonly redTeamId: string;
  readonly opponentTeamId: string;
  readonly opponentTeamName: string;
  readonly ourTeamId: string;
  readonly ourSide: Side;
  readonly teamName: string;
  readonly ourPlayers: readonly PlayerComfort[];
  readonly opponentPlayers: readonly PlayerComfort[];
  readonly championMap: ReadonlyMap<string, ChampionRecord>;
  readonly predictFn: PredictFn | null;
  readonly matchups: MatchupsDataset | null;
  readonly minComfort: number;
  readonly onChangeMinComfort: (value: number) => void;
  readonly onApply: (championId: string) => void;
}

export function RecsPanel({
  data,
  series,
  blueTeamId,
  redTeamId,
  opponentTeamId,
  opponentTeamName,
  ourTeamId,
  ourSide,
  teamName,
  ourPlayers,
  opponentPlayers,
  championMap,
  predictFn,
  matchups,
  minComfort,
  onChangeMinComfort,
  onApply,
}: RecsPanelProps) {
  const [activeTab, setActiveTab] = useState<PanelTab>('recommendations');
  const [presetId, setPresetId] = useState<PresetId>(() => readStoredPreset());
  const [weightsOpen, setWeightsOpen] = useState(false);
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(() => new Set<string>());
  const applyButtonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tabRefs = useRef<Record<PanelTab, HTMLButtonElement | null>>({
    recommendations: null,
    pools: null,
    macro: null,
  });
  const weightsButtonRef = useRef<HTMLButtonElement | null>(null);
  const weightsPopoverRef = useRef<HTMLDivElement | null>(null);

  const weights = WEIGHT_PRESETS[presetId] ?? STANDARD_WEIGHTS;
  const recommendationState = useMemo(
    () => withTeamIds(series, blueTeamId, redTeamId),
    [series, blueTeamId, redTeamId],
  );
  const result = useMemo(
    () =>
      recommendActions({
        state: recommendationState,
        data,
        predictFn,
        ourTeamId,
        weights,
        matchups,
        ourPlayers,
        opponentPlayers,
      }),
    [
      recommendationState,
      data,
      predictFn,
      ourTeamId,
      weights,
      matchups,
      ourPlayers,
      opponentPlayers,
    ],
  );
  const recs = result.recommendations;
  const opponentLikely = useMemo(
    () =>
      result.isOurTurn ? [] : opponentMostLikely(recommendationState, data, ourTeamId),
    [result.isOurTurn, recommendationState, data, ourTeamId],
  );
  const likely = opponentLikely[0];
  const maxScore = recs.reduce((max, rec) => Math.max(max, rec.score), 0);

  useEffect(() => {
    if (!weightsOpen) {
      return;
    }
    const initialFocus = focusableIn(weightsPopoverRef.current)[0];
    initialFocus?.focus();
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        setWeightsOpen(false);
        weightsButtonRef.current?.focus();
        return;
      }
      if (event.key !== 'Tab') {
        return;
      }
      const container = weightsPopoverRef.current;
      if (container === null) {
        return;
      }
      const focusables = focusableIn(container);
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (first === undefined || last === undefined) {
        event.preventDefault();
        return;
      }
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || active === null || !container.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || active === null || !container.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [weightsOpen]);

  useEffect(() => {
    if (activeTab !== 'recommendations' || !result.isOurTurn || recs.length === 0) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
        return;
      }
      if (event.key.toLowerCase() !== 'r' || weightsOpen) {
        return;
      }
      if (isEditableTarget(event.target)) {
        return;
      }
      event.preventDefault();
      let currentIndex = -1;
      for (let i = 0; i < recs.length; i += 1) {
        if (applyButtonRefs.current[i] === document.activeElement) {
          currentIndex = i;
          break;
        }
      }
      const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % recs.length;
      applyButtonRefs.current[nextIndex]?.focus();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeTab, result.isOurTurn, recs, weightsOpen]);

  function handleTabKeyDown(
    event: ReactKeyboardEvent<HTMLButtonElement>,
    tab: PanelTab,
  ): void {
    const currentIndex = TAB_ORDER.indexOf(tab);
    let nextIndex = currentIndex;
    if (event.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % TAB_ORDER.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + TAB_ORDER.length) % TAB_ORDER.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = TAB_ORDER.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    const nextTab = TAB_ORDER[nextIndex];
    if (nextTab === undefined) {
      return;
    }
    setActiveTab(nextTab);
    tabRefs.current[nextTab]?.focus();
  }

  function toggleEvidence(championId: string): void {
    setExpandedIds((previous) => {
      const next = new Set(previous);
      if (next.has(championId)) {
        next.delete(championId);
      } else {
        next.add(championId);
      }
      return next;
    });
  }

  function choosePreset(next: PresetId): void {
    setPresetId(next);
    storePreset(next);
  }

  const headerLabel =
    result.stepIndex === null
      ? 'Draft complete'
      : result.isOurTurn
        ? `Your turn: ${result.kind === 'ban' ? 'ban' : 'pick'}`
        : 'Opponent turn';

  return (
    <section
      className={styles['panel']}
      aria-label={`${teamName} recommendations, pools and macro`}
      data-testid="recs-panel"
    >
      <div className={styles['tabs']} role="tablist" aria-label="Side panel tabs">
        <button
          type="button"
          role="tab"
          id="recs-tab-recommendations"
          ref={(node) => {
            tabRefs.current.recommendations = node;
          }}
          tabIndex={activeTab === 'recommendations' ? 0 : -1}
          aria-selected={activeTab === 'recommendations'}
          aria-controls="recs-panel-recommendations"
          className={`${styles['tab']} ${activeTab === 'recommendations' ? styles['tabActive'] : ''}`}
          data-testid="recs-tab-recommendations"
          onClick={() => {
            setActiveTab('recommendations');
          }}
          onKeyDown={(event) => {
            handleTabKeyDown(event, 'recommendations');
          }}
        >
          Recommendations
        </button>
        <button
          type="button"
          role="tab"
          id="recs-tab-pools"
          ref={(node) => {
            tabRefs.current.pools = node;
          }}
          tabIndex={activeTab === 'pools' ? 0 : -1}
          aria-selected={activeTab === 'pools'}
          aria-controls="recs-panel-pools"
          className={`${styles['tab']} ${activeTab === 'pools' ? styles['tabActive'] : ''}`}
          data-testid="recs-tab-pools"
          onClick={() => {
            setActiveTab('pools');
          }}
          onKeyDown={(event) => {
            handleTabKeyDown(event, 'pools');
          }}
        >
          Pools
        </button>
        <button
          type="button"
          role="tab"
          id="recs-tab-macro"
          ref={(node) => {
            tabRefs.current.macro = node;
          }}
          tabIndex={activeTab === 'macro' ? 0 : -1}
          aria-selected={activeTab === 'macro'}
          aria-controls="recs-panel-macro"
          className={`${styles['tab']} ${activeTab === 'macro' ? styles['tabActive'] : ''}`}
          data-testid="recs-tab-macro"
          onClick={() => {
            setActiveTab('macro');
          }}
          onKeyDown={(event) => {
            handleTabKeyDown(event, 'macro');
          }}
        >
          Macro
        </button>
      </div>

      <div
        role="tabpanel"
        id="recs-panel-recommendations"
        aria-labelledby="recs-tab-recommendations"
        className={styles['recsTab']}
        hidden={activeTab !== 'recommendations'}
        data-testid="recs-recommendations"
      >
        <div className={styles['headerRow']}>
          <span className={styles['turnLabel']}>{headerLabel}</span>
          <div className={styles['weightsWrap']}>
            <button
              type="button"
              ref={weightsButtonRef}
              className={styles['weightsButton']}
              aria-expanded={weightsOpen}
              aria-controls="recs-weights-popover"
              data-testid="recs-weights-button"
              onClick={() => {
                setWeightsOpen((open) => !open);
              }}
            >
              Weights
            </button>
            {weightsOpen && (
              <div
                id="recs-weights-popover"
                ref={weightsPopoverRef}
                className={styles['weightsPopover']}
                role="dialog"
                aria-modal="true"
                aria-label="Recommendation weights"
                data-testid="recs-weights-popover"
              >
                <div className={styles['presetRow']} role="group" aria-label="Weight presets">
                  {PRESET_OPTIONS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      className={`${styles['presetButton']} ${presetId === option.id ? styles['presetButtonActive'] : ''}`}
                      aria-pressed={presetId === option.id}
                      data-testid={`recs-preset-${option.id}`}
                      onClick={() => {
                        choosePreset(option.id);
                      }}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                <div className={styles['weightsHeading']}>Active weights (read-only)</div>
                <div className={styles['weightsList']} data-testid="recs-weights-values">
                  {WEIGHT_FIELDS.map((field) => (
                    <div key={field.key} className={styles['weightsRow']}>
                      <span>{field.label}</span>
                      <span>{weights[field.key].toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {result.stepIndex === null ? (
          <p className={styles['message']} data-testid="recs-complete">
            Draft complete. Finish the game or undo to continue.
          </p>
        ) : !result.isOurTurn ? (
          <div data-testid="opponent-thinking-wrap">
            {likely !== undefined ? (
              <>
                <p className={styles['opponentLine']} data-testid="opponent-thinking">
                  {`Opponent thinking: most likely ${likely.championName} (n=${likely.n})`}
                  {likely.lowSample && (
                    <span
                      className={styles['lowSampleBadge']}
                      title="Low sample: fewer than 5 observations"
                      data-testid="opponent-low-sample"
                    >
                      LOW SAMPLE
                    </span>
                  )}
                </p>
                <div className={styles['opponentDetail']}>{likely.detail}</div>
              </>
            ) : (
              <p className={styles['opponentLine']} data-testid="opponent-thinking">
                Opponent thinking: no clear favorite (n=0)
              </p>
            )}
          </div>
        ) : recs.length === 0 ? (
          <p className={styles['message']} data-testid="recs-empty">
            No legal recommendations available.
          </p>
        ) : (
          <>
            <div className={styles['hint']}>Press R to cycle, Enter applies</div>
            <ul className={styles['list']} data-testid="recs-list">
              {recs.map((rec, index) => {
                const top = topEvidence(rec, weights);
                const scoreText = rec.score.toFixed(2);
                const expanded = expandedIds.has(rec.championId);
                const evidenceId = `rec-evidence-${rec.championId}`;
                const barWidth = scoreBarWidth(rec.score, maxScore);
                return (
                  <li
                    key={rec.championId}
                    className={styles['item']}
                    data-testid={`rec-item-${index}`}
                  >
                    <div className={styles['itemTop']}>
                      <button
                        type="button"
                        ref={(node) => {
                          applyButtonRefs.current[index] = node;
                        }}
                        className={styles['applyButton']}
                        data-testid={`rec-apply-${index}`}
                        aria-label={`Apply ${rec.championName}: ${rec.kind}, score ${scoreText}. ${top.label}: ${top.detail}, n=${top.n}`}
                        disabled={!result.isOurTurn}
                        onClick={() => {
                          onApply(rec.championId);
                        }}
                      >
                        <span className={styles['rank']}>{index + 1}</span>
                        <span
                          className={styles['championName']}
                          data-testid={`rec-champion-${index}`}
                        >
                          {rec.championName}
                        </span>
                        <span className={styles['kind']}>{rec.kind}</span>
                        <span className={styles['score']} data-testid={`rec-score-${index}`}>
                          {scoreText}
                        </span>
                      </button>
                      <button
                        type="button"
                        className={styles['evidenceToggle']}
                        aria-expanded={expanded}
                        aria-controls={evidenceId}
                        aria-label={`${expanded ? 'Hide' : 'Show'} evidence for ${rec.championName}`}
                        data-testid={`rec-evidence-toggle-${index}`}
                        onClick={() => {
                          toggleEvidence(rec.championId);
                        }}
                      >
                        {expanded ? 'Hide' : 'Evidence'}
                      </button>
                    </div>

                    <div className={styles['scoreBarTrack']} aria-hidden="true">
                      <div
                        className={styles['scoreBarFill']}
                        style={{ width: `${barWidth}%` }}
                        data-testid={`rec-score-bar-${index}`}
                      />
                    </div>

                    <div className={styles['reason']} data-testid={`rec-reason-${index}`}>
                      <span className={styles['reasonLabel']}>{top.label}:</span>{' '}
                      <span>{formatEvidenceDetail(top)}</span>{' '}
                      <span className={styles['reasonN']}>n={top.n}</span>
                      {top.lowSample && (
                        <span
                          className={styles['lowSampleBadge']}
                          title="Low sample: fewer than 5 observations"
                          data-testid={`rec-reason-low-sample-${index}`}
                        >
                          LOW SAMPLE
                        </span>
                      )}
                    </div>

                    {expanded && (
                      <ul
                        id={evidenceId}
                        className={styles['evidenceList']}
                        data-testid={`rec-evidence-${index}`}
                      >
                        {rec.evidence.map((entry, rowIndex) => (
                          <li
                            key={`${entry.label}-${rowIndex}`}
                            className={styles['evidenceRow']}
                            data-testid={`rec-evidence-row-${index}-${rowIndex}`}
                            data-low-sample={entry.lowSample ? 'true' : 'false'}
                          >
                            <div className={styles['evidenceHead']}>
                              <span className={styles['evidenceLabel']}>{entry.label}</span>
                              <span className={styles['evidenceValue']}>
                                {entry.value.toFixed(2)}
                              </span>
                              <span className={styles['evidenceN']}>n={entry.n}</span>
                              {entry.lowSample && (
                                <span
                                  className={styles['lowSampleBadge']}
                                  title="Low sample: fewer than 5 observations"
                                >
                                  LOW SAMPLE
                                </span>
                              )}
                            </div>
                            <div className={styles['evidenceDetail']}>
                              {formatEvidenceDetail(entry)}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      <div
        role="tabpanel"
        id="recs-panel-pools"
        aria-labelledby="recs-tab-pools"
        className={styles['poolsTab']}
        hidden={activeTab !== 'pools'}
        data-testid="recs-pools"
      >
        <RemainingPoolsPanel
          side={ourSide}
          teamName={teamName}
          series={series}
          players={ourPlayers}
          championMap={championMap}
          minComfort={minComfort}
          onChangeMinComfort={onChangeMinComfort}
        />
      </div>

      <div
        role="tabpanel"
        id="recs-panel-macro"
        aria-labelledby="recs-tab-macro"
        className={styles['macroTab']}
        hidden={activeTab !== 'macro'}
        data-testid="recs-macro"
      >
        <MacroPanel
          data={data}
          opponentTeamId={opponentTeamId}
          opponentTeamName={opponentTeamName}
          series={series}
          championMap={championMap}
        />
      </div>
    </section>
  );
}
