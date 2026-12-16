import { expect, test } from '@playwright/test';

test.describe('Draft Room Opponent Scout and Self-scout', () => {
  test('renders LYON opponent scout with live GRID data, all 6 sections, filters, sorting, and zero console errors', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.goto('/#scout');

    // Wait for live data
    await expect(page.getByTestId('live-chip')).toHaveText('LIVE GRID DATA');
    await expect(page.getByTestId('scout-view')).toHaveAttribute('data-self-scout', 'false');
    await expect(page.getByTestId('scout-team-heading')).toHaveText('LYON');
    await expect(page.getByTestId('filter-patch-window')).toHaveValue('2026-S3');
    await expect(page.getByTestId('filter-event')).toHaveValue('LCS 2026');

    // Judge summary cards
    await expect(page.getByTestId('summary-repeats-most')).toContainText('What repeats most?');
    await expect(page.getByTestId('repeat-habit-0')).toBeVisible();
    await expect(page.getByTestId('repeat-habit-1')).toBeVisible();
    await expect(page.getByTestId('repeat-habit-2')).toBeVisible();

    await expect(page.getByTestId('summary-fearless-shift')).toContainText(
      'How does their draft shift in G3/G4/G5?',
    );
    await expect(page.getByTestId('shift-summary-sentence')).toContainText('LYON');
    await expect(page.getByTestId('shift-summary-sentence')).toContainText('n=');

    // 1. Ban patterns & target bans
    const banSection = page.getByTestId('section-ban-patterns');
    await expect(banSection).toBeVisible();
    await expect(page.getByTestId('target-ban-callouts')).toContainText('P2 bans');
    await page.getByTestId('ban-subtab-targets').click();
    await expect(banSection).toContainText('Target bans per opposing player');

    // 2. First pick priority
    await expect(page.getByTestId('section-first-pick')).toBeVisible();
    await expect(page.getByTestId('section-first-pick')).toContainText('Blue side openers');
    await expect(page.getByTestId('section-first-pick')).toContainText('Red side openers');

    // 3. Player pools: expandable cards and sortable headers with aria-sort
    const poolSection = page.getByTestId('section-player-pools');
    await expect(poolSection).toBeVisible();
    await expect(poolSection).toContainText('Inspired');
    await expect(poolSection).toContainText('Saint');

    const sortGamesBtn = poolSection.getByRole('button', { name: /Games \(n\)/ }).first();
    await sortGamesBtn.click();
    const gamesHeader = sortGamesBtn.locator('..');
    await expect(gamesHeader).toHaveAttribute('aria-sort', 'descending');

    // Collapse and re-expand a player card
    const firstPlayerToggle = poolSection.locator('button[aria-expanded]').first();
    await expect(firstPlayerToggle).toHaveAttribute('aria-expanded', 'true');
    await firstPlayerToggle.click();
    await expect(firstPlayerToggle).toHaveAttribute('aria-expanded', 'false');
    await firstPlayerToggle.click();
    await expect(firstPlayerToggle).toHaveAttribute('aria-expanded', 'true');

    // 4. Flex picks
    const flexSection = page.getByTestId('section-flex-picks');
    await expect(flexSection).toBeVisible();
    await expect(flexSection).toContainText('Ends up');
    await expect(flexSection).toContainText('n=');

    // 5. Fearless shift & Bo5 depth curve
    const shiftSection = page.getByTestId('section-fearless-shift');
    await expect(shiftSection).toBeVisible();
    await expect(page.getByTestId('fearless-depth-curve')).toContainText(
      'Projected remaining comfort pool across a Bo5',
    );
    await expect(page.getByTestId('fearless-depth-curve').locator('svg').first()).toBeVisible();

    // Filters: narrow to Red + G3+ (low sample badged)
    await page.getByTestId('filter-side-red').click();
    await page.getByTestId('filter-bucket-3+').click();
    await expect(page.locator('[data-low-sample="true"]').first()).toBeVisible();

    // Reset filters to All
    await page.getByTestId('filter-side-all').click();
    await page.getByTestId('filter-bucket-all').click();

    // Toggle Self-scout: Cloud9 Kia inside Scout view
    const selfToggle = page.getByTestId('self-scout-toggle');
    await expect(selfToggle).toHaveAttribute('aria-checked', 'false');
    await selfToggle.click();
    await expect(selfToggle).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('scout-view')).toHaveAttribute('data-self-scout', 'true');
    await expect(page.getByTestId('scout-team-heading')).toHaveText('Cloud9 Kia');
    await expect(poolSection).toContainText('Blaber');
    await expect(poolSection).toContainText('Thanatos');
    await expect(poolSection).toContainText('Vulcan');

    // No console or uncaught page errors
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('mounts Self-scout tab directly on #self-scout and reacts to opponent switch on #scout', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto('/#self-scout');
    await expect(page.getByTestId('live-chip')).toHaveText('LIVE GRID DATA');
    await expect(page.getByTestId('scout-view')).toHaveAttribute('data-self-scout', 'true');
    await expect(page.getByTestId('scout-team-heading')).toHaveText('Cloud9 Kia');
    await expect(page.getByTestId('self-scout-toggle')).toHaveAttribute('aria-checked', 'true');

    // Switch back to Scout tab via nav and pick another opponent in ContextBar
    await page.getByRole('link', { name: 'Scout', exact: true }).click();
    await expect(page).toHaveURL(/#scout$/);
    await expect(page.getByTestId('scout-team-heading')).toHaveText('LYON');

    const oppSelect = page.getByLabel('Opponent team');
    await oppSelect.selectOption({ label: 'FlyQuest' });
    await expect(page.getByTestId('scout-team-heading')).toHaveText('FlyQuest');

    // Section tab navigation narrows view cleanly
    await page.getByTestId('scout-section-tab-fearless').click();
    await expect(page.getByTestId('section-fearless-shift')).toBeVisible();
    await expect(page.getByTestId('section-ban-patterns')).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
  });
});
