import {useEffect, useMemo, useState} from 'react';
import {WinProbabilityBar} from '../../components/WinProbabilityBar.tsx';
import {OUR_TEAM_ID, getChampionRolesMap, getTeamPlayersComfort} from '../../core/data.ts';
import type {ChampionRecord} from '../../core/data.ts';
import {currentGame} from '../../core/rules';
import {useDraftStore} from '../../store/draftStore.ts';
import {BanStrips} from './BanStrips.tsx';
import {ChampionPicker} from './ChampionPicker.tsx';
import {PickColumn} from './PickColumn.tsx';
import {RecsPanel} from './RecsPanel.tsx';
import {RemainingPoolsPanel} from './RemainingPoolsPanel.tsx';
import {Replay} from './Replay.tsx';
import {formatReplayOptionLabel} from './replayState.ts';
import {SeriesStrip} from './SeriesStrip.tsx';
import {useWinModelBridge} from './winModelBridge.ts';
import styles from './DraftView.module.css';

function isEditableElement(element: Element | null): boolean {
    if (
        element instanceof HTMLInputElement ||
        element instanceof HTMLSelectElement ||
        element instanceof HTMLTextAreaElement
    ) {
        return true;
    }
    return element instanceof HTMLElement && element.isContentEditable;
}

function isFormControlFocused(eventTarget: EventTarget | null): boolean {
    if (eventTarget instanceof Element && isEditableElement(eventTarget)) {
        return true;
    }
    return isEditableElement(document.activeElement);
}

