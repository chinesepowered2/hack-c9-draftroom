import { useMemo, useState } from 'react';
import type { ChangeEvent } from 'react';
import {
  DEFAULT_OPPONENT_ID,
  OUR_TEAM_ID,
  OUR_TEAM_NAME,
  getChampionRolesMap,
} from '../../core/data.ts';
import type { ChampionRecord, TeamRecord } from '../../core/data.ts';
import {
  branchAt,
  createPlan,
  deletePlan,
  deleteSubtree,
  exportPlan,
  findNode,
  importPlan,
  listPlans,
  nodeEngineState,
  savePlan,
  setNodeDraftAt,
  setNodeNotesAt,
  updateNode,
} from '../../core/planner';
import type {
  PlanNode,
  PlanOutcome,
  PlanTeamsInput,
  SeriesPlan,
  SeriesPlanFormat,
} from '../../core/planner';
import { PRO_ORDER, currentGame, serializeSeries, setGameFirstSelection, setGameSides } from '../../core/rules';
import type { Side } from '../../core/rules';
import { useDraftStore } from '../../store/draftStore.ts';
import { NodeEditor } from './NodeEditor.tsx';
import { PrintSheet } from './PrintSheet.tsx';
import { formatFormatLabel, messageOf, pathToNode, sanitizeFileStem } from './helpers.ts';
import type { PathEntry } from './helpers.ts';
import styles from './PlannerView.module.css';

interface ToastState {
  readonly kind: 'info' | 'error';
  readonly message: string;
}

interface InitialPlans {
  readonly plans: readonly SeriesPlan[];
  readonly error: string | null;
}

function loadInitialPlans(): InitialPlans {
  try {
    return { plans: listPlans(window.localStorage), error: null };
  } catch (error) {
    return { plans: [], error: messageOf(error) };
  }
}

function findTeam(
  teams: readonly TeamRecord[],
  teamId: string,
): TeamRecord | undefined {
  return teams.find((team) => team.id === teamId);
}

function countNodes(node: PlanNode): number {
  let count = 1;
  if (node.children.win !== undefined) {
    count += countNodes(node.children.win);
  }
  if (node.children.lose !== undefined) {
    count += countNodes(node.children.lose);
  }
  return count;
}

function parseFormat(value: string): SeriesPlanFormat {
  return value === 'bo5' ? 'bo5' : 'bo3';
}

