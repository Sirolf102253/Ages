/**
 * Instanced scenery: trees, rocks, crystals, fungi, spires, clouds and the
 * rocky undersides of floating islands. Geometry is procedural low-poly.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hash2 } from '../core/rng';
import type { TerrainId } from '../core/data/terrain';
import type { GameState } from '../core/types';
import type { TerrainField } from './terrain';
import { patchWorldMaterial, type WorldUniforms } from './shaders';
import { sceneryGeo } from './figureAssets';

function colored(geo: THREE.BufferGeometry, color: number, jitter = 0): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.getAttribute('position').count;
  const c = new THREE.Color(color);
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = 1 + (jitter ? (hash2(i, 3, color) - 0.5) * jitter : 0);
    arr[i * 3] = c.r * v;
    arr[i * 3 + 1] = c.g * v;
    arr[i * 3 + 2] = c.b * v;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  if (g.getAttribute('uv')) g.deleteAttribute('uv');
  return g;
}

function jitterGeo(geo: THREE.BufferGeometry, amount: number, seed = 1): THREE.BufferGeometry {
  const p = geo.getAttribute('position') as THREE.BufferAttribute;
  // jitter by quantised position so shared vertices move together
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = Math.round(x * 100) * 7 + Math.round(y * 100) * 13 + Math.round(z * 100) * 29;
    p.setXYZ(i, x + (hash2(k, 1, seed) - 0.5) * amount, y + (hash2(k, 2, seed) - 0.5) * amount, z + (hash2(k, 3, seed) - 0.5) * amount);
  }
  geo.computeVertexNormals();
  return geo;
}

const T = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z);

export const PropGeo = {
  /** Blender-made trees when available (tools/blender/build_scenery.py), else the simple ones. */
  pine(): THREE.BufferGeometry {
    return sceneryGeo('tree_pine1') ?? PropGeo.pineSimple();
  },
  pine2(): THREE.BufferGeometry {
    return sceneryGeo('tree_pine2') ?? PropGeo.pineSimple();
  },
  broadleaf(): THREE.BufferGeometry {
    return sceneryGeo('tree_broadleaf1') ?? PropGeo.broadleafSimple();
  },
  broadleaf2(): THREE.BufferGeometry {
    return sceneryGeo('tree_broadleaf2') ?? PropGeo.broadleafSimple();
  },
  deadTree(): THREE.BufferGeometry {
    return sceneryGeo('tree_dead1') ?? PropGeo.deadTreeSimple();
  },
  deadTree2(): THREE.BufferGeometry {
    return sceneryGeo('tree_dead2') ?? PropGeo.deadTreeSimple();
  },
  shrub(): THREE.BufferGeometry {
    return sceneryGeo('shrub1') ?? PropGeo.rock();
  },
  heather(): THREE.BufferGeometry {
    return sceneryGeo('shrub2') ?? PropGeo.rock();
  },
  pineSimple(): THREE.BufferGeometry {
    return mergeGeometries([
      colored(T(new THREE.CylinderGeometry(0.035, 0.05, 0.22, 5), 0, 0.11, 0), 0x2e241c),
      colored(jitterGeo(T(new THREE.ConeGeometry(0.22, 0.42, 7), 0, 0.38, 0), 0.04, 2), 0x1e2618, 0.25),
      colored(jitterGeo(T(new THREE.ConeGeometry(0.16, 0.34, 7), 0, 0.6, 0), 0.03, 3), 0x25301d, 0.25),
    ])!;
  },
  broadleafSimple(): THREE.BufferGeometry {
    return mergeGeometries([
      colored(T(new THREE.CylinderGeometry(0.04, 0.06, 0.26, 5), 0, 0.13, 0), 0x2e241c),
      colored(jitterGeo(T(new THREE.IcosahedronGeometry(0.24, 0), 0, 0.42, 0), 0.08, 4), 0x343a20, 0.3),
      colored(jitterGeo(T(new THREE.IcosahedronGeometry(0.16, 0), 0.12, 0.52, 0.05), 0.05, 5), 0x40421f, 0.3),
    ])!;
  },
  /** A blasted, leafless tree: a crooked trunk and a few bare limbs. */
  deadTreeSimple(): THREE.BufferGeometry {
    const bark = 0x2a221c;
    const parts: THREE.BufferGeometry[] = [colored(T(new THREE.CylinderGeometry(0.022, 0.045, 0.46, 5), 0, 0.23, 0).rotateZ(0.08), bark, 0.2)];
    for (let i = 0; i < 4; i++) {
      const len = 0.16 + hash2(i, 41) * 0.12;
      const limb = new THREE.CylinderGeometry(0.006, 0.016, len, 4).translate(0, len / 2, 0);
      limb.rotateZ(0.6 + hash2(i, 42) * 0.5).rotateY(i * 1.7 + hash2(i, 43));
      parts.push(colored(limb.translate(0.02, 0.24 + i * 0.05, 0), bark, 0.2));
    }
    return mergeGeometries(parts)!;
  },
  rock(): THREE.BufferGeometry {
    return colored(jitterGeo(new THREE.DodecahedronGeometry(0.16, 0), 0.08, 9).scale(1, 0.7, 1), 0xffffff, 0.25);
  },
  boulder(): THREE.BufferGeometry {
    return colored(jitterGeo(new THREE.DodecahedronGeometry(0.34, 1), 0.14, 11).scale(1, 0.85, 1), 0xffffff, 0.2);
  },
  mushroom(): THREE.BufferGeometry {
    // A clump: one tall cap and two small ones, leaning, with pale stems, dark gills and glowing spots,
    // so they read as a fungus forest from above rather than as discs.
    const parts: THREE.BufferGeometry[] = [];
    const one = (x: number, z: number, h: number, r: number, lean: number, turn: number, seed: number) => {
      const bits: THREE.BufferGeometry[] = [];
      const stem = new THREE.LatheGeometry([[0.05, 0], [0.065, 0.03], [0.045, 0.1], [0.036, h * 0.6], [0.03, h]].map(([a, b]) => new THREE.Vector2(a * (0.5 + r * 2.5), b)), 6);
      bits.push(colored(stem, 0xc8bca2));
      const cap = new THREE.LatheGeometry([[r * 0.94, h - r * 0.04], [r, h + r * 0.1], [r * 0.8, h + r * 0.36], [r * 0.45, h + r * 0.56], [0.001, h + r * 0.62]].map(([a, b]) => new THREE.Vector2(a, b)), 9);
      bits.push(colored(cap, 0xffffff, 0.12));
      bits.push(colored(new THREE.CircleGeometry(r * 0.94, 9).rotateX(Math.PI / 2).translate(0, h - r * 0.04, 0), 0x4a3a34));
      for (let i = 0; i < 5; i++) {
        const a = hash2(i, seed, 1) * Math.PI * 2;
        const d = r * (0.25 + hash2(i, seed, 2) * 0.45);
        const y = h + r * 0.62 - (d / r) * (d / r) * r * 0.45;
        // The spots glow brightest: their colour is lifted above white.
        const spot = colored(new THREE.IcosahedronGeometry(r * (0.08 + hash2(i, seed, 3) * 0.05), 0).translate(Math.cos(a) * d, y, Math.sin(a) * d), 0xffffff);
        const c = spot.getAttribute('color') as THREE.BufferAttribute;
        for (let k = 0; k < c.array.length; k++) (c.array as Float32Array)[k] *= 2.2;
        bits.push(spot);
      }
      const g = mergeGeometries(bits)!;
      g.rotateZ(lean).rotateY(turn).translate(x, 0, z);
      parts.push(g);
    };
    one(0, 0, 0.44, 0.2, 0.12, 0, 1);
    one(0.17, 0.08, 0.22, 0.1, -0.35, 1.3, 2);
    one(-0.12, 0.15, 0.16, 0.075, 0.4, 2.6, 3);
    return mergeGeometries(parts)!;
  },
  crystal(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.OctahedronGeometry(0.1, 0).scale(0.7, 2.6 - i * 0.4, 0.7);
      g.rotateZ((hash2(i, 1) - 0.5) * 0.7);
      g.rotateX((hash2(i, 2) - 0.5) * 0.7);
      parts.push(colored(T(g, (hash2(i, 3) - 0.5) * 0.25, 0.2, (hash2(i, 4) - 0.5) * 0.25), 0xffffff));
    }
    return mergeGeometries(parts)!;
  },
  spire(): THREE.BufferGeometry {
    return colored(jitterGeo(T(new THREE.ConeGeometry(0.16, 1.1, 5), 0, 0.5, 0), 0.06, 7), 0xffffff, 0.2);
  },
  reed(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) {
      const g = new THREE.ConeGeometry(0.018, 0.3 + hash2(i, 9) * 0.15, 3);
      g.rotateZ((hash2(i, 1) - 0.5) * 0.4);
      parts.push(colored(T(g, (hash2(i, 3) - 0.5) * 0.18, 0.15, (hash2(i, 4) - 0.5) * 0.18), 0x7a8a4a));
    }
    return mergeGeometries(parts)!;
  },
  cloud(): THREE.BufferGeometry {
    return mergeGeometries([
      colored(jitterGeo(new THREE.IcosahedronGeometry(0.22, 1), 0.05, 2), 0xffffff),
      colored(jitterGeo(T(new THREE.IcosahedronGeometry(0.16, 1), 0.2, -0.03, 0.05), 0.05, 3), 0xffffff),
      colored(jitterGeo(T(new THREE.IcosahedronGeometry(0.14, 1), -0.18, -0.04, -0.06), 0.05, 4), 0xffffff),
    ])!.scale(1, 0.6, 1);
  },
  underside(): THREE.BufferGeometry {
    // Inverted cone: flat top at y = 0, apex at y = -1. Jitter only below the rim.
    const g = new THREE.ConeGeometry(1.05, 1, 7, 4).rotateX(Math.PI).translate(0, -0.5, 0);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (y > -0.05) continue;
      const k = Math.round(x * 100) * 7 + Math.round(y * 100) * 13 + Math.round(z * 100) * 29;
      const j = 0.25 * Math.min(1, -y * 2);
      p.setXYZ(i, x + (hash2(k, 1, 13) - 0.5) * j, y + (hash2(k, 2, 13) - 0.5) * j * 0.5, z + (hash2(k, 3, 13) - 0.5) * j);
    }
    const ng = g.toNonIndexed();
    if (ng.getAttribute('uv')) ng.deleteAttribute('uv');
    const pp = ng.getAttribute('position');
    const carr = new Float32Array(pp.count * 3);
    const top = new THREE.Color(0x5a5070);
    const bot = new THREE.Color(0x1a1428);
    const c = new THREE.Color();
    for (let i = 0; i < pp.count; i++) {
      c.copy(top).lerp(bot, Math.min(1, -pp.getY(i)));
      carr[i * 3] = c.r;
      carr[i * 3 + 1] = c.g;
      carr[i * 3 + 2] = c.b;
    }
    ng.setAttribute('color', new THREE.BufferAttribute(carr, 3));
    ng.computeVertexNormals();
    return ng;
  },
  stalagmite(): THREE.BufferGeometry {
    return colored(jitterGeo(T(new THREE.ConeGeometry(0.22, 0.9, 6, 2), 0, 0.45, 0), 0.08, 17), 0x3a302a, 0.2);
  },
  coral(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [colored(T(new THREE.CylinderGeometry(0.03, 0.05, 0.2, 5), 0, 0.1, 0), 0x3a3050)];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const lean = 0.35 + hash2(i, 2) * 0.35;
      const len = 0.25 + hash2(i, 3) * 0.2;
      const g = new THREE.CylinderGeometry(0.012, 0.022, len, 4).translate(0, len / 2, 0);
      g.rotateZ(lean);
      g.rotateY(a);
      parts.push(colored(T(g, 0, 0.18, 0), 0xffffff));
      const tip = new THREE.IcosahedronGeometry(0.03, 0);
      tip.translate(-Math.sin(lean) * len, len * Math.cos(lean), 0).rotateY(a);
      parts.push(colored(T(tip, 0, 0.18, 0), 0xffffff));
    }
    return mergeGeometries(parts)!;
  },
  monolith(): THREE.BufferGeometry {
    const g = new THREE.BoxGeometry(0.16, 1, 0.12, 1, 3, 1).translate(0, 0.5, 0);
    g.rotateZ((hash2(1, 2) - 0.5) * 0.3);
    return colored(jitterGeo(g, 0.03, 21), 0xffffff, 0.15);
  },
  aethertree(): THREE.BufferGeometry {
    return mergeGeometries([
      colored(T(new THREE.CylinderGeometry(0.03, 0.05, 0.4, 5), 0, 0.2, 0), 0x3a3050),
      colored(T(new THREE.OctahedronGeometry(0.2, 0).scale(1, 1.4, 1), 0, 0.55, 0), 0xffffff),
    ])!;
  },
};

