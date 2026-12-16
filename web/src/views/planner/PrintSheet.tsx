import { getTeamPlayersComfort } from '../../core/data.ts';
import type { ChampionRecord, DraftRoomData } from '../../core/data.ts';
import { nodeEngineState, poolsProjection } from '../../core/planner';
import type { PlanNode, PlanOutcome, SeriesPlan } from '../../core/planner';
import {
  ROLE_LABELS,
  currentGame,
  draftOrderFor,
  lockoutReason,
  seriesScore,
} from '../../core/rules';
import type { Role } from '../../core/rules';
import type { PathEntry } from './helpers.ts';
import { formatFormatLabel, formatSideLabel, teamNamesById } from './helpers.ts';
import styles from './PrintSheet.module.css';

export interface PrintSheetProps {
  readonly plan: SeriesPlan | null;
  readonly entries: readonly PathEntry[];
  readonly data: DraftRoomData;
  readonly championMap: ReadonlyMap<string, ChampionRecord>;
  readonly championRolesMap: ReadonlyMap<string, readonly Role[]>;
  readonly minComfort?: number;
}

interface PrintSection {
  readonly node: PlanNode;
  readonly outcomes: readonly PlanOutcome[];
}

function variantLabel(variant: SeriesPlan['variant']): string {
  if (variant === 'global') {
    return 'Global (hard fearless)';
  }
  if (variant === 'team') {
    return 'Team fearless';
  }
  return 'No fearless lockout';
}

function collectSections(node: PlanNode, outcomes: readonly PlanOutcome[]): readonly PrintSection[] {
  const sections: PrintSection[] = [{ node, outcomes }];
  if (node.children.win !== undefined) {
    sections.push(...collectSections(node.children.win, [...outcomes, 'win']));
  }
  if (node.children.lose !== undefined) {
    sections.push(...collectSections(node.children.lose, [...outcomes, 'lose']));
  }
  return sections;
}