export function PlannerView() {
  const data = useDraftStore((s) => s.data);
  const dataLoaded = useDraftStore((s) => s.dataLoaded);

  const [initialPlans] = useState(loadInitialPlans);
  const [plans, setPlans] = useState<readonly SeriesPlan[]>(initialPlans.plans);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(
    initialPlans.plans[0]?.id ?? null,
  );
  const [currentNodeId, setCurrentNodeId] = useState<string | null>(
    initialPlans.plans[0]?.root.id ?? null,
  );
  const [toast, setToast] = useState<ToastState | null>(() =>
    initialPlans.error !== null
      ? { kind: 'error', message: `Could not load saved plans: ${initialPlans.error}` }
      : null,
  );
  const [saveStatus, setSaveStatus] = useState<'saved' | 'error'>(
    initialPlans.error !== null ? 'error' : 'saved',
  );

  const [createName, setCreateName] = useState('');
  const [createFormat, setCreateFormat] = useState<SeriesPlanFormat>('bo3');
  const [renamePlanId, setRenamePlanId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDeletePlanId, setConfirmDeletePlanId] = useState<string | null>(null);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);

  const championMap = useMemo(
    () => new Map<string, ChampionRecord>(data.champions.map((champ) => [champ.id, champ])),
    [data],
  );
  const championRolesMap = useMemo(() => getChampionRolesMap(data), [data]);

  const plan = plans.find((item) => item.id === selectedPlanId) ?? null;
  const node =
    plan !== null ? (findNode(plan.root, currentNodeId ?? plan.root.id) ?? plan.root) : null;
  const entries: readonly PathEntry[] =
    plan !== null ? pathToNode(plan.root, node !== null ? node.id : plan.root.id) : [];
  const patchWindowsLabel = data.manifest.patchWindows.map((window) => window.id).join(', ');

  function commitPlan(updated: SeriesPlan): void {
    setPlans((prev) =>
      prev.some((item) => item.id === updated.id)
        ? prev.map((item) => (item.id === updated.id ? updated : item))
        : [...prev, updated],
    );
    try {
      savePlan(window.localStorage, updated);
      setSaveStatus('saved');
    } catch (error) {
      setSaveStatus('error');
      setToast({ kind: 'error', message: `Could not autosave plan: ${messageOf(error)}` });
    }
  }

  function handleSelectPlan(next: SeriesPlan): void {
    setSelectedPlanId(next.id);
    setCurrentNodeId(next.root.id);
    setPickerOpen(false);
    setPickerError(null);
    setRenamePlanId(null);
    setConfirmDeletePlanId(null);
  }

  function handleNavigate(nodeId: string): void {
    setCurrentNodeId(nodeId);
    setPickerOpen(false);
    setPickerError(null);
  }

  function handleCreate(): void {
    const name = createName.trim();
    let seed = plans.reduce((max, item) => Math.max(max, item.seed), 0) + 1;
    while (plans.some((item) => item.id === `plan-${seed}`)) {
      seed += 1;
    }
    const ourTeam = findTeam(data.teams, OUR_TEAM_ID);
    const opponent =
      findTeam(data.teams, DEFAULT_OPPONENT_ID) ??
      data.teams.find((team) => team.id !== OUR_TEAM_ID);
    const teams: PlanTeamsInput = {
      ourTeam:
        ourTeam !== undefined
          ? { id: ourTeam.id, name: ourTeam.name }
          : { id: OUR_TEAM_ID, name: OUR_TEAM_NAME },
      opponentTeam:
        opponent !== undefined
          ? { id: opponent.id, name: opponent.name }
          : { id: 'demo-opp', name: 'Demo Opponent' },
      championPool: data.champions.map((champ) => champ.id),
    };
    try {
      const created = createPlan(createFormat, teams, 'global', {
        seed,
        name: name === '' ? `Series plan ${seed}` : name,
      });
      commitPlan(created);
      setSelectedPlanId(created.id);
      setCurrentNodeId(created.root.id);
      setPickerOpen(false);
      setPickerError(null);
      setCreateName('');
      setRenamePlanId(null);
      setConfirmDeletePlanId(null);
      setToast({ kind: 'info', message: `Created plan "${created.name}".` });
    } catch (error) {
      setToast({ kind: 'error', message: `Could not create plan: ${messageOf(error)}` });
    }
  }

  function handleRenameSave(): void {
    const target = plans.find((item) => item.id === renamePlanId);
    if (target === undefined) {
      setRenamePlanId(null);
      return;
    }
    const name = renameValue.trim();
    if (name === '') {
      setToast({ kind: 'error', message: 'Plan name cannot be empty.' });
      return;
    }
    commitPlan({ ...target, name });
    setRenamePlanId(null);
  }

  function handleConfirmDelete(): void {
    const targetId = confirmDeletePlanId;
    if (targetId === null) {
      return;
    }
    const target = plans.find((item) => item.id === targetId);
    if (target === undefined) {
      setConfirmDeletePlanId(null);
      return;
    }
    try {
      deletePlan(window.localStorage, targetId);
    } catch (error) {
      setToast({ kind: 'error', message: `Could not delete plan: ${messageOf(error)}` });
      return;
    }
    const remaining = plans.filter((item) => item.id !== targetId);
    setPlans(remaining);
    if (selectedPlanId === targetId) {
      const next = remaining[0] ?? null;
      setSelectedPlanId(next?.id ?? null);
      setCurrentNodeId(next?.root.id ?? null);
      setPickerOpen(false);
      setPickerError(null);
    }
    setConfirmDeletePlanId(null);
    setToast({ kind: 'info', message: `Deleted plan "${target.name}".` });
  }

  function handleSetupChange(ourSide: Side, firstSelection: Side): void {
    if (plan === null || node === null) {
      return;
    }
    try {
      let state = nodeEngineState(node);
      if (currentGame(state).actions.length > 0) {
        setToast({ kind: 'error', message: 'Sides and first selection lock after action 1.' });
        return;
      }
      const blueTeam =
        ourSide === 'blue' ? plan.teams.ourTeam.id : plan.teams.opponentTeam.id;
      const redTeam = ourSide === 'red' ? plan.teams.ourTeam.id : plan.teams.opponentTeam.id;
      state = setGameSides(state, blueTeam, redTeam);
      state = setGameFirstSelection(state, firstSelection);
      const updatedNode: PlanNode = {
        ...node,
        ourSide,
        firstSelection,
        draft: serializeSeries(state),
      };
      const newRoot = updateNode(plan.root, node.id, () => updatedNode);
      commitPlan({ ...plan, root: newRoot });
      setPickerError(null);
    } catch (error) {
      setToast({ kind: 'error', message: messageOf(error) });
    }
  }

  function handleDraftChampion(championId: string): void {
    if (plan === null || node === null) {
      return;
    }
    const state = nodeEngineState(node);
    const currentActions = currentGame(state).actions.map((action) => action.championId);
    try {
      const newRoot = setNodeDraftAt(plan.root, node.id, [...currentActions, championId]);
      commitPlan({ ...plan, root: newRoot });
      setPickerError(null);
      const updatedNode = findNode(newRoot, node.id);
      if (updatedNode !== null) {
        const updatedState = nodeEngineState(updatedNode);
        if (currentGame(updatedState).actions.length >= PRO_ORDER.length) {
          setPickerOpen(false);
        }
      }
    } catch (error) {
      setPickerError(messageOf(error));
    }
  }

  function handleUndo(): void {
    if (plan === null || node === null) {
      return;
    }
    const state = nodeEngineState(node);
    const currentActions = currentGame(state).actions.map((action) => action.championId);
    if (currentActions.length === 0) {
      return;
    }
    try {
      const newRoot = setNodeDraftAt(plan.root, node.id, currentActions.slice(0, -1));
      commitPlan({ ...plan, root: newRoot });
      setPickerError(null);
    } catch (error) {
      setToast({ kind: 'error', message: messageOf(error) });
    }
  }

  function handleNotesChange(notes: string): void {
    if (plan === null || node === null) {
      return;
    }
    try {
      const newRoot = setNodeNotesAt(plan.root, node.id, notes);
      commitPlan({ ...plan, root: newRoot });
    } catch (error) {
      setToast({ kind: 'error', message: messageOf(error) });
    }
  }

  function handleBranch(outcome: PlanOutcome): void {
    if (plan === null || node === null) {
      return;
    }
    try {
      const newRoot = branchAt(plan.root, node.id, outcome);
      const updatedParent = findNode(newRoot, node.id);
      const child =
        outcome === 'win' ? updatedParent?.children.win : updatedParent?.children.lose;
      commitPlan({ ...plan, root: newRoot });
      if (child !== undefined) {
        setCurrentNodeId(child.id);
      }
      setPickerOpen(false);
      setPickerError(null);
      setToast({
        kind: 'info',
        message: `Added game ${child?.gameNumber ?? node.gameNumber + 1} after a ${outcome}.`,
      });
    } catch (error) {
      setToast({ kind: 'error', message: messageOf(error) });
    }
  }

  function handleOpenBranch(childId: string): void {
    if (childId === '') {
      return;
    }
    handleNavigate(childId);
  }

  function handleDeleteBranch(outcome: PlanOutcome): void {
    if (plan === null || node === null) {
      return;
    }
    const child = outcome === 'win' ? node.children.win : node.children.lose;
    if (child === undefined) {
      return;
    }
    try {
      const newRoot = deleteSubtree(plan.root, child.id);
      commitPlan({ ...plan, root: newRoot });
      setCurrentNodeId(node.id);
      setPickerOpen(false);
      setPickerError(null);
    } catch (error) {
      setToast({ kind: 'error', message: messageOf(error) });
    }
  }

  function handleExport(): void {
    if (plan === null) {
      return;
    }
    const json = exportPlan(plan);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${sanitizeFileStem(plan.name)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setToast({ kind: 'info', message: `Exported "${plan.name}" as JSON.` });
  }

  async function importFile(file: File): Promise<void> {
    try {
      const text = await file.text();
      const imported = importPlan(text);
      savePlan(window.localStorage, imported);
      setPlans((prev) =>
        prev.some((item) => item.id === imported.id)
          ? prev.map((item) => (item.id === imported.id ? imported : item))
          : [...prev, imported],
      );
      setSelectedPlanId(imported.id);
      setCurrentNodeId(imported.root.id);
      setPickerOpen(false);
      setPickerError(null);
      setRenamePlanId(null);
      setConfirmDeletePlanId(null);
      setSaveStatus('saved');
      setToast({ kind: 'info', message: `Imported plan "${imported.name}" from JSON.` });
    } catch (error) {
      setToast({ kind: 'error', message: `Could not import plan: ${messageOf(error)}` });
    }
  }

  function handleImportChange(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file === undefined) {
      return;
    }
    void importFile(file);
  }

  return (
    <div className={styles['view']}>
      {!dataLoaded ? (
        <p className={styles['loading']} data-testid="planner-loading">
          Loading planner data...
        </p>
      ) : (
        <>
          <div className={styles['headerBar']}>
            <div className={styles['headerCopy']}>
              <h1 className={styles['title']}>Series planner</h1>
              <p className={styles['subtitle']}>
                Branching G1 to G5 Fearless plans with notes, autosave in this browser,
                JSON export and import, and printable coaching sheets.
              </p>
            </div>
            <div className={styles['headerActions']}>
              <button
                type="button"
                className={styles['secondaryButton']}
                disabled={plan === null}
                data-testid="planner-export"
                onClick={handleExport}
              >
                Export JSON
              </button>
              <label className={styles['fileLabel']}>
                <span className={styles['fileLabelText']}>Import JSON</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  className={styles['fileInput']}
                  data-testid="planner-import-input"
                  onChange={handleImportChange}
                />
              </label>
              <button
                type="button"
                className={styles['primaryButton']}
                disabled={plan === null}
                data-testid="planner-print"
                onClick={() => {
                  window.print();
                }}
              >
                Print series sheet
              </button>
            </div>
          </div>

          {toast !== null && (
            <div
              className={toast.kind === 'error' ? styles['toastError'] : styles['toast']}
              role={toast.kind === 'error' ? 'alert' : 'status'}
              data-testid="planner-toast"
            >
              <span>{toast.message}</span>
              <button
                type="button"
                className={styles['toastDismiss']}
                onClick={() => {
                  setToast(null);
                }}
              >
                Dismiss
              </button>
            </div>
          )}

          <div className={styles['layout']}>
            <aside className={styles['plansPanel']} aria-label="Saved series plans">
              <div className={styles['panelHeader']}>
                <h2 className={styles['panelTitle']}>Plans</h2>
                <span className={styles['panelMeta']}>n={plans.length} saved</span>
              </div>

              <div className={styles['createForm']}>
                <label className={styles['createField']}>
                  <span className={styles['createLabel']}>New plan name</span>
                  <input
                    type="text"
                    className={styles['input']}
                    value={createName}
                    placeholder="e.g. LCS semifinals prep"
                    data-testid="planner-new-name"
                    onChange={(event) => {
                      setCreateName(event.target.value);
                    }}
                  />
                </label>
                <label className={styles['createField']}>
                  <span className={styles['createLabel']}>Format</span>
                  <select
                    className={styles['select']}
                    value={createFormat}
                    data-testid="planner-new-format"
                    onChange={(event) => {
                      setCreateFormat(parseFormat(event.target.value));
                    }}
                  >
                    <option value="bo3">Bo3</option>
                    <option value="bo5">Bo5</option>
                  </select>
                </label>
                <button
                  type="button"
                  className={styles['primaryButton']}
                  data-testid="planner-create"
                  onClick={handleCreate}
                >
                  Create plan
                </button>
              </div>

              {plans.length === 0 ? (
                <p className={styles['empty']}>
                  No saved plans yet. Create one or import a plan JSON file.
                </p>
              ) : (
                <ul className={styles['planList']}>
                  {plans.map((item) => {
                    const isSelected = item.id === selectedPlanId;
                    return (
                      <li
                        key={item.id}
                        className={`${styles['planItem']} ${isSelected ? styles['planItemSelected'] : ''}`}
                        data-testid="planner-plan-item"
                        data-plan-id={item.id}
                      >
                        {renamePlanId === item.id ? (
                          <div className={styles['inlineRow']}>
                            <input
                              type="text"
                              autoFocus
                              className={styles['input']}
                              value={renameValue}
                              aria-label="Plan name"
                              data-testid="planner-rename-input"
                              onChange={(event) => {
                                setRenameValue(event.target.value);
                              }}
                            />
                            <button
                              type="button"
                              className={styles['primaryButton']}
                              data-testid="planner-rename-save"
                              onClick={handleRenameSave}
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              className={styles['secondaryButton']}
                              data-testid="planner-rename-cancel"
                              onClick={() => {
                                setRenamePlanId(null);
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : confirmDeletePlanId === item.id ? (
                          <div className={styles['inlineRow']} data-testid="planner-delete-confirm-row">
                            <span className={styles['confirmText']}>Delete "{item.name}"?</span>
                            <button
                              type="button"
                              className={styles['dangerButton']}
                              data-testid="planner-delete-confirm"
                              onClick={handleConfirmDelete}
                            >
                              Confirm delete
                            </button>
                            <button
                              type="button"
                              className={styles['secondaryButton']}
                              data-testid="planner-delete-cancel"
                              onClick={() => {
                                setConfirmDeletePlanId(null);
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              className={styles['planButton']}
                              onClick={() => {
                                handleSelectPlan(item);
                              }}
                            >
                              <span className={styles['planName']}>{item.name}</span>
                              <span className={styles['planMeta']}>
                                {formatFormatLabel(item.format)} | {countNodes(item.root)} nodes
                              </span>
                            </button>
                            <div className={styles['planActions']}>
                              <button
                                type="button"
                                className={styles['secondaryButton']}
                                aria-label={`Rename ${item.name}`}
                                data-testid="planner-rename"
                                onClick={() => {
                                  setRenamePlanId(item.id);
                                  setRenameValue(item.name);
                                  setConfirmDeletePlanId(null);
                                }}
                              >
                                Rename
                              </button>
                              <button
                                type="button"
                                className={styles['dangerButton']}
                                aria-label={`Delete ${item.name}`}
                                data-testid="planner-delete"
                                onClick={() => {
                                  setConfirmDeletePlanId(item.id);
                                  setRenamePlanId(null);
                                }}
                              >
                                Delete
                              </button>
                            </div>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </aside>

            <div className={styles['mainColumn']}>
              {plan === null || node === null ? (
                <section className={styles['emptyPanel']} data-testid="planner-empty">
                  <h2 className={styles['emptyTitle']}>No plan selected</h2>
                  <p className={styles['emptyText']}>
                    Create a plan or import a plan JSON file to start mapping the series.
                  </p>
                </section>
              ) : (
                <>
                  <section className={styles['planHeader']}>
                    <div className={styles['planHeaderCopy']}>
                      <h2 className={styles['planTitle']}>{plan.name}</h2>
                      <p className={styles['planSubtitle']}>
                        {plan.teams.ourTeam.name} vs {plan.teams.opponentTeam.name} |{' '}
                        {formatFormatLabel(plan.format)} | Global fearless | Patch window:{' '}
                        {patchWindowsLabel === '' ? 'n/a' : patchWindowsLabel}
                      </p>
                    </div>
                    <span
                      className={
                        saveStatus === 'error' ? styles['saveError'] : styles['saveOk']
                      }
                      data-testid="planner-autosave"
                    >
                      {saveStatus === 'error' ? 'Autosave failed' : 'Autosaved locally'}
                    </span>
                  </section>

                  <nav
                    className={styles['breadcrumb']}
                    aria-label="Chosen series path"
                    data-testid="planner-breadcrumb"
                  >
                    {entries.map((entry, index) => (
                      <span key={entry.node.id} className={styles['breadcrumbItem']}>
                        {index > 0 && (
                          <span className={styles['breadcrumbSep']} aria-hidden="true">
                            /
                          </span>
                        )}
                        <button
                          type="button"
                          className={
                            entry.node.id === node.id
                              ? styles['breadcrumbCurrent']
                              : styles['breadcrumbButton']
                          }
                          aria-current={entry.node.id === node.id ? 'page' : undefined}
                          onClick={() => {
                            handleNavigate(entry.node.id);
                          }}
                        >
                          G{entry.node.gameNumber}
                          {entry.outcome !== null ? ` (${entry.outcome})` : ''}
                        </button>
                      </span>
                    ))}
                  </nav>

                  <NodeEditor
                    plan={plan}
                    node={node}
                    data={data}
                    championMap={championMap}
                    championRolesMap={championRolesMap}
                    pickerOpen={pickerOpen}
                    pickerError={pickerError}
                    onOpenPicker={() => {
                      setPickerOpen(true);
                    }}
                    onClosePicker={() => {
                      setPickerOpen(false);
                      setPickerError(null);
                    }}
                    onDraftChampion={handleDraftChampion}
                    onClearPickerError={() => {
                      setPickerError(null);
                    }}
                    onUndo={handleUndo}
                    onSetupChange={handleSetupChange}
                    onNotesChange={handleNotesChange}
                    onBranch={handleBranch}
                    onOpenBranch={handleOpenBranch}
                    onDeleteBranch={handleDeleteBranch}
                  />
                </>
              )}
            </div>
          </div>
        </>
      )}

      <PrintSheet
        plan={plan}
        entries={entries}
        data={data}
        championMap={championMap}
        championRolesMap={championRolesMap}
      />
    </div>
  );
}
