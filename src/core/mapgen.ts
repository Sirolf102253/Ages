/**
 * New game creation: three-world generation, start positions, Rifts,
 * sites, neutral cities and guardians.
 */
import { Grid } from './hex';
import { Noise2D } from './noise';
import { makeRng, pick, rand, randInt, shuffle, type RngState } from './rng';
import { PLANE_IDS, TERRAIN, type PlaneId, type TerrainId } from './data/terrain';
import { RACES, RACE_IDS, type RaceId } from './data/races';
import { STARTING_SPELL, THREADS, THREAD_INFO, type Thread } from './data/spells';
import { UNITS, raceUnits, settlerFor } from './data/units';
import { createCity } from './cities';
import { armyAt, createArmy, createUnit, gridOf, unitMaxHp } from './state';
import type { GameState, PlaneState, Player, Seam, Site, SiteKind } from './types';
import { MAX_STACK, NEUTRAL, TIDE_INTERVAL } from './types';
import { updateAllVision } from './vision';
import { STATE_VERSION } from './migrate';
import { placeKeystones } from './greatwork';
import { playerCastingSkill } from './economy';
import { DEFAULT_REPUTATION, initDiplomacy } from './diplomacy';
import { heroForUnit } from './heroGen';
import { nationColors } from './colors';
import { activeMods } from './mods';
import { TEMPERAMENT, factionHas } from './data/factions';
import { ALL_RULES, applySetup, startCampaignState, type ChapterRules, type Objective, type SetupOp } from './campaign';
import type { HeroData } from './heroes';

export interface PlayerSetup {
  name: string;
  race: RaceId;
  isAI: boolean;
  color: number;
  threads: Partial<Record<Thread, number>>;
  /** The Luminary's character (designed by the player, or from the Hall of Heroes); generated if absent. */
  hero?: HeroData;
  /** Veterans who follow the hero from the last campaign chapter. */
  retinue?: { def: string; xp: number }[];
  /** The Luminary brings only the retinue: no regiments of the line beside it. */
  retinueOnly?: boolean;
  /** The capital's name (one of the faction's own if absent). */
  capitalName?: string;
}

export interface NewGameOptions {
  seed: number;
  /** Every Power starts in this world (each in its own if absent). */
  plane?: PlaneId;
  /** Lean the starting world's land toward this terrain (an Empire province's own country). */
  biome?: TerrainId;
  /** Flood this share of the Hollow Earth with the Lightless Sea (a little, as it falls out, if absent). */
  lightlessSea?: number;
  /** Seasons after Spring 1899 the game opens on. */
  dateOffset?: number;
  /** The lie of the land on the Surface (continents if absent). */
  landform?: Landform;
  width?: number;
  height?: number;
  difficulty?: 0 | 1 | 2;
  players: PlayerSetup[];
  /** A campaign chapter: its rules, opening adjustments and objectives. */
  chapter?: {
    campaign: string;
    chapter: string;
    rules: ChapterRules;
    setup: SetupOp[];
    objectives: Objective[];
    deadline?: number;
    title?: string;
  };
}

export { PLAYER_COLORS } from './colors';

function smoothstep(a: number, b: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function edgeFalloff(grid: Grid, i: number, margin = 0.12) {
  const nx = (grid.col(i) + 0.5) / grid.width;
  const ny = (grid.row(i) + 0.5) / grid.height;
  const d = Math.min(nx, 1 - nx, (ny) * 1.3, (1 - ny) * 1.3);
  return smoothstep(0, margin, d);
}

function noiseCoord(grid: Grid, i: number, scale: number) {
  const c = grid.center(i);
  return { x: (c.x / grid.worldWidth()) * scale, y: (c.z / grid.worldWidth()) * scale };
}

function percentile(values: number[], p: number): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.max(0, Math.min(s.length - 1, Math.floor(p * s.length)))];
}

/** Connected components of tiles matching `pred`. */
export function components(grid: Grid, pred: (i: number) => boolean): number[][] {
  const seen = new Uint8Array(grid.size);
  const out: number[][] = [];
  for (let i = 0; i < grid.size; i++) {
    if (seen[i] || !pred(i)) continue;
    const comp: number[] = [];
    const stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const c = stack.pop()!;
      comp.push(c);
      for (const n of grid.neighbors(c)) if (!seen[n] && pred(n)) {
        seen[n] = 1;
        stack.push(n);
      }
    }
    out.push(comp);
  }
  return out.sort((a, b) => b.length - a.length);
}

/** The lie of the land on the Surface. */
export type Landform = 'continents' | 'pangaea' | 'archipelago' | 'inland_sea' | 'highlands' | 'twin' | 'coast' | 'lakeland';

export const LANDFORMS: Record<Landform, { name: string; desc: string }> = {
  continents: { name: 'Continents', desc: 'Land masses ringed by sea.' },
  pangaea: { name: 'One Great Land', desc: 'A single vast country with a little sea at its edges.' },
  archipelago: { name: 'Archipelago', desc: 'Islands and narrow seas: fleets and troopships decide it.' },
  inland_sea: { name: 'Inland Sea', desc: 'Lands all round a great sea in the middle.' },
  highlands: { name: 'Highlands', desc: 'Hills and mountains everywhere, and few easy roads.' },
  twin: { name: 'Twin Lands', desc: 'Two lands facing each other across a strait.' },
  coast: { name: 'A Coast', desc: 'The sea on one side, the land running inland on the other.' },
  lakeland: { name: 'Lake Country', desc: 'Broad land broken by lakes and meres.' },
};

