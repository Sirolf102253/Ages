/**
 * Dispatches: now and then, at the start of a Power's season, its paper
 * brings news that wants an answer. The human answers in a dialog; the AI
 * weighs the choices; an unanswered paper is taken to mean the choice that
 * costs nothing.
 */
import { DISPATCHES, PAPERS, dispatchDef, type DispatchChoice, type DispatchDef, type Fx } from './data/dispatches';
import { rules, resolveUnit } from './campaign';
import { cityAt, armyAt, createArmy, createUnit, gridOf, pushEvent, unitMaxHp } from './state';
import { gainHeroXp, grantItem, rollItem } from './heroes';
import { spawnGuards } from './mapgen';
import { rand } from './rng';
import { TERRAIN } from './data/terrain';
import { unitDef } from './data/units';
import { canUnitStand } from './movement';
import { MAX_STACK, NEUTRAL, type City, type GameState, type Player } from './types';

/** Chance a season brings a dispatch, once the gap has passed. */
export const DISPATCH_CHANCE = 0.12;
/** Seasons between one dispatch and the next. */
export const DISPATCH_GAP = 5;
/** No dispatches before this turn. */
export const DISPATCH_FROM = 4;

/** A dispatch waiting for an answer. */
export interface PendingDispatch {
  id: string;
  city?: number;
  rival?: number;
  turn: number;
}

interface Ctx {
  state: GameState;
  p: Player;
  def: DispatchDef;
  city?: City;
  rival?: Player;
}

const pickOne = <T>(state: GameState, xs: T[]): T | undefined => (xs.length ? xs[Math.floor(rand(state.rng) * xs.length)] : undefined);

/** Whether a dispatch can happen to this Power now, and to which city and rival. */
function contextFor(state: GameState, pid: number, def: DispatchDef): Ctx | null {
  const p = state.players[pid];
  if (def.only && !def.only.includes(p.race)) return null;
  const r = rules(state);
  const mine = Object.values(state.cities).filter((c) => c.owner === pid);
  const cap = p.capitalId != null ? state.cities[p.capitalId] : undefined;
  const ctx: Ctx = { state, p, def };
  for (const need of def.needs) {
    switch (need) {
      case 'capital':
        if (!cap) return null;
        ctx.city ??= cap;
        break;
      case 'city':
        if (!mine.length) return null;
        break;
      case 'big':
        if (!mine.some((c) => c.pop >= 3)) return null;
        break;
      case 'coastal':
        if (!mine.some((c) => c.coastal)) return null;
        break;
      case 'luminary':
        if (p.ascendantId == null || !state.units[p.ascendantId]?.hero) return null;
        break;
      case 'spells':
        if (!r.spells) return null;
        break;
      case 'otherWorlds':
        if (!r.otherWorlds) return null;
        break;
      case 'rival':
      case 'war': {
        const others = state.players.filter((q) => q.id !== pid && q.alive && (need === 'rival' ? met(state, pid, q.id) : atWarWith(state, pid, q.id)));
        if (!others.length) return null;
        break;
      }
    }
  }
  return ctx;
}

function met(state: GameState, a: number, b: number): boolean {
  const k = a < b ? `${a}|${b}` : `${b}|${a}`;
  return !!state.diplomacy[k]?.met;
}

function atWarWith(state: GameState, a: number, b: number): boolean {
  const k = a < b ? `${a}|${b}` : `${b}|${a}`;
  const rel = state.diplomacy[k];
  return !!rel?.met && rel.stance === 'war';
}

/** Fill in the city, the rival and the rest of a dispatch now it is chosen. */
function settleContext(ctx: Ctx): void {
  const { state, p, def } = ctx;
  const mine = Object.values(state.cities).filter((c) => c.owner === p.id);
  if (!ctx.city) {
    const pool = def.needs.includes('coastal') ? mine.filter((c) => c.coastal) : def.needs.includes('big') ? mine.filter((c) => c.pop >= 3) : mine;
    ctx.city = pickOne(state, pool);
  }
  if (def.needs.includes('war')) ctx.rival = pickOne(state, state.players.filter((q) => q.id !== p.id && q.alive && atWarWith(state, p.id, q.id)));
  else if (def.needs.includes('rival')) ctx.rival = pickOne(state, state.players.filter((q) => q.id !== p.id && q.alive && met(state, p.id, q.id)));
}

