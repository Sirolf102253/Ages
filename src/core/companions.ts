/**
 * Companions: unique extraordinary individuals who now and then seek an
 * audience at a Luminary's capital. Each can serve only one faction.
 */
import { UNITS, unitDef, type UnitDef } from './data/units';
import { canUnitStand } from './movement';
import { pick, rand } from './rng';
import { armyAt, cityAt, createArmy, createUnit, gridOf, pushEvent, terrainAt } from './state';
import type { GameState } from './types';
import { MAX_STACK } from './types';
import { heroForUnit } from './heroGen';
import { unitMaxHp } from './state';
import { rules } from './campaign';

/** Chance per turn that a Luminary with a capital receives an offer. */
export const OFFER_CHANCE = 0.12;
export const MAX_COMPANIONS = 3;

export function allCompanions(): UnitDef[] {
  return Object.values(UNITS).filter((u) => u.race === 'companion');
}

export function companionsOf(state: GameState, pid: number): number {
  return Object.values(state.units).filter((u) => u.owner === pid && unitDef(u.def).race === 'companion').length;
}

export function availableCompanions(state: GameState): UnitDef[] {
  return allCompanions().filter((c) => !state.companionsHired.includes(c.id));
}

export function companionCost(state: GameState, pid: number): number {
  return 100 + 50 * companionsOf(state, pid);
}

/** Called at the start of a player's turn: maybe present a new offer. */
export function rollCompanionOffer(state: GameState, pid: number): void {
  const p = state.players[pid];
  p.companionOffer = null;
  if (!rules(state).companions) return;
  if (state.turn < 3 || p.capitalId == null || companionsOf(state, pid) >= MAX_COMPANIONS) return;
  // Only those who could actually reach the capital (a submarine needs a coast).
  const avail = availableCompanions(state).filter((c) => spawnTile(state, pid, c) >= 0);
  if (!avail.length || rand(state.rng) >= OFFER_CHANCE) return;
  const c = pick(state.rng, avail);
  p.companionOffer = c.id;
  const cap = state.cities[p.capitalId];
  pushEvent(state, { to: pid, kind: 'companion', text: `${c.name} requests an audience at ${cap.name}, offering their services for ${companionCost(state, pid)} gold.`, plane: cap.plane, tile: cap.tile });
}

export function hireProblem(state: GameState, pid: number): string | null {
  const p = state.players[pid];
  if (!p.companionOffer) return 'No one is waiting for an audience';
  if (state.companionsHired.includes(p.companionOffer)) return 'They have already taken service elsewhere';
  if (p.capitalId == null) return 'You have no capital to receive them';
  if (p.gold < companionCost(state, pid)) return `Need ${companionCost(state, pid)} gold`;
  if (companionsOf(state, pid) >= MAX_COMPANIONS) return `At most ${MAX_COMPANIONS} companions`;
  if (spawnTile(state, pid, unitDef(p.companionOffer)) < 0) return 'No room near your capital';
  return null;
}

/** Where a newly hired companion appears: the capital garrison, or an adjacent free hex they can stand on. */
function spawnTile(state: GameState, pid: number, def: UnitDef): number {
  const p = state.players[pid];
  const cap = state.cities[p.capitalId!];
  const here = armyAt(state, cap.plane, cap.tile);
  if (canUnitStand(def, terrainAt(state, cap.plane, cap.tile)) && (!here || (here.owner === pid && here.units.length < MAX_STACK))) return cap.tile;
  for (const t of gridOf(state).neighbors(cap.tile)) {
    if (cityAt(state, cap.plane, t) || !canUnitStand(def, terrainAt(state, cap.plane, t))) continue;
    const a = armyAt(state, cap.plane, t);
    if (!a || (a.owner === pid && a.units.length < MAX_STACK)) return t;
  }
  return -1;
}

export function hireCompanion(state: GameState, pid: number): { ok: true; unitId: number } | { ok: false; reason: string } {
  const prob = hireProblem(state, pid);
  if (prob) return { ok: false, reason: prob };
  const p = state.players[pid];
  const def = unitDef(p.companionOffer!);
  const cost = companionCost(state, pid);
  const cap = state.cities[p.capitalId!];
  const tile = spawnTile(state, pid, def);
  p.gold -= cost;
  const u = createUnit(state, def.id, pid);
  u.hero = heroForUnit(state, def.id, pid);
  u.hp = unitMaxHp(u);
  const there = armyAt(state, cap.plane, tile);
  if (there) there.units.push(u.id);
  else createArmy(state, pid, cap.plane, tile, [u.id]);
  state.companionsHired.push(def.id);
  p.companionOffer = null;
  pushEvent(state, { to: -1, kind: 'companion', text: `${def.name} has entered the service of ${p.name}.`, plane: cap.plane, tile });
  return { ok: true, unitId: u.id };
}
