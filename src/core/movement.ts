/**
 * Strategic movement: terrain costs, passability, pathfinding.
 *
 * Movement rule: an army may step onto a passable tile as long as every unit
 * has at least 1 movement point left. Each step costs every unit the army's
 * step cost (the worst cost among its units), floored at 0.
 */
import type { PlaneId, TerrainDef } from './data/terrain';
import { TERRAIN } from './data/terrain';
import { canCarry, hasAbility, isCargo, unitDef, type UnitDef } from './data/units';
import { armyDefs, armyMoves, armyMaxMoves, atWar, gridOf, siteAt } from './state';
import type { Army, GameState } from './types';
import { factionHas } from './data/factions';
import { MAX_STACK } from './types';

export function unitTerrainCost(def: UnitDef, t: TerrainDef): number | null {
  if (hasAbility(def, 'naval')) return t.water ? 2 : null;
  if (hasAbility(def, 'flying')) return t.flyable ? 2 : null;
  if (t.id === 'void') return hasAbility(def, 'astral') ? 2 : null;
  if (t.move == null) return null;
  let c = t.move;
  if (t.kind === 'wood' && hasAbility(def, 'forester')) c = 2;
  if (t.kind === 'peak' && (hasAbility(def, 'mountaineer') || (def.race === 'morlock' && factionHas('morlock', 'tunnellers')))) c = Math.min(c, t.id === 'hills' ? 2 : 3);
  return c;
}

export function defsTerrainCost(defs: UnitDef[], t: TerrainDef): number | null {
  if (defs.length === 0) return null;
  // Troops aboard a convoy don't touch the water; only the ships (and any flyers) count.
  const carried = t.water && canCarry(defs);
  let worst = 0;
  for (const d of defs) {
    if (carried && isCargo(d)) continue;
    const c = unitTerrainCost(d, t);
    if (c == null) return null;
    if (c > worst) worst = c;
  }
  return worst;
}

/** A naval stack: at least one ship, and everything else can fly alongside it. */
export function isFleet(defs: UnitDef[]): boolean {
  return defs.some((d) => hasAbility(d, 'naval')) && defs.every((d) => hasAbility(d, 'naval') || hasAbility(d, 'flying'));
}

export function armyTerrainCost(state: GameState, army: Army, plane: PlaneId, tile: number): number | null {
  return defsTerrainCost(armyDefs(state, army), TERRAIN[state.planes[plane].terrain[tile]]);
}

/** Moving along a railway from one rail hex to the next costs 1. */
export const RAIL_COST = 1;

export function onRail(state: GameState, plane: PlaneId, from: number, to: number): boolean {
  const rail = state.planes[plane].rail;
  return from >= 0 && rail[from] === 1 && rail[to] === 1;
}

/** Cost for this army to step from `from` to the neighbouring `to`. */
export function armyStepCost(state: GameState, army: Army, plane: PlaneId, from: number, to: number): number | null {
  const c = armyTerrainCost(state, army, plane, to);
  if (c == null) return null;
  return onRail(state, plane, from, to) ? Math.min(c, RAIL_COST) : c;
}

export type TileOccupancy = 'free' | 'own' | 'ownFull' | 'enemy';

/** Precomputed occupancy for one plane from the perspective of `owner`. */
export interface OccupancyMap {
  /** army id at tile (first found) */
  army: Int32Array;
  /** owner at tile from army or city, or -99 */
  owner: Int32Array;
  /** total units of armies at tile */
  count: Int32Array;
  /** has enemy city/army/guarded site */
  hostile: Uint8Array;
  /** held by a Power at peace with `owner`: may not be entered */
  blocked: Uint8Array;
}

