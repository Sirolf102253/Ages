/**
 * The geography of an Empire continent. Elevation and moisture are
 * continuous fields drawn from the seed; the coastline, the terrain of each
 * province, the province borders and the rivers all follow from them. The
 * fields are pure and deterministic, so the rules and the painted map agree.
 */
import { hash2 } from './rng';
import type { TerrainId } from './data/terrain';

export const MAP_W = 1000;
export const MAP_H = 640;
/** Sea drawn around the map's edge. */
export const MAP_MARGIN = 20;
/** Grid spacing of the sampled fields, in map units. */
export const GEO_STEP = 2;

/** Smooth value noise in [0, 1]. */
export function fbm(x: number, y: number, seed: number, octaves: number, freq: number): number {
  let v = 0;
  let a = 0.5;
  let norm = 0;
  let f = freq;
  for (let o = 0; o < octaves; o++) {
    const fx = x * f;
    const fy = y * f;
    const xi = Math.floor(fx);
    const yi = Math.floor(fy);
    const tx = fx - xi;
    const ty = fy - yi;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const s = seed + o * 101;
    const n00 = hash2(xi, yi, s);
    const n10 = hash2(xi + 1, yi, s);
    const n01 = hash2(xi, yi + 1, s);
    const n11 = hash2(xi + 1, yi + 1, s);
    const n0 = n00 + (n10 - n00) * sx;
    const n1 = n01 + (n11 - n01) * sx;
    v += a * (n0 + (n1 - n0) * sy);
    norm += a;
    a *= 0.5;
    f *= 2.03;
  }
  return v / norm;
}

