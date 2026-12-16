import {ChampionIcon} from '../../components/ChampionIcon.tsx';
import {SideBadge} from '../../components/SideBadge.tsx';
import type {ChampionRecord} from '../../core/data.ts';
import {
    ROLE_LABELS,
    currentGame,
    currentStep,
    draftOrderFor,
} from '../../core/rules';
import type {Role, SeriesState, Side} from '../../core/rules';
import styles from './PickColumn.module.css';

export interface PickColumnProps {
    readonly side: Side;
    readonly teamName: string;
    readonly series: SeriesState;
    readonly championMap: ReadonlyMap<string, ChampionRecord>;
    readonly championRolesMap: ReadonlyMap<string, readonly Role[]>;
    readonly ddVersion: string;
}

export function PickColumn({
                               side,
                               teamName,
                               series,
                               championMap,
                               championRolesMap,
                               ddVersion,
                           }: PickColumnProps) {
    const game = currentGame(series);
    const activeStep = currentStep(series);
    const pickSteps = draftOrderFor(game.firstSelection).filter(
        (s) => s.kind === 'pick' && s.side === side,
    );

    return (
        <section
            className={`${styles['column']} ${side === 'blue' ? styles['columnBlue'] : styles['columnRed']}`}
            aria-label={`${teamName} (${side} side) picks`}
            data-testid={`pick-column-${side}`}
        >
            <div className={styles['header']}>
                <SideBadge side={side}/>
                <h2 className={styles['teamName']}>{teamName}</h2>
            </div>

            <ol className={styles['rows']}>
                {pickSteps.map((step) => {
                    const action = game.actions[step.index];
                    const champ = action !== undefined ? championMap.get(action.championId) : undefined;
                    const primaryRole =
                        action !== undefined ? championRolesMap.get(action.championId)?.[0] : undefined;
                    const isActive = activeStep?.index === step.index;
                    const slotCode = `${side === 'blue' ? 'B' : 'R'}${step.slot}`;

                    const rowClass = [
                        styles['row'],
                        isActive ? styles['rowActive'] : '',
                        action !== undefined ? styles['rowFilled'] : '',
                    ]
                        .filter(Boolean)
                        .join(' ');

                    return (
                        <li
                            key={step.index}
                            className={rowClass}
                            data-testid={`pick-slot-${side}-${step.slot}`}
                            data-active={isActive ? 'true' : 'false'}
                        >
                            <div className={styles['roleBadge']}>
                                {action !== undefined ? (
                                    <>
                                        <span className={styles['roleText']}>
                                            {primaryRole !== undefined ? ROLE_LABELS[primaryRole] : '?'}
                                        </span>
                                        <span className={styles['slotCode']}>{slotCode}</span>
                                    </>
                                ) : (
                                    <span className={styles['roleText']}>{slotCode}</span>
                                )}
                            </div>

                            {action !== undefined ? (
                                <div className={styles['champInfo']}>
                                    <ChampionIcon
                                        name={champ?.name ?? action.championId}
                                        ddKey={champ?.ddKey ?? action.championId}
                                        ddVersion={ddVersion}
                                        {...(primaryRole !== undefined ? {primaryRole} : {})}
                                        size="md"
                                    />
                                    <div className={styles['champMeta']}>
                                        <span className={styles['champName']}>{champ?.name ?? action.championId}</span>
                                        {champ !== undefined && (
                                            <span className={styles['champTags']}>{champ.tags.join(' / ')}</span>
                                        )}
                                    </div>
                                </div>
                            ) : (
                                <div className={styles['emptySlot']}>
                                    {isActive ? (
                                        <div className={styles['activePrompt']}>
                                            <SideBadge side={side} compact/>
                                            <span className={styles['pickingNow']}>Picking {slotCode}</span>
                                        </div>
                                    ) : (
                                        <span className={styles['waitingText']}>Waiting for {slotCode}</span>
                                    )}
                                </div>
                            )}
                        </li>
                    );
                })}
            </ol>
        </section>
    );
}
