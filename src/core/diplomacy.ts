/**
 * Diplomacy between the Powers: who is at war with whom, first contact,
 * treaties, reputation, tribute and gifts, and the AI's attitudes and
 * decisions. Independents (monsters, free cities) are always at war with
 * everyone.
 *
 * Every pair of players starts at peace, unmet. At peace, neither side may
 * enter the other's hexes. A peace treaty also binds both sides for
 * TRUCE_TURNS; declaring war before then costs reputation, and every Power
 * remembers it.
 */
import { RACES, raceRelation } from './data/races';
import { hasAbility, unitDef, unitPower } from './data/units';
import { rand } from './rng';
import { rules } from './campaign';
import { heroStats } from './heroes';
import { atWar, gridOf, pushEvent, relKey } from './state';
import type { GameState, Player } from './types';
import { NEUTRAL } from './types';

export type Stance = 'war' | 'peace';

export interface Relation {
  stance: Stance;
  /** Turn the current stance began. */
  since: number;
  /** Peace may not be broken without dishonour before this turn. */
  truceUntil: number;
  /** The two Powers have seen each other. */
  met: boolean;
}

export interface Proposal {
  id: number;
  from: number;
  to: number;
  kind: 'peace' | 'tribute';
  gold: number;
  turn: number;
}

export const TRUCE_TURNS = 12;
export const DEFAULT_REPUTATION = 50;

export { atWar, relKey };

/** Fill in every pair of players (new games: at peace and unmet). */
export function initDiplomacy(state: GameState, stance: Stance = 'peace', met = false): void {
  state.diplomacy = state.diplomacy ?? {};
  state.proposals = state.proposals ?? [];
  for (const a of state.players)
    for (const b of state.players) {
      if (a.id >= b.id) continue;
      const k = relKey(a.id, b.id);
      if (!state.diplomacy[k]) state.diplomacy[k] = { stance, since: 0, truceUntil: 0, met };
    }
  for (const p of state.players) if (p.reputation == null) p.reputation = DEFAULT_REPUTATION;
}

export function relation(state: GameState, a: number, b: number): Relation | null {
  if (a === b || a === NEUTRAL || b === NEUTRAL) return null;
  return state.diplomacy?.[relKey(a, b)] ?? null;
}

export function hasMet(state: GameState, a: number, b: number): boolean {
  return relation(state, a, b)?.met ?? false;
}

// ───────────────────────── contact ─────────────────────────

/** Mark first contact for anyone whose armies or cities `p` can see. */
export function checkContact(state: GameState, p: Player): void {
  if (!state.diplomacy || !p.alive) return;
  const seen = new Set<number>();
  for (const a of Object.values(state.armies)) {
    if (a.owner === p.id || a.owner === NEUTRAL || seen.has(a.owner)) continue;
    if (p.visible[a.plane][a.tile]) seen.add(a.owner);
  }
  for (const c of Object.values(state.cities)) {
    if (c.owner === p.id || c.owner === NEUTRAL || seen.has(c.owner)) continue;
    if (p.visible[c.plane][c.tile]) seen.add(c.owner);
  }
  for (const q of seen) {
    const r = relation(state, p.id, q);
    if (!r || r.met) continue;
    r.met = true;
    const other = state.players[q];
    pushEvent(state, { to: p.id, kind: 'diplomacy', text: `You have made contact with ${other.name} of ${RACES[other.race].name}.` });
    pushEvent(state, { to: q, kind: 'diplomacy', text: `You have made contact with ${p.name} of ${RACES[p.race].name}.` });
  }
}

// ───────────────────────── treaties ─────────────────────────

