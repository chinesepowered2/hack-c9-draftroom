import {ChampionIcon} from '../../components/ChampionIcon.tsx';
import {SideBadge} from '../../components/SideBadge.tsx';
import type {ChampionRecord} from '../../core/data.ts';
import {PRO_ORDER, currentGame, currentStep} from '../../core/rules';
import type {DraftStep, Role, SeriesState} from '../../core/rules';
import styles from './BanStrips.module.css';

export interface BanStripsProps {
    readonly series: SeriesState;
    readonly championMap: ReadonlyMap<string, ChampionRecord>;
    readonly championRolesMap: ReadonlyMap<string, readonly Role[]>;
    readonly ddVersion: string;
}

const BAN_PHASE_1: readonly DraftStep[] = PRO_ORDER.filter((s) => s.phase === 'ban1');
const BAN_PHASE_2: readonly DraftStep[] = PRO_ORDER.filter((s) => s.phase === 'ban2');

export function BanStrips({series, championMap, championRolesMap, ddVersion}: BanStripsProps) {
    const game = currentGame(series);
    const activeStep = currentStep(series);

    function renderSlot(step: DraftStep) {
        const action = game.actions[step.index];
        const champ = action !== undefined ? championMap.get(action.championId) : undefined;
        const primaryRole =
            action !== undefined ? championRolesMap.get(action.championId)?.[0] : undefined;
        const isActive = activeStep?.index === step.index;
        const slotCode = `${step.side === 'blue' ? 'B' : 'R'}${step.slot}`;

        const slotClass = [
            styles['slot'],
            step.side === 'blue' ? styles['slotBlue'] : styles['slotRed'],
            isActive ? styles['slotActive'] : '',
            action !== undefined ? styles['slotFilled'] : '',
        ]
            .filter(Boolean)
            .join(' ');

        return (
            <div
                key={step.index}
                className={slotClass}
                data-testid={`ban-slot-${step.index}`}
                data-active={isActive ? 'true' : 'false'}
                aria-label={`Ban ${slotCode} (${step.side}): ${champ?.name ?? action?.championId ?? 'empty'}`}
            >
                <div className={styles['slotTop']}>
                    <SideBadge side={step.side} compact label={slotCode}/>
                    {isActive && <span className={styles['turnDot']}>NOW</span>}
                </div>
                {action !== undefined ? (
                    <div className={styles['slotBody']}>
                        <ChampionIcon
                            name={champ?.name ?? action.championId}
                            ddKey={champ?.ddKey ?? action.championId}
                            ddVersion={ddVersion}
                            {...(primaryRole !== undefined ? {primaryRole} : {})}
                            size="sm"
                            dimmed
                        />
                        <span className={styles['champName']}>{champ?.name ?? action.championId}</span>
                    </div>
                ) : (
                    <div className={styles['emptyBody']}>
                        <span className={styles['emptyText']}>{isActive ? 'Banning...' : 'Open'}</span>
                    </div>
                )}
            </div>
        );
    }

    return (
        <section className={styles['container']} aria-label="Ban phases">
            <div className={styles['phaseGroup']}>
                <div className={styles['phaseCaption']}>Ban Phase 1 (6 slots: B1 to R3)</div>
                <div className={styles['slotsPhase1']}>{BAN_PHASE_1.map(renderSlot)}</div>
            </div>

            <div className={styles['phaseGroup']}>
                <div className={styles['phaseCaption']}>Ban Phase 2 (4 slots: Red bans first)</div>
                <div className={styles['slotsPhase2']}>{BAN_PHASE_2.map(renderSlot)}</div>
            </div>
        </section>
    );
}
