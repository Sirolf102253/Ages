import { describe, expect, it } from 'vitest';
import { testGame } from './helpers';
import { keystones, keystonesHeld, greatWorkRequired, GREAT_WORK_SPELL, GREAT_WORK_BASE } from '../src/core/greatwork';
import { castStrategic, strategicCastProblem } from '../src/core/actions';
import { beginPlayerTurn } from '../src/core/turn';
import { armyAt } from '../src/core/state';
import { validateState } from '../src/core/validate';

describe('the Great Work', () => {
  it('places one guarded Keystone on every world', () => {
    const s = testGame(42);
    const ks = keystones(s);
    expect(ks.map((k) => k.plane).sort()).toEqual([0, 1, 2]);
    for (const k of ks) {
      const guard = armyAt(s, k.plane, k.tile);
      expect(guard?.owner).toBe(-1);
      expect(guard!.units.length).toBeGreaterThanOrEqual(3);
    }
    expect(validateState(s)).toEqual([]);
  });

  it('needs a Keystone to begin, and more Keystones make it shorter', () => {
    const s = testGame(42);
    const p = s.players[0];
    p.knownSpells.push(GREAT_WORK_SPELL);
    p.mana = 500;
    p.castingLeft = 200;
    expect(strategicCastProblem(s, 0, GREAT_WORK_SPELL, {})).toMatch(/Keystone/);
    const ks = keystones(s);
    ks[0].owner = 0;
    expect(greatWorkRequired(s, 0)).toBe(GREAT_WORK_BASE);
    ks[1].owner = 0;
    expect(greatWorkRequired(s, 0)).toBeLessThan(GREAT_WORK_BASE);
    expect(castStrategic(s, 0, GREAT_WORK_SPELL, {}).ok).toBe(true);
    expect(p.greatWork).toBe(0);
    expect(s.events.some((e) => e.kind === 'greatwork' && e.to === -1)).toBe(true);
  });

  it('channels casting skill each turn and wins when complete', () => {
    const s = testGame(42);
    const p = s.players[0];
    for (const k of keystones(s)) k.owner = 0;
    expect(keystonesHeld(s, 0)).toBe(3);
    p.greatWork = 0;
    let turns = 0;
    while (s.winner == null && turns < 60) {
      p.mana = 1000;
      beginPlayerTurn(s, 0);
      turns++;
    }
    expect(s.winner).toBe(0);
    expect(s.victory).toBe('greatwork');
    expect(turns).toBeGreaterThan(3);
  });

  it('pauses when no Keystone is held', () => {
    const s = testGame(42);
    const p = s.players[0];
    p.greatWork = 10;
    p.mana = 1000;
    beginPlayerTurn(s, 0);
    expect(p.greatWork).toBe(10);
  });
});