function smooth(e0: number, e1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Elevation at a point: above 0 is land. Roughly −0.6 … 1. */
export function elevationAt(seed: number, x: number, y: number): number {
  // Domain warp bends the coast into bays and peninsulas.
  const wx = x + (fbm(x + 311, y, seed + 11, 3, 1 / 260) - 0.5) * 190;
  const wy = y + (fbm(x, y + 173, seed + 12, 3, 1 / 260) - 0.5) * 150;
  const dx = (wx - MAP_W / 2) / (MAP_W * 0.5);
  const dy = (wy - MAP_H / 2) / (MAP_H * 0.5);
  const fall = 1 - Math.sqrt(dx * dx + dy * dy);
  const n = fbm(x, y, seed, 6, 1 / 210);
  const base = fall * 0.95 + (n - 0.5) * 1.05 - 0.14;
  // Mountain chains: ridged noise along a few belts, raised only inland.
  let rid = 0;
  let amp = 1;
  let norm = 0;
  let f = 1 / 260;
  for (let o = 0; o < 3; o++) {
    const v = 1 - Math.abs(fbm(x, y, seed + 5 + o * 7, 1, f) * 2 - 1);
    rid += v * v * amp;
    norm += amp;
    amp *= 0.45;
    f *= 2.3;
  }
  rid /= norm;
  const belt = smooth(0.4, 0.62, fbm(x, y, seed + 6, 2, 1 / 430));
  const inland = smooth(0.02, 0.3, base);
  const range = Math.pow(rid, 5) * belt * inland;
  // Broken ground: crags in the ranges, gentle swells elsewhere.
  const crags = (fbm(x, y, seed + 13, 3, 1 / 16) - 0.5) * (0.04 + range * 0.5);
  return base + range * 0.75 + crags * inland + (fbm(x, y, seed + 9, 3, 1 / 40) - 0.5) * 0.04 * inland;
}

/** Moisture at a point, 0 … 1. */
export function moistureAt(seed: number, x: number, y: number): number {
  return fbm(x, y, seed + 20, 4, 1 / 230);
}

export interface Geography {
  seed: number;
  /** Grid origin and size; cell (i, j) samples the point (x0 + i·step, y0 + j·step). */
  x0: number;
  y0: number;
  step: number;
  gw: number;
  gh: number;
  elev: Float32Array;
  moist: Float32Array;
  /** 0 sea, 1 the continent, 2 an islet. */
  land: Uint8Array;
  /** Distance to the nearest land, in map units (0 on land). */
  shore: Float32Array;
  /** Elevation of land above which it counts as hills / mountains / snowy peaks. */
  hillsAt: number;
  mountainsAt: number;
  peaksAt: number;
  /** Moisture above which it is forest / swamp; below which it is open plains. */
  forestAt: number;
  swampAt: number;
  plainsAt: number;
}

const cache = new Map<number, Geography>();

function quantile(vals: number[], q: number): number {
  if (!vals.length) return 0;
  const s = [...vals].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
}

/** The sampled fields of a continent (cached by seed). */
export function geography(seed: number): Geography {
  const hit = cache.get(seed);
  if (hit) return hit;
  const step = GEO_STEP;
  const x0 = -MAP_MARGIN;
  const y0 = -MAP_MARGIN;
  const gw = Math.round((MAP_W + 2 * MAP_MARGIN) / step) + 1;
  const gh = Math.round((MAP_H + 2 * MAP_MARGIN) / step) + 1;
  const n = gw * gh;
  const elev = new Float32Array(n);
  const moist = new Float32Array(n);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const x = x0 + i * step;
    const y = y0 + j * step;
    // Keep a band of open sea at the map's edge.
    const edge = Math.min(x, y, MAP_W - x, MAP_H - y);
    elev[j * gw + i] = elevationAt(seed, x, y) - (1 - smooth(10, 60, edge)) * 0.6;
    moist[j * gw + i] = moistureAt(seed, x, y);
  }
  // Land components: the largest is the continent; small ones stay as islets,
  // large ones sink (a second continent would have no provinces).
  const land = new Uint8Array(n);
  const comp = new Int32Array(n).fill(-1);
  const sizes: number[] = [];
  for (let s = 0; s < n; s++) {
    if (elev[s] <= 0 || comp[s] >= 0) continue;
    const id = sizes.length;
    let size = 0;
    const q = [s];
    comp[s] = id;
    while (q.length) {
      const c = q.pop()!;
      size++;
      const ci = c % gw;
      const cj = (c - ci) / gw;
      const nb = [ci > 0 ? c - 1 : -1, ci < gw - 1 ? c + 1 : -1, cj > 0 ? c - gw : -1, cj < gh - 1 ? c + gw : -1];
      for (const d of nb) if (d >= 0 && elev[d] > 0 && comp[d] < 0) {
        comp[d] = id;
        q.push(d);
      }
    }
    sizes.push(size);
  }
  const main = sizes.indexOf(Math.max(...sizes, 0));
  const isletMax = 220 / (step * step);
  for (let s = 0; s < n; s++) {
    if (comp[s] < 0) continue;
    if (comp[s] === main) land[s] = 1;
    else if (sizes[comp[s]] <= isletMax) land[s] = 2;
    else elev[s] = -0.02;
  }
  // Distance to land (two-pass chamfer).
  const shore = new Float32Array(n);
  const BIG = 1e9;
  for (let s = 0; s < n; s++) shore[s] = land[s] ? 0 : BIG;
  const D1 = step;
  const D2 = step * Math.SQRT2;
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const s = j * gw + i;
    let v = shore[s];
    if (i > 0) v = Math.min(v, shore[s - 1] + D1);
    if (j > 0) {
      v = Math.min(v, shore[s - gw] + D1);
      if (i > 0) v = Math.min(v, shore[s - gw - 1] + D2);
      if (i < gw - 1) v = Math.min(v, shore[s - gw + 1] + D2);
    }
    shore[s] = v;
  }
  for (let j = gh - 1; j >= 0; j--) for (let i = gw - 1; i >= 0; i--) {
    const s = j * gw + i;
    let v = shore[s];
    if (i < gw - 1) v = Math.min(v, shore[s + 1] + D1);
    if (j < gh - 1) {
      v = Math.min(v, shore[s + gw] + D1);
      if (i < gw - 1) v = Math.min(v, shore[s + gw + 1] + D2);
      if (i > 0) v = Math.min(v, shore[s + gw - 1] + D2);
    }
    shore[s] = v;
  }
  // Thresholds from this continent's own spread, so every map has its share
  // of mountains, forests and marshes.
  const le: number[] = [];
  const lm: number[] = [];
  for (let s = 0; s < n; s += 3) if (land[s] === 1) {
    le.push(elev[s]);
    lm.push(moist[s]);
  }
  const g: Geography = {
    seed, x0, y0, step, gw, gh, elev, moist, land, shore,
    hillsAt: quantile(le, 0.74),
    mountainsAt: quantile(le, 0.9),
    peaksAt: quantile(le, 0.985),
    forestAt: quantile(lm, 0.6),
    swampAt: quantile(lm, 0.9),
    plainsAt: quantile(lm, 0.3),
  };
  if (cache.size > 6) cache.delete(cache.keys().next().value!);
  cache.set(seed, g);
  return g;
}

