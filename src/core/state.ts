/**
 * State helpers: lookups, construction and removal of entities, events.
 * Everything here is pure data manipulation on GameState.
 */
import { Grid } from './hex';
import type { PlaneId } from './data/terrain';
import { TERRAIN } from './data/terrain';
import { canCarry, hasAbility, isCargo, unitDef, type UnitDef } from './data/units';
import type { Army, City, GameEvent, GameState, Player, Unit } from './types';
import { NEUTRAL } from './types';
import { heroStats } from './heroes';
import { factionHas, isElectoralMachine } from './data/factions';

const gridCache = new WeakMap<GameState, Grid>();

export function gridOf(state: GameState): Grid {
  let g = gridCache.get(state);
  if (!g) {
    g = new Grid(state.width, state.height);
    gridCache.set(state, g);
  }
  return g;
}

export function newId(state: GameState): number {
  return state.nextId++;
}

export function terrainAt(state: GameState, plane: PlaneId, tile: number) {
  return TERRAIN[state.planes[plane].terrain[tile]];
}

export function player(state: GameState, id: number): Player | undefined {
  return state.players[id];
}

export function allArmies(state: GameState): Army[] {
  return Object.values(state.armies);
}

export function allCities(state: GameState): City[] {
  return Object.values(state.cities);
}

export function armiesAt(state: GameState, plane: PlaneId, tile: number): Army[] {
  const out: Army[] = [];
  for (const a of Object.values(state.armies)) if (a.plane === plane && a.tile === tile) out.push(a);
  return out;
}

export function armyAt(state: GameState, plane: PlaneId, tile: number): Army | undefined {
  for (const a of Object.values(state.armies)) if (a.plane === plane && a.tile === tile) return a;
  return undefined;
}

export function cityAt(state: GameState, plane: PlaneId, tile: number): City | undefined {
  for (const c of Object.values(state.cities)) if (c.plane === plane && c.tile === tile) return c;
  return undefined;
}

export function siteAt(state: GameState, plane: PlaneId, tile: number) {
  const sid = state.planes[plane].site[tile];
  return sid >= 0 ? state.sites[sid] : undefined;
}

export function seamAt(state: GameState, plane: PlaneId, tile: number) {
  return state.seams.find((s) => s.tile === tile && (s.planes[0] === plane || s.planes[1] === plane));
}

export function seamOtherPlane(seam: { planes: [PlaneId, PlaneId] }, from: PlaneId): PlaneId {
  return seam.planes[0] === from ? seam.planes[1] : seam.planes[0];
}

export function armyUnits(state: GameState, army: Army): Unit[] {
  return army.units.map((id) => state.units[id]).filter(Boolean);
}

export function armyDefs(state: GameState, army: Army): UnitDef[] {
  return armyUnits(state, army).map((u) => unitDefOf(u));
}

/**
 * A unit's definition as the rules should see it: for a hero, with the
 * abilities, movement and ranged attack its skills and items grant.
 */
export function unitDefOf(u: Unit): UnitDef {
  const d = unitDef(u.def);
  if (!u.hero) return d;
  const st = heroStats(u.hero);
  const abilities = [...d.abilities];
  for (const a of st.abilities) if (!abilities.includes(a)) abilities.push(a);
  return { ...d, abilities, moves: d.moves + st.moves, hp: d.hp + st.hp };
}

export function armyHas(state: GameState, army: Army, ability: Parameters<typeof hasAbility>[1]): boolean {
  if (army.units.some((id) => state.units[id]?.hero && unitDefOf(state.units[id]).abilities.includes(ability))) return true;
  return armyDefs(state, army).some((d) => hasAbility(d, ability));
}

export function armyAll(state: GameState, army: Army, ability: Parameters<typeof hasAbility>[1]): boolean {
  const defs = armyDefs(state, army);
  return defs.length > 0 && defs.every((d) => hasAbility(d, ability));
}

/** Movement left for the army as a whole (its slowest unit). */
/** True when the army is afloat with its land troops carried aboard ships. */
export function isConvoyAtSea(state: GameState, army: Army): boolean {
  if (!TERRAIN[state.planes[army.plane].terrain[army.tile]]?.water) return false;
  return canCarry(armyDefs(state, army));
}

/** Units whose movement paces the army: troops aboard ship don't. */
function pacers(state: GameState, army: Army): Unit[] {
  const units = armyUnits(state, army);
  if (!isConvoyAtSea(state, army)) return units;
  return units.filter((u) => !isCargo(unitDef(u.def)));
}

export function armyMoves(state: GameState, army: Army): number {
  let m = Infinity;
  for (const u of pacers(state, army)) m = Math.min(m, u.moves);
  return m === Infinity ? 0 : m;
}

export function armyMaxMoves(state: GameState, army: Army): number {
  let m = Infinity;
  for (const u of pacers(state, army)) m = Math.min(m, unitMaxMoves(state, u));
  return m === Infinity ? 0 : m + armyHeroMoves(state, army);
}

