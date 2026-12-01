import { describe, expect, it } from 'vitest';
import { testGame } from './helpers';
import { createArmy, createUnit, gridOf, armyAt } from '../src/core/state';
import { makeEngagement } from '../src/core/engagement';
import { createBattle, battleOutcome, endSideTurn, type Battle } from '../src/core/combat/battle';
import { aiActUnit, aiNextUnit, aiOpenSide, runBattleToEnd } from '../src/core/combat/battleAI';

function battle(seed: number): Battle {
  const s = testGame(seed);
  const grid = gridOf(s);
  let t1 = -1, t2 = -1;
  for (let i = 0; i < grid.size && t1 < 0; i++) {
    if (s.planes[0].terrain[i] !== 'grass' || armyAt(s, 0, i)) continue;
    for (const n of grid.neighbors(i)) if (s.planes[0].terrain[n] === 'grass' && !armyAt(s, 0, n)) { t1 = i; t2 = n; break; }
  }
  const A = createArmy(s, 0, 0, t1, ['albion_fusiliers', 'albion_riflemen', 'albion_lancers', 'albion_maxim'].map((x) => createUnit(s, x, 0).id));
  createArmy(s, 1, 0, t2, ['mon_werewolf', 'mon_highwaymen', 'mon_highwaymen', 'mon_werewolf'].map((x) => createUnit(s, x, 1).id));
  return createBattle(s, makeEngagement(s, A, 0, t2));
}

/** The way the battle screen plays a side: opened once, then a unit at a time. */
function playStepwise(b: Battle) {
  let guard = 0;
  while (!b.over && guard++ < 200) {
    if (!aiOpenSide(b)) continue;
    const done = new Set<number>();
    for (let u = aiNextUnit(b, done); u && !b.over; u = aiNextUnit(b, done)) aiActUnit(b, u, done);
    if (!b.over) endSideTurn(b);
  }
}

describe('battles played a unit at a time', () => {
  it('come out exactly as when the AI plays each side whole', () => {
    for (const seed of [3, 7, 11]) {
      const whole = battle(seed);
      const steps = structuredClone(whole);
      runBattleToEnd(whole);
      playStepwise(steps);
      expect(battleOutcome(steps)).toEqual(battleOutcome(whole));
      expect(steps.log).toEqual(whole.log);
    }
  });
});
