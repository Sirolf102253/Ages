/**
 * Procedural models. Units are stylised "miniatures" assembled from simple
 * shapes according to their ModelSpec; cities follow each race's architecture.
 * Parts are merged per material so each model costs only a few draw calls.
 * Replacing these with authored glTF models later only touches this file.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hash2 } from '../core/rng';
import { RACES, type RaceId } from '../core/data/races';
import { cityTier } from '../core/data/buildings';
import { THREAD_INFO } from '../core/data/spells';
import { unitDef, type ModelSpec } from '../core/data/units';
import type { City, Site } from '../core/types';

// ───────────────────────── materials ─────────────────────────

const matCache = new Map<string, THREE.MeshStandardMaterial>();
export function mat(color: number, o: { emissive?: number; ei?: number; metal?: number; rough?: number; opacity?: number } = {}): THREE.MeshStandardMaterial {
  const key = `${color}|${o.emissive ?? -1}|${o.ei ?? 1}|${o.metal ?? 0}|${o.rough ?? 0.7}|${o.opacity ?? 1}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: o.rough ?? 0.7,
      metalness: o.metal ?? 0,
      flatShading: true,
      emissive: o.emissive != null ? new THREE.Color(o.emissive) : new THREE.Color(0),
      emissiveIntensity: o.ei ?? 1,
      transparent: (o.opacity ?? 1) < 1,
      opacity: o.opacity ?? 1,
      depthWrite: (o.opacity ?? 1) >= 1,
    });
    matCache.set(key, m);
  }
  return m;
}

class Builder {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private m = new THREE.Matrix4();
  add(geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): this {
    this.m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(this.m);
    if (g.getAttribute('uv')) g.deleteAttribute('uv');
    let list = this.parts.get(material);
    if (!list) this.parts.set(material, (list = []));
    list.push(g);
    return this;
  }
  /** Append another builder's parts transformed. */
  merge(other: Builder, x = 0, y = 0, z = 0, s = 1, ry = 0): this {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(s, s, s));
    for (const [mtl, geos] of other.parts) {
      let list = this.parts.get(mtl);
      if (!list) this.parts.set(mtl, (list = []));
      for (const g of geos) list.push(g.clone().applyMatrix4(m));
    }
    return this;
  }
  build(shadow = true): THREE.Group {
    const g = new THREE.Group();
    for (const [mtl, geos] of this.parts) {
      const merged = mergeGeometries(geos);
      if (!merged) continue;
      merged.computeVertexNormals();
      const mesh = new THREE.Mesh(merged, mtl);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    return g;
  }
}

const G = {
  box: (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d),
  cyl: (rt: number, rb: number, h: number, s = 7) => new THREE.CylinderGeometry(rt, rb, h, s),
  cone: (r: number, h: number, s = 7) => new THREE.ConeGeometry(r, h, s),
  sph: (r: number, w = 8, h = 6) => new THREE.SphereGeometry(r, w, h),
  ico: (r: number, d = 0) => new THREE.IcosahedronGeometry(r, d),
  oct: (r: number) => new THREE.OctahedronGeometry(r, 0),
  tor: (r: number, t: number, a = Math.PI * 2) => new THREE.TorusGeometry(r, t, 5, 12, a),
  dode: (r: number) => new THREE.DodecahedronGeometry(r, 0),
};

// ───────────────────────── unit figures ─────────────────────────

interface FigureCtx {
  b: Builder;
  spec: ModelSpec;
  owner: number;
  skin: THREE.Material;
  body: THREE.Material;
  trim: THREE.Material;
  metal: THREE.Material;
  ownerMat: THREE.Material;
  glow: THREE.Material | null;
}

function weapon(c: FigureCtx, x: number, y: number, z: number, s = 1) {
  const { b } = c;
  switch (c.spec.weapon) {
    case 'sword':
      b.add(G.box(0.025 * s, 0.26 * s, 0.012 * s), c.metal, x, y + 0.1 * s, z, 0.2);
      b.add(G.box(0.08 * s, 0.018 * s, 0.02 * s), c.trim, x, y - 0.03 * s, z);
      break;
    case 'spear':
    case 'lance':
      b.add(G.cyl(0.01 * s, 0.01 * s, 0.62 * s, 4), mat(0x6a4a2a), x, y + 0.1 * s, z, c.spec.weapon === 'lance' ? 1.1 : 0.12);
      b.add(G.cone(0.025 * s, 0.09 * s, 4), c.metal, x, y + 0.44 * s, z + (c.spec.weapon === 'lance' ? 0.27 : 0.04) * s, c.spec.weapon === 'lance' ? 1.1 : 0.12);
      break;
    case 'axe':
      b.add(G.cyl(0.012 * s, 0.012 * s, 0.32 * s, 4), mat(0x6a4a2a), x, y + 0.06 * s, z, 0.15);
      b.add(G.box(0.1 * s, 0.08 * s, 0.015 * s), c.metal, x + 0.04 * s, y + 0.2 * s, z + 0.02 * s, 0.15);
      break;
    case 'hammer':
      b.add(G.cyl(0.012 * s, 0.012 * s, 0.34 * s, 4), mat(0x5a3a2a), x, y + 0.06 * s, z, 0.1);
      b.add(G.box(0.12 * s, 0.07 * s, 0.07 * s), c.metal, x, y + 0.22 * s, z + 0.02 * s, 0.1);
      break;
    case 'bow':
      b.add(G.tor(0.15 * s, 0.01 * s, Math.PI), mat(0x6a4a2a), x, y + 0.08 * s, z + 0.03 * s, 0, Math.PI / 2, Math.PI / 2);
      break;
    case 'crossbow':
      b.add(G.box(0.03 * s, 0.03 * s, 0.2 * s), mat(0x5a3a2a), x - 0.05 * s, y + 0.02 * s, z + 0.08 * s);
      b.add(G.box(0.2 * s, 0.02 * s, 0.02 * s), c.metal, x - 0.05 * s, y + 0.02 * s, z + 0.16 * s);
      break;
    case 'staff':
      b.add(G.cyl(0.012 * s, 0.014 * s, 0.56 * s, 5), mat(0x4a3424), x, y + 0.12 * s, z);
      b.add(G.ico(0.045 * s, 0), c.glow ?? c.trim, x, y + 0.42 * s, z);
      break;
  }
}