export function PrintSheet({
  plan,
  data,
  championMap,
  championRolesMap,
  minComfort = 3,
}: PrintSheetProps) {
  if (plan === null) {
    return <div className={styles['printSheet']} data-testid="print-sheet" />;
  }

  const namesById = teamNamesById(plan);
  const patchWindows = data.manifest.patchWindows.map((window) => window.id).join(', ');
  const sections = collectSections(plan.root, []);

  return (
    <div className={styles['printSheet']} data-testid="print-sheet">
      <header className={styles['printHeader']}>
        <h1 className={styles['printTitle']}>{plan.name}</h1>
        <p className={styles['printTeams']}>
          {plan.teams.ourTeam.name} vs {plan.teams.opponentTeam.name}
        </p>
        <p className={styles['printMeta']}>
          Format: {formatFormatLabel(plan.format)} | Fearless: {variantLabel(plan.variant)} |
          Patch window: {patchWindows === '' ? 'n/a' : patchWindows}
        </p>
      </header>

      {sections.map((section) => {
        const node = section.node;
        const state = nodeEngineState(node);
        const game = currentGame(state);
        const steps = draftOrderFor(node.firstSelection);
        const actionByIndex = new Map(game.actions.map((action) => [action.index, action]));
        const players = getTeamPlayersComfort(data, plan.teams.ourTeam.id, node.ourSide);
        const playerById = new Map(players.map((player) => [player.playerId, player]));
        const projection = poolsProjection(node, { players }, minComfort);
        const outcome = section.outcomes.length > 0 ? (section.outcomes[section.outcomes.length - 1] ?? null) : null;
        const outcomeLabel =
          outcome === 'win'
            ? 'After a win'
            : outcome === 'lose'
              ? 'After a loss'
              : 'Series opener';
        const pathLabel = section.outcomes
          .map((pathOutcome) => (pathOutcome === 'win' ? 'W' : 'L'))
          .join(', ');
        const gameTitle =
          pathLabel === '' ? `Game ${node.gameNumber}` : `Game ${node.gameNumber} (${pathLabel})`;
        const score = seriesScore(state);
        const blueTeamName = namesById.get(state.blueTeam) ?? state.blueTeam;
        const redTeamName = namesById.get(state.redTeam) ?? state.redTeam;
        const unavailable: {
          championId: string;
          name: string;
          gameNumber: number;
          teamName: string;
        }[] = [];
        for (const championId of state.championPool) {
          const reason = lockoutReason(state, championId, node.ourSide);
          if (reason !== null) {
            unavailable.push({
              championId,
              name: championMap.get(championId)?.name ?? championId,
              gameNumber: reason.gameNumber,
              teamName: namesById.get(reason.teamName) ?? reason.teamName,
            });
          }
        }
        unavailable.sort(
          (a, b) => a.gameNumber - b.gameNumber || a.name.localeCompare(b.name),
        );

        return (
          <article
            key={node.id}
            className={styles['printGame']}
            data-testid={`print-game-${node.gameNumber}`}
          >
            <div className={styles['gameHeader']}>
              <h2 className={styles['gameTitle']}>{gameTitle}</h2>
              <div className={styles['gameHeaderMeta']}>
                <span className={styles['gameScore']}>
                  Series score: {blueTeamName} {score.blue} - {score.red} {redTeamName}
                </span>
                <span className={styles['gameOutcome']}>{outcomeLabel}</span>
              </div>
            </div>
            <p className={styles['gameMeta']}>
              Our side: {formatSideLabel(node.ourSide)} | First selection:{' '}
              {formatSideLabel(node.firstSelection)} | Actions drafted: {game.actions.length}/20
            </p>

            <ol className={styles['printActions']}>
              {steps.map((step) => {
                const action = actionByIndex.get(step.index);
                const teamId =
                  step.side === 'blue'
                    ? (game.blueTeam ?? state.blueTeam)
                    : (game.redTeam ?? state.redTeam);
                const teamName = namesById.get(teamId) ?? teamId;
                const champion =
                  action !== undefined ? championMap.get(action.championId) : undefined;
                const roles =
                  action !== undefined ? (championRolesMap.get(action.championId) ?? []) : [];
                const championLabel =
                  action !== undefined
                    ? (champion?.name ?? action.championId)
                    : 'Open';

                return (
                  <li
                    key={step.index}
                    className={styles['printAction']}
                    data-testid={`print-action-${node.gameNumber}-${step.index}`}
                    data-kind={step.kind}
                  >
                    <span className={styles['printActionIndex']}>{step.index + 1}</span>
                    <span className={styles['printActionKind']}>
                      {step.kind === 'ban' ? `Ban ${step.slot}` : `Pick ${step.slot}`}
                    </span>
                    <span>
                      {step.side === 'blue' ? 'Blue' : 'Red'} - {teamName}
                    </span>
                    <span className={styles['printActionChampion']}>{championLabel}</span>
                    <span className={styles['printActionRoles']}>
                      {roles.map((role) => ROLE_LABELS[role]).join('/')}
                    </span>
                  </li>
                );
              })}
            </ol>

            <section
              className={styles['printSection']}
              data-testid={`print-unavailable-${node.gameNumber}`}
            >
              <h3 className={styles['printSectionTitle']}>Unavailable (Fearless)</h3>
              {unavailable.length === 0 ? (
                <p className={styles['printNotes']}>
                  {node.gameNumber === 1 ? 'None yet' : 'None'}
                </p>
              ) : (
                <p className={styles['printUnavailable']}>
                  {unavailable.map((item, index) => (
                    <span key={item.championId}>
                      {index > 0 ? ', ' : ''}
                      {item.name} (G{item.gameNumber}, {item.teamName})
                    </span>
                  ))}
                </p>
              )}
            </section>

            <section className={styles['printSection']}>
              <h3 className={styles['printSectionTitle']}>Notes</h3>
              <p className={styles['printNotes']}>
                {node.notes.trim() !== '' ? node.notes : 'No notes.'}
              </p>
            </section>

            <section className={styles['printSection']}>
              <h3 className={styles['printSectionTitle']}>
                Pool warnings (warn below {minComfort} remaining comfort picks)
              </h3>
              {projection.warnings.length === 0 ? (
                <p className={styles['printNotes']}>No pool warnings.</p>
              ) : (
                <ul className={styles['printWarnings']}>
                  {projection.warnings.map((warning) => {
                    const comfort = playerById.get(warning.playerId);
                    const sampleGames = comfort?.games;
                    const patchWindow =
                      comfort?.patchWindow !== undefined && comfort.patchWindow !== ''
                        ? comfort.patchWindow
                        : 'n/a';
                    const sampleLabel =
                      sampleGames !== undefined ? `n=${sampleGames} games` : 'n/a';
                    return (
                      <li key={warning.playerId}>
                        {warning.name} ({ROLE_LABELS[warning.role]}): {warning.remainingCount}{' '}
                        remaining, below {warning.minComfort} ({sampleLabel}, {patchWindow})
                        {sampleGames !== undefined && sampleGames < 5 && (
                          <>
                            {' '}
                            <span className={styles['lowSampleTag']}>LOW SAMPLE</span>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </article>
        );
      })}
    </div>
  );
}