export function occupancy(state: GameState, plane: PlaneId, owner: number): OccupancyMap {
  const n = state.width * state.height;
  const army = new Int32Array(n).fill(-1);
  const own = new Int32Array(n).fill(-99);
  const count = new Int32Array(n);
  const hostile = new Uint8Array(n);
  const blocked = new Uint8Array(n);
  const mark = (tile: number, o: number) => {
    if (o === owner) return;
    if (atWar(state, owner, o)) hostile[tile] = 1;
    else blocked[tile] = 1;
  };
  for (const a of Object.values(state.armies)) {
    if (a.plane !== plane) continue;
    if (army[a.tile] < 0) army[a.tile] = a.id;
    own[a.tile] = a.owner;
    count[a.tile] += a.units.length;
    mark(a.tile, a.owner);
  }
  for (const c of Object.values(state.cities)) {
    if (c.plane !== plane) continue;
    if (own[c.tile] === -99) own[c.tile] = c.owner;
    mark(c.tile, c.owner);
  }
  return { army, owner: own, count, hostile, blocked };
}

export class MinHeap {
  private keys: number[] = [];
  private vals: number[] = [];
  get size() {
    return this.keys.length;
  }
  push(val: number, key: number) {
    const k = this.keys;
    const v = this.vals;
    k.push(key);
    v.push(val);
    let i = k.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= k[i]) break;
      [k[p], k[i]] = [k[i], k[p]];
      [v[p], v[i]] = [v[i], v[p]];
      i = p;
    }
  }
  pop(): number {
    const k = this.keys;
    const v = this.vals;
    const top = v[0];
    const lk = k.pop()!;
    const lv = v.pop()!;
    if (k.length > 0) {
      k[0] = lk;
      v[0] = lv;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < k.length && k[l] < k[m]) m = l;
        if (r < k.length && k[r] < k[m]) m = r;
        if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]];
        [v[m], v[i]] = [v[i], v[m]];
        i = m;
      }
    }
    return top;
  }
}

export interface PathOptions {
  /** Allow ending on a hostile tile (attack). Default true. */
  allowAttack?: boolean;
  /** Restrict search to tiles the given explored mask marks as known. */
  explored?: number[];
  /** Ignore armies/cities (pure terrain). */
  ignoreUnits?: boolean;
}

/** Pathfinding cost of boarding a ship or going ashore; the move itself ends the troops' turn. */
export const EMBARK_COST = 2;

/** Can `army` board the friendly stack `host` (on water) from an adjacent hex? */
export function canEmbark(state: GameState, army: Army, host: Army): boolean {
  if (host.owner !== army.owner || host.id === army.id || host.plane !== army.plane) return false;
  if (!TERRAIN[state.planes[host.plane].terrain[host.tile]].water) return false;
  if (host.units.length + army.units.length > MAX_STACK) return false;
  const defs = [...armyDefs(state, host), ...armyDefs(state, army)];
  return canCarry(defs);
}

/** Can this convoy put its troops ashore on `tile` (terrain only)? */
export function canLandOn(state: GameState, army: Army, tile: number): boolean {
  const here = TERRAIN[state.planes[army.plane].terrain[army.tile]];
  const there = TERRAIN[state.planes[army.plane].terrain[tile]];
  if (!here.water || there.water) return false;
  const defs = armyDefs(state, army);
  if (!canCarry(defs)) return false;
  return defsTerrainCost(defs.filter(isCargo), there) != null;
}

