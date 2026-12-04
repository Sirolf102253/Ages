/**
 * The Empire map drawn as a period atlas: a painted relief of the continent
 * (hill-shading, forests, snow on the peaks, the cold north and the dry
 * south) clipped by a crisp coastline, engraved water-lines along the shore,
 * rivers, a graticule, sea names, a cartouche, a compass rose and a
 * graduated border. Politics go on top: realms are washed and edged in
 * their colour like a hand-coloured map, provinces divided by dotted lines.
 */
import { contours } from 'd3-contour';
import { LAKE_DEPTH, borderLines, drainage, fbm, geography, provinceRegions, ranges, riversOf, sheetOf, type BorderLine, type EPlane, type Geography } from '../core/empireMap';
import { hash2 } from '../core/rng';
import { NEUTRAL_POWER, atWar, type EmpireState, type Province } from '../core/empire';
import { RACES } from '../core/data/races';

const SVGNS = 'http://www.w3.org/2000/svg';
export function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

export { sheetOf };

const INK = '#2b2116';
const PAPER = '#e9dcbc';

/** How each world is drawn: the Surface as an atlas, the Hollow Earth as a cave survey, the Aether as a star chart. */
interface PlaneStyle {
  ink: string;
  water: string;
  waterOpacity: number;
  graticule: boolean;
  relief: string;
  river: string;
  lakeFill: string;
  lakeStroke: string;
  shadow: { fill: string; opacity: number; dx: number; dy: number };
  frame: string;
  border: string;
  road: string;
  lane: string;
  peak: 'mountain' | 'spire' | null;
  cartA: string;
}

const STYLE: Record<EPlane, PlaneStyle> = {
  0: { ink: INK, water: '#2e4a50', waterOpacity: 1, graticule: true, relief: '#5a4630', river: '#3c6370', lakeFill: '#8eaaa4', lakeStroke: '#3c6370', shadow: { fill: '#1d2a2c', opacity: 0.35, dx: 1.6, dy: 2 }, frame: INK, border: INK, road: '#6a4626', lane: '#1f3a44', peak: 'mountain', cartA: 'A New Map of' },
  1: { ink: '#0c0806', water: '#0a0605', waterOpacity: 1.5, graticule: false, relief: '#1a0f08', river: '#3a8a96', lakeFill: '#14303a', lakeStroke: '#3a8a96', shadow: { fill: '#000000', opacity: 0.65, dx: 1.5, dy: 2 }, frame: '#8a7558', border: '#ead9b0', road: '#d8b880', lane: '#d8b880', peak: null, cartA: 'A Survey of the Deeps beneath' },
  2: { ink: '#1c1834', water: '#9ad8e8', waterOpacity: 0.5, graticule: false, relief: '#2a2444', river: '#6ab8d0', lakeFill: '#dceeff', lakeStroke: '#8ac8e8', shadow: { fill: '#030210', opacity: 0.6, dx: 5, dy: 13 }, frame: '#8a86b0', border: '#1c1834', road: '#4a4070', lane: '#bfe8f4', peak: 'spire', cartA: 'A Chart of the Aether above' },
};

interface AtlasArt {
  land: string;
  sea: string;
  coast: string;
  waterLines: { d: string; o: number }[];
  relief: { d: string; o: number }[];
  rivers: { d: string; w: number }[];
  lakes: string;
  riverNames: { d: string; name: string }[];
  rangeNames: { x: number; y: number; angle: number; name: string; size: number }[];
  seaNames: { x: number; y: number; text: string; size: number }[];
  peaks: { x: number; y: number; s: number }[];
  corners: { x: number; y: number }[];
}

const SEA_NAMES = [
  'The Grey Sea', 'Mare Tenebrarum', 'The Leaden Deep', 'Gulf of Lanterns', 'The Sunless Sound', 'Bight of Sorrows', 'The Brass Ocean',
  'Mare Vaporum', 'The Narrow Seas', 'The Drowned Reach',
];

const AETHER_SEAS = ['The Luminiferous Deep', 'The Starward Gulf', 'Mare Aetherium', 'The Silent Reach', 'The Comet Road', 'The Shoals of Night'];

const artCache = new Map<string, AtlasArt>();

/** Has this plane's art been painted yet? */
export function atlasPainted(seed: number, plane: EPlane): boolean {
  return artCache.has(`${seed}:${plane}`);
}