export interface PropSpec {
  geo: () => THREE.BufferGeometry;
  material: 'std' | 'glow';
  perTile: [number, number];
  scale: [number, number];
  tint: number[];
  emissive?: number;
  clear?: number;
  yOffset?: number;
  castShadow?: boolean;
}

/** The scenery each terrain grows, per map hex (the battle's surroundings use it too). */
export const PROP_SPECS: Partial<Record<TerrainId, PropSpec[]>> = {
  forest: [
    { geo: PropGeo.pine, material: 'std', perTile: [2, 3], scale: [0.85, 1.35], tint: [0xffffff, 0xd8d8c8, 0xc8ccb8], castShadow: true },
    { geo: PropGeo.pine2, material: 'std', perTile: [1, 2], scale: [0.8, 1.3], tint: [0xffffff, 0xd0d4c4], castShadow: true },
    { geo: PropGeo.broadleaf, material: 'std', perTile: [1, 2], scale: [0.8, 1.3], tint: [0xffffff, 0xe0d8c0, 0xc8c4a8], castShadow: true },
    { geo: PropGeo.broadleaf2, material: 'std', perTile: [1, 2], scale: [0.8, 1.25], tint: [0xffffff, 0xd8d0b4], castShadow: true },
    { geo: PropGeo.deadTree, material: 'std', perTile: [0, 1], scale: [0.9, 1.3], tint: [0xffffff], castShadow: true },
  ],
  grass: [
    { geo: PropGeo.broadleaf2, material: 'std', perTile: [0, 1], scale: [0.7, 1], tint: [0xffffff, 0xd8d0b0], castShadow: true },
    { geo: PropGeo.deadTree2, material: 'std', perTile: [0, 1], scale: [0.8, 1.1], tint: [0xffffff], castShadow: true },
    { geo: PropGeo.shrub, material: 'std', perTile: [0, 2], scale: [0.8, 1.3], tint: [0xffffff, 0xd0c8b0] },
  ],
  plains: [
    { geo: PropGeo.rock, material: 'std', perTile: [0, 1], scale: [0.6, 1], tint: [0x6a6458] },
    { geo: PropGeo.deadTree, material: 'std', perTile: [0, 1], scale: [0.7, 1.2], tint: [0xffffff, 0xc8c0b0], castShadow: true },
    { geo: PropGeo.heather, material: 'std', perTile: [2, 4], scale: [0.8, 1.4], tint: [0xffffff, 0xc8b8b8] },
  ],
  hills: [
    { geo: PropGeo.rock, material: 'std', perTile: [1, 3], scale: [0.8, 1.5], tint: [0x625e52, 0x56524a] },
    { geo: PropGeo.pine, material: 'std', perTile: [0, 2], scale: [0.7, 1], tint: [0xffffff], castShadow: true },
  ],
  mountain: [{ geo: PropGeo.boulder, material: 'std', perTile: [1, 2], scale: [0.7, 1.2], tint: [0x625e58, 0x56524e], castShadow: true }],
  tundra: [
    { geo: PropGeo.pine, material: 'std', perTile: [0, 2], scale: [0.7, 1.1], tint: [0xa8b0aa, 0x949c98], castShadow: true },
    { geo: PropGeo.deadTree2, material: 'std', perTile: [0, 1], scale: [0.7, 1], tint: [0xb0b0aa], castShadow: true },
    { geo: PropGeo.rock, material: 'std', perTile: [0, 2], scale: [0.6, 1], tint: [0x8c9294] },
  ],
  swamp: [
    { geo: PropGeo.reed, material: 'std', perTile: [3, 5], scale: [0.8, 1.2], tint: [0x8a8a68, 0x6e7050] },
    { geo: PropGeo.deadTree, material: 'std', perTile: [1, 2], scale: [0.8, 1.3], tint: [0xffffff, 0xb8b0a0], castShadow: true },
    { geo: PropGeo.shrub, material: 'std', perTile: [0, 2], scale: [0.7, 1.1], tint: [0xb0b098] },
  ],
  desert: [{ geo: PropGeo.rock, material: 'std', perTile: [0, 2], scale: [0.6, 1.1], tint: [0x8a7658, 0x7a6850] }],
  cavern: [{ geo: PropGeo.rock, material: 'std', perTile: [1, 2], scale: [0.6, 1.2], tint: [0x6a5a50, 0x5a4c44] }],
  fungal: [
    // Sickly bioluminescence: bone, bruise and gangrene rather than candy colours.
    { geo: PropGeo.mushroom, material: 'glow', perTile: [1, 3], scale: [0.8, 1.8], tint: [0xa08e66, 0x7c6290, 0x6e905e, 0x98644e], emissive: 0.36, castShadow: true },
  ],
  crystal: [{ geo: PropGeo.crystal, material: 'glow', perTile: [2, 4], scale: [0.8, 1.5], tint: [0x4a8aa0, 0x6a9aa8, 0x7a6aa0], emissive: 0.75 }],
  bedrock: [{ geo: PropGeo.stalagmite, material: 'std', perTile: [1, 3], scale: [0.8, 1.6], tint: [0xffffff, 0xd0c0b0], castShadow: true }],
  magma: [{ geo: PropGeo.rock, material: 'std', perTile: [1, 2], scale: [0.5, 0.9], tint: [0x2a1a16] }],
  starglass: [{ geo: PropGeo.rock, material: 'std', perTile: [1, 2], scale: [0.6, 1.2], tint: [0x4a4a58, 0x5a5048] }],
  aethergrove: [{ geo: PropGeo.coral, material: 'glow', perTile: [3, 5], scale: [0.8, 1.5], tint: [0x5aa898, 0x6e64a0, 0x9a6a80], emissive: 0.38, castShadow: true }],
  cloudmoor: [{ geo: PropGeo.cloud, material: 'std', perTile: [1, 3], scale: [0.7, 1.3], tint: [0xa8a4b0, 0x9894a8], yOffset: 0.12 }],
  shardspire: [{ geo: PropGeo.monolith, material: 'std', perTile: [2, 3], scale: [0.6, 1.2], tint: [0x3a3a46, 0x2e2e38], castShadow: true }],
};

