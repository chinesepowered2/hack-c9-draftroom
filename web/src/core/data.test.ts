import {describe, expect, it} from 'vitest';
import {
    DEFAULT_OPPONENT_ID,
    DEV_FIXTURE_DATA,
    FEARLESS_SHIFT_COLUMNS,
    OUR_TEAM_ID,
    PLAYER_CHAMP_COLUMNS,
    TEAM_CHAMP_COLUMNS,
    championIconUrl,
    getChampionRolesMap,
    getTeamPlayersComfort,
    loadDraftRoomData,
    mapPipelineRole,
    parseChampions,
    parseDemoSeries,
    parseFearlessShift,
    parseFirstPick,
    parseFlex,
    parseHowToWin,
    parseMacroObjectives,
    parseMacroPaths,
    parseManifest,
    parsePlayerChampTable,
    parsePlayers,
    parseTargetBans,
    parseTeamChampTable,
    parseTeams,
} from './data.ts';
import type {PlayerRecord} from './data.ts';

function mockFetch(
    routes: Readonly<Record<string, { status: number; body: unknown; contentType?: string }>>,
): typeof fetch {
    return (input: string | URL | Request): Promise<Response> => {
        const url =
            typeof input === 'string'
                ? input
                : input instanceof URL
                    ? input.toString()
                    : input.url;
        const entry = routes[url];
        if (entry === undefined) {
            return Promise.resolve(new Response('Not Found', {status: 404}));
        }
        const headers = new Headers({
            'content-type': entry.contentType ?? 'application/json',
        });
        const text = typeof entry.body === 'string' ? entry.body : JSON.stringify(entry.body);
        return Promise.resolve(new Response(text, {status: entry.status, headers}));
    };
}

function makeValidManifest(overrides: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
    return {
        coverage: {
            byLeagueYear: [{league: 'LCS', year: 2026, series: 75, games: 212}],
            champions: 156,
            games: 1697,
            players: 282,
            series: 728,
            teams: 44,
        },
        ddVersion: '16.24.1',
        demoSeriesId: '',
        fearlessFindings: [
            {
                league: 'LCS',
                year: 2026,
                seriesN: 74,
                sameTeamReusePicks: 0,
                oppTeamReusePicks: 0,
                totalLatePicks: 1370,
                variant: 'global',
            },
        ],
        fileSizes: {'teams.json': 1024},
        generatedAt: '2026-12-16T02:35:26Z',
        lcs2026FearlessVariant: 'global',
        patchWindows: [
            {
                id: '2026-S3',
                games: 212,
                minDate: '2026-07-01',
                maxDate: '2026-10-01',
                patches: ['16.17'],
            },
        ],
        pruned: false,
        prunedRows: 0,
        rulesFindings: {lcs_2026_fearless_variant: 'global'},
        ...overrides,
    };
}

describe('role boundary mapping', () => {
    it('maps pipeline roles to rules engine Role union and rejects unknown values', () => {
        expect(mapPipelineRole('top')).toBe('top');
        expect(mapPipelineRole('jungle')).toBe('jgl');
        expect(mapPipelineRole('mid')).toBe('mid');
        expect(mapPipelineRole('bot')).toBe('bot');
        expect(mapPipelineRole('support')).toBe('sup');
        expect(mapPipelineRole('jgl')).toBeNull();
        expect(mapPipelineRole('sup')).toBeNull();
        expect(mapPipelineRole('unassigned')).toBe('unassigned');
        expect(mapPipelineRole(null)).toBeNull();
        expect(mapPipelineRole(42)).toBeNull();
    });
});

