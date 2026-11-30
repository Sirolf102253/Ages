import { describe, expect, it } from 'vitest';
import { testGame } from './helpers';
import { TERRAIN } from '../src/core/data/terrain';
import { armyAt, cityAt, createArmy, createUnit, gridOf } from '../src/core/state';
import { createCity } from '../src/core/cities';
import { makeEngagement } from '../src/core/engagement';
import {
  attackStructure, battleGrid, behindWalls, breachMode, createBattle, isFortification, pathTo, WALL_HP, type Battle,
} from '../src/core/combat/battle';
import { runBattleToEnd } from '../src/core/combat/battleAI';
import { besiegers, isBesieged, updateSieges } from '../src/core/siege';
import { cityYields } from '../src/core/economy';
import type { City, GameState } from '../src/core/types';

/** A free settleable hex well away from other cities, with a free neighbour. */
function site(s: GameState) {
  const g = gridOf(s);
  const terr = s.planes[0].terrain;
  const free = (t: number) => TERRAIN[terr[t]].settle && !armyAt(s, 0, t) && !cityAt(s, 0, t) && s.planes[0].site[t] < 0 && !s.seams.some((x) => x.tile === t);
  for (let t = 0; t < g.size; t++) {
    if (!free(t) || Object.values(s.cities).some((c) => c.plane === 0 && g.distance(c.tile, t) < 5)) continue;
    const n = g.neighbors(t).find(free);
    if (n != null) return { tile: t, next: n };
  }
  throw new Error('no site');
}

function walledCity(s: GameState, buildings: string[]): { city: City; next: number } {
  const { tile, next } = site(s);
  const city = createCity(s, { owner: 1, plane: 0, tile, race: 'tsardom', name: 'Testgrad', capital: false, pop: 4 });
  city.buildings.push(...buildings);
  return { city, next };
}

function storm(s: GameState, city: City, next: number, attackers: string[], defenders: string[]): Battle {
  createArmy(s, 1, 0, city.tile, defenders.map((d) => createUnit(s, d, 1).id));
  const att = createArmy(s, 0, 0, next, attackers.map((d) => createUnit(s, d, 0).id));
  return createBattle(s, makeEngagement(s, att, 0, city.tile));
}

