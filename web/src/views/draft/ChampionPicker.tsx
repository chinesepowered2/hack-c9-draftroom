import {useEffect, useRef, useState} from 'react';
import type {KeyboardEvent} from 'react';
import {ChampionIcon} from '../../components/ChampionIcon.tsx';
import {SideBadge} from '../../components/SideBadge.tsx';
import type {ChampionRecord, DraftRoomData} from '../../core/data.ts';
import {
    ROLE_LABELS,
    ROLE_ORDER,
    currentGame,
    currentStep,
    lockoutReason,
} from '../../core/rules';
import type {DraftAction, Role, SeriesState} from '../../core/rules';
import {getTeamShortName} from '../../store/draftStore.ts';
import styles from './ChampionPicker.module.css';

export interface ChampionPickerProps {
    readonly data: DraftRoomData;
    readonly championRolesMap: ReadonlyMap<string, readonly Role[]>;
    readonly series: SeriesState;
    readonly lastError: string | null;
    readonly onDraftChampion: (championId: string) => void;
    readonly onClearError: () => void;
}

type RoleFilter = 'all' | Role;

const PHASE_CAPTIONS: Readonly<Record<string, string>> = {
    ban1: 'Ban Phase 1',
    pick1: 'Pick Phase 1',
    ban2: 'Ban Phase 2',
    pick2: 'Pick Phase 2',
};

function championOptionId(championId: string): string {
    return `champ-option-${championId}`;
}

