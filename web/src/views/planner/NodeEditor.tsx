import { ChampionIcon } from '../../components/ChampionIcon.tsx';
import { SideBadge } from '../../components/SideBadge.tsx';
import { getTeamPlayersComfort } from '../../core/data.ts';
import type { ChampionRecord, DraftRoomData } from '../../core/data.ts';
import { nodeEngineState } from '../../core/planner';
import type { PlanNode, PlanOutcome, SeriesPlan } from '../../core/planner';
import {
  ROLE_LABELS,
  SERIES_LIMITS,
  currentGame,
  draftOrderFor,
  seriesScore,
} from '../../core/rules';
import type { Role, Side } from '../../core/rules';
import { ChampionPicker } from '../draft/ChampionPicker.tsx';
import { PoolsProjectionTable } from './PoolsProjectionTable.tsx';
import { mapSeriesTeamNames, teamNamesById } from './helpers.ts';
import styles from './NodeEditor.module.css';

export interface NodeEditorProps {
  readonly plan: SeriesPlan;
  readonly node: PlanNode;
  readonly data: DraftRoomData;
  readonly championMap: ReadonlyMap<string, ChampionRecord>;
  readonly championRolesMap: ReadonlyMap<string, readonly Role[]>;
  readonly pickerOpen: boolean;
  readonly pickerError: string | null;
  readonly onOpenPicker: () => void;
  readonly onClosePicker: () => void;
  readonly onDraftChampion: (championId: string) => void;
  readonly onClearPickerError: () => void;
  readonly onUndo: () => void;
  readonly onSetupChange: (ourSide: Side, firstSelection: Side) => void;
  readonly onNotesChange: (notes: string) => void;
  readonly onBranch: (outcome: PlanOutcome) => void;
  readonly onOpenBranch: (childId: string) => void;
  readonly onDeleteBranch: (outcome: PlanOutcome) => void;
}

function parseSide(value: string): Side {
  return value === 'red' ? 'red' : 'blue';
}