export function DraftView() {
    const data = useDraftStore((s) => s.data);
    const series = useDraftStore((s) => s.series);
    const ourSide = useDraftStore((s) => s.ourSide);
    const opponentTeamId = useDraftStore((s) => s.opponentTeamId);
    const minComfort = useDraftStore((s) => s.minComfort);
    const lastError = useDraftStore((s) => s.lastError);
    const draftChampion = useDraftStore((s) => s.draftChampion);
    const undoAction = useDraftStore((s) => s.undoAction);
    const redoAction = useDraftStore((s) => s.redoAction);
    const setMinComfort = useDraftStore((s) => s.setMinComfort);
    const clearError = useDraftStore((s) => s.clearError);

    const [replaySeriesId, setReplaySeriesId] = useState<string | null>(null);
    const activeReplaySeries =
        replaySeriesId !== null && data.demoSeries?.seriesId === replaySeriesId
            ? data.demoSeries
            : null;

    useEffect(() => {
        if (activeReplaySeries !== null) {
            return;
        }
        function handleKeyDown(event: KeyboardEvent): void {
            if (!(event.ctrlKey || event.metaKey) || event.altKey) {
                return;
            }
            const key = event.key.toLowerCase();
            if (key === 'z' && !event.shiftKey) {
                if (isFormControlFocused(event.target)) {
                    return;
                }
                event.preventDefault();
                undoAction();
            } else if ((key === 'z' && event.shiftKey) || key === 'y') {
                if (isFormControlFocused(event.target)) {
                    return;
                }
                event.preventDefault();
                redoAction();
            }
        }

        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [undoAction, redoAction, activeReplaySeries]);

    const championMap = useMemo(() => {
        const map = new Map<string, ChampionRecord>();
        for (const champ of data.champions) {
            map.set(champ.id, champ);
        }
        return map;
    }, [data.champions]);

    const championRolesMap = useMemo(() => getChampionRolesMap(data), [data]);

    const blueTeamId = ourSide === 'blue' ? OUR_TEAM_ID : opponentTeamId;
    const redTeamId = ourSide === 'red' ? OUR_TEAM_ID : opponentTeamId;

    const bluePlayers = useMemo(
        () => getTeamPlayersComfort(data, blueTeamId, 'blue'),
        [data, blueTeamId],
    );
    const redPlayers = useMemo(
        () => getTeamPlayersComfort(data, redTeamId, 'red'),
        [data, redTeamId],
    );
    const ourPlayers = ourSide === 'blue' ? bluePlayers : redPlayers;
    const opponentPlayers = ourSide === 'blue' ? redPlayers : bluePlayers;

    const activeGame = currentGame(series);
    const opponentTeamName = ourSide === 'blue' ? series.redTeam : series.blueTeam;
    const winInput = useMemo(
        () => ({
            series,
            data,
            blueTeamId,
            redTeamId,
            gameNumber: activeGame.gameNumber,
            firstSelection: activeGame.firstSelection,
            actions: activeGame.actions,
            championMap,
        }),
        [series, data, blueTeamId, redTeamId, activeGame, championMap],
    );
    const winBridge = useWinModelBridge(winInput);
    const winSnapshot = winBridge.snapshot;

    if (activeReplaySeries !== null) {
        return (
            <Replay
                data={data}
                demoSeries={activeReplaySeries}
                championMap={championMap}
                championRolesMap={championRolesMap}
                minComfort={minComfort}
                onExit={() => {
                    setReplaySeriesId(null);
                }}
            />
        );
    }

    return (
        <div className={styles['layout']}>
            <div className={styles['viewHeader']}>
                <div className={styles['viewHeaderTitle']}>
                    <span className={styles['modeTag']}>SANDBOX</span>
                    <span className={styles['viewSub']}>
                        Fearless Draft Simulator ({series.format.toUpperCase()}, {series.variant} lockouts)
                    </span>
                </div>

                {data.demoSeries !== null && (
                    <label className={styles['replayPicker']}>
                        <span className={styles['replayPickerLabel']}>Replay a real series</span>
                        <select
                            className={styles['replaySelect']}
                            aria-label="Replay a real series"
                            data-testid="replay-series-select"
                            value=""
                            onChange={(event) => {
                                if (event.target.value !== '') {
                                    setReplaySeriesId(event.target.value);
                                }
                            }}
                        >
                            <option value="">Select series...</option>
                            <option value={data.demoSeries.seriesId}>
                                {formatReplayOptionLabel(data.demoSeries)}
                            </option>
                        </select>
                    </label>
                )}
            </div>

            <SeriesStrip/>

            <WinProbabilityBar
                blueWinProb={winSnapshot.blueWinProb}
                blueTeamName={series.blueTeam}
                redTeamName={series.redTeam}
                ourSide={ourSide}
                bandLo={winSnapshot.bandLo}
                bandHi={winSnapshot.bandHi}
                lastDelta={winSnapshot.lastDelta}
                lastActionLabel={winSnapshot.lastActionLabel}
            />

            <BanStrips
                series={series}
                championMap={championMap}
                championRolesMap={championRolesMap}
                ddVersion={data.manifest.ddVersion}
            />

            <div className={styles['workspace']}>
                <div className={styles['sideStack']}>
                    <PickColumn
                        side="blue"
                        teamName={series.blueTeam}
                        series={series}
                        championMap={championMap}
                        championRolesMap={championRolesMap}
                        ddVersion={data.manifest.ddVersion}
                    />
                    {ourSide === 'blue' ? (
                        <RecsPanel
                            data={data}
                            series={series}
                            blueTeamId={blueTeamId}
                            redTeamId={redTeamId}
                            opponentTeamId={opponentTeamId}
                            opponentTeamName={opponentTeamName}
                            ourTeamId={OUR_TEAM_ID}
                            ourSide={ourSide}
                            teamName={series.blueTeam}
                            ourPlayers={ourPlayers}
                            opponentPlayers={opponentPlayers}
                            championMap={championMap}
                            predictFn={winBridge.predictFn}
                            matchups={winBridge.matchups}
                            minComfort={minComfort}
                            onChangeMinComfort={setMinComfort}
                            onApply={draftChampion}
                        />
                    ) : (
                        <RemainingPoolsPanel
                            side="blue"
                            teamName={series.blueTeam}
                            series={series}
                            players={bluePlayers}
                            championMap={championMap}
                            minComfort={minComfort}
                            onChangeMinComfort={setMinComfort}
                        />
                    )}
                </div>

                <ChampionPicker
                    data={data}
                    championRolesMap={championRolesMap}
                    series={series}
                    lastError={lastError}
                    onDraftChampion={draftChampion}
                    onClearError={clearError}
                />

                <div className={styles['sideStack']}>
                    <PickColumn
                        side="red"
                        teamName={series.redTeam}
                        series={series}
                        championMap={championMap}
                        championRolesMap={championRolesMap}
                        ddVersion={data.manifest.ddVersion}
                    />
                    {ourSide === 'red' ? (
                        <RecsPanel
                            data={data}
                            series={series}
                            blueTeamId={blueTeamId}
                            redTeamId={redTeamId}
                            opponentTeamId={opponentTeamId}
                            opponentTeamName={opponentTeamName}
                            ourTeamId={OUR_TEAM_ID}
                            ourSide={ourSide}
                            teamName={series.redTeam}
                            ourPlayers={ourPlayers}
                            opponentPlayers={opponentPlayers}
                            championMap={championMap}
                            predictFn={winBridge.predictFn}
                            matchups={winBridge.matchups}
                            minComfort={minComfort}
                            onChangeMinComfort={setMinComfort}
                            onApply={draftChampion}
                        />
                    ) : (
                        <RemainingPoolsPanel
                            side="red"
                            teamName={series.redTeam}
                            series={series}
                            players={redPlayers}
                            championMap={championMap}
                            minComfort={minComfort}
                            onChangeMinComfort={setMinComfort}
                        />
                    )}
                </div>
            </div>
        </div>
    );
}
