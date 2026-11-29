/** Railway track draped over the terrain: ballast, sleepers and twin rails. */
import * as THREE from 'three';
import type { PlaneId } from '../core/data/terrain';
import type { GameState } from '../core/types';
import { gridOf } from '../core/state';
import { clampedHex, type TerrainField } from './terrain';
import { patchWorldMaterial, type WorldUniforms } from './shaders';

const BALLAST = new THREE.Color(0x6a645a);
const SLEEPER = new THREE.Color(0x4a3424);
const IRON = new THREE.Color(0x2e2e34);

export function railCount(state: GameState, plane: PlaneId): number {
  let n = 0;
  for (const r of state.planes[plane].rail) n += r;
  return n;
}

export function buildRailMesh(state: GameState, field: TerrainField, u: WorldUniforms): THREE.Mesh | null {
  const grid = gridOf(state);
  const rail = state.planes[field.plane].rail;
  const pos: number[] = [];
  const col: number[] = [];
  const hex: number[] = [];
  const h = (x: number, z: number) => field.heightAt(x, z) + 0.03;
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, color: THREE.Color) => {
    for (const v of [a, b, c, a, c, d]) {
      pos.push(v.x, v.y, v.z);
      col.push(color.r, color.g, color.b);
      hex.push(clampedHex(grid, v.x, v.z));
    }
  };
  for (let t = 0; t < grid.size; t++) {
    if (!rail[t]) continue;
    for (const n of grid.neighbors(t)) {
      if (n < t || !rail[n]) continue;
      const A = grid.center(t);
      const B = grid.center(n);
      const dx = B.x - A.x;
      const dz = B.z - A.z;
      const len = Math.hypot(dx, dz);
      const ux = dx / len;
      const uz = dz / len;
      const px = -uz;
      const pz = ux;
      const steps = 10;
      const at = (k: number, off: number, lift = 0) => {
        const x = A.x + dx * k + px * off;
        const z = A.z + dz * k + pz * off;
        return new THREE.Vector3(x, h(x, z) + lift, z);
      };
      for (let i = 0; i < steps; i++) {
        const k0 = i / steps;
        const k1 = (i + 1) / steps;
        // ballast bed
        quad(at(k0, -0.16), at(k0, 0.16), at(k1, 0.16), at(k1, -0.16), BALLAST);
        // twin rails
        for (const o of [-0.065, 0.065]) quad(at(k0, o - 0.013, 0.025), at(k0, o + 0.013, 0.025), at(k1, o + 0.013, 0.025), at(k1, o - 0.013, 0.025), IRON);
      }
      // sleepers
      const ties = Math.floor(len / 0.13);
      for (let i = 0; i < ties; i++) {
        const k = (i + 0.5) / ties;
        const w = 0.022 / len;
        quad(at(k - w, -0.11, 0.012), at(k - w, 0.11, 0.012), at(k + w, 0.11, 0.012), at(k + w, -0.11, 0.012), SLEEPER);
      }
    }
  }
  if (!pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('hexIdx', new THREE.Float32BufferAttribute(hex, 1));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.15, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
  patchWorldMaterial(mat, u, { discardUnexplored: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'rails';
  return mesh;
}