/** The unchanging art of one world of an Empire map (cached). */
export function atlasArt(seed: number, plane: EPlane = 0): AtlasArt {
  const key = `${seed}:${plane}`;
  const hit = artCache.get(key);
  if (hit) return hit;
  const g = geography(seed, plane);
  const W = g.w;
  const H = g.h;
  const [land, sea] = paint(g);
  const toMap = (rings: number[][][][]) => rings.map((poly) => poly.map((ring) => ring.map(([cx, cy]) => [g.x0 + (cx - 0.5) * g.step, g.y0 + (cy - 0.5) * g.step])));
  const pathOf = (mp: number[][][][]) => mp.map((poly) => poly.map((ring) => 'M' + ring.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L') + 'Z').join('')).join('');
  const contour = contours().size([g.gw, g.gh]);
  const coast = pathOf(toMap(contour.thresholds([0])(Array.from(g.elev))[0].coordinates as number[][][][]));
  const shoreVals = Array.from(g.shore);
  const waterLines = [3, 7, 12, 19, 28].map((t, i) => ({
    d: pathOf(toMap(contour.thresholds([t])(shoreVals)[0].coordinates as number[][][][])),
    o: 0.5 - i * 0.08,
  }));
  const relief = [g.hillsAt, (g.hillsAt + g.mountainsAt) / 2, g.mountainsAt, g.peaksAt].map((t, i) => ({
    d: pathOf(toMap(contour.thresholds([t])(Array.from(g.elev))[0].coordinates as number[][][][])),
    o: 0.16 + i * 0.03,
  }));
  const rv: { d: string; w: number }[] = [];
  const riverNames: AtlasArt['riverNames'] = [];
  for (const r of riversOf(g)) {
    // Named along the middle of its course, reading left to right.
    if (r.name && r.pts.length > 20) {
      let mid = r.pts.slice(Math.floor(r.pts.length * 0.3), Math.ceil(r.pts.length * 0.7));
      let len = 0;
      for (let i = 1; i < mid.length; i++) len += Math.hypot(mid[i][0] - mid[i - 1][0], mid[i][1] - mid[i - 1][1]);
      if (mid[0][0] > mid[mid.length - 1][0]) mid = [...mid].reverse();
      if (len > r.name.length * 6) riverNames.push({ d: 'M' + mid.map(([x, y]) => `${x.toFixed(1)},${(y - 2.5).toFixed(1)}`).join('L'), name: r.name.replace(/^the /, '') });
    }
    // Wider downstream: draw it in reaches of rising width.
    const n = r.pts.length;
    const reach = 6;
    for (let a = 0; a < n - 1; a += reach) {
      const b = Math.min(n - 1, a + reach);
      const w = Math.min(2.6, 0.45 + Math.sqrt(r.flow[a] / 400) * 0.55);
      rv.push({ d: 'M' + r.pts.slice(a, b + 1).map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L'), w });
    }
  }
  // Peaks drawn as little hachured mountains on the high summits.
  const peaks: AtlasArt['peaks'] = [];
  const top: { x: number; y: number; e: number }[] = [];
  for (let j = 2; j < g.gh - 2; j += 2) for (let i = 2; i < g.gw - 2; i += 2) {
    const c = j * g.gw + i;
    const e = g.elev[c];
    if (g.land[c] !== 1 || e < g.mountainsAt) continue;
    top.push({ x: g.x0 + i * g.step, y: g.y0 + j * g.step, e });
  }
  top.sort((a, b) => b.e - a.e);
  for (const t of top) {
    const s = 0.8 + Math.min(0.7, ((t.e - g.mountainsAt) / Math.max(0.01, g.peaksAt - g.mountainsAt)) * 0.5);
    if (peaks.some((p) => Math.abs(p.x - t.x) < 11 * (p.s + s) && Math.abs(p.y - t.y) < 7 * (p.s + s))) continue;
    if (hash2(t.x, t.y, seed) < 0.3) continue;
    peaks.push({ x: t.x, y: t.y, s });
  }
  // Lakes where the land holds water.
  const { lake } = drainage(g);
  const lakes = pathOf(toMap((contour.thresholds([LAKE_DEPTH])(Array.from(lake))[0].coordinates as number[][][][]).filter((poly) => ringArea(poly[0]) * g.step * g.step > 140)));
  // The great ranges, lettered along their length.
  const rangeNames = ranges(g).filter((r) => r.length > 30).map((r) => {
    let deg = (r.angle * 180) / Math.PI;
    deg = Math.max(-55, Math.min(55, deg));
    return { x: r.x, y: r.y, angle: deg, name: r.name.replace(/^the /, 'The ').toUpperCase(), size: Math.min(13, 8 + r.length / 25) };
  });
  // Corners for the cartouche and the compass, by how much sea they hold.
  const corners = [
    { x: 6, y: 8 }, { x: W - 6, y: 8 }, { x: 6, y: H - 8 }, { x: W - 6, y: H - 8 },
  ].map((c) => {
    let wet = 0;
    for (let dy = 0; dy < 90; dy += 6) for (let dx = 0; dx < 200; dx += 6) {
      const x = c.x < W / 2 ? c.x + dx : c.x - dx;
      const y = c.y < H / 2 ? c.y + dy : c.y - dy;
      const i = Math.round((x - g.x0) / g.step);
      const j = Math.round((y - g.y0) / g.step);
      if (!g.land[j * g.gw + i]) wet++;
    }
    return { ...c, wet };
  }).sort((a, b) => b.wet - a.wet);
  // Sea names in the widest water, away from each other.
  const cand: { x: number; y: number; d: number }[] = [];
  for (let j = 0; j < g.gh; j += 4) for (let i = 0; i < g.gw; i += 4) {
    const x = g.x0 + i * g.step;
    const y = g.y0 + j * g.step;
    if (x < 70 || x > W - 70 || y < 20 || y > H - 20) continue;
    if (corners.slice(0, 2).some((k) => Math.abs(x - k.x) < 230 && Math.abs(y - k.y) < 110)) continue;
    cand.push({ x, y, d: g.shore[j * g.gw + i] });
  }
  cand.sort((a, b) => b.d - a.d);
  const seaNames: AtlasArt['seaNames'] = [];
  const seaList = plane === 0 ? SEA_NAMES : plane === 2 ? AETHER_SEAS : [];
  for (const c of cand) {
    if (!seaList.length || c.d < 16 || seaNames.length >= 3) break;
    if (seaNames.some((s) => Math.hypot(s.x - c.x, s.y - c.y) < 260)) continue;
    seaNames.push({ x: c.x, y: c.y + 3, text: seaList[(seed + seaNames.length * 3) % seaList.length], size: Math.min(15, 9 + c.d / 6) });
  }
  const art: AtlasArt = { land, sea, coast, waterLines, relief, rivers: rv, lakes, riverNames, rangeNames, seaNames, peaks, corners };
  if (artCache.size > 6) artCache.delete(artCache.keys().next().value!);
  artCache.set(key, art);
  return art;
}

type RGB = [number, number, number];
const C = (h: number): RGB => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const DRY = C(0xcbb98a);
const MEADOW = C(0xa9ab76);
const WOOD = C(0x6f7d4f);
const MARSH = C(0x7f8a6e);
const HILL = C(0xb39468);
const ROCK = C(0x8d8170);
const SNOW = C(0xefe9da);
const TUNDRA = C(0xb4b5a3);
const SAND = C(0xd8bd88);
const SHALLOW = C(0x9fb4a6);
const DEEP = C(0x56717a);

function bil(f: Float32Array, k: number, gw: number, tx: number, ty: number): number {
  const a = f[k] + (f[k + 1] - f[k]) * tx;
  const b = f[k + gw] + (f[k + gw + 1] - f[k + gw]) * tx;
  return a + (b - a) * ty;
}

/** Area of a ring in grid cells². */
function ringArea(ring: number[][]): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  return Math.abs(a / 2);
}

function sm(e0: number, e1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
function mixTo(c: RGB, d: RGB, t: number) {
  if (t <= 0) return;
  c[0] += (d[0] - c[0]) * t;
  c[1] += (d[1] - c[1]) * t;
  c[2] += (d[2] - c[2]) * t;
}

/** Paint the land and the sea as two images (data URLs). */
function paint(g: Geography): [string, string] {
  const SHEET = sheetOf(g.plane);
  const K = 1.35;
  const W = Math.round(SHEET.w * K);
  const H = Math.round(SHEET.h * K);
  // Hill-shading on the grid: light from the north-west.
  const shade = new Float32Array(g.gw * g.gh);
  const L = [-0.55, -0.55, 0.63];
  const Z = 52;
  for (let j = 1; j < g.gh - 1; j++) for (let i = 1; i < g.gw - 1; i++) {
    const s = j * g.gw + i;
    const nx = (-(g.elev[s + 1] - g.elev[s - 1]) / (2 * g.step)) * Z;
    const ny = (-(g.elev[s + g.gw] - g.elev[s - g.gw]) / (2 * g.step)) * Z;
    const len = Math.hypot(nx, ny, 1);
    shade[s] = (nx * L[0] + ny * L[1] + L[2]) / len - L[2];
  }
  // Mottling of the paper and the ground, on the grid.
  const mottleF = new Float32Array(g.gw * g.gh);
  for (let j = 0; j < g.gh; j++) for (let i = 0; i < g.gw; i++) mottleF[j * g.gw + i] = fbm(g.x0 + i * g.step, g.y0 + j * g.step, g.seed + 61, 2, 1 / 9) - 0.5;
  const landC = document.createElement('canvas');
  const seaC = document.createElement('canvas');
  landC.width = seaC.width = W;
  landC.height = seaC.height = H;
  const lctx = landC.getContext('2d')!;
  const sctx = seaC.getContext('2d')!;
  const li = lctx.createImageData(W, H);
  const si = sctx.createImageData(W, H);
  const ld = li.data;
  const sd = si.data;
  const c: RGB = [0, 0, 0];
  const s: RGB = [0, 0, 0];
  for (let py = 0; py < H; py++) {
    const y = SHEET.y + py / K;
    const fy = Math.min(g.gh - 1.001, Math.max(0, (y - g.y0) / g.step));
    const j = Math.floor(fy);
    const ty = fy - j;
    const lat = y / g.h;
    for (let px = 0; px < W; px++) {
      const x = SHEET.x + px / K;
      const fx = Math.min(g.gw - 1.001, Math.max(0, (x - g.x0) / g.step));
      const i = Math.floor(fx);
      const tx = fx - i;
      const k = j * g.gw + i;
      const gw = g.gw;
      const e = bil(g.elev, k, gw, tx, ty);
      const m = bil(g.moist, k, gw, tx, ty);
      const sh = bil(shade, k, gw, tx, ty);
      const grain = hash2(px, py, 17) - 0.5;
      const mottle = bil(mottleF, k, gw, tx, ty);
      const o = (py * W + px) * 4;
      if (g.plane !== 0) {
        paintOther(g, c, s, x, y, px, py, e, m, sh, grain, mottle, bil(g.shore, k, gw, tx, ty), SHEET);
        ld[o] = Math.max(0, Math.min(255, c[0]));
        ld[o + 1] = Math.max(0, Math.min(255, c[1]));
        ld[o + 2] = Math.max(0, Math.min(255, c[2]));
        ld[o + 3] = 255;
        sd[o] = Math.max(0, Math.min(255, s[0]));
        sd[o + 1] = Math.max(0, Math.min(255, s[1]));
        sd[o + 2] = Math.max(0, Math.min(255, s[2]));
        sd[o + 3] = 255;
        continue;
      }
      // ── land
      c[0] = DRY[0];
      c[1] = DRY[1];
      c[2] = DRY[2];
      mixTo(c, MEADOW, sm(g.plainsAt - 0.06, g.forestAt, m));
      const wood = sm(g.forestAt - 0.03, g.forestAt + 0.05, m);
      mixTo(c, WOOD, wood * 0.9);
      mixTo(c, MARSH, sm(g.swampAt - 0.02, g.swampAt + 0.05, m) * (1 - sm(g.hillsAt * 0.5, g.hillsAt * 0.8, e)));
      mixTo(c, TUNDRA, sm(0.2, 0.06, lat) * 0.85);
      mixTo(c, SAND, sm(0.8, 0.94, lat) * (1 - wood) * 0.9);
      mixTo(c, HILL, sm(g.hillsAt * 0.85, g.hillsAt * 1.08, e) * 0.75);
      mixTo(c, ROCK, sm(g.mountainsAt * 0.95, g.mountainsAt * 1.12, e));
      mixTo(c, SNOW, Math.min(1, sm(g.peaksAt, g.peaksAt + 0.08, e) * 0.75 + sm(0.1, 0.0, lat) * sm(g.hillsAt * 0.9, g.hillsAt * 1.1, e)));
      // Trees as stipple.
      if (wood > 0.2) {
        const t = hash2(Math.floor(x * 1.1), Math.floor(y * 1.1), 5);
        if (t > 0.72) mixTo(c, [52, 64, 40], wood * 0.55);
      }
      const lit = 1 + sh * 1.15 + mottle * 0.07 + grain * 0.06;
      ld[o] = Math.max(0, Math.min(255, c[0] * lit));
      ld[o + 1] = Math.max(0, Math.min(255, c[1] * lit));
      ld[o + 2] = Math.max(0, Math.min(255, c[2] * lit * 0.97));
      ld[o + 3] = 255;
      // ── sea
      const depth = sm(0, 70, bil(g.shore, k, gw, tx, ty));
      s[0] = SHALLOW[0];
      s[1] = SHALLOW[1];
      s[2] = SHALLOW[2];
      mixTo(s, DEEP, depth);
      const edge = Math.min(x - SHEET.x, y - SHEET.y, SHEET.x + SHEET.w - x, SHEET.y + SHEET.h - y);
      const vig = 0.86 + 0.14 * sm(0, 90, edge);
      const sl = vig * (1 + mottle * 0.05 + grain * 0.05);
      sd[o] = s[0] * sl;
      sd[o + 1] = s[1] * sl;
      sd[o + 2] = s[2] * sl;
      sd[o + 3] = 255;
    }
  }
  lctx.putImageData(li, 0, 0);
  sctx.putImageData(si, 0, 0);
  return [landC.toDataURL('image/jpeg', 0.9), seaC.toDataURL('image/jpeg', 0.9)];
}

const CAVE = C(0x6e5e4c);
const SPORE = C(0x5e4878);
const VRIL = C(0x4a7290);
const LAVA = C(0x8a3a1c);
const EMBER = C(0xffa040);
const ROCKWALL = C(0x2a221d);
const GLASS = C(0x9c9eb4);
const CORAL = C(0x4a8c88);
const NEBMOOR = C(0xbab4ca);
const SPIRE = C(0x5c5874);
const VOID_DEEP = C(0x141232);
const VOID_NEAR = C(0x3a4478);

/** One pixel of the Hollow Earth or the Aether (land into c, the surround into s). */
function paintOther(g: Geography, c: RGB, s: RGB, x: number, y: number, px: number, py: number, e: number, m: number, sh: number, grain: number, mottle: number, shore: number, SHEET: { x: number; y: number; w: number; h: number }) {
  const cx = x - g.w / 2;
  const cy = y - g.h / 2;
  const fromMid = Math.hypot(cx / g.w, cy / g.h) * 2;
  if (g.plane === 1) {
    // Cavern floor, spore-forests, vril crystal and the hot deeps, lit by the Smoky God.
    c[0] = CAVE[0];
    c[1] = CAVE[1];
    c[2] = CAVE[2];
    const spore = sm(g.forestAt - 0.03, g.forestAt + 0.05, m);
    mixTo(c, SPORE, spore * 0.6);
    const cr = sm(0.66, 0.71, fbm(x, y, g.seed + 111, 2, 1 / 90));
    mixTo(c, VRIL, cr * 0.55);
    const lava = sm(g.mountainsAt * 0.92, g.mountainsAt * 1.08, e);
    mixTo(c, LAVA, lava);
    if (spore > 0.3 && hash2(Math.floor(x * 0.9), Math.floor(y * 0.9), 7) > 0.965) mixTo(c, [190, 140, 240], spore * 0.45);
    if (cr > 0.3 && hash2(Math.floor(x * 1.1), Math.floor(y * 1.1), 9) > 0.955) mixTo(c, [170, 230, 250], cr * 0.5);
    const sun = 0.62 + 0.5 * (1 - Math.min(1, fromMid));
    const lit = sun * (1 + sh * 1.1 + mottle * 0.1 + grain * 0.08);
    c[0] *= lit;
    c[1] *= lit;
    c[2] *= lit;
    // Molten cores glow through the shading.
    const core = sm(g.mountainsAt * 1.05, g.peaksAt, e);
    if (core > 0) mixTo(c, EMBER, core * (0.45 + 0.35 * (mottle + 0.5)));
    // An old survey's muted inks.
    const grey = (c[0] + c[1] + c[2]) / 3;
    mixTo(c, [grey, grey * 0.95, grey * 0.88], 0.22);
    // The living rock: strata, darker away from the caves.
    const strata = Math.sin((y + fbm(x, y, g.seed + 131, 2, 1 / 60) * 60) * 0.32) * 0.07;
    const wall = 1 - 0.35 * sm(0, 40, shore);
    const r = (0.85 + strata + mottle * 0.18 + grain * 0.1) * wall;
    s[0] = ROCKWALL[0] * r;
    s[1] = ROCKWALL[1] * r;
    s[2] = ROCKWALL[2] * r;
    return;
  }
  // The Aether: islands of meteoric glass, coral and nebula-moor, adrift among the stars.
  c[0] = GLASS[0];
  c[1] = GLASS[1];
  c[2] = GLASS[2];
  mixTo(c, NEBMOOR, sm(g.plainsAt + 0.03, g.plainsAt - 0.06, m) * 0.9);
  const reef = sm(g.forestAt - 0.03, g.forestAt + 0.05, m);
  mixTo(c, CORAL, reef * 0.9);
  mixTo(c, SPIRE, sm(g.mountainsAt * 0.92, g.mountainsAt * 1.1, e));
  if (hash2(px, py, 21) > 0.985) mixTo(c, [235, 240, 255], 0.6);
  if (reef > 0.3 && hash2(Math.floor(x * 1.2), Math.floor(y * 1.2), 23) > 0.86) mixTo(c, [150, 255, 230], reef * 0.5);
  const lit = 1 + sh * 1.2 + mottle * 0.08 + grain * 0.05;
  c[0] *= lit;
  c[1] *= lit;
  c[2] *= lit;
  // The open aether: deep indigo, nebulae, and stars.
  s[0] = VOID_DEEP[0];
  s[1] = VOID_DEEP[1];
  s[2] = VOID_DEEP[2];
  mixTo(s, VOID_NEAR, (1 - sm(0, 60, shore)) * 0.6);
  const n1 = fbm(x, y, g.seed + 251, 3, 1 / 170);
  const n2 = fbm(x, y, g.seed + 252, 3, 1 / 140);
  mixTo(s, [96, 40, 120], sm(0.55, 0.75, n1) * 0.55);
  mixTo(s, [30, 96, 120], sm(0.55, 0.75, n2) * 0.5);
  const star = hash2(px, py, 31);
  if (star > 0.996) mixTo(s, [240, 240, 255], 0.5 + (star - 0.996) * 120);
  else if (star > 0.991) mixTo(s, [180, 190, 230], 0.35);
  const edge = Math.min(x - SHEET.x, y - SHEET.y, SHEET.x + SHEET.w - x, SHEET.y + SHEET.h - y);
  const vig = 0.8 + 0.2 * sm(0, 90, edge);
  s[0] *= vig;
  s[1] *= vig;
  s[2] *= vig;
}

// ───────────────────────── the sheet ─────────────────────────

/** The unchanging layers of one world under the politics. */
export function atlasBase(seed: number, title: string, plane: EPlane = 0, only?: 'raster'): SVGGElement {
  const art = atlasArt(seed, plane);
  const st = STYLE[plane];
  const SHEET = sheetOf(plane);
  const { w: MW, h: MH } = { w: SHEET.w + 2 * SHEET.x, h: SHEET.h + 2 * SHEET.y };
  const g = svgEl('g', { class: 'atlas-base', 'pointer-events': 'none' });
  const defs = svgEl('defs');
  defs.innerHTML = `<clipPath id="atlas-land-${plane}"><path d="${art.coast}" clip-rule="evenodd"/></clipPath>`;
  g.appendChild(defs);
  const img = (href: string, clip?: string) => {
    const el = svgEl('image', { href, x: SHEET.x, y: SHEET.y, width: SHEET.w, height: SHEET.h, preserveAspectRatio: 'none' });
    if (clip) el.setAttribute('clip-path', clip);
    return el;
  };
  g.appendChild(img(art.sea));
  // Water-lines along the shore: engraved on the Surface, the rock-walls of a cave survey below, aether-currents above.
  for (const w of art.waterLines) g.appendChild(svgEl('path', { d: w.d, fill: 'none', stroke: st.water, 'stroke-width': plane === 1 ? 0.8 : 0.55, opacity: Math.min(1, w.o * st.waterOpacity) }));
  // Graticule over the sea.
  const grat: string[] = [];
  if (st.graticule) {
    for (let x = 125; x < MW; x += 125) grat.push(`M${x},${SHEET.y}Q${x + (x - MW / 2) * 0.04},${MH / 2} ${x},${SHEET.y + SHEET.h}`);
    for (let y = 80; y < MH; y += 120) grat.push(`M${SHEET.x},${y}Q${MW / 2},${y - 14} ${SHEET.x + SHEET.w},${y}`);
    g.appendChild(svgEl('path', { d: grat.join(''), fill: 'none', stroke: '#2e4a50', 'stroke-width': 0.5, opacity: 0.35 }));
  }
  // The coast's shadow (the islands of the Aether cast theirs far below them), then the land itself.
  g.appendChild(svgEl('path', { d: art.coast, fill: st.shadow.fill, opacity: st.shadow.opacity, transform: `translate(${st.shadow.dx},${st.shadow.dy})`, 'fill-rule': 'evenodd' }));
  g.appendChild(img(art.land, `url(#atlas-land-${plane})`));
  const relief = svgEl('g', { 'clip-path': `url(#atlas-land-${plane})` });
  for (const r of art.relief) relief.appendChild(svgEl('path', { d: r.d, fill: 'none', stroke: st.relief, 'stroke-width': 0.5, opacity: r.o }));
  if (grat.length) relief.appendChild(svgEl('path', { d: grat.join(''), fill: 'none', stroke: '#4a3a28', 'stroke-width': 0.45, opacity: 0.18 }));
  g.appendChild(relief);
  for (const r of art.rivers) g.appendChild(svgEl('path', { d: r.d, fill: 'none', stroke: st.river, 'stroke-width': r.w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0.9 }));
  g.appendChild(svgEl('path', { d: art.lakes, fill: st.lakeFill, stroke: st.lakeStroke, 'stroke-width': 0.7, 'fill-rule': 'evenodd' }));
  // Hachured peaks, sorted back to front.
  const pk = svgEl('g', { opacity: 0.8 });
  const lit: string[] = [];
  const dark: string[] = [];
  const line: string[] = [];
  for (const p of st.peak ? [...art.peaks].sort((a, b) => a.y - b.y) : []) {
    const w = (st.peak === 'spire' ? 2.6 : 7) * p.s;
    const hgt = (st.peak === 'spire' ? 11 : 7.5) * p.s;
    const x = p.x.toFixed(1);
    const y = p.y.toFixed(1);
    lit.push(`M${p.x - w},${y}L${x},${(p.y - hgt).toFixed(1)}L${(p.x + w * 0.1).toFixed(1)},${y}Z`);
    dark.push(`M${(p.x + w * 0.1).toFixed(1)},${y}L${x},${(p.y - hgt).toFixed(1)}L${(p.x + w).toFixed(1)},${y}Z`);
    line.push(`M${(p.x - w).toFixed(1)},${y}L${x},${(p.y - hgt).toFixed(1)}L${(p.x + w).toFixed(1)},${y}`);
    for (let k = 1; k <= 3; k++) {
      const t = k / 4;
      line.push(`M${(p.x + w * 0.08 * t * 4).toFixed(1)},${(p.y - hgt * (1 - t) * 0.95).toFixed(1)}l${(w * 0.35).toFixed(1)},${(hgt * 0.22).toFixed(1)}`);
    }
  }
  pk.appendChild(svgEl('path', { d: lit.join(''), fill: st.peak === 'spire' ? '#c8c4e0' : '#d9ccb0' }));
  pk.appendChild(svgEl('path', { d: dark.join(''), fill: st.peak === 'spire' ? '#3c3858' : '#7a6a55' }));
  pk.appendChild(svgEl('path', { d: line.join(''), fill: 'none', stroke: st.ink, 'stroke-width': 0.6, 'stroke-linejoin': 'round' }));
  g.appendChild(pk);
  g.appendChild(svgEl('path', { d: art.coast, fill: 'none', stroke: st.ink, 'stroke-width': plane === 1 ? 1.6 : 1.1, 'fill-rule': 'evenodd', opacity: 0.85 }));
  if (only === 'raster') return g;
  g.appendChild(atlasOverlay(art, plane, title, defs, `${seed}`));
  return g;
}

/** What a baked world carries for each of its sheets: the coast (to clip by) and the lettering. */
export type BakedArt = Pick<AtlasArt, 'coast' | 'riverNames' | 'rangeNames' | 'seaNames' | 'corners'>;

/** A sheet from a baked world: the painted image, with the lettering, cartouche and compass drawn on top. */
export function atlasBaked(href: string, art: BakedArt, title: string, plane: EPlane): SVGGElement {
  const SHEET = sheetOf(plane);
  const g = svgEl('g', { class: 'atlas-base', 'pointer-events': 'none' });
  const defs = svgEl('defs');
  defs.innerHTML = `<clipPath id="atlas-land-${plane}"><path d="${art.coast}" clip-rule="evenodd"/></clipPath>`;
  g.appendChild(defs);
  g.appendChild(svgEl('image', { href, x: SHEET.x, y: SHEET.y, width: SHEET.w, height: SHEET.h, preserveAspectRatio: 'none' }));
  g.appendChild(atlasOverlay(art, plane, title, defs, 'baked'));
  return g;
}

/** River, range and sea names, the cartouche, the compass and the neat-line. */
function atlasOverlay(art: BakedArt, plane: EPlane, title: string, defs: SVGDefsElement, key: string): SVGGElement {
  const st = STYLE[plane];
  const SHEET = sheetOf(plane);
  const { w: MW, h: MH } = { w: SHEET.w + 2 * SHEET.x, h: SHEET.h + 2 * SHEET.y };
  const g = svgEl('g');
  // River and mountain names.
  art.riverNames.forEach((r, i) => {
    const id = `atlas-river-${key}-${plane}-${i}`;
    defs.appendChild(svgEl('path', { id, d: r.d }));
    const t = svgEl('text', { class: 'atlas-river' });
    const tp = svgEl('textPath', { href: `#${id}`, startOffset: '50%', 'text-anchor': 'middle' });
    tp.textContent = r.name;
    t.appendChild(tp);
    g.appendChild(t);
  });
  for (const r of art.rangeNames) {
    const t = svgEl('text', { x: 0, y: 0, class: 'atlas-range', 'font-size': r.size, 'text-anchor': 'middle', transform: `translate(${r.x.toFixed(1)},${r.y.toFixed(1)}) rotate(${r.angle.toFixed(1)})` });
    t.textContent = r.name;
    g.appendChild(t);
  }
  for (const sname of art.seaNames) {
    const t = svgEl('text', { x: sname.x, y: sname.y, class: 'atlas-sea', 'font-size': sname.size, 'text-anchor': 'middle' });
    t.textContent = sname.text;
    g.appendChild(t);
  }
  g.appendChild(cartouche(art.corners[0], st.cartA, title, MW, MH));
  g.appendChild(compass(art.corners[1], MW, MH, plane === 0 ? INK : '#e8dcc0'));
  g.appendChild(frame(SHEET, st.frame));
  return g;
}

function cartouche(at: { x: number; y: number }, heading: string, title: string, MW: number, MH: number): SVGGElement {
  const w = 190;
  const h = 62;
  const x = at.x < MW / 2 ? at.x + 4 : at.x - 4 - w;
  const y = at.y < MH / 2 ? at.y + 4 : at.y - 4 - h;
  const g = svgEl('g', { transform: `translate(${x},${y})` });
  g.appendChild(svgEl('rect', { x: 0, y: 0, width: w, height: h, fill: PAPER, stroke: INK, 'stroke-width': 1.2, opacity: 0.94 }));
  g.appendChild(svgEl('rect', { x: 3, y: 3, width: w - 6, height: h - 6, fill: 'none', stroke: INK, 'stroke-width': 0.5 }));
  const t1 = svgEl('text', { x: w / 2, y: 19, class: 'atlas-cart-a', 'text-anchor': 'middle' });
  t1.textContent = heading;
  const t2 = svgEl('text', { x: w / 2, y: 37, class: 'atlas-cart-b', 'text-anchor': 'middle' });
  t2.textContent = title;
  // Scale bar in leagues.
  const sb = svgEl('g', { transform: `translate(${w / 2 - 50},46)` });
  for (let k = 0; k < 4; k++) sb.appendChild(svgEl('rect', { x: k * 25, y: 0, width: 25, height: 3, fill: k % 2 ? PAPER : INK, stroke: INK, 'stroke-width': 0.5 }));
  const lab = svgEl('text', { x: 50, y: 11.5, class: 'atlas-scale', 'text-anchor': 'middle' });
  lab.textContent = '0 · · · 100 Leagues';
  sb.appendChild(lab);
  g.appendChild(sb);
  g.append(t1, t2);
  return g;
}

function compass(at: { x: number; y: number }, MW: number, MH: number, INK: string): SVGGElement {
  const r = 26;
  const cx = at.x < MW / 2 ? at.x + r + 10 : at.x - r - 10;
  const cy = at.y < MH / 2 ? at.y + r + 14 : at.y - r - 10;
  const g = svgEl('g', { transform: `translate(${cx},${cy})`, opacity: 0.85 });
  g.appendChild(svgEl('circle', { r, fill: 'none', stroke: INK, 'stroke-width': 0.7 }));
  g.appendChild(svgEl('circle', { r: r - 3, fill: 'none', stroke: INK, 'stroke-width': 0.4 }));
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const long = k % 2 === 0;
    const R = long ? r + 6 : r - 6;
    const wdt = long ? 5 : 3.5;
    const tip = [Math.sin(a) * R, -Math.cos(a) * R];
    const l = [Math.sin(a - Math.PI / 2) * wdt, -Math.cos(a - Math.PI / 2) * wdt];
    const rr = [Math.sin(a + Math.PI / 2) * wdt, -Math.cos(a + Math.PI / 2) * wdt];
    g.appendChild(svgEl('path', { d: `M0,0L${l[0]},${l[1]}L${tip[0]},${tip[1]}Z`, fill: INK }));
    g.appendChild(svgEl('path', { d: `M0,0L${rr[0]},${rr[1]}L${tip[0]},${tip[1]}Z`, fill: PAPER, stroke: INK, 'stroke-width': 0.4 }));
  }
  const n = svgEl('text', { x: 0, y: -r - 9, class: 'atlas-compass', 'text-anchor': 'middle', style: `fill:${INK}` });
  n.textContent = 'N';
  g.appendChild(n);
  return g;
}

/** A graduated neat-line round the sheet. */
function frame(sheet: { x: number; y: number; w: number; h: number }, INK: string): SVGGElement {
  const g = svgEl('g');
  const { x, y, w, h } = sheet;
  g.appendChild(svgEl('rect', { x: x + 1, y: y + 1, width: w - 2, height: h - 2, fill: 'none', stroke: INK, 'stroke-width': 2 }));
  g.appendChild(svgEl('rect', { x: x + 6, y: y + 6, width: w - 12, height: h - 12, fill: 'none', stroke: INK, 'stroke-width': 0.6 }));
  const bars: string[] = [];
  const seg = 20;
  for (let k = 0; x + 6 + (k + 1) * seg <= x + w - 6; k += 2) bars.push(`M${x + 6 + k * seg},${y + 3.5}h${seg}M${x + 6 + k * seg},${y + h - 3.5}h${seg}`);
  for (let k = 0; y + 6 + (k + 1) * seg <= y + h - 6; k += 2) bars.push(`M${x + 3.5},${y + 6 + k * seg}v${seg}M${x + w - 3.5},${y + 6 + k * seg}v${seg}`);
  g.appendChild(svgEl('path', { d: bars.join(''), stroke: INK, 'stroke-width': 3.5, fill: 'none' }));
  return g;
}

// ───────────────────────── politics ─────────────────────────

const bordersCache = new Map<string, BorderLine[]>();

/** The borders between one world's provinces, by province id (worked out from the land). */
export function computeBorders(seed: number, plane: EPlane, provinces: Province[]): BorderLine[] {
  const g = geography(seed, plane);
  const here = provinces.filter((p) => p.plane === plane);
  return borderLines(g, provinceRegions(g, here.map((p) => [p.x, p.y]))).map((l) => ({ ...l, a: here[l.a].id, b: here[l.b].id }));
}

const coastCache = new Map<string, string>();

/** Hand over a baked world's borders and coastline, so they are never worked out in play. */
export function primeBorders(seed: number, plane: EPlane, provinceCount: number, lines: BorderLine[], coast?: string): void {
  bordersCache.set(`${seed}:${plane}:${provinceCount}`, lines);
  if (coast) coastCache.set(`${seed}:${plane}`, coast);
}

function bordersOf(es: EmpireState, plane: EPlane): BorderLine[] {
  const key = `${es.seed}:${plane}:${es.provinces.length}`;
  let lines = bordersCache.get(key);
  if (!lines) {
    lines = computeBorders(es.seed, plane, es.provinces);
    if (bordersCache.size > 8) bordersCache.delete(bordersCache.keys().next().value!);
    bordersCache.set(key, lines);
  }
  return lines;
}

const line = (pts: [number, number][]) => 'M' + pts.map(([x, y]) => `${x},${y}`).join('L');

const REALM: Record<string, string> = {
  albion: 'ALBION', electorate: 'THE ELECTORATE', tsardom: 'THE TSARDOM', agartha: 'AGARTHA', khem: 'KHEM', wisdom: 'THE STARRY WISDOM',
  brine: 'THE BRINE COURT', undermere: 'UNDERMERE', sidereal: 'THE SIDEREAL COMPANY',
  republic: 'THE REPUBLIC', morlock: 'THE DEEP ENGINE', mars: 'THE MARTIAN VANGUARD', dragon: 'THE DRAGON THRONE',
};

const hexCol = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/**
 * Realm colours, province borders and realm names in one world. `political` paints the realms
 * in flat colour (the map mode of a grand-strategy game); `owners` overrides who holds what (to
 * show the map as it stood earlier in the season).
 */
export function atlasPolitics(es: EmpireState, plane: EPlane = 0, political = false, owners?: number[], fronts = true): SVGGElement {
  const art = { coast: coastCache.get(`${es.seed}:${plane}`) ?? atlasArt(es.seed, plane).coast };
  const st = STYLE[plane];
  const SHEET = sheetOf(plane);
  const INK = st.border;
  const g = svgEl('g', { 'clip-path': `url(#atlas-land-${plane})`, 'pointer-events': 'none' });
  const defs = svgEl('defs');
  g.appendChild(defs);
  const edges = bordersOf(es, plane);
  const owner = (id: number) => owners?.[id] ?? es.provinces[id].owner;
  const here = es.provinces.filter((p) => p.plane === plane);
  if (political) {
    // The independents' lands, greyed, so the realms stand out against them.
    const free = here.filter((p) => owner(p.id) === NEUTRAL_POWER);
    if (free.length) g.appendChild(svgEl('path', { d: free.map((p) => 'M' + p.poly.map((pt) => pt.join(',')).join('L') + 'Z').join(''), fill: '#d8ceb4', opacity: 0.42 }));
  }
  for (const pw of es.powers) {
    const mine = here.filter((p) => owner(p.id) === pw.id);
    if (!mine.length) continue;
    const clip = svgEl('clipPath', { id: `realm-${plane}-${pw.id}` });
    for (const p of mine) clip.appendChild(svgEl('polygon', { points: p.poly.map((pt) => pt.join(',')).join(' ') }));
    defs.appendChild(clip);
    const col = hexCol(pw.color);
    const realm = svgEl('g', { 'clip-path': `url(#realm-${plane}-${pw.id})` });
    realm.appendChild(svgEl('rect', { x: SHEET.x, y: SHEET.y, width: SHEET.w, height: SHEET.h, fill: col, opacity: political ? 0.58 : 0.24 }));
    const rim = edges.filter((e) => (owner(e.a) === pw.id) !== (owner(e.b) === pw.id)).map((e) => line(e.pts)).join('');
    realm.appendChild(svgEl('path', { d: rim + art.coast, fill: 'none', stroke: col, 'stroke-width': political ? 12 : 9, opacity: political ? 0.85 : 0.55, 'stroke-linejoin': 'round' }));
    g.appendChild(realm);
  }
  // Province borders: dotted within a realm, dash-dot between realms.
  const inner: string[] = [];
  const outer: string[] = [];
  for (const e of edges) (owner(e.a) === owner(e.b) ? inner : outer).push(line(e.pts));
  g.appendChild(svgEl('path', { d: inner.join(''), fill: 'none', stroke: INK, 'stroke-width': 0.8, 'stroke-dasharray': '1.2 2.2', opacity: 0.75, 'stroke-linecap': 'round' }));
  g.appendChild(svgEl('path', { d: outer.join(''), fill: 'none', stroke: INK, 'stroke-width': 1.5, 'stroke-dasharray': '7 2.5 1.5 2.5', opacity: 0.85 }));
  // The fronts: borders between two realms at war, hatched in red.
  if (fronts) {
    const war: string[] = [];
    for (const e of edges) {
      const a = owner(e.a);
      const b = owner(e.b);
      if (a !== b && a >= 0 && b >= 0 && atWar(es, a, b)) war.push(line(e.pts));
    }
    if (war.length) {
      const d = war.join('');
      // A red-and-ink dashed line, as on the war maps in the papers.
      g.appendChild(svgEl('path', { d, fill: 'none', stroke: '#1e0a06', 'stroke-width': 5.6, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
      g.appendChild(svgEl('path', { d, fill: 'none', stroke: '#ee4a2c', 'stroke-width': 3, 'stroke-dasharray': '6 3.5', 'stroke-linejoin': 'round' }));
    }
  }
  // Roads between neighbouring towns; railways where both ends have a depot.
  const roads: string[] = [];
  const rails: string[] = [];
  const lanePairs = new Set((es.lanes ?? []).map(([a, b]) => `${Math.min(a, b)}:${Math.max(a, b)}`));
  for (const p of here) for (const nb of p.neighbors) {
    if (nb < p.id) continue;
    const q = es.provinces[nb];
    if (q.plane !== plane || lanePairs.has(`${p.id}:${nb}`)) continue;
    const mx = (p.x + q.x) / 2;
    const my = (p.y + q.y) / 2;
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const bend = (hash2(p.id, nb, es.seed) - 0.5) * 0.3 * len;
    const cx = mx - ((q.y - p.y) / len) * bend;
    const cy = my + ((q.x - p.x) / len) * bend;
    const d = `M${p.x},${p.y}Q${cx.toFixed(1)},${cy.toFixed(1)} ${q.x},${q.y}`;
    (p.buildings.includes('railway') && q.buildings.includes('railway') ? rails : roads).push(d);
  }
  g.appendChild(svgEl('path', { d: roads.join(''), fill: 'none', stroke: st.road, 'stroke-width': 0.8, opacity: 0.55, 'stroke-dasharray': '4 1.5' }));
  if (rails.length) {
    g.appendChild(svgEl('path', { d: rails.join(''), fill: 'none', stroke: INK, 'stroke-width': 2.4 }));
    g.appendChild(svgEl('path', { d: rails.join(''), fill: 'none', stroke: PAPER, 'stroke-width': 1.2, 'stroke-dasharray': '4 4' }));
  }
  // Realm names across their lands.
  const names = svgEl('g', { 'clip-path': 'none' });
  for (const pw of es.powers) {
    const mine = here.filter((p) => owner(p.id) === pw.id);
    if (mine.length < (political ? 3 : 6)) continue;
    const cx = mine.reduce((s, p) => s + p.x, 0) / mine.length;
    const cy = mine.reduce((s, p) => s + p.y, 0) / mine.length;
    // Between the towns rather than on top of one.
    const cands = [{ x: cx, y: cy }];
    for (const p of mine) for (const nb of p.neighbors) {
      const q = es.provinces[nb];
      if (owner(q.id) === pw.id && nb > p.id) cands.push({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
    }
    let at = cands[0];
    let best = -Infinity;
    for (const c of cands) {
      const clear = Math.min(...here.map((t) => Math.hypot((t.x - c.x) * 0.6, t.y + 7 - c.y)));
      const score = clear - Math.hypot(c.x - cx, c.y - cy) * 0.12;
      if (score > best) {
        best = score;
        at = c;
      }
    }
    const t = svgEl('text', { x: at.x, y: at.y + 6, class: `atlas-realm${political ? ' pol' : ''}`, 'text-anchor': 'middle', fill: hexCol(darken(pw.color)) });
    t.textContent = REALM[pw.race] ?? RACES[pw.race].name.toUpperCase();
    names.appendChild(t);
  }
  g.appendChild(names);
  // Packet-boat lanes across the water.
  const wrap = svgEl('g', { 'pointer-events': 'none' });
  const lanes: string[] = [];
  for (const [a, b] of es.lanes ?? []) {
    const p = es.provinces[a];
    const q = es.provinces[b];
    if (p.plane !== plane) continue;
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const bend = 0.18 * len;
    const cx = (p.x + q.x) / 2 - ((q.y - p.y) / len) * bend;
    const cy = (p.y + q.y) / 2 + ((q.x - p.x) / len) * bend;
    lanes.push(`M${p.x},${p.y}Q${cx.toFixed(1)},${cy.toFixed(1)} ${q.x},${q.y}`);
  }
  if (lanes.length) wrap.appendChild(svgEl('path', { d: lanes.join(''), fill: 'none', stroke: st.lane, 'stroke-width': 1.1, 'stroke-dasharray': '5 4', opacity: 0.75 }));
  wrap.appendChild(g);
  return wrap;
}

function darken(c: number): number {
  const r = ((c >> 16) & 255) * 0.55;
  const gg = ((c >> 8) & 255) * 0.55;
  const b = (c & 255) * 0.55;
  return (Math.round(r) << 16) | (Math.round(gg) << 8) | Math.round(b);
}

/** A star fort, a town, or a capital, in the atlas' manner. */
export function townMark(p: Province, ownerColor: string | null): SVGGElement {
  const g = svgEl('g', { transform: `translate(${p.x},${p.y})` });
  if (p.capital) {
    g.appendChild(svgEl('circle', { r: 7.5, fill: PAPER, stroke: INK, 'stroke-width': 1.3 }));
    g.appendChild(svgEl('path', { d: 'M0,-5.6l1.6,3.4 3.7,.5 -2.7,2.6 .7,3.7 -3.3,-1.8 -3.3,1.8 .7,-3.7 -2.7,-2.6 3.7,-.5z', fill: ownerColor ?? INK, stroke: INK, 'stroke-width': 0.6 }));
  } else if (p.buildings.includes('fort') || p.buildings.includes('bastion')) {
    // Bastioned trace: a five-pointed star fort.
    const pts: string[] = [];
    const R = p.buildings.includes('bastion') ? 7 : 5.8;
    for (let k = 0; k < 10; k++) {
      const a = (k * Math.PI) / 5 - Math.PI / 2;
      const r = k % 2 ? R * 0.58 : R;
      pts.push(`${(Math.cos(a) * r).toFixed(2)},${(Math.sin(a) * r).toFixed(2)}`);
    }
    g.appendChild(svgEl('polygon', { points: pts.join(' '), fill: ownerColor ?? '#8a7a62', stroke: INK, 'stroke-width': 1 }));
    g.appendChild(svgEl('circle', { r: 1.6, fill: INK }));
  } else {
    g.appendChild(svgEl('circle', { r: 3.4, fill: ownerColor ?? PAPER, stroke: INK, 'stroke-width': 1.1 }));
    g.appendChild(svgEl('circle', { r: 1, fill: INK }));
  }
  return g;
}


/** A small engraved symbol for a province's site, drawn above its town. */
export function siteMark(p: Province): SVGGElement | null {
  if (!p.site) return null;
  const spent = p.siteDone && p.site !== 'company';
  const g = svgEl('g', { transform: `translate(${p.x},${p.y - (p.capital ? 18 : 14)}) scale(1.3)`, opacity: spent ? 0.45 : 1 });
  const ink = { stroke: INK, 'stroke-width': 0.8, 'stroke-linejoin': 'round' };
  if (p.site === 'ruins') {
    // Broken columns under a fallen lintel.
    g.appendChild(svgEl('path', { d: 'M-5,3V-3M-2,3V-5M2,3V-1.5M5,3V-4M-6.5,3H6.5M-6,-3.6L-0.8,-5.6', fill: 'none', ...ink, 'stroke-width': 1.3 }));
  } else if (p.site === 'shrine') {
    // A standing stone with a cross.
    g.appendChild(svgEl('path', { d: 'M-3,4L-2.4,-3.5Q0,-6 2.4,-3.5L3,4Z', fill: '#d9ccb0', ...ink }));
    g.appendChild(svgEl('path', { d: 'M0,-3V2M-1.8,-1H1.8', fill: 'none', ...ink }));
  } else if (p.site === 'company') {
    // A tent with a pennant.
    g.appendChild(svgEl('path', { d: 'M-5.5,4L0,-3L5.5,4Z', fill: '#d9ccb0', ...ink }));
    g.appendChild(svgEl('path', { d: 'M0,-3V-7L3.5,-6L0,-5', fill: '#a83a2a', ...ink, 'stroke-width': 0.6 }));
    g.appendChild(svgEl('path', { d: 'M0,4V0.5', fill: 'none', ...ink }));
  } else if (p.site === 'academy') {
    // A pediment on columns.
    g.appendChild(svgEl('path', { d: 'M-5.5,-1.5L0,-5.5L5.5,-1.5Z', fill: '#d9ccb0', ...ink }));
    g.appendChild(svgEl('path', { d: 'M-4,-1V3.5M-1.3,-1V3.5M1.3,-1V3.5M4,-1V3.5M-5.5,4H5.5', fill: 'none', ...ink }));
  }
  return g;
}

/** A ruler in the field: a small portrait pennant in their colour. */
export function rulerPin(x: number, y: number, color: string, portrait: string): SVGGElement {
  const g = svgEl('g', { transform: `translate(${x + 7},${y - 34})`, class: 'hero-pin' });
  g.appendChild(svgEl('path', { d: 'M0 25 L-5 33', stroke: INK, 'stroke-width': 1.4 }));
  g.appendChild(svgEl('rect', { x: -1.2, y: -1.2, width: 19.4, height: 25.4, rx: 1.5, fill: color, stroke: INK, 'stroke-width': 1 }));
  if (portrait) g.appendChild(svgEl('image', { href: portrait, x: 0, y: 0, width: 17, height: 23, preserveAspectRatio: 'xMidYMid slice' }));
  g.appendChild(svgEl('path', { d: 'M-1,-1 L18,-1 L18,4 L-1,4Z', fill: color, opacity: 0.85 }));
  return g;
}

/** A red wax seal marking a commission. */
export function commissionSeal(p: Province): SVGGElement {
  const g = svgEl('g', { transform: `translate(${p.x - 12},${p.y - 14})` });
  g.appendChild(svgEl('circle', { r: 5.5, fill: '#9a2018', stroke: '#5a0e08', 'stroke-width': 0.8 }));
  const t = svgEl('text', { y: 2.6, 'text-anchor': 'middle', class: 'atlas-seal' });
  t.textContent = '!';
  g.appendChild(t);
  return g;
}

/** A Rift: a swirl in the colours of the world it opens on; click it to look through. */
export function riftMark(p: Province, to: EPlane): SVGGElement {
  const col = to === 1 ? '#e0703a' : to === 2 ? '#9a8aff' : '#7ad0a0';
  const g = svgEl('g', { transform: `translate(${p.x + 15},${p.y + 3}) scale(1.35)`, class: 'atlas-rift' });
  g.appendChild(svgEl('circle', { r: 8, fill: col, opacity: 0.28 }));
  g.appendChild(svgEl('circle', { r: 8, fill: 'none', stroke: col, 'stroke-width': 0.6, opacity: 0.8 }));
  g.appendChild(svgEl('path', { d: 'M0,0 m-5,0 a5,5 0 1,1 5,5 a3.4,3.4 0 1,1 -3.4,-3.4 a1.8,1.8 0 1,1 1.8,1.8', fill: 'none', stroke: col, 'stroke-width': 1.6, 'stroke-linecap': 'round' }));
  g.appendChild(svgEl('circle', { r: 6.5, fill: 'transparent' }));
  return g;
}
