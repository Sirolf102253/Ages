import { createGame } from '../src/core/mapgen';
import type { RaceId } from '../src/core/data/races';
import { PLAYER_COLORS } from '../src/core/mapgen';

export function testGame(seed = 1234, races: RaceId[] = ['aldermen', 'forgebound', 'lumari', 'thornkin'], allAI = false) {
  return createGame({
    seed,
    players: races.map((race, i) => ({
      name: `P${i}`,
      race,
      isAI: allAI || i > 0,
      color: PLAYER_COLORS[i],
      threads: i % 2 === 0 ? { ember: 2, bloom: 2, gale: 1 } : { tide: 2, dusk: 2, stone: 1 },
    })),
  });
}