/** How each landform shapes the elevation: sea level, the share of hills and mountains, and the shape of the land. */
const LANDFORM_SHAPE: Record<Landform, { sea: number; hills: number; peaks: number; scale: number; margin: number }> = {
  continents: { sea: 0.3, hills: 0.78, peaks: 0.92, scale: 3.4, margin: 0.16 },
  pangaea: { sea: 0.15, hills: 0.78, peaks: 0.92, scale: 3.0, margin: 0.22 },
  archipelago: { sea: 0.56, hills: 0.8, peaks: 0.94, scale: 5.2, margin: 0.08 },
  inland_sea: { sea: 0.3, hills: 0.78, peaks: 0.92, scale: 3.4, margin: 0 },
  highlands: { sea: 0.14, hills: 0.5, peaks: 0.8, scale: 3.8, margin: 0.18 },
  twin: { sea: 0.3, hills: 0.78, peaks: 0.92, scale: 3.4, margin: 0.14 },
  coast: { sea: 0.36, hills: 0.78, peaks: 0.92, scale: 3.4, margin: 0 },
  lakeland: { sea: 0.12, hills: 0.82, peaks: 0.95, scale: 3.2, margin: 0.2 },
};

function genSurface(grid: Grid, seed: number, landform: Landform = 'continents'): TerrainId[] {
  const ne = new Noise2D(seed + 11);
  const nm = new Noise2D(seed + 12);
  const nt = new Noise2D(seed + 13);
  const nw = new Noise2D(seed + 14);
  const shape = LANDFORM_SHAPE[landform];
  const elev: number[] = [];
  for (let i = 0; i < grid.size; i++) {
    const p = noiseCoord(grid, i, shape.scale);
    let e = ne.fbm(p.x, p.y, 5) * 0.75 + ne.ridged(p.x * 0.7 + 9, p.y * 0.7, 3) * 0.35;
    const nx = (grid.col(i) + 0.5) / grid.width;
    const ny = (grid.row(i) + 0.5) / grid.height;
    if (shape.margin > 0) {
      const f = edgeFalloff(grid, i, shape.margin);
      e = e * f + (f - 1) * 0.9;
    }
    if (landform === 'inland_sea') {
      // Low in the middle, high at the rim.
      const d = Math.hypot((nx - 0.5) * 1.6, (ny - 0.5) * 2);
      e += (d - 0.55) * 1.4;
    } else if (landform === 'twin') {
      // A strait down the middle, wandering a little.
      const x = nx - 0.5 - nw.fbm(ny * 3, 1.7, 2) * 0.12;
      e -= 1.3 * Math.exp(-((x / 0.07) ** 2));
    } else if (landform === 'coast') {
      // The sea to the west, the land rising inland to the east.
      e += (nx - 0.42) * 2.2;
    }
    elev.push(e);
  }
  const sea = percentile(elev, shape.sea);
  const landElev = elev.filter((e) => e > sea);
  const mountainLvl = percentile(landElev, shape.peaks);
  const hillLvl = percentile(landElev, shape.hills);
  const swampLvl = percentile(landElev, 0.1);
  const out: TerrainId[] = new Array(grid.size);
  for (let i = 0; i < grid.size; i++) {
    const e = elev[i];
    if (e <= sea) {
      out[i] = 'ocean';
      continue;
    }
    const p = noiseCoord(grid, i, 4.5);
    const m = nm.fbm(p.x + 3, p.y - 7, 4);
    const lat = Math.abs((grid.row(i) + 0.5) / grid.height - 0.5) * 2;
    const temp = 1 - lat * 0.95 + nt.fbm(p.x * 0.6, p.y * 0.6, 3) * 0.3;
    if (e >= mountainLvl) out[i] = 'mountain';
    else if (e >= hillLvl) out[i] = temp < 0.2 ? 'tundra' : 'hills';
    else if (temp < 0.2) out[i] = 'tundra';
    else if (temp > 0.78 && m < -0.05) out[i] = 'desert';
    else if (e < swampLvl && m > 0.15) out[i] = 'swamp';
    else if (m > 0.1) out[i] = 'forest';
    else if (m > -0.22) out[i] = 'grass';
    else out[i] = 'plains';
  }
  if (landform === 'lakeland') {
    // Meres and lakes scattered through the land.
    const nl = new Noise2D(seed + 15);
    for (let i = 0; i < grid.size; i++) {
      if (out[i] === 'ocean' || out[i] === 'mountain') continue;
      const p = noiseCoord(grid, i, 7);
      if (nl.fbm(p.x, p.y, 3) > 0.34) out[i] = 'ocean';
    }
  }
  for (let i = 0; i < grid.size; i++) {
    if (out[i] !== 'ocean') continue;
    if (grid.neighbors(i).some((n) => !TERRAIN[out[n]].water)) out[i] = 'shallows';
  }
  return out;
}

