import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {describe, expect, it} from 'vitest';
import {
    DEFAULT_OPPONENT_ID,
    OUR_TEAM_ID,
    getChampionRolesMap,
    getTeamPlayersComfort,
    loadDraftRoomData,
} from './data.ts';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DATA_DIR = path.resolve(CURRENT_DIR, '../../public/data');

function createFsFetcher(dataDir: string): typeof fetch {
    return async (input: string | URL | Request): Promise<Response> => {
        const rawUrl =
            typeof input === 'string'
                ? input
                : input instanceof URL
                    ? input.pathname
                    : input.url;
        const filename = path.basename(rawUrl);
        const fullPath = path.join(dataDir, filename);
        try {
            const text = await readFile(fullPath, 'utf-8');
            return new Response(text, {
                status: 200,
                headers: {'content-type': 'application/json'},
            });
        } catch {
            return new Response('Not Found', {status: 404});
        }
    };
}

describe('live export integration (web/public/data)', () => {
    it('loads all real exported datasets cleanly with exact pinned counts and zero diagnostics', async () => {
        const data = await loadDraftRoomData('/data', createFsFetcher(PUBLIC_DATA_DIR));

        expect(data.source).toBe('live');
        expect(data.diagnostics).toEqual([]);

        expect(data.teams).toHaveLength(44);
        expect(data.champions).toHaveLength(156);
        expect(data.players).toHaveLength(282);

        expect(data.teamChamp.length).toBe(29434);
        expect(data.teamChamp.rows).toHaveLength(29434);
        expect(data.teamChamp.getRow(0)?.teamId).toBeTypeOf('string');
        expect(data.teamChamp.getCell(0, 'side')).toMatch(/^(blue|red)$/);

        expect(data.playerChamp.length).toBe(13176);
        expect(data.playerChamp.rows).toHaveLength(13176);
        expect(data.playerChamp.getRow(0)?.playerId).toBeTypeOf('string');
        expect(['top', 'jgl', 'mid', 'bot', 'sup']).toContain(
            data.playerChamp.getCell(0, 'primaryRole'),
        );

        expect(data.macroPaths.gridSize).toBe(24);
        expect(data.macroPaths.mapMax).toBe(15000);
        expect(data.macroPaths.entries.length).toBeGreaterThan(1000);

        expect(data.howToWin).toHaveLength(344);

        expect(data.demoSeries).not.toBeNull();
        expect(data.demoSeries?.seriesId).toBe('3000378');
        expect(data.demoSeries?.games).toHaveLength(4);
        for (const game of data.demoSeries?.games ?? []) {
            expect(game.actions).toHaveLength(20);
        }

        // Verify Cloud9 Kia (47351) and LYON (54198) teams and comfort pools
        const c9Team = data.teams.find((t) => t.id === OUR_TEAM_ID);
        const lyonTeam = data.teams.find((t) => t.id === DEFAULT_OPPONENT_ID);
        expect(c9Team?.name).toBe('Cloud9 Kia');
        expect(lyonTeam?.name).toBe('LYON');

        const c9Comfort = getTeamPlayersComfort(data, OUR_TEAM_ID, 'blue');
        const lyonComfort = getTeamPlayersComfort(data, DEFAULT_OPPONENT_ID, 'red');
        expect(c9Comfort).toHaveLength(5);
        expect(lyonComfort).toHaveLength(5);
        for (const player of [...c9Comfort, ...lyonComfort]) {
            expect(player.champions.length).toBeGreaterThanOrEqual(5);
        }

        const rolesMap = getChampionRolesMap(data);
        expect(rolesMap.size).toBeGreaterThanOrEqual(150);
    });
});
