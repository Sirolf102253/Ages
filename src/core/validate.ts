/** Invariant checks for game state — used by tests and debug builds. */
import { canCarry, isCargo, unitDef } from './data/units';
import { canUnitStand } from './movement';
import { terrainAt, unitDefOf } from './state';
import type { GameState } from './types';
import { MAX_STACK, NEUTRAL } from './types';

export function validateState(state: GameState): string[] {
  const errs: string[] = [];
  const unitArmy = new Map<number, number>();
  const tiles = new Set<string>();
  for (const a of Object.values(state.armies)) {
    if (a.units.length === 0) errs.push(`army ${a.id} is empty`);
    if (a.units.length > MAX_STACK) errs.push(`army ${a.id} has ${a.units.length} units`);
    const key = `${a.plane}:${a.tile}`;
    if (tiles.has(key)) errs.push(`two armies at ${key}`);
    tiles.add(key);
    const t = terrainAt(state, a.plane, a.tile);
    const carried = t.water && canCarry(a.units.filter((uid) => state.units[uid]).map((uid) => unitDef(state.units[uid].def)));
    for (const uid of a.units) {
      const u = state.units[uid];
      if (!u) {
        errs.push(`army ${a.id} references missing unit ${uid}`);
        continue;
      }
      if (unitArmy.has(uid)) errs.push(`unit ${uid} in two armies`);
      unitArmy.set(uid, a.id);
      if (u.owner !== a.owner) errs.push(`unit ${uid} owner ${u.owner} != army owner ${a.owner}`);
      if (u.hp <= 0) errs.push(`unit ${uid} has ${u.hp} hp`);
      // A hero may walk where the plain unit cannot (an item or skill that grants it).
      const d = unitDefOf(u);
      if (!canUnitStand(d, t) && !(carried && isCargo(d))) errs.push(`unit ${uid} (${u.def}) stands on impassable ${t.id}`);
    }
  }
  for (const u of Object.values(state.units)) if (!unitArmy.has(u.id)) errs.push(`unit ${u.id} (${u.def}) not in any army`);
  for (const c of Object.values(state.cities)) {
    if (c.owner !== NEUTRAL && !state.players[c.owner]) errs.push(`city ${c.id} has bad owner`);
    const a = Object.values(state.armies).find((x) => x.plane === c.plane && x.tile === c.tile);
    if (a && a.owner !== c.owner) errs.push(`city ${c.name} occupied by foreign army ${a.id}`);
    if (!(c.pop > 0)) errs.push(`city ${c.name} pop ${c.pop}`);
  }
  for (const p of state.players) {
    if (!p.alive) continue;
    if (p.ascendantId != null && !state.units[p.ascendantId]) errs.push(`player ${p.id} ascendant missing`);
    if (p.capitalId != null) {
      const c = state.cities[p.capitalId];
      if (!c || c.owner !== p.id) errs.push(`player ${p.id} capital invalid`);
    }
    if (!isFinite(p.gold) || !isFinite(p.mana)) errs.push(`player ${p.id} resources NaN`);
  }
  return errs;
}
