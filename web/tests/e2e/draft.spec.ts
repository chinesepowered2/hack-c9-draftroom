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

        await expect(page.getByTestId('win-prob-status')).toHaveText('model not loaded');
        await expect(page.getByTestId('win-prob-blue')).toHaveText('--');
        await expect(page.getByTestId('finish-blue-btn')).toBeDisabled();

        const search = page.getByTestId('champion-search');

        // Draft all 20 actions of G1 by searching and clicking
        for (const action of G1_ACTIONS) {
            await search.fill(action.search);
            const tile = page.getByTestId(`champ-tile-${action.key}`);
            await expect(tile).toBeEnabled();
            await tile.click();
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
            await expect(page.getByTestId(`champ-tile-${champKey}`)).toBeDisabled();
            await expect(page.getByTestId(`lockout-tag-${champKey}`)).toHaveText('G1 C9');
        }

        for (const champKey of G1_RED_PICKS) {
            await expect(page.getByTestId(`champ-tile-${champKey}`)).toBeDisabled();
            await expect(page.getByTestId(`lockout-tag-${champKey}`)).toHaveText('G1 LYON');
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

        // Ctrl+Z undoes the second action via keyboard shortcut
        await page.keyboard.press('Control+z');
        await expect(page.getByTestId('series-game-1')).toContainText('1/20');

        // Switch to Scout tab via hash navigation and verify coming-soon panel
        await page.getByRole('tab', {name: 'Scout', exact: true}).click();
        await expect(page).toHaveURL(/#scout$/);
        await expect(page.getByRole('heading', {name: 'Scout', exact: true})).toBeVisible();
        await expect(page.getByText('Coming in this build', {exact: true})).toBeVisible();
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
});