/** Bilinear sample of a field at a map point. */
export function sample(g: Geography, field: Float32Array, x: number, y: number): number {
  const fx = Math.min(g.gw - 1.001, Math.max(0, (x - g.x0) / g.step));
  const fy = Math.min(g.gh - 1.001, Math.max(0, (y - g.y0) / g.step));
  const i = Math.floor(fx);
  const j = Math.floor(fy);
  const tx = fx - i;
  const ty = fy - j;
  const s = j * g.gw + i;
  const a = field[s] + (field[s + 1] - field[s]) * tx;
  const b = field[s + g.gw] + (field[s + g.gw + 1] - field[s + g.gw]) * tx;
  return a + (b - a) * ty;
}

/** Grid cell nearest a map point. */
export function cellAt(g: Geography, x: number, y: number): number {
  const i = Math.min(g.gw - 1, Math.max(0, Math.round((x - g.x0) / g.step)));
  const j = Math.min(g.gh - 1, Math.max(0, Math.round((y - g.y0) / g.step)));
  return j * g.gw + i;
}

/** Terrain at a map point. The north is cold, the south dry. */
export function terrainAt(g: Geography, x: number, y: number): TerrainId {
  const e = sample(g, g.elev, x, y);
  const m = sample(g, g.moist, x, y);
  const lat = y / MAP_H;
  if (e >= g.mountainsAt) return 'mountain';
  if (e >= g.hillsAt) return 'hills';
  if (lat < 0.17) return m >= g.forestAt ? 'forest' : 'tundra';
  if (lat > 0.83 && m < g.forestAt) return 'desert';
  if (m >= g.swampAt && e < (g.hillsAt * 0.6)) return 'swamp';
  if (m >= g.forestAt) return 'forest';
  if (m < g.plainsAt) return 'plains';
  return 'grass';
}

export interface Drainage {
  /** Index of the cell each land cell drains into (−1 for the sea). */
  down: Int32Array;
  /** Cells draining through each cell, itself included. */
  acc: Float32Array;
  /** Depth of standing water in a filled hollow (a lake), else 0. */
  lake: Float32Array;
}

const drainCache = new WeakMap<Geography, Drainage>();

/**
 * Where the rain runs: every hollow is filled to its spill point (priority
 * flood from the sea), each cell drains toward the neighbour that reached
 * it, and the flow accumulates downstream.
 */
