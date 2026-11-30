import { describe, expect, it } from 'vitest';
import { testGame } from './helpers';
import { TERRAIN } from '../src/core/data/terrain';
import { UNITS } from '../src/core/data/units';
import { unitTerrainCost, findPath } from '../src/core/movement';
import { armyAt, cityAt, createArmy, createUnit, gridOf } from '../src/core/state';
import { createCity, cityUnitOptions, buildingProblem } from '../src/core/cities';
import { moveArmy } from '../src/core/actions';
import { applyBattleOutcome } from '../src/core/engagement';
import { activeProblem, battleGrid, createBattle, battleOutcome, effRangedAttack, liveUnits, useActive } from '../src/core/combat/battle';
import { unitActives } from '../src/core/data/abilities';
import { runBattleToEnd } from '../src/core/combat/battleAI';
import { beginPlayerTurn } from '../src/core/turn';
import { validateState } from '../src/core/validate';
import type { GameState } from '../src/core/types';

/** A free coastal land tile on the Surface with a free sea neighbour. */
function coast(s: GameState) {
  const g = gridOf(s);
  const terr = s.planes[0].terrain;
  for (let t = 0; t < g.size; t++) {
    if (!TERRAIN[terr[t]].settle || armyAt(s, 0, t) || cityAt(s, 0, t) || s.planes[0].site[t] >= 0) continue;
    if (s.seams.some((x) => x.tile === t)) continue;
    const sea = g.neighbors(t).filter((n) => terr[n] === 'shallows' && !armyAt(s, 0, n));
    if (sea.length >= 2 && Object.values(s.cities).every((c) => c.plane !== 0 || g.distance(c.tile, t) >= 4)) return { land: t, sea: sea[0], sea2: sea[1] };
  }
  throw new Error('no coast');
}

