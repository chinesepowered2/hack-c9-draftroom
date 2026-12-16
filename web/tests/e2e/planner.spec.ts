import { expect, test } from '@playwright/test';

interface DraftActionStep {
  readonly search: string;
  readonly key: string;
}

const G1_ACTIONS: readonly DraftActionStep[] = [
  { search: "K'Sante", key: 'KSante' },
  { search: 'Renekton', key: 'Renekton' },
  { search: 'Gnar', key: 'Gnar' },
  { search: 'Aatrox', key: 'Aatrox' },
  { search: 'Jax', key: 'Jax' },
  { search: 'Ornn', key: 'Ornn' },
  { search: 'Vi', key: 'Vi' },
  { search: 'Sejuani', key: 'Sejuani' },
  { search: 'Lee Sin', key: 'LeeSin' },
  { search: 'Maokai', key: 'Maokai' },
  { search: 'Azir', key: 'Azir' },
  { search: 'Orianna', key: 'Orianna' },
  { search: 'Ahri', key: 'Ahri' },
  { search: 'Corki', key: 'Corki' },
  { search: 'Taliyah', key: 'Taliyah' },
  { search: 'Sylas', key: 'Sylas' },
  { search: 'Jinx', key: 'Jinx' },
  { search: 'Varus', key: 'Varus' },
  { search: 'Rell', key: 'Rell' },
  { search: 'Nautilus', key: 'Nautilus' },
];

test.describe('Draft Room Series planner', () => {
  test('creates a plan, branches with Fearless lockouts, exports and imports JSON, and builds a print sheet', async ({
    page,
  }) => {
    await page.goto('/#planner');
    await expect(page.getByTestId('planner-new-name')).toBeVisible();

    await page.getByTestId('planner-new-name').fill('E2E Series Plan');
    await page.getByTestId('planner-create').click();

    await expect(page.getByTestId('planner-plan-item')).toContainText('E2E Series Plan');
    await expect(page.getByTestId('planner-node-editor')).toContainText('Game 1');
    await expect(page.getByTestId('planner-action-champ-0')).toContainText('Open');

    await page.getByTestId('planner-open-picker').click();
    await expect(page.getByTestId('planner-picker-popover')).toBeVisible();
    const search = page.getByTestId('champion-search');

    for (const action of G1_ACTIONS.slice(0, 2)) {
      await search.fill(action.search);
      const tile = page.getByTestId(`champ-tile-${action.key}`);
      await expect(tile).toBeEnabled();
      await tile.click();
    }
    await expect(page.getByTestId('planner-action-champ-0')).toContainText(G1_ACTIONS[0]?.search ?? '');
    await expect(page.getByTestId('planner-action-champ-1')).toContainText(G1_ACTIONS[1]?.search ?? '');

    await page.getByTestId('planner-undo').click();
    await expect(page.getByTestId('planner-action-champ-1')).toContainText('Open');

    await search.fill(G1_ACTIONS[1]?.search ?? 'Renekton');
    await page.getByTestId('champ-tile-Renekton').click();
    await expect(page.getByTestId('planner-action-champ-1')).toContainText('Renekton');

    for (const action of G1_ACTIONS.slice(2)) {
      await search.fill(action.search);
      const tile = page.getByTestId(`champ-tile-${action.key}`);
      await expect(tile).toBeEnabled();
      await tile.click();
    }

    await expect(page.getByTestId('planner-action-champ-19')).toContainText('Nautilus');
    await expect(page.getByTestId('planner-picker-popover')).toHaveCount(0);
    await expect(page.getByTestId('planner-add-branch-lose')).toBeEnabled();

    await page.getByTestId('planner-add-branch-lose').click();
    await expect(page.getByTestId('planner-breadcrumb')).toContainText('G1');
    await expect(page.getByTestId('planner-breadcrumb')).toContainText('G2 (lose)');
    await expect(page.getByTestId('planner-node-editor')).toContainText('Game 2');

    await page.getByTestId('planner-notes').fill('G2 ban priority: deny Vi if it were available');
    await expect(page.getByTestId('print-sheet')).toBeHidden();

    await page.getByTestId('planner-open-picker').click();
    for (const action of G1_ACTIONS.slice(0, 6)) {
      await search.fill(action.search);
      const tile = page.getByTestId(`champ-tile-${action.key}`);
      await expect(tile).toBeEnabled();
      await tile.click();
    }

    await search.fill('Vi');
    const lockedTile = page.getByTestId('champ-tile-Vi');
    await expect(lockedTile).toHaveAttribute('data-locked-out', 'true');
    await expect(lockedTile).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByTestId('lockout-tag-Vi')).toHaveText('Played G1 by C9');
    await page.getByTestId('planner-close-picker').click();
    await expect(page.getByTestId('planner-picker-popover')).toHaveCount(0);
    await expect(page.getByTestId('planner-branch-win-reason')).toBeVisible();
    await expect(page.getByTestId('planner-branch-win-reason')).toHaveText(
      'Complete all 20 actions to branch from this game.',
    );

    const printSheet = page.getByTestId('print-sheet');
    await expect(printSheet).toBeAttached();
    await expect(printSheet).toBeHidden();
    await expect(printSheet).toContainText('E2E Series Plan');
    await expect(printSheet).toContainText('Game 1');
    await expect(printSheet).toContainText('Game 2');
    await expect(printSheet).toContainText('G2 ban priority');
    await expect(printSheet.getByTestId('print-game-1')).toBeAttached();
    await expect(printSheet.getByTestId('print-game-2')).toBeAttached();
    await expect(printSheet.getByTestId('print-game-2')).toContainText('Game 2 (L)');
    await expect(printSheet.getByTestId('print-game-2')).toContainText('Series score:');
    await expect(printSheet.getByTestId('print-unavailable-1')).toContainText('None yet');
    const g2Unavailable = printSheet.getByTestId('print-unavailable-2');
    await expect(g2Unavailable).toContainText('Unavailable (Fearless)');
    await expect(g2Unavailable).toContainText(/Vi \(G1, .+\)/);
    await expect(
      page.locator('[data-testid^="print-action-1-"][data-kind="pick"]'),
    ).toHaveCount(10);
    await expect(
      page.locator('[data-testid^="print-action-1-"][data-kind="ban"]'),
    ).toHaveCount(10);
    await expect(page.locator('[data-testid^="print-action-2-"]')).toHaveCount(20);

    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('planner-export').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('E2E-Series-Plan.json');
    const filePath = await download.path();
    await page.getByTestId('planner-import-input').setInputFiles(filePath);
    await expect(page.getByTestId('planner-toast')).toContainText(
      'Imported plan "E2E Series Plan" from JSON.',
    );
    await expect(page.getByTestId('planner-plan-item')).toContainText('E2E Series Plan');
  });
});