/** A standing humanoid at origin, ~0.42 tall at s = 1. */
function humanoid(c: FigureCtx, s = 1, opts: { robe?: boolean; armored?: boolean; noWeapon?: boolean } = {}) {
  const { b, spec } = c;
  const legH = 0.15 * s;
  if (opts.robe) {
    b.add(G.cyl(0.07 * s, 0.11 * s, 0.24 * s, 7), c.body, 0, 0.12 * s, 0);
    b.add(G.cyl(0.075 * s, 0.075 * s, 0.03 * s, 7), c.ownerMat, 0, 0.2 * s, 0);
  } else {
    b.add(G.box(0.05 * s, legH, 0.06 * s), c.trim, -0.035 * s, legH / 2, 0);
    b.add(G.box(0.05 * s, legH, 0.06 * s), c.trim, 0.035 * s, legH / 2, 0);
  }
  const torsoY = opts.robe ? 0.26 * s : legH + 0.07 * s;
  b.add(G.box(0.13 * s, 0.15 * s, 0.08 * s), opts.armored ? c.metal : c.body, 0, torsoY, 0);
  b.add(G.box(0.135 * s, 0.035 * s, 0.085 * s), c.ownerMat, 0, torsoY - 0.05 * s, 0);
  // arms
  b.add(G.box(0.035 * s, 0.13 * s, 0.04 * s), c.body, -0.085 * s, torsoY - 0.01 * s, 0.01 * s, 0, 0, 0.12);
  b.add(G.box(0.035 * s, 0.13 * s, 0.04 * s), c.body, 0.085 * s, torsoY - 0.01 * s, 0.02 * s, -0.5, 0, -0.1);
  // head
  const headY = torsoY + 0.12 * s;
  b.add(G.sph(0.05 * s, 7, 5), c.skin, 0, headY, 0);
  if (opts.armored) b.add(G.sph(0.056 * s, 7, 4).scale(1, 0.8, 1), c.metal, 0, headY + 0.015 * s, 0);
  if (opts.robe) b.add(G.cone(0.065 * s, 0.11 * s, 6), c.body, 0, headY + 0.05 * s, -0.005 * s);
  if (spec.antlers) {
    for (const side of [-1, 1]) {
      b.add(G.cyl(0.006 * s, 0.008 * s, 0.1 * s, 3), mat(0xd8c8a0), side * 0.035 * s, headY + 0.08 * s, 0, 0, 0, side * -0.5);
      b.add(G.cyl(0.005 * s, 0.006 * s, 0.06 * s, 3), mat(0xd8c8a0), side * 0.06 * s, headY + 0.11 * s, 0.01 * s, 0, 0, side * 0.4);
    }
  }
  if (spec.horns) for (const side of [-1, 1]) b.add(G.cone(0.015 * s, 0.07 * s, 4), mat(0x2a2020), side * 0.04 * s, headY + 0.05 * s, 0, 0, 0, side * -0.6);
  if (spec.tail) b.add(G.cone(0.03 * s, 0.18 * s, 5), c.skin, 0, legH, -0.08 * s, -2.2);
  if (spec.wings === 'moth') {
    const wm = mat(RACES.lumari.palette.accent, { emissive: RACES.lumari.palette.accent, ei: 0.4, opacity: 0.7 });
    for (const side of [-1, 1]) b.add(G.sph(0.11 * s, 6, 4).scale(1, 1.3, 0.12), wm, side * 0.1 * s, torsoY + 0.05 * s, -0.06 * s, 0, side * 0.5, side * 0.4);
  }
  if (spec.shield) b.add(G.cyl(0.075 * s, 0.075 * s, 0.018 * s, 8), c.ownerMat, -0.11 * s, torsoY - 0.02 * s, 0.04 * s, Math.PI / 2, 0, 0.1);
  if (!opts.noWeapon) weapon(c, 0.11 * s, torsoY - 0.08 * s, 0.05 * s, s);
}

