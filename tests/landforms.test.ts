import { describe, expect, it } from 'vitest';
import { createGame, LANDFORMS, PLAYER_COLORS, type Landform } from '../src/core/mapgen';
import { TERRAIN } from '../src/core/data/terrain';
import { validateState } from '../src/core/validate';
import { gridOf } from '../src/core/state';

function game(landform: Landform, seed: number) {
  return createGame({
    seed, landform, width: 40, height: 26,
    players: (['albion', 'electorate', 'republic', 'dragon'] as const).map((race, i) => ({ name: race, race, isAI: i > 0, color: PLAYER_COLORS[i], threads: {} })),
  });
}

describe('landforms', () => {
  it('every landform makes a sound world with every capital on dry land', () => {
    for (const lf of Object.keys(LANDFORMS) as Landform[]) for (const seed of [3, 17, 99]) {
      const s = game(lf, seed);
      expect(validateState(s), `${lf} ${seed}`).toEqual([]);
      for (const p of s.players) {
        const c = s.cities[p.capitalId!];
        expect(TERRAIN[s.planes[c.plane].terrain[c.tile]].water, `${lf} ${seed} ${p.race}`).toBeFalsy();
      }
    }
  });

  it('each has its own character', () => {
    const share = (lf: Landform, f: (t: string) => boolean) => {
      let n = 0;
      let all = 0;
      for (const seed of [5, 6, 7]) {
        const t = game(lf, seed).planes[0].terrain;
        n += t.filter(f).length;
        all += t.length;
      }
      return n / all;
    };
    const water = (t: string) => !!TERRAIN[t as keyof typeof TERRAIN].water;
    const high = (t: string) => t === 'hills' || t === 'mountain';
    expect(share('archipelago', water)).toBeGreaterThan(share('continents', water) + 0.15);
    expect(share('pangaea', water)).toBeLessThan(share('continents', water));
    expect(share('highlands', high)).toBeGreaterThan(share('continents', high) * 1.6);
    // The coast: sea in the west, land in the east.
    const s = game('coast', 8);
    const g = gridOf(s);
    const wet = (col: number) => Array.from({ length: g.height }, (_, r) => s.planes[0].terrain[g.index(col, r)]).filter(water).length;
    expect(wet(1)).toBeGreaterThan(wet(g.width - 2));
  });
});
