import { describe, expect, it } from 'vitest';
import { createGame, PLAYER_COLORS } from '../src/core/mapgen';
import { armyAt, createArmy, createUnit, gridOf } from '../src/core/state';
import { visitSite } from '../src/core/engagement';
import { validateState } from '../src/core/validate';
import { TERRAIN } from '../src/core/data/terrain';
import { hasAbility, unitDef } from '../src/core/data/units';

function game(seed: number) {
  return createGame({
    seed, landform: 'archipelago', width: 40, height: 26,
    players: (['albion', 'brine'] as const).map((race, i) => ({ name: race, race, isAI: i > 0, color: PLAYER_COLORS[i], threads: {} })),
  });
}

describe('wrecks', () => {
  it('lie in open water, guarded by the things of the deep', () => {
    let found = 0;
    for (const seed of [11, 12, 13]) {
      const s = game(seed);
      const g = gridOf(s);
      for (const site of Object.values(s.sites).filter((x) => x.kind === 'wreck')) {
        found++;
        expect(site.plane).not.toBe(2);
        const terr = s.planes[site.plane].terrain;
        expect(TERRAIN[terr[site.tile]].water).toBe(true);
        expect(g.neighbors(site.tile).filter((n) => TERRAIN[terr[n]].water).length).toBeGreaterThanOrEqual(5);
        const guard = armyAt(s, site.plane, site.tile)!;
        expect(guard?.guard).toBe(true);
        for (const id of guard.units) {
          const d = unitDef(s.units[id].def);
          expect(d.race).toBe('monster');
          expect(hasAbility(d, 'naval')).toBe(true);
        }
      }
      expect(validateState(s)).toEqual([]);
    }
    expect(found).toBeGreaterThan(0);
  });

  it('a ship that reaches a cleared wreck brings up its cargo', () => {
    const s = game(11);
    const site = Object.values(s.sites).find((x) => x.kind === 'wreck')!;
    const guard = armyAt(s, site.plane, site.tile)!;
    for (const id of guard.units) delete s.units[id];
    delete s.armies[guard.id];
    const before = s.events.length;
    const gold = s.players[0].gold;
    const ship = createArmy(s, 0, site.plane, site.tile, [createUnit(s, 'navy_monitor', 0).id]);
    visitSite(s, ship);
    expect(site.looted).toBe(true);
    const found = s.events.slice(before).find((e) => e.kind === 'site' && e.to === 0);
    expect(found?.text).toContain(site.name);
    expect(s.players[0].gold).toBeGreaterThanOrEqual(gold);
    // Once only.
    const n = s.events.length;
    visitSite(s, ship);
    expect(s.events.length).toBe(n);
  });
});
