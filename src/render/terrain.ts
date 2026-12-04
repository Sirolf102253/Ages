/**
 * Continuous terrain per plane. Every vertex blends height and colour from
 * the hexes around it, then adds terrain-specific detail noise, giving a
 * natural landscape that still reads as a hex map.
 */
import * as THREE from 'three';
import { Grid, SQRT3, worldToAxial, axialToOffset } from '../core/hex';
import { Noise2D } from '../core/noise';
import { hash2 } from '../core/rng';
import { TERRAIN, type PlaneId, type TerrainId } from '../core/data/terrain';
import type { GameState } from '../core/types';
import { patchWorldMaterial, type WorldUniforms } from './shaders';

export const MARGIN = 7;

const OUTSIDE: Record<PlaneId, TerrainId> = { 0: 'ocean', 1: 'bedrock', 2: 'void' };

/**
 * Which photographic ground texture shows through on each terrain:
 * [vegetation, rock]. Whatever is neither shows bare, trampled earth.
 */
export const SURFACE: Record<TerrainId, [number, number]> = {
  ocean: [0, 0.1], shallows: [0, 0.1], grass: [1, 0], plains: [0.4, 0.05], forest: [0.85, 0.05], hills: [0.55, 0.3],
  mountain: [0.1, 0.85], desert: [0, 0.15], tundra: [0.2, 0.4], swamp: [0.5, 0],
  cavern: [0, 0.45], fungal: [0.15, 0.2], crystal: [0, 0.6], magma: [0, 0.85], bedrock: [0, 0.9], undersea: [0, 0.2],
  starglass: [0, 0.65], aethergrove: [0.35, 0.25], cloudmoor: [0.25, 0.2], shardspire: [0, 0.9], void: [0, 1],
};

export interface TerrainField {
  plane: PlaneId;
  grid: Grid;
  terrain: TerrainId[];
  /** Ground height (may be below water). */
  heightAt(x: number, z: number): number;
  /** Height to stand things on: ground or water surface. */
  standAt(x: number, z: number): number;
  /** Fraction of a given terrain in the blend at (x, z). */
  weightOf(x: number, z: number, t: TerrainId): number;
  /**
   * Where (x, z) looks up the hex blend: a gentle noise warp, so coasts,
   * cliffs and the edges between terrains wander instead of tracing hexes.
   */
  warp(x: number, z: number): [number, number];
  /**
   * In the Aether: the underside of the island rock at (x, z), or null off the islands.
   * It meets the cliffs at the rim and hangs deepest under the islands' middles.
   */
  underside?: (x: number, z: number) => number | null;
  /** In the Aether: how far inside an island (x, z) lies (the rim is at 0.5). */
  rimAt?: (x: number, z: number) => number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  waterLevel: number | null;
}

function tileHeight(t: TerrainId, tile: number, seed: number): number {
  const base = TERRAIN[t].height;
  const j = hash2(tile, 7, seed) - 0.5;
  if (t === 'mountain') return base + j * 0.5;
  if (t === 'bedrock') return base + j * 0.8;
  if (t === 'shardspire') return base + j * 0.4;
  if (t === 'hills') return base + j * 0.2;
  return base + j * 0.06;
}

