import {expect, test} from '@playwright/test';

interface DraftActionStep {
    readonly search: string;
    readonly key: string;
}

// 20 actions in exact pro order:
// Ban1 (0..5), Pick1 (6..11), Ban2 (12..15), Pick2 (16..19)
const G1_ACTIONS: readonly DraftActionStep[] = [
    // Ban Phase 1: B1, R1, B2, R2, B3, R3
    {search: "K'Sante", key: 'KSante'},
    {search: 'Renekton', key: 'Renekton'},
    {search: 'Gnar', key: 'Gnar'},
    {search: 'Aatrox', key: 'Aatrox'},
    {search: 'Jax', key: 'Jax'},
    {search: 'Ornn', key: 'Ornn'},
    // Pick Phase 1: B1, R1, R2, B2, B3, R3
    {search: 'Vi', key: 'Vi'},
    {search: 'Sejuani', key: 'Sejuani'},
    {search: 'Lee Sin', key: 'LeeSin'},
    {search: 'Maokai', key: 'Maokai'},
    {search: 'Azir', key: 'Azir'},
    {search: 'Orianna', key: 'Orianna'},
    // Ban Phase 2: R4, B4, R5, B5
    {search: 'Ahri', key: 'Ahri'},
    {search: 'Corki', key: 'Corki'},
    {search: 'Taliyah', key: 'Taliyah'},
    {search: 'Sylas', key: 'Sylas'},
    // Pick Phase 2: R4, B4, B5, R5
    {search: 'Jinx', key: 'Jinx'},
    {search: 'Varus', key: 'Varus'},
    {search: 'Rell', key: 'Rell'},
    {search: 'Nautilus', key: 'Nautilus'},
];

const G1_BLUE_PICKS: readonly string[] = ['Vi', 'Maokai', 'Azir', 'Varus', 'Rell'];
const G1_RED_PICKS: readonly string[] = ['Sejuani', 'LeeSin', 'Orianna', 'Jinx', 'Nautilus'];
const G1_BANS: readonly string[] = [
    'KSante',
    'Renekton',
    'Gnar',
    'Aatrox',
    'Jax',
    'Ornn',
    'Ahri',
    'Corki',
    'Taliyah',
    'Sylas',
];