export function declareWar(state: GameState, a: number, b: number): void {
  const r = relation(state, a, b);
  if (!r || r.stance === 'war') return;
  const pa = state.players[a];
  const pb = state.players[b];
  const broken = state.turn < r.truceUntil;
  r.stance = 'war';
  r.since = state.turn;
  r.met = true;
  r.truceUntil = 0;
  if (broken) pa.reputation = Math.max(0, pa.reputation - 25);
  state.proposals = (state.proposals ?? []).filter((x) => !((x.from === a && x.to === b) || (x.from === b && x.to === a)));
  const text = broken ? `${pa.name} has torn up the treaty and declared war on ${pb.name}!` : `${pa.name} has declared war on ${pb.name}.`;
  pushEvent(state, { to: b, kind: 'diplomacy', text: broken ? `${pa.name} has broken your treaty and declared war on you!` : `${pa.name} has declared war on you!` });
  pushEvent(state, { to: a, kind: 'diplomacy', text: `You are now at war with ${pb.name}.` });
  for (const p of state.players) if (p.alive && p.id !== a && p.id !== b && hasMet(state, p.id, a)) pushEvent(state, { to: p.id, kind: 'diplomacy', text });
}

export function makePeace(state: GameState, a: number, b: number): void {
  const r = relation(state, a, b);
  if (!r) return;
  r.stance = 'peace';
  r.since = state.turn;
  r.truceUntil = state.turn + TRUCE_TURNS;
  r.met = true;
  state.proposals = (state.proposals ?? []).filter((x) => !((x.from === a && x.to === b) || (x.from === b && x.to === a)));
  const pa = state.players[a];
  const pb = state.players[b];
  pushEvent(state, { to: a, kind: 'diplomacy', text: `Peace is signed with ${pb.name}. The treaty binds for ${TRUCE_TURNS} seasons.` });
  pushEvent(state, { to: b, kind: 'diplomacy', text: `Peace is signed with ${pa.name}. The treaty binds for ${TRUCE_TURNS} seasons.` });
}

// ───────────────────────── strength & attitude ─────────────────────────

export function militaryPower(state: GameState, pid: number): number {
  let p = 0;
  for (const u of Object.values(state.units)) {
    if (u.owner !== pid) continue;
    const d = unitDef(u.def);
    if (hasAbility(d, 'settler')) continue;
    p += unitPower(d, u.hp, 0);
  }
  for (const c of Object.values(state.cities)) if (c.owner === pid) p += 8 + c.pop * 2;
  return p;
}

/** How many of a's cities sit within 7 hexes of one of b's (border friction), capped. */
export function friction(state: GameState, a: number, b: number): number {
  const grid = gridOf(state);
  const mine = Object.values(state.cities).filter((c) => c.owner === a);
  const theirs = Object.values(state.cities).filter((c) => c.owner === b);
  let n = 0;
  for (const c of mine) if (theirs.some((d) => d.plane === c.plane && grid.distance(c.tile, d.tile) <= 7)) n++;
  return Math.min(5, n);
}

/** What `p` thinks of `q`, -100 (hatred) … 100 (warm). */
export function attitude(state: GameState, p: Player, q: Player): number {
  const r = relation(state, p.id, q.id);
  let a = raceRelation(p.race, q.race) * 12;
  a += (q.reputation - DEFAULT_REPUTATION) * 0.6;
  a += p.ai?.gifts?.[q.id] ?? 0;
  a -= friction(state, p.id, q.id) * 6;
  if (r?.stance === 'war') a -= 15;
  else if (r) a += Math.min(15, (state.turn - r.since) * 0.5);
  if (q.greatWork >= 0) a -= 45;
  // Charming, well-connected heroes in q's service.
  let charm = 0;
  for (const u of Object.values(state.units)) if (u.owner === q.id && u.hero) charm = Math.max(charm, heroStats(u.hero).diplomacy);
  a += charm;
  return Math.max(-100, Math.min(100, Math.round(a)));
}

export function attitudeLabel(a: number): string {
  return a <= -40 ? 'Hostile' : a <= -10 ? 'Wary' : a < 15 ? 'Indifferent' : a < 40 ? 'Cordial' : 'Friendly';
}

// ───────────────────────── AI decisions ─────────────────────────