function genHollowEarth(grid: Grid, seed: number, sea?: number): TerrainId[] {
  const no = new Noise2D(seed + 21);
  const nr = new Noise2D(seed + 22);
  const nc = new Noise2D(seed + 23);
  const nf = new Noise2D(seed + 24);
  let open = new Uint8Array(grid.size);
  for (let i = 0; i < grid.size; i++) {
    const p = noiseCoord(grid, i, 5.5);
    const v = no.fbm(p.x, p.y, 4) + 0.12;
    const f = edgeFalloff(grid, i, 0.08);
    open[i] = v * f - (1 - f) > 0 ? 1 : 0;
  }
  for (let iter = 0; iter < 2; iter++) {
    const next = new Uint8Array(grid.size);
    for (let i = 0; i < grid.size; i++) {
      let c = open[i];
      const nb = grid.neighbors(i);
      for (const n of nb) c += open[n];
      next[i] = c >= 4 ? 1 : 0;
      if (nb.length < 6) next[i] = 0;
    }
    open = next;
  }
  // Connect caverns: tunnel every sizeable component to the main one.
  let comps = components(grid, (i) => open[i] === 1);
  const main = new Set(comps[0] ?? []);
  for (let k = 1; k < comps.length; k++) {
    const comp = comps[k];
    if (comp.length < 6) {
      for (const t of comp) open[t] = 0;
      continue;
    }
    let best = Infinity;
    let a = comp[0];
    let b = comp[0];
    for (const t of comp) for (const m of main) {
      const d = grid.distance(t, m);
      if (d < best) {
        best = d;
        a = t;
        b = m;
      }
    }
    for (const t of grid.line(a, b)) {
      open[t] = 1;
      main.add(t);
    }
    for (const t of comp) main.add(t);
  }
  comps = components(grid, (i) => open[i] === 1);
  const out: TerrainId[] = new Array(grid.size);
  for (let i = 0; i < grid.size; i++) {
    if (!open[i]) {
      out[i] = 'bedrock';
      continue;
    }
    const p = noiseCoord(grid, i, 4);
    const river = nr.ridged(p.x * 1.3, p.y * 1.3, 3);
    if (river > 0.84) out[i] = 'magma';
    else if (nc.fbm(p.x * 1.5, p.y * 1.5, 3) > 0.38) out[i] = 'crystal';
    else if (nf.fbm(p.x * 1.2 + 5, p.y * 1.2, 3) > 0.22) out[i] = 'fungal';
    else out[i] = 'cavern';
  }
  if (sea) floodWideSea(grid, out, seed, sea);
  else floodLightlessSea(grid, out, seed);
  return out;
}

/**
 * A Lightless Sea of a given size (a share of the open Hollow Earth): the
 * deepest halls flooded until it is reached. It may cut the land in two, as
 * long as most of the land still joins up; the rest is reached by ship.
 */
function floodWideSea(grid: Grid, out: TerrainId[], seed: number, share: number) {
  const nw = new Noise2D(seed + 27);
  const depth = new Int16Array(grid.size).fill(-1);
  const q: number[] = [];
  for (let i = 0; i < grid.size; i++) if (out[i] === 'bedrock') {
    depth[i] = 0;
    q.push(i);
  }
  for (let h = 0; h < q.length; h++) for (const n of grid.neighbors(q[h])) if (depth[n] < 0) {
    depth[n] = depth[q[h]] + 1;
    q.push(n);
  }
  const open = out.filter((t) => t !== 'bedrock').length;
  const cands: { i: number; v: number }[] = [];
  for (let i = 0; i < grid.size; i++) {
    if (out[i] === 'bedrock' || out[i] === 'magma' || depth[i] < 2) continue;
    const p = noiseCoord(grid, i, 3);
    cands.push({ i, v: nw.fbm(p.x * 0.8 + 11, p.y * 0.8, 3) + Math.min(depth[i], 6) * 0.03 });
  }
  cands.sort((a, b) => b.v - a.v);
  for (let want = share; want > 0.04; want -= 0.03) {
    const sea = new Uint8Array(grid.size);
    for (const c of cands.slice(0, Math.round(open * want))) sea[c.i] = 1;
    for (const comp of components(grid, (i) => sea[i] === 1)) if (comp.length < 8) for (const t of comp) sea[t] = 0;
    const land = components(grid, (i) => out[i] !== 'bedrock' && !sea[i]);
    const total = land.reduce((n, c) => n + c.length, 0);
    if (!land.length || land[0].length < total * 0.55) continue;
    for (let i = 0; i < grid.size; i++) if (sea[i]) out[i] = 'undersea';
    return;
  }
}

/**
 * The Lightless Sea: still black water filling the lowest of the great
 * halls, never against the cavern walls, so the land round it still joins up.
 */
