import { describe, expect, it } from 'vitest';
import { testGame } from './helpers';
import { endTurn } from '../src/core/turn';
import { runAITurn } from '../src/core/ai/strategic';
import { validateState } from '../src/core/validate';
import { citiesOf } from '../src/core/state';
import type { RaceId } from '../src/core/data/races';

function play(seed: number, turns: number, races: RaceId[] = ['albion', 'tsardom', 'khem', 'electorate']) {
  const s = testGame(seed, races, true);
  const stats: string[] = [];
  let firstErr: string[] = [];
  while (s.turn <= turns && s.winner == null) {
    runAITurn(s, s.currentPlayer);
    const errs = validateState(s);
    if (errs.length && !firstErr.length) firstErr = [`turn ${s.turn} p${s.currentPlayer}`, ...errs.slice(0, 8)];
    endTurn(s);
  }
  for (const p of s.players) stats.push(`${p.race}: alive=${p.alive} cities=${citiesOf(s, p.id).length} gold=${Math.round(p.gold)} mana=${Math.round(p.mana)} spells=${p.knownSpells.length} units=${Object.values(s.units).filter((u) => u.owner === p.id).length}`);
  return { s, stats, firstErr };
}

describe('AI soak', () => {
  for (const seed of [101, 202, 303]) {
    it(`AI-only game stays valid (seed ${seed})`, () => {
      const t0 = Date.now();
      const { s, stats, firstErr } = play(seed, 120);
      console.log(`seed ${seed}: turn ${s.turn}, winner ${s.winner}, ${Date.now() - t0}ms\n  ` + stats.join('\n  '));
      expect(firstErr).toEqual([]);
      const total = s.players.reduce((n, p) => n + citiesOf(s, p.id).length, 0);
      expect(total).toBeGreaterThan(4);
    }, 120000);
  }

  it('the last three nations hold together (the Republic, the Morlocks, the Martians)', () => {
    const { s, stats, firstErr } = play(606, 90, ['republic', 'morlock', 'mars', 'electorate']);
    console.log(`seed 606: turn ${s.turn}, winner ${s.winner}\n${stats.join('\n')}`);
    expect(firstErr).toEqual([]);
    for (const p of s.players.slice(0, 3)) expect(citiesOf(s, p.id).length + (p.alive ? 0 : 1)).toBeGreaterThan(0);
  }, 240000);

  it('the sea-going nations hold together too (the Brine Court, Undermere, the Sidereal Company)', () => {
    const { s, stats, firstErr } = play(404, 90, ['brine', 'undermere', 'sidereal', 'agartha']);
    console.log(`seed 404: turn ${s.turn}, winner ${s.winner}\n${stats.join('\n')}`);
    expect(firstErr).toEqual([]);
    for (const p of s.players.slice(0, 3)) expect(citiesOf(s, p.id).length + (p.alive ? 0 : 1)).toBeGreaterThan(0);
  }, 240000);
});