/** Would `ai` accept peace with `other` (optionally sweetened with gold)? */
export function aiWouldMakePeace(state: GameState, ai: Player, other: Player, gold = 0): boolean {
  if (other.greatWork >= 0) return false;
  const r = relation(state, ai.id, other.id);
  if (!r || r.stance !== 'war') return false;
  const ratio = militaryPower(state, ai.id) / Math.max(1, militaryPower(state, other.id));
  const weary = state.turn - r.since;
  const score = attitude(state, ai, other) + gold / 4 + Math.min(35, weary * 1.5) - (ratio - 1) * 40;
  return weary >= 4 && score > 0;
}

/** AI diplomacy for one turn: declare wars, sue for peace, demand tribute. */
export function aiDiplomacy(state: GameState, p: Player): void {
  if (!p.ai || !p.alive || !state.diplomacy || !rules(state).diplomacy) return;
  p.ai.gifts = p.ai.gifts ?? {};
  for (const k of Object.keys(p.ai.gifts)) {
    const v = p.ai.gifts[Number(k)] * 0.93;
    p.ai.gifts[Number(k)] = Math.abs(v) < 0.5 ? 0 : v;
  }
  const mine = militaryPower(state, p.id);
  const roll = () => rand(state.rng);
  for (const q of state.players) {
    if (q.id === p.id || !q.alive) continue;
    const r = relation(state, p.id, q.id);
    if (!r || !r.met) continue;
    const att = attitude(state, p, q);
    const ratio = mine / Math.max(1, militaryPower(state, q.id));
    // A stand-in with orders: whoever holds a town the orders name is the enemy, and so is a rival they name.
    const named = !!p.ai.focus?.includes(q.id) || !!p.ai.goals?.some((id) => state.cities[id]?.owner === q.id);
    if (r.stance === 'peace') {
      const free = state.turn >= r.truceUntil;
      if (named && free && p.ai.goals?.some((id) => state.cities[id]?.owner === q.id)) {
        declareWar(state, p.id, q.id);
        continue;
      }
      const gw = q.greatWork >= 0;
      const fr = friction(state, p.id, q.id);
      // Ambition grows as the age wears on: the world is not big enough for everyone.
      const ambition = Math.min(1, state.turn / 90);
      const appetite = gw ? 1 : (p.ai.aggression ?? 0.7) * (0.1 + 0.12 * ambition);
      const want = gw || (fr > 0 && ratio > 1.3 - 0.35 * ambition && att < 5 + 30 * ambition) || (ratio > 1.9 && att < 25);
      if (free && want && !p.ai.keepsTreaties && roll() < appetite) {
        declareWar(state, p.id, q.id);
        continue;
      }
      // Bully a much weaker human neighbour for tribute.
      if (q.isAI === false && ratio > 2.2 && att < 10 && fr > 0 && roll() < 0.06 && !(state.proposals ?? []).some((x) => x.from === p.id && x.to === q.id)) {
        const gold = Math.max(40, Math.min(200, Math.round(q.gold * 0.3 / 10) * 10));
        state.proposals!.push({ id: state.nextId++, from: p.id, to: q.id, kind: 'tribute', gold, turn: state.turn });
      }
    } else {
      if (q.greatWork >= 0 || named) continue;
      const weary = state.turn - r.since;
      const wantPeace = ratio < 0.7 || (weary > 14 && ratio < 1.6 && roll() < 0.2) || (att > 15 && weary > 6);
      if (!wantPeace) continue;
      if (q.isAI) {
        if (aiWouldMakePeace(state, q, p)) makePeace(state, p.id, q.id);
      } else if (!(state.proposals ?? []).some((x) => x.from === p.id && x.to === q.id)) {
        state.proposals!.push({ id: state.nextId++, from: p.id, to: q.id, kind: 'peace', gold: 0, turn: state.turn });
      }
    }
  }
}

// ───────────────────────── player actions ─────────────────────────

export type DiploResult = { ok: true; text: string } | { ok: false; reason: string };