function floodLightlessSea(grid: Grid, out: TerrainId[], seed: number) {
  const nw = new Noise2D(seed + 27);
  // How far each open hex lies from the rock.
  const depth = new Int16Array(grid.size).fill(-1);
  const q: number[] = [];
  for (let i = 0; i < grid.size; i++) if (out[i] === 'bedrock') {
    depth[i] = 0;
    q.push(i);
  }
  for (let h = 0; h < q.length; h++) for (const n of grid.neighbors(q[h])) if (depth[n] < 0) {
    depth[n] = depth[q[h]] + 1;
    q.push(n);
  }
  const sea = new Uint8Array(grid.size);
  for (let i = 0; i < grid.size; i++) {
    if (out[i] === 'bedrock' || out[i] === 'magma' || depth[i] < 3) continue;
    const p = noiseCoord(grid, i, 3);
    if (nw.fbm(p.x * 0.8 + 11, p.y * 0.8, 3) > 0.12) sea[i] = 1;
  }
  // Only broad waters, and only where the land still holds together.
  for (const comp of components(grid, (i) => sea[i] === 1)) if (comp.length < 8) for (const t of comp) sea[t] = 0;
  const before = components(grid, (i) => out[i] !== 'bedrock').length;
  const after = components(grid, (i) => out[i] !== 'bedrock' && !sea[i]).length;
  if (after > before) return;
  for (let i = 0; i < grid.size; i++) if (sea[i]) out[i] = 'undersea';
}

function genAether(grid: Grid, seed: number): TerrainId[] {
  const ni = new Noise2D(seed + 31);
  const ns = new Noise2D(seed + 32);
  const ng = new Noise2D(seed + 33);
  const nc = new Noise2D(seed + 34);
  const land = new Uint8Array(grid.size);
  for (let i = 0; i < grid.size; i++) {
    const p = noiseCoord(grid, i, 4.2);
    const v = ni.fbm(p.x, p.y, 4) + 0.12;
    const f = edgeFalloff(grid, i, 0.1);
    land[i] = v * f - (1 - f) > 0.02 ? 1 : 0;
  }
  for (const comp of components(grid, (i) => land[i] === 1)) if (comp.length < 6) for (const t of comp) land[t] = 0;
  const out: TerrainId[] = new Array(grid.size);
  for (let i = 0; i < grid.size; i++) {
    if (!land[i]) {
      out[i] = 'void';
      continue;
    }
    const p = noiseCoord(grid, i, 5);
    const interior = grid.neighbors(i).every((n) => land[n]);
    if (interior && ns.ridged(p.x, p.y, 3) > 0.8) out[i] = 'shardspire';
    else if (ng.fbm(p.x + 2, p.y, 3) > 0.22) out[i] = 'aethergrove';
    else if (nc.fbm(p.x, p.y + 4, 3) > 0.3) out[i] = 'cloudmoor';
    else out[i] = 'starglass';
  }
  return out;
}

function walkable(t: TerrainId) {
  return TERRAIN[t].move != null;
}

interface Placement {
  plane: PlaneId;
  tile: number;
}

/**
 * Make one world's land look more like `biome` (an Empire province's own
 * country): broad patches of it across the land, fewer where it cannot be
 * settled, and hills standing in for mountains.
 */
function leanToward(grid: Grid, terr: TerrainId[], biome: TerrainId, seed: number) {
  const def = TERRAIN[biome];
  if (!def || def.water) return;
  const fill: TerrainId = biome === 'mountain' ? 'hills' : biome;
  const share = def.settle ? 0.45 : 0.18;
  const n = new Noise2D(seed + 91);
  const land: { i: number; v: number }[] = [];
  for (let i = 0; i < grid.size; i++) {
    const t = TERRAIN[terr[i]];
    if (t.water || t.move == null || t.plane !== def.plane) continue;
    const p = noiseCoord(grid, i, 5.5);
    land.push({ i, v: n.fbm(p.x, p.y, 3) });
  }
  if (!land.length) return;
  const cut = percentile(land.map((l) => l.v), 1 - share);
  for (const l of land) if (l.v >= cut) terr[l.i] = l.v >= cut + 0.25 && biome === 'mountain' ? 'mountain' : fill;
}

function placeCapitals(state: GameState, rng: RngState, only?: PlaneId): Placement[] {
  const grid = gridOf(state);
  const placed: Placement[] = [];
  for (const p of state.players) {
    const plane = only ?? RACES[p.race].plane;
    const terr = state.planes[plane].terrain;
    const seaFolk = factionHas(p.race, 'sea_born') || factionHas(p.race, 'two_worlds_port');
    const comps = components(grid, (i) => walkable(terr[i]));
    const big = new Set<number>();
    for (const c of comps) if (c.length >= 25) for (const t of c) big.add(t);
    // Small islands only: settle for the largest.
    if (!big.size && comps.length) for (const t of comps[0]) big.add(t);
    let best = -Infinity;
    let bestTile = -1;
    const candidates = shuffle(rng, [...big]);
    for (const t of candidates.slice(0, 600)) {
      if (!TERRAIN[terr[t]].settle) continue;
      const col = grid.col(t);
      const row = grid.row(t);
      if (col < 3 || row < 3 || col >= grid.width - 3 || row >= grid.height - 3) continue;
      const around = grid.within(t, 2);
      if (around.some((n) => !walkable(terr[n]) && TERRAIN[terr[n]].id !== 'shallows')) {
        // allow some, but penalise
      }
      let food = 0;
      let walk = 0;
      for (const n of around) {
        food += TERRAIN[terr[n]].food;
        if (walkable(terr[n])) walk++;
      }
      let minD = 99;
      for (const q of placed) {
        const d = grid.distance(q.tile, t) + (q.plane === plane ? 0 : 6);
        minD = Math.min(minD, d);
      }
      // The sea-going nations build their capitals on the shore.
      const shore = seaFolk && grid.neighbors(t).some((n) => TERRAIN[terr[n]].water) ? 14 : 0;
      const score = food * 0.6 + walk * 1.2 + Math.min(minD, 30) * 3 + shore + rand(rng);
      if (score > best) {
        best = score;
        bestTile = t;
      }
    }
    if (bestTile < 0) bestTile = [...big][0] ?? 0;
    placed.push({ plane, tile: bestTile });
  }
  return placed;
}

