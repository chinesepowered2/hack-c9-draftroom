import { expect, test } from '@playwright/test';

test.describe('Draft Room How to win view', () => {
  test('renders LYON cards with numbers, copies a card, and filters by role', async ({ page }) => {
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

    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: (text: string) => {
            window.localStorage.setItem('howto-copied', text);
            return Promise.resolve();
          },
        },
      });
    });

    await page.goto('/#how-to-win');
    await expect(page.getByTestId('live-chip')).toHaveText('LIVE GRID DATA');
    await expect(page.getByTestId('howto-view')).toBeVisible();
    await expect(page.getByTestId('howto-team-heading')).toHaveText('LYON');
    await expect(page.getByTestId('howto-correlation-note')).toContainText(
      'Correlation, not causation',
    );

    const cards = page.locator('[data-testid^="howto-card-"]');
    await expect(cards).toHaveCount(7);
    await expect(cards.first()).toContainText('Azir');

    const xinCard = cards.filter({ hasText: 'Xin Zhao' }).first();
    await expect(xinCard).toContainText(
      'LYON pick Xin Zhao in 42% of game 1s (8/19). When they picked it, their G2 win rate was 75% (6/8); when it was unavailable, 62% (8/13). Consider an early ban or first pick.',
    );
    await expect(xinCard).toContainText('when left open: 44%, 4/9');
    await expect(xinCard).toContainText('n=19');
    await expect(xinCard).toContainText('n=8');
    await expect(xinCard).toContainText('n=13');
    await expect(xinCard).toContainText('95% CI 23% to 64%');

    await xinCard.getByRole('button', { name: /Copy card/ }).click();
    await expect(xinCard.getByRole('button', { name: /Copy card/ })).toHaveText('Copied');
    const copied = await page.evaluate(() => window.localStorage.getItem('howto-copied'));
    expect(copied).toContain('LYON pick Xin Zhao in 42% of game 1s (8/19).');
    expect(copied).toContain('when left open: 44%, 4/9');

    await page.getByTestId('howto-role-jgl').click();
    await expect(page.getByTestId('howto-role-jgl')).toHaveAttribute('aria-pressed', 'true');
    await expect(cards).toHaveCount(2);
    await expect(cards.filter({ hasText: 'Xin Zhao' })).toHaveCount(1);
    await expect(cards.filter({ hasText: 'Azir' })).toHaveCount(0);

    await page.getByTestId('howto-role-all').click();
    await expect(cards).toHaveCount(7);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
