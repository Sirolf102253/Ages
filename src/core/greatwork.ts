/**
 * The Great Work: the alchemists' Magnum Opus, a multi-turn ritual that fuses
 * the three worlds around its maker. A Luminary must hold at least one
 * Arcanum Keystone to begin it; each further Keystone shortens it.
 */
import { PLANE_IDS, TERRAIN, type PlaneId } from './data/terrain';
import { pick, shuffle, type RngState } from './rng';
import { armyAt, cityAt, gridOf, pushEvent } from './state';
import type { GameState, Player, Site } from './types';
import { NEUTRAL } from './types';

export const GREAT_WORK_SPELL = 'great_work';
export const GREAT_WORK_BASE = 480;
export const GREAT_WORK_PER_KEYSTONE = 120;

const KEYSTONE_NAMES: Record<PlaneId, string[]> = {
  0: ['The Tor Keystone', 'The Henge Keystone'],
  1: ['The Omphalos Keystone', 'The Keystone of the Smoky God'],
  2: ['The Sidereal Keystone', 'The Keystone of the Duat'],
};

export function keystones(state: GameState): Site[] {
  return Object.values(state.sites).filter((s) => s.kind === 'keystone');
}

export function keystonesHeld(state: GameState, pid: number): number {
  return keystones(state).filter((s) => s.owner === pid).length;
}

export function greatWorkRequired(state: GameState, pid: number): number {
  const k = Math.max(1, keystonesHeld(state, pid));
  return GREAT_WORK_BASE - GREAT_WORK_PER_KEYSTONE * (k - 1);
}

export function greatWorkPct(state: GameState, p: Player): number {
  if (p.greatWork < 0) return 0;
  return Math.min(100, (p.greatWork / greatWorkRequired(state, p.id)) * 100);
}

/**
 * Place one Keystone per world, as far from every capital as possible,
 * guarded by the strongest monsters. `spawn` creates the guardians.
 */
export function placeKeystones(state: GameState, rng: RngState, spawn: (plane: PlaneId, tile: number, level: number) => void): void {
  const grid = gridOf(state);
  const capitals = state.players.map((p) => (p.capitalId != null ? state.cities[p.capitalId] : undefined)).filter((c) => !!c);
  for (const plane of PLANE_IDS) {
    if (keystones(state).some((k) => k.plane === plane)) continue;
    const terr = state.planes[plane].terrain;
    let best = -1;
    let bestScore = -Infinity;
    for (const t of shuffle(rng, Array.from({ length: grid.size }, (_, i) => i))) {
      const td = TERRAIN[terr[t]];
      if (td.move == null || td.water || terr[t] === 'magma') continue;
      if (state.planes[plane].site[t] >= 0 || cityAt(state, plane, t) || armyAt(state, plane, t)) continue;
      if (state.seams.some((s) => s.tile === t && s.planes.includes(plane))) continue;
      const c = grid.center(t);
      const cx = grid.worldWidth() / 2;
      const cz = grid.worldHeight() / 2;
      let minCap = 99;
      for (const cap of capitals) minCap = Math.min(minCap, cap!.plane === plane ? grid.distance(cap!.tile, t) : 30);
      let nearCity = 99;
      for (const city of Object.values(state.cities)) if (city.plane === plane) nearCity = Math.min(nearCity, grid.distance(city.tile, t));
      if (nearCity < 3) continue;
      const score = Math.min(minCap, 18) * 2 - Math.hypot(c.x - cx, c.z - cz) * 0.4;
      if (score > bestScore) {
        bestScore = score;
        best = t;
      }
    }
    if (best < 0) continue;
    const site: Site = { id: state.nextId++, kind: 'keystone', name: pick(rng, KEYSTONE_NAMES[plane]), plane, tile: best, owner: NEUTRAL, looted: false, level: 4, yield: 3 };
    state.sites[site.id] = site;
    state.planes[plane].site[best] = site.id;
    spawn(plane, best, 4);
  }
}

/** Begin the ritual (called by the strategic spell). */
export function beginGreatWork(state: GameState, pid: number): void {
  const p = state.players[pid];
  p.greatWork = 0;
  pushEvent(state, { to: -1, kind: 'greatwork', text: `The sky darkens over every world: ${p.name}, ${p.title}, has begun the Great Work!` });
}

/** Advance a player's ritual at the start of their turn, channelling their casting skill into it. */
export function advanceGreatWork(state: GameState, pid: number): void {
  const p = state.players[pid];
  if (p.greatWork < 0 || state.winner != null) return;
  const held = keystonesHeld(state, pid);
  if (held === 0 || p.unbound > 0 || p.ascendantId == null) {
    pushEvent(state, { to: pid, kind: 'greatwork', text: held === 0 ? 'The Great Work falters: you hold no Arcanum Keystone.' : 'The Great Work waits for its Luminary to return.' });
    return;
  }
  const channel = Math.max(0, Math.min(p.mana, p.castingLeft));
  p.mana -= channel;
  p.castingLeft -= channel;
  p.greatWork += channel;
  const req = greatWorkRequired(state, pid);
  if (p.greatWork >= req) {
    state.winner = pid;
    state.victory = 'greatwork';
    pushEvent(state, { to: -1, kind: 'victory', text: `${p.name}, ${p.title}, has completed the Great Work. The three worlds fold into one pattern \\u2014 theirs.` });
  } else {
    const pct = Math.floor((p.greatWork / req) * 100);
    pushEvent(state, { to: -1, kind: 'greatwork', text: `${p.name}\\u2019s Great Work stands at ${pct}%.` });
  }
}