function seamOk(state: GameState, tile: number, a: PlaneId, b: PlaneId, avoid: Placement[]): boolean {
  const grid = gridOf(state);
  for (const pl of [a, b]) {
    const t = state.planes[pl].terrain[tile];
    if (!walkable(t) || TERRAIN[t].id === 'magma') return false;
    if (grid.neighbors(tile).filter((n) => walkable(state.planes[pl].terrain[n])).length < 3) return false;
  }
  for (const s of state.seams) if (grid.distance(s.tile, tile) < 4) return false;
  for (const p of avoid) if ((p.plane === a || p.plane === b) && grid.distance(p.tile, tile) < 3) return false;
  return true;
}

export function placeSeam(state: GameState, rng: RngState, a: PlaneId, b: PlaneId, anchored: boolean, avoid: Placement[], near?: Placement, nearRange: [number, number] = [4, 8]): Seam | null {
  const grid = gridOf(state);
  let candidates: number[];
  if (near) {
    candidates = [];
    for (let r = nearRange[0]; r <= nearRange[1]; r++) candidates.push(...grid.ring(near.tile, r));
  } else {
    candidates = Array.from({ length: grid.size }, (_, i) => i);
  }
  shuffle(rng, candidates);
  for (const t of candidates) {
    if (!seamOk(state, t, a, b, avoid)) continue;
    if (state.planes[a].site[t] >= 0 || state.planes[b].site[t] >= 0) continue;
    const s: Seam = { id: state.nextId++, tile: t, planes: [a, b], anchored, closing: false };
    state.seams.push(s);
    return s;
  }
  return null;
}

const WRECK_NAMES: Record<0 | 1, string[]> = {
  0: ['the Wreck of the Indomitable', 'the Treasure Galleon', 'the Mary Celeste', 'the Wreck of the Erebus', 'the Sunken Indiaman', 'the Lost Bullion Ship', 'the Wreck of the Leviathan', 'the Drowned Cathedral'],
  1: ['the Sunk Packet', 'the Wreck of the Lantern Queen', 'the Drowned Barge', 'the Coal-Ship Gehenna', 'the Lost Treasure Lighter'],
};

const RUIN_NAMES: Record<PlaneId, string[]> = {
  0: ['Abandoned Abbey', 'Druid Barrow', 'Burned Manor', 'Sunken Lighthouse', 'Plague Village', 'Legion Fort Ruins', 'Witch Cottage'],
  1: ['Lost Expedition Camp', 'Lemurian Vault', 'Saurian Boneyard', 'Collapsed Vril Temple', 'Fungal Necropolis', 'Drowned Ironworks'],
  2: ['Derelict Airship', 'Floating Tomb', 'Cyclopean Vault', 'Shattered Observatory', 'Comet Shrine', 'Drifting Sarcophagus'],
};
const MINE_NAMES: Record<PlaneId, string[]> = {
  0: ['Coal Seam', 'Gold Reef', 'Copper Works'],
  1: ['Vril Lode', 'Diamond Pipe', 'Deep Silver Mine'],
  2: ['Meteoric Iron Field', 'Star-Metal Quarry', 'Comet Gold Drift'],
};
const LORE_NAMES: Record<PlaneId, string[]> = {
  0: ['Standing Stones', 'Druid Circle', 'Ancient Library'],
  1: ['Hall of Records', 'Lemurian Archive', 'Oracle Grotto'],
  2: ['Akashic Record', 'Star-Chart Monolith', 'Whispering Obelisk'],
};
const NEXUS_NOUN: Record<PlaneId, string> = { 0: 'Ley Nexus', 1: 'Vril Font', 2: 'Aether Maelstrom' };
const WELL_THREADS: Record<PlaneId, Thread[]> = {
  0: ['druidry', 'geomancy', 'galvanism', 'mesmerism'],
  1: ['alchemy', 'geomancy', 'necromancy'],
  2: ['aetherics', 'galvanism', 'necromancy', 'mesmerism'],
};

const GUARDS: Record<PlaneId, Record<number, string[][]>> = {
  0: {
    1: [['mon_werewolf', 'mon_werewolf'], ['mon_highwaymen', 'mon_highwaymen', 'mon_werewolf']],
    2: [['mon_highwaymen', 'mon_highwaymen', 'mon_spectre'], ['mon_werewolf', 'mon_werewolf', 'mon_werewolf', 'mon_spectre']],
    3: [['mon_behemoth', 'mon_highwaymen', 'mon_highwaymen', 'mon_werewolf'], ['mon_behemoth', 'mon_spectre', 'mon_spectre']],
    4: [['mon_wyrm', 'mon_spectre', 'mon_werewolf', 'mon_werewolf']],
  },
  1: {
    1: [['mon_spider', 'mon_spider'], ['mon_troglodytes', 'mon_troglodytes', 'mon_spider']],
    2: [['mon_spider', 'mon_spider', 'mon_salamander'], ['mon_salamander', 'mon_troglodytes', 'mon_troglodytes']],
    3: [['mon_tyrant', 'mon_troglodytes', 'mon_spider', 'mon_spider'], ['mon_tyrant', 'mon_salamander', 'mon_spider']],
    4: [['mon_wyrm', 'mon_salamander', 'mon_salamander']],
  },
  2: {
    1: [['mon_wisp', 'mon_wisp'], ['mon_wisp', 'mon_wisp', 'mon_wisp']],
    2: [['mon_wisp', 'mon_wisp', 'mon_nightgaunt'], ['mon_nightgaunt', 'mon_nightgaunt']],
    3: [['mon_formless', 'mon_wisp', 'mon_wisp', 'mon_nightgaunt'], ['mon_formless', 'mon_nightgaunt', 'mon_wisp']],
    4: [['mon_starspawn', 'mon_nightgaunt', 'mon_wisp']],
  },
};