describe('dev fixture and selectors', () => {
    it('provides a complete dev fixture matching the real schema with >= 20 champions and two 5-player teams', () => {
        expect(DEV_FIXTURE_DATA.source).toBe('fixture');
        expect(DEV_FIXTURE_DATA.diagnostics).toEqual([]);
        expect(DEV_FIXTURE_DATA.champions.length).toBe(40);
        expect(DEV_FIXTURE_DATA.teams.map((t) => t.id)).toEqual([OUR_TEAM_ID, 'demo-opp']);
        expect(DEV_FIXTURE_DATA.teams.map((t) => t.name)).toEqual(['Cloud9 Kia', 'Demo Opponent']);

        const c9Players = getTeamPlayersComfort(DEV_FIXTURE_DATA, OUR_TEAM_ID, 'blue');
        const oppPlayers = getTeamPlayersComfort(DEV_FIXTURE_DATA, 'demo-opp', 'red');
        expect(c9Players).toHaveLength(5);
        expect(oppPlayers).toHaveLength(5);
        expect(c9Players.map((p) => p.role)).toEqual(['top', 'jgl', 'mid', 'bot', 'sup']);
        expect(c9Players[0]?.champions.length).toBeGreaterThanOrEqual(4);

        const roleMap = getChampionRolesMap(DEV_FIXTURE_DATA);
        expect(roleMap.get('KSante')).toEqual(['top']);
        expect(roleMap.get('Poppy')).toEqual(['jgl', 'sup', 'top']);

        expect(championIconUrl('16.24.1', 'LeeSin')).toBe(
            'https://ddragon.leagueoflegends.com/cdn/16.24.1/img/champion/LeeSin.png',
        );
    });

    it('selects the latest active starter per role when a team has historical roster swaps', () => {
        const players: readonly PlayerRecord[] = [
            {id: 'old-mid', name: 'OldMid', teamId: OUR_TEAM_ID, primaryRole: 'mid', games: 100, wins: 60},
            {id: 'new-mid', name: 'NewMid', teamId: OUR_TEAM_ID, primaryRole: 'mid', games: 30, wins: 20},
        ];
        const data = {
            ...DEV_FIXTURE_DATA,
            players,
            playerChamp: parsePlayerChampTable({
                columns: PLAYER_CHAMP_COLUMNS,
                rows: [
                    ['old-mid', 'mid', 'Azir', '16.5', '2026-S2', 12, 8, 9.5, 6.2],
                    ['new-mid', 'mid', 'Orianna', '16.17', '2026-S3', 5, 4, 4.9, 3.9],
                    ['new-mid', 'mid', 'Ahri', '16.17', '2026-S3', 2, 1, 1.9, 0.9],
                ],
            }).table,
        };

        const comfort = getTeamPlayersComfort(data, OUR_TEAM_ID, 'blue');
        expect(comfort).toHaveLength(1);
        expect(comfort[0]?.playerId).toBe('new-mid');
        expect(comfort[0]?.champions).toEqual(['Orianna']);
    });

    it('treats unknown and unparsable patch windows as lowest so they cannot displace the current starter', () => {
        const players: readonly PlayerRecord[] = [
            {id: 'unknown-mid', name: 'UnknownMid', teamId: OUR_TEAM_ID, primaryRole: 'mid', games: 200, wins: 120},
            {id: 'current-mid', name: 'CurrentMid', teamId: OUR_TEAM_ID, primaryRole: 'mid', games: 5, wins: 4},
        ];
        const data = {
            ...DEV_FIXTURE_DATA,
            players,
            playerChamp: parsePlayerChampTable({
                columns: PLAYER_CHAMP_COLUMNS,
                rows: [
                    ['unknown-mid', 'mid', 'Azir', '16.5', 'unknown', 12, 8, 9.5, 6.2],
                    ['current-mid', 'mid', 'Orianna', '16.17', '2026-S3', 5, 4, 4.9, 3.9],
                ],
            }).table,
        };

        const comfort = getTeamPlayersComfort(data, OUR_TEAM_ID, 'blue');
        expect(comfort).toHaveLength(1);
        expect(comfort[0]?.playerId).toBe('current-mid');
    });
});

