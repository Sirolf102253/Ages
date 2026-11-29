import { createGame } from '../src/core/mapgen';
import type { RaceId } from '../src/core/data/races';
import { PLAYER_COLORS } from '../src/core/mapgen';

export function testGame(seed = 1234, races: RaceId[] = ['albion', 'tsardom', 'khem', 'electorate'], allAI = false) {
  return createGame({
    seed,
    players: races.map((race, i) => ({
      name: `P${i}`,
      race,
      isAI: allAI || i > 0,
      color: PLAYER_COLORS[i],
      threads: i % 2 === 0 ? { alchemy: 2, druidry: 2, galvanism: 1 } : { mesmerism: 2, necromancy: 2, geomancy: 1 },
    })),
  });
}
