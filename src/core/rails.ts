/**
 * Railways. Every city with a Railway Station is linked by rail to each other
 * station city of the same owner within RAIL_REACH hexes on the same world.
 * Rails are permanent infrastructure: anyone may use them once laid.
 */
import { TERRAIN, type PlaneId, type TerrainId } from './data/terrain';
import { MinHeap } from './movement';
import { gridOf, pushEvent } from './state';
import type { City, GameState } from './types';
import { rules } from './campaign';

export const RAIL_REACH = 10;

/** Construction cost of laying track across a terrain; null where it can't go. */
function trackCost(t: TerrainId): number | null {
  const d = TERRAIN[t];
  if (d.move == null || d.water || t === 'magma') return null;
  return { grass: 1, plains: 1, desert: 1.4, tundra: 1.6, forest: 1.8, hills: 2, swamp: 2.6, mountain: 5, cavern: 1, fungal: 1.8, crystal: 1.8, starglass: 1, cloudmoor: 1.4, aethergrove: 1.8, shardspire: 4 }[t as string] ?? 2;
}

/** Cheapest track route between two tiles, or null. */
export function railRoute(state: GameState, plane: PlaneId, from: number, to: number): number[] | null {
  const grid = gridOf(state);
  const terr = state.planes[plane].terrain;
  const rail = state.planes[plane].rail;
  const g = new Float64Array(grid.size).fill(Infinity);
  const prev = new Int32Array(grid.size).fill(-1);
  const closed = new Uint8Array(grid.size);
  const heap = new MinHeap();
  g[from] = 0;
  heap.push(from, grid.distance(from, to));
  while (heap.size) {
    const cur = heap.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === to) break;
    for (const nb of grid.neighbors(cur)) {
      if (closed[nb]) continue;
      let c = trackCost(terr[nb]);
      if (c == null) continue;
      if (state.planes[plane].site[nb] >= 0 && nb !== to) c *= 4; // skirt ruins and nexuses
      if (rail[nb]) c *= 0.35; // reuse existing track where sensible
      const ng = g[cur] + c;
      if (ng < g[nb]) {
        g[nb] = ng;
        prev[nb] = cur;
        heap.push(nb, ng + grid.distance(nb, to) * 0.35);
      }
    }
  }
  if (!isFinite(g[to])) return null;
  const path: number[] = [];
  for (let t = to; t !== -1; t = prev[t]) path.push(t);
  return path.reverse();
}

/** Lay any missing track between a player's station cities. Returns hexes laid. */
export function layRails(state: GameState, pid: number): number {
  if (!rules(state).rails) return 0;
  const grid = gridOf(state);
  const stations = Object.values(state.cities).filter((c) => c.owner === pid && c.buildings.includes('station'));
  let laid = 0;
  const linked: [City, City][] = [];
  for (let i = 0; i < stations.length; i++) {
    for (let j = i + 1; j < stations.length; j++) {
      const a = stations[i];
      const b = stations[j];
      if (a.plane !== b.plane || grid.distance(a.tile, b.tile) > RAIL_REACH) continue;
      const rail = state.planes[a.plane].rail;
      if (rail[a.tile] && rail[b.tile] && connected(state, a.plane, a.tile, b.tile)) continue;
      const route = railRoute(state, a.plane, a.tile, b.tile);
      if (!route) continue;
      let fresh = 0;
      for (const t of route) if (!rail[t]) {
        rail[t] = 1;
        fresh++;
      }
      if (fresh) linked.push([a, b]);
      laid += fresh;
    }
  }
  for (const [a, b] of linked) {
    pushEvent(state, { to: pid, kind: 'built', text: `The railway from ${a.name} to ${b.name} is open.`, plane: a.plane, tile: a.tile });
  }
  return laid;
}

/** Are two tiles joined by continuous rail? */
export function connected(state: GameState, plane: PlaneId, a: number, b: number): boolean {
  const grid = gridOf(state);
  const rail = state.planes[plane].rail;
  if (!rail[a] || !rail[b]) return false;
  const seen = new Uint8Array(grid.size);
  const stack = [a];
  seen[a] = 1;
  while (stack.length) {
    const t = stack.pop()!;
    if (t === b) return true;
    for (const n of grid.neighbors(t)) if (rail[n] && !seen[n]) {
      seen[n] = 1;
      stack.push(n);
    }
  }
  return false;
}
