import { describe, expect, it } from 'vitest';
import { testGame } from './helpers';
import { TERRAIN } from '../src/core/data/terrain';
import { RACES } from '../src/core/data/races';
import { gridOf } from '../src/core/state';
import { components } from '../src/core/mapgen';

describe('map generation', () => {
  for (const seed of [1, 42, 777, 9001]) {
    it(`produces a valid world (seed ${seed})`, () => {
      const s = testGame(seed);
      const grid = gridOf(s);
      expect(s.planes.length).toBe(3);
      // Plausible terrain mix
      const water = s.planes[0].terrain.filter((t) => TERRAIN[t].water).length / grid.size;
      expect(water).toBeGreaterThan(0.15);
      expect(water).toBeLessThan(0.5);
      const rock = s.planes[1].terrain.filter((t) => t === 'bedrock').length / grid.size;
      expect(rock).toBeGreaterThan(0.2);
      expect(rock).toBeLessThan(0.75);
      const voidF = s.planes[2].terrain.filter((t) => t === 'void').length / grid.size;
      expect(voidF).toBeGreaterThan(0.25);
      expect(voidF).toBeLessThan(0.8);
      // Emberdeep caverns are connected
      const comps = components(grid, (i) => TERRAIN[s.planes[1].terrain[i]].move != null);
      expect(comps.length).toBe(1);
      // Capitals on home planes, far apart
      const caps = s.players.map((p) => s.cities[p.capitalId!]);
      caps.forEach((c, i) => expect(c.plane).toBe(RACES[s.players[i].race].plane));
      for (let a = 0; a < caps.length; a++)
        for (let b = a + 1; b < caps.length; b++)
          if (caps[a].plane === caps[b].plane) expect(grid.distance(caps[a].tile, caps[b].tile)).toBeGreaterThanOrEqual(8);
      // Each capital has a Seam within reach
      for (const c of caps) {
        const near = s.seams.filter((sm) => sm.planes.includes(c.plane)).map((sm) => grid.distance(sm.tile, c.tile));
        expect(Math.min(...near)).toBeLessThanOrEqual(12);
      }
      // Seams sit on walkable ground on both planes
      for (const sm of s.seams) for (const pl of sm.planes) expect(TERRAIN[s.planes[pl].terrain[sm.tile]].move).not.toBeNull();
      // Sites have guards or are free; one army per tile
      const seen = new Set<string>();
      for (const a of Object.values(s.armies)) {
        const k = `${a.plane}:${a.tile}`;
        expect(seen.has(k)).toBe(false);
        seen.add(k);
        expect(a.units.length).toBeGreaterThan(0);
        expect(a.units.length).toBeLessThanOrEqual(8);
      }
      expect(Object.keys(s.sites).length).toBeGreaterThan(20);
    });
  }
  it('is deterministic', () => {
    const a = testGame(5);
    const b = testGame(5);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});
