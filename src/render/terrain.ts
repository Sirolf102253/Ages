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

  const sample = (x: number, z: number, fn: (t: TerrainId, h: number, w: number) => void) => {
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

  const heightAt = (x: number, z: number) => {
    let sum = 0;
    let wsum = 0;
    let wm = 0, wh = 0, wb = 0, ws = 0, wv = 0, wwater = 0, wmag = 0;
    sample(x, z, (t, h, w) => {
      sum += h * w;
      wsum += w;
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
    wm /= wsum; wh /= wsum; wb /= wsum; ws /= wsum; wv /= wsum; wwater /= wsum; wmag /= wsum;
    const ridge = noise.ridged(x * 0.55, z * 0.55, 4);
    h += Math.pow(wm, 1.5) * (ridge * 1.9 - 0.3);
    h += wh * (noise.fbm(x * 0.9 + 3, z * 0.9, 3) * 0.28 + 0.06);
    h += Math.pow(wb, 1.3) * (ridge * 1.6 + noise.fbm(x * 1.7, z * 1.7, 2) * 0.4);
    h += Math.pow(ws, 1.4) * ridge * 1.2;
    h += wwater * noise.fbm(x * 0.4, z * 0.4, 2) * 0.15;
    h -= wmag * 0.05;
    h += (1 - wv) * (1 - wwater) * noise.fbm(x * 2.2, z * 2.2, 3) * 0.045;
    if (wv > 0.5) h -= (wv - 0.5) * 6;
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

  // The Surface has its oceans, and the Hollow Earth may have the Lightless Sea.
  const waterLevel = plane === 0 || (plane === 1 && terr.some((t) => t === 'undersea')) ? 0 : null;
  return {
    plane,
    grid,
    terrain: terr,
    heightAt,
    standAt: (x, z) => (waterLevel == null ? heightAt(x, z) : Math.max(waterLevel, heightAt(x, z))),
    weightOf,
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
      // colour blend with sharper weights
      const a = worldToAxial(x, z);
      let r = 0, g = 0, b = 0, ws = 0, wGlow = 0, sVeg = 0, sRock = 0;
      for (let dq = -1; dq <= 1; dq++) for (let dr = -1; dr <= 1; dr++) {
        if (dq + dr > 1 || dq + dr < -1) continue;
        const q = a.q + dq;
        const rr = a.r + dr;
        const d = Math.hypot(x - SQRT3 * (q + rr / 2), z - 1.5 * rr);
        const kk = 1.15 - d;
        if (kk <= 0) continue;
        const w = Math.pow(kk, 3.2);
        const o = axialToOffset(q, rr);
        const ti = grid.index(o.col, o.row);
        const t = ti < 0 ? outside : terrain[ti];
        const def = TERRAIN[t];
        const n = cnoise.fbm(x * 0.8 + q * 0.1, z * 0.8, 3) * 0.5 + 0.5;
        tmp.setHex(def.color).lerp(tmp2.setHex(def.color2), n);
        r += tmp.r * w;
        g += tmp.g * w;
        b += tmp.b * w;
        ws += w;
        sVeg += SURFACE[t][0] * w;
        sRock += SURFACE[t][1] * w;
        if (t === 'magma') wGlow += w;
        else if (t === 'crystal') wGlow += w * 0.12;
      }
      tmp.setRGB(r / ws, g / ws, b / ws);
      // altitude-based tints
      if (plane === 0 && h > 1.5) tmp.lerp(SNOW, Math.min(1, (h - 1.5) * 1.4));
      if (plane === 1 && h > 1.6) tmp.lerp(ROCK[1], Math.min(1, (h - 1.6) * 0.8));
      if (plane === 0 && h < 0.08 && h > -0.25) tmp.lerp(new THREE.Color(0xcfc08a), 0.55 * (1 - Math.abs(h + 0.08) / 0.17));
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