export function spawnGuards(state: GameState, plane: PlaneId, tile: number, level: number) {
  if (level <= 0) return null;
  const opts = GUARDS[plane][Math.min(4, level)];
  const comp = pick(state.rng, opts);
  const units = comp.map((d) => createUnit(state, d, NEUTRAL).id);
  const a = createArmy(state, NEUTRAL, plane, tile, units);
  a.guard = true;
  return a;
}

function placeSites(state: GameState, rng: RngState, capitals: Placement[]) {
  const grid = gridOf(state);
  const taken: Placement[] = [...capitals];
  const okTile = (plane: PlaneId, t: number, minSep: number) => {
    const terr = state.planes[plane].terrain;
    if (!walkable(terr[t]) || terr[t] === 'magma') return false;
    if (state.planes[plane].site[t] >= 0) return false;
    if (state.seams.some((s) => s.tile === t && s.planes.includes(plane))) return false;
    for (const p of taken) {
      if (p.plane !== plane) continue;
      const d = grid.distance(p.tile, t);
      const isCap = capitals.some((c) => c.plane === plane && c.tile === p.tile);
      if (d < (isCap ? 5 : minSep)) return false;
    }
    return true;
  };
  const capDist = (plane: PlaneId, t: number) => {
    let d = 99;
    for (const c of capitals) if (c.plane === plane) d = Math.min(d, grid.distance(c.tile, t));
    return d;
  };
  const levelFor = (plane: PlaneId, t: number) => {
    const d = capDist(plane, t);
    if (d <= 7) return 1;
    if (d <= 11) return randInt(rng, 1, 2);
    if (d <= 16) return randInt(rng, 2, 3);
    return randInt(rng, 2, 4);
  };
  const scale = (state.width * state.height) / (44 * 30);
  for (const plane of PLANE_IDS) {
    const all = shuffle(rng, Array.from({ length: grid.size }, (_, i) => i));
    const add = (kind: SiteKind, count: number) => {
      let placed = 0;
      for (const t of all) {
        if (placed >= count) break;
        if (!okTile(plane, t, 3)) continue;
        let level = levelFor(plane, t);
        let name = '';
        let thread: Thread | undefined;
        let yld = 0;
        if (kind === 'wellspring') {
          thread = pick(rng, WELL_THREADS[plane]);
          name = `${THREAD_INFO[thread].adjective} ${NEXUS_NOUN[plane]}`;
          yld = 3 + Math.min(3, level);
        } else if (kind === 'mine') {
          name = pick(rng, MINE_NAMES[plane]);
          yld = 3 + Math.min(3, level);
          level = Math.max(1, level - 1);
        } else if (kind === 'shrine') {
          name = pick(rng, LORE_NAMES[plane]);
          yld = 2 + Math.min(2, level);
        } else {
          name = pick(rng, RUIN_NAMES[plane]);
        }
        const site: Site = { id: state.nextId++, kind, name, plane, tile: t, owner: NEUTRAL, looted: false, level, thread, yield: yld };
        state.sites[site.id] = site;
        state.planes[plane].site[t] = site.id;
        spawnGuards(state, plane, t, level);
        taken.push({ plane, tile: t });
        placed++;
      }
    };
    add('wellspring', Math.round(4 * scale));
    add('mine', Math.round(3 * scale));
    add('shrine', Math.round(2 * scale));
    add('ruin', Math.round(6 * scale));

    // Wrecks on the open water, guarded by what lives there.
    if (plane !== 2) {
      const terr = state.planes[plane].terrain;
      let wrecks = 0;
      const want = Math.round(3 * scale);
      for (const t of all) {
        if (wrecks >= want) break;
        if (!TERRAIN[terr[t]].water || state.planes[plane].site[t] >= 0 || armyAt(state, plane, t) || capDist(plane, t) < 5) continue;
        // Not on a pond: open water around it.
        if (grid.neighbors(t).filter((n) => TERRAIN[terr[n]].water).length < 5) continue;
        if (taken.some((p) => p.plane === plane && grid.distance(p.tile, t) < 4)) continue;
        const level = Math.max(2, levelFor(plane, t));
        const site: Site = { id: state.nextId++, kind: 'wreck', name: pick(rng, WRECK_NAMES[plane as 0 | 1]), plane, tile: t, owner: NEUTRAL, looted: false, level, yield: 0 };
        state.sites[site.id] = site;
        state.planes[plane].site[t] = site.id;
        const crew = level >= 4 ? ['mon_leviathan', 'mon_serpent'] : level >= 3 ? (plane === 1 ? ['mon_lurker', 'mon_serpent'] : ['mon_serpent', 'mon_serpent', 'mon_serpent']) : plane === 1 ? ['mon_lurker'] : ['mon_serpent', 'mon_serpent'];
        const a = createArmy(state, NEUTRAL, plane, t, crew.map((d) => createUnit(state, d, NEUTRAL).id));
        a.guard = true;
        taken.push({ plane, tile: t });
        wrecks++;
      }
    }

    // Independent cities of the plane's native races.
    const natives = RACE_IDS.filter((r) => RACES[r].plane === plane);
    let cities = 0;
    for (const t of all) {
      if (cities >= Math.round(3 * scale)) break;
      if (!okTile(plane, t, 5) || !TERRAIN[state.planes[plane].terrain[t]].settle) continue;
      if (capDist(plane, t) < 8) continue;
      const race = pick(rng, natives);
      const c = createCity(state, { owner: NEUTRAL, race, plane, tile: t, pop: 2 + rand(rng) * 3, buildings: ['palisade', 'barracks'] });
      const units = raceUnits(race).filter((u) => u.tier === 1 && !u.abilities.includes('settler'));
      const n = randInt(rng, 2, 4);
      const ids: number[] = [];
      for (let k = 0; k < n; k++) ids.push(createUnit(state, pick(rng, units).id, NEUTRAL).id);
      const a = createArmy(state, NEUTRAL, plane, c.tile, ids);
      a.guard = true;
      taken.push({ plane, tile: t });
      cities++;
    }
  }
}

