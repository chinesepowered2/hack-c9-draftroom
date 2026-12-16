import type {KeyboardEvent} from 'react';
import {OUR_TEAM_ID, OUR_TEAM_NAME} from '../core/data.ts';
import {NAV_ITEMS} from '../core/navigation.ts';
import type {AppView} from '../core/navigation.ts';
import type {FearlessVariant, SeriesFormat} from '../core/rules';
import {useDraftStore} from '../store/draftStore.ts';
import {SideBadge} from './SideBadge.tsx';
import styles from './ContextBar.module.css';

export interface ContextBarProps {
    readonly activeView: AppView;
    readonly onSelectView: (view: AppView) => void;
}

function isSeriesFormat(value: string): value is SeriesFormat {
    return value === 'bo1' || value === 'bo3' || value === 'bo5';
}

function isFearlessVariant(value: string): value is FearlessVariant {
    return value === 'none' || value === 'team' || value === 'global';
}

export function ContextBar({activeView, onSelectView}: ContextBarProps) {
    const data = useDraftStore((s) => s.data);
    const opponentTeamId = useDraftStore((s) => s.opponentTeamId);
    const ourSide = useDraftStore((s) => s.ourSide);
    const format = useDraftStore((s) => s.format);
    const variant = useDraftStore((s) => s.variant);
    const setOpponent = useDraftStore((s) => s.setOpponent);
    const setOurSide = useDraftStore((s) => s.setOurSide);
    const setFormat = useDraftStore((s) => s.setFormat);
    const setVariant = useDraftStore((s) => s.setVariant);

    const opponents = data.teams.filter((team) => team.id !== OUR_TEAM_ID);

    function handleTabKeyDown(event: KeyboardEvent<HTMLAnchorElement>, index: number): void {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') {
            return;
        }
        event.preventDefault();
        const delta = event.key === 'ArrowRight' ? 1 : -1;
        const nextIdx = (index + delta + NAV_ITEMS.length) % NAV_ITEMS.length;
        const target = NAV_ITEMS[nextIdx];
        if (target !== undefined) {
            onSelectView(target.id);
            const el = document.getElementById(`nav-tab-${target.id}`);
            el?.focus();
        }
    }

    return (
        <header className={styles['header']}>
            <div className={styles['topRow']}>
                <div className={styles['brandBlock']}>
                    <span className={styles['brandAccent']} aria-hidden="true"/>
                    <div className={styles['brandText']}>
                        <span className={styles['brandTitle']}>Draft Room</span>
                        <span className={styles['brandSub']}>Fearless Prep</span>
                    </div>
                </div>

                <div className={styles['controls']}>
                    <div className={styles['controlGroup']}>
                        <span className={styles['label']}>Our team</span>
                        <div className={styles['fixedTeam']}>
                            <span className={styles['teamStrong']}>{OUR_TEAM_NAME}</span>
                            <button
                                type="button"
                                className={styles['sideToggle']}
                                onClick={() => {
                                    setOurSide(ourSide === 'blue' ? 'red' : 'blue');
                                }}
                                title="Switch Cloud9 Kia side between Blue and Red"
                                aria-label={`Cloud9 Kia is on ${ourSide} side. Click to swap sides.`}
                            >
                                <SideBadge side={ourSide} compact/>
                            </button>
                        </div>
                    </div>

                    <label className={styles['controlGroup']}>
                        <span className={styles['label']}>Opponent</span>
                        <select
                            className={styles['select']}
                            aria-label="Opponent team"
                            value={opponentTeamId}
                            onChange={(event) => {
                                setOpponent(event.target.value);
                            }}
                        >
                            {opponents.map((team) => (
                                <option key={team.id} value={team.id}>
                                    {team.name}
                                </option>
                            ))}
                        </select>
                    </label>

                    <label className={styles['controlGroup']}>
                        <span className={styles['label']}>Format</span>
                        <select
                            className={styles['select']}
                            aria-label="Series format"
                            value={format}
                            onChange={(event) => {
                                if (isSeriesFormat(event.target.value)) {
                                    setFormat(event.target.value);
                                }
                            }}
                        >
                            <option value="bo1">Bo1</option>
                            <option value="bo3">Bo3</option>
                            <option value="bo5">Bo5</option>
                        </select>
                    </label>

                    <label className={styles['controlGroup']}>
                        <span className={styles['label']}>Fearless</span>
                        <select
                            className={styles['select']}
                            aria-label="Fearless variant"
                            value={format === 'bo1' ? 'none' : variant}
                            disabled={format === 'bo1'}
                            title={
                                format === 'bo1'
                                    ? 'Bo1 always uses Fearless variant None'
                                    : 'Select Fearless cross-game lockout rule'
                            }
                            onChange={(event) => {
                                if (isFearlessVariant(event.target.value)) {
                                    setVariant(event.target.value);
                                }
                            }}
                        >
                            <option value="global">Global (Hard)</option>
                            <option value="team">Team</option>
                            <option value="none">None</option>
                        </select>
                    </label>

                    {data.source === 'fixture' ? (
                        <span
                            className={styles['fixtureChip']}
                            data-testid="fixture-chip"
                            title={
                                data.diagnostics.length > 0
                                    ? `Using demo fixture data. Issues: ${data.diagnostics.map((d) => `${d.file}: ${d.reason}`).join('; ')}`
                                    : 'Pipeline exports under /data/ were not found; using built-in demo fixture.'
                            }
                        >
              demo fixture data
            </span>
                    ) : (
                        <span
                            className={`${styles['liveChip']} ${data.diagnostics.length > 0 ? styles['liveChipDegraded'] : ''}`}
                            data-testid="live-chip"
                            data-degraded={data.diagnostics.length > 0 ? 'true' : 'false'}
                            title={
                                data.diagnostics.length > 0
                                    ? `Live GRID data (degraded). Failed files: ${data.diagnostics.map((d) => `${d.file}: ${d.reason}`).join('; ')}`
                                    : `Live GRID data: ${data.manifest.coverage.games} games across ${data.manifest.coverage.series} series (${data.manifest.coverage.teams} teams, ${data.manifest.coverage.champions} champions)`
                            }
                        >
              <span className={styles['liveDot']} aria-hidden="true"/>
              LIVE GRID DATA
            </span>
                    )}
                </div>
            </div>

            <nav className={styles['nav']} aria-label="Primary views">
                <div className={styles['tabList']} role="tablist">
                    {NAV_ITEMS.map((item, idx) => {
                        const isActive = item.id === activeView;
                        return (
                            <a
                                key={item.id}
                                id={`nav-tab-${item.id}`}
                                href={item.hash}
                                role="tab"
                                aria-selected={isActive}
                                tabIndex={isActive ? 0 : -1}
                                className={`${styles['tab']} ${isActive ? styles['tabActive'] : ''}`}
                                onClick={(event) => {
                                    event.preventDefault();
                                    onSelectView(item.id);
                                }}
                                onKeyDown={(event) => {
                                    handleTabKeyDown(event, idx);
                                }}
                            >
                                {item.label}
                            </a>
                        );
                    })}
                </div>
            </nav>
        </header>
    );
}
