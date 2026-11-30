import { describe, expect, it } from 'vitest';
import { testGame } from './helpers';
import { UNITS } from '../src/core/data/units';
import { unitActives } from '../src/core/data/abilities';
import { armyAt, cityAt, createArmy, createUnit, gridOf } from '../src/core/state';
import { TERRAIN } from '../src/core/data/terrain';
import { makeEngagement } from '../src/core/engagement';
import {
  activeReady, battleGrid, createBattle, effAttack, endSideTurn, healAlly, inflict, leaderBonus, liveUnits, useActive, type Battle, type BUnit,
} from '../src/core/combat/battle';
import { runBattleToEnd } from '../src/core/combat/battleAI';
import type { GameState } from '../src/core/types';

const g = battleGrid();

function pair(s: GameState) {
  const grid = gridOf(s);
  const terr = s.planes[0].terrain;
  const free = (t: number) => TERRAIN[terr[t]].settle && !armyAt(s, 0, t) && !cityAt(s, 0, t) && s.planes[0].site[t] < 0 && !s.seams.some((x) => x.tile === t);
  for (let t = 0; t < grid.size; t++) {
    if (!free(t) || Object.values(s.cities).some((c) => c.plane === 0 && grid.distance(c.tile, t) < 4)) continue;
    const n = grid.neighbors(t).find(free);
    if (n != null) return [t, n];
  }
  throw new Error('no pair');
}

function battle(att: string[], def: string[]): Battle {
  const s = testGame(9);
  const [a, d] = pair(s);
  const A = createArmy(s, 0, 0, a, att.map((x) => createUnit(s, x, 0).id));
  createArmy(s, 1, 0, d, def.map((x) => createUnit(s, x, 1).id));
  return createBattle(s, makeEngagement(s, A, 0, d));
}

/** Put a unit at column c, row r. */
function place(u: BUnit, c: number, r: number) {
  u.pos = g.index(c, r);
}

describe('battle abilities', () => {
  it('units get abilities that fit what they are', () => {
    expect(unitActives(UNITS.albion_fusiliers)).toContain('volley');
    expect(unitActives(UNITS.albion_riflemen)).toContain('snipe');
    expect(unitActives(UNITS.albion_maxim)).toContain('suppress');
    expect(unitActives(UNITS.electorate_howitzer)).toContain('barrage');
    expect(unitActives(UNITS.mon_spider)).toContain('web');
    expect(unitActives(UNITS.ascendant)).toContain('rally');
    expect(unitActives(UNITS.wisdom_horror)).toContain('terror');
    expect(unitActives(UNITS.albion_colonists)).toEqual([]);
  });

  it('burning hurts at the start of each of its turns, then goes out', () => {
    const b = battle(['albion_fusiliers'], ['tsardom_rifles']);
    const [, d] = b.units;
    const hp = d.hp;
    inflict(b, d, 'burning', 2);
    endSideTurn(b); // defenders' turn begins: burns
    expect(d.hp).toBe(hp - 2);
    endSideTurn(b); // round 2, attackers
    endSideTurn(b); // defenders again: burns, then the fire runs out at the end of the turn
    expect(d.hp).toBe(hp - 4);
    endSideTurn(b);
    expect(d.status.burning).toBeUndefined();
  });

  it('a stunned unit loses its turn', () => {
    const b = battle(['albion_fusiliers'], ['tsardom_rifles']);
    const d = b.units[1];
    inflict(b, d, 'stunned', 1);
    endSideTurn(b);
    expect(d.acted).toBe(true);
    expect(d.movesLeft).toBe(0);
  });

  it('suppressing fire pins down the target and those beside it', () => {
    const b = battle(['albion_maxim'], ['tsardom_rifles', 'tsardom_rifles', 'tsardom_rifles']);
    const [mg, t1, t2, t3] = b.units;
    place(mg, 2, 4);
    place(t1, 6, 4);
    place(t2, 7, 4);
    place(t3, 10, 1);
    const before = effAttack(b, t2);
    expect(useActive(b, mg.uid, 'suppress', t1.uid)).toBe(true);
    expect(t2.status.suppressed).toBe(2);
    expect(t3.status.suppressed).toBeUndefined();
    expect(effAttack(b, t2)).toBe(before - 2);
    // On cooldown until its third turn from now.
    expect(activeReady(mg, 'suppress')).toBe(false);
    for (let i = 0; i < 5; i++) endSideTurn(b);
    expect(activeReady(mg, 'suppress')).toBe(false);
    endSideTurn(b);
    expect(activeReady(mg, 'suppress')).toBe(true);
  });

  it('a leader commands only those within two hexes', () => {
    const b = battle(['albion_fusiliers', 'albion_fusiliers'], ['tsardom_rifles']);
    const [x, y] = b.units;
    x.abilities.push('leader');
    place(x, 2, 4);
    place(y, 3, 4);
    expect(leaderBonus(b, y)).toBe(1);
    place(y, 6, 4);
    expect(leaderBonus(b, y)).toBe(0);
  });

  it('rally steadies and inspires nearby allies', () => {
    const b = battle(['ascendant', 'albion_fusiliers'], ['tsardom_rifles']);
    const [asc, f] = b.units;
    place(asc, 2, 4);
    place(f, 3, 4);
    inflict(b, f, 'shaken', 2);
    expect(useActive(b, asc.uid, 'rally')).toBe(true);
    expect(f.status.shaken).toBeUndefined();
    expect(f.status.inspired).toBe(2);
    // Inspired units can't be shaken.
    expect(inflict(b, f, 'shaken', 2)).toBe(false);
  });

  it('a medic treats poison', () => {
    const b = battle(['albion_fusiliers', 'albion_fusiliers'], ['tsardom_rifles']);
    const [m, p] = b.units;
    m.abilities.push('healer');
    place(m, 2, 4);
    place(p, 3, 4);
    inflict(b, p, 'poisoned', 2);
    expect(healAlly(b, m.uid, p.uid)).toBe(true);
    expect(p.status.poisoned).toBeUndefined();
  });

  it('AI battles with abilities still come to an end', () => {
    for (let i = 0; i < 4; i++) {
      const b = battle(['albion_maxim', 'albion_riflemen', 'albion_fusiliers', 'ascendant', 'electorate_howitzer'], ['mon_spider', 'wisdom_horror', 'tsardom_rifles', 'tsardom_cossacks']);
      runBattleToEnd(b);
      expect(b.over).toBe(true);
      expect(liveUnits(b).length).toBeGreaterThan(0);
    }
  });
});