describe('navies', () => {
  it('ships sail water and cannot go ashore', () => {
    expect(unitTerrainCost(UNITS.navy_monitor, TERRAIN.ocean)).toBe(2);
    expect(unitTerrainCost(UNITS.navy_monitor, TERRAIN.shallows)).toBe(2);
    expect(unitTerrainCost(UNITS.navy_monitor, TERRAIN.grass)).toBeNull();
  });

  it('only coastal cities may build a naval yard, and it unlocks ships', () => {
    const s = testGame(42);
    const { land } = coast(s);
    const city = createCity(s, { owner: 0, race: 'albion', plane: 0, tile: land, pop: 4 });
    expect(city.coastal).toBe(true);
    expect(buildingProblem(city, 'navalyard')).toBeNull();
    const cap = s.cities[s.players[0].capitalId!];
    if (!cap.coastal) expect(buildingProblem(cap, 'navalyard')).toBe('Requires a coastal city');
    expect(cityUnitOptions(city).find((o) => o.def.id === 'navy_monitor')?.problem).toBe('Requires Naval Yard');
    city.buildings.push('navalyard');
    expect(cityUnitOptions(city).find((o) => o.def.id === 'navy_monitor')?.problem).toBeNull();
  });

  it('a finished ship launches into the sea next to the city', () => {
    const s = testGame(42);
    const { land } = coast(s);
    const city = createCity(s, { owner: 0, race: 'albion', plane: 0, tile: land, pop: 4, buildings: ['navalyard'] });
    city.queue.push({ kind: 'unit', id: 'navy_monitor' });
    city.stored = 999;
    beginPlayerTurn(s, 0);
    const fleet = Object.values(s.armies).find((a) => a.owner === 0 && a.units.some((u) => s.units[u].def === 'navy_monitor'));
    expect(fleet).toBeDefined();
    expect(TERRAIN[s.planes[0].terrain[fleet!.tile]].water).toBe(true);
    expect(gridOf(s).distance(fleet!.tile, land)).toBe(1);
    expect(validateState(s)).toEqual([]);
  });

  it('fleets bombard the shore: defenders die, but the city is not taken', () => {
    let bombardedWins = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const s = testGame(seed);
      const { land, sea } = coast(s);
      const city = createCity(s, { owner: 1, race: 'electorate', plane: 0, tile: land, pop: 3 });
      createArmy(s, 1, 0, land, [createUnit(s, 'electorate_grenadiers', 1).id]);
      const fleet = createArmy(s, 0, 0, sea, [createUnit(s, 'navy_dreadnought', 0).id, createUnit(s, 'navy_dreadnought', 0).id]);
      const path = findPath(s, fleet, land);
      expect(path?.attack).toBe(true);
      const r = moveArmy(s, fleet.id, path!.path);
      expect(r.stop).toBe('engage');
      const b = createBattle(s, r.engagement!);
      for (const u of liveUnits(b, 0)) expect(b.tiles[u.pos].kind).toBe('water');
      runBattleToEnd(b);
      const o = battleOutcome(b);
      applyBattleOutcome(s, r.engagement!, o);
      expect(s.armies[fleet.id]?.tile ?? sea).toBe(sea);
      expect(s.cities[city.id].owner).toBe(1);
      if (o.attackerWon) {
        bombardedWins++;
        expect(armyAt(s, 0, land)).toBeUndefined();
      }
      expect(validateState(s)).toEqual([]);
    }
    expect(bombardedWins).toBeGreaterThanOrEqual(4);
  });

  it('fleets fight fleets on an all-water field', () => {
    const s = testGame(7);
    const { sea, sea2 } = coast(s);
    const a = createArmy(s, 0, 0, sea, [createUnit(s, 'navy_monitor', 0).id]);
    createArmy(s, 1, 0, sea2, [createUnit(s, 'navy_monitor', 1).id]);
    const path = findPath(s, a, sea2);
    const r = moveArmy(s, a.id, path!.path);
    expect(r.stop).toBe('engage');
    const b = createBattle(s, r.engagement!);
    // Open water, with a few islets in the middle, shoals and perhaps fog.
    const water = b.tiles.filter((t) => t.kind === 'water').length;
    expect(water / b.tiles.length).toBeGreaterThan(0.9);
    expect(b.tiles.some((t) => t.deco === 'shoal')).toBe(true);
    runBattleToEnd(b);
    expect(b.over).toBe(true);
  });

  it('ships have their own actions: broadsides, torpedoes, rams, smoke and searchlights', () => {
    expect(unitActives(UNITS.navy_dreadnought)).toEqual(expect.arrayContaining(['broadside', 'searchlight']));
    expect(unitActives(UNITS.navy_torpedo)).toEqual(expect.arrayContaining(['torpedo', 'smoke']));
    expect(unitActives(UNITS.navy_monitor)).toContain('ram');
    expect(unitActives(UNITS.navy_troopship)).toEqual([]);
  });

  it('a torpedo holes a ship, which then takes on water every turn', () => {
    const s = testGame(7);
    const { sea, sea2 } = coast(s);
    const a = createArmy(s, 0, 0, sea, [createUnit(s, 'navy_torpedo', 0).id]);
    createArmy(s, 1, 0, sea2, [createUnit(s, 'navy_cruiser', 1).id]);
    const r = moveArmy(s, a.id, findPath(s, a, sea2)!.path);
    const b = createBattle(s, r.engagement!);
    const bgrid = battleGrid();
    const boat = liveUnits(b, 0)[0];
    const cruiser = liveUnits(b, 1)[0];
    // Bring them within torpedo range on open water.
    const open = b.tiles.map((_t, i) => i).filter((i) => b.tiles[i].kind === 'water' && b.tiles[i].deco === 'none');
    boat.pos = open.find((i) => open.some((j) => bgrid.distance(i, j) === 2))!;
    cruiser.pos = open.find((j) => bgrid.distance(boat.pos, j) === 2)!;
    let holed = false;
    for (let k = 0; k < 12 && !holed; k++) {
      boat.acted = false;
      delete boat.cooldowns.torpedo;
      cruiser.hp = cruiser.maxHp;
      expect(useActive(b, boat.uid, 'torpedo', cruiser.uid)).toBe(true);
      holed = !!cruiser.status.holed;
    }
    expect(holed).toBe(true);
    // Not at a land unit.
    boat.acted = false;
    delete boat.cooldowns.torpedo;
    expect(activeProblem(b, boat, 'torpedo', { ...cruiser, abilities: [] } as never)).toBe('Only at ships');
  });

  it('smoke and fog spoil the gunlaying; searchlights clear them and drive back the dark', () => {
    const s = testGame(7);
    const { sea, sea2 } = coast(s);
    const a = createArmy(s, 0, 0, sea, [createUnit(s, 'navy_cruiser', 0).id]);
    createArmy(s, 1, 0, sea2, [createUnit(s, 'navy_torpedo', 1).id]);
    const r = moveArmy(s, a.id, findPath(s, a, sea2)!.path);
    const b = createBattle(s, r.engagement!);
    const bgrid = battleGrid();
    const cruiser = liveUnits(b, 0)[0];
    const boat = liveUnits(b, 1)[0];
    const open = b.tiles.map((_t, i) => i).filter((i) => b.tiles[i].kind === 'water' && b.tiles[i].deco === 'none');
    cruiser.pos = open.find((i) => open.some((j) => bgrid.distance(i, j) === 3))!;
    boat.pos = open.find((j) => bgrid.distance(cruiser.pos, j) === 3)!;
    const base = effRangedAttack(b, cruiser, boat);
    boat.status.screened = 2;
    expect(effRangedAttack(b, cruiser, boat)).toBe(base - 3);
    b.tiles[boat.pos] = { kind: 'water', deco: 'fog' };
    delete boat.status.screened;
    expect(effRangedAttack(b, cruiser, boat)).toBe(base - 2);
    boat.status.screened = 2;
    expect(useActive(b, cruiser.uid, 'searchlight')).toBe(true);
    expect(boat.status.screened).toBeUndefined();
    expect(cruiser.status.lit).toBeGreaterThan(0);
    // Caught in the light, the boat cannot hide in the fog.
    expect(effRangedAttack(b, cruiser, boat)).toBe(base);
  });
});