/** Cost to enter `tile` for this army, or null if blocked (for passing through). */
function makeStepFn(state: GameState, army: Army, opts: PathOptions) {
  const plane = army.plane;
  const defs = armyDefs(state, army);
  const terr = state.planes[plane].terrain;
  const occ = opts.ignoreUnits ? null : occupancy(state, plane, army.owner);
  const costCache = new Map<string, number | null>();
  const tcost = (tile: number) => {
    const id = terr[tile];
    let c = costCache.get(id);
    if (c === undefined) {
      c = defsTerrainCost(defs, TERRAIN[id]);
      costCache.set(id, c);
    }
    return c;
  };
  const size = army.units.length;
  const fleet = isFleet(defs);
  const cargoDefs = canCarry(defs) ? defs.filter(isCargo) : null;
  const rail = state.planes[plane].rail;
  const tcostFrom = (tile: number, from: number) => {
    const c = tcost(tile);
    if (c == null) return c;
    return from >= 0 && rail[from] === 1 && rail[tile] === 1 ? Math.min(c, RAIL_COST) : c;
  };
  return {
    occ,
    /** cost for passing through (not final) */
    through(tile: number, from = -1): number | null {
      if (opts.explored && !opts.explored[tile]) return null;
      const c = tcostFrom(tile, from);
      if (c == null) return null;
      if (occ) {
        if (occ.hostile[tile] || occ.blocked[tile]) return null;
        const site = siteAt(state, plane, tile);
        if (site && site.level > 0 && !site.looted && occ.army[tile] >= 0) return null;
      }
      return c;
    },
    /** cost if this is the final tile */
    final(tile: number, from = -1): number | null {
      if (opts.explored && !opts.explored[tile]) return null;
      if (occ?.blocked[tile]) return null;
      const c = tcostFrom(tile, from);
      if (c == null) {
        // A fleet may bombard a hostile hex on the shore.
        if (fleet && occ && occ.hostile[tile] && occ.army[tile] >= 0 && opts.allowAttack !== false) return 2;
        // A convoy may put its troops ashore (or storm the beach) from an adjacent sea hex.
        if (cargoDefs && from >= 0 && TERRAIN[terr[from]].water && defsTerrainCost(cargoDefs, TERRAIN[terr[tile]]) != null) {
          if (occ?.hostile[tile]) return opts.allowAttack === false ? null : EMBARK_COST;
          if (occ && occ.army[tile] >= 0 && occ.count[tile] + cargoDefs.length > MAX_STACK) return null;
          return EMBARK_COST;
        }
        // Land troops may board a friendly ship with room aboard.
        if (occ && occ.army[tile] >= 0 && occ.owner[tile] === army.owner) {
          const host = state.armies[occ.army[tile]];
          if (host && canEmbark(state, army, host)) return EMBARK_COST;
        }
        return null;
      }
      if (occ) {
        if (occ.hostile[tile]) return opts.allowAttack === false ? null : c;
        if (occ.army[tile] >= 0 && occ.army[tile] !== army.id && occ.count[tile] + size > MAX_STACK) return null;
      }
      return c;
    },
  };
}

export interface PathResult {
  /** Tiles to step through, excluding the start, ending at the target. */
  path: number[];
  cost: number;
  /** For each step, how many turns from now it is reached (0 = this turn). */
  turns: number[];
  attack: boolean;
}

export function findPath(state: GameState, army: Army, target: number, opts: PathOptions = {}): PathResult | null {
  if (target === army.tile) return null;
  const grid = gridOf(state);
  const step = makeStepFn(state, army, opts);
  const n = grid.size;
  const g = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const heap = new MinHeap();
  g[army.tile] = 0;
  heap.push(army.tile, grid.distance(army.tile, target) * RAIL_COST);
  while (heap.size) {
    const cur = heap.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === target) break;
    if (cur !== army.tile && step.occ && step.occ.hostile[cur]) continue; // can't pass through
    for (let d = 0; d < 6; d++) {
      const nb = grid.neighbor(cur, d);
      if (nb < 0 || closed[nb]) continue;
      const c = nb === target ? step.final(nb, cur) : step.through(nb, cur);
      if (c == null) continue;
      const ng = g[cur] + c;
      if (ng < g[nb]) {
        g[nb] = ng;
        prev[nb] = cur;
        heap.push(nb, ng + grid.distance(nb, target) * RAIL_COST);
      }
    }
  }
  if (!isFinite(g[target])) return null;
  const path: number[] = [];
  for (let t = target; t !== army.tile; t = prev[t]) path.push(t);
  path.reverse();
  const attack = !!step.occ && step.occ.hostile[target] === 1;
  return { path, cost: g[target], turns: simulateTurns(state, army, path), attack };
}

