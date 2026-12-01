import { describe, expect, it } from 'vitest';
import { testGame } from './helpers';
import { DISPATCHES, PAPERS } from '../src/core/data/dispatches';
import { DISPATCH_GAP, aiDispatchChoice, answerDispatch, choiceProblem, dispatchView, rollDispatch } from '../src/core/dispatches';
import { RACE_IDS, type RaceId } from '../src/core/data/races';
import { citiesOf } from '../src/core/state';
import { cityUnrest } from '../src/core/economy';
import { validateState } from '../src/core/validate';
import { runAITurn } from '../src/core/ai/strategic';
import { endTurn } from '../src/core/turn';

/** A game with the human as `race`, a dispatch of `id` waiting about their capital. */
function withDispatch(id: string, race: RaceId = 'albion') {
  const s = testGame(77, [race, 'tsardom', 'khem', 'electorate']);
  const p = s.players[0];
  p.gold = 500;
  p.mana = 200;
  s.turn = 10;
  const cap = s.cities[p.capitalId!];
  // Make the capital coastal for the dispatches that need a harbour.
  cap.coastal = true;
  cap.pop = 5;
  p.dispatch = { id, city: cap.id, rival: 1, turn: s.turn };
  return { s, p, cap };
}

describe('dispatches', () => {
  it('every nation has its paper, and every dispatch prints cleanly', () => {
    for (const r of RACE_IDS) expect(PAPERS[r], r).toBeTruthy();
    for (const d of DISPATCHES) {
      const { s } = withDispatch(d.id, d.only?.[0] ?? 'albion');
      const v = dispatchView(s, 0)!;
      expect(v, d.id).toBeTruthy();
      const all = [v.headline, ...v.text, ...v.choices.map((c) => c.label + c.effects)].join(' ');
      expect(all, d.id).not.toMatch(/\{|\}|undefined|NaN/);
      expect(v.choices.length, d.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('the last answer always costs nothing, so an unread paper can always be settled', () => {
    for (const d of DISPATCHES) {
      const last = d.choices[d.choices.length - 1];
      expect(last.fx.gold ?? 0, d.id).toBeGreaterThanOrEqual(0);
      expect(last.fx.aether ?? 0, d.id).toBeGreaterThanOrEqual(0);
    }
  });

  it('every answer to every dispatch leaves the world sound', () => {
    for (const d of DISPATCHES) d.choices.forEach((_c, i) => {
      const { s } = withDispatch(d.id, d.only?.[0] ?? 'albion');
      const r = answerDispatch(s, 0, i);
      expect(r.ok, `${d.id}/${i}`).toBe(true);
      expect(s.players[0].dispatch).toBeNull();
      expect(validateState(s), `${d.id}/${i}`).toEqual([]);
    });
  });

  it('answers cost what they say, and moods stir the city', () => {
    const { s, p, cap } = withDispatch('strike');
    const gold = p.gold;
    expect(answerDispatch(s, 0, 0).ok).toBe(true);
    expect(p.gold).toBe(gold - 50);
    expect(cityUnrest(s, cap).parts).toContainEqual([expect.stringMatching(/^Strike at the .* mills$/), -10]);
    // The mood passes.
    s.turn += 7;
    expect(cityUnrest(s, cap).parts.some(([why]) => /Strike/.test(why))).toBe(false);
    // A poor Power cannot pay.
    const w = withDispatch('exhibition');
    w.p.gold = 10;
    expect(choiceProblem(w.s, 0, 0)).toMatch(/gold/);
    expect(answerDispatch(w.s, 0, 0).ok).toBe(false);
  });

  it('an unread paper is settled the next season with the answer that costs nothing', () => {
    const { s, p } = withDispatch('beast');
    const lairs = Object.values(s.armies).filter((a) => a.guard).length;
    s.turn = 11;
    p.lastDispatch = s.turn;
    rollDispatch(s, 0);
    expect(p.dispatch).toBeNull();
    // "It is only a dog": a lair near the city.
    expect(Object.values(s.armies).filter((a) => a.guard).length).toBe(lairs + 1);
  });

  it('the AI weighs its answers and never picks one it cannot pay for', () => {
    const { s, p } = withDispatch('stranger');
    p.gold = 50;
    expect(aiDispatchChoice(s, 0)).toBe(1);
    p.gold = 900;
    expect(aiDispatchChoice(s, 0)).toBe(0);
  });

  it('papers come now and then in a long game, never too often', () => {
    const s = testGame(515, ['albion', 'undermere', 'sidereal', 'brine'], true);
    const seen: Record<number, number[]> = {};
    while (s.turn <= 70 && s.winner == null) {
      const pid = s.currentPlayer;
      runAITurn(s, pid);
      endTurn(s);
      for (const p of s.players) if (p.lastDispatch != null && !(seen[p.id] ??= []).includes(p.lastDispatch)) seen[p.id].push(p.lastDispatch);
    }
    expect(validateState(s)).toEqual([]);
    const all = Object.values(seen).flat().length;
    expect(all).toBeGreaterThan(2);
    for (const turns of Object.values(seen)) for (let i = 1; i < turns.length; i++) expect(turns[i] - turns[i - 1]).toBeGreaterThanOrEqual(DISPATCH_GAP);
    expect(s.events.some((e) => e.kind === 'dispatch') || all > 0).toBe(true);
    expect(citiesOf(s, 0).length + citiesOf(s, 1).length).toBeGreaterThan(0);
  }, 120000);
});