describe('individual dataset parsers', () => {
    it('parseManifest accepts valid export.py shape and rejects malformed payloads', () => {
        const ok = parseManifest(makeValidManifest());
        expect(ok.error).toBeNull();
        expect(ok.value?.ddVersion).toBe('16.24.1');
        expect(ok.value?.coverage.games).toBe(1697);
        expect(ok.value?.lcs2026FearlessVariant).toBe('global');

        const bad = parseManifest({ddVersion: '16.24.1'});
        expect(bad.value).toBeNull();
        expect(bad.error).not.toBeNull();

        const badVariant = parseManifest(makeValidManifest({lcs2026FearlessVariant: 'invalid'}));
        expect(badVariant.error).toBeNull();
        expect(badVariant.value?.lcs2026FearlessVariant).toBe('global');
        expect(badVariant.note).toContain('defaulted to global');
    });

    it('parseTeams keeps valid rows and counts malformed rows', () => {
        const res = parseTeams([
            {id: '47351', name: 'Cloud9 Kia', games: 142, wins: 90, latestPatch: '16.17', leagues: ['LCS 2026']},
            {id: 'bad', name: 'MissingGames'},
            'not-an-object',
        ]);
        expect(res.error).toBeNull();
        expect(res.items).toHaveLength(1);
        expect(res.items[0]?.id).toBe('47351');
        expect(res.rejected).toBe(2);

        expect(parseTeams({not: 'array'}).error).not.toBeNull();
    });

    it('parsePlayers maps pipeline roles, keeps unassigned rows, and rejects invalid roles', () => {
        const res = parsePlayers([
            {id: '24165', name: 'Blaber', teamId: '47351', primaryRole: 'jungle', games: 142, wins: 90},
            {id: '24843', name: 'Vulcan', teamId: '47351', primaryRole: 'support', games: 142, wins: 90},
            {id: 'unassigned-1', name: 'Unassigned', teamId: '47351', primaryRole: 'unassigned', games: 1, wins: 0},
            {id: 'bad-role', name: 'Bad', teamId: '47351', primaryRole: 'coach', games: 1, wins: 0},
        ]);
        expect(res.error).toBeNull();
        expect(res.items).toHaveLength(3);
        expect(res.items[0]?.primaryRole).toBe('jgl');
        expect(res.items[1]?.primaryRole).toBe('sup');
        expect(res.items[2]?.primaryRole).toBe('unassigned');
        expect(res.rejected).toBe(1);
    });

    it('parseChampions keeps valid champions and rejects malformed entries', () => {
        const res = parseChampions([
            {id: 'uuid-1', name: 'Aatrox', ddKey: 'Aatrox', partype: 'Blood Well', resource: 'fury', tags: ['Fighter']},
            {id: 'uuid-2', name: 'Broken', ddKey: 'Broken', partype: 'Mana', resource: 'mana', tags: [123]},
        ]);
        expect(res.error).toBeNull();
        expect(res.items).toHaveLength(1);
        expect(res.items[0]?.ddKey).toBe('Aatrox');
        expect(res.rejected).toBe(1);
    });

    it('parseTeamChampTable decodes columnar rows, supports reordered columns, and rejects malformed rows', () => {
        const reversedCols = [...TEAM_CHAMP_COLUMNS].reverse();
        const validRow = ['47351', 'champ-1', '16.17', '2026-S3', 'blue', '1', 3, 1, 2, 4, 2.5, 0.8, 1.7, 3.3];
        const reversedRow = [...validRow].reverse();
        const malformedSide = [...validRow];
        malformedSide[4] = 'purple';

        const res = parseTeamChampTable({
            columns: reversedCols,
            rows: [reversedRow, [...malformedSide].reverse(), 'bad-row'],
        });
        expect(res.error).toBeNull();
        expect(res.rejected).toBe(2);
        expect(res.table.length).toBe(1);
        expect(res.table.getCell(0, 'teamId')).toBe('47351');
        expect(res.table.getCell(0, 'side')).toBe('blue');
        expect(res.table.getCell(0, 'bucket')).toBe('1');
        expect(res.table.getCell(0, 'rwGames')).toBe(3.3);
        expect(res.table.getCell(99, 'teamId')).toBeUndefined();
        expect(res.table.getRow(0)?.picks).toBe(3);
        expect([...res.table.iterRows()]).toHaveLength(1);

        const missingCol = parseTeamChampTable({columns: ['teamId'], rows: []});
        expect(missingCol.error).toContain('Missing required column');
    });

    it('parsePlayerChampTable decodes columnar rows, maps primaryRole, and rejects malformed rows', () => {
        const res = parsePlayerChampTable({
            columns: PLAYER_CHAMP_COLUMNS,
            rows: [
                ['24165', 'jungle', 'vi-id', '16.17', '2026-S3', 6, 4, 5.5, 3.8],
                ['24843', 'support', 'ali-id', '16.17', '2026-S3', 5, 3, 4.4, 2.7],
                ['bad-1', 'coach', 'vi-id', '16.17', '2026-S3', 1, 0, 1, 0],
                ['bad-2', 'top', 'ks-id', '16.17', '2026-S3', Number.NaN, 0, 1, 0],
            ],
        });
        expect(res.error).toBeNull();
        expect(res.rejected).toBe(2);
        expect(res.table.length).toBe(2);
        expect(res.table.getCell(0, 'primaryRole')).toBe('jgl');
        expect(res.table.getCell(1, 'primaryRole')).toBe('sup');
        expect(res.table.getRow(0)?.games).toBe(6);
        expect([...res.table.iterRows()].map((r) => r.playerId)).toEqual(['24165', '24843']);
    });

    it('parseFlex maps nested roles and rejects malformed rows', () => {
        const res = parseFlex([
            {
                championId: 'c-1',
                name: 'Xin Zhao',
                totalGames: 100,
                roles: [
                    {role: 'jungle', games: 98, wins: 50, share: 0.98},
                    {role: 'support', games: 2, wins: 0, share: 0.02},
                ],
            },
            {
                championId: 'c-2',
                name: 'Broken',
                totalGames: 10,
                roles: [{role: 'invalid', games: 10, wins: 5, share: 1}],
            },
        ]);
        expect(res.error).toBeNull();
        expect(res.items).toHaveLength(1);
        expect(res.items[0]?.roles.map((r) => r.role)).toEqual(['jgl', 'sup']);
        expect(res.rejected).toBe(1);
    });

    it('parseFearlessShift decodes playerPoolDepth and columnar teamShifts and counts rejections', () => {
        const res = parseFearlessShift({
            playerPoolDepth: [
                {
                    playerId: '24165',
                    name: 'Blaber',
                    teamId: '47351',
                    primaryRole: 'jungle',
                    totalGames: 142,
                    uniqueChamps: 20,
                    champsG1: 12,
                    champsG2: 11,
                    champsG3Plus: 10,
                    g3PlusGames: 40,
                    comfortChampsN: 14,
                },
                {playerId: 'bad'},
            ],
            teamShiftColumns: FEARLESS_SHIFT_COLUMNS,
            teamShifts: [
                ['47351', '3+', 'vi-id', 5, 2, 4, 20, 0.25, 0.1, 3.5, 1.2],
                ['47351', 'bad-bucket', 'vi-id', 5, 2, 4, 20, 0.25, 0.1, 3.5, 1.2],
            ],
        });
        expect(res.error).toBeNull();
        expect(res.rejected).toBe(2);
        expect(res.data.playerPoolDepth).toHaveLength(1);
        expect(res.data.playerPoolDepth[0]?.primaryRole).toBe('jgl');
        expect(res.data.teamShifts.length).toBe(1);
        expect(res.data.teamShifts.getCell(0, 'bucket')).toBe('3+');
        expect(res.data.teamShifts.getRow(0)?.pickRate).toBe(0.25);
    });

    it('parseFirstPick validates side and action kind', () => {
        const res = parseFirstPick([
            {
                teamId: '47351',
                side: 'blue',
                kind: 'first_pick',
                championId: 'c-1',
                count: 5,
                teamSideGames: 20,
                share: 0.25,
                firstSelectionCount: 4,
            },
            {
                teamId: '47351',
                side: 'red',
                kind: 'first_ban',
                championId: 'c-2',
                count: 3,
                teamSideGames: 15,
                share: 0.2,
                firstSelectionCount: 3,
            },
            {
                teamId: '47351',
                side: 'blue',
                kind: 'second_pick',
                championId: 'c-3',
                count: 1,
                teamSideGames: 10,
                share: 0.1,
                firstSelectionCount: 1,
            },
        ]);
        expect(res.error).toBeNull();
        expect(res.items).toHaveLength(2);
        expect(res.rejected).toBe(1);
    });

    it('parseTargetBans maps targetRole and rejects malformed rows', () => {
        const res = parseTargetBans([
            {
                teamId: '47351',
                targetTeamId: '54198',
                targetPlayerId: '20697',
                targetPlayerName: 'Inspired',
                targetRole: 'jungle',
                championId: 'c-1',
                hits: 3,
                phase2BansVsPlayer: 8,
            },
            {teamId: '47351', targetRole: 'invalid'},
        ]);
        expect(res.error).toBeNull();
        expect(res.items).toHaveLength(1);
        expect(res.items[0]?.targetRole).toBe('jgl');
        expect(res.rejected).toBe(1);
    });

    it('parseHowToWin parses all 27 fields and rejects invalid confidence intervals', () => {
        const valid = {
            teamId: '47351',
            championId: 'c-1',
            championName: 'Rumble',
            g1Picks: 10,
            g1AvailableN: 15,
            g1TotalN: 20,
            g1PickRate: 0.6667,
            g1PickCi: [0.4, 0.85],
            g1PickWins: 7,
            g1PickWr: 0.7,
            g1PickWrCi: [0.39, 0.89],
            g2AfterG1PickWins: 5,
            g2AfterG1PickN: 10,
            g2AfterG1PickWr: 0.5,
            g2AfterG1PickCi: [0.23, 0.76],
            g2OpenWins: 6,
            g2OpenN: 10,
            g2OpenWr: 0.6,
            g2OpenCi: [0.31, 0.83],
            g2UnavailWins: 6,
            g2UnavailN: 12,
            g2UnavailWr: 0.5,
            g2UnavailCi: [0.25, 0.74],
            overallG1Picks: 40,
            overallG1Games: 100,
            overallG1PickRate: 0.4,
            overallG1Ci: [0.31, 0.5],
        };
        const invalidCi = {...valid, g1PickCi: [0.4]};
        const res = parseHowToWin([valid, invalidCi]);
        expect(res.error).toBeNull();
        expect(res.items).toHaveLength(1);
        expect(res.items[0]?.g1PickCi).toEqual([0.4, 0.85]);
        expect(res.items[0]?.g2OpenN).toBe(10);
        expect(res.items[0]?.overallG1Games).toBe(100);
        expect(res.rejected).toBe(1);
    });

    it('parseMacroPaths parses grid entries and rejects malformed cell tuples', () => {
        const res = parseMacroPaths({
            gridSize: 24,
            mapMax: 15000,
            entries: [
                {
                    playerId: '24165',
                    teamId: '47351',
                    championId: 'c-1',
                    side: 'blue',
                    games: 4,
                    topStarts: 3,
                    botStarts: 1,
                    unknownStarts: 0,
                    cells: [
                        [4, 8, 2],
                        [5, 9, 3],
                    ],
                },
                {
                    playerId: '24165',
                    teamId: '47351',
                    championId: 'c-2',
                    side: 'red',
                    games: 1,
                    topStarts: 1,
                    botStarts: 0,
                    unknownStarts: 0,
                    cells: [[4, 8]],
                },
            ],
        });
        expect(res.error).toBeNull();
        expect(res.data.gridSize).toBe(24);
        expect(res.data.entries).toHaveLength(1);
        expect(res.rejected).toBe(1);
    });

    it('parseMacroObjectives parses team records and rejects malformed timingHist', () => {
        const validTeam = {
            teamId: '47351',
            games: 30,
            firstObj: {dragon: 12, grub: 16, herald: 1, none: 1},
            timingHist: {dragon: {'300': 2, '330': 5}},
            firstBloodN: 15,
            firstBloodGames: 30,
            firstBloodRate: 0.5,
            avgFirstBloodT: 310.5,
            firstTowerN: 18,
            firstTowerGames: 30,
            firstTowerRate: 0.6,
            avgFirstTowerT: 840.2,
            laneSwapN: 4,
            laneSwapGames: 30,
            laneSwapRate: 0.1333,
        };
        const badTeam = {...validTeam, timingHist: {dragon: {'300': 'bad'}}};
        const res = parseMacroObjectives({
            binSeconds: 30,
            maxSeconds: 1200,
            teams: [validTeam, badTeam],
        });
        expect(res.error).toBeNull();
        expect(res.data.teams).toHaveLength(1);
        expect(res.rejected).toBe(1);
    });

    it('parseDemoSeries validates series metadata, games, and actions', () => {
        const valid = {
            seriesId: '3000378',
            event: 'LCS - Split 3 2026',
            stage: 'Playoffs',
            startedAt: '2026-09-01T18:00:00Z',
            format: 'bo5',
            team1Id: '54198',
            team1Name: 'LYON',
            team2Id: '47351',
            team2Name: 'Cloud9 Kia',
            score1: 3,
            score2: 1,
            games: [
                {
                    gameNumber: 1,
                    patch: '16.17',
                    blueTeamId: '54198',
                    blueTeamName: 'LYON',
                    redTeamId: '47351',
                    redTeamName: 'Cloud9 Kia',
                    firstSelectionSide: 'red',
                    winnerSide: 'red',
                    actions: [
                        {seq: 1, kind: 'ban', side: 'red', championId: 'c-1', championName: 'Azir'},
                    ],
                },
            ],
        };
        const ok = parseDemoSeries(valid);
        expect(ok.error).toBeNull();
        expect(ok.value?.seriesId).toBe('3000378');
        expect(ok.value?.games[0]?.actions[0]?.kind).toBe('ban');

        const bad = parseDemoSeries({...valid, games: [{gameNumber: 1}]});
        expect(bad.value).toBeNull();
        expect(bad.error).not.toBeNull();
    });
});