function ctxOf(state: GameState, pid: number, d: PendingDispatch): Ctx | null {
  const def = dispatchDef(d.id);
  if (!def) return null;
  const city = d.city != null ? state.cities[d.city] : undefined;
  return { state, p: state.players[pid], def, city: city && city.owner === pid ? city : undefined, rival: d.rival != null ? state.players[d.rival] : undefined };
}

function luminaryName(state: GameState, p: Player): string {
  const u = p.ascendantId != null ? state.units[p.ascendantId] : undefined;
  return u?.hero?.name ?? p.name;
}

/** The text with {city}, {capital}, {rival} and {luminary} filled in ({CITY} for capitals). */
function fill(text: string, ctx: Ctx): string {
  const { state, p } = ctx;
  const cap = p.capitalId != null ? state.cities[p.capitalId] : undefined;
  const v: Record<string, string> = {
    city: ctx.city?.name ?? cap?.name ?? 'the capital',
    capital: cap?.name ?? ctx.city?.name ?? 'the capital',
    rival: ctx.rival?.name ?? 'the enemy',
    luminary: luminaryName(state, p),
  };
  return text.replace(/\{(\w+)\}/g, (m, k: string) => {
    const s = v[k.toLowerCase()];
    if (s == null) return m;
    return k === k.toUpperCase() ? s.toUpperCase() : s;
  });
}

/** The paper, headline and story of a pending dispatch, ready to print. */
export function dispatchView(state: GameState, pid: number): { paper: string; headline: string; text: string[]; choices: { label: string; effects: string; problem: string | null }[] } | null {
  const p = state.players[pid];
  if (!p.dispatch) return null;
  const ctx = ctxOf(state, pid, p.dispatch);
  if (!ctx) return null;
  return {
    paper: PAPERS[p.race] ?? 'The Gazette',
    headline: fill(ctx.def.headline, ctx),
    text: ctx.def.text.map((t) => fill(t, ctx)),
    choices: ctx.def.choices.map((c, i) => ({ label: fill(c.label, ctx), effects: describe(c, ctx), problem: choiceProblem(state, pid, i) })),
  };
}

const signed = (n: number) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);

/** What a choice does, in a line. */
function describeFx(fx: Fx, ctx: Ctx): string[] {
  const out: string[] = [];
  const where = ctx.city?.name ?? 'the city';
  if (fx.gold) out.push(`${signed(fx.gold)} gold`);
  if (fx.aether) out.push(`${signed(fx.aether)} aether`);
  if (fx.lore) out.push(`+${fx.lore} research`);
  if (fx.mood) out.push(`${fx.mood[0] > 0 ? '+' : '−'}${Math.abs(fx.mood[0])}% unrest in ${where} for ${fx.mood[1]} seasons`);
  if (fx.pop) out.push(`${fx.pop > 0 ? '+' : '−'}${Math.abs(fx.pop) * 1000} people in ${where}`);
  if (fx.stored) out.push(`${signed(fx.stored)} production in ${where}`);
  if (fx.units?.length) {
    const names = new Map<string, number>();
    for (const u of fx.units) {
      const [who, tier] = u.startsWith('rival:') ? [ctx.rival?.race ?? ctx.p.race, u.slice(6)] : [ctx.p.race, u];
      const n = unitDef(resolveUnit(who, tier)).name;
      names.set(n, (names.get(n) ?? 0) + 1);
    }
    out.push(`${[...names].map(([n, k]) => (k > 1 ? `${k} × ${n}` : n)).join(', ')} at ${where}`);
  }
  if (fx.xp) out.push(`+${fx.xp} experience for ${luminaryName(ctx.state, ctx.p)}`);
  if (fx.item) out.push('a relic');
  if (fx.reputation) out.push(`${signed(fx.reputation)} reputation`);
  if (fx.goodwill) out.push(`${fx.goodwill > 0 ? 'goodwill' : 'ill will'} with ${ctx.rival?.name ?? 'the rival'}`);
  if (fx.monsters) out.push(`a lair near ${where}`);
  if (fx.reveal) out.push('new country mapped');
  return out;
}

function describe(c: DispatchChoice, ctx: Ctx): string {
  const parts = describeFx(c.fx, ctx);
  if (c.gamble) {
    const win = describeFx(c.gamble.win, ctx).join(', ');
    const lose = c.gamble.lose ? describeFx(c.gamble.lose, ctx).join(', ') : '';
    const pct = Math.round(c.gamble.chance * 100);
    parts.push(lose ? `${pct}%: ${win}; otherwise ${lose}` : `${pct}% chance of ${win}`);
  }
  return parts.length ? parts.join(' · ') : 'Nothing changes';
}