export function drainage(g: Geography): Drainage {
  const hit = drainCache.get(g);
  if (hit) return hit;
  const { gw, gh, elev, land } = g;
  const n = gw * gh;
  const filled = new Float32Array(n);
  const down = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const order = new Int32Array(n);
  let ord = 0;
  // Binary min-heap of cells by filled height.
  const heap = new Int32Array(n);
  let hn = 0;
  const push = (c: number) => {
    let i = hn++;
    heap[i] = c;
    while (i > 0) {
      const pa = (i - 1) >> 1;
      if (filled[heap[pa]] <= filled[c]) break;
      heap[i] = heap[pa];
      i = pa;
    }
    heap[i] = c;
  };
  const pop = () => {
    const top = heap[0];
    const last = heap[--hn];
    let i = 0;
    for (;;) {
      const l = i * 2 + 1;
      if (l >= hn) break;
      const r = l + 1;
      const m = r < hn && filled[heap[r]] < filled[heap[l]] ? r : l;
      if (filled[heap[m]] >= filled[last]) break;
      heap[i] = heap[m];
      i = m;
    }
    heap[i] = last;
    return top;
  };
  for (let c = 0; c < n; c++) if (land[c] !== 1) {
    filled[c] = elev[c];
    closed[c] = 1;
    push(c);
  }
  while (hn) {
    const c = pop();
    order[ord++] = c;
    const ci = c % gw;
    const cj = (c - ci) / gw;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ni = ci + di;
      const nj = cj + dj;
      if ((!di && !dj) || ni < 0 || nj < 0 || ni >= gw || nj >= gh) continue;
      const nc = nj * gw + ni;
      if (closed[nc]) continue;
      closed[nc] = 1;
      filled[nc] = Math.max(elev[nc], filled[c] + 1e-5);
      down[nc] = c;
      push(nc);
    }
  }
  const acc = new Float32Array(n);
  for (let k = ord - 1; k >= 0; k--) {
    const c = order[k];
    if (land[c] !== 1) continue;
    acc[c] += 1;
    if (down[c] >= 0) acc[down[c]] += acc[c];
  }
  const lake = new Float32Array(n);
  for (let c = 0; c < n; c++) if (land[c] === 1) lake[c] = Math.max(0, filled[c] - elev[c]);
  const d: Drainage = { down, acc, lake };
  drainCache.set(g, d);
  return d;
}

export interface River {
  pts: [number, number][];
  /** Flow at each point, for the width. */
  flow: number[];
}

/** The larger watercourses, source first; tributaries end where they join. */
export function rivers(g: Geography): River[] {
  const { down, acc } = drainage(g);
  const { gw, land } = g;
  let landCells = 0;
  for (let c = 0; c < land.length; c++) if (land[c] === 1) landCells++;
  const T = Math.max(120, landCells / 70);
  const isRiver = (c: number) => land[c] === 1 && acc[c] >= T;
  const fed = new Uint8Array(land.length);
  for (let c = 0; c < land.length; c++) if (isRiver(c) && down[c] >= 0) fed[down[c]] = 1;
  const heads: number[] = [];
  for (let c = 0; c < land.length; c++) if (isRiver(c) && !fed[c]) heads.push(c);
  heads.sort((a, b) => g.elev[b] - g.elev[a]);
  const taken = new Uint8Array(land.length);
  const xy = (c: number): [number, number] => [g.x0 + (c % gw) * g.step, g.y0 + Math.floor(c / gw) * g.step];
  const out: River[] = [];
  for (const h of heads) {
    const path: number[] = [];
    let c = h;
    while (c >= 0) {
      path.push(c);
      if (land[c] !== 1 || taken[c]) break;
      taken[c] = 1;
      c = down[c];
    }
    if (path.length < 12) continue;
    // Thin the grid walk, then let it meander a little.
    const idx: number[] = [];
    for (let i = 0; i < path.length - 1; i += 3) idx.push(i);
    idx.push(path.length - 1);
    const raw = idx.map((i) => xy(path[i]));
    let pts = raw.map(([x, y], i): [number, number] => {
      if (i === 0 || i === raw.length - 1) return [x, y];
      const w = (fbm(x, y, g.seed + 40, 2, 1 / 30) - 0.5) * 7;
      const [ax, ay] = raw[i - 1];
      const [bx, by] = raw[i + 1];
      const l = Math.hypot(bx - ax, by - ay) || 1;
      return [x - ((by - ay) / l) * w, y + ((bx - ax) / l) * w];
    });
    let flow = idx.map((i) => acc[path[i]] || acc[path[Math.max(0, i - 1)]]);
    for (let r = 0; r < 2; r++) {
      pts = chaikin(pts);
      flow = chaikinFlow(flow);
    }
    out.push({ pts, flow });
  }
  return out;
}

function chaikinFlow(f: number[]): number[] {
  if (f.length < 3) return f;
  const o = [f[0]];
  for (let i = 0; i < f.length - 1; i++) o.push(f[i], f[i + 1]);
  o.push(f[f.length - 1]);
  return o;
}

function chaikin(pts: [number, number][]): [number, number][] {
  if (pts.length < 3) return pts;
  const o: [number, number][] = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    o.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25], [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
  }
  o.push(pts[pts.length - 1]);
  return o;
}