export class PropLayer {
  readonly group = new THREE.Group();
  private meshes: { mesh: THREE.InstancedMesh; tiles: Int32Array }[] = [];

  constructor(state: GameState, field: TerrainField, u: WorldUniforms) {
    const { grid, terrain } = field;
    // Smooth shading: the Blender trees carry their own normals; faceted rocks keep hard edges.
    const stdMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    patchWorldMaterial(stdMat, u, { instanced: true, discardUnexplored: true });
    const occupied = new Set<number>();
    for (const c of Object.values(state.cities)) if (c.plane === field.plane) occupied.add(c.tile);
    for (const s of Object.values(state.sites)) if (s.plane === field.plane) occupied.add(s.tile);
    for (const s of state.seams) if (s.planes.includes(field.plane)) occupied.add(s.tile);

    const byKey = new Map<string, { spec: PropSpec; mats: THREE.Matrix4[]; tiles: number[]; colors: THREE.Color[] }>();
    const tmpM = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    for (let t = 0; t < grid.size; t++) {
      const specs = PROP_SPECS[terrain[t]];
      if (!specs) continue;
      const c = grid.center(t);
      const occ = occupied.has(t);
      specs.forEach((spec, si) => {
        const key = `${terrain[t]}:${si}`;
        let bucket = byKey.get(key);
        if (!bucket) {
          bucket = { spec, mats: [], tiles: [], colors: [] };
          byKey.set(key, bucket);
        }
        const n = spec.perTile[0] + Math.floor(hash2(t, si, 77) * (spec.perTile[1] - spec.perTile[0] + 1));
        for (let k = 0; k < n; k++) {
          const ang = hash2(t, k * 3 + si, 1) * Math.PI * 2;
          const rad = Math.sqrt(hash2(t, k * 3 + si, 2)) * 0.78;
          if (occ && rad < 0.55) continue;
          const x = c.x + Math.cos(ang) * rad;
          const z = c.z + Math.sin(ang) * rad;
          const y = field.heightAt(x, z);
          if (field.waterLevel != null && y < 0.03) continue;
          if (field.plane === 2 && y < -0.3) continue;
          const s = spec.scale[0] + hash2(t, k, 5) * (spec.scale[1] - spec.scale[0]);
          e.set((hash2(t, k, 6) - 0.5) * 0.15, hash2(t, k, 7) * Math.PI * 2, (hash2(t, k, 8) - 0.5) * 0.15);
          q.setFromEuler(e);
          tmpM.compose(new THREE.Vector3(x, y + (spec.yOffset ?? 0) - 0.02, z), q, new THREE.Vector3(s, s, s));
          bucket.mats.push(tmpM.clone());
          bucket.tiles.push(t);
          bucket.colors.push(new THREE.Color(spec.tint[Math.floor(hash2(t, k, 9) * spec.tint.length)]));
        }
      });
    }

    for (const [, b] of byKey) {
      if (b.mats.length === 0) continue;
      let mat: THREE.MeshStandardMaterial = stdMat;
      if (b.spec.material === 'glow') {
        mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.1, flatShading: true, emissive: new THREE.Color(0xffffff), emissiveIntensity: b.spec.emissive ?? 1 });
        // instance colour drives emissive tint too
        patchWorldMaterial(mat, u, { instanced: true, discardUnexplored: true });
        const prev = mat.onBeforeCompile;
        mat.onBeforeCompile = (sh, r) => {
          prev(sh, r);
          sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;');
        };
        mat.customProgramCacheKey = () => 'prop-glow';
      }
      this.addInstanced(b.spec.geo(), mat, b.mats, b.tiles, b.colors, !!b.spec.castShadow);
    }

    if (field.plane === 2) this.buildUndersides(field, stdMat);
  }

  private addInstanced(geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[], tiles: number[], colors: THREE.Color[], cast: boolean) {
    const mesh = new THREE.InstancedMesh(geo, mat, mats.length);
    const hex = new Float32Array(mats.length);
    mats.forEach((m, i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, colors[i]);
      hex[i] = tiles[i];
    });
    geo.setAttribute('instHex', new THREE.InstancedBufferAttribute(hex, 1));
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.meshes.push({ mesh, tiles: Int32Array.from(tiles) });
  }

  /** Glowing crystals hanging from the rock under the islands (the rock itself is the terrain's underside mesh). */
  private buildUndersides(field: TerrainField, mat: THREE.Material) {
    const { grid, terrain } = field;
    const crystalM: THREE.Matrix4[] = [];
    const crystalT: number[] = [];
    const crystalC: THREE.Color[] = [];
    for (let t = 0; t < grid.size; t++) {
      if (terrain[t] === 'void' || hash2(t, 5, 3) >= 0.35) continue;
      const c = grid.center(t);
      const x = c.x + (hash2(t, 6, 3) - 0.5) * 0.8;
      const z = c.z + (hash2(t, 7, 3) - 0.5) * 0.8;
      const y = field.underside?.(x, z);
      if (y == null || y > -1.3) continue;
      crystalM.push(new THREE.Matrix4().compose(
        new THREE.Vector3(x, y + 0.1, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0)),
        new THREE.Vector3(1.4, 1.6, 1.4),
      ));
      crystalT.push(t);
      crystalC.push(new THREE.Color(hash2(t, 8, 3) < 0.5 ? 0x70e0ff : 0xc080ff));
    }
    if (crystalM.length) {
      const glow = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 1.6, roughness: 0.3, flatShading: true });
      const u = (mat as THREE.MeshStandardMaterial).onBeforeCompile;
      glow.onBeforeCompile = (sh, r) => {
        u.call(mat, sh, r);
        sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;');
      };
      glow.customProgramCacheKey = () => 'underside-glow';
      this.addInstanced(PropGeo.crystal(), glow, crystalM, crystalT, crystalC, false);
    }
  }

  /** Hide scenery on a tile (e.g. a city was founded there). */
  clearTile(tile: number) {
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const { mesh, tiles } of this.meshes) {
      let changed = false;
      for (let i = 0; i < tiles.length; i++) if (tiles[i] === tile) {
        mesh.setMatrixAt(i, zero);
        changed = true;
      }
      if (changed) mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