describe('loadDraftRoomData diagnostics and fallback behavior', () => {
    it('returns fixture with diagnostics when /data/manifest.json is missing or HTML', async () => {
        const missing = await loadDraftRoomData('/data', mockFetch({}));
        expect(missing.source).toBe('fixture');
        expect(missing.diagnostics).toEqual([{file: 'manifest.json', reason: 'HTTP 404'}]);

        const htmlFallback = await loadDraftRoomData(
            '/data',
            mockFetch({
                '/data/manifest.json': {
                    status: 200,
                    body: '<!doctype html><html lang="en"></html>',
                    contentType: 'text/html',
                },
            }),
        );
        expect(htmlFallback.source).toBe('fixture');
        expect(htmlFallback.diagnostics[0]?.file).toBe('manifest.json');
        expect(htmlFallback.diagnostics[0]?.reason).toContain('text/html');
    });

    it('loads live data without silent fallback and reports diagnostics for failed or malformed files', async () => {
        const rawPlayers = [
            {id: 'p-1', name: 'Thanatos', teamId: OUR_TEAM_ID, primaryRole: 'top', games: 50, wins: 30},
            {id: 'p-bad', name: 'Broken', teamId: OUR_TEAM_ID, primaryRole: 'bad-role', games: 1, wins: 0},
        ];
        const data = await loadDraftRoomData(
            '/data',
            mockFetch({
                '/data/manifest.json': {
                    status: 200,
                    body: makeValidManifest({demoSeriesId: ''}),
                },
                '/data/teams.json': {
                    status: 200,
                    body: [
                        {
                            id: OUR_TEAM_ID,
                            name: 'Cloud9 Kia',
                            games: 142,
                            wins: 90,
                            latestPatch: '16.17',
                            leagues: ['LCS 2026']
                        },
                        {
                            id: DEFAULT_OPPONENT_ID,
                            name: 'LYON',
                            games: 94,
                            wins: 53,
                            latestPatch: '16.17',
                            leagues: ['LCS 2026']
                        },
                    ],
                },
                '/data/players.json': {status: 200, body: rawPlayers},
                '/data/champions.json': {status: 200, body: DEV_FIXTURE_DATA.champions},
            }),
        );

        expect(data.source).toBe('live');
        expect(data.manifest.ddVersion).toBe('16.24.1');
        expect(data.champions).toHaveLength(DEV_FIXTURE_DATA.champions.length);
        expect(data.players).toHaveLength(1);
        expect(data.demoSeries).toBeNull();
        expect(data.diagnostics).toContainEqual({
            file: 'players.json',
            reason: 'Rejected 1 malformed row(s)',
        });
        expect(data.diagnostics).toContainEqual({
            file: 'macro_paths.json',
            reason: 'HTTP 404',
        });
        expect(data.diagnostics.some((d) => d.file === 'demo_series.json')).toBe(false);
    });
});
