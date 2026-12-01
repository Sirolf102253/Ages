/**
 * Banner colours. Three nations fly the same colours in every game, every
 * campaign and every Empire: Albion red, the Republic blue, the Electorate
 * yellow. Everyone else takes what they chose, so long as it is not one of
 * those three (or another Power's).
 */
import type { RaceId } from './data/races';

/** Steel blue, oxblood, tarnished brass, rifle green, mourning violet, verdigris, rose madder, gunmetal. */
export const PLAYER_COLORS = [0x4a72a8, 0xa83a2a, 0xb89430, 0x4a8a52, 0x84509a, 0x3a9a96, 0xb0607e, 0x7c828c];

export const BLUE = PLAYER_COLORS[0];
export const RED = PLAYER_COLORS[1];
export const GOLD = PLAYER_COLORS[2];
export const GREEN = PLAYER_COLORS[3];
export const VIOLET = PLAYER_COLORS[4];
export const TEAL = PLAYER_COLORS[5];
export const ROSE = PLAYER_COLORS[6];
export const STEEL = PLAYER_COLORS[7];

/** The nations whose colours never change. */
export const HOUSE_COLORS: Partial<Record<RaceId, number>> = { albion: RED, republic: BLUE, electorate: GOLD };

const RESERVED = new Set(Object.values(HOUSE_COLORS));

/** The colour words, for the interface. */
export const COLOR_NAMES: Record<number, string> = {
  [BLUE]: 'blue', [RED]: 'red', [GOLD]: 'yellow', [GREEN]: 'green', [VIOLET]: 'violet', [TEAL]: 'verdigris', [ROSE]: 'rose', [STEEL]: 'gunmetal',
};

/** May a nation fly this colour? The three house colours belong to their nations. */
export function colorAllowed(race: RaceId, color: number): boolean {
  const own = HOUSE_COLORS[race];
  return own != null ? color === own : !RESERVED.has(color);
}

/**
 * Settle every Power's colour: the house nations get theirs; the rest keep
 * their own unless another Power has it or it is a house colour, and then take
 * the first colour free (a house colour only if nothing else is left).
 */
export function nationColors(list: readonly { race: RaceId; color: number }[]): number[] {
  const out = list.map((p) => p.color);
  const taken = new Set<number>();
  const settled = new Set<number>();
  // A second Power of the same house nation (a civil war) takes another colour.
  const houses = new Set<RaceId>();
  list.forEach((p, i) => {
    const c = HOUSE_COLORS[p.race];
    if (c == null || houses.has(p.race)) return;
    houses.add(p.race);
    out[i] = c;
    taken.add(c);
    settled.add(i);
  });
  const order = [...PLAYER_COLORS.filter((c) => !RESERVED.has(c)), ...PLAYER_COLORS.filter((c) => RESERVED.has(c))];
  list.forEach((p, i) => {
    if (settled.has(i)) return;
    if (!taken.has(p.color) && !RESERVED.has(p.color)) {
      taken.add(p.color);
      return;
    }
    const free = order.find((c) => !taken.has(c));
    if (free != null) {
      out[i] = free;
      taken.add(free);
    }
  });
  return out;
}