export function emptyThreads(): Record<Thread, number> {
  const t = {} as Record<Thread, number>;
  for (const th of THREADS) t[th] = 0;
  return t;
}

export function createGame(opts: NewGameOptions): GameState {
  const width = opts.width ?? 44;
  const height = opts.height ?? 30;
  const rng = makeRng(opts.seed);
  const grid = new Grid(width, height);
  const n = grid.size;
  const planes: PlaneState[] = [
    { id: 0, terrain: genSurface(grid, opts.seed, opts.landform), site: new Array(n).fill(-1), rail: new Array(n).fill(0) },
    { id: 1, terrain: genHollowEarth(grid, opts.seed, opts.lightlessSea), site: new Array(n).fill(-1), rail: new Array(n).fill(0) },
    { id: 2, terrain: genAether(grid, opts.seed), site: new Array(n).fill(-1), rail: new Array(n).fill(0) },
  ];
  const state: GameState = {
    version: STATE_VERSION,
    seed: opts.seed,
    rng,
    width,
    height,
    planes,
    players: [],
    cities: {},
    armies: {},
    units: {},
    sites: {},
    seams: [],
    nextId: 1,
    turn: 1,
    currentPlayer: 0,
    nextTide: TIDE_INTERVAL,
    events: [],
    winner: null,
    companionsHired: [],
    diplomacy: {},
    proposals: [],
    settings: { mapWidth: width, mapHeight: height, difficulty: opts.difficulty ?? 1 },
  };
  if (opts.dateOffset) state.dateOffset = opts.dateOffset;
  if (opts.landform) state.landform = opts.landform;
  const mods = activeMods();
  if (mods.length) state.mods = mods;

  // Albion red, the Republic blue, the Electorate yellow; no two Powers alike.
  const colors = nationColors(opts.players);
  opts.players.forEach((ps, i) => {
    const threads = emptyThreads();
    for (const [k, v] of Object.entries(ps.threads)) threads[k as Thread] = v ?? 0;
    const p: Player = {
      id: i,
      name: ps.name,
      title: pick(rng, RACES[ps.race].ascendantTitles),
      race: ps.race,
      color: colors[i],
      isAI: ps.isAI,
      alive: true,
      gold: 120,
      mana: 40,
      taxRate: 1,
      threads,
      knownSpells: [STARTING_SPELL],
      researching: null,
      research: 0,
      castingSkill: 20,
      castingLeft: 20,
      ascendantId: null,
      unbound: 0,
      capitalId: null,
      explored: PLANE_IDS.map(() => new Array(n).fill(0)),
      visible: PLANE_IDS.map(() => new Array(n).fill(0)),
      revealed: PLANE_IDS.map(() => []),
      ai: ps.isAI ? { roles: {}, targets: {}, aggression: Math.min(1.1, (0.5 + rand(rng) * 0.5) * TEMPERAMENT[ps.race].aggression) } : null,
      companionOffer: null,
      greatWork: -1,
      reputation: DEFAULT_REPUTATION,
      vault: [],
      income: { gold: 0, mana: 0, lore: 0, upkeepGold: 0, upkeepMana: 0 },
    };
    state.players.push(p);
  });
  initDiplomacy(state);

  if (opts.biome) leanToward(grid, planes[opts.plane ?? TERRAIN[opts.biome].plane].terrain, opts.biome, opts.seed);
  const capitals = placeCapitals(state, rng, opts.plane);

  const r = opts.chapter?.rules ?? ALL_RULES;
  // Anchored Rifts near each capital so every faction can reach another world.
  if (r.otherWorlds) capitals.forEach((cap) => {
    const other: PlaneId = cap.plane === 0 ? 1 : 0;
    placeSeam(state, rng, cap.plane, other, true, capitals, cap, [4, 7]) ?? placeSeam(state, rng, cap.plane, other, true, capitals, cap, [4, 12]);
    if (cap.plane === 0) placeSeam(state, rng, 0, 2, true, capitals, cap, [6, 10]);
  });
  const scale = (width * height) / (44 * 30);
  const extra: [PlaneId, PlaneId, boolean][] = [
    [0, 1, true], [0, 2, true], [1, 2, true],
    [0, 1, false], [0, 1, false], [0, 2, false], [0, 2, false], [0, 2, false], [1, 2, false], [1, 2, false],
  ];
  for (const [a, b, anch] of r.otherWorlds ? extra : []) {
    const reps = anch ? 1 : Math.max(1, Math.round(scale));
    for (let k = 0; k < reps; k++) placeSeam(state, rng, a, b, anch, capitals);
  }

  placeSites(state, rng, capitals);

  // Capitals and starting forces.
  state.players.forEach((p, i) => {
    const cap = capitals[i];
    // Clear any guard that landed on the capital tile (shouldn't happen).
    const setup = opts.players[i];
    const city = createCity(state, { owner: p.id, race: p.race, plane: cap.plane, tile: cap.tile, pop: 4, capital: true, name: setup.capitalName, buildings: ['barracks', 'palisade'] });
    city.founded = 0;
    const asc = createUnit(state, 'ascendant', p.id);
    asc.name = p.name;
    asc.race = p.race;
    asc.hero = setup.hero ? structuredClone(setup.hero) : heroForUnit(state, 'ascendant', p.id, p.name);
    asc.hero.name = p.name;
    asc.hp = unitMaxHp(asc);
    p.ascendantId = asc.id;
    const roster = raceUnits(p.race);
    const melee = roster.find((u) => u.tier === 1 && u.requires.includes('barracks'))!;
    const ranged = roster.find((u) => u.tier === 1 && u.requires.includes('archery'))!;
    const ids = setup.retinueOnly ? [asc.id] : [asc.id, createUnit(state, melee.id, p.id).id, createUnit(state, melee.id, p.id).id, createUnit(state, ranged.id, p.id).id];
    // Veterans march with the Luminary; any the stack cannot hold camp beside the capital.
    const spill: number[] = [];
    for (const v of setup.retinue ?? []) {
      if (!UNITS[v.def]) continue;
      const vet = createUnit(state, v.def, p.id);
      vet.xp = v.xp;
      vet.hp = unitMaxHp(vet);
      (ids.length < MAX_STACK ? ids : spill).push(vet.id);
    }
    createArmy(state, p.id, cap.plane, cap.tile, ids);
    for (let k = 0; k < spill.length; k += MAX_STACK) {
      const at = gridOf(state).neighbors(cap.tile).find((t) => walkable(state.planes[cap.plane].terrain[t]) && !armyAt(state, cap.plane, t) && state.planes[cap.plane].site[t] < 0) ?? cap.tile;
      if (at === cap.tile) ids.push(...spill.slice(k, k + MAX_STACK).slice(0, MAX_STACK - ids.length));
      else createArmy(state, p.id, cap.plane, at, spill.slice(k, k + MAX_STACK));
    }
    const settler = createUnit(state, settlerFor(p.race).id, p.id);
    const spot =
      gridOf(state)
        .neighbors(cap.tile)
        .find((t) => walkable(state.planes[cap.plane].terrain[t]) && state.planes[cap.plane].site[t] < 0 && !state.seams.some((s) => s.tile === t) && !armyAt(state, cap.plane, t)) ?? cap.tile;
    if (spot === cap.tile) {
      const here = armyAt(state, cap.plane, cap.tile)!;
      if (here.units.length < MAX_STACK) here.units.push(settler.id);
      else delete state.units[settler.id];
    } else createArmy(state, p.id, cap.plane, spot, [settler.id]);
    city.queue.push({ kind: 'unit', id: melee.id });
    p.castingSkill = playerCastingSkill(state, p);
    p.castingLeft = p.castingSkill;
  });

  // One Arcanum Keystone per world, far from everyone.
  if (r.greatWork) placeKeystones(state, rng, (plane, tile, level) => spawnGuards(state, plane, tile, level));
  if (!r.spells) for (const p of state.players) p.knownSpells = [];
  // Without diplomacy every Power is at war with every other, and knows it.
  if (!r.diplomacy) for (const rel of Object.values(state.diplomacy)) Object.assign(rel, { stance: 'war', met: true });
  if (opts.chapter) {
    const ch = opts.chapter;
    applySetup(state, ch.setup);
    // The opening position is the baseline for "take N cities".
    startCampaignState(state, { campaign: ch.campaign, chapter: ch.chapter, rules: ch.rules, objectives: ch.objectives, deadline: ch.deadline, title: ch.title });
  }

  // Each Luminary knows the lands around their capital.
  const g = gridOf(state);
  state.players.forEach((p) => {
    const cap = state.cities[p.capitalId!];
    for (const t of g.within(cap.tile, 5)) p.explored[cap.plane][t] = 1;
  });
  updateAllVision(state);
  return state;
}