function quadruped(c: FigureCtx, s: number, kind: 'horse' | 'stag' | 'hound' | 'beast' | 'gryphon' | 'drake', bodyMat: THREE.Material, accent: THREE.Material) {
  const { b } = c;
  const long = kind === 'horse' || kind === 'stag' || kind === 'drake' ? 1.2 : 1;
  const legH = (kind === 'hound' || kind === 'beast' ? 0.1 : 0.15) * s;
  b.add(G.box(0.12 * s, 0.11 * s, 0.26 * s * long), bodyMat, 0, legH + 0.05 * s, 0);
  for (const [lx, lz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) b.add(G.box(0.035 * s, legH + 0.02 * s, 0.035 * s), bodyMat, lx * 0.045 * s, legH / 2, lz * 0.1 * s * long);
  const neckZ = 0.14 * s * long;
  if (kind === 'drake') {
    b.add(G.cyl(0.03 * s, 0.05 * s, 0.22 * s, 5), bodyMat, 0, legH + 0.16 * s, neckZ + 0.03 * s, 0.6);
    b.add(G.box(0.07 * s, 0.06 * s, 0.13 * s), bodyMat, 0, legH + 0.26 * s, neckZ + 0.12 * s);
    b.add(G.cone(0.04 * s, 0.3 * s, 5), bodyMat, 0, legH + 0.04 * s, -0.27 * s, -1.9);
  } else if (kind === 'hound' || kind === 'beast') {
    // low, forward-thrust head with ears and a bushy tail
    b.add(G.box(0.07 * s, 0.08 * s, 0.08 * s), bodyMat, 0, legH + 0.1 * s, neckZ + 0.02 * s, 0.9);
    b.add(G.box(0.08 * s, 0.07 * s, 0.09 * s), bodyMat, 0, legH + 0.12 * s, neckZ + 0.08 * s);
    b.add(G.box(0.045 * s, 0.04 * s, 0.07 * s), bodyMat, 0, legH + 0.1 * s, neckZ + 0.15 * s);
    for (const side of [-1, 1]) b.add(G.cone(0.018 * s, 0.05 * s, 4), bodyMat, side * 0.025 * s, legH + 0.18 * s, neckZ + 0.06 * s);
    b.add(G.cone(0.035 * s, 0.16 * s, 5), accent, 0, legH + 0.08 * s, -0.17 * s * long, -2.2);
  } else {
    b.add(G.box(0.06 * s, 0.13 * s, 0.07 * s), bodyMat, 0, legH + 0.14 * s, neckZ, 0.5);
    b.add(G.box(0.06 * s, 0.06 * s, 0.12 * s), bodyMat, 0, legH + 0.2 * s, neckZ + 0.06 * s);
    b.add(G.cone(0.02 * s, 0.12 * s, 4), accent, 0, legH + 0.08 * s, -0.15 * s * long, -2.0);
  }
  if (kind === 'stag' || c.spec.antlers) {
    for (const side of [-1, 1]) {
      b.add(G.cyl(0.006 * s, 0.008 * s, 0.14 * s, 3), mat(0xe8dcc0), side * 0.03 * s, legH + 0.29 * s, neckZ + 0.02 * s, 0, 0, side * -0.4);
      b.add(G.cyl(0.005 * s, 0.006 * s, 0.07 * s, 3), mat(0xe8dcc0), side * 0.065 * s, legH + 0.34 * s, neckZ + 0.04 * s, 0.3, 0, side * 0.5);
    }
  }
  if (kind === 'gryphon' || kind === 'drake') {
    const wingMat = kind === 'drake' ? accent : mat(0xd8c8a0);
    for (const side of [-1, 1]) b.add(G.box(0.32 * s, 0.01 * s, 0.16 * s), wingMat, side * 0.2 * s, legH + 0.16 * s, -0.02 * s, 0, 0, side * 0.45);
  }
  if (c.glow && (kind === 'hound' || kind === 'beast')) {
    b.add(G.box(0.124 * s, 0.02 * s, 0.24 * s * long), c.glow, 0, legH + 0.1 * s, 0);
  }
  if (c.glow && kind === 'drake') {
    for (const x of [-0.02, 0.02]) b.add(G.sph(0.012 * s, 4, 3), c.glow, x, legH + 0.28 * s, neckZ + 0.18 * s);
    b.add(G.box(0.04 * s, 0.03 * s, 0.2 * s), c.glow, 0, legH + 0.115 * s, 0);
  }
}

function buildFigure(spec: ModelSpec, owner: number, race?: RaceId): THREE.Group {
  const b = new Builder();
  const skinColor = race ? RACES[race].palette.skin : spec.skin ?? 0xd0a080;
  const c: FigureCtx = {
    b,
    spec,
    owner,
    skin: mat(skinColor),
    body: mat(spec.body),
    trim: mat(spec.trim),
    metal: mat(spec.metal ?? 0xa0a0a8, { metal: 0.65, rough: 0.35 }),
    ownerMat: mat(owner, { rough: 0.5 }),
    glow: spec.glow != null ? mat(spec.glow, { emissive: spec.glow, ei: 2.2 }) : null,
  };
  const s = 1;
  switch (spec.arch) {
    case 'infantry':
      humanoid(c, s, { armored: !!spec.metal && spec.weapon !== 'none' });
      break;
    case 'archer':
      humanoid(c, s, {});
      if (c.glow && spec.weapon === 'none') b.add(G.ico(0.04, 0), c.glow, 0.11, 0.2, 0.08);
      break;
    case 'mage':
      humanoid(c, s, { robe: true });
      break;
    case 'ascendant': {
      humanoid(c, 1.1, { robe: true });
      b.add(G.tor(0.12, 0.008), c.glow ?? c.trim, 0, 0.62, 0, Math.PI / 2);
      b.add(G.oct(0.035), c.glow ?? c.trim, -0.13, 0.42, 0.06);
      break;
    }
    case 'settler': {
      b.add(G.box(0.2, 0.08, 0.3), mat(0x7a5a3a), 0, 0.09, 0);
      for (const [x, z] of [[-0.11, 0.1], [0.11, 0.1], [-0.11, -0.1], [0.11, -0.1]]) b.add(G.cyl(0.05, 0.05, 0.02, 8), mat(0x4a3a2a), x, 0.05, z, 0, 0, Math.PI / 2);
      b.add(G.cyl(0.11, 0.11, 0.28, 8, ).scale(1, 1, 1), c.body, 0, 0.17, 0, Math.PI / 2, 0, 0);
      const fig = new Builder();
      humanoid({ ...c, b: fig }, 0.8, { noWeapon: true });
      b.merge(fig, 0, 0, 0.24);
      break;
    }
    case 'cavalry': {
      const mount = spec.mount ?? 'horse';
      if (mount === 'moth') {
        const wm = mat(RACES.lumari.palette.accent, { emissive: RACES.lumari.palette.accent, ei: 0.5, opacity: 0.75 });
        b.add(G.sph(0.08, 7, 5).scale(1, 0.8, 1.8), mat(0x5a4a90), 0, 0.22, 0);
        for (const side of [-1, 1]) {
          b.add(G.sph(0.2, 7, 4).scale(1, 0.12, 0.8), wm, side * 0.2, 0.26, 0.02, 0, 0, side * 0.35);
        }
        const rider = new Builder();
        humanoid({ ...c, b: rider }, 0.75, {});
        b.merge(rider, 0, 0.22, 0);
      } else {
        const bodyMat = mount === 'horse' ? mat(0x6a4a30) : mount === 'stag' ? mat(0xe8e0d0) : mount === 'gryphon' ? mat(0xb08a50) : mat(spec.body);
        quadruped(c, 1, mount === 'hound' ? 'hound' : mount, bodyMat, c.ownerMat);
        if (mount === 'horse') b.add(G.box(0.13, 0.06, 0.16), c.ownerMat, 0, 0.27, 0);
        const rider = new Builder();
        humanoid({ ...c, b: rider }, 0.8, { armored: !!spec.metal });
        b.merge(rider, 0, 0.2, -0.02);
      }
      break;
    }
    case 'beast':
      quadruped(c, 1, 'beast', c.body, c.trim);
      break;
    case 'flyer': {
      b.add(G.sph(0.08, 7, 5).scale(0.9, 0.8, 1.5), c.body, 0, 0.28, 0);
      b.add(G.cone(0.03, 0.06, 4), mat(0xe0b040), 0, 0.3, 0.13, Math.PI / 2);
      for (const side of [-1, 1]) b.add(G.box(0.3, 0.01, 0.12), c.trim, side * 0.17, 0.3, 0, 0, 0, side * 0.3);
      if (c.glow) b.add(G.ico(0.05, 0), c.glow, 0, 0.36, 0);
      break;
    }
    case 'golem': {
      b.add(G.box(0.08, 0.14, 0.09), c.body, -0.06, 0.07, 0);
      b.add(G.box(0.08, 0.14, 0.09), c.body, 0.06, 0.07, 0);
      b.add(G.box(0.24, 0.2, 0.16), c.body, 0, 0.24, 0);
      b.add(G.box(0.07, 0.2, 0.08), c.trim, -0.16, 0.2, 0);
      b.add(G.box(0.07, 0.2, 0.08), c.trim, 0.16, 0.2, 0);
      b.add(G.box(0.1, 0.08, 0.09), c.body, 0, 0.39, 0);
      if (c.glow) b.add(G.oct(0.05), c.glow, 0, 0.25, 0.08);
      break;
    }
    case 'giant':
      humanoid(c, 1.3, { noWeapon: true });
      b.add(G.dode(0.08), mat(0x8a8070), 0.15, 0.38, 0.06);
      break;
    case 'drake':
      quadruped(c, 1.1, 'drake', c.body, c.trim);
      break;
    case 'whale': {
      b.add(G.sph(0.16, 10, 7).scale(1, 0.75, 2.1), c.body, 0, 0.3, 0);
      b.add(G.cone(0.1, 0.18, 4).scale(1.6, 0.3, 1), c.trim, 0, 0.32, -0.38, -Math.PI / 2);
      for (const side of [-1, 1]) b.add(G.box(0.18, 0.015, 0.08), c.trim, side * 0.18, 0.26, 0.05, 0, 0, side * -0.3);
      if (c.glow) for (let i = 0; i < 5; i++) b.add(G.sph(0.018, 5, 4), c.glow, (i % 2 ? 0.09 : -0.09), 0.36, 0.2 - i * 0.09);
      break;
    }
    case 'treant': {
      b.add(G.cyl(0.07, 0.1, 0.36, 6), c.body, 0, 0.2, 0);
      for (const side of [-1, 1]) {
        b.add(G.cyl(0.025, 0.04, 0.12, 4), c.body, side * 0.07, 0.04, 0.03, 0, 0, side * 0.6);
        b.add(G.cyl(0.02, 0.035, 0.22, 4), c.body, side * 0.12, 0.3, 0, 0, 0, side * 1.0);
      }
      b.add(G.ico(0.17, 0).scale(1.2, 0.9, 1.2), c.trim, 0, 0.47, 0);
      b.add(G.ico(0.1, 0), c.trim, 0.12, 0.42, 0.06);
      if (c.glow) for (const [x, z] of [[-0.025, 0.07], [0.025, 0.07]]) b.add(G.sph(0.012, 4, 3), c.glow, x, 0.3, z);
      break;
    }
    case 'spider': {
      b.add(G.sph(0.09, 7, 5).scale(1, 0.8, 1.3), c.body, 0, 0.12, -0.06);
      b.add(G.sph(0.06, 7, 5), c.body, 0, 0.11, 0.08);
      for (let i = 0; i < 4; i++) for (const side of [-1, 1]) {
        b.add(G.cyl(0.008, 0.008, 0.2, 3), c.trim, side * 0.1, 0.12, 0.08 - i * 0.05, 0, 0, side * 1.0);
      }
      if (c.glow) for (const x of [-0.02, 0.02]) b.add(G.sph(0.012, 4, 3), c.glow, x, 0.13, 0.13);
      break;
    }
    case 'skeleton':
      humanoid({ ...c, skin: mat(spec.body), body: mat(spec.body), trim: mat(spec.trim) }, 0.95, { armored: false });
      if (c.glow) for (const x of [-0.018, 0.018]) b.add(G.sph(0.01, 4, 3), c.glow, x, 0.38, 0.045);
      break;
    case 'elemental': {
      const gm = c.glow ?? c.body;
      b.add(G.ico(0.11, 0), gm, 0, 0.26, 0);
      b.add(G.ico(0.07, 0), mat(spec.trim, { emissive: spec.trim, ei: 1.5 }), 0, 0.4, 0.02);
      b.add(G.ico(0.05, 0), gm, 0.08, 0.16, 0.03);
      b.add(G.ico(0.04, 0), gm, -0.07, 0.15, -0.02);
      break;
    }
    case 'wraith': {
      const robe = mat(spec.body, { opacity: 0.8, emissive: spec.glow ?? 0, ei: 0.15 });
      b.add(G.cone(0.12, 0.34, 7), robe, 0, 0.3, 0, Math.PI);
      b.add(G.sph(0.06, 7, 5), robe, 0, 0.46, 0);
      if (c.glow) for (const x of [-0.02, 0.02]) b.add(G.sph(0.012, 4, 3), c.glow, x, 0.46, 0.05);
      break;
    }
    case 'engine': {
      b.add(G.box(0.24, 0.14, 0.32), c.body, 0, 0.13, 0);
      for (const [x, z] of [[-0.13, 0.1], [0.13, 0.1], [-0.13, -0.1], [0.13, -0.1]]) b.add(G.cyl(0.06, 0.06, 0.03, 8), c.metal, x, 0.06, z, 0, 0, Math.PI / 2);
      b.add(G.cyl(0.03, 0.035, 0.22, 6), c.metal, 0, 0.22, 0.18, Math.PI / 2 - 0.25);
      b.add(G.cyl(0.03, 0.03, 0.14, 6), mat(0x3a3a3a), -0.06, 0.28, -0.08);
      if (c.glow) b.add(G.cyl(0.032, 0.032, 0.02, 6), c.glow, -0.06, 0.36, -0.08);
      b.add(G.box(0.245, 0.03, 0.2), c.ownerMat, 0, 0.18, -0.02);
      break;
    }
  }
  return b.build();
}

const figureCache = new Map<string, THREE.Group>();

/** A unit miniature on a round base, ~0.45 tall. Cached & cloned (geometry shared). */
export function unitFigure(defId: string, owner: number, race?: RaceId): THREE.Group {
  const key = `${defId}|${owner}|${race ?? ''}`;
  let proto = figureCache.get(key);
  if (!proto) {
    const def = unitDef(defId);
    let spec = def.model;
    if (def.id === 'ascendant' && race) {
      const pal = RACES[race].palette;
      spec = { ...spec, body: pal.cloth, trim: pal.accent, glow: pal.accent, skin: pal.skin, antlers: race === 'thornkin', tail: race === 'emberkin', wings: race === 'lumari' ? 'moth' : undefined };
    }
    const fig = buildFigure(spec, owner, def.id === 'ascendant' ? race : undefined);
    const s = spec.scale ?? 1;
    fig.scale.setScalar(s);
    const flying = def.abilities.includes('flying') || spec.arch === 'whale' || spec.arch === 'elemental' || spec.arch === 'wraith';
    if (flying) fig.position.y = 0.12;
    const root = new THREE.Group();
    root.add(fig);
    root.userData.flying = flying;
    proto = root;
    figureCache.set(key, proto);
  }
  const clone = proto.clone(true);
  clone.userData = { ...proto.userData };
  return clone;
}

export function baseDisc(owner: number, r = 0.2): THREE.Group {
  const b = new Builder();
  b.add(G.cyl(r, r * 1.08, 0.04, 16), mat(0x22201e, { rough: 0.6 }), 0, 0.02, 0);
  b.add(G.cyl(r * 1.1, r * 1.12, 0.025, 16), mat(owner, { emissive: owner, ei: 0.35, rough: 0.4 }), 0, 0.012, 0);
  return b.build(false);
}

export function bannerPole(owner: number, h = 0.7): THREE.Group {
  const b = new Builder();
  b.add(G.cyl(0.012, 0.014, h, 5), mat(0x3a2a1a), 0, h / 2, 0);
  b.add(G.box(0.22, 0.14, 0.008), mat(owner, { emissive: owner, ei: 0.25, rough: 0.6 }), 0.11, h - 0.08, 0);
  b.add(G.sph(0.022, 6, 4), mat(0xe0c060, { metal: 0.8, rough: 0.3 }), 0, h + 0.01, 0);
  return b.build();
}

// ───────────────────────── cities ─────────────────────────

function house(style: RaceId, b: Builder, x: number, z: number, s: number, seed: number) {
  const pal = RACES[style].palette;
  const wall = mat(pal.wall);
  const roof = mat(pal.roof);
  const ry = hash2(seed, 1) * Math.PI;
  switch (RACES[style].style) {
    case 'gabled': {
      b.add(G.box(0.16 * s, 0.13 * s, 0.2 * s), wall, x, 0.065 * s, z, 0, ry);
      b.add(G.cyl(0, 0.13 * s, 0.22 * s, 3).rotateZ(Math.PI / 2).scale(1, 0.75, 1), roof, x, 0.17 * s, z, 0, ry + Math.PI / 2);
      break;
    }
    case 'organic': {
      b.add(G.cyl(0.08 * s, 0.09 * s, 0.11 * s, 7), wall, x, 0.055 * s, z);
      b.add(G.cone(0.13 * s, 0.14 * s, 7), roof, x, 0.18 * s, z);
      break;
    }
    case 'forge': {
      b.add(G.box(0.18 * s, 0.1 * s, 0.18 * s), wall, x, 0.05 * s, z, 0, ry);
      b.add(G.box(0.2 * s, 0.03 * s, 0.2 * s), roof, x, 0.11 * s, z, 0, ry);
      if (hash2(seed, 2) < 0.5) {
        b.add(G.cyl(0.025 * s, 0.03 * s, 0.14 * s, 5), mat(0x3a3330), x + 0.05 * s, 0.18 * s, z);
        b.add(G.cyl(0.027 * s, 0.027 * s, 0.015 * s, 5), mat(0xff8a2a, { emissive: 0xff7a1a, ei: 3 }), x + 0.05 * s, 0.255 * s, z);
      }
      break;
    }
    case 'domed': {
      b.add(G.cyl(0.09 * s, 0.1 * s, 0.07 * s, 8), wall, x, 0.035 * s, z);
      b.add(G.sph(0.09 * s, 8, 5, ).scale(1, 0.9, 1), roof, x, 0.07 * s, z);
      if (hash2(seed, 3) < 0.4) b.add(G.cone(0.02 * s, 0.12 * s, 4), mat(0x1a1414), x, 0.2 * s, z);
      break;
    }
    case 'spire': {
      b.add(G.cyl(0.04 * s, 0.06 * s, 0.24 * s, 6), wall, x, 0.12 * s, z);
      b.add(G.cone(0.06 * s, 0.14 * s, 6), roof, x, 0.31 * s, z);
      b.add(G.sph(0.018 * s, 5, 4), mat(pal.accent, { emissive: pal.accent, ei: 2 }), x, 0.4 * s, z);
      break;
    }
  }
}

function keep(style: RaceId, b: Builder, s: number, owner: number, capital: boolean) {
  const pal = RACES[style].palette;
  const wall = mat(pal.wall);
  const roof = mat(pal.roof);
  const k = capital ? 1.25 : 1;
  switch (RACES[style].style) {
    case 'gabled':
      b.add(G.box(0.24 * s * k, 0.32 * s * k, 0.24 * s * k), wall, 0, 0.16 * s * k, 0);
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        b.add(G.cyl(0.05 * s * k, 0.05 * s * k, 0.42 * s * k, 7), wall, x * 0.12 * s * k, 0.21 * s * k, z * 0.12 * s * k);
        b.add(G.cone(0.07 * s * k, 0.14 * s * k, 7), roof, x * 0.12 * s * k, 0.49 * s * k, z * 0.12 * s * k);
      }
      break;
    case 'organic':
      b.add(G.cyl(0.07 * s * k, 0.11 * s * k, 0.5 * s * k, 7), mat(0x5a4028), 0, 0.25 * s * k, 0);
      b.add(G.ico(0.26 * s * k, 0).scale(1.2, 0.8, 1.2), mat(0x4f8a3a), 0, 0.6 * s * k, 0);
      b.add(G.ico(0.15 * s * k, 0), mat(0x6aa04a), 0.15 * s * k, 0.52 * s * k, 0.08 * s * k);
      break;
    case 'forge':
      b.add(G.box(0.34 * s * k, 0.2 * s * k, 0.3 * s * k), wall, 0, 0.1 * s * k, 0);
      b.add(G.cyl(0, 0.24 * s * k, 0.16 * s * k, 4), roof, 0, 0.28 * s * k, 0, 0, Math.PI / 4);
      b.add(G.box(0.1 * s * k, 0.12 * s * k, 0.02 * s * k), mat(0xff9a3a, { emissive: 0xff7a1a, ei: 2.5 }), 0, 0.06 * s * k, 0.155 * s * k);
      break;
    case 'domed':
      b.add(G.cyl(0.16 * s * k, 0.18 * s * k, 0.14 * s * k, 10), wall, 0, 0.07 * s * k, 0);
      b.add(G.sph(0.17 * s * k, 10, 6).scale(1, 1.1, 1), roof, 0, 0.14 * s * k, 0);
      b.add(G.cone(0.03 * s * k, 0.2 * s * k, 5), mat(0x1a1414), 0, 0.4 * s * k, 0);
      b.add(G.tor(0.19 * s * k, 0.015 * s * k), mat(0xffa030, { emissive: 0xff7a1a, ei: 2 }), 0, 0.02 * s * k, 0, Math.PI / 2);
      break;
    case 'spire':
      b.add(G.cyl(0.06 * s * k, 0.1 * s * k, 0.62 * s * k, 6), wall, 0, 0.31 * s * k, 0);
      b.add(G.cone(0.09 * s * k, 0.24 * s * k, 6), roof, 0, 0.74 * s * k, 0);
      b.add(G.tor(0.14 * s * k, 0.01 * s * k), mat(pal.accent, { emissive: pal.accent, ei: 1.6 }), 0, 0.5 * s * k, 0, Math.PI / 2);
      b.add(G.oct(0.04 * s * k), mat(pal.accent, { emissive: pal.accent, ei: 2.5 }), 0, 0.92 * s * k, 0);
      break;
  }
  void owner;
}

