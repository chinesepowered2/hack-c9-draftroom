import { expect, test } from '@playwright/test';

test.describe('Demo story: Cloud9 vs LYON', () => {
  test('beat 1: scout answers the judge questions with real numbers', async ({ page }) => {
    await page.goto('/#scout');
    await expect(page.getByTestId('scout-view')).toBeVisible();
    await expect(page.getByTestId('scout-team-heading')).toContainText('LYON');
    await expect(page.getByTestId('filter-patch-window')).toHaveValue('2026-S3');

    await page.getByTestId('filter-side-blue').click();
    await page.getByTestId('filter-bucket-1').click();

    const banSection = page.getByTestId('section-ban-patterns');
    await expect(banSection).toBeVisible();
    await expect(banSection).toContainText('n=3');

    await expect(banSection).toContainText(/Vi[\s\S]{0,80}70\.2%/);
    await expect(banSection).toContainText(/Vi[\s\S]{0,80}(2\/3|2 of 3)/);
    await expect(banSection).toContainText(/Cassiopeia[\s\S]{0,80}63\.5%/);
    await expect(banSection).toContainText(/Cassiopeia[\s\S]{0,80}(2\/3|2 of 3)/);

    const firstPickSection = page.getByTestId('section-first-pick');
    await expect(firstPickSection).toBeVisible();
    await expect(firstPickSection).toContainText('Blue side openers');
    await expect(firstPickSection).toContainText('Blue n=62');
    await expect(firstPickSection).toContainText('Side games n=62');
  });

  test('beat 4: how-to-win card with evidence', async ({ page }) => {
    await page.goto('/#how-to-win');
    await expect(page.getByTestId('howto-view')).toBeVisible();
    await expect(page.getByTestId('howto-team-heading')).toContainText('LYON');

    const cards = page.locator('[data-testid^="howto-card-"]');
    const azirCard = cards.filter({ hasText: 'Azir' }).first();
    await expect(azirCard).toBeVisible();
    await expect(azirCard).toContainText('35%');
    await expect(azirCard).toContainText('8/23');
    await expect(azirCard).toContainText('25%');
    await expect(azirCard).toContainText('2/8');
    await expect(azirCard).toContainText('63%');
    await expect(azirCard).toContainText('5/8');
    await expect(azirCard).toContainText(/95% Wilson|CI/);
    await expect(azirCard.getByRole('button', { name: /Copy card/ })).toBeVisible();
  });

  test('offline resilience: scout renders LYON with text champion fallbacks', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
        void route.continue();
      } else {
        void route.abort();
      }
    });

    await page.goto('/#scout');
    await expect(page.getByTestId('scout-view')).toBeVisible();
    await expect(page.getByTestId('scout-team-heading')).toContainText('LYON');
    await expect(page.getByTestId('scout-view')).toContainText('Vi');
    await expect(page.getByTestId('scout-view')).toContainText('Cassiopeia');
    expect(pageErrors).toEqual([]);
  });

  test('beat 2: draft with recommendations and the win bar', async ({ page }) => {
    await page.goto('/#draft');
    const winBand = page.getByTestId('win-prob-band');
    await expect(winBand).toBeVisible();
    const initialWinText = (await winBand.innerText()).replace(/\s+/g, ' ').trim();
    expect(initialWinText).toContain('%');

    const search = page.getByTestId('champion-search');
    for (const name of ['Vi', 'Rumble', 'Azir']) {
      await search.fill(name);
      const tile = page.getByTestId(`champ-tile-${name}`);
      await expect(tile).toBeEnabled();
      await tile.click();
    }

    for (const name of ['Nautilus', 'Renekton', 'Ornn']) {
      await search.fill(name);
      await expect(page.getByTestId(`champ-tile-${name}`)).toBeEnabled();
      await page.keyboard.press('Enter');
    }
    await expect(page.getByTestId('series-game-1')).toContainText('6/20');

    await expect(winBand).not.toHaveText(initialWinText);
    await expect(winBand).toHaveText(/\d+(\.\d+)?%[\s\S]*\d+(\.\d+)?%/);
    await expect(page.getByTestId('win-prob-delta')).toBeVisible();

    await page.getByTestId('recs-tab-recommendations').click();
    await expect(page.getByTestId('recs-tab-recommendations')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    const recList = page.getByTestId('recs-list');
    await expect(recList).toBeVisible();
    const rows = recList.getByRole('listitem');
    await expect(rows).toHaveCount(5);
    for (let i = 0; i < 5; i++) {
      await expect(page.getByTestId(`rec-champion-${i}`)).toBeVisible();
      const row = rows.nth(i);
      await expect(row).toContainText(/BAN|PICK/i);
      await expect(row).toContainText(/\d/);
    }

    await page.getByTestId('rec-evidence-toggle-0').click();
    const evidence = page.getByTestId('rec-evidence-0');
    await expect(evidence).toBeVisible();
    await expect(evidence).toContainText('Opponent priority');
    await expect(evidence).toContainText('n=');
    await expect(evidence).toContainText('window');

    const appliedName = (await page.getByTestId('rec-champion-0').innerText()).trim();
    await page.getByTestId('rec-apply-0').click();
    await expect(page.getByTestId('pick-slot-blue-1')).toContainText(appliedName);

    const thinking = page.getByTestId('opponent-thinking');
    await expect(thinking).toBeVisible();
    await expect(thinking).toContainText('Opponent thinking');
  });

  test('beat 3: fearless lockouts in a real series and in the sandbox', async ({ page }) => {
    await page.goto('/#draft');

    const replaySelect = page.getByTestId('replay-series-select');
    await expect(replaySelect).toBeVisible();
    await replaySelect.selectOption('3000378');
    await expect(page.getByTestId('replay-view')).toBeVisible();
    await expect(page.getByTestId('replay-chip')).toContainText('G1');
    await expect(page.getByTestId('replay-step-counter')).toHaveText('Action 0/20');

    await page.getByTestId('replay-game-3').click();
    await expect(page.getByTestId('replay-chip')).toContainText('G3');
    await expect(page.getByTestId('replay-lockouts')).toBeVisible();
    const countText = await page.getByTestId('replay-lockout-count').innerText();
    expect(Number(countText.replace(/\D/g, ''))).toBeGreaterThan(0);
    await expect(page.getByTestId('replay-step-counter')).toBeVisible();
    await page.getByTestId('replay-next-btn').click();
    await expect(page.getByTestId('replay-step-counter')).toHaveText('Action 1/20');

    await page.getByTestId('replay-exit-btn').click();
    await expect(page.getByTestId('replay-view')).toHaveCount(0);

    await page.goto('/#draft');
    const search = page.getByTestId('champion-search');
    const actions = [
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
    for (const action of actions) {
      await search.fill(action.search);
      const tile = page.getByTestId(`champ-tile-${action.key}`);
      await expect(tile).toBeEnabled();
      await tile.click();
    }
    await expect(page.getByTestId('pick-slot-blue-1')).toContainText('Vi');
    await expect(page.getByTestId('finish-blue-btn')).toBeEnabled();
    await page.getByTestId('finish-blue-btn').click();
    await expect(page.getByTestId('series-game-2')).toContainText('0/20');

    await search.fill('Vi');
    await expect(page.getByTestId('lockout-tag-Vi')).toBeVisible();
    await expect(page.getByTestId('lockout-tag-Vi')).toContainText('Played G1 by C9');
    const viTile = page.getByTestId('champ-tile-Vi');
    await expect(viTile).toHaveAttribute('aria-disabled', 'true');
    await viTile.click({ force: true });
    await expect(page.getByTestId('series-game-2')).toContainText('0/20');
    await expect(page.getByTestId('ban-slot-0')).not.toContainText('Vi');
  });

  test('persistence: series planner autosave restores drafted champion after reload', async ({
    page,
  }) => {
    await page.goto('/#planner');
    await page.getByTestId('planner-new-name').fill('Demo story plan');
    await page.getByTestId('planner-create').click();
    await page.getByTestId('planner-open-picker').click();
    await page.getByTestId('champion-search').fill('Azir');
    await page.getByTestId('champ-tile-Azir').click();
    await expect(page.getByTestId('planner-action-champ-0')).toContainText('Azir');

    await page.reload();
    await expect(page.getByTestId('planner-plan-item')).toContainText('Demo story plan');
    await expect(page.getByTestId('planner-action-champ-0')).toContainText('Azir');
    await expect(page.getByTestId('planner-autosave')).toContainText('Autosaved locally');
  });

  test('beat 5: planner Bo5 branches with lockouts, prints and round-trips JSON', async ({
    page,
  }) => {
    const g1Actions = [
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

    const readStoredPlan = async (): Promise<unknown> => {
      const planJson = await page.evaluate(() => {
        const targetName = 'Demo story';
        const visit = (value: unknown): string | null => {
          if (Array.isArray(value)) {
            for (const item of value) {
              const hit = visit(item);
              if (hit !== null) return hit;
            }
            return null;
          }
          if (value !== null && typeof value === 'object') {
            const entries = Object.entries(value);
            const nameEntry = entries.find(([key]) => key === 'name');
            const formatEntry = entries.find(([key]) => key === 'format');
            if (nameEntry?.[1] === targetName && formatEntry !== undefined) {
              return JSON.stringify(value);
            }
            for (const [, child] of entries) {
              const hit = visit(child);
              if (hit !== null) return hit;
            }
          }
          return null;
        };
        for (let i = 0; i < window.localStorage.length; i++) {
          const key = window.localStorage.key(i);
          if (key === null) continue;
          const raw = window.localStorage.getItem(key);
          if (raw === null) continue;
          try {
            const parsed: unknown = JSON.parse(raw);
            const hit = visit(parsed);
            if (hit !== null) return hit;
          } catch {
            // Ignore non-JSON storage entries.
          }
        }
        return null;
      });
      if (planJson === null) {
        throw new Error('Stored plan "Demo story" was not found in localStorage');
      }
      const parsed: unknown = JSON.parse(planJson);
      return parsed;
    };

    const isVolatileKey = (key: string): boolean =>
      key === 'id' ||
      key === 'planId' ||
      key === 'nodeId' ||
      key === 'draftId' ||
      key === 'createdAt' ||
      key === 'updatedAt' ||
      key === 'timestamp' ||
      key === 'savedAt';

    const normalizePlan = (value: unknown): unknown => {
      if (Array.isArray(value)) {
        return value.map((item) => normalizePlan(item));
      }
      if (value !== null && typeof value === 'object') {
        const sortedEntries = Object.entries(value)
          .filter(([key]) => !isVolatileKey(key))
          .sort(([left], [right]) => left.localeCompare(right));
        const normalized: Record<string, unknown> = {};
        for (const [key, child] of sortedEntries) {
          if (key === 'draft' && typeof child === 'string') {
            try {
              const parsedDraft: unknown = JSON.parse(child);
              normalized[key] = normalizePlan(parsedDraft);
            } catch {
              normalized[key] = child;
            }
          } else {
            normalized[key] = normalizePlan(child);
          }
        }
        return normalized;
      }
      return value;
    };

    await page.goto('/#planner');
    await expect(page.getByTestId('planner-new-name')).toBeVisible();
    await page.getByTestId('planner-new-name').fill('Demo story');
    await page.getByTestId('planner-new-format').selectOption('bo5');
    await page.getByTestId('planner-create').click();
    await expect(page.getByTestId('planner-plan-item')).toContainText('Demo story');
    await expect(page.getByTestId('planner-node-editor')).toContainText('Game 1');

    await page.getByTestId('planner-open-picker').click();
    await expect(page.getByTestId('planner-picker-popover')).toBeVisible();
    const search = page.getByTestId('champion-search');
    for (const action of g1Actions) {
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

    await page.getByTestId('planner-open-picker').click();
    await search.fill('Vi');
    const lockedTile = page.getByTestId('champ-tile-Vi');
    await expect(lockedTile).toHaveAttribute('data-locked-out', 'true');
    await expect(lockedTile).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByTestId('lockout-tag-Vi')).toHaveText('Played G1 by C9');
    await page.getByTestId('planner-close-picker').click();
    await expect(page.getByTestId('planner-picker-popover')).toHaveCount(0);

    await page.getByTestId('planner-notes').fill('Force their Azir lockout');
    await expect(page.getByTestId('planner-autosave')).toContainText('Autosaved locally');

    await page.evaluate(() => {
      window.print = () => undefined;
    });
    await page.getByTestId('planner-print').click();
    await page.emulateMedia({ media: 'print' });
    const printSheet = page.getByTestId('print-sheet');
    await expect(printSheet).toBeVisible();
    await expect(printSheet).toContainText('Demo story');
    await expect(printSheet).toContainText('Force their Azir lockout');
    await page.emulateMedia({ media: 'screen' });

    const beforeImport = await readStoredPlan();
    expect(JSON.stringify(beforeImport)).toContain('Force their Azir lockout');
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('planner-export').click();
    const download = await downloadPromise;
    const tempPath = test.info().outputPath('demo-story-export.json');
    await download.saveAs(tempPath);
    await page.getByTestId('planner-import-input').setInputFiles(tempPath);
    await expect(page.getByTestId('planner-toast')).toContainText(
      'Imported plan "Demo story" from JSON.',
    );
    const afterImport = await readStoredPlan();
    expect(JSON.stringify(afterImport)).toContain('Force their Azir lockout');
    expect(normalizePlan(afterImport)).toEqual(normalizePlan(beforeImport));
  });
});
