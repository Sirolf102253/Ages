import { describe, expect, it } from 'vitest';
import { testGame } from './helpers';
import { TERRAIN } from '../src/core/data/terrain';
import { createCity } from '../src/core/cities';
import { layRails, connected } from '../src/core/rails';
import { armyAt, cityAt, createArmy, createUnit, gridOf } from '../src/core/state';
import { findPath, reachableThisTurn } from '../src/core/movement';
import { beginPlayerTurn } from '../src/core/turn';
import { migrateState, STATE_VERSION } from '../src/core/migrate';
import type { GameState } from '../src/core/types';

/** Two free settle-able Surface tiles 6–8 hexes apart, far from other cities. */
function twoSpots(s: GameState) {
  const g = gridOf(s);
  const terr = s.planes[0].terrain;
  const ok = (t: number) => TERRAIN[terr[t]].settle && !armyAt(s, 0, t) && !cityAt(s, 0, t) && s.planes[0].site[t] < 0 && !s.seams.some((x) => x.tile === t);
  for (let a = 0; a < g.size; a++) {
    if (!ok(a)) continue;
    for (const b of g.ring(a, 7)) {
      if (!ok(b)) continue;
      if (Object.values(s.cities).some((c) => c.plane === 0 && (g.distance(c.tile, a) < 4 || g.distance(c.tile, b) < 4))) continue;
      return { a, b };
    }
  }
  throw new Error('no spots');
}

describe('railways', () => {
  it('lays track between station cities and makes travel cheap', () => {
    const s = testGame(42);
    const { a, b } = twoSpots(s);
    createCity(s, { owner: 0, race: 'albion', plane: 0, tile: a, pop: 5, buildings: ['workshop', 'station'] });
    createCity(s, { owner: 0, race: 'albion', plane: 0, tile: b, pop: 5, buildings: ['workshop', 'station'] });
    const laid = layRails(s, 0);
    expect(laid).toBeGreaterThanOrEqual(7);
    expect(connected(s, 0, a, b)).toBe(true);
    // laying again is a no-op
    expect(layRails(s, 0)).toBe(0);
    // clear any wandering monsters off the line
    for (const x of Object.values(s.armies)) if (x.plane === 0 && s.planes[0].rail[x.tile] && x.tile !== a) delete s.armies[x.id];
    const army = createArmy(s, 0, 0, a, [createUnit(s, 'albion_fusiliers', 0).id]);
    const p = findPath(s, army, b)!;
    expect(p).not.toBeNull();
    expect(p.cost).toBeLessThanOrEqual(p.path.length);
    // a fusilier (8 moves) can ride the whole line in one turn
    expect(reachableThisTurn(s, army).has(b)).toBe(true);
  });

  it('only links stations of the same owner', () => {
    const s = testGame(42);
    const { a, b } = twoSpots(s);
    createCity(s, { owner: 0, race: 'albion', plane: 0, tile: a, pop: 5, buildings: ['station'] });
    createCity(s, { owner: 1, race: 'electorate', plane: 0, tile: b, pop: 5, buildings: ['station'] });
    expect(layRails(s, 0)).toBe(0);
    expect(layRails(s, 1)).toBe(0);
  });

  it('a newly built station connects at the start of the turn', () => {
    const s = testGame(42);
    const { a, b } = twoSpots(s);
    createCity(s, { owner: 0, race: 'albion', plane: 0, tile: a, pop: 5, buildings: ['workshop', 'station'] });
    const c2 = createCity(s, { owner: 0, race: 'albion', plane: 0, tile: b, pop: 5, buildings: ['workshop'] });
    c2.queue.push({ kind: 'building', id: 'station' });
    c2.stored = 999;
    beginPlayerTurn(s, 0);
    expect(connected(s, 0, a, b)).toBe(true);
    expect(s.events.some((e) => e.text.includes('railway'))).toBe(true);
  });

  it('migrates older saves without a rail layer', () => {
    const s = testGame(5);
    const old = JSON.parse(JSON.stringify(s)) as GameState;
    old.version = 2;
    for (const p of old.planes) delete (p as Partial<typeof p>).rail;
    const m = migrateState(old);
    expect(m.version).toBe(STATE_VERSION);
    expect(m.planes.every((p) => p.rail.length === p.terrain.length)).toBe(true);
  });
});