export function cityModel(city: City): THREE.Group {
  const b = new Builder();
  const tier = cityTier(city.pop);
  const style = city.race;
  keep(style, b, 1, city.owner, city.isCapital);
  const n = 3 + tier * 3;
  for (let i = 0; i < n; i++) {
    const ang = i * 2.39996 + hash2(city.id, i) * 0.4;
    const rad = 0.3 + Math.sqrt(i / n) * 0.48;
    house(style, b, Math.cos(ang) * rad, Math.sin(ang) * rad, 0.85 + hash2(i, city.id) * 0.4, city.id * 31 + i);
  }
  const walls = city.buildings.includes('walls') ? 2 : city.buildings.includes('palisade') ? 1 : 0;
  if (walls) {
    const pal = RACES[style].palette;
    const wm = walls === 2 ? mat(0x9a948a) : mat(RACES[style].style === 'organic' ? 0x3a5a2a : 0x6a4a2a);
    const R = 0.86;
    const segs = 12;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const mx = (Math.cos(a0) + Math.cos(a1)) / 2 * R;
      const mz = (Math.sin(a0) + Math.sin(a1)) / 2 * R;
      const len = 2 * R * Math.sin(Math.PI / segs);
      if (i === 3) continue; // gate
      b.add(G.box(len, walls === 2 ? 0.12 : 0.09, 0.04), wm, mx, walls === 2 ? 0.06 : 0.045, mz, 0, -(a0 + a1) / 2 + Math.PI / 2);
      if (walls === 2 && i % 3 === 0) b.add(G.cyl(0.05, 0.05, 0.18, 6), wm, Math.cos(a0) * R, 0.09, Math.sin(a0) * R);
    }
    void pal;
  }
  const g = b.build();
  const banner = bannerPole(city.owner === -1 ? 0x8a8a8a : city.owner, city.isCapital ? 1.05 : 0.8);
  banner.position.set(0.18, city.isCapital ? 0.25 : 0.1, -0.12);
  g.add(banner);
  return g;
}

