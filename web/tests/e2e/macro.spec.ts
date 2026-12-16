import {expect, test} from '@playwright/test';

test.describe('Macro tab', () => {
  test('renders SVG path cells and sample-sized stats for LYON default jungler', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByTestId('recs-tab-macro').click();

    await expect(page.getByTestId('macro-panel')).toBeVisible();
    await expect(page.getByTestId('macro-jungler-select')).toHaveValue('20697');
    await expect(page.getByTestId('macro-window')).not.toBeEmpty();

    const map = page.getByTestId('macro-map');
    await expect(map).toBeVisible();
    const cells = map.locator('[data-testid^="macro-cell-"]');
    expect(await cells.count()).toBeGreaterThan(0);
    await expect(cells.first()).toBeVisible();
    await expect(page.getByTestId('macro-guide-river')).toBeVisible();
    await expect(page.getByTestId('macro-map-caption')).toContainText('n=');
    await expect(page.getByTestId('macro-start-split')).toContainText('starts top');
    await expect(page.getByTestId('macro-start-split')).toContainText('n=');
    await expect(page.getByTestId('macro-first-blood')).toContainText('n=');
    await expect(page.getByTestId('macro-lane-swap')).toContainText('n=');
    await expect(page.getByTestId('macro-histogram')).toBeVisible();
  });

  test('ties the header line to the board when a jungler champion is picked or banned', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByTestId('champion-search').fill('Vi');
    await page.getByTestId('champ-tile-Vi').click();
    await expect(page.getByTestId('ban-slot-0')).toHaveAttribute(
      'aria-label',
      /Ban B1 \(blue\): Vi/,
    );
    await page.getByTestId('recs-tab-macro').click();

    const line = page.getByTestId('macro-board-line');
    await expect(line).toContainText('LYON first objective, all games: grubs first');
    await expect(line).toContainText('n=');
    await expect(line).not.toContainText('jgl on');
  });
});
