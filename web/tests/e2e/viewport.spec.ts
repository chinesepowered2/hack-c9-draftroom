import { expect, test } from '@playwright/test';

const VIEWS = ['#scout', '#draft', '#planner', '#how-to-win', '#self-scout'] as const;
const VIEWPORTS = [
  { name: 'desktop 1920x1080', width: 1920, height: 1080 },
  { name: 'laptop 1366x768', width: 1366, height: 768 },
] as const;

for (const viewport of VIEWPORTS) {
  test.describe(`No horizontal overflow at ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    for (const view of VIEWS) {
      test(`${view} stays within the viewport`, async ({ page }) => {
        await page.goto(`/${view}`);
        await expect(page.getByTestId('live-chip')).toBeVisible();

        const overflow = await page.evaluate(() => {
          const root = document.scrollingElement;
          const scrollWidth = root === null ? 0 : root.scrollWidth;
          return { scrollWidth, innerWidth: window.innerWidth };
        });

        expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
      });
    }
  });
}