// ───────────────────────── sites & seams ─────────────────────────

export function siteModel(site: Site): THREE.Group {
  const b = new Builder();
  const stone = mat(0x8a847a);
  switch (site.kind) {
    case 'wellspring': {
      const col = site.thread ? THREAD_INFO[site.thread].color : 0x9af0ff;
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        b.add(G.box(0.07, 0.12 + hash2(i, site.id) * 0.1, 0.07), stone, Math.cos(a) * 0.32, 0.07, Math.sin(a) * 0.32, 0, a);
      }
      b.add(G.cyl(0.26, 0.26, 0.03, 12), mat(col, { emissive: col, ei: 1.6, rough: 0.1 }), 0, 0.02, 0);
      b.add(G.oct(0.08).scale(0.7, 1.6, 0.7), mat(col, { emissive: col, ei: 2.5 }), 0, 0.42, 0);
      break;
    }
    case 'mine': {
      b.add(G.dode(0.32).scale(1.2, 0.7, 1), mat(0x6a6058), 0, 0.12, -0.1);
      b.add(G.box(0.16, 0.16, 0.05), mat(0x14100e), 0, 0.09, 0.2);
      b.add(G.box(0.03, 0.2, 0.03), mat(0x6a4a2a), -0.1, 0.1, 0.23);
      b.add(G.box(0.03, 0.2, 0.03), mat(0x6a4a2a), 0.1, 0.1, 0.23);
      b.add(G.box(0.24, 0.03, 0.04), mat(0x6a4a2a), 0, 0.2, 0.23);
      b.add(G.box(0.12, 0.07, 0.09), mat(0x5a4030), 0.25, 0.05, 0.3);
      b.add(G.oct(0.04), mat(0xffd060, { emissive: 0xffb030, ei: 1.5, metal: 0.8 }), 0.25, 0.11, 0.3);
      break;
    }
    case 'ruin': {
      const ruinMat = site.looted ? mat(0x5a564e) : stone;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        const h = 0.08 + hash2(i, site.id, 3) * 0.32;
        b.add(G.cyl(0.04, 0.045, h, 6), ruinMat, Math.cos(a) * 0.3, h / 2, Math.sin(a) * 0.3);
      }
      b.add(G.box(0.36, 0.05, 0.08), ruinMat, 0, 0.36, -0.28 + 0.0, 0, 0, 0.08);
      b.add(G.box(0.12, 0.06, 0.08), ruinMat, 0.1, 0.03, 0.12, 0, 0.6, 0);
      b.add(G.box(0.1, 0.05, 0.09), ruinMat, -0.15, 0.025, 0.05, 0, 1.2, 0.2);
      if (!site.looted) b.add(G.box(0.1, 0.07, 0.07), mat(0xc8a040, { metal: 0.7, rough: 0.3, emissive: 0x403010 }), 0, 0.035, 0);
      break;
    }
    case 'shrine': {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        b.add(G.box(0.07, 0.26, 0.05), stone, Math.cos(a) * 0.3, 0.13, Math.sin(a) * 0.3, 0, -a);
      }
      b.add(G.cyl(0.03, 0.06, 0.44, 4), mat(0x5a5470), 0, 0.22, 0);
      b.add(G.tor(0.1, 0.01), mat(0xe0c8ff, { emissive: 0xc8a8ff, ei: 2 }), 0, 0.36, 0, Math.PI / 2);
      break;
    }
  }
  return b.build();
}

