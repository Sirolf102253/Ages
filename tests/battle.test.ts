import { describe, expect, it } from 'vitest';
import { testGame } from './helpers';
import { createArmy, createUnit, gridOf, armyAt } from '../src/core/state';
import { makeEngagement, applyBattleOutcome } from '../src/core/engagement';
import { createBattle, battleOutcome, liveUnits, meleeAttack, moveUnit, meleeOptions, reachable, hitChance } from '../src/core/combat/battle';
import { autoResolve, runBattleToEnd } from '../src/core/combat/battleAI';
import type { GameState } from '../src/core/types';

function duel(s: GameState, a: string[], d: string[]) {
  const grid = gridOf(s);
  // find two free adjacent grass-ish tiles on plane 0
  let t1 = -1, t2 = -1;
  for (let i = 0; i < grid.size && t1 < 0; i++) {
    if (s.planes[0].terrain[i] !== 'grass' || armyAt(s, 0, i)) continue;
    for (const n of grid.neighbors(i)) if (s.planes[0].terrain[n] === 'grass' && !armyAt(s, 0, n)) { t1 = i; t2 = n; break; }
  }
  const A = createArmy(s, 0, 0, t1, a.map((x) => createUnit(s, x, 0).id));
  const D = createArmy(s, 1, 0, t2, d.map((x) => createUnit(s, x, 1).id));
  return { A, D, e: makeEngagement(s, A, 0, t2) };
}

describe('battle engine', () => {
  it('hit chance is bounded and monotonic', () => {
    expect(hitChance(4, 4)).toBeCloseTo(0.55);
    expect(hitChance(20, 0)).toBe(0.95);
    expect(hitChance(0, 20)).toBe(0.1);
    expect(hitChance(6, 4)).toBeGreaterThan(hitChance(5, 4));
  });

  it('deploys both sides on opposite edges', () => {
    const s = testGame(1);
    const { e } = duel(s, ['albion_fusiliers', 'albion_riflemen'], ['mon_werewolf', 'mon_werewolf']);
    const b = createBattle(s, e);
    for (const u of b.units) {
      const col = u.pos % 13;
      if (u.side === 0) expect(col).toBeLessThanOrEqual(1);
      else expect(col).toBeGreaterThanOrEqual(11);
    }
  });

  it('units move and melee', () => {
    const s = testGame(1);
    const { e } = duel(s, ['albion_lancers'], ['mon_highwaymen']);
    const b = createBattle(s, e);
    const k = liveUnits(b, 0)[0];
    const r = reachable(b, k);
    expect(r.size).toBeGreaterThan(5);
    // walk forward until adjacent
    for (let i = 0; i < 6 && meleeOptions(b, k).size === 0; i++) {
      const best = [...r.keys()].sort((x, y) => (y % 13) - (x % 13))[0];
      moveUnit(b, k.uid, best);
      break;
    }
    expect(k.pos % 13).toBeGreaterThan(1);
  });

  it('stronger armies usually win auto-resolve', () => {
    let wins = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = testGame(seed);
      const { e } = duel(s, ['albion_lancers', 'albion_lancers', 'albion_maxim', 'albion_riflemen'], ['mon_werewolf', 'mon_highwaymen']);
      const o = autoResolve(s, e);
      if (o.attackerWon) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(18);
  });

  it('weak armies usually lose', () => {
    let wins = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = testGame(seed);
      const { e } = duel(s, ['albion_fusiliers'], ['mon_behemoth', 'mon_spectre', 'mon_werewolf']);
      if (autoResolve(s, e).attackerWon) wins++;
    }
    expect(wins).toBeLessThanOrEqual(2);
  });

  it('battles always terminate and outcomes apply cleanly', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const s = testGame(seed);
      const { A, D, e } = duel(s, ['albion_fusiliers', 'albion_riflemen', 'albion_thaumaturge'], ['mon_spider', 'mon_werewolf', 'mon_highwaymen']);
      const b = createBattle(s, e);
      runBattleToEnd(b);
      expect(b.over).toBe(true);
      const o = battleOutcome(b);
      applyBattleOutcome(s, e, o);
      if (o.attackerWon) {
        expect(s.armies[D.id]).toBeUndefined();
        expect(s.armies[A.id].tile).toBe(e.tile);
      } else {
        expect(s.armies[A.id]?.tile ?? e.fromTile).toBe(e.fromTile);
      }
      for (const u of Object.values(s.units)) expect(u.hp).toBeGreaterThan(0);
    }
  });

  it('first strike retaliates before the attacker', () => {
    const s = testGame(2);
    const { e } = duel(s, ['mon_werewolf'], ['albion_fusiliers']);
    const b = createBattle(s, e);
    const w = liveUnits(b, 0)[0];
    const h = liveUnits(b, 1)[0];
    // place adjacent
    w.pos = 6 + 13 * 4; h.pos = 7 + 13 * 4;
    meleeAttack(b, w.uid, h.uid);
    const melee = b.fx.filter((f) => f.t === 'melee');
    expect(melee[0]).toMatchObject({ uid: h.uid, retaliation: true });
  });
});