export function NodeEditor({
  plan,
  node,
  data,
  championMap,
  championRolesMap,
  pickerOpen,
  pickerError,
  onOpenPicker,
  onClosePicker,
  onDraftChampion,
  onClearPickerError,
  onUndo,
  onSetupChange,
  onNotesChange,
  onBranch,
  onOpenBranch,
  onDeleteBranch,
}: NodeEditorProps) {
  const state = nodeEngineState(node);
  const game = currentGame(state);
  const steps = draftOrderFor(node.firstSelection);
  const namesById = teamNamesById(plan);
  const displaySeries = mapSeriesTeamNames(state, namesById);
  const actionByIndex = new Map(game.actions.map((action) => [action.index, action]));
  const actionsCount = game.actions.length;
  const currentStep = steps[actionsCount];
  const pickerActive =
    pickerOpen &&
    currentStep !== undefined &&
    !game.finished &&
    state.seriesWinner === null;
  const setupLocked = actionsCount > 0 || game.finished || state.seriesWinner !== null;
  const hasBranches = node.children.win !== undefined || node.children.lose !== undefined;
  const undoDisabled = actionsCount === 0 || hasBranches || state.seriesWinner !== null;

  const score = seriesScore(state);
  const limit = SERIES_LIMITS[plan.format].winsToClinch;
  const ourWins = node.ourSide === 'blue' ? score.blue : score.red;
  const oppWins = node.ourSide === 'blue' ? score.red : score.blue;
  const draftComplete = actionsCount === steps.length && !game.finished;
  const canAddWin =
    node.children.win === undefined &&
    draftComplete &&
    state.seriesWinner === null &&
    ourWins + 1 < limit;
  const canAddLose =
    node.children.lose === undefined &&
    draftComplete &&
    state.seriesWinner === null &&
    oppWins + 1 < limit;

  const players = getTeamPlayersComfort(data, plan.teams.ourTeam.id, node.ourSide);

  function branchDisabledReason(canAdd: boolean, child: PlanNode | undefined): string {
    if (child !== undefined) {
      return '';
    }
    if (!draftComplete) {
      return 'Complete all 20 actions to branch from this game.';
    }
    if (!canAdd) {
      return 'This result would end the series.';
    }
    return '';
  }

  function renderBranchChildSummary(child: PlanNode): string {
    const childState = nodeEngineState(child);
    const childGame = currentGame(childState);
    return `${childGame.actions.length}/20 actions planned, game ${child.gameNumber}`;
  }

  const winBranchDisabledReason = branchDisabledReason(canAddWin, node.children.win);
  const loseBranchDisabledReason = branchDisabledReason(canAddLose, node.children.lose);

  return (
    <section
      className={styles['editor']}
      aria-label={`Game ${node.gameNumber} node editor`}
      data-testid="planner-node-editor"
    >
      <div className={styles['editorHeader']}>
        <div className={styles['editorTitleGroup']}>
          <h3 className={styles['editorTitle']}>Game {node.gameNumber}</h3>
          <span className={styles['editorSubtitle']}>
            {actionsCount}/20 actions drafted
          </span>
        </div>

        <div className={styles['setupRow']}>
          <label className={styles['selectLabel']}>
            <span>Our side</span>
            <select
              className={styles['select']}
              value={node.ourSide}
              disabled={setupLocked}
              data-testid="planner-our-side"
              onChange={(event) => {
                onSetupChange(parseSide(event.target.value), node.firstSelection);
              }}
            >
              <option value="blue">Blue side</option>
              <option value="red">Red side</option>
            </select>
          </label>
          <label className={styles['selectLabel']}>
            <span>First selection</span>
            <select
              className={styles['select']}
              value={node.firstSelection}
              disabled={setupLocked}
              data-testid="planner-first-selection"
              onChange={(event) => {
                onSetupChange(node.ourSide, parseSide(event.target.value));
              }}
            >
              <option value="blue">Blue side</option>
              <option value="red">Red side</option>
            </select>
          </label>
          <button
            type="button"
            className={styles['secondaryButton']}
            disabled={undoDisabled}
            data-testid="planner-undo"
            onClick={onUndo}
          >
            Undo action
          </button>
        </div>
      </div>

      {setupLocked && actionsCount > 0 && (
        <p className={styles['setupHint']}>
          Side and first selection lock after action 1.
        </p>
      )}

      <div className={styles['draftListWrap']}>
        <h4 className={styles['sectionTitle']}>Draft actions</h4>
        <ol className={styles['draftList']} data-testid="planner-draft-list">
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
            const primaryRole = roles[0];
            const isCurrent =
              step.index === actionsCount && !game.finished && state.seriesWinner === null;
            const rowClass = [
              styles['actionRow'],
              isCurrent ? styles['actionRowCurrent'] : '',
              action !== undefined ? styles['actionRowDone'] : '',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <li
                key={step.index}
                className={styles['actionItem']}
                data-testid={`planner-action-row-${step.index}`}
              >
                <div className={rowClass}>
                  <span className={styles['actionIndex']}>{step.index + 1}</span>
                  <span className={styles['actionKind']}>
                    {step.kind === 'ban' ? `Ban ${step.slot}` : `Pick ${step.slot}`}
                  </span>
                  <span className={styles['actionSide']}>
                    <SideBadge side={step.side} compact />
                    <span className={styles['teamName']}>{teamName}</span>
                  </span>
                  <span
                    className={styles['actionChampion']}
                    data-testid={`planner-action-champ-${step.index}`}
                  >
                    {action !== undefined ? (
                      <>
                        {champion !== undefined && (
                          <ChampionIcon
                            name={champion.name}
                            ddKey={champion.ddKey}
                            ddVersion={data.manifest.ddVersion}
                            {...(primaryRole !== undefined ? { primaryRole } : {})}
                            size="sm"
                          />
                        )}
                        <span className={styles['championName']}>
                          {champion?.name ?? action.championId}
                        </span>
                        {roles.length > 0 && (
                          <span className={styles['roleText']}>
                            {roles.map((role) => ROLE_LABELS[role]).join('/')}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className={styles['openText']}>Open</span>
                    )}
                  </span>
                  <span className={styles['actionControl']}>
                    {isCurrent && !pickerOpen && (
                      <button
                        type="button"
                        className={styles['primaryButton']}
                        data-testid="planner-open-picker"
                        onClick={onOpenPicker}
                      >
                        Draft
                      </button>
                    )}
                    {isCurrent && pickerOpen && (
                      <span className={styles['selectingText']}>Selecting</span>
                    )}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>

        {pickerActive && (
          <div className={styles['pickerPopover']} data-testid="planner-picker-popover">
            <div className={styles['pickerHeader']}>
              <span>
                Action {currentStep.index + 1}:{' '}
                {currentStep.kind === 'ban'
                  ? `Ban ${currentStep.slot}`
                  : `Pick ${currentStep.slot}`}
              </span>
              <button
                type="button"
                className={styles['secondaryButton']}
                data-testid="planner-close-picker"
                onClick={onClosePicker}
              >
                Close picker
              </button>
            </div>
            <ChampionPicker
              data={data}
              championRolesMap={championRolesMap}
              series={displaySeries}
              lastError={pickerError}
              onDraftChampion={onDraftChampion}
              onClearError={onClearPickerError}
            />
          </div>
        )}
      </div>

      <div className={styles['notesBlock']}>
        <label className={styles['notesLabel']} htmlFor="planner-notes-input">
          Game {node.gameNumber} notes
        </label>
        <textarea
          id="planner-notes-input"
          className={styles['notesInput']}
          rows={4}
          value={node.notes}
          placeholder="Draft intentions, ban priorities, and adjustments for this game."
          data-testid="planner-notes"
          onChange={(event) => {
            onNotesChange(event.target.value);
          }}
        />
      </div>

      <PoolsProjectionTable node={node} players={players} championMap={championMap} />

      <div className={styles['branchSection']} data-testid="planner-branches">
        <h4 className={styles['sectionTitle']}>Series branches</h4>
        <div className={styles['branchGrid']}>
          <article className={styles['branchCard']} data-testid="planner-branch-win">
            <h5 className={styles['branchTitle']}>If we win game {node.gameNumber}</h5>
            {node.children.win !== undefined ? (
              <>
                <p className={styles['branchSummary']}>
                  {renderBranchChildSummary(node.children.win)}
                </p>
                {node.children.win.notes.trim() !== '' && (
                  <p className={styles['branchNotes']}>{node.children.win.notes}</p>
                )}
                <div className={styles['branchActions']}>
                  <button
                    type="button"
                    className={styles['primaryButton']}
                    data-testid="planner-open-branch-win"
                    onClick={() => {
                      onOpenBranch(node.children.win?.id ?? '');
                    }}
                  >
                    Open game {node.children.win.gameNumber}
                  </button>
                  <button
                    type="button"
                    className={styles['dangerButton']}
                    data-testid="planner-delete-branch-win"
                    onClick={() => {
                      onDeleteBranch('win');
                    }}
                  >
                    Delete win branch
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className={styles['branchSummary']}>Not planned yet.</p>
                <button
                  type="button"
                  className={styles['secondaryButton']}
                  disabled={!canAddWin}
                  title={winBranchDisabledReason}
                  aria-describedby={
                    !canAddWin && winBranchDisabledReason !== ''
                      ? 'planner-branch-win-reason'
                      : undefined
                  }
                  data-testid="planner-add-branch-win"
                  onClick={() => {
                    onBranch('win');
                  }}
                >
                  Add win branch
                </button>
                {!canAddWin && winBranchDisabledReason !== '' && (
                  <p
                    id="planner-branch-win-reason"
                    className={styles['setupHint']}
                    data-testid="planner-branch-win-reason"
                  >
                    {winBranchDisabledReason}
                  </p>
                )}
              </>
            )}
          </article>

          <article className={styles['branchCard']} data-testid="planner-branch-lose">
            <h5 className={styles['branchTitle']}>If we lose game {node.gameNumber}</h5>
            {node.children.lose !== undefined ? (
              <>
                <p className={styles['branchSummary']}>
                  {renderBranchChildSummary(node.children.lose)}
                </p>
                {node.children.lose.notes.trim() !== '' && (
                  <p className={styles['branchNotes']}>{node.children.lose.notes}</p>
                )}
                <div className={styles['branchActions']}>
                  <button
                    type="button"
                    className={styles['primaryButton']}
                    data-testid="planner-open-branch-lose"
                    onClick={() => {
                      onOpenBranch(node.children.lose?.id ?? '');
                    }}
                  >
                    Open game {node.children.lose.gameNumber}
                  </button>
                  <button
                    type="button"
                    className={styles['dangerButton']}
                    data-testid="planner-delete-branch-lose"
                    onClick={() => {
                      onDeleteBranch('lose');
                    }}
                  >
                    Delete lose branch
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className={styles['branchSummary']}>Not planned yet.</p>
                <button
                  type="button"
                  className={styles['secondaryButton']}
                  disabled={!canAddLose}
                  title={loseBranchDisabledReason}
                  aria-describedby={
                    !canAddLose && loseBranchDisabledReason !== ''
                      ? 'planner-branch-lose-reason'
                      : undefined
                  }
                  data-testid="planner-add-branch-lose"
                  onClick={() => {
                    onBranch('lose');
                  }}
                >
                  Add lose branch
                </button>
                {!canAddLose && loseBranchDisabledReason !== '' && (
                  <p
                    id="planner-branch-lose-reason"
                    className={styles['setupHint']}
                    data-testid="planner-branch-lose-reason"
                  >
                    {loseBranchDisabledReason}
                  </p>
                )}
              </>
            )}
          </article>
        </div>
      </div>
    </section>
  );
}
