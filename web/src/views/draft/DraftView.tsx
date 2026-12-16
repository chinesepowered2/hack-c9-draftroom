import {useEffect, useMemo} from 'react';
import {WinProbabilityBar} from '../../components/WinProbabilityBar.tsx';
import {OUR_TEAM_ID, getChampionRolesMap, getTeamPlayersComfort} from '../../core/data.ts';
import type {ChampionRecord} from '../../core/data.ts';
import {currentGame} from '../../core/rules';
import {useDraftStore} from '../../store/draftStore.ts';
import {BanStrips} from './BanStrips.tsx';
import {ChampionPicker} from './ChampionPicker.tsx';
import {PickColumn} from './PickColumn.tsx';
import {RemainingPoolsPanel} from './RemainingPoolsPanel.tsx';
import {SeriesStrip} from './SeriesStrip.tsx';
import styles from './DraftView.module.css';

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

    useEffect(() => {
        function handleKeyDown(event: KeyboardEvent): void {
            if (!(event.ctrlKey || event.metaKey) || event.altKey) {
                return;
            }
            const key = event.key.toLowerCase();
            if (key === 'z' && !event.shiftKey) {
                if (event.target instanceof HTMLInputElement && event.target.value !== '') {
                    return;
                }
                event.preventDefault();
                undoAction();
            } else if ((key === 'z' && event.shiftKey) || key === 'y') {
                if (event.target instanceof HTMLInputElement && event.target.value !== '') {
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
    }, [undoAction, redoAction]);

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

    const activeGame = currentGame(series);
    const lastAction = activeGame.actions[activeGame.actions.length - 1];
    const lastActionLabel =
        lastAction !== undefined
            ? (championMap.get(lastAction.championId)?.name ?? lastAction.championId)
            : null;

    return (
        <div className={styles['layout']}>
            <SeriesStrip/>

            <WinProbabilityBar
                blueWinProb={null}
                blueTeamName={series.blueTeam}
                redTeamName={series.redTeam}
                lastDelta={null}
                lastActionLabel={lastActionLabel}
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
                    <RemainingPoolsPanel
                        side="blue"
                        teamName={series.blueTeam}
                        series={series}
                        players={bluePlayers}
                        championMap={championMap}
                        minComfort={minComfort}
                        onChangeMinComfort={setMinComfort}
                    />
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
                    <RemainingPoolsPanel
                        side="red"
                        teamName={series.redTeam}
                        series={series}
                        players={redPlayers}
                        championMap={championMap}
                        minComfort={minComfort}
                    />
                </div>
            </div>
        </div>
    );
}
