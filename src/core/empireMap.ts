/**
 * The geography of an Empire continent. Elevation and moisture are
 * continuous fields drawn from the seed; the coastline, the terrain of each
 * province, the province borders and the rivers all follow from them. The
 * fields are pure and deterministic, so the rules and the painted map agree.
 */
import { contours } from 'd3-contour';
import { hash2, makeRng, shuffle } from './rng';
import type { TerrainId } from './data/terrain';

export const MAP_W = 1600;
export const MAP_H = 1000;

/** The three worlds of an Empire map: the Surface, the Hollow Earth and the Aether. */
export type EPlane = 0 | 1 | 2;
export const EPLANES: readonly EPlane[] = [0, 1, 2];
export const PLANE_SIZE: Record<EPlane, { w: number; h: number }> = { 0: { w: MAP_W, h: MAP_H }, 1: { w: 1280, h: 800 }, 2: { w: 1280, h: 800 } };

/** The drawn sheet of a plane, sea margin included. */
export function sheetOf(plane: EPlane): { x: number; y: number; w: number; h: number } {
  const { w, h } = PLANE_SIZE[plane];
  return { x: -MAP_MARGIN, y: -MAP_MARGIN, w: w + 2 * MAP_MARGIN, h: h + 2 * MAP_MARGIN };
}
/** Sea drawn around the map's edge. */
export const MAP_MARGIN = 20;
/** Standing water deeper than this in a filled hollow makes a lake. */
export const LAKE_DEPTH = 0.015;
/** Smallest island (in square map units) that holds a province. */
export const ISLAND_MIN = 4200;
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

/**
 * Which way the mainland lies: the continent runs off the map that way, as
 * Europe runs on into Asia. An angle in radians (0 = east).
 */
export function mainlandAngle(seed: number): number {
  const dirs = [0, Math.PI / 5, -Math.PI / 5, Math.PI / 2.4, -Math.PI / 2.4, Math.PI];
  return dirs[Math.floor(hash2(seed, 77, 3) * dirs.length)] + (hash2(seed, 78, 3) - 0.5) * 0.35;
}

/** How strongly each map edge is held to open sea (0 on the mainland side). */
export function edgeSea(seed: number): { w: number; e: number; n: number; s: number } {
  const a = mainlandAngle(seed);
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const k = (d: number) => (d > 0.45 ? 0 : d > 0 ? 0.5 : 1);
  return { w: k(-dx), e: k(dx), n: k(-dy), s: k(dy) };
}

/** Elevation at a point: above 0 is land. Roughly −0.8 … 1. */
export function elevationAt(seed: number, x: number, y: number): number {
  const a = mainlandAngle(seed);
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  // Along the mainland axis: −1 on the far coasts, +1 where the land runs on.
  const u = ((x - MAP_W / 2) * dx + (y - MAP_H / 2) * dy) / (0.5 * (Math.abs(MAP_W * dx) + Math.abs(MAP_H * dy)));
  // Domain warp bends the coast into peninsulas, gulfs and capes.
  const wx = x + (fbm(x + 311, y, seed + 11, 2, 1 / 340) - 0.5) * 330;
  const wy = y + (fbm(x, y + 173, seed + 12, 2, 1 / 340) - 0.5) * 280;
  const n = fbm(wx, wy, seed, 6, 1 / 300);
  let base = 0.1 + 0.42 * u + (n - 0.5) * 1.35;
  // An inland sea or two, never against the mainland edge.
  const basin = smooth(0.6, 0.74, fbm(x, y, seed + 31, 2, 1 / 520));
  base -= basin * 0.6 * (1 - smooth(0.35, 0.85, u));
  // Open sea along the far edges.
  const es = edgeSea(seed);
  const fall = (d: number) => 1 - smooth(10, 110, d);
  base -= 0.6 * Math.max(es.w * fall(x), es.e * fall(MAP_W - x), es.n * fall(y), es.s * fall(MAP_H - y));
  // The sea floor keeps its depth.
  if (base <= 0) return base;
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
  const inland = smooth(0.02, 0.25, base);
  const range = Math.pow(rid, 5) * belt * inland;
  // Broken ground: crags in the ranges, rolling uplands and swells elsewhere.
  const crags = (fbm(x, y, seed + 13, 3, 1 / 16) - 0.5) * (0.04 + range * 0.5);
  const uplands = (fbm(x, y, seed + 9, 3, 1 / 90) - 0.42) * 0.16 * inland;
  // The land rises gently from the shore and takes its heights from the
  // ranges, not from how far inland it lies.
  return 0.02 + Math.min(base, 0.25) * 0.4 + uplands + range * 0.8 + crags * inland;
}