export function ChampionPicker({
                                   data,
                                   championRolesMap,
                                   series,
                                   lastError,
                                   onDraftChampion,
                                   onClearError,
                               }: ChampionPickerProps) {
    const [query, setQuery] = useState('');
    const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
    const [highlightIndex, setHighlightIndex] = useState(0);
    const searchInputRef = useRef<HTMLInputElement | null>(null);
    const tileRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

    const game = currentGame(series);
    const step = currentStep(series);

    const usedInGameMap = new Map<string, DraftAction>();
    for (const action of game.actions) {
        usedInGameMap.set(action.championId, action);
    }

    const normalizedQuery = query.trim().toLowerCase();

    const filteredChampions = data.champions.filter((champ) => {
        const roles = championRolesMap.get(champ.id) ?? [];
        if (roleFilter !== 'all' && !roles.includes(roleFilter)) {
            return false;
        }
        if (normalizedQuery === '') {
            return true;
        }
        const haystack = [
            champ.name,
            champ.ddKey,
            champ.id,
            ...roles.map((r) => ROLE_LABELS[r]),
            ...champ.tags,
        ]
            .join(' ')
            .toLowerCase();
        return haystack.includes(normalizedQuery);
    });

    interface EnrichedChampion {
        readonly champion: ChampionRecord;
        readonly usedAction: DraftAction | undefined;
        readonly lockoutTag: string | null;
        readonly isLegal: boolean;
    }

    const enriched: readonly EnrichedChampion[] = filteredChampions.map((champion) => {
        const usedAction = usedInGameMap.get(champion.id);
        const lockout = lockoutReason(series, champion.id);
        const lockoutTag =
            lockout !== null
                ? `Played G${lockout.gameNumber} by ${getTeamShortName(data, lockout.teamName)}`
                : null;
        const isLegal = step !== null && usedAction === undefined && lockout === null;
        return {champion, usedAction, lockoutTag, isLegal};
    });

    const legalEntries = enriched.filter((entry) => entry.isLegal);
    const effectiveHighlightIdx =
        legalEntries.length === 0 ? -1 : Math.min(highlightIndex, legalEntries.length - 1);
    const highlightedChampionId =
        effectiveHighlightIdx >= 0 ? (legalEntries[effectiveHighlightIdx]?.champion.id ?? null) : null;

    useEffect(() => {
        if (highlightedChampionId === null) {
            return;
        }
        const tile = tileRefs.current.get(highlightedChampionId);
        if (tile !== undefined && typeof tile.scrollIntoView === 'function') {
            tile.scrollIntoView({block: 'nearest'});
        }
    }, [highlightedChampionId]);

    function commitChampion(championId: string): void {
        onDraftChampion(championId);
        setQuery('');
        setHighlightIndex(0);
        searchInputRef.current?.focus();
    }

    function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
        if (event.key === 'Escape') {
            if (query !== '') {
                event.preventDefault();
                setQuery('');
                setHighlightIndex(0);
            }
            return;
        }
        if (legalEntries.length === 0) {
            return;
        }
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            setHighlightIndex((prev) => {
                const clamped = Math.min(prev, legalEntries.length - 1);
                return (clamped + 1) % legalEntries.length;
            });
            return;
        }
        if (event.key === 'ArrowUp') {
            event.preventDefault();
            setHighlightIndex((prev) => {
                const clamped = Math.min(prev, legalEntries.length - 1);
                return (clamped - 1 + legalEntries.length) % legalEntries.length;
            });
            return;
        }
        if (event.key === 'Enter' && highlightedChampionId !== null) {
            event.preventDefault();
            commitChampion(highlightedChampionId);
        }
    }

    return (
        <section className={styles['picker']} aria-label="Champion picker">
            <div className={styles['turnBanner']} data-testid="turn-banner">
                {step !== null ? (
                    <>
                        <div className={styles['turnLeft']}>
                            <SideBadge side={step.side}/>
                            <span className={styles['turnAction']}>
                {step.side === 'blue' ? series.blueTeam : series.redTeam}:{' '}
                                <strong>
                  {step.kind === 'ban' ? `BAN ${step.slot}` : `PICK ${step.slot}`}
                </strong>
              </span>
                        </div>
                        <div className={styles['turnMeta']}>
                            <span>{PHASE_CAPTIONS[step.phase] ?? step.phase}</span>
                            <span className={styles['turnCounter']}>
                Game {game.gameNumber} | Action {step.index + 1}/20
              </span>
                        </div>
                    </>
                ) : series.seriesWinner !== null ? (
                    <div className={styles['turnComplete']}>
                        Series complete. Use Undo or Reset series to simulate another line.
                    </div>
                ) : (
                    <div className={styles['turnComplete']}>
                        Game {game.gameNumber} draft complete (20/20). Select Blue wins or Red wins above to
                        lock out Fearless picks and start the next game.
                    </div>
                )}
            </div>

            {lastError !== null && (
                <div className={styles['errorBanner']} role="alert">
                    <span>{lastError}</span>
                    <button type="button" className={styles['dismissBtn']} onClick={onClearError}>
                        Dismiss
                    </button>
                </div>
            )}

            <div className={styles['toolbar']}>
                <div className={styles['searchWrap']}>
                    <label htmlFor="champion-search-input" className="sr-only">
                        Search champions
                    </label>
                    <input
                        ref={searchInputRef}
                        id="champion-search-input"
                        type="search"
                        role="searchbox"
                        className={styles['searchInput']}
                        placeholder="Type champion name, arrows + Enter to draft..."
                        value={query}
                        data-testid="champion-search"
                        aria-label="Search champions"
                        aria-controls="champion-grid-list"
                        aria-activedescendant={
                            highlightedChampionId !== null
                                ? championOptionId(highlightedChampionId)
                                : undefined
                        }
                        onChange={(event) => {
                            setQuery(event.target.value);
                            setHighlightIndex(0);
                        }}
                        onKeyDown={handleSearchKeyDown}
                    />
                    <span className={styles['legalCount']} data-testid="legal-count">
            {legalEntries.length} legal
          </span>
                </div>

                <div className={styles['roleFilters']} role="group" aria-label="Filter by role">
                    <button
                        type="button"
                        className={`${styles['roleChip']} ${roleFilter === 'all' ? styles['roleChipActive'] : ''}`}
                        aria-pressed={roleFilter === 'all'}
                        onClick={() => {
                            setRoleFilter('all');
                            setHighlightIndex(0);
                        }}
                    >
                        All
                    </button>
                    {ROLE_ORDER.map((role) => (
                        <button
                            key={role}
                            type="button"
                            className={`${styles['roleChip']} ${roleFilter === role ? styles['roleChipActive'] : ''}`}
                            aria-pressed={roleFilter === role}
                            onClick={() => {
                                setRoleFilter(role);
                                setHighlightIndex(0);
                            }}
                        >
                            {ROLE_LABELS[role]}
                        </button>
                    ))}
                </div>
            </div>

            <ul
                id="champion-grid-list"
                className={styles['grid']}
                aria-label="Champions"
                data-testid="champion-grid"
            >
                {enriched.map(({champion, usedAction, lockoutTag, isLegal}) => {
                    const isHighlighted = isLegal && champion.id === highlightedChampionId;
                    const tileClass = [
                        styles['tile'],
                        !isLegal ? styles['tileDisabled'] : '',
                        lockoutTag !== null ? styles['tileLocked'] : '',
                        usedAction !== undefined ? styles['tileUsed'] : '',
                        isHighlighted ? styles['tileHighlighted'] : '',
                    ]
                        .filter(Boolean)
                        .join(' ');

                    const usedTag =
                        usedAction !== undefined
                            ? usedAction.kind === 'ban'
                                ? `BAN ${usedAction.side === 'blue' ? 'B' : 'R'}`
                                : `PICK ${usedAction.side === 'blue' ? 'B' : 'R'}`
                            : null;
                    const statusTag = lockoutTag ?? usedTag;

                    const roles = championRolesMap.get(champion.id) ?? [];
                    const primaryRole = roles[0];
                    const tileKey = champion.ddKey !== '' ? champion.ddKey : champion.id;

                    return (
                        <li key={champion.id} className={styles['gridItem']}>
                            <button
                                type="button"
                                id={championOptionId(champion.id)}
                                ref={(node) => {
                                    if (node === null) {
                                        tileRefs.current.delete(champion.id);
                                    } else {
                                        tileRefs.current.set(champion.id, node);
                                    }
                                }}
                                className={tileClass}
                                aria-disabled={!isLegal}
                                data-testid={`champ-tile-${tileKey}`}
                                data-champ-id={champion.id}
                                data-champ-key={champion.ddKey}
                                data-locked-out={lockoutTag !== null ? 'true' : 'false'}
                                data-used-in-game={usedAction !== undefined ? 'true' : 'false'}
                                data-highlighted={isHighlighted ? 'true' : 'false'}
                                aria-label={
                                    lockoutTag !== null
                                        ? `${champion.name}, locked out ${lockoutTag}`
                                        : usedAction !== undefined
                                            ? `${champion.name}, ${usedAction.kind} in current game`
                                            : champion.name
                                }
                                onClick={() => {
                                    if (isLegal) {
                                        commitChampion(champion.id);
                                    }
                                }}
                            >
                            <ChampionIcon
                                name={champion.name}
                                ddKey={champion.ddKey}
                                ddVersion={data.manifest.ddVersion}
                                {...(primaryRole !== undefined ? {primaryRole} : {})}
                                size="lg"
                                dimmed={!isLegal}
                            />
                            <span className={styles['tileName']}>{champion.name}</span>
                            <span className={styles['tileRoles']}>
                {roles.map((r) => ROLE_LABELS[r]).join('/')}
              </span>
                            {statusTag !== null && (
                                <span
                                    className={`${styles['statusPill']} ${
                                        lockoutTag !== null ? styles['statusLocked'] : styles['statusUsed']
                                    }`}
                                    data-testid={
                                        lockoutTag !== null ? `lockout-tag-${tileKey}` : `used-tag-${tileKey}`
                                    }
                                >
                  {statusTag}
                </span>
                            )}
                            </button>
                        </li>
                    );
                })}
            </ul>

            {enriched.length === 0 && (
                <div className={styles['emptyState']}>
                    No champions match &ldquo;{query}&rdquo; in this role filter.
                </div>
            )}
        </section>
    );
}