export function seamModel(closing: boolean): THREE.Group {
  const g = new THREE.Group();
  const color = closing ? 0xff7ab0 : 0xc89aff;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.04, 8, 32), mat(color, { emissive: color, ei: 2.2, rough: 0.2 }));
  ring.position.y = 0.6;
  g.add(ring);
  const swirlMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, color: { value: new THREE.Color(color) }, flicker: { value: closing ? 1 : 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float time; uniform vec3 color; uniform float flicker; varying vec2 vUv;
      void main(){
        vec2 p = vUv * 2.0 - 1.0; float r = length(p); if (r > 1.0) discard;
        float a = atan(p.y, p.x);
        float sw = sin(a * 5.0 + r * 9.0 - time * 3.0) * 0.5 + 0.5;
        float core = 1.0 - smoothstep(0.0, 1.0, r);
        float f = 1.0 - flicker * (0.5 + 0.5 * sin(time * 13.0));
        gl_FragColor = vec4(color * (0.35 + sw * 0.9) * core * 1.6 * f, core * 0.9);
      }`,
  });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.4, 32), swirlMat);
  disc.position.y = 0.6;
  g.add(disc);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.05, 16), mat(0x3a3050, { emissive: color, ei: 0.3 }));
  base.position.y = 0.02;
  g.add(base);
  g.userData.swirl = swirlMat;
  g.userData.ring = ring;
  g.userData.disc = disc;
  return g;
}