/**
 * The Hollow Earth: cavern systems in the living rock, great halls joined by
 * winding galleries. Above 0 is open cavern floor; below is solid rock.
 */
export function hollowElevation(seed: number, x: number, y: number): number {
  const { w, h } = PLANE_SIZE[1];
  const wx = x + (fbm(x + 91, y, seed + 141, 2, 1 / 260) - 0.5) * 200;
  const wy = y + (fbm(x, y + 57, seed + 142, 2, 1 / 260) - 0.5) * 200;
  const halls = fbm(wx, wy, seed + 101, 5, 1 / 170);
  const gallery = 1 - Math.abs(fbm(x, y, seed + 103, 3, 1 / 210) * 2 - 1);
  let base = (halls - 0.5) * 2.4 + Math.max(0, gallery - 0.84) * 5;
  const edge = Math.min(x, y, w - x, h - y);
  base -= 0.9 * (1 - smooth(10, 110, edge));
  if (base <= 0) return base;
  const inland = smooth(0.02, 0.25, base);
  // The hot deeps: ridges of magma where the floor rises toward the furnaces.
  const r = 1 - Math.abs(fbm(x, y, seed + 105, 2, 1 / 230) * 2 - 1);
  const deeps = Math.pow(r, 6) * smooth(0.45, 0.65, fbm(x, y, seed + 106, 2, 1 / 400)) * inland;
  const swell = (fbm(x, y, seed + 109, 3, 1 / 70) - 0.45) * 0.14 * inland;
  return 0.02 + Math.min(base, 0.25) * 0.4 + swell + deeps * 0.8 + (fbm(x, y, seed + 113, 2, 1 / 18) - 0.5) * 0.05 * inland;
}

/** The Aether: islands of meteoric stone adrift in the luminiferous sea. Above 0 is land. */
export function aetherElevation(seed: number, x: number, y: number): number {
  const { w, h } = PLANE_SIZE[2];
  const wx = x + (fbm(x + 31, y, seed + 241, 2, 1 / 200) - 0.5) * 160;
  const wy = y + (fbm(x, y + 77, seed + 242, 2, 1 / 200) - 0.5) * 160;
  const n = fbm(wx, wy, seed + 201, 5, 1 / 150);
  let base = (n - 0.56) * 2.6;
  const edge = Math.min(x, y, w - x, h - y);
  base -= 0.8 * (1 - smooth(20, 120, edge));
  if (base <= 0) return base;
  const inland = smooth(0.02, 0.2, base);
  const r = 1 - Math.abs(fbm(x, y, seed + 205, 2, 1 / 160) * 2 - 1);
  const spires = Math.pow(r, 7) * inland;
  return 0.02 + Math.min(base, 0.3) * 0.5 + spires * 0.7 + (fbm(x, y, seed + 209, 2, 1 / 20) - 0.5) * 0.06 * inland;
}

/** Elevation on any plane. */
export function planeElevation(seed: number, plane: EPlane, x: number, y: number): number {
  return plane === 1 ? hollowElevation(seed, x, y) : plane === 2 ? aetherElevation(seed, x, y) : elevationAt(seed, x, y);
}

/** Moisture at a point, 0 … 1. */
export function moistureAt(seed: number, x: number, y: number): number {
  return fbm(x, y, seed + 20, 4, 1 / 230);
}