export function unitMaxMoves(state: GameState, u: Unit): number {
  const d = unitDef(u.def);
  const cossack = d.race === 'tsardom' && d.model.arch === 'cavalry' && factionHas('tsardom', 'cossack_hosts') ? 3 : 0;
  const owner = state.players[u.owner]?.race;
  const navy = d.race === 'navy' && factionHas(owner, 'rule_the_waves') ? 2 : 0;
  const company = factionHas(owner, 'company_time') ? 2 : 0;
  return d.moves + cossack + navy + company + (u.hero ? heroStats(u.hero).moves : 0);
}

/** Extra movement for every unit in a stack: heroes' staff work, and Khem's solar barques in the Aether. */
export function armyHeroMoves(state: GameState, army: Army): number {
  let m = 0;
  for (const id of army.units) {
    const h = state.units[id]?.hero;
    if (h) m = Math.max(m, heroStats(h).armyMoves);
  }
  const race = state.players[army.owner]?.race;
  if (army.plane === 2 && factionHas(race, 'sun_barques')) m += 3;
  return m;
}

export function unitLevel(u: Unit): number {
  // Heroes grow through their attributes and skills instead.
  if (u.hero) return 0;
  if (u.xp >= 60) return 3;
  if (u.xp >= 30) return 2;
  if (u.xp >= 12) return 1;
  return 0;
}

export const LEVEL_NAMES = ['Recruit', 'Veteran', 'Elite', 'Champion'];

export function unitMaxHp(u: Unit): number {
  const d = unitDef(u.def);
  const lvl = unitLevel(u);
  return d.hp + (lvl >= 2 ? 2 : 0) + (lvl >= 3 ? 2 : 0) + (u.hero ? heroStats(u.hero).hp : 0) + (isElectoralMachine(d) ? 2 : 0);
}

export function unitName(u: Unit): string {
  return u.hero?.name ?? u.name ?? unitDef(u.def).name;
}

export function createUnit(state: GameState, defId: string, owner: number): Unit {
  const d = unitDef(defId);
  const u: Unit = { id: newId(state), def: defId, owner, hp: d.hp, xp: 0, moves: d.moves };
  state.units[u.id] = u;
  return u;
}

export function createArmy(state: GameState, owner: number, plane: PlaneId, tile: number, unitIds: number[] = []): Army {
  const a: Army = { id: newId(state), owner, plane, tile, units: unitIds, crossedTurn: -1, dest: null, sleeping: false, guard: false };
  state.armies[a.id] = a;
  return a;
}

export function removeUnit(state: GameState, unitId: number): void {
  const u = state.units[unitId];
  if (!u) return;
  delete state.units[unitId];
  for (const a of Object.values(state.armies)) {
    const i = a.units.indexOf(unitId);
    if (i >= 0) {
      a.units.splice(i, 1);
      if (a.units.length === 0) delete state.armies[a.id];
      break;
    }
  }
  for (const p of state.players) {
    if (p.ascendantId === unitId) p.ascendantId = null;
  }
}

export function destroyArmy(state: GameState, armyId: number): void {
  const a = state.armies[armyId];
  if (!a) return;
  for (const uid of [...a.units]) removeUnit(state, uid);
  delete state.armies[armyId];
}

export function armyOfUnit(state: GameState, unitId: number): Army | undefined {
  for (const a of Object.values(state.armies)) if (a.units.includes(unitId)) return a;
  return undefined;
}

export function pushEvent(state: GameState, ev: Omit<GameEvent, 'turn'>): void {
  state.events.push({ turn: state.turn, ...ev });
  if (state.events.length > 400) state.events.splice(0, state.events.length - 400);
}

export function citiesOf(state: GameState, owner: number): City[] {
  return Object.values(state.cities).filter((c) => c.owner === owner);
}

export function armiesOf(state: GameState, owner: number): Army[] {
  return Object.values(state.armies).filter((a) => a.owner === owner);
}

export function relKey(a: number, b: number): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Are owners a and b at war? Independents (NEUTRAL) are at war with everyone. */
export function atWar(state: GameState, a: number, b: number): boolean {
  if (a === b) return false;
  if (a === NEUTRAL || b === NEUTRAL) return true;
  const r = state.diplomacy?.[relKey(a, b)];
  return !r || r.stance === 'war';
}

/** Two owners at peace: neither may enter the other's hexes. */
export function atPeace(state: GameState, a: number, b: number): boolean {
  return a !== b && !atWar(state, a, b);
}

export function ownerName(state: GameState, owner: number): string {
  if (owner === NEUTRAL) return 'Independent';
  return state.players[owner]?.name ?? '?';
}

export function ascendantArmy(state: GameState, p: Player): Army | undefined {
  if (p.ascendantId == null) return undefined;
  return armyOfUnit(state, p.ascendantId);
}
