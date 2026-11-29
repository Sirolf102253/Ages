import { describe, expect, it } from 'vitest';
import { testGame } from './helpers';
import { allCompanions, companionCost, hireCompanion, hireProblem, rollCompanionOffer } from '../src/core/companions';
import { armyOfUnit, createArmy, createUnit, gridOf, armyAt } from '../src/core/state';
import { armyVisionRadius } from '../src/core/vision';
import { createBattle, effAttack, effRangedAttack, liveUnits } from '../src/core/combat/battle';
import { makeEngagement } from '../src/core/engagement';
import { TERRAIN } from '../src/core/data/terrain';
import type { GameState } from '../src/core/types';

function duel(s: GameState, a: string[], d: string[]) {
  const g = gridOf(s);
  for (let i = 0; i < g.size; i++) {
    if (s.planes[0].terrain[i] !== 'grass' || armyAt(s, 0, i)) continue;
    for (const n of g.neighbors(i)) if (s.planes[0].terrain[n] === 'grass' && !armyAt(s, 0, n)) {
      const A = createArmy(s, 0, 0, i, a.map((x) => createUnit(s, x, 0).id));
      createArmy(s, 1, 0, n, d.map((x) => createUnit(s, x, 1).id));
      return makeEngagement(s, A, 0, n);
    }
  }
  throw new Error('no spot');
}

describe('companions', () => {
  it('there are seven unique companions', () => {
    expect(allCompanions().length).toBe(7);
  });

  it('offers arrive over time and can be hired once', () => {
    const s = testGame(3);
    s.turn = 10;
    let offered = false;
    for (let i = 0; i < 200 && !offered; i++) {
      rollCompanionOffer(s, 0);
      offered = s.players[0].companionOffer != null;
    }
    expect(offered).toBe(true);
    const id = s.players[0].companionOffer!;
    s.players[0].gold = 0;
    expect(hireProblem(s, 0)).toMatch(/gold/);
    s.players[0].gold = 1000;
    const cost = companionCost(s, 0);
    const r = hireCompanion(s, 0);
    expect(r.ok).toBe(true);
    expect(s.players[0].gold).toBe(1000 - cost);
    expect(s.companionsHired).toContain(id);
    expect(companionCost(s, 0)).toBeGreaterThan(cost);
    // nobody else can be offered the same companion
    for (let i = 0; i < 300; i++) {
      rollCompanionOffer(s, 1);
      expect(s.players[1].companionOffer).not.toBe(id);
    }
    if (r.ok) expect(armyOfUnit(s, r.unitId)).toBeDefined();
  });

  it('a Leader inspires the rest of the side, Elusive units are hard to shoot', () => {
    const s = testGame(4);
    const e = duel(s, ['comp_adventurer', 'albion_fusiliers'], ['comp_invisible', 'albion_riflemen']);
    const b = createBattle(s, e);
    const fus = liveUnits(b, 0).find((u) => u.def === 'albion_fusiliers')!;
    const adv = liveUnits(b, 0).find((u) => u.def === 'comp_adventurer')!;
    expect(effAttack(b, fus)).toBe(fus.attack + 1);
    expect(effAttack(b, adv)).toBe(adv.attack); // a leader doesn't inspire himself
    const rifle = liveUnits(b, 1).find((u) => u.def === 'albion_riflemen')!;
    const inv = liveUnits(b, 1).find((u) => u.def === 'comp_invisible')!;
    expect(effRangedAttack(b, rifle, fus, rifle.pos)).toBeGreaterThan(effRangedAttack(b, rifle, inv, rifle.pos) + 2);
    void inv;
  });

  it("a Scout widens an army's sight", () => {
    const s = testGame(4);
    const g = gridOf(s);
    let t = -1;
    for (let i = 0; i < g.size; i++) if (s.planes[0].terrain[i] === 'grass' && !armyAt(s, 0, i)) { t = i; break; }
    const plain = createArmy(s, 0, 0, t, [createUnit(s, 'albion_fusiliers', 0).id]);
    const r0 = armyVisionRadius(s, plain.id);
    plain.units.push(createUnit(s, 'comp_detective', 0).id);
    expect(armyVisionRadius(s, plain.id)).toBe(r0 + 2);
    void TERRAIN;
  });
});