/** Where the land runs on: −1 on the far coasts … +1 at the mainland edge (the Surface only). */
export function mainlandU(seed: number, x: number, y: number): number {
  const a = mainlandAngle(seed);
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  return ((x - MAP_W / 2) * dx + (y - MAP_H / 2) * dy) / (0.5 * (Math.abs(MAP_W * dx) + Math.abs(MAP_H * dy)));
}

export interface Geography {
  seed: number;
  plane: EPlane;
  /** Size of the plane's map (without the sea margin). */
  w: number;
  h: number;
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

const cache = new Map<string, Geography>();

function quantile(vals: number[], q: number): number {
  if (!vals.length) return 0;
  const s = [...vals].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
}

/** The sampled fields of one plane of an Empire map (cached). */
export function geography(seed: number, plane: EPlane = 0): Geography {
  const key = `${seed}:${plane}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const step = GEO_STEP;
  const { w, h } = PLANE_SIZE[plane];
  const x0 = -MAP_MARGIN;
  const y0 = -MAP_MARGIN;
  const gw = Math.round((w + 2 * MAP_MARGIN) / step) + 1;
  const gh = Math.round((h + 2 * MAP_MARGIN) / step) + 1;
  const n = gw * gh;
  const elev = new Float32Array(n);
  const moist = new Float32Array(n);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const x = x0 + i * step;
    const y = y0 + j * step;
    elev[j * gw + i] = planeElevation(seed, plane, x, y);
    moist[j * gw + i] = moistureAt(seed + plane * 1000, x, y);
  }
  // Land components: the continent and islands large enough for provinces
  // (1), and islets too small for any (2).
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
  const isletMax = (plane === 2 ? ISLAND_MIN * 0.4 : ISLAND_MIN) / (step * step);
  for (let s = 0; s < n; s++) {
    if (comp[s] < 0) continue;
    land[s] = sizes[comp[s]] <= isletMax ? 2 : 1;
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
  for (let s = 0; s < n; s += 5) if (land[s] === 1) {
    le.push(elev[s]);
    lm.push(moist[s]);
  }
  const g: Geography = {
    seed, plane, w, h, x0, y0, step, gw, gh, elev, moist, land, shore,
    hillsAt: quantile(le, 0.74),
    mountainsAt: quantile(le, 0.9),
    peaksAt: quantile(le, 0.985),
    forestAt: quantile(lm, 0.6),
    swampAt: quantile(lm, 0.9),
    plainsAt: quantile(lm, 0.3),
  };
  if (cache.size > 9) cache.delete(cache.keys().next().value!);
  cache.set(key, g);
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

/** Terrain at a map point. On the Surface the north is cold and the south dry. */
export function terrainAt(g: Geography, x: number, y: number): TerrainId {
  const e = sample(g, g.elev, x, y);
  const m = sample(g, g.moist, x, y);
  if (g.plane === 1) {
    if (e >= g.mountainsAt) return 'magma';
    if (fbm(x, y, g.seed + 111, 2, 1 / 90) > 0.69) return 'crystal';
    if (m >= g.forestAt) return 'fungal';
    return 'cavern';
  }
  if (g.plane === 2) {
    if (e >= g.mountainsAt) return 'shardspire';
    if (m >= g.forestAt) return 'aethergrove';
    if (m < g.plainsAt) return 'cloudmoor';
    return 'starglass';
  }
  const lat = y / g.h;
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
  /** Grid cells along its course. */
  cells: number[];
  /** Named rivers (the longest) — e.g. "the Vell"; '' for the rest. */
  name: string;
}

/** Flow above which a watercourse counts as a river. */
export function riverThreshold(g: Geography): number {
  let landCells = 0;
  for (let c = 0; c < g.land.length; c += 4) if (g.land[c] === 1) landCells += 4;
  return Math.max(120, landCells / 90);
}

const RIVER_NAMES = ['Vell', 'Sarre', 'Ilm', 'Dannow', 'Kessel', 'Liss', 'Thane', 'Morrow', 'Ombre', 'Grise', 'Weir', 'Aske', 'Tamar', 'Oust', 'Vistel', 'Drau', 'Lethe', 'Mosk', 'Ysel', 'Brenn'];
const DEEP_RIVER_NAMES = ['Alph', 'Styx', 'Acheron', 'Cocytus', 'Phlegethon', 'Nergal', 'Ereb', 'Tartessus'];
const DEEP_RANGE_NAMES = ['the Burning Deep', 'the Cinder Wastes', 'the Furnace', 'the Slag Fields', 'the Smoking Halls', 'the Forge of Vulcan'];
const AETHER_RANGE_NAMES = ['the Cyclopean Spires', 'the Monoliths', 'the Shardcrown', 'the Pillars of Night', 'the Teeth of the Sky'];
const RANGE_NAMES = ['the Greywall', 'the Iron Teeth', 'the Hollow Hills', 'the Wyrmspine', 'the Karst', 'the Saltpeaks', 'the Wolf Fells', 'the Black Tors', 'the Crown of Thorns', 'the Witch Mountains', 'the Long Barrow', 'the Hag’s Back'];

/** The larger watercourses, source first; tributaries end where they join. */
export function rivers(g: Geography): River[] {
  if (g.plane === 2) return [];
  const { down, acc } = drainage(g);
  const { gw, land } = g;
  const T = riverThreshold(g);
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
    out.push({ pts, flow, cells: path, name: '' });
  }
  // The longest are named.
  const names = shuffle(makeRng(g.seed ^ 0x2f17), [...(g.plane === 1 ? DEEP_RIVER_NAMES : RIVER_NAMES)]);
  [...out].sort((a, b) => b.cells.length - a.cells.length).slice(0, 9).forEach((r, i) => (r.name = `the ${names[i % names.length]}`));
  return out;
}

const riverCache = new WeakMap<Geography, River[]>();
const greatCache = new WeakMap<Geography, Uint8Array>();
/** Cells on or within `reach` cells of a great (named) river. */
export function nearGreatRiver(g: Geography): Uint8Array {
  let m = greatCache.get(g);
  if (m) return m;
  m = new Uint8Array(g.elev.length);
  const reach = 3;
  for (const r of riversOf(g)) if (r.name) for (const c of r.cells) {
    const ci = c % g.gw;
    const cj = (c - ci) / g.gw;
    for (let dj = -reach; dj <= reach; dj++) for (let di = -reach; di <= reach; di++) {
      const i = ci + di;
      const j = cj + dj;
      if (i >= 0 && j >= 0 && i < g.gw && j < g.gh) m[j * g.gw + i] = 1;
    }
  }
  greatCache.set(g, m);
  return m;
}

/** Rivers of a continent, cached. */
export function riversOf(g: Geography): River[] {
  let r = riverCache.get(g);
  if (!r) riverCache.set(g, (r = rivers(g)));
  return r;
}

export interface Range {
  name: string;
  x: number;
  y: number;
  /** Direction of the range's long axis, radians. */
  angle: number;
  /** Half-length along the axis, map units. */
  length: number;
  cells: number[];
}

const rangeCache = new WeakMap<Geography, Range[]>();
/** The great mountain ranges, named. */
export function ranges(g: Geography): Range[] {
  const hit = rangeCache.get(g);
  if (hit) return hit;
  const { gw, gh, elev, land } = g;
  const seen = new Uint8Array(elev.length);
  const comps: number[][] = [];
  const floor = g.hillsAt * 0.5 + g.mountainsAt * 0.5;
  for (let s0 = 0; s0 < elev.length; s0++) {
    if (seen[s0] || land[s0] !== 1 || elev[s0] < g.mountainsAt) continue;
    const comp: number[] = [];
    const q = [s0];
    seen[s0] = 1;
    while (q.length) {
      const c = q.pop()!;
      comp.push(c);
      const ci = c % gw;
      const cj = (c - ci) / gw;
      for (const d of [ci > 0 ? c - 1 : -1, ci < gw - 1 ? c + 1 : -1, cj > 0 ? c - gw : -1, cj < gh - 1 ? c + gw : -1]) {
        if (d >= 0 && !seen[d] && land[d] === 1 && elev[d] >= floor) {
          seen[d] = 1;
          q.push(d);
        }
      }
    }
    if (comp.length * g.step * g.step >= (g.plane === 0 ? 3000 : 1600)) comps.push(comp);
  }
  comps.sort((a, b) => b.length - a.length);
  const names = shuffle(makeRng(g.seed ^ 0x6a1d), [...(g.plane === 1 ? DEEP_RANGE_NAMES : g.plane === 2 ? AETHER_RANGE_NAMES : RANGE_NAMES)]);
  const out = comps.slice(0, 7).map((cells, i): Range => {
    let sx = 0;
    let sy = 0;
    for (const c of cells) {
      sx += c % gw;
      sy += Math.floor(c / gw);
    }
    const mx = sx / cells.length;
    const my = sy / cells.length;
    let xx = 0;
    let yy = 0;
    let xy = 0;
    for (const c of cells) {
      const dx = (c % gw) - mx;
      const dy = Math.floor(c / gw) - my;
      xx += dx * dx;
      yy += dy * dy;
      xy += dx * dy;
    }
    let angle = 0.5 * Math.atan2(2 * xy, xx - yy);
    if (angle > Math.PI / 2) angle -= Math.PI;
    if (angle < -Math.PI / 2) angle += Math.PI;
    const ev = (xx + yy) / 2 + Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy);
    return { name: names[i % names.length], x: g.x0 + mx * g.step, y: g.y0 + my * g.step, angle, length: Math.sqrt(ev / cells.length) * 2 * g.step, cells };
  });
  rangeCache.set(g, out);
  return out;
}

// ───────────────────────── provinces ─────────────────────────

/**
 * Province lands, grown outward from each seat over the country: crossing a
 * river or climbing into the mountains costs dear, so borders come to rest
 * along rivers and crests, as real ones do. Returns the province of every
 * land cell (−1 for land no seat can reach, and for the sea).
 */
export function provinceRegions(g: Geography, seats: [number, number][]): Int32Array {
  const { gw, gh, land, elev } = g;
  const n = gw * gh;
  const { acc } = drainage(g);
  const T = riverThreshold(g);
  // 1: a stream; 2: one of the great named rivers, which nearly always make a border.
  const river = new Uint8Array(n);
  for (let c = 0; c < n; c++) if (land[c] === 1 && acc[c] >= T) river[c] = 1;
  for (const r of riversOf(g)) if (r.name) for (const c of r.cells) if (land[c] === 1) river[c] = 2;
  const dist = new Float64Array(n).fill(Infinity);
  const owner = new Int32Array(n).fill(-1);
  // A binary heap of (cost, cell).
  const hk: number[] = [];
  const hc: number[] = [];
  const push = (k: number, c: number) => {
    let i = hk.length;
    hk.push(k);
    hc.push(c);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (hk[p] <= k) break;
      hk[i] = hk[p];
      hc[i] = hc[p];
      i = p;
    }
    hk[i] = k;
    hc[i] = c;
  };
  const pop = (): number => {
    const top = hc[0];
    const lk = hk.pop()!;
    const lc = hc.pop()!;
    if (hk.length) {
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        if (l >= hk.length) break;
        const r = l + 1;
        const m = r < hk.length && hk[r] < hk[l] ? r : l;
        if (hk[m] >= lk) break;
        hk[i] = hk[m];
        hc[i] = hc[m];
        i = m;
      }
      hk[i] = lk;
      hc[i] = lc;
    }
    return top;
  };
  seats.forEach(([x, y], i) => {
    const c = cellAt(g, x, y);
    dist[c] = 0;
    owner[c] = i;
    push(0, c);
  });
  const span = Math.max(0.01, g.peaksAt - g.hillsAt);
  // Rough country: borders wander as old ones do, rather than run straight.
  const rough = new Float32Array(n);
  for (let c = 0; c < n; c++) if (land[c] === 1) rough[c] = 0.55 + 0.9 * fbm(g.x0 + (c % gw) * g.step, g.y0 + Math.floor(c / gw) * g.step, g.seed + 71, 3, 1 / 45);
  const DIRS = [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-1, -1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [1, 1, Math.SQRT2]];
  while (hk.length) {
    const d0 = hk[0];
    const c = pop();
    if (d0 > dist[c]) continue;
    const ci = c % gw;
    const cj = (c - ci) / gw;
    for (const [di, dj, len] of DIRS) {
      const ni = ci + di;
      const nj = cj + dj;
      if (ni < 0 || nj < 0 || ni >= gw || nj >= gh) continue;
      const nb = nj * gw + ni;
      if (land[nb] !== 1) continue;
      // No slipping diagonally between two cells of water, or across a river.
      if (len > 1) {
        const p1 = cj * gw + ni;
        const p2 = nj * gw + ci;
        if (land[p1] !== 1 || land[p2] !== 1 || river[p1] || river[p2]) continue;
      }
      const high = Math.min(1.5, Math.max(0, (elev[nb] - g.hillsAt) / span));
      const climb = Math.max(0, elev[nb] - elev[c]) * 40;
      const ford = river[nb] === 2 ? (river[c] === 2 ? 4 : 400) : river[nb] === 1 ? (river[c] ? 3 : 25) : 0;
      const cost = len * (rough[nb] + high * 5) + climb + ford;
      const nd = d0 + cost;
      if (nd < dist[nb]) {
        dist[nb] = nd;
        owner[nb] = owner[c];
        push(nd, nb);
      }
    }
  }
  return owner;
}

/**
 * The outline of each province (its largest piece), reaching a little out to
 * sea so that the coast, drawn separately, trims it exactly.
 */
export function regionOutlines(g: Geography, owner: Int32Array, count: number): [number, number][][] {
  const { gw, gh, land } = g;
  // Reach out over the shallows.
  let ext = owner;
  for (let k = 0; k < 4; k++) {
    const next = ext.slice();
    for (let c = 0; c < ext.length; c++) {
      if (ext[c] >= 0 || land[c] === 1) continue;
      const ci = c % gw;
      const cj = (c - ci) / gw;
      for (const nb of [ci > 0 ? c - 1 : -1, ci < gw - 1 ? c + 1 : -1, cj > 0 ? c - gw : -1, cj < gh - 1 ? c + gw : -1]) {
        if (nb >= 0 && ext[nb] >= 0) {
          next[c] = ext[nb];
          break;
        }
      }
    }
    ext = next;
  }
  const box = Array.from({ length: count }, () => [Infinity, Infinity, -Infinity, -Infinity]);
  for (let c = 0; c < ext.length; c++) {
    const r = ext[c];
    if (r < 0) continue;
    const i = c % gw;
    const j = (c - i) / gw;
    const b = box[r];
    if (i < b[0]) b[0] = i;
    if (j < b[1]) b[1] = j;
    if (i > b[2]) b[2] = i;
    if (j > b[3]) b[3] = j;
  }
  return box.map(([i0, j0, i1, j1], r) => {
    if (!isFinite(i0)) return [];
    const w = i1 - i0 + 3;
    const h = j1 - j0 + 3;
    const vals = new Array<number>(w * h).fill(0);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const gi = i0 - 1 + i;
      const gj = j0 - 1 + j;
      if (gi >= 0 && gj >= 0 && gi < gw && gj < gh && ext[gj * gw + gi] === r) vals[j * w + i] = 1;
    }
    const mp = contours().size([w, h]).thresholds([0.5])(vals)[0].coordinates as number[][][][];
    let best: number[][] = [];
    let bestA = -1;
    for (const poly of mp) {
      const a = Math.abs(ringArea(poly[0]));
      if (a > bestA) {
        bestA = a;
        best = poly[0];
      }
    }
    const ring = best.map(([x, y]): [number, number] => [g.x0 + (i0 - 1 + x - 0.5) * g.step, g.y0 + (j0 - 1 + y - 0.5) * g.step]);
    // A closed ring: simplify the two halves either side of its farthest point.
    let k = 0;
    let far = -1;
    for (let i = 1; i < ring.length; i++) {
      const d = (ring[i][0] - ring[0][0]) ** 2 + (ring[i][1] - ring[0][1]) ** 2;
      if (d > far) {
        far = d;
        k = i;
      }
    }
    const simple = [...simplify(ring.slice(0, k + 1), 0.8), ...simplify(ring.slice(k), 0.8).slice(1)];
    return simple.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10] as [number, number]);
  });
}

function ringArea(ring: number[][]): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  return a / 2;
}

/** Douglas–Peucker. */
export function simplify(pts: [number, number][], tol: number): [number, number][] {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a];
    const [bx, by] = pts[b];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    let md = 0;
    let mi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / len;
      if (d > md) {
        md = d;
        mi = i;
      }
    }
    if (md > tol && mi > 0) {
      keep[mi] = 1;
      stack.push([a, mi], [mi, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

export interface BorderLine {
  a: number;
  b: number;
  pts: [number, number][];
}

/** Every stretch of border between two provinces' lands, as smoothed lines. */
export function borderLines(g: Geography, owner: Int32Array): BorderLine[] {
  const { gw, gh } = g;
  // Segments on the corner lattice: corner (i, j) lies below and right of cell (i, j).
  const W1 = gw + 1;
  const segs: { a: number; b: number; v0: number; v1: number }[] = [];
  const corner = (i: number, j: number) => (j + 1) * W1 + (i + 1);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const c = j * gw + i;
    const o = owner[c];
    if (o < 0) continue;
    if (i < gw - 1) {
      const r = owner[c + 1];
      if (r >= 0 && r !== o) segs.push({ a: Math.min(o, r), b: Math.max(o, r), v0: corner(i, j - 1), v1: corner(i, j) });
    }
    if (j < gh - 1) {
      const d = owner[c + gw];
      if (d >= 0 && d !== o) segs.push({ a: Math.min(o, d), b: Math.max(o, d), v0: corner(i - 1, j), v1: corner(i, j) });
    }
  }
  const groups = new Map<number, typeof segs>();
  for (const sg of segs) {
    const k = sg.a * 4096 + sg.b;
    let arr = groups.get(k);
    if (!arr) groups.set(k, (arr = []));
    arr.push(sg);
  }
  const at = (v: number): [number, number] => {
    const i = (v % W1) - 1;
    const j = Math.floor(v / W1) - 1;
    return [g.x0 + (i + 0.5) * g.step, g.y0 + (j + 0.5) * g.step];
  };
  const out: BorderLine[] = [];
  for (const arr of groups.values()) {
    const byV = new Map<number, number[]>();
    arr.forEach((sg, idx) => {
      for (const v of [sg.v0, sg.v1]) {
        let l = byV.get(v);
        if (!l) byV.set(v, (l = []));
        l.push(idx);
      }
    });
    const used = new Uint8Array(arr.length);
    const walk = (start: number) => {
      const vs = [start];
      let v = start;
      for (;;) {
        const next = (byV.get(v) ?? []).find((idx) => !used[idx]);
        if (next == null) break;
        used[next] = 1;
        v = arr[next].v0 === v ? arr[next].v1 : arr[next].v0;
        vs.push(v);
      }
      return vs;
    };
    const starts = [...byV.entries()].filter(([, l]) => l.length !== 2).map(([v]) => v);
    for (const v of [...starts, ...byV.keys()]) {
      while ((byV.get(v) ?? []).some((idx) => !used[idx])) {
        const vs = walk(v);
        if (vs.length < 2) break;
        let pts = vs.map(at);
        for (let r = 0; r < 3; r++) pts = chaikin(pts);
        out.push({ a: arr[0].a, b: arr[0].b, pts: pts.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10] as [number, number]) });
      }
    }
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