describe('walls and sieges', () => {
  it('a Bastion puts a wall, a gate and towers across the field', () => {
    const s = testGame(5);
    const { city, next } = walledCity(s, ['walls']);
    const b = storm(s, city, next, ['albion_fusiliers'], ['tsardom_rifles']);
    expect(b.walls?.level).toBe(2);
    const kinds = b.tiles.filter(isFortification).map((t) => t.kind);
    expect(kinds.filter((k) => k === 'gate')).toHaveLength(1);
    expect(kinds.filter((k) => k === 'tower')).toHaveLength(2);
    expect(kinds.filter((k) => k === 'wall')).toHaveLength(6);
    // Earthworks: a lower wall, no towers.
    const s2 = testGame(5);
    const w2 = walledCity(s2, ['palisade']);
    const b2 = storm(s2, w2.city, w2.next, ['albion_fusiliers'], ['tsardom_rifles']);
    expect(b2.walls?.level).toBe(1);
    expect(b2.tiles.filter((t) => t.kind === 'tower')).toHaveLength(0);
  });

  it('attackers cannot walk through the wall until it is breached', () => {
    const s = testGame(5);
    const { city, next } = walledCity(s, ['walls']);
    const b = storm(s, city, next, ['albion_fusiliers'], ['tsardom_rifles']);
    const g = battleGrid();
    const att = b.units.find((u) => u.side === 0)!;
    const inside = g.index(b.walls!.col + 1, 4);
    att.movesLeft = 40;
    expect(pathTo(b, att, inside)).toBeNull();
    // Stand before the gate and batter it down.
    const gate = g.index(b.walls!.col, 4);
    att.pos = g.neighbors(gate).find((n) => g.col(n) < b.walls!.col)!;
    expect(breachMode(b, att, gate)).toBe('melee');
    let guard = 0;
    while (b.tiles[gate].kind === 'gate' && guard++ < 50) {
      att.acted = false;
      attackStructure(b, att.uid, gate);
    }
    expect(b.tiles[gate].kind).toBe('rough');
    expect(b.tiles[gate].deco).toBe('rubble');
    att.acted = false;
    att.movesLeft = 40;
    expect(pathTo(b, att, inside)).not.toBeNull();
  });

  it('troops behind the wall are hard to shoot', () => {
    const s = testGame(5);
    const { city, next } = walledCity(s, ['walls']);
    const b = storm(s, city, next, ['albion_riflemen'], ['tsardom_rifles']);
    const g = battleGrid();
    const def = b.units.find((u) => u.side === 1)!;
    expect(behindWalls(b, def.pos, g.index(2, 4))).toBe(true);
    expect(behindWalls(b, def.pos, g.index(b.walls!.col + 1, 2))).toBe(false);
  });

  it('artillery and siege engines batter walls harder than infantry', () => {
    const s = testGame(5);
    const { city, next } = walledCity(s, ['walls']);
    const b = storm(s, city, next, ['albion_fusiliers', 'electorate_howitzer'], ['tsardom_rifles']);
    const g = battleGrid();
    const [inf, how] = b.units.filter((u) => u.side === 0);
    const wall = g.index(b.walls!.col, 2);
    inf.pos = g.neighbors(wall).find((n) => g.col(n) < b.walls!.col)!;
    how.pos = g.index(b.walls!.col - 3, 3);
    expect(breachMode(b, how, wall)).toBe('ranged');
    let infDmg = 0;
    let howDmg = 0;
    for (let i = 0; i < 30; i++) {
      b.tiles[wall].hp = 99;
      inf.acted = false;
      attackStructure(b, inf.uid, wall);
      infDmg += 99 - b.tiles[wall].hp!;
      b.tiles[wall].hp = 99;
      how.acted = false;
      how.ammo = 10;
      attackStructure(b, how.uid, wall);
      howDmg += 99 - b.tiles[wall].hp!;
    }
    expect(howDmg).toBeGreaterThan(infDmg * 2);
  });

  it('the AI storms a walled city and the battle ends', () => {
    const s = testGame(5);
    const { city, next } = walledCity(s, ['walls']);
    const b = storm(s, city, next, ['electorate_howitzer', 'electorate_howitzer', 'albion_fusiliers', 'albion_fusiliers', 'albion_fusiliers', 'albion_lancers'], ['tsardom_rifles']);
    const walls = () => b.tiles.filter(isFortification).length;
    const before = walls();
    runBattleToEnd(b);
    expect(b.over).toBe(true);
    expect(walls()).toBeLessThan(before);
  });

  it('an army camped next to a city besieges it, battering the walls and cutting supply', () => {
    const s = testGame(5);
    const { city, next } = walledCity(s, ['walls']);
    createArmy(s, 1, 0, city.tile, [createUnit(s, 'tsardom_rifles', 1).id]);
    const prodBefore = cityYields(s, city).prod;
    createArmy(s, 0, 0, next, [createUnit(s, 'albion_fusiliers', 0).id, createUnit(s, 'electorate_howitzer', 0).id]);
    expect(besiegers(s, city)).toHaveLength(1);
    updateSieges(s);
    expect(isBesieged(city)).toBe(true);
    expect(city.siege!.damage).toBeCloseTo(0.2);
    expect(cityYields(s, city).prod).toBeLessThan(prodBefore);
    for (let i = 0; i < 6; i++) updateSieges(s);
    expect(city.siege!.damage).toBeCloseTo(0.85);
    // Hunger after the fourth season.
    const g = armyAt(s, 0, city.tile)!;
    expect(s.units[g.units[0]].hp).toBeLessThan(WALL_HP[2].wall);
    // The battered walls go into battle weakened.
    const att = armyAt(s, 0, next)!;
    const b = createBattle(s, makeEngagement(s, att, 0, city.tile));
    const gate = b.tiles.find((t) => t.kind === 'gate');
    expect(gate?.hp ?? 0).toBeLessThanOrEqual(Math.round(WALL_HP[2].gate * 0.15));
    // Lift the siege: the walls mend.
    for (const id of [...att.units]) delete s.units[id];
    delete s.armies[att.id];
    updateSieges(s);
    expect(isBesieged(city)).toBe(false);
    expect(city.siege!.damage).toBeCloseTo(0.7);
  });

  it('Powers at peace do not besiege each other', () => {
    const s = testGame(5, undefined, false, true);
    const { city, next } = walledCity(s, ['walls']);
    createArmy(s, 0, 0, next, [createUnit(s, 'albion_fusiliers', 0).id]);
    updateSieges(s);
    expect(isBesieged(city)).toBe(false);
  });
});