export function proposePeace(state: GameState, from: number, to: number, gold = 0): DiploResult {
  if (!rules(state).diplomacy) return { ok: false, reason: 'There is no talking to them: this is war.' };
  const a = state.players[from];
  const b = state.players[to];
  if (!atWar(state, from, to)) return { ok: false, reason: 'You are not at war.' };
  if (!hasMet(state, from, to)) return { ok: false, reason: 'You have not met them.' };
  if (gold > a.gold) return { ok: false, reason: 'Not enough gold.' };
  if (b.isAI && !aiWouldMakePeace(state, b, a, gold)) return { ok: false, reason: `${b.name} rejects your terms.` };
  a.gold -= gold;
  b.gold += gold;
  makePeace(state, from, to);
  return { ok: true, text: `${b.name} accepts peace.` };
}

export function sendGift(state: GameState, from: number, to: number, gold: number): DiploResult {
  const a = state.players[from];
  const b = state.players[to];
  if (gold <= 0 || gold > a.gold) return { ok: false, reason: 'Not enough gold.' };
  a.gold -= gold;
  b.gold += gold;
  if (b.ai) {
    b.ai.gifts = b.ai.gifts ?? {};
    b.ai.gifts[from] = Math.min(40, (b.ai.gifts[from] ?? 0) + gold / 4);
  }
  pushEvent(state, { to, kind: 'diplomacy', text: `${a.name} sends a gift of ${gold} gold.` });
  return { ok: true, text: `${b.name} receives your gift graciously.` };
}

export function declareWarAction(state: GameState, from: number, to: number): DiploResult {
  if (!rules(state).diplomacy) return { ok: false, reason: 'Already at war.' };
  if (atWar(state, from, to)) return { ok: false, reason: 'Already at war.' };
  if (!hasMet(state, from, to)) return { ok: false, reason: 'You have not met them.' };
  declareWar(state, from, to);
  return { ok: true, text: `War is declared on ${state.players[to].name}.` };
}

/** Answer an AI's proposal: accept peace, or pay / refuse tribute (refusal means war). */
export function answerProposal(state: GameState, id: number, accept: boolean): DiploResult {
  const list = state.proposals ?? [];
  const pr = list.find((x) => x.id === id);
  if (!pr) return { ok: false, reason: 'No such proposal.' };
  state.proposals = list.filter((x) => x.id !== id);
  const from = state.players[pr.from];
  const to = state.players[pr.to];
  if (pr.kind === 'peace') {
    if (accept) makePeace(state, pr.from, pr.to);
    return { ok: true, text: accept ? `Peace with ${from.name}.` : `You spurn ${from.name}'s offer of peace.` };
  }
  if (accept) {
    if (to.gold < pr.gold) {
      declareWar(state, pr.from, pr.to);
      return { ok: true, text: `You cannot pay; ${from.name} declares war.` };
    }
    to.gold -= pr.gold;
    from.gold += pr.gold;
    if (from.ai) {
      from.ai.gifts = from.ai.gifts ?? {};
      from.ai.gifts[to.id] = Math.min(40, (from.ai.gifts[to.id] ?? 0) + pr.gold / 6);
    }
    return { ok: true, text: `You pay ${pr.gold} gold to ${from.name}.` };
  }
  declareWar(state, pr.from, pr.to);
  return { ok: true, text: `You refuse; ${from.name} declares war!` };
}

/**
 * Once per round: unanswered offers lapse (an ignored demand for tribute
 * means war), and a tarnished reputation slowly mends.
 */
export function diplomacyRound(state: GameState): void {
  if (!state.proposals) return;
  const alive = (id: number) => state.players[id]?.alive;
  state.proposals = state.proposals.filter((x) => alive(x.from) && alive(x.to));
  const stale = state.proposals.filter((x) => state.turn - x.turn > 2);
  state.proposals = state.proposals.filter((x) => state.turn - x.turn <= 2);
  for (const pr of stale) if (pr.kind === 'tribute') declareWar(state, pr.from, pr.to);
  if (state.turn % 2 === 0) for (const p of state.players) if (p.reputation < DEFAULT_REPUTATION) p.reputation++;
}
