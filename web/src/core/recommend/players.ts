import type { DraftRoomData } from '../data.ts';
import type { PlayerComfort, Role, Side } from '../rules';

export interface ChampionGames {
  readonly rwGames: number;
  readonly games: number;
}

export type PlayerChampIndex = ReadonlyMap<string, ReadonlyMap<string, ChampionGames>>;

export function buildPlayerChampIndex(data: DraftRoomData): PlayerChampIndex {
  const index = new Map<string, Map<string, ChampionGames>>();
  for (const row of data.playerChamp.iterRows()) {
    if (row.championId === 'other') {
      continue;
    }
    let byChamp = index.get(row.playerId);
    if (byChamp === undefined) {
      byChamp = new Map<string, ChampionGames>();
      index.set(row.playerId, byChamp);
    }
    const prev = byChamp.get(row.championId);
    if (prev === undefined) {
      byChamp.set(row.championId, {rwGames: row.rwGames, games: row.games});
    } else {
      byChamp.set(row.championId, {
        rwGames: prev.rwGames + row.rwGames,
        games: prev.games + row.games,
      });
    }
  }
  return index;
}


export function playerChampionGames(
  index: PlayerChampIndex,
  playerId: string,
  championId: string,
): ChampionGames {
  const byChamp = index.get(playerId);
  const entry = byChamp?.get(championId);
  return entry ?? {rwGames: 0, games: 0};
}

export function buildTeamPlayerComfort(
  data: DraftRoomData,
  index: PlayerChampIndex,
  teamId: string,
  side: Side,
): readonly PlayerComfort[] {
  const roster = data.players
    .filter((player) => player.teamId === teamId)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const result: PlayerComfort[] = [];
  for (const player of roster) {
    if (player.primaryRole === 'unassigned') {
      continue;
    }
    const role: Role = player.primaryRole;
    const byChamp = index.get(player.id);
    const champions: string[] = [];
    let games = 0;
    if (byChamp !== undefined) {
      const entries = [...byChamp.entries()].sort(
        (a, b) => b[1].rwGames - a[1].rwGames || a[0].localeCompare(b[0]),
      );
      for (const [championId, entry] of entries) {
        if (entry.rwGames > 0) {
          champions.push(championId);
          games += entry.games;
        }
      }
    }
    result.push({
      playerId: player.id,
      name: player.name,
      role,
      champions,
      side,
      teamId,
      games,
    });
  }
  return result;
}

export function championName(data: DraftRoomData, championId: string): string {
  const found = data.champions.find((champion) => champion.id === championId);
  return found?.name ?? championId;
}
