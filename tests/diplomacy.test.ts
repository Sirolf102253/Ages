import { describe, expect, it } from 'vitest';
import { testGame } from './helpers';
import { TERRAIN } from '../src/core/data/terrain';
import { findPath } from '../src/core/movement';
import { armyAt, atWar, cityAt, createArmy, createUnit, gridOf, relKey } from '../src/core/state';
import { moveArmy } from '../src/core/actions';
import {
  aiDiplomacy, aiWouldMakePeace, answerProposal, attitude, declareWar, declareWarAction, makePeace, proposePeace, relation, sendGift, TRUCE_TURNS,
} from '../src/core/diplomacy';
import { migrateState, STATE_VERSION } from '../src/core/migrate';
import { updateVision } from '../src/core/vision';
import type { GameState } from '../src/core/types';

/** Two free, adjacent, walkable land hexes far from any city. */
function pair(s: GameState) {
  const g = gridOf(s);
  const terr = s.planes[0].terrain;
  const free = (t: number) => TERRAIN[terr[t]].settle && !armyAt(s, 0, t) && !cityAt(s, 0, t) && s.planes[0].site[t] < 0 && !s.seams.some((x) => x.tile === t);
  for (let t = 0; t < g.size; t++) {
    if (!free(t)) continue;
    if (Object.values(s.cities).some((c) => c.plane === 0 && g.distance(c.tile, t) < 4)) continue;
    const n = g.neighbors(t).find(free);
    if (n != null) return [t, n];
  }
  throw new Error('no pair');
}

function face(s: GameState) {
  const [a, b] = pair(s);
  const mine = createArmy(s, 0, 0, a, [createUnit(s, 'albion_fusiliers', 0).id]);
  const theirs = createArmy(s, 1, 0, b, [createUnit(s, 'tsardom_rifles', 1).id]);
  return { mine, theirs, a, b };
}

describe('diplomacy', () => {
  it('a new game starts at peace, and no one has met', () => {
    const s = testGame(7, undefined, false, true);
    for (const r of Object.values(s.diplomacy)) {
      expect(r.stance).toBe('peace');
    }
    expect(atWar(s, 0, 1)).toBe(false);
    expect(atWar(s, 0, -1)).toBe(true); // independents are always hostile
    expect(s.players.every((p) => p.reputation === 50)).toBe(true);
  });

  it('first sight of another Power makes contact', () => {
    const s = testGame(7, undefined, false, true);
    for (const r of Object.values(s.diplomacy)) r.met = false;
    face(s);
    updateVision(s, s.players[0]);
    expect(relation(s, 0, 1)!.met).toBe(true);
    expect(s.events.some((e) => e.kind === 'diplomacy' && e.to === 0 && e.text.includes('contact'))).toBe(true);
  });

  it('armies at peace may not enter each other’s hexes; at war they fight', () => {
    const s = testGame(7, undefined, false, true);
    const { mine, b } = face(s);
    expect(findPath(s, mine, b)).toBeNull();
    expect(moveArmy(s, mine.id, [b]).stop).toBe('blocked');
    declareWar(s, 0, 1);
    const p = findPath(s, mine, b);
    expect(p?.attack).toBe(true);
    expect(moveArmy(s, mine.id, [b]).stop).toBe('engage');
  });

  it('breaking a treaty before it lapses costs reputation', () => {
    const s = testGame(7, undefined, false, true);
    s.diplomacy[relKey(0, 1)].met = true;
    makePeace(s, 0, 1);
    expect(relation(s, 0, 1)!.truceUntil).toBe(s.turn + TRUCE_TURNS);
    expect(declareWarAction(s, 0, 1).ok).toBe(true);
    expect(s.players[0].reputation).toBe(25);
    expect(attitude(s, s.players[2], s.players[0])).toBeLessThan(attitude(s, s.players[2], s.players[3]));
    // After the treaty has run its course there is no dishonour.
    makePeace(s, 0, 2);
    s.turn += TRUCE_TURNS;
    declareWar(s, 0, 2);
    expect(s.players[0].reputation).toBe(25);
  });

  it('a losing AI accepts peace; a winning one wants paying', () => {
    const s = testGame(7);
    s.turn = 20;
    const r = relation(s, 0, 1)!;
    r.since = 5;
    // Player 1 is crushingly strong: it refuses a bare offer.
    for (let i = 0; i < 12; i++) createArmy(s, 1, 0, 0, [createUnit(s, 'tsardom_rifles', 1).id]);
    expect(aiWouldMakePeace(s, s.players[1], s.players[0])).toBe(false);
    expect(proposePeace(s, 0, 1).ok).toBe(false);
    // Player 2 is weak against a mighty player 0.
    for (let i = 0; i < 12; i++) createArmy(s, 0, 0, 0, [createUnit(s, 'albion_fusiliers', 0).id]);
    relation(s, 0, 2)!.since = 5;
    expect(proposePeace(s, 0, 2).ok).toBe(true);
    expect(atWar(s, 0, 2)).toBe(false);
  });

  it('gifts warm an AI towards the giver', () => {
    const s = testGame(7, undefined, false, true);
    s.players[0].gold = 500;
    const before = attitude(s, s.players[1], s.players[0]);
    expect(sendGift(s, 0, 1, 100).ok).toBe(true);
    expect(s.players[0].gold).toBe(400);
    expect(attitude(s, s.players[1], s.players[0])).toBeGreaterThan(before);
  });

  it('refusing tribute means war; paying it keeps the peace', () => {
    const s = testGame(7, undefined, false, true);
    s.players[0].gold = 300;
    s.proposals.push({ id: 900, from: 1, to: 0, kind: 'tribute', gold: 100, turn: s.turn });
    s.proposals.push({ id: 901, from: 2, to: 0, kind: 'tribute', gold: 100, turn: s.turn });
    answerProposal(s, 900, true);
    expect(s.players[0].gold).toBe(200);
    expect(atWar(s, 0, 1)).toBe(false);
    answerProposal(s, 901, false);
    expect(atWar(s, 0, 2)).toBe(true);
    expect(s.proposals).toHaveLength(0);
  });

  it('the AI turns on anyone working the Great Work', () => {
    const s = testGame(7, undefined, true, true);
    for (const r of Object.values(s.diplomacy)) r.met = true;
    s.players[0].greatWork = 10;
    aiDiplomacy(s, s.players[1]);
    expect(atWar(s, 1, 0)).toBe(true);
    expect(aiWouldMakePeace(s, s.players[1], s.players[0], 1000)).toBe(false);
  });

  it('older saves load with everyone at war, as before diplomacy', () => {
    const s = testGame(7, undefined, false, true);
    const old = JSON.parse(JSON.stringify(s)) as GameState & { diplomacy?: unknown; proposals?: unknown };
    old.version = 3;
    delete old.diplomacy;
    delete old.proposals;
    for (const p of old.players) delete (p as { reputation?: number }).reputation;
    const m = migrateState(old as GameState);
    expect(m.version).toBe(STATE_VERSION);
    expect(Object.values(m.diplomacy).every((r) => r.stance === 'war' && r.met)).toBe(true);
    expect(m.players.every((p) => p.reputation === 50)).toBe(true);
  });
});