export function buildField(state: GameState, plane: PlaneId): TerrainField {
  const grid = new Grid(state.width, state.height);
  const terr = state.planes[plane].terrain;
  const seed = state.seed + plane * 101;
  const noise = new Noise2D(seed + 5);
  const heights = terr.map((t, i) => tileHeight(t, i, seed));
  const outside = OUTSIDE[plane];
  const outH = TERRAIN[outside].height;
  // Small enough that a hex's middle never strays across a coast (a neighbour's centre is 1.73 away).
  const wn = new Noise2D(seed + 17);
  const warp = (x: number, z: number): [number, number] => [
    x + wn.fbm(x * 0.42 + 11.3, z * 0.42 - 7.1, 2) * 0.25 + wn.fbm(x * 0.95 - 3.7, z * 0.95 + 9.2, 2) * 0.26 + wn.fbm(x * 2.1 + 5.3, z * 2.1 - 1.9, 2) * 0.1,
    z + wn.fbm(x * 0.42 - 31.7, z * 0.42 + 5.9, 2) * 0.25 + wn.fbm(x * 0.95 + 17.1, z * 0.95 - 2.3, 2) * 0.26 + wn.fbm(x * 2.1 - 8.8, z * 2.1 + 4.4, 2) * 0.1,
  ];

  const sample = (x0: number, z0: number, fn: (t: TerrainId, h: number, w: number) => void) => {
    const [x, z] = warp(x0, z0);
    const a = worldToAxial(x, z);
    for (let dq = -1; dq <= 1; dq++) {
      for (let dr = -1; dr <= 1; dr++) {
        if (dq + dr > 1 || dq + dr < -1) continue;
        const q = a.q + dq;
        const r = a.r + dr;
        const cx = SQRT3 * (q + r / 2);
        const cz = 1.5 * r;
        const d = Math.hypot(x - cx, z - cz);
        const k = 1.25 - d;
        if (k <= 0) continue;
        const w = Math.pow(k, 2.2);
        const o = axialToOffset(q, r);
        const idx = grid.index(o.col, o.row);
        if (idx < 0) fn(outside, outH, w);
        else fn(terr[idx], heights[idx], w);
      }
    }
  };

  // The Surface has its oceans, and the Hollow Earth may have the Lightless Sea.
  const waterLevel = plane === 0 || (plane === 1 && terr.some((t) => t === 'undersea')) ? 0 : null;
  const isWater = (idx: number) => TERRAIN[idx < 0 ? outside : terr[idx]].water;
  /** What a shore faces: the sea, or in the Aether the void below the islands. */
  const isOut = plane === 2 ? (idx: number) => (idx < 0 ? outside : terr[idx]) === 'void' : isWater;
  /**
   * Land's share of a wide neighbourhood (two rings of hexes), and the land's and the sea's
   * mean heights there: smooth where the hex blend zigzags along a coast. Near a hex's
   * middle the share leans to the hex's own kind, so a lone islet or pool still shows.
   */
  const coastAt = (x0: number, z0: number): [number, number, number] => {
    const [x, z] = warp(x0, z0);
    const a = worldToAxial(x, z);
    let wl = 0, wt = 0, hl = 0, hs = 0;
    for (let dq = -2; dq <= 2; dq++) for (let dr = -2; dr <= 2; dr++) {
      if (dq + dr > 2 || dq + dr < -2) continue;
      const q = a.q + dq;
      const r = a.r + dr;
      const w = 3 - Math.hypot(x - SQRT3 * (q + r / 2), z - 1.5 * r);
      if (w <= 0) continue;
      const o = axialToOffset(q, r);
      const idx = grid.index(o.col, o.row);
      const h = idx < 0 ? outH : heights[idx];
      wt += w;
      if (isOut(idx)) hs += h * w;
      else { wl += w; hl += h * w; }
    }
    if (!wt) return [0, 0.05, outH];
    const o = axialToOffset(a.q, a.r);
    const own = isOut(grid.index(o.col, o.row)) ? 0 : 1;
    const rho = Math.hypot(x - SQRT3 * (a.q + a.r / 2), z - 1.5 * a.r);
    const pin = 1 - Math.min(1, Math.max(0, (rho - 0.25) / 0.45));
    const share = wl / wt + (own - wl / wt) * pin * pin * (3 - 2 * pin);
    return [share, wl ? hl / wl : 0.05, wt > wl ? hs / (wt - wl) : 0];
  };

  /** The islands' rim line in the Aether: the share of island about (x, z), roughened. */
  const rim = (x: number, z: number) => coastAt(x, z)[0] + noise.fbm(x * 1.3 - 7, z * 1.3 + 21, 3) * 0.12;
  const hang = new Noise2D(seed + 29);
  const underside = (x: number, z: number): number | null => {
    const s = rim(x, z);
    if (s < 0.5) return null;
    const t = Math.min(1, (s - 0.5) / 0.42);
    // Deepest under the middle, craggy, with hanging ribs of rock.
    const depth = Math.pow(t, 0.65) * (2.4 + 1.8 * hang.fbm(x * 0.33, z * 0.33, 3)) + hang.ridged(x * 1.1, z * 1.1, 3) * 0.35 * t;
    return -0.92 - Math.max(0, depth);
  };

  const heightAt = (x: number, z: number) => {
    let sum = 0;
    let wsum = 0;
    let wm = 0, wh = 0, wb = 0, ws = 0, wv = 0, wwater = 0, wmag = 0;
    let isleH = 0, isleW = 0;
    sample(x, z, (t, h, w) => {
      sum += h * w;
      wsum += w;
      if (t !== 'void') { isleH += h * w; isleW += w; }
      if (t === 'mountain') wm += w;
      else if (t === 'hills') wh += w;
      else if (t === 'bedrock') wb += w;
      else if (t === 'shardspire') ws += w;
      else if (t === 'void') wv += w;
      else if (t === 'magma') wmag += w;
      if (TERRAIN[t].water) wwater += w;
    });
    if (wsum === 0) return outH;
    let h = sum / wsum;
    if (waterLevel != null) {
      // On a coast, the shoreline follows a wide, noisy land share instead of the hexes' zigzag,
      // faded into the plain blend well away from it so there is no seam where the coast begins.
      const [share, landH, seaH] = coastAt(x, z);
      const g = Math.min(1, Math.min(share, 1 - share) * 5);
      if (g > 0) {
        const s = share + noise.fbm(x * 1.1 + 40, z * 1.1 - 13, 3) * 0.1;
        // A sloping beach, not a step: the share runs from sea to land over most of a hex.
        const t = Math.min(1, Math.max(0, (s - 0.1) / 0.68));
        const coast = seaH + (Math.max(landH, 0.05) - seaH) * t * t * (3 - 2 * t);
        h += (coast - h) * g;
      }
    }
    wm /= wsum; wh /= wsum; wb /= wsum; ws /= wsum; wv /= wsum; wwater /= wsum; wmag /= wsum;
    const ridge = noise.ridged(x * 0.55, z * 0.55, 4);
    h += Math.pow(wm, 1.5) * (ridge * 1.9 - 0.3);
    h += wh * (noise.fbm(x * 0.9 + 3, z * 0.9, 3) * 0.28 + 0.06);
    h += Math.pow(wb, 1.3) * (ridge * 1.6 + noise.fbm(x * 1.7, z * 1.7, 2) * 0.4);
    h += Math.pow(ws, 1.4) * ridge * 1.2;
    h += wwater * noise.fbm(x * 0.4, z * 0.4, 2) * 0.15;
    h -= wmag * 0.05;
    h += (1 - wv) * (1 - wwater) * noise.fbm(x * 2.2, z * 2.2, 3) * 0.045;
    if (plane === 2) {
      // Only the islands' own heights: the void's would drag the rim down hex by hex.
      if (isleW > 0) h += isleH / isleW - sum / wsum;
      // The islands' rims: sheer, but along the same smooth, wandering line as a coast.
      const s = rim(x, z);
      const drop = Math.min(1, Math.max(0, (0.56 - s) / 0.1));
      h -= drop * drop * (3 - 2 * drop) * 3;
    } else if (wv > 0.5) h -= (wv - 0.5) * 6;
    return h;
  };

  const weightOf = (x: number, z: number, t: TerrainId) => {
    let wsum = 0;
    let wt = 0;
    sample(x, z, (tt, _h, w) => {
      wsum += w;
      if (tt === t) wt += w;
    });
    return wsum ? wt / wsum : 0;
  };

  return {
    plane,
    grid,
    terrain: terr,
    heightAt,
    standAt: (x, z) => (waterLevel == null ? heightAt(x, z) : Math.max(waterLevel, heightAt(x, z))),
    weightOf,
    warp,
    underside: plane === 2 ? underside : undefined,
    rimAt: plane === 2 ? rim : undefined,
    minX: -MARGIN,
    maxX: grid.worldWidth() + MARGIN,
    minZ: -MARGIN,
    maxZ: grid.worldHeight() + MARGIN,
    waterLevel,
  };
}

