import { describe, expect, it } from 'vitest';
import { makeField, pickLayout, battleGrid, BF_W, BF_H, type FieldLayout, type BTile } from '../src/core/combat/battle';
import { makeRng } from '../src/core/rng';
import type { TerrainId } from '../src/core/data/terrain';

const LAYOUTS: FieldLayout[] = ['scatter', 'river', 'village', 'ridge', 'copses', 'ruins', 'trenches', 'chasm', 'pillars', 'pools', 'islets'];

/** Can a column on foot get from the west edge to the east edge? */
function crossable(tiles: BTile[]): boolean {
  const g = battleGrid();
  const walk = (t: BTile) => t.kind === 'open' || t.kind === 'rough';
  const seen = new Set<number>();
  const q: number[] = [];
  for (let r = 0; r < BF_H; r++) if (walk(tiles[g.index(0, r)])) {
    seen.add(g.index(0, r));
    q.push(g.index(0, r));
  }
  while (q.length) for (const n of g.neighbors(q.pop()!)) if (!seen.has(n) && walk(tiles[n])) {
    seen.add(n);
    q.push(n);
  }
  return Array.from({ length: BF_H }, (_, r) => g.index(BF_W - 1, r)).some((i) => seen.has(i));
}

describe('battlefields', () => {
  it('every layout leaves a way across for troops on foot, and the deployment edges clear', () => {
    const terrains: TerrainId[] = ['grass', 'forest', 'cavern', 'starglass', 'hills'];
    for (const layout of LAYOUTS) for (const terrain of terrains) for (let seed = 1; seed <= 12; seed++) {
      const tiles = makeField(makeRng(seed * 131 + layout.length), terrain, false, 'land', null, 0, layout);
      expect(tiles).toHaveLength(BF_W * BF_H);
      expect(crossable(tiles), `${layout} on ${terrain} (${seed})`).toBe(true);
      const g = battleGrid();
      for (const c of [0, BF_W - 1]) for (let r = 0; r < BF_H; r++) expect(['block', 'chasm', 'water'], `${layout} edge`).not.toContain(tiles[g.index(c, r)].kind);
    }
  });

  it('the ground decides the field: rivers and villages on the plains, chasms below, islets in the void', () => {
    const seen = (terrain: TerrainId) => {
      const out = new Set<FieldLayout>();
      for (let seed = 1; seed <= 200; seed++) out.add(pickLayout(makeRng(seed), terrain, false));
      return out;
    };
    expect(seen('grass')).toEqual(new Set(['river', 'village', 'trenches', 'ridge', 'scatter']));
    expect(seen('cavern').has('chasm')).toBe(true);
    expect(seen('starglass').has('islets')).toBe(true);
    for (let seed = 1; seed <= 40; seed++) expect(['village', 'trenches']).toContain(pickLayout(makeRng(seed), 'grass', true));
  });

  it('a river has its fords or a bridge; a chasm its bridges', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const river = makeField(makeRng(seed), 'grass', false, 'land', null, 0, 'river');
      expect(river.some((t) => t.kind === 'water')).toBe(true);
      expect(river.some((t) => t.deco === 'ford' || t.deco === 'bridge')).toBe(true);
      const chasm = makeField(makeRng(seed), 'cavern', false, 'land', null, 0, 'chasm');
      expect(chasm.some((t) => t.kind === 'chasm')).toBe(true);
      expect(chasm.some((t) => t.deco === 'bridge')).toBe(true);
    }
  });
});
