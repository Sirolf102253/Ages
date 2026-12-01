import { describe, expect, it } from 'vitest';
import { createGame, PLAYER_COLORS } from '../src/core/mapgen';
import { runAITurn } from '../src/core/ai/strategic';
import { endTurn } from '../src/core/turn';
import { validateState } from '../src/core/validate';
import { citiesOf, gridOf } from '../src/core/state';
import { TERRAIN } from '../src/core/data/terrain';
import { hasAbility, unitDef } from '../src/core/data/units';
import type { GameState } from '../src/core/types';

/** Land masses of the Surface. */
function masses(s: GameState): Int32Array {
  const g = gridOf(s);
  const terr = s.planes[0].terrain;
  const out = new Int32Array(g.size).fill(-1);
  let id = 0;
  for (let t = 0; t < g.size; t++) {
    if (out[t] >= 0 || TERRAIN[terr[t]].water || TERRAIN[terr[t]].move == null) continue;
    const q = [t];
    out[t] = id;
    while (q.length) for (const n of g.neighbors(q.pop()!)) if (out[n] < 0 && !TERRAIN[terr[n]].water && TERRAIN[terr[n]].move != null) {
      out[n] = id;
      q.push(n);
    }
    id++;
  }
  return out;
}

describe('across the water', () => {
  it('AIs on an archipelago build troopships and carry the war to other islands', () => {
    const s = createGame({
      seed: 2024, landform: 'archipelago', width: 40, height: 26,
      players: (['albion', 'electorate', 'republic', 'dragon'] as const).map((race, i) => ({ name: race, race, isAI: true, color: PLAYER_COLORS[i], threads: {} })),
    });
    for (const p of s.players) p.ai ??= { roles: {}, targets: {}, aggression: 0.9 };
    for (const r of Object.values(s.diplomacy)) Object.assign(r, { stance: 'war', met: true });
    const m = masses(s);
    let troopships = 0;
    let errs: string[] = [];
    let spread = 0;
    while (s.turn <= 120 && s.winner == null) {
      runAITurn(s, s.currentPlayer);
      const e = validateState(s);
      if (e.length && !errs.length) errs = [`turn ${s.turn}`, ...e.slice(0, 4)];
      endTurn(s);
      troopships = Math.max(troopships, Object.values(s.units).filter((u) => hasAbility(unitDef(u.def), 'transport')).length);
      for (const p of s.players) spread = Math.max(spread, new Set(citiesOf(s, p.id).filter((c) => c.plane === 0).map((c) => m[c.tile])).size);
    }
    console.log(`archipelago: turn ${s.turn}, troopships ${troopships}, most islands held by one Power ${spread}`);
    expect(errs).toEqual([]);
    expect(troopships).toBeGreaterThan(0);
    expect(spread).toBeGreaterThan(1);
  }, 240000);
});