const ROCK: Record<PlaneId, THREE.Color> = {
  0: new THREE.Color(0x6e6a62),
  1: new THREE.Color(0x2a2220),
  2: new THREE.Color(0x4a4668),
};
const SNOW = new THREE.Color(0xf4f6fa);

/** Hex index at a point, clamped to the nearest edge hex outside the map (so fog matches the border). */
export function clampedHex(grid: Grid, x: number, z: number): number {
  const idx = grid.fromWorld(x, z);
  if (idx >= 0) return idx;
  const row = Math.max(0, Math.min(grid.height - 1, Math.round(z / 1.5)));
  const col = Math.max(0, Math.min(grid.width - 1, Math.round(x / SQRT3 - 0.5 * (row & 1))));
  return grid.index(col, row);
}

export function buildTerrainMesh(field: TerrainField, u: WorldUniforms, step = 0.26): THREE.Mesh {
  const { grid, terrain, plane } = field;
  const nx = Math.ceil((field.maxX - field.minX) / step) + 1;
  const nz = Math.ceil((field.maxZ - field.minZ) / (step * 0.866)) + 1;
  const count = nx * nz;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const hexIdx = new Float32Array(count);
  const glow = new Float32Array(count);
  const surf = new Float32Array(count * 2);
  const cnoise = new Noise2D(field.grid.width * 31 + plane);
  const tmp = new THREE.Color();
  const tmp2 = new THREE.Color();
  const outside = OUTSIDE[plane];

  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      // triangular lattice: offset odd rows
      const x = field.minX + i * step + (j & 1 ? step * 0.5 : 0);
      const z = field.minZ + j * step * 0.866;
      const h = field.heightAt(x, z);
      pos[k * 3] = x;
      pos[k * 3 + 1] = h;
      pos[k * 3 + 2] = z;
      hexIdx[k] = clampedHex(grid, x, z);
      // colour blend with sharper weights, on the same warped lattice as the heights
      const [wx, wz] = field.warp(x, z);
      const a = worldToAxial(wx, wz);
      let r = 0, g = 0, b = 0, ws = 0, wGlow = 0, sVeg = 0, sRock = 0;
      // Land and sea-bed colours kept apart: on a coast the height, not the hexes, says which shows.
      let rW = 0, gW = 0, bW = 0, wsW = 0, vW = 0, kW = 0;
      for (let dq = -1; dq <= 1; dq++) for (let dr = -1; dr <= 1; dr++) {
        if (dq + dr > 1 || dq + dr < -1) continue;
        const q = a.q + dq;
        const rr = a.r + dr;
        const d = Math.hypot(wx - SQRT3 * (q + rr / 2), wz - 1.5 * rr);
        const kk = 1.15 - d;
        if (kk <= 0) continue;
        const w = Math.pow(kk, 3.2);
        const o = axialToOffset(q, rr);
        const ti = grid.index(o.col, o.row);
        const t = ti < 0 ? outside : terrain[ti];
        const def = TERRAIN[t];
        const n = cnoise.fbm(x * 0.8 + q * 0.1, z * 0.8, 3) * 0.5 + 0.5;
        tmp.setHex(def.color).lerp(tmp2.setHex(def.color2), n);
        if (def.water && field.waterLevel != null) {
          rW += tmp.r * w;
          gW += tmp.g * w;
          bW += tmp.b * w;
          wsW += w;
          vW += SURFACE[t][0] * w;
          kW += SURFACE[t][1] * w;
          continue;
        }
        r += tmp.r * w;
        g += tmp.g * w;
        b += tmp.b * w;
        ws += w;
        sVeg += SURFACE[t][0] * w;
        sRock += SURFACE[t][1] * w;
        if (t === 'magma') wGlow += w;
        else if (t === 'crystal') wGlow += w * 0.12;
      }
      if (wsW > 0) {
        // Sea-bed below the waterline, the land's own colours above it.
        const sea = ws === 0 ? 1 : Math.min(1, Math.max(0, (0.04 - h) / 0.12));
        const fl = ws === 0 ? 0 : (1 - sea) / ws;
        const fw = sea / wsW;
        r = r * fl + rW * fw; g = g * fl + gW * fw; b = b * fl + bW * fw;
        sVeg = sVeg * fl + vW * fw; sRock = sRock * fl + kW * fw;
        wGlow *= fl;
        ws = 1;
      }
      tmp.setRGB(r / ws, g / ws, b / ws);
      // altitude-based tints
      if (plane === 0 && h > 1.5) tmp.lerp(SNOW, Math.min(1, (h - 1.5) * 1.4));
      if (plane === 1 && h > 1.6) tmp.lerp(ROCK[1], Math.min(1, (h - 1.6) * 0.8));
      // A strip of sand and shingle at the water's edge.
      if (plane === 0 && h < 0.12 && h > -0.1) tmp.lerp(new THREE.Color(0xb8ab80), 0.5 * (1 - Math.abs(h - 0.02) / 0.1));
      if (plane === 2 && h < -0.2) tmp.lerp(ROCK[2], Math.min(1, -h * 0.6));
      col[k * 3] = tmp.r;
      col[k * 3 + 1] = tmp.g;
      col[k * 3 + 2] = tmp.b;
      glow[k] = Math.min(1, wGlow / ws);
      surf[k * 2] = sVeg / ws;
      surf[k * 2 + 1] = sRock / ws;
    }
  }
  const index: number[] = [];
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      const b = a + 1;
      const c = a + nx;
      const d = c + 1;
      if (j & 1) {
        index.push(a, c, d, a, d, b);
      } else {
        index.push(a, c, b, b, c, d);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('hexIdx', new THREE.BufferAttribute(hexIdx, 1));
  geo.setAttribute('glow', new THREE.BufferAttribute(glow, 1));
  geo.setAttribute('surf', new THREE.BufferAttribute(surf, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  // slope-based rock colouring now that normals exist
  const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
  for (let k = 0; k < count; k++) {
    const slope = 1 - nrm.getY(k);
    if (slope > 0.25) {
      tmp.setRGB(col[k * 3], col[k * 3 + 1], col[k * 3 + 2]).lerp(ROCK[plane], Math.min(1, (slope - 0.25) * 2.2));
      col[k * 3] = tmp.r;
      col[k * 3 + 1] = tmp.g;
      col[k * 3 + 2] = tmp.b;
    }
  }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: plane === 2 ? 0.7 : 0.92, metalness: plane === 2 ? 0.08 : 0, emissive: new THREE.Color(0x000000) });
  patchWorldMaterial(mat, u, { terrain: true, glow: true, voidClip: plane === 2 ? -1.0 : undefined });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = plane === 1;
  mesh.name = 'terrain';
  return mesh;
}

