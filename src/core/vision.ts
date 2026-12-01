import { EMBERDEEP, PLANE_IDS, TERRAIN } from './data/terrain';
import { cityTier } from './data/buildings';
import { BUILDINGS } from './data/buildings';
import { armyHas, gridOf } from './state';
import type { GameState, Player } from './types';
import { checkContact } from './diplomacy';
import { heroStats } from './heroes';
import { factionHas } from './data/factions';

export function armyVisionRadius(state: GameState, armyId: number): number {
  const a = state.armies[armyId];
  if (!a) return 0;
  const t = TERRAIN[state.planes[a.plane].terrain[a.tile]];
  if (a.plane === EMBERDEEP && !armyHas(state, a, 'darksight')) return 1;
  let r = 2;
  if (t.id === 'hills' || t.id === 'shardspire') r += 1;
  if (t.id === 'mountain') r += 2;
  if (armyHas(state, a, 'flying')) r += 1;
  if (armyHas(state, a, 'scout')) r += 2;
  let extra = 0;
  for (const id of a.units) {
    const h = state.units[id]?.hero;
    if (h) extra = Math.max(extra, heroStats(h).vision);
  }
  if (factionHas(state.players[a.owner]?.race, 'dreams_of_rlyeh')) r += 2;
  if (factionHas(state.players[a.owner]?.race, 'lamplight') || factionHas(state.players[a.owner]?.race, 'ville_lumiere')) r += 1;
  return r + extra;
}

/** Recompute `visible` for a player and fold it into `explored`. */
export function updateVision(state: GameState, p: Player): void {
  const grid = gridOf(state);
  for (const plane of PLANE_IDS) {
    const vis = p.visible[plane];
    vis.fill(0);
    const rev = p.revealed[plane];
    for (const t of rev) vis[t] = 1;
  }
  for (const a of Object.values(state.armies)) {
    if (a.owner !== p.id) continue;
    const r = armyVisionRadius(state, a.id);
    const vis = p.visible[a.plane];
    for (const t of grid.within(a.tile, r)) vis[t] = 1;
  }
  for (const c of Object.values(state.cities)) {
    if (c.owner !== p.id) continue;
    let r = 2 + Math.floor(cityTier(c.pop) / 2);
    for (const b of c.buildings) r += BUILDINGS[b]?.effects.vision ?? 0;
    const vis = p.visible[c.plane];
    for (const t of grid.within(c.tile, r)) vis[t] = 1;
  }
  for (const s of Object.values(state.sites)) {
    if (s.owner !== p.id) continue;
    const vis = p.visible[s.plane];
    for (const t of grid.within(s.tile, 1)) vis[t] = 1;
  }
  for (const plane of PLANE_IDS) {
    const vis = p.visible[plane];
    const exp = p.explored[plane];
    for (let i = 0; i < vis.length; i++) if (vis[i]) exp[i] = 1;
  }
  checkContact(state, p);
}

export function updateAllVision(state: GameState): void {
  for (const p of state.players) if (p.alive) updateVision(state, p);
}

export function canSee(p: Player, plane: number, tile: number): boolean {
  return p.visible[plane][tile] === 1;
}