/** Why a choice cannot be taken (gold or aether short), or null. */
export function choiceProblem(state: GameState, pid: number, i: number): string | null {
  const p = state.players[pid];
  const def = p.dispatch ? dispatchDef(p.dispatch.id) : undefined;
  const c = def?.choices[i];
  if (!c) return 'No such answer';
  if (c.fx.gold && c.fx.gold < 0 && p.gold < -c.fx.gold) return `Needs ${-c.fx.gold} gold`;
  if (c.fx.aether && c.fx.aether < 0 && p.mana < -c.fx.aether) return `Needs ${-c.fx.aether} aether`;
  return null;
}

/** Where new troops for a city go: its own garrison, or a free hex beside it. */
function placeUnit(state: GameState, city: City, def: string): boolean {
  const u = unitDef(def);
  const here = armyAt(state, city.plane, city.tile);
  const pid = city.owner;
  let tile = -1;
  if (!here || (here.owner === pid && here.units.length < MAX_STACK)) tile = city.tile;
  else {
    for (const t of gridOf(state).neighbors(city.tile)) {
      if (cityAt(state, city.plane, t) || !canUnitStand(u, TERRAIN[state.planes[city.plane].terrain[t]])) continue;
      const a = armyAt(state, city.plane, t);
      if (!a || (a.owner === pid && a.units.length < MAX_STACK)) {
        tile = t;
        break;
      }
    }
  }
  if (tile < 0) return false;
  const unit = createUnit(state, def, pid);
  unit.hp = unitMaxHp(unit);
  const a = armyAt(state, city.plane, tile);
  if (a) a.units.push(unit.id);
  else createArmy(state, pid, city.plane, tile, [unit.id]);
  return true;
}

function applyFx(fx: Fx, ctx: Ctx): void {
  const { state, p, city } = ctx;
  if (fx.gold) p.gold = Math.max(0, p.gold + fx.gold);
  if (fx.aether) p.mana = Math.max(0, p.mana + fx.aether);
  if (fx.lore) p.research += fx.lore;
  if (fx.reputation) p.reputation = Math.max(0, Math.min(100, p.reputation + fx.reputation));
  if (fx.goodwill && ctx.rival?.ai) {
    const g = (ctx.rival.ai.gifts ??= {});
    g[p.id] = Math.max(-40, Math.min(40, (g[p.id] ?? 0) + fx.goodwill));
  }
  if (fx.xp && p.ascendantId != null) {
    const u = state.units[p.ascendantId];
    if (u && gainHeroXp(state, u, fx.xp)) pushEvent(state, { to: p.id, kind: 'hero', text: `${u.hero?.name ?? p.name} has reached level ${u.hero?.level}.` });
  }
  if (fx.item) grantItem(state, p.id, rollItem(state.rng, fx.item), PAPERS[p.race] ?? 'The news');
  if (city) {
    if (fx.mood) {
      const why = fill(ctx.def.headline.charAt(0) + ctx.def.headline.slice(1).toLowerCase().replace(/\{(\w+)\}/g, (_m, k: string) => `{${k}}`), ctx);
      (city.moods ??= []).push({ v: fx.mood[0], until: state.turn + fx.mood[1], why });
    }
    if (fx.pop) city.pop = Math.max(1, city.pop + fx.pop);
    if (fx.stored) city.stored = Math.max(0, city.stored + fx.stored);
    for (const u of fx.units ?? []) {
      const [who, tier] = u.startsWith('rival:') ? [ctx.rival?.race ?? p.race, u.slice(6)] : [p.race, u];
      placeUnit(state, city, resolveUnit(who, tier));
    }
    if (fx.monsters) {
      const g = gridOf(state);
      const terr = state.planes[city.plane].terrain;
      const spots = g.within(city.tile, 3).filter((t) => g.distance(t, city.tile) >= 2 && TERRAIN[terr[t]].move != null && !TERRAIN[terr[t]].water && !armyAt(state, city.plane, t) && !cityAt(state, city.plane, t) && state.planes[city.plane].site[t] < 0);
      const at = pickOne(state, spots);
      if (at != null) spawnGuards(state, city.plane, at, fx.monsters);
    }
    if (fx.reveal) {
      const g = gridOf(state);
      const far = g.within(city.tile, 12).filter((t) => g.distance(t, city.tile) >= 6 && !p.explored[city.plane][t]);
      const at = pickOne(state, far);
      if (at != null) for (const t of g.within(at, Math.ceil(fx.reveal / 2))) p.explored[city.plane][t] = 1;
    }
  }
}