/** The rock the Aether's islands hang from: one craggy mass under each island, meeting its cliffs at the rim. */
export function buildUndersideMesh(field: TerrainField, u: WorldUniforms, step = 0.3): THREE.Mesh | null {
  const under = field.underside;
  const rimAt = field.rimAt;
  if (!under || !rimAt) return null;
  const nx = Math.ceil((field.maxX - field.minX) / step) + 1;
  const nz = Math.ceil((field.maxZ - field.minZ) / step) + 1;
  const pos = new Float32Array(nx * nz * 3);
  const col = new Float32Array(nx * nz * 3);
  const hexIdx = new Float32Array(nx * nz);
  const rimS = new Float32Array(nx * nz);
  const top = new THREE.Color(0x5a547e);
  const deep = new THREE.Color(0x2c2846);
  const c = new THREE.Color();
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    const x = field.minX + i * step;
    const z = field.minZ + j * step;
    const y = under(x, z) ?? -0.92;
    rimS[k] = rimAt(x, z);
    pos[k * 3] = x;
    pos[k * 3 + 1] = y;
    pos[k * 3 + 2] = z;
    c.copy(top).lerp(deep, Math.min(1, (y + 0.92) / -3.5));
    const n = 0.88 + hash2(i, j, 41) * 0.24;
    col[k * 3] = c.r * n;
    col[k * 3 + 1] = c.g * n;
    col[k * 3 + 2] = c.b * n;
    hexIdx[k] = clampedHex(field.grid, x, z);
  }
  // Any triangle touching the rock; the outline itself is cut per pixel where the rim value crosses 0.5.
  const index: number[] = [];
  const near = (k: number) => rimS[k] >= 0.5;
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, cc = a + nx, d = cc + 1;
    // Wound to face down.
    if (near(a) || near(b) || near(cc)) index.push(a, b, cc);
    if (near(b) || near(d) || near(cc)) index.push(b, d, cc);
  }
  if (!index.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('hexIdx', new THREE.BufferAttribute(hexIdx, 1));
  geo.setAttribute('rimS', new THREE.BufferAttribute(rimS, 1));
  geo.setIndex(index);
  geo.computeVertexNormals();
  // Faintly lit from below by the aether itself.
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, emissive: new THREE.Color(0x0e2026) });
  patchWorldMaterial(mat, u, {});
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    base.call(mat, sh, r);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float rimS;\nvarying float vRimS;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRimS = rimS;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vRimS;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vRimS < 0.5) discard;');
  };
  mat.customProgramCacheKey = () => 'island-underside';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'underside';
  return mesh;
}