/** Turn index at which each step of the path is reached. */
export function simulateTurns(state: GameState, army: Army, path: number[]): number[] {
  const max = armyMaxMoves(state, army);
  let left = armyMoves(state, army);
  let turn = 0;
  const out: number[] = [];
  let from = army.tile;
  for (const t of path) {
    const c = armyStepCost(state, army, army.plane, from, t) ?? 99;
    from = t;
    if (left <= 0) {
      turn++;
      left = max;
    }
    left = Math.max(0, left - c);
    out.push(turn);
  }
  return out;
}

/**
 * Dijkstra from the army over the whole plane. Returns cost-to-reach for every
 * tile (Infinity if unreachable). Hostile tiles are reachable as endpoints but
 * not expanded. Used by the AI to evaluate many targets at once.
 */
export function costField(state: GameState, army: Army, opts: PathOptions = {}): { cost: Float64Array; prev: Int32Array } {
  const grid = gridOf(state);
  const step = makeStepFn(state, army, opts);
  const n = grid.size;
  const cost = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const heap = new MinHeap();
  cost[army.tile] = 0;
  heap.push(army.tile, 0);
  while (heap.size) {
    const cur = heap.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur !== army.tile && step.occ && step.occ.hostile[cur]) continue;
    for (let d = 0; d < 6; d++) {
      const nb = grid.neighbor(cur, d);
      if (nb < 0 || closed[nb]) continue;
      let c = step.through(nb, cur);
      if (c == null) c = step.final(nb, cur);
      if (c == null) continue;
      const ng = cost[cur] + c;
      if (ng < cost[nb]) {
        cost[nb] = ng;
        prev[nb] = cur;
        heap.push(nb, ng);
      }
    }
  }
  return { cost, prev };
}

export function pathFromField(prev: Int32Array, start: number, target: number): number[] | null {
  if (target !== start && prev[target] < 0) return null;
  const path: number[] = [];
  for (let t = target; t !== start; t = prev[t]) {
    path.push(t);
    if (path.length > 10000) return null;
  }
  return path.reverse();
}

/** Tiles reachable this turn (cost field limited to current movement). */
export function reachableThisTurn(state: GameState, army: Army): Map<number, number> {
  const grid = gridOf(state);
  const step = makeStepFn(state, army, {});
  const left = armyMoves(state, army);
  const out = new Map<number, number>();
  if (left <= 0) return out;
  const best = new Float64Array(grid.size).fill(-Infinity);
  const heap = new MinHeap();
  best[army.tile] = left;
  heap.push(army.tile, -left);
  while (heap.size) {
    const cur = heap.pop();
    const rem = best[cur];
    if (cur !== army.tile) out.set(cur, rem);
    if (rem <= 0) continue;
    if (cur !== army.tile && step.occ && step.occ.hostile[cur]) continue;
    for (let d = 0; d < 6; d++) {
      const nb = grid.neighbor(cur, d);
      if (nb < 0) continue;
      let c = step.through(nb, cur);
      if (c == null) c = step.final(nb, cur);
      if (c == null) continue;
      const nr = Math.max(0, rem - c);
      if (nr > best[nb]) {
        best[nb] = nr;
        heap.push(nb, -nr);
      }
    }
  }
  return out;
}

/** Can this whole stack stand on `t`? Convoys may carry land troops over water. */
export function stackCanStand(state: GameState, unitIds: readonly number[], t: TerrainDef): boolean {
  return defsTerrainCost(unitIds.map((id) => unitDef(state.units[id].def)), t) != null;
}

export function canUnitStand(def: UnitDef, t: TerrainDef): boolean {
  return unitTerrainCost(def, t) != null;
}

export function unitDefCanStand(defId: string, t: TerrainDef): boolean {
  return canUnitStand(unitDef(defId), t);
}