/** Answer the pending dispatch with choice `i`. */
export function answerDispatch(state: GameState, pid: number, i: number): { ok: true; text: string } | { ok: false; reason: string } {
  const p = state.players[pid];
  if (!p.dispatch) return { ok: false, reason: 'No dispatch is waiting' };
  const prob = choiceProblem(state, pid, i);
  if (prob) return { ok: false, reason: prob };
  const ctx = ctxOf(state, pid, p.dispatch);
  p.dispatch = null;
  if (!ctx) return { ok: false, reason: 'The story has gone stale' };
  const c = ctx.def.choices[i];
  applyFx(c.fx, ctx);
  let text = fill(c.result, ctx);
  if (c.gamble) {
    if (rand(state.rng) < c.gamble.chance) {
      applyFx(c.gamble.win, ctx);
      text += ' ' + fill(c.gamble.winText, ctx);
    } else {
      if (c.gamble.lose) applyFx(c.gamble.lose, ctx);
      if (c.gamble.loseText) text += ' ' + fill(c.gamble.loseText, ctx);
    }
  }
  pushEvent(state, { to: pid, kind: 'dispatch', text, plane: ctx.city?.plane, tile: ctx.city?.tile });
  return { ok: true, text };
}

/** Roughly what a choice is worth to the AI. */
function worth(fx: Fx, p: Player): number {
  let v = 0;
  v += (fx.gold ?? 0) * (p.gold < 100 ? 1.4 : 1);
  v += (fx.aether ?? 0) * 1.4;
  v += (fx.lore ?? 0) * 0.8;
  if (fx.mood) v -= fx.mood[0] * fx.mood[1] * 0.9;
  v += (fx.pop ?? 0) * 45;
  v += (fx.stored ?? 0) * 0.8;
  v += (fx.units ?? []).reduce((s, u) => s + 35 * Number(u.slice(-1) || 1), 0);
  v += (fx.xp ?? 0) * 0.8;
  v += fx.item ? [0, 40, 90, 180, 360][fx.item] : 0;
  v += (fx.reputation ?? 0) * 4;
  v += (fx.goodwill ?? 0) * 1.5;
  v -= (fx.monsters ?? 0) * 35;
  v += (fx.reveal ?? 0) * 3;
  return v;
}

/** The AI's answer: the best it can afford. */
export function aiDispatchChoice(state: GameState, pid: number): number {
  const p = state.players[pid];
  const def = p.dispatch ? dispatchDef(p.dispatch.id) : undefined;
  if (!def) return 0;
  let best = def.choices.length - 1;
  let bv = -Infinity;
  def.choices.forEach((c, i) => {
    if (choiceProblem(state, pid, i)) return;
    let v = worth(c.fx, p);
    if (c.gamble) v += c.gamble.chance * worth(c.gamble.win, p) + (1 - c.gamble.chance) * (c.gamble.lose ? worth(c.gamble.lose, p) : 0);
    if (v > bv) {
      bv = v;
      best = i;
    }
  });
  return best;
}

/**
 * At the start of a Power's season: settle last season's unread paper (the
 * choice that costs nothing), and perhaps bring a new dispatch.
 */
export function rollDispatch(state: GameState, pid: number): void {
  const p = state.players[pid];
  if (!p || !p.alive || pid === NEUTRAL) return;
  if (p.dispatch) {
    const def = dispatchDef(p.dispatch.id);
    answerDispatch(state, pid, def ? def.choices.length - 1 : 0);
  }
  if (state.turn < DISPATCH_FROM || (p.lastDispatch ?? -99) > state.turn - DISPATCH_GAP) return;
  if (rand(state.rng) >= DISPATCH_CHANCE) return;
  const cands: Ctx[] = [];
  for (const def of DISPATCHES) {
    const ctx = contextFor(state, pid, def);
    if (ctx) for (let k = 0; k < (def.weight ?? 1); k++) cands.push(ctx);
  }
  const ctx = pickOne(state, cands);
  if (!ctx) return;
  settleContext(ctx);
  p.dispatch = { id: ctx.def.id, city: ctx.city?.id, rival: ctx.rival?.id, turn: state.turn };
  p.lastDispatch = state.turn;
  if (p.isAI) answerDispatch(state, pid, aiDispatchChoice(state, pid));
  else pushEvent(state, { to: pid, kind: 'dispatch', text: `${PAPERS[p.race] ?? 'The paper'}: ${fill(ctx.def.headline, ctx)}`, plane: ctx.city?.plane, tile: ctx.city?.tile });
}