test.describe('Draft Room Fearless Draft board', () => {
    test('loads live GRID data (156 champions, C9 vs LYON), completes G1 draft, applies exact 10 global lockouts in G2, and supports undo/redo', async ({
                                                                                                                                                            page,
                                                                                                                                                        }) => {
        await page.goto('/');

        // Verify shell, LIVE GRID DATA chip, 156 champions, default LYON opponent, and real pools
        const liveChip = page.getByTestId('live-chip');
        await expect(liveChip).toHaveText('LIVE GRID DATA');
        await expect(liveChip).toHaveAttribute('data-degraded', 'false');
        await expect(page.getByTestId('legal-count')).toHaveText('156 legal');
        await expect(page.getByTestId('champion-grid').getByRole('listitem')).toHaveCount(156);
        await expect(page.getByLabel('Opponent team')).toHaveValue('54198');
        await expect(page.getByTestId('remaining-pools-blue')).toContainText('Blaber');
        await expect(page.getByTestId('remaining-pools-red')).toContainText('Inspired');

        await expect(page.getByTestId('win-prob-blue')).toContainText('%');
        await expect(page.getByTestId('win-prob-status')).toHaveCount(0);
        await expect(page.getByTestId('finish-blue-btn')).toBeDisabled();

        const search = page.getByTestId('champion-search');

        // Draft all 20 actions of G1 by searching and clicking
        for (const [index, action] of G1_ACTIONS.entries()) {
            await search.fill(action.search);
            const tile = page.getByTestId(`champ-tile-${action.key}`);
            await expect(tile).toBeEnabled();
            await tile.click();
            if (index === 0) {
                await expect(page.getByTestId('win-prob-blue')).toContainText('%');
                await expect(page.getByTestId('win-prob-status')).toHaveCount(0);
            }
        }

        // After 20 actions, finish buttons activate and last delta chip shows Nautilus
        await expect(page.getByTestId('finish-blue-btn')).toBeEnabled();
        await expect(page.getByTestId('finish-red-btn')).toBeEnabled();
        await expect(page.getByTestId('win-prob-delta')).toContainText('Nautilus');

        // Finish G1 with Blue (Cloud9 Kia) winning
        await page.getByTestId('finish-blue-btn').click();

        // Verify score is 1 - 0 and G2 is active and empty
        await expect(page.getByTestId('series-score')).toContainText('1 - 0');
        await expect(page.getByTestId('series-game-2')).toHaveAttribute('aria-current', 'step');
        await expect(page.getByTestId('series-game-2')).toContainText('0/20');

        // Verify EXACTLY 10 champions are globally locked out in G2
        const lockedTiles = page.locator('[data-locked-out="true"]');
        await expect(lockedTiles).toHaveCount(10);

        for (const champKey of G1_BLUE_PICKS) {
            await expect(page.getByTestId(`champ-tile-${champKey}`)).toHaveAttribute(
                'aria-disabled',
                'true',
            );
            await expect(page.getByTestId(`lockout-tag-${champKey}`)).toHaveText('Played G1 by C9');
        }

        for (const champKey of G1_RED_PICKS) {
            await expect(page.getByTestId(`champ-tile-${champKey}`)).toHaveAttribute(
                'aria-disabled',
                'true',
            );
            await expect(page.getByTestId(`lockout-tag-${champKey}`)).toHaveText(
                'Played G1 by LYON',
            );
        }

        // All 10 bans from G1 are legal again in G2 (bans never consume)
        for (const champKey of G1_BANS) {
            await expect(page.getByTestId(`champ-tile-${champKey}`)).toBeEnabled();
            await expect(page.getByTestId(`champ-tile-${champKey}`)).toHaveAttribute(
                'data-locked-out',
                'false',
            );
        }

        // Undo crosses game boundary back into unfinished G1 (20/20)
        await page.getByTestId('undo-btn').click();
        await expect(page.getByTestId('series-score')).toContainText('0 - 0');
        await expect(page.getByTestId('series-game-1')).toContainText('20/20');
        await expect(page.getByTestId('finish-blue-btn')).toBeEnabled();
        await expect(page.locator('[data-locked-out="true"]')).toHaveCount(0);

        // Undo again removes action 20 (Nautilus)
        await page.getByTestId('undo-btn').click();
        await expect(page.getByTestId('series-game-1')).toContainText('19/20');
        await expect(page.getByTestId('finish-blue-btn')).toBeDisabled();
        await expect(page.getByTestId('champ-tile-Nautilus')).toBeEnabled();

        // Redo restores action 20 and G2 lockouts
        await page.getByTestId('redo-btn').click();
        await page.getByTestId('redo-btn').click();
        await expect(page.getByTestId('series-score')).toContainText('1 - 0');
        await expect(page.locator('[data-locked-out="true"]')).toHaveCount(10);
    });

    test('supports keyboard-only drafting and hash view switching', async ({page}) => {
        await page.goto('/');
        await expect(page.getByTestId('live-chip')).toHaveText('LIVE GRID DATA');

        const search = page.getByTestId('champion-search');
        await search.focus();

        // Type "Azir" + Enter -> bans Azir in B1
        await search.fill('Azir');
        await page.keyboard.press('Enter');
        await expect(page.getByTestId('ban-slot-0')).toContainText('Azir');

        // ArrowDown + Enter selects the second legal champion without typing
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('Enter');
        await expect(page.getByTestId('series-game-1')).toContainText('2/20');

        // Ctrl+Z is ignored while a form field is focused
        await search.focus();
        await page.keyboard.press('Control+z');
        await expect(page.getByTestId('series-game-1')).toContainText('2/20');

        // Ctrl+Z undoes the second action via keyboard shortcut once focus leaves the input
        await search.blur();
        await page.keyboard.press('Control+z');
        await expect(page.getByTestId('series-game-1')).toContainText('1/20');

        // Switch to Scout tab via hash navigation and back to Draft
        const scoutTab = page.getByRole('link', {name: 'Scout', exact: true});
        await scoutTab.click();
        await expect(page).toHaveURL(/#scout$/);
        await expect(scoutTab).toHaveAttribute('aria-current', 'page');
        await expect(page.getByTestId('champion-grid')).toHaveCount(0);

        const draftTab = page.getByRole('link', {name: 'Draft', exact: true});
        await draftTab.click();
        await expect(page).toHaveURL(/#draft$/);
        await expect(draftTab).toHaveAttribute('aria-current', 'page');
        await expect(page.getByTestId('series-game-1')).toContainText('1/20');
    });

    test('falls back to demo fixture when manifest.json is missing', async ({page}) => {
        await page.route('**/data/manifest.json', async (route) => {
            await route.fulfill({status: 404, body: 'Not Found'});
        });

        await page.goto('/');
        await expect(page.getByTestId('fixture-chip')).toHaveText('demo fixture data');
        await expect(page.getByTestId('legal-count')).toHaveText('40 legal');
        await expect(page.getByTestId('champion-grid').getByRole('listitem')).toHaveCount(40);
    });

    test('shows degraded tooltip on LIVE GRID DATA chip when an optional dataset fails', async ({
                                                                                                    page,
                                                                                                }) => {
        await page.route('**/data/macro_paths.json', async (route) => {
            await route.fulfill({status: 500, body: 'Server Error'});
        });

        await page.goto('/');
        const liveChip = page.getByTestId('live-chip');
        await expect(liveChip).toHaveText('LIVE GRID DATA');
        await expect(liveChip).toHaveAttribute('data-degraded', 'true');
        const title = await liveChip.getAttribute('title');
        expect(title).toContain('macro_paths.json');
    });

    test('supports per-game first selection toggle, locks after action 1, and carries default into next game', async ({
        page,
    }) => {
        await page.goto('/');
        await expect(page.getByTestId('live-chip')).toHaveText('LIVE GRID DATA');

        const firstBlue = page.getByTestId('first-selection-blue');
        const firstRed = page.getByTestId('first-selection-red');
        await expect(firstBlue).toHaveAttribute('aria-pressed', 'true');
        await expect(firstRed).toHaveAttribute('aria-pressed', 'false');
        await expect(page.getByTestId('series-game-1')).toContainText('G1: C9 blue, first sel. C9');

        // Switch G1 first selection to Red (LYON) before action 1
        await firstRed.click();
        await expect(firstRed).toHaveAttribute('aria-pressed', 'true');
        await expect(page.getByTestId('series-game-1')).toContainText('G1: C9 blue, first sel. LYON');
        await expect(page.getByTestId('turn-banner')).toContainText('LYON: BAN 1');
        await expect(page.getByText('Ban Phase 2 (4 slots: Blue bans first)')).toBeVisible();

        // Draft action 1 -> first selection locks
        const search = page.getByTestId('champion-search');
        await search.fill('Azir');
        await page.getByTestId('champ-tile-Azir').click();
        await expect(page.getByTestId('ban-slot-0')).toContainText('R1');
        await expect(page.getByTestId('ban-slot-0')).toContainText('Azir');
        await expect(firstBlue).toBeDisabled();
        await expect(firstRed).toBeDisabled();
        await expect(page.getByTestId('first-selection-locked')).toHaveText('Locked');

        // Undo action 1 -> first selection unlocks again
        await page.getByTestId('undo-btn').click();
        await expect(firstBlue).toBeEnabled();
        await expect(firstRed).toBeEnabled();
        await expect(firstRed).toHaveAttribute('aria-pressed', 'true');

        // Complete all 20 actions of G1 under red-first and finish G1
        for (const action of G1_ACTIONS) {
            await search.fill(action.search);
            const tile = page.getByTestId(`champ-tile-${action.key}`);
            await tile.click();
        }
        await page.getByTestId('finish-blue-btn').click();

        // G2 inherits previous game's first selection (Red / LYON) and is editable before G2 action 1
        await expect(page.getByTestId('series-game-2')).toContainText('G2: C9 blue, first sel. LYON');
        await expect(firstRed).toHaveAttribute('aria-pressed', 'true');
        await expect(firstBlue).toBeEnabled();

        // Toggle G2 to Blue first selection
        await firstBlue.click();
        await expect(firstBlue).toHaveAttribute('aria-pressed', 'true');
        await expect(page.getByTestId('series-game-2')).toContainText('G2: C9 blue, first sel. C9');
    });

    test('replays real LCS Split 3 Playoffs series with keyboard/button/auto stepping and restores sandbox on exit', async ({
        page,
    }) => {
        await page.goto('/');
        await expect(page.getByTestId('live-chip')).toHaveText('LIVE GRID DATA');

        // Make 2 sandbox actions first to verify restoration on exit
        const search = page.getByTestId('champion-search');
        await search.fill('Azir');
        await page.getByTestId('champ-tile-Azir').click();
        await search.fill('Vi');
        await page.getByTestId('champ-tile-Vi').click();
        await expect(page.getByTestId('series-game-1')).toContainText('2/20');

        // Open Replay mode via the Draft view header picker
        const replaySelect = page.getByTestId('replay-series-select');
        await expect(replaySelect).toContainText('C9 Kia vs LYON, Split 3 Playoffs');
        await replaySelect.selectOption('3000378');

        // Verify visible replay chip, series strip score, and red-first G1 setup
        await expect(page.getByTestId('replay-chip')).toHaveText(
            'REPLAY: LCS Split 3 Playoffs 2026, G1',
        );
        await expect(page.getByTestId('replay-series-score')).toContainText('3 - 1');
        await expect(page.getByTestId('replay-game-1')).toContainText('C9 red, first sel. C9');
        await expect(page.getByTestId('replay-game-2')).toContainText('C9 blue, first sel. LYON');
        await expect(page.getByTestId('replay-step-counter')).toHaveText('Action 0/20');
        await expect(page.getByTestId('replay-prev-btn')).toBeDisabled();

        // Space = next action in replay (G1 action 1: Red Ban 1 Olaf)
        await page.keyboard.press('Space');
        await expect(page.getByTestId('replay-step-counter')).toHaveText('Action 1/20');
        await expect(page.getByTestId('ban-slot-0')).toContainText('R1');
        await expect(page.getByTestId('ban-slot-0')).toContainText('Olaf');

        // Right arrow = next action (G1 action 2: Blue Ban 1 Vi)
        await page.keyboard.press('ArrowRight');
        await expect(page.getByTestId('replay-step-counter')).toHaveText('Action 2/20');
        await expect(page.getByTestId('ban-slot-1')).toContainText('B1');
        await expect(page.getByTestId('ban-slot-1')).toContainText('Vi');

        // Left arrow = previous action
        await page.keyboard.press('ArrowLeft');
        await expect(page.getByTestId('replay-step-counter')).toHaveText('Action 1/20');

        // Next and Prev buttons
        await page.getByTestId('replay-next-btn').click();
        await expect(page.getByTestId('replay-step-counter')).toHaveText('Action 2/20');
        await page.getByTestId('replay-prev-btn').click();
        await expect(page.getByTestId('replay-step-counter')).toHaveText('Action 1/20');

        // Auto-play (1.5s interval) advances and can be paused
        const autoBtn = page.getByTestId('replay-auto-btn');
        await autoBtn.click();
        await expect(autoBtn).toHaveText('Pause');
        await expect(page.getByTestId('replay-step-counter')).toHaveText('Action 2/20', {
            timeout: 4000,
        });
        await autoBtn.click();
        await expect(autoBtn).toHaveText('Auto (1.5s)');

        // Jump to Game 2: C9 is Blue, LYON is Red, 10 Fearless lockouts active from G1
        await page.getByTestId('replay-game-2').click();
        await expect(page.getByTestId('replay-chip')).toHaveText(
            'REPLAY: LCS Split 3 Playoffs 2026, G2',
        );
        await expect(page.getByTestId('replay-lockout-count')).toHaveText('n=10 locked out');
        await expect(page.getByTestId('pick-column-blue')).toContainText('Cloud9 Kia');
        await expect(page.getByTestId('pick-column-red')).toContainText('LYON');

        // Exit replay restores the sandbox draft intact
        await page.getByTestId('replay-exit-btn').click();
        await expect(page.getByTestId('replay-view')).toHaveCount(0);
        await expect(page.getByTestId('series-game-1')).toContainText('2/20');
        await expect(page.getByTestId('ban-slot-0')).toContainText('Azir');
        await expect(page.getByTestId('ban-slot-1')).toContainText('Vi');
    });

    test('recommendations panel lists top 5 after 6 bans, applies first, expands evidence, and shows opponent thinking', async ({
        page,
    }) => {
        await page.goto('/');
        await expect(page.getByTestId('live-chip')).toHaveText('LIVE GRID DATA');
        await expect(page.getByTestId('win-prob-blue')).toContainText('%');

        const search = page.getByTestId('champion-search');
        for (const action of G1_ACTIONS.slice(0, 6)) {
            await search.fill(action.search);
            await page.getByTestId(`champ-tile-${action.key}`).click();
        }

        await expect(page.getByTestId('recs-tab-recommendations')).toHaveAttribute(
            'aria-selected',
            'true',
        );
        const recItems = page.getByTestId('recs-list').getByRole('listitem');
        await expect(recItems).toHaveCount(5);
        await expect(page.getByTestId('rec-score-0')).toContainText(/\d/);
        await expect(page.getByTestId('rec-score-bar-0')).toBeVisible();

        await page.getByTestId('rec-evidence-toggle-0').click();
        const evidence = page.getByTestId('rec-evidence-0');
        await expect(evidence).toBeVisible();
        await expect(evidence).toContainText('n=');
        await expect(evidence).toContainText('Win delta');
        await expect(evidence).toContainText('%');
        await expect(evidence).toContainText('before ');
        await expect(evidence).toContainText('after ');
        await expect(evidence).toContainText('Counter risk');
        await expect(evidence).toContainText('Our comfort');

        const appliedName = (await page.getByTestId('rec-champion-0').innerText()).trim();
        await page.getByTestId('rec-apply-0').click();
        await expect(page.getByTestId('pick-slot-blue-1')).toContainText(appliedName);

        await expect(page.getByTestId('opponent-thinking')).toContainText(
            'Opponent thinking: most likely',
        );
        await expect(page.getByTestId('opponent-thinking')).toContainText('(n=');

        await page.getByTestId('recs-tab-recommendations').focus();
        await page.keyboard.press('ArrowRight');
        await expect(page.getByTestId('recs-tab-pools')).toHaveAttribute('aria-selected', 'true');
    });

    test('recommendation weights presets persist and keyboard R cycles then Enter applies', async ({
        page,
    }) => {
        await page.goto('/');
        const search = page.getByTestId('champion-search');
        for (const action of G1_ACTIONS.slice(0, 6)) {
            await search.fill(action.search);
            await page.getByTestId(`champ-tile-${action.key}`).click();
        }

        await page.getByTestId('recs-weights-button').click();
        const popover = page.getByTestId('recs-weights-popover');
        await expect(popover).toBeVisible();
        await expect(page.getByTestId('recs-preset-standard')).toHaveAttribute(
            'aria-pressed',
            'true',
        );
        await expect(page.getByTestId('recs-weights-values')).toContainText(
            'Opponent priority ban',
        );
        await expect(page.getByTestId('recs-weights-values')).toContainText('1.00');

        await page.getByTestId('recs-preset-denial-heavy').click();
        await expect(page.getByTestId('recs-preset-denial-heavy')).toHaveAttribute(
            'aria-pressed',
            'true',
        );
        await expect(page.getByTestId('recs-weights-values')).toContainText('1.80');
        const stored = await page.evaluate(() =>
            window.localStorage.getItem('draftroom.recs.weightsPreset'),
        );
        expect(stored).toBe('denial-heavy');

        await page.keyboard.press('Escape');
        await expect(popover).toHaveCount(0);

        await page.keyboard.press('r');
        await expect(page.getByTestId('rec-apply-0')).toBeFocused();
        await page.keyboard.press('r');
        await expect(page.getByTestId('rec-apply-1')).toBeFocused();
        const appliedName = (await page.getByTestId('rec-champion-1').innerText()).trim();
        await page.keyboard.press('Enter');
        await expect(page.getByTestId('pick-slot-blue-1')).toContainText(appliedName);
    });
});
