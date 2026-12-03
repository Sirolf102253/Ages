/**
 * Procedural models. Units are stylised "miniatures" assembled from simple
 * shapes according to their ModelSpec; cities follow each faction's
 * architecture. Parts are merged per material so each model costs only a few
 * draw calls. Replacing these with authored glTF models later only touches
 * this file.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hash2 } from '../core/rng';
import { RACES, type CityStyle, type Headgear, type RaceId } from '../core/data/races';
import { cityTier } from '../core/data/buildings';
import { THREAD_INFO } from '../core/data/spells';
import { unitDef, type ModelSpec } from '../core/data/units';
import type { City, Site } from '../core/types';
import { figureAssetsReady, figurePart, type FigurePart, type PartPiece } from './figureAssets';
import { surfaceTexture, type SurfaceKind } from './textures';
import { BEASTS, BIPEDS, HORSE, K, beastBones, blobBones, towerBones, bipedBones, gameUnits, humanBones, humanCandidates, metresAt, torsoSide, nearestBone, skinByDistance, skinRigid, wingPlans, type ArmSplit, type BonePlan, type RigBone, type RigInfo, type V3 } from './rig';

// ───────────────────────── materials ─────────────────────────

const matCache = new Map<string, THREE.MeshStandardMaterial>();

/**
 * Weathering for every model material: faded paint, soot and grime speckle,
 * and mud creeping up from the ground. Emissive light (lamps, magic, vents)
 * is untouched, so it glows against a drab world.
 */
const WEATHER_VERT = /* glsl */ `
varying vec3 vWeatherP;
varying vec3 vWeatherN;
varying float vLocalY;`;
const WEATHER_FRAG = /* glsl */ `
varying vec3 vWeatherP;
varying vec3 vWeatherN;
varying float vLocalY;
float wHash(vec2 p){ p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
float wNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y); }`;
const WEATHER_APPLY = /* glsl */ `
{
  float wl = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  diffuseColor.rgb = mix(vec3(wl), diffuseColor.rgb, 0.6);
  float g1 = wNoise(vWeatherP.xz * 26.0 + vWeatherP.y * 19.0);
  float g2 = wNoise(vWeatherP.xy * 11.0 + vWeatherP.zx * 7.0);
  diffuseColor.rgb *= 0.8 + 0.22 * g1 + 0.1 * (g2 - 0.5);
  float low = 1.0 - smoothstep(0.0, 0.16, vLocalY);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.11, 0.085), low * (0.3 + 0.35 * g2));
}`;

function weather(sh: THREE.WebGLProgramParametersWithUniforms) {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', `#include <common>${WEATHER_VERT}`)
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
vLocalY = position.y;
vWeatherN = normalize(mat3(modelMatrix) * objectNormal);
#ifdef USE_INSTANCING
vWeatherP = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
#else
vWeatherP = (modelMatrix * vec4(position, 1.0)).xyz;
#endif`,
    );
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>${WEATHER_FRAG}`)
    .replace('#include <color_fragment>', `#include <color_fragment>${WEATHER_APPLY}`);
}
/**
 * Photographic surface (brick, stone, slate…) sampled tri-planar in world
 * space, normalised by its average colour so the material's own colour still
 * decides the hue, with its normal map for relief.
 */
function surfaced(kind: SurfaceKind, scale: number) {
  const t = surfaceTexture(kind);
  return (sh: THREE.WebGLProgramParametersWithUniforms) => {
    weather(sh);
    Object.assign(sh.uniforms, { tSurfC: { value: t.color }, tSurfN: { value: t.normal }, mSurf: { value: t.mean } });
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tSurfC;
uniform sampler2D tSurfN;
uniform vec3 mSurf;
vec3 gSurfB;`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  gSurfB = pow(abs(vWeatherN), vec3(4.0));
  gSurfB /= gSurfB.x + gSurfB.y + gSurfB.z;
  float k = ${scale.toFixed(3)};
  vec3 tc = texture2D(tSurfC, vWeatherP.zy * k).rgb * gSurfB.x + texture2D(tSurfC, vWeatherP.xz * k).rgb * gSurfB.y + texture2D(tSurfC, vWeatherP.xy * k).rgb * gSurfB.z;
  diffuseColor.rgb *= clamp(tc / mSurf, 0.0, 2.0);
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  float k = ${scale.toFixed(3)};
  vec2 nx = texture2D(tSurfN, vWeatherP.zy * k).xy * 2.0 - 1.0;
  vec2 ny = texture2D(tSurfN, vWeatherP.xz * k).xy * 2.0 - 1.0;
  vec2 nz = texture2D(tSurfN, vWeatherP.xy * k).xy * 2.0 - 1.0;
  vec3 pw = vec3(0.0, nx.y, nx.x) * gSurfB.x + vec3(ny.x, 0.0, ny.y) * gSurfB.y + vec3(nz.x, nz.y, 0.0) * gSurfB.z;
  normal = normalize(normal + (viewMatrix * vec4(pw, 0.0)).xyz * 0.7);
}`,
      );
  };
}

export function mat(color: number, o: { emissive?: number; ei?: number; metal?: number; rough?: number; opacity?: number; smooth?: boolean; tex?: SurfaceKind; texScale?: number; twoSided?: boolean } = {}): THREE.MeshStandardMaterial {
  const key = `${color}|${o.emissive ?? -1}|${o.ei ?? 1}|${o.metal ?? 0}|${o.rough ?? 0.7}|${o.opacity ?? 1}|${o.smooth ? 's' : 'f'}|${o.tex ?? ''}|${o.texScale ?? ''}|${o.twoSided ? 2 : 1}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: o.rough ?? 0.7,
      metalness: o.metal ?? 0,
      flatShading: !o.smooth,
      emissive: o.emissive != null ? new THREE.Color(o.emissive) : new THREE.Color(0),
      emissiveIntensity: o.ei ?? 1,
      transparent: (o.opacity ?? 1) < 1,
      opacity: o.opacity ?? 1,
      depthWrite: (o.opacity ?? 1) >= 1,
      // Sculpted bodies tear where a lifted arm parts from the coat: show the cloth's inside there, not a hole.
      side: o.twoSided ? THREE.DoubleSide : THREE.FrontSide,
    });
    if (o.tex) {
      const scale = o.texScale ?? 7;
      m.onBeforeCompile = surfaced(o.tex, scale);
      m.customProgramCacheKey = () => `weathered-${o.tex}-${scale}`;
    } else {
      m.onBeforeCompile = weather;
      m.customProgramCacheKey = () => 'weathered';
    }
    matCache.set(key, m);
  }
  return m;
}

const glowMat = (c: number, ei = 2.2) => mat(c, { emissive: c, ei });

/** The smooth-shaded twin of a material, for the sculpted Blender parts. */
const smoothCache = new WeakMap<THREE.Material, THREE.Material>();
function smoothOf(m: THREE.Material): THREE.Material {
  let s = smoothCache.get(m);
  if (!s) {
    const sm = m as THREE.MeshStandardMaterial;
    const em = sm.emissive?.getHex() ?? 0;
    s = mat(sm.color.getHex(), { emissive: em || undefined, ei: sm.emissiveIntensity, metal: sm.metalness, rough: sm.roughness, opacity: sm.opacity, smooth: true, twoSided: true });
    smoothCache.set(m, s);
  }
  return s;
}

/** How a piece of geometry is skinned in a rigged figure: one bone, the nearest of some bones vertex by vertex, or (undefined) the bone nearest its middle. */
type SkinSel = number | number[] | undefined;

class Builder {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private m = new THREE.Matrix4();
  /** A rigged builder (unit figures) skins everything it is given to its bones; bone 0 is the figure's root. */
  readonly bones: RigBone[] = [];
  /** World rest rotation of each bone (merged rigs may be turned). */
  private rots: THREE.Quaternion[] = [];
  private rigCount = 0;
  /** Bone for geometry added without a skin choice (null: the bone nearest its middle). */
  skinTo: number | null = null;
  /** Or, when set (and skinTo isn't): skin such geometry vertex by vertex among these bones, so it bends between them. */
  skinAll: number[] | null = null;

  constructor(readonly rigged = false) {
    if (rigged) {
      this.bones.push({ role: 'root', rig: -1, parent: -1, pivot: new THREE.Vector3(), segs: [] });
      this.rots.push(new THREE.Quaternion());
    }
  }

  add(geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): this {
    this.m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
    return this.addM(geo, material, this.m);
  }
  /** Add geometry with an arbitrary transform (keeps only position and normal). */
  addM(geo: THREE.BufferGeometry, material: THREE.Material, m: THREE.Matrix4, skin?: SkinSel, split?: ArmSplit): this {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(m);
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    if (this.rigged) {
      if (typeof skin === 'number') skinRigid(g, skin);
      else if (Array.isArray(skin)) skinByDistance(g, this.bones, skin, split);
      else if (this.skinTo != null) skinRigid(g, this.skinTo);
      else if (this.skinAll) skinByDistance(g, this.bones, this.skinAll);
      else skinRigid(g, nearestBone(g, this.bones));
    }
    let list = this.parts.get(material);
    if (!list) this.parts.set(material, (list = []));
    list.push(g);
    return this;
  }
  /** Add every piece of a Blender part, choosing each piece's material (and, in a rigged figure, its bones). */
  addPart(part: FigurePart, matFor: (p: PartPiece) => THREE.Material, m: THREE.Matrix4, skin?: (p: PartPiece) => SkinSel, split?: ArmSplit): this {
    for (const p of part.pieces) this.addM(p.geo, matFor(p), m, skin?.(p), split);
    return this;
  }
  /** Add a rig's bones; returns each role's bone index. */
  addRig(plans: BonePlan[], info: RigInfo, parent = 0): Record<string, number> {
    const idx: Record<string, number> = {};
    if (!this.rigged) return idx;
    const rig = this.rigCount++;
    plans.forEach((pl, i) => {
      idx[pl.role] = this.bones.length;
      this.bones.push({ role: pl.role, rig, parent: pl.parent ? idx[pl.parent] : parent, pivot: pl.pivot.clone(), segs: pl.segs, tip: pl.tip?.clone(), info: i === 0 ? info : undefined });
      this.rots.push(this.rots[pl.parent ? idx[pl.parent] : parent].clone());
    });
    return idx;
  }
  /** Indices of the bones in a role map (for skinning a part to any of them). */
  static all(idx: Record<string, number>): number[] {
    return Object.values(idx);
  }
  /** Append another builder's parts (and bones, under `parentBone`) transformed. */
  merge(other: Builder, x = 0, y = 0, z = 0, s = 1, ry = 0, parentBone = 0): this {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s));
    let map: number[] | null = null;
    if (this.rigged && other.rigged) {
      const base = this.bones.length;
      map = other.bones.map((_, i) => (i === 0 ? parentBone : base + i - 1));
      for (let i = 1; i < other.bones.length; i++) {
        const ob = other.bones[i];
        this.bones.push({
          role: ob.role,
          rig: ob.rig + this.rigCount,
          parent: map[ob.parent],
          pivot: ob.pivot.clone().applyMatrix4(m),
          segs: ob.segs.map((sg) => ({ a: sg.a.clone().applyMatrix4(m), b: sg.b.clone().applyMatrix4(m), r: sg.r * s })),
          tip: ob.tip?.clone().applyMatrix4(m),
          info: ob.info,
        });
        this.rots.push(q.clone().multiply(other.rots[i]));
      }
      this.rigCount += other.rigCount;
    }
    for (const [mtl, geos] of other.parts) {
      let list = this.parts.get(mtl);
      if (!list) this.parts.set(mtl, (list = []));
      for (const g of geos) {
        const c = g.clone().applyMatrix4(m);
        if (map) {
          const si = c.getAttribute('skinIndex') as THREE.BufferAttribute;
          const arr = si.array as Uint16Array;
          for (let k = 0; k < arr.length; k++) arr[k] = map[arr[k]];
        } else if (this.rigged) skinRigid(c, parentBone);
        else if (other.rigged) {
          c.deleteAttribute('skinIndex');
          c.deleteAttribute('skinWeight');
        }
        list.push(c);
      }
    }
    return this;
  }
  build(shadow = true): THREE.Group {
    const g = new THREE.Group();
    const rigged = this.rigged && this.bones.length > 1;
    let skeleton: THREE.Skeleton | undefined;
    if (rigged) {
      const bones = this.bones.map((rb) => {
        const bone = new THREE.Bone();
        bone.name = rb.role;
        bone.userData = { role: rb.role, rig: rb.rig, info: rb.info };
        return bone;
      });
      this.bones.forEach((rb, i) => {
        const bone = bones[i];
        if (i === 0) {
          g.add(bone);
          bone.position.copy(rb.pivot);
          return;
        }
        // Rest pose: each bone at its pivot, turned as its rig was merged in.
        const pr = this.rots[rb.parent];
        const inv = pr.clone().invert();
        bones[rb.parent].add(bone);
        bone.position.copy(rb.pivot).sub(this.bones[rb.parent].pivot).applyQuaternion(inv);
        bone.quaternion.copy(inv.multiply(this.rots[i]));
        // A carried point, in the bone's own frame.
        // (userData is copied as JSON when a figure is cloned, so keep it plain.)
        if (rb.tip) bone.userData.tip = rb.tip.clone().sub(rb.pivot).applyQuaternion(this.rots[i].clone().invert()).toArray();
      });
      g.updateMatrixWorld(true);
      skeleton = new THREE.Skeleton(bones);
      g.userData.rigged = true;
    }
    for (const [mtl, geos] of this.parts) {
      const merged = mergeGeometries(geos);
      if (!merged) continue;
      if (this.rigged && !rigged) {
        merged.deleteAttribute('skinIndex');
        merged.deleteAttribute('skinWeight');
      }
      let mesh: THREE.Mesh;
      if (skeleton) {
        const sm = new THREE.SkinnedMesh(merged, mtl);
        sm.bind(skeleton, new THREE.Matrix4());
        mesh = sm;
      } else mesh = new THREE.Mesh(merged, mtl);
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
  dome: (r: number, w = 8) => new THREE.SphereGeometry(r, w, 4, 0, Math.PI * 2, 0, Math.PI / 2),
  ico: (r: number, d = 0) => new THREE.IcosahedronGeometry(r, d),
  oct: (r: number) => new THREE.OctahedronGeometry(r, 0),
  tor: (r: number, t: number, a = Math.PI * 2) => new THREE.TorusGeometry(r, t, 5, 12, a),
  dode: (r: number) => new THREE.DodecahedronGeometry(r, 0),
};

const WOOD = 0x5a3e28;
const IRON = 0x3a3c40;
const BRASS = 0xc8a050;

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
    case 'rifle':
      b.add(G.box(0.022 * s, 0.022 * s, 0.32 * s), mat(WOOD), x, y + 0.06 * s, z + 0.04 * s, -0.9);
      b.add(G.cyl(0.006 * s, 0.006 * s, 0.14 * s, 4), mat(IRON, { metal: 0.6 }), x, y + 0.17 * s, z + 0.12 * s, 0.67);
      b.add(G.cone(0.006 * s, 0.07 * s, 3), mat(0xd0d0d0, { metal: 0.8 }), x, y + 0.23 * s, z + 0.17 * s, 0.67);
      break;
    case 'sword':
      b.add(G.box(0.022 * s, 0.24 * s, 0.01 * s), c.metal, x, y + 0.1 * s, z, 0.3);
      b.add(G.box(0.07 * s, 0.015 * s, 0.02 * s), mat(BRASS, { metal: 0.6 }), x, y - 0.02 * s, z);
      break;
    case 'spear':
    case 'lance':
      b.add(G.cyl(0.01 * s, 0.01 * s, 0.62 * s, 4), mat(WOOD), x, y + 0.1 * s, z, c.spec.weapon === 'lance' ? 1.1 : 0.12);
      b.add(G.cone(0.022 * s, 0.09 * s, 4), c.glow ?? c.metal, x, y + 0.44 * s, z + (c.spec.weapon === 'lance' ? 0.27 : 0.04) * s, c.spec.weapon === 'lance' ? 1.1 : 0.12);
      if (c.spec.weapon === 'lance') b.add(G.box(0.002, 0.04 * s, 0.06 * s), c.ownerMat, x, y + 0.36 * s, z + 0.2 * s, 1.1);
      break;
    case 'axe':
      b.add(G.cyl(0.012 * s, 0.012 * s, 0.3 * s, 4), mat(WOOD), x, y + 0.06 * s, z, 0.15);
      b.add(G.box(0.09 * s, 0.07 * s, 0.015 * s), c.metal, x + 0.035 * s, y + 0.19 * s, z + 0.02 * s, 0.15);
      break;
    case 'hammer':
      b.add(G.cyl(0.012 * s, 0.012 * s, 0.3 * s, 4), mat(WOOD), x, y + 0.06 * s, z, 0.1);
      b.add(G.box(0.1 * s, 0.06 * s, 0.06 * s), c.metal, x, y + 0.2 * s, z + 0.02 * s, 0.1);
      break;
    case 'bow':
      // A vertical D-shaped bow held at the side, string toward the archer.
      b.add(G.tor(0.11 * s, 0.008 * s, Math.PI), mat(BRASS, { metal: 0.5 }), x, y + 0.1 * s, z, 0, -Math.PI / 2, -Math.PI / 2);
      b.add(G.box(0.003 * s, 0.22 * s, 0.003 * s), mat(0xe0e0d0), x, y + 0.1 * s, z);
      break;
    case 'staff':
      b.add(G.cyl(0.011 * s, 0.013 * s, 0.54 * s, 5), mat(0x2a2018), x, y + 0.12 * s, z);
      b.add(G.ico(0.04 * s, 0), c.glow ?? c.trim, x, y + 0.41 * s, z);
      break;
    case 'pistol':
      b.add(G.box(0.018 * s, 0.03 * s, 0.07 * s), mat(IRON, { metal: 0.6, rough: 0.3 }), x, y + 0.06 * s, z + 0.05 * s, -0.3);
      b.add(G.box(0.016 * s, 0.04 * s, 0.02 * s), mat(WOOD), x, y + 0.03 * s, z + 0.025 * s, 0.3);
      break;
    case 'cane':
      b.add(G.cyl(0.007 * s, 0.007 * s, 0.26 * s, 5), mat(0x141418), x, y - 0.02 * s, z + 0.02 * s, 0.1);
      b.add(G.sph(0.016 * s, 6, 4), mat(BRASS, { metal: 0.8, rough: 0.3 }), x, y + 0.11 * s, z + 0.03 * s);
      break;
  }
}

function headgear(c: FigureCtx, kind: Headgear | undefined, headY: number, s: number) {
  const { b } = c;
  switch (kind) {
    case 'pith':
      b.add(G.dome(0.06 * s), mat(0xd8c8a0), 0, headY + 0.015 * s, 0, 0, 0, 0, 1, 1.15, 1.1);
      b.add(G.cyl(0.08 * s, 0.08 * s, 0.008 * s, 10), mat(0xd8c8a0), 0, headY + 0.015 * s, 0.005 * s);
      break;
    case 'shako':
      b.add(G.cyl(0.05 * s, 0.045 * s, 0.08 * s, 8), mat(0x1a1a1a), 0, headY + 0.06 * s, 0);
      b.add(G.box(0.07 * s, 0.006 * s, 0.035 * s), mat(0x1a1a1a), 0, headY + 0.025 * s, 0.045 * s);
      b.add(G.sph(0.013 * s, 5, 4), c.ownerMat, 0, headY + 0.105 * s, 0.03 * s);
      break;
    case 'busby':
      b.add(G.cyl(0.055 * s, 0.05 * s, 0.1 * s, 8), mat(0x141414, { rough: 1 }), 0, headY + 0.06 * s, 0);
      b.add(G.cone(0.01 * s, 0.05 * s, 4), mat(0xf0f0f0), 0.03 * s, headY + 0.12 * s, 0);
      break;
    case 'pickelhaube':
      b.add(G.dome(0.058 * s), mat(0x1a1a1a, { rough: 0.4 }), 0, headY + 0.015 * s, 0, 0, 0, 0, 1, 1.2, 1.1);
      b.add(G.cone(0.012 * s, 0.05 * s, 6), mat(BRASS, { metal: 0.8, rough: 0.3 }), 0, headY + 0.1 * s, 0);
      b.add(G.box(0.05 * s, 0.006 * s, 0.03 * s), mat(0x1a1a1a), 0, headY + 0.01 * s, 0.05 * s);
      break;
    case 'stahlhelm':
      b.add(G.dome(0.062 * s), mat(0x5a6052, { rough: 0.5, metal: 0.3 }), 0, headY + 0.005 * s, 0, 0, 0, 0, 1, 1.1, 1.1);
      b.add(G.cyl(0.07 * s, 0.075 * s, 0.025 * s, 10), mat(0x5a6052, { rough: 0.5, metal: 0.3 }), 0, headY, -0.005 * s);
      break;
    case 'papakha':
      b.add(G.cyl(0.058 * s, 0.055 * s, 0.075 * s, 9), mat(0x4a4038, { rough: 1 }), 0, headY + 0.045 * s, 0);
      b.add(G.cyl(0.04 * s, 0.04 * s, 0.01 * s, 9), c.ownerMat, 0, headY + 0.085 * s, 0);
      break;
    case 'tophat':
      b.add(G.cyl(0.042 * s, 0.045 * s, 0.1 * s, 10), mat(0x141418, { rough: 0.35 }), 0, headY + 0.08 * s, 0);
      b.add(G.cyl(0.075 * s, 0.075 * s, 0.008 * s, 12), mat(0x141418, { rough: 0.35 }), 0, headY + 0.032 * s, 0);
      b.add(G.cyl(0.046 * s, 0.046 * s, 0.015 * s, 10), c.ownerMat, 0, headY + 0.045 * s, 0);
      break;
    case 'hood':
      b.add(G.cone(0.075 * s, 0.15 * s, 7), c.body, 0, headY + 0.03 * s, -0.01 * s);
      b.add(G.sph(0.04 * s, 6, 5), mat(0x050505), 0, headY - 0.005 * s, 0.025 * s);
      if (c.glow) for (const x of [-0.015, 0.015]) b.add(G.sph(0.008 * s, 4, 3), c.glow, x * s, headY + 0.005 * s, 0.055 * s);
      break;
    case 'nemes':
      b.add(G.dome(0.062 * s), mat(BRASS, { metal: 0.6, rough: 0.35 }), 0, headY + 0.01 * s, 0, 0, 0, 0, 1, 1, 1.1);
      for (const x of [-1, 1]) b.add(G.box(0.03 * s, 0.11 * s, 0.025 * s), mat(0x2a5ab0), x * 0.055 * s, headY - 0.04 * s, 0.01 * s);
      b.add(G.box(0.08 * s, 0.1 * s, 0.03 * s), mat(BRASS, { metal: 0.6 }), 0, headY - 0.04 * s, -0.045 * s);
      break;
    case 'crest':
      b.add(G.dome(0.06 * s), c.metal, 0, headY + 0.012 * s, 0, 0, 0, 0, 1, 1.2, 1.15);
      b.add(G.box(0.012 * s, 0.09 * s, 0.11 * s), c.glow ?? c.trim, 0, headY + 0.08 * s, -0.01 * s);
      break;
    case 'deerstalker':
      b.add(G.dome(0.058 * s), mat(0x8a7454, { rough: 1 }), 0, headY + 0.012 * s, 0, 0, 0, 0, 1, 0.9, 1.05);
      for (const z of [-1, 1]) b.add(G.box(0.05 * s, 0.006 * s, 0.03 * s), mat(0x8a7454, { rough: 1 }), 0, headY + 0.015 * s, z * 0.06 * s, z * -0.25);
      break;
    case 'goggles':
      b.add(G.cyl(0.052 * s, 0.052 * s, 0.014 * s, 10), mat(0x3a2a1a), 0, headY + 0.03 * s, 0);
      for (const x of [-0.022, 0.022]) b.add(G.cyl(0.017 * s, 0.017 * s, 0.014 * s, 8), mat(BRASS, { metal: 0.8, rough: 0.3 }), x * s, headY + 0.04 * s, 0.045 * s, Math.PI / 2);
      for (const x of [-0.022, 0.022]) b.add(G.cyl(0.012 * s, 0.012 * s, 0.016 * s, 8), glowMat(c.spec.glow ?? 0x9ad8ff, 1.4), x * s, headY + 0.04 * s, 0.047 * s, Math.PI / 2);
      break;
    case 'slouch':
      b.add(G.cyl(0.085 * s, 0.085 * s, 0.008 * s, 12), mat(0x6a5236, { rough: 1 }), 0, headY + 0.028 * s, 0, 0.12);
      b.add(G.cyl(0.04 * s, 0.05 * s, 0.05 * s, 9), mat(0x6a5236, { rough: 1 }), 0, headY + 0.055 * s, 0);
      b.add(G.cyl(0.051 * s, 0.051 * s, 0.012 * s, 9), mat(0x2a1e14), 0, headY + 0.038 * s, 0);
      break;
    case 'bandages':
      b.add(G.sph(0.054 * s, 8, 6), mat(0xf0ece0, { rough: 1 }), 0, headY, 0);
      for (const x of [-0.02, 0.02]) b.add(G.cyl(0.013 * s, 0.013 * s, 0.01 * s, 8), mat(0x0a0a0c, { rough: 0.2 }), x * s, headY + 0.005 * s, 0.05 * s, Math.PI / 2);
      b.add(G.cyl(0.042 * s, 0.045 * s, 0.1 * s, 10), mat(0x141418, { rough: 0.35 }), 0, headY + 0.08 * s, 0);
      b.add(G.cyl(0.075 * s, 0.075 * s, 0.008 * s, 12), mat(0x141418, { rough: 0.35 }), 0, headY + 0.032 * s, 0);
      break;
    case 'tiara':
      b.add(G.tor(0.04 * s, 0.006 * s), mat(BRASS, { metal: 0.9, rough: 0.2 }), 0, headY + 0.035 * s, 0, Math.PI / 2);
      b.add(G.oct(0.012 * s), glowMat(c.spec.glow ?? 0xff3a4a, 1.6), 0, headY + 0.05 * s, 0.035 * s);
      b.add(G.cone(0.05 * s, 0.12 * s, 7), mat(0x1a0a10), 0, headY - 0.02 * s, -0.035 * s, -0.35);
      break;
    case 'conical':
      // A broad straw hat.
      b.add(G.cone(0.1 * s, 0.05 * s, 12), mat(0xc8a868, { rough: 1 }), 0, headY + 0.05 * s, 0);
      b.add(G.cyl(0.045 * s, 0.045 * s, 0.008 * s, 10), c.ownerMat, 0, headY + 0.03 * s, 0);
      break;
    case 'mandarin':
      // A round official's cap with a knob of rank and a red tassel.
      b.add(G.dome(0.058 * s), mat(0x1a1a1e, { rough: 0.6 }), 0, headY + 0.02 * s, 0, 0, 0, 0, 1, 0.7, 1);
      b.add(G.cyl(0.066 * s, 0.066 * s, 0.014 * s, 12), mat(0x1a1a1e, { rough: 0.6 }), 0, headY + 0.024 * s, 0);
      b.add(G.cone(0.05 * s, 0.025 * s, 10), mat(0xa82018, { rough: 1 }), 0, headY + 0.055 * s, 0);
      b.add(G.sph(0.012 * s, 6, 4), c.glow ?? mat(BRASS, { metal: 0.8, rough: 0.3 }), 0, headY + 0.072 * s, 0);
      break;
    case 'captain':
      b.add(G.cyl(0.055 * s, 0.05 * s, 0.03 * s, 10), mat(0x1a1e2a), 0, headY + 0.04 * s, 0);
      b.add(G.box(0.06 * s, 0.006 * s, 0.03 * s), mat(0x0a0a0a), 0, headY + 0.028 * s, 0.05 * s);
      break;
    default:
      break;
  }
}

interface HumanoidOpts {
  robe?: boolean;
  noWeapon?: boolean;
  hat?: Headgear;
  coat?: boolean;
  skinHead?: THREE.Material;
  /** Seated, for cavalry. */
  rider?: boolean;
}

/** Where a humanoid's head and chest ended up (for creatures that add features). */
interface HumanoidInfo {
  headY: number;
  headZ: number;
  torsoY: number;
  /** Seat point (riders), in the figure's own coordinates. */
  seat?: THREE.Vector3;
  /** Its bones by role (rigged figures with the parts library). */
  bones: Record<string, number>;
}

const HORSE_COATS = [0x4a2e1c, 0x6a4022, 0x1e1814, 0x6e685e, 0x352419];
const NO_MOUSTACHE = new Set<Headgear>(['tiara', 'slouch', 'hood', 'bandages', 'nemes', 'crest', 'goggles']);

function roleMat(c: FigureCtx, p: PartPiece, skin?: THREE.Material, hide?: number): THREE.Material {
  switch (p.role) {
    case 'body':
      return smoothOf(c.body);
    case 'trim':
      return smoothOf(c.trim);
    case 'skin':
      return smoothOf(skin ?? c.skin);
    case 'facing':
    case 'owner':
      return smoothOf(c.ownerMat);
    case 'metal':
      return smoothOf(c.metal);
    case 'glow':
      return c.glow ?? glowMat(p.color.getHex(), 2);
    case 'stonebody':
      return mat((c.body as THREE.MeshStandardMaterial).color.getHex(), { tex: 'stone', texScale: 6, rough: 0.95, smooth: true });
    case 'hide':
      return mat(hide ?? HORSE_COATS[0], { rough: 0.7, smooth: true });
    default:
      return mat(p.color.getHex(), { metal: p.metalness, rough: p.roughness, smooth: true });
  }
}

const translate = (v: number[], s: number) => new THREE.Matrix4().makeTranslation(v[0] * s, v[1] * s, v[2] * s);

/**
 * A figure assembled from the Blender parts library: a lean, period-correct
 * body in the right outfit and pose, head, hair, hat, weapon and shield.
 * ~0.44 tall at s = 1, facing +z. Falls back to simple shapes without assets.
 */
function humanoid(c: FigureCtx, s = 1, opts: HumanoidOpts = {}): HumanoidInfo {
  if (!figureAssetsReady()) return humanoidSimple(c, s, opts);
  const { b, spec } = c;
  const w = opts.noWeapon ? 'none' : spec.weapon ?? 'none';
  const pose = opts.rider
    ? w === 'lance' || w === 'spear' ? 'lance' : w === 'none' ? 'rest' : 'one'
    : w === 'none' ? 'rest' : w === 'rifle' && !opts.robe ? 'rifle' : w === 'spear' || w === 'staff' || w === 'lance' ? 'pole' : 'one';
  const outfit = opts.robe ? 'robe' : opts.coat ? 'coat' : 'tunic';
  const body = figurePart(opts.rider ? `rider_${pose}` : `body_${outfit}_${pose}`) ?? figurePart('body_tunic_rest');
  if (!body) return humanoidSimple(c, s, opts);
  const root = new THREE.Matrix4().makeScale(s, s, s);
  const rigPose = opts.rider ? (pose === 'lance' ? 'lance' : pose === 'rest' ? 'rest' : 'one') : (pose as 'rifle' | 'one' | 'pole' | 'rest');
  const bones = b.addRig(humanBones(rigPose, !!opts.rider, s), { kind: 'humanoid', pose: rigPose, rider: !!opts.rider, robe: !!opts.robe });
  const cands = (role: string) => humanCandidates(role).map((r) => bones[r]).filter((i) => i != null);
  const split: ArmSplit = {
    arm: new Set([bones.armR, bones.foreR, bones.handR, bones.armL, bones.foreL, bones.handL]),
    chest: bones.chest,
    region: torsoSide(outfit, !!opts.rider, s),
    shoulderY: 1.4 * K * s,
  };
  b.addPart(body, (p) => roleMat(c, p, opts.skinHead), root, (p) => cands(p.role), split);
  const hv = body.anchors.head;
  const headM = root.clone().multiply(translate(hv, 1));
  const part = (name: string, m: THREE.Matrix4, skin?: THREE.Material, bone?: number) => {
    const p = figurePart(name);
    if (p) b.addPart(p, (pc) => roleMat(c, pc, skin), m, () => bone);
  };
  part('head', headM, opts.skinHead, bones.head);
  const hat = opts.hat ?? spec.hat ?? 'none';
  const bare = opts.skinHead != null;
  if (!bare && hat !== 'hood' && hat !== 'bandages' && hat !== 'nemes' && hat !== 'crest') part('hair', headM, undefined, bones.head);
  if (!bare && !NO_MOUSTACHE.has(hat) && hash2(spec.body, spec.trim, 11) < 0.55) part('moustache', headM, undefined, bones.head);
  if (hat !== 'none') part(`hat_${hat}`, headM, undefined, bones.head);
  if (w !== 'none' && body.anchors.weapon) part(`wpn_${w}`, root.clone().multiply(new THREE.Matrix4().fromArray(body.anchors.weapon)), undefined, bones.handR);
  if (spec.shield && body.anchors.shield) part('shield', root.clone().multiply(new THREE.Matrix4().fromArray(body.anchors.shield)), undefined, bones.foreL);
  const headY = hv[1] * s;
  const torsoY = 0.315 * s;
  b.skinTo = bones.head ?? null;
  if (spec.horns) for (const side of [-1, 1]) b.add(G.cone(0.012 * s, 0.07 * s, 4), mat(0x2a2020), side * 0.022 * s, headY + 0.04 * s, hv[2] * s, 0, 0, side * -0.6);
  b.skinTo = null;
  if (spec.wings === 'bat') batWings(c, s, torsoY, bones.chest);
  const seat = body.anchors.seat ? new THREE.Vector3(...body.anchors.seat).multiplyScalar(s) : undefined;
  return { headY, headZ: hv[2] * s, torsoY, seat, bones };
}

/** Bones for a pair of wings on a back (devils, night-gaunts), so they beat. Returns [right, left]. */
function wingBones(b: Builder, root: THREE.Vector3, reach: number, parent: number | undefined, kind: 'bat' | 'feather' = 'bat'): [number | undefined, number | undefined] {
  const plans: BonePlan[] = [-1, 1].map((side, i) => {
    const r = new THREE.Vector3(side * root.x, root.y, root.z);
    return { role: `wing${i}`, parent: null, pivot: r, segs: [{ a: r, b: new THREE.Vector3(side * (root.x + reach), root.y + reach * 0.3, root.z), r: reach * 0.35 }] };
  });
  const w = b.addRig(plans, { kind: 'wings', wing: kind, legs: [{ side: -1, front: true }, { side: 1, front: true }] }, parent ?? 0);
  return [w.wing0, w.wing1];
}

function batWings(c: FigureCtx, s: number, torsoY: number, chest: number | undefined) {
  const { b } = c;
  const wm = mat(0x1a0a10, { rough: 0.5 });
  const bones = wingBones(b, new THREE.Vector3(0.04 * s, torsoY + 0.06 * s, -0.06 * s), 0.3 * s, chest);
  for (const [i, side] of [-1, 1].entries()) {
    b.skinTo = bones[i] ?? null;
    b.add(G.box(0.24 * s, 0.14 * s, 0.006 * s), wm, side * 0.15 * s, torsoY + 0.06 * s, -0.06 * s, 0, side * 0.5, side * 0.35);
    b.add(G.cone(0.01 * s, 0.05 * s, 3), wm, side * 0.26 * s, torsoY + 0.15 * s, -0.12 * s, 0, 0, side * -0.4);
  }
  b.skinTo = null;
}

/** Bones for a creature from the parts library (none for vehicles and shapeless things). */
function creatureRig(b: Builder, name: string, m: THREE.Matrix4): Record<string, number> {
  const toFig = (p: V3) => gameUnits(p).applyMatrix4(m);
  const scale = m.getMaxScaleOnAxis();
  const beast = BEASTS[name];
  if (beast) {
    const r = beastBones(beast, toFig, scale);
    const idx = b.addRig(r.plans, r.info);
    if (r.wings) Object.assign(idx, b.addRig(r.wings.plans, r.wings.info, idx.body));
    return idx;
  }
  if (name === 'shoggoth') return b.addRig(blobBones(toFig, scale), { kind: 'blob' });
  const biped = BIPEDS[name];
  if (biped) {
    const idx = b.addRig(bipedBones(biped, toFig), { kind: 'humanoid', pose: 'rest', heavy: biped.heavy });
    if (biped.wings) {
      const w = wingPlans(biped.wings, 'bat', toFig, scale);
      Object.assign(idx, b.addRig(w.plans, w.info, idx.chest));
    }
    return idx;
  }
  return {};
}

/** A Martian fighting-machine's bones: the hood, three jointed legs, the heat-ray arm and the tentacles. */
function tripodRig(b: Builder, H: number) {
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const plans: BonePlan[] = [{ role: 'body', parent: null, pivot: v(0, H, 0), segs: [{ a: v(0, H - 0.07, 0), b: v(0, H + 0.06, 0), r: 0.12 }] }];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + Math.PI / 2;
    const hip = v(Math.cos(a) * 0.05, H - 0.06, Math.sin(a) * 0.05);
    const knee = v(Math.cos(a) * 0.19, H + 0.07, Math.sin(a) * 0.19);
    const foot = v(Math.cos(a) * 0.3, 0.012, Math.sin(a) * 0.3);
    plans.push({ role: `leg${k}`, parent: 'body', pivot: hip, segs: [{ a: hip, b: knee, r: 0.02 }] });
    plans.push({ role: `leg${k}lo`, parent: `leg${k}`, pivot: knee, segs: [{ a: knee, b: foot, r: 0.02 }] });
  }
  const sh = v(0.06, H - 0.05, 0.07);
  const el = v(0.12, H - 0.13, 0.15);
  plans.push({ role: 'arm', parent: 'body', pivot: sh, segs: [{ a: sh, b: el, r: 0.025 }, { a: el, b: v(0.14, H - 0.1, 0.28), r: 0.03 }] });
  [-0.04, 0, 0.04].forEach((x, i) => {
    const t0 = v(x, H - 0.07, -0.02);
    const t1 = v(x * 1.6, H - 0.2, 0.02);
    plans.push({ role: `ten${i}`, parent: 'body', pivot: t0, segs: [{ a: t0, b: t1, r: 0.012 }, { a: t1, b: v(x * 1.2, H - 0.3, 0.06), r: 0.012 }] });
  });
  b.addRig(plans, { kind: 'tripod' });
}

/** The original primitive figure, used if the parts library didn't load. */
function humanoidSimple(c: FigureCtx, s = 1, opts: HumanoidOpts = {}): HumanoidInfo {
  const { b, spec } = c;
  const legH = 0.15 * s;
  if (opts.robe) {
    b.add(G.cyl(0.065 * s, 0.1 * s, 0.24 * s, 8), c.body, 0, 0.12 * s, 0);
  } else {
    b.add(G.box(0.05 * s, legH, 0.06 * s), c.trim, -0.035 * s, legH / 2, 0);
    b.add(G.box(0.05 * s, legH, 0.06 * s), c.trim, 0.035 * s, legH / 2, 0);
    b.add(G.box(0.055 * s, 0.04 * s, 0.07 * s), mat(0x1a1410), -0.035 * s, 0.02 * s, 0.005 * s);
    b.add(G.box(0.055 * s, 0.04 * s, 0.07 * s), mat(0x1a1410), 0.035 * s, 0.02 * s, 0.005 * s);
    if (opts.coat) b.add(G.cyl(0.07 * s, 0.085 * s, 0.1 * s, 8), c.body, 0, legH + 0.0 * s, 0);
  }
  const torsoY = opts.robe ? 0.26 * s : legH + 0.07 * s;
  b.add(G.box(0.13 * s, 0.15 * s, 0.08 * s), c.body, 0, torsoY, 0);
  // cross belt / sash in owner colour
  b.add(G.box(0.02 * s, 0.17 * s, 0.085 * s), c.ownerMat, 0, torsoY, 0, 0, 0, 0.6);
  b.add(G.box(0.135 * s, 0.022 * s, 0.085 * s), mat(0x2a2018), 0, torsoY - 0.06 * s, 0);
  // arms
  b.add(G.box(0.035 * s, 0.13 * s, 0.04 * s), c.body, -0.085 * s, torsoY - 0.01 * s, 0.01 * s, 0, 0, 0.12);
  b.add(G.box(0.035 * s, 0.13 * s, 0.04 * s), c.body, 0.085 * s, torsoY - 0.01 * s, 0.02 * s, -0.5, 0, -0.1);
  // head
  const headY = torsoY + 0.12 * s;
  b.add(G.sph(0.048 * s, 7, 5), opts.skinHead ?? c.skin, 0, headY, 0);
  headgear(c, opts.hat ?? spec.hat, headY, s);
  if (spec.horns) for (const side of [-1, 1]) b.add(G.cone(0.015 * s, 0.07 * s, 4), mat(0x2a2020), side * 0.04 * s, headY + 0.05 * s, 0, 0, 0, side * -0.6);
  if (spec.shield) b.add(G.cyl(0.07 * s, 0.07 * s, 0.016 * s, 8), c.ownerMat, -0.11 * s, torsoY - 0.02 * s, 0.04 * s, Math.PI / 2, 0, 0.1);
  if (spec.wings === 'bat') {
    const wm = mat(0x1a0a10, { rough: 0.5 });
    for (const side of [-1, 1]) {
      b.add(G.box(0.24 * s, 0.14 * s, 0.006 * s), wm, side * 0.15 * s, torsoY + 0.06 * s, -0.06 * s, 0, side * 0.5, side * 0.35);
      b.add(G.cone(0.01 * s, 0.05 * s, 3), wm, side * 0.26 * s, torsoY + 0.15 * s, -0.12 * s, 0, 0, side * -0.4);
    }
  }
  if (!opts.noWeapon) weapon(c, 0.11 * s, torsoY - 0.08 * s, 0.05 * s, s);
  return { headY, headZ: 0, torsoY, bones: {} };
}

function quadruped(c: FigureCtx, s: number, kind: 'horse' | 'beast' | 'bear' | 'lion' | 'drake', bodyMat: THREE.Material, accent: THREE.Material) {
  const { b } = c;
  const long = kind === 'horse' || kind === 'drake' ? 1.2 : kind === 'bear' ? 1.05 : 1;
  const legH = (kind === 'beast' ? 0.1 : kind === 'bear' ? 0.11 : 0.15) * s;
  const bodyH = kind === 'bear' ? 0.15 : 0.11;
  const bodyW = kind === 'bear' ? 0.16 : kind === 'lion' ? 0.13 : 0.12;
  b.add(G.box(bodyW * s, bodyH * s, 0.26 * s * long), bodyMat, 0, legH + bodyH * 0.45 * s, 0);
  for (const [lx, lz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) b.add(G.box(0.04 * s, legH + 0.02 * s, 0.04 * s), bodyMat, lx * (bodyW / 2.6) * s, legH / 2, lz * 0.1 * s * long);
  const neckZ = 0.14 * s * long;
  if (kind === 'drake') {
    b.add(G.cyl(0.03 * s, 0.05 * s, 0.22 * s, 5), bodyMat, 0, legH + 0.16 * s, neckZ + 0.03 * s, 0.6);
    b.add(G.box(0.07 * s, 0.06 * s, 0.13 * s), bodyMat, 0, legH + 0.26 * s, neckZ + 0.12 * s);
    b.add(G.cone(0.04 * s, 0.3 * s, 5), bodyMat, 0, legH + 0.04 * s, -0.27 * s, -1.9);
  } else if (kind === 'beast' || kind === 'bear') {
    const hb = kind === 'bear' ? 1.25 : 1;
    b.add(G.box(0.07 * s * hb, 0.08 * s * hb, 0.08 * s), bodyMat, 0, legH + 0.11 * s, neckZ + 0.02 * s, 0.9);
    b.add(G.box(0.08 * s * hb, 0.07 * s * hb, 0.09 * s), bodyMat, 0, legH + 0.13 * s, neckZ + 0.08 * s);
    b.add(G.box(0.045 * s * hb, 0.04 * s * hb, 0.07 * s), bodyMat, 0, legH + 0.11 * s, neckZ + 0.15 * s);
    for (const side of [-1, 1]) b.add(kind === 'bear' ? G.sph(0.02 * s, 5, 4) : G.cone(0.018 * s, 0.05 * s, 4), bodyMat, side * 0.03 * s * hb, legH + 0.19 * s, neckZ + 0.06 * s);
    if (kind === 'beast') b.add(G.cone(0.035 * s, 0.16 * s, 5), accent, 0, legH + 0.08 * s, -0.17 * s * long, -2.2);
  } else if (kind === 'lion') {
    b.add(G.sph(0.08 * s, 8, 6), accent, 0, legH + 0.17 * s, neckZ + 0.02 * s);
    b.add(G.cone(0.02 * s, 0.14 * s, 4), bodyMat, 0, legH + 0.08 * s, -0.17 * s, -2.1);
  } else {
    b.add(G.box(0.06 * s, 0.13 * s, 0.07 * s), bodyMat, 0, legH + 0.14 * s, neckZ, 0.5);
    b.add(G.box(0.06 * s, 0.06 * s, 0.12 * s), bodyMat, 0, legH + 0.2 * s, neckZ + 0.06 * s);
    b.add(G.cone(0.02 * s, 0.12 * s, 4), accent, 0, legH + 0.08 * s, -0.15 * s * long, -2.0);
  }
  if (c.spec.antlers) {
    for (const side of [-1, 1]) {
      b.add(G.cyl(0.006 * s, 0.008 * s, 0.14 * s, 3), mat(0xe8dcc0), side * 0.03 * s, legH + 0.25 * s, neckZ + 0.06 * s, 0, 0, side * -0.4);
      b.add(G.cyl(0.005 * s, 0.006 * s, 0.07 * s, 3), mat(0xe8dcc0), side * 0.065 * s, legH + 0.3 * s, neckZ + 0.08 * s, 0.3, 0, side * 0.5);
    }
  }
  if (kind === 'drake' || c.spec.wings === 'feather') {
    const wingMat = kind === 'drake' ? accent : mat(0xd8c8a0);
    for (const side of [-1, 1]) b.add(G.box(0.32 * s, 0.01 * s, 0.16 * s), wingMat, side * 0.2 * s, legH + 0.16 * s, -0.02 * s, 0, 0, side * 0.45);
  }
  if (c.glow && kind === 'beast') b.add(G.box(0.124 * s, 0.02 * s, 0.24 * s * long), c.glow, 0, legH + 0.1 * s, 0);
  if (c.glow && kind === 'drake') {
    for (const x of [-0.02, 0.02]) b.add(G.sph(0.012 * s, 4, 3), c.glow, x, legH + 0.28 * s, neckZ + 0.18 * s);
    b.add(G.box(0.04 * s, 0.03 * s, 0.2 * s), c.glow, 0, legH + 0.115 * s, 0);
  }
}

/** Bipedal saurian (raptor mount or tyrant lizard), facing +z. */
function theropod(c: FigureCtx, s: number, bodyMat: THREE.Material, belly: THREE.Material) {
  const { b } = c;
  b.add(G.sph(0.09 * s, 8, 6), bodyMat, 0, 0.2 * s, 0, 0, 0, 0, 0.9, 0.85, 1.5);
  b.add(G.cone(0.06 * s, 0.32 * s, 6), bodyMat, 0, 0.21 * s, -0.24 * s, -1.75);
  b.add(G.box(0.05 * s, 0.07 * s, 0.07 * s), bodyMat, 0, 0.28 * s, 0.12 * s, 0.6);
  b.add(G.box(0.07 * s, 0.07 * s, 0.13 * s), bodyMat, 0, 0.33 * s, 0.19 * s);
  b.add(G.box(0.06 * s, 0.02 * s, 0.1 * s), belly, 0, 0.29 * s, 0.2 * s, -0.25);
  for (const side of [-1, 1]) {
    b.add(G.box(0.04 * s, 0.14 * s, 0.05 * s), bodyMat, side * 0.05 * s, 0.1 * s, -0.02 * s, 0.25);
    b.add(G.box(0.045 * s, 0.02 * s, 0.07 * s), bodyMat, side * 0.05 * s, 0.01 * s, 0.02 * s);
    b.add(G.box(0.012 * s, 0.05 * s, 0.015 * s), bodyMat, side * 0.04 * s, 0.2 * s, 0.11 * s, 0.6);
  }
}

function buildFigure(spec: ModelSpec, owner: number, race?: RaceId): THREE.Group {
  const b = new Builder(true);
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
    glow: spec.glow != null ? glowMat(spec.glow) : null,
  };
  // Vehicles, guns and creatures modelled in Blender (game units, facing +z), coloured per unit.
  // A creature with a rig gets its bones first and is skinned to them.
  const vehicle = (name: string, m = new THREE.Matrix4(), mc: FigureCtx = c): Record<string, number> | null => {
    const p = figurePart(name);
    if (!p) return null;
    const bones = creatureRig(b, name, m);
    const all = Builder.all(bones);
    b.addPart(p, (pc) => roleMat(mc, pc), m, all.length ? () => all : () => 0);
    return bones;
  };
  /** A gun on its carriage, on a bone of its own so it can recoil. */
  const gun = (name: string): boolean => {
    const p = figurePart(name);
    if (!p) return false;
    const g = b.addRig([{ role: 'gun', parent: null, pivot: new THREE.Vector3(0, 0.08, 0), segs: [] }], { kind: 'gun' });
    b.addPart(p, (pc) => roleMat(c, pc), new THREE.Matrix4(), () => g.gun);
    return true;
  };
  switch (spec.arch) {
    case 'infantry':
      humanoid(c, 1);
      break;
    case 'rifleman':
      humanoid(c, 1, { coat: true });
      break;
    case 'archer':
      humanoid(c, 1);
      break;
    case 'mage':
      humanoid(c, 1, { robe: true });
      break;
    case 'ascendant': {
      humanoid(c, 1.1, { robe: true });
      b.add(G.tor(0.12, 0.008), c.glow ?? c.trim, 0, 0.62, 0, Math.PI / 2);
      b.add(G.oct(0.035), c.glow ?? c.trim, -0.13, 0.42, 0.06);
      break;
    }
    case 'settler': {
      const wagon = figurePart('wagon');
      if (wagon) {
        // A covered wagon with the colonist walking at the lead.
        b.addPart(wagon, (p) => roleMat(c, p), new THREE.Matrix4().makeScale(0.82, 0.82, 0.82));
        const fig = new Builder(true);
        humanoid({ ...c, b: fig }, 0.85, { noWeapon: true });
        b.merge(fig, -0.2, 0, 0.36);
        break;
      }
      b.add(G.box(0.2, 0.08, 0.3), mat(0x7a5a3a), 0, 0.09, 0);
      for (const [x, z] of [[-0.11, 0.1], [0.11, 0.1], [-0.11, -0.1], [0.11, -0.1]]) b.add(G.cyl(0.05, 0.05, 0.02, 8), mat(0x3a2a1a), x, 0.05, z, 0, 0, Math.PI / 2);
      b.add(G.cyl(0.11, 0.11, 0.28, 8, ), mat(0xe8e0c8), 0, 0.17, 0, Math.PI / 2, 0, 0);
      b.add(G.box(0.012, 0.1, 0.012), mat(WOOD), 0.08, 0.3, -0.12);
      b.add(G.box(0.08, 0.05, 0.004), c.ownerMat, 0.12, 0.33, -0.12);
      const fig = new Builder(true);
      humanoid({ ...c, b: fig }, 0.8, { noWeapon: true });
      b.merge(fig, 0, 0, 0.24);
      break;
    }
    case 'cavalry': {
      const mount = spec.mount ?? 'horse';
      const RIDER = 0.72;
      // Seat the rider so their seat lands at `seatY` (simple figures fall back to the old offsets).
      const seatRider = (seatY: number, z: number, mountBone = 0) => {
        const rider = new Builder(true);
        const info = humanoid({ ...c, b: rider }, figureAssetsReady() ? RIDER : 0.8, { rider: true });
        if (info.seat) b.merge(rider, -info.seat.x, seatY - info.seat.y, z - info.seat.z, 1, 0, mountBone);
        else b.merge(rider, 0, seatY - 0.12, z, 1, 0, mountBone);
      };
      const horse = figurePart('horse');
      if (mount === 'horse' && horse) {
        const hide = HORSE_COATS[Math.floor(hash2(spec.body, spec.trim, 5) * HORSE_COATS.length)];
        const hm = new THREE.Matrix4().makeScale(RIDER, RIDER, RIDER);
        const rb = beastBones(HORSE, (p) => metresAt(1)(p).applyMatrix4(hm), K * RIDER);
        const hb = b.addRig(rb.plans, rb.info);
        const all = Builder.all(hb);
        b.addPart(horse, (p) => roleMat(c, p, undefined, hide), hm, () => all);
        const sa = horse.anchors.saddle;
        seatRider(sa[1] * RIDER, sa[2] * RIDER, hb.body);
        break;
      }
      const mountName = mount === 'bear' ? 'bear' : mount === 'raptor' ? 'theropod' : undefined;
      const mountPart = mountName ? figurePart(mountName) : undefined;
      if (mountName && mountPart) {
        const ms = mount === 'raptor' ? 0.85 : 1;
        const mc = mount === 'raptor' ? { ...c, body: mat(0x5a7a4a), trim: mat(0xc8c090) } : { ...c, body: mat(0x4a3424, { rough: 1 }) };
        const mb = vehicle(mountName, new THREE.Matrix4().makeScale(ms, ms, ms), mc);
        const sa = mountPart.anchors.saddle;
        seatRider(sa[1] * ms, sa[2] * ms, mb?.body);
        break;
      }
      const rider = new Builder(true);
      humanoid({ ...c, b: rider }, 0.8, {});
      if (mount === 'raptor') {
        theropod(c, 1, mat(0x5a7a4a), mat(0xc8c090));
        b.add(G.box(0.1, 0.03, 0.12), c.ownerMat, 0, 0.29, 0);
        seatRider(0.31, -0.02);
      } else if (mount === 'chariot') {
        b.add(G.box(0.18, 0.08, 0.14), mat(BRASS, { metal: 0.6, rough: 0.35 }), 0, 0.1, -0.06);
        for (const x of [-0.11, 0.11]) b.add(G.cyl(0.07, 0.07, 0.015, 10), mat(BRASS, { metal: 0.6 }), x, 0.07, -0.06, 0, 0, Math.PI / 2);
        b.add(G.cyl(0.008, 0.008, 0.2, 4), mat(WOOD), 0, 0.08, 0.08, Math.PI / 2);
        b.add(G.sph(0.08, 8, 6), mat(0x1e3a4a, { metal: 0.6, rough: 0.3 }), 0, 0.09, 0.22, 0, 0, 0, 1, 0.7, 1.3);
        b.add(G.box(0.18, 0.005, 0.1), glowMat(0x5ab0ff, 1.2), 0, 0.12, 0.22);
        b.merge(rider, 0, 0.1, -0.08);
      } else if (mount === 'gaunt') {
        const gm = mat(0x16161c, { rough: 0.4 });
        b.add(G.box(0.09, 0.2, 0.06), gm, 0, 0.28, 0.02, 0.9);
        b.add(G.sph(0.045, 6, 5), gm, 0, 0.34, 0.15);
        for (const side of [-1, 1]) {
          b.add(G.box(0.34, 0.008, 0.18), gm, side * 0.22, 0.34, -0.02, 0, 0, side * 0.35);
          b.add(G.cone(0.012, 0.06, 4), gm, side * 0.025, 0.38, 0.16, 0, 0, side * -0.5);
        }
        seatRider(0.32, -0.04);
      } else {
        const bodyMat = mount === 'horse' ? mat(0x5a3a26) : mat(0x4a3424, { rough: 1 });
        quadruped(c, 1, mount === 'bear' ? 'bear' : 'horse', bodyMat, mat(0x2a1e14));
        b.add(G.box(0.13, 0.03, 0.14), c.ownerMat, 0, mount === 'bear' ? 0.3 : 0.27, 0);
        seatRider(mount === 'bear' ? 0.35 : 0.32, -0.02);
      }
      break;
    }
    case 'beast':
      if (vehicle(spec.antlers ? 'stag' : spec.form === 'lizard' ? 'lizard' : 'wolf')) break;
      quadruped(c, 1, 'beast', c.body, c.trim);
      break;
    case 'flyer': {
      b.add(G.sph(0.08, 7, 5).scale(0.9, 0.8, 1.5), c.body, 0, 0.28, 0);
      const wings = wingBones(b, new THREE.Vector3(0.05, 0.29, 0), 0.3, 0, 'feather');
      for (const [i, side] of [-1, 1].entries()) {
        b.skinTo = wings[i] ?? null;
        b.add(G.box(0.3, 0.01, 0.12), c.trim, side * 0.17, 0.3, 0, 0, 0, side * 0.3);
      }
      b.skinTo = null;
      if (c.glow) b.add(G.ico(0.05, 0), c.glow, 0, 0.36, 0);
      break;
    }
    case 'golem': {
      if (vehicle('golem')) break;
      b.add(G.box(0.08, 0.14, 0.09), c.body, -0.06, 0.07, 0);
      b.add(G.box(0.08, 0.14, 0.09), c.body, 0.06, 0.07, 0);
      b.add(G.box(0.24, 0.2, 0.16), c.body, 0, 0.24, 0);
      b.add(G.box(0.07, 0.2, 0.08), c.trim, -0.16, 0.2, 0);
      b.add(G.box(0.07, 0.2, 0.08), c.trim, 0.16, 0.2, 0);
      b.add(G.box(0.1, 0.08, 0.09), c.body, 0, 0.39, 0);
      if (c.glow) {
        b.add(G.oct(0.05), c.glow, 0, 0.25, 0.08);
        for (const x of [-0.025, 0.025]) b.add(G.box(0.015, 0.01, 0.01), c.glow, x, 0.4, 0.046);
      }
      break;
    }
    case 'giant':
      humanoid(c, 1.3, { noWeapon: true });
      break;
    case 'drake':
      if (vehicle('drake')) break;
      quadruped(c, 1.1, 'drake', c.body, c.trim);
      break;
    case 'tripod': {
      // A Martian fighting-machine: a hood on three long jointed legs, with the heat-ray on an arm.
      const shell = mat(spec.body, { metal: 0.75, rough: 0.28 });
      const dark = mat(spec.trim, { metal: 0.5, rough: 0.5 });
      const up = new THREE.Vector3(0, 1, 0);
      const seg = (p: number[], q: number[], r: number, m: THREE.Material) => {
        const d = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
        const len = d.length();
        const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d.normalize()));
        b.add(G.cyl(r, r * 0.85, len, 6), m, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2, e.x, e.y, e.z);
      };
      const H = 0.6;
      tripodRig(b, H);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + Math.PI / 2;
        const hip = [Math.cos(a) * 0.05, H - 0.06, Math.sin(a) * 0.05];
        const knee = [Math.cos(a) * 0.19, H + 0.07, Math.sin(a) * 0.19];
        const foot = [Math.cos(a) * 0.3, 0.012, Math.sin(a) * 0.3];
        seg(hip, knee, 0.013, shell);
        seg(knee, foot, 0.011, shell);
        b.add(G.sph(0.02, 6, 4), dark, knee[0], knee[1], knee[2]);
        b.add(G.cyl(0.026, 0.032, 0.014, 6), dark, foot[0], foot[1], foot[2]);
      }
      // The hood, tilted a little forward, with a band in the owner's colour.
      b.add(G.sph(0.11, 12, 8), shell, 0, H + 0.02, 0, 0.18, 0, 0, 1, 0.58, 1.2);
      b.add(G.cyl(0.1, 0.07, 0.06, 12), dark, 0, H - 0.04, 0);
      b.add(G.tor(0.101, 0.009), c.ownerMat, 0, H - 0.015, 0, Math.PI / 2);
      if (c.glow) b.add(G.sph(0.022, 6, 4), c.glow, 0, H + 0.02, 0.125);
      // The heat-ray, on a jointed arm.
      const sh = [0.06, H - 0.05, 0.07];
      const el = [0.12, H - 0.13, 0.15];
      const box = [0.14, H - 0.1, 0.22];
      seg(sh, el, 0.008, dark);
      seg(el, box, 0.008, dark);
      b.add(G.box(0.035, 0.035, 0.07), shell, box[0], box[1], box[2] + 0.02);
      if (c.glow) b.add(G.cyl(0.012, 0.012, 0.012, 6), c.glow, box[0], box[1], box[2] + 0.06, Math.PI / 2);
      // Handling tentacles hanging beneath.
      for (const x of [-0.04, 0, 0.04]) {
        const t0 = [x, H - 0.07, -0.02];
        const t1 = [x * 1.6, H - 0.2, 0.02];
        const t2 = [x * 1.2, H - 0.3, 0.06];
        seg(t0, t1, 0.005, dark);
        seg(t1, t2, 0.004, dark);
      }
      break;
    }
    case 'tower': {
      // An iron lattice tower on four splayed legs, walking, with an aether-mast at the top.
      const iron = mat(spec.body, { metal: 0.6, rough: 0.45 });
      const brace = mat(spec.trim, { metal: 0.5, rough: 0.5 });
      const up = new THREE.Vector3(0, 1, 0);
      const seg = (p: number[], q: number[], r: number, m: THREE.Material) => {
        const d = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
        const len = d.length();
        const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d.normalize()));
        b.add(G.cyl(r, r, len, 4), m, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2, e.x, e.y, e.z);
      };
      // Width of the tower at a height: wide splayed feet, a waist at the first platform, a slender spire.
      const half = (y: number) => (y < 0.22 ? 0.2 - y * 0.45 : y < 0.5 ? 0.1 - (y - 0.22) * 0.18 : Math.max(0.012, 0.05 - (y - 0.5) * 0.11));
      const levels = [0, 0.08, 0.16, 0.22, 0.32, 0.42, 0.5, 0.62, 0.74, 0.86];
      const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
      // It walks: the lattice below the first platform bends with four legs; the rest is the tower.
      const tb = b.addRig(towerBones(), { kind: 'tower' });
      b.skinAll = Builder.all(tb);
      for (let i = 0; i < levels.length - 1; i++) {
        b.skinTo = i >= 3 ? (tb.body ?? null) : null;
        const y0 = levels[i];
        const y1 = levels[i + 1];
        const w0 = half(y0);
        const w1 = half(y1);
        for (let k = 0; k < 4; k++) {
          const [cx, cz] = corners[k];
          const [nx, nz] = corners[(k + 1) % 4];
          seg([cx * w0, y0, cz * w0], [cx * w1, y1, cz * w1], i < 3 ? 0.012 : 0.008, iron);
          // Cross-bracing on each face.
          seg([cx * w0, y0, cz * w0], [nx * w1, y1, nz * w1], 0.004, brace);
          seg([nx * w0, y0, nz * w0], [cx * w1, y1, cz * w1], 0.004, brace);
        }
      }
      // The great arches between the legs, and the platforms.
      b.skinTo = null;
      for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) b.add(G.tor(0.1, 0.008, Math.PI), brace, Math.sin(r) * 0.12, 0.08, Math.cos(r) * 0.12, 0, r + Math.PI / 2, 0);
      b.skinTo = tb.body ?? null;
      for (const y of [0.22, 0.5]) b.add(G.box(half(y) * 2.3, 0.018, half(y) * 2.3), iron, 0, y, 0);
      b.add(G.box(half(0.22) * 2.32, 0.012, half(0.22) * 2.32), c.ownerMat, 0, 0.235, 0);
      // Feet planted wide, and the mast.
      corners.forEach(([cx, cz], k) => {
        b.skinTo = tb[`leg${k}`] ?? null;
        b.add(G.box(0.05, 0.02, 0.05), brace, cx * 0.2, 0.01, cz * 0.2);
      });
      b.skinTo = tb.body ?? null;
      b.add(G.cyl(0.004, 0.006, 0.12, 4), iron, 0, 0.92, 0);
      if (c.glow) {
        b.add(G.sph(0.022, 6, 4), c.glow, 0, 0.99, 0);
        b.add(G.tor(0.03, 0.004), c.glow, 0, 0.9, 0, Math.PI / 2);
      }
      b.skinTo = null;
      b.skinAll = null;
      break;
    }
    case 'spider': {
      if (vehicle('spider')) break;
      b.add(G.sph(0.09, 7, 5).scale(1, 0.8, 1.3), c.body, 0, 0.12, -0.06);
      b.add(G.sph(0.06, 7, 5), c.body, 0, 0.11, 0.08);
      for (let i = 0; i < 4; i++) for (const side of [-1, 1]) b.add(G.cyl(0.008, 0.008, 0.2, 3), c.trim, side * 0.1, 0.12, 0.08 - i * 0.05, 0, 0, side * 1.0);
      if (c.glow) for (const x of [-0.02, 0.02]) b.add(G.sph(0.012, 4, 3), c.glow, x, 0.13, 0.13);
      break;
    }
    case 'skeleton': {
      const r = humanoid({ ...c, skin: mat(spec.body), body: mat(spec.body), trim: mat(spec.trim) }, 0.95, { hat: spec.hat ?? 'none' });
      b.skinTo = r.bones.head ?? null;
      if (c.glow) for (const x of [-0.016, 0.016]) b.add(G.sph(0.008, 4, 3), c.glow, x, r.headY + 0.004, r.headZ + 0.022);
      b.skinTo = null;
      break;
    }
    case 'elemental': {
      const gm = c.glow ?? c.body;
      b.add(G.ico(0.11, 0), gm, 0, 0.26, 0);
      b.add(G.ico(0.07, 0), glowMat(spec.trim, 1.5), 0, 0.4, 0.02);
      b.add(G.ico(0.05, 0), gm, 0.08, 0.16, 0.03);
      b.add(G.ico(0.04, 0), gm, -0.07, 0.15, -0.02);
      break;
    }
    case 'wraith': {
      const robe = mat(spec.body, { opacity: 0.75, emissive: spec.glow ?? 0, ei: 0.2 });
      b.add(G.cone(0.12, 0.34, 7), robe, 0, 0.3, 0, Math.PI);
      b.add(G.sph(0.06, 7, 5), robe, 0, 0.46, 0);
      if (c.glow) for (const x of [-0.02, 0.02]) b.add(G.sph(0.012, 4, 3), c.glow, x, 0.46, 0.05);
      break;
    }
    case 'gunteam': {
      if (gun('maxim')) {
        const crew = new Builder(true);
        humanoid({ ...c, b: crew, spec: { ...spec, weapon: 'none' } }, 0.8, { noWeapon: true });
        b.merge(crew, -0.13, 0, -0.08, 1, 0.4);
        b.merge(crew, 0.12, 0, -0.1, 1, -0.3);
        break;
      }
      // Tripod machine gun with water jacket, and two crew.
      for (const a of [0, 2.1, 4.2]) b.add(G.cyl(0.006, 0.006, 0.14, 3), mat(IRON), Math.sin(a) * 0.04, 0.06, 0.1 + Math.cos(a) * 0.04, Math.cos(a) * 0.4, 0, -Math.sin(a) * 0.4);
      b.add(G.box(0.05, 0.05, 0.1), mat(IRON, { metal: 0.6 }), 0, 0.13, 0.1);
      b.add(G.cyl(0.022, 0.022, 0.14, 8), mat(0x6a6a50, { metal: 0.5 }), 0, 0.14, 0.2, Math.PI / 2);
      b.add(G.box(0.08, 0.06, 0.01), c.ownerMat, 0, 0.17, 0.06);
      const crew = new Builder(true);
      humanoid({ ...c, b: crew, spec: { ...spec, weapon: 'none' } }, 0.8, { noWeapon: true });
      b.merge(crew, -0.12, 0, -0.04, 1, 0.4);
      b.merge(crew, 0.13, 0, -0.06, 1, -0.3);
      break;
    }
    case 'artillery': {
      if (gun('howitzer')) {
        const crew = new Builder(true);
        humanoid({ ...c, b: crew, spec: { ...spec, hat: 'stahlhelm' } }, 0.8, { noWeapon: true });
        b.merge(crew, 0.2, 0, -0.06, 1, -0.6);
        b.merge(crew, -0.19, 0, 0.02, 1, 0.5);
        break;
      }
      for (const x of [-0.11, 0.11]) b.add(G.cyl(0.075, 0.075, 0.02, 12), mat(WOOD), x, 0.075, 0, 0, 0, Math.PI / 2);
      b.add(G.cyl(0.006, 0.006, 0.22, 4), mat(IRON), 0, 0.075, 0, 0, 0, Math.PI / 2);
      b.add(G.box(0.16, 0.12, 0.012), c.body, 0, 0.13, 0.06);
      b.add(G.cyl(0.03, 0.042, 0.34, 10), mat(IRON, { metal: 0.6, rough: 0.35 }), 0, 0.17, 0.12, Math.PI / 2 - 0.45);
      b.add(G.box(0.04, 0.03, 0.26), c.body, 0, 0.05, -0.14, 0.15);
      b.add(G.box(0.1, 0.01, 0.04), c.ownerMat, 0, 0.19, 0.055);
      const crew = new Builder(true);
      humanoid({ ...c, b: crew, spec: { ...spec, hat: 'stahlhelm' } }, 0.8, { noWeapon: true });
      b.merge(crew, 0.18, 0, -0.1, 1, -0.6);
      break;
    }
    case 'landship': {
      if (vehicle('landship')) break;
      const hull = c.body;
      const track = mat(0x1e1e1e, { rough: 0.9 });
      b.add(G.box(0.26, 0.16, 0.42), hull, 0, 0.14, 0);
      b.add(G.box(0.26, 0.1, 0.12), hull, 0, 0.12, 0.25, 0.6);
      b.add(G.box(0.26, 0.1, 0.1), hull, 0, 0.12, -0.24, -0.6);
      for (const x of [-0.145, 0.145]) {
        b.add(G.box(0.04, 0.13, 0.52), track, x, 0.08, 0);
        b.add(G.box(0.06, 0.08, 0.12), hull, x * 1.25, 0.16, 0.04);
        b.add(G.cyl(0.012, 0.012, 0.12, 5), mat(IRON, { metal: 0.6 }), x * 1.25 + Math.sign(x) * 0.07, 0.17, 0.06, 0, 0, Math.PI / 2);
      }
      b.add(G.cyl(0.07, 0.08, 0.07, 8), hull, 0, 0.26, -0.03);
      b.add(G.cyl(0.016, 0.016, 0.2, 6), mat(IRON, { metal: 0.6 }), 0, 0.27, 0.1, Math.PI / 2);
      b.add(G.cyl(0.025, 0.03, 0.14, 6), mat(0x2a2a2a), 0.06, 0.3, -0.16);
      if (c.glow) b.add(G.cyl(0.027, 0.027, 0.015, 6), c.glow, 0.06, 0.375, -0.16);
      b.add(G.box(0.262, 0.025, 0.2), c.ownerMat, 0, 0.2, -0.02);
      break;
    }
    case 'airship': {
      if (vehicle('airship')) break;
      const env = c.body;
      b.add(G.sph(0.13, 12, 8), env, 0, 0.42, 0, 0, 0, 0, 1, 0.95, 2.6);
      for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) b.add(G.box(0.006, 0.09, 0.1), c.trim, Math.sin(r) * 0.08, 0.42 + Math.cos(r) * 0.08, -0.3, 0, 0, r);
      b.add(G.box(0.266, 0.03, 0.4), c.ownerMat, 0, 0.42, 0, 0, 0, 0, 1, 1, 1);
      b.add(G.box(0.1, 0.07, 0.3), c.trim, 0, 0.25, 0.02);
      for (const z of [0.12, -0.06]) {
        b.add(G.cyl(0.03, 0.03, 0.03, 8), mat(IRON, { metal: 0.6 }), 0, 0.2, z);
        b.add(G.cyl(0.008, 0.008, 0.12, 4), mat(IRON, { metal: 0.6 }), 0, 0.2, z + 0.06, Math.PI / 2);
      }
      for (const x of [-0.07, 0.07]) b.add(G.box(0.002, 0.02, 0.09), mat(0x2a2a2a), x, 0.25, -0.17, 0, Math.PI / 2, 0);
      b.add(G.cyl(0.004, 0.004, 0.18, 3), mat(IRON), 0.04, 0.33, 0.1, 0.2, 0, 0.3);
      b.add(G.cyl(0.004, 0.004, 0.18, 3), mat(IRON), -0.04, 0.33, -0.08, -0.2, 0, -0.3);
      if (c.glow) for (const z of [0.1, 0.0, -0.1]) b.add(G.box(0.102, 0.012, 0.02), c.glow, 0, 0.255, z);
      break;
    }
    case 'ship': {
      const turrets = spec.turrets ?? 1;
      if (vehicle(turrets === 0 ? 'ship_troopship' : turrets === 1 ? 'ship_monitor' : 'ship_dreadnought')) break;
      const hull = c.body;
      const len = 0.5 + turrets * 0.08;
      b.add(G.box(0.18, 0.08, len), hull, 0, 0.01, 0);
      b.add(G.cyl(0, 0.09, 0.16, 4), hull, 0, 0.01, len / 2 + 0.06, Math.PI / 2, 0, Math.PI / 4, 1, 1, 0.55);
      b.add(G.box(0.182, 0.02, len), c.trim, 0, -0.025, 0);
      b.add(G.box(0.17, 0.008, len - 0.02), mat(0x8a7a60), 0, 0.054, 0);
      b.add(G.box(0.1, 0.09, 0.14), mat(spec.metal ?? 0x5a5c60), 0, 0.1, -0.02);
      b.add(G.box(0.06, 0.06, 0.06), mat(spec.metal ?? 0x5a5c60), 0, 0.17, 0.0);
      for (let i = 0; i < (turrets !== 1 ? 2 : 1); i++) b.add(G.cyl(0.022, 0.026, 0.12, 8), mat(turrets === 0 ? 0xb8a070 : 0x2a2a2a), 0, 0.17, -0.1 - i * 0.07);
      if (turrets === 0) {
        // A merchant steamer: crates and a derrick in the well decks instead of guns.
        for (const [x, z] of [[-0.04, 0.17], [0.04, 0.2], [0, -0.21]]) b.add(G.box(0.06, 0.045, 0.05), mat(0x8a6a4a), x, 0.08, z);
        b.add(G.cyl(0.005, 0.005, 0.16, 3), mat(IRON), 0.03, 0.14, 0.12, 0.4, 0, 0);
      }
      b.add(G.cyl(0.004, 0.004, 0.22, 3), mat(IRON), 0, 0.28, 0.03);
      b.add(G.box(0.06, 0.035, 0.002), c.ownerMat, 0.03, 0.36, 0.03);
      const tz = turrets === 0 ? [] : turrets === 1 ? [len / 2 - 0.09] : turrets === 2 ? [len / 2 - 0.09, -len / 2 + 0.09] : [len / 2 - 0.09, len / 2 - 0.2, -len / 2 + 0.09];
      for (const z of tz) {
        const fwd = z > 0 ? 1 : -1;
        b.add(G.cyl(0.04, 0.045, 0.04, 8), mat(spec.metal ?? 0x5a5c60, { metal: 0.4 }), 0, 0.075, z);
        for (const x of [-0.012, 0.012]) b.add(G.cyl(0.006, 0.006, 0.1, 4), mat(IRON, { metal: 0.6 }), x, 0.08, z + fwd * 0.06, Math.PI / 2);
      }
      break;
    }
    case 'submarine': {
      if (vehicle('submarine')) break;
      const hull = mat(spec.body, { metal: 0.5, rough: 0.35 });
      const brass = mat(spec.trim, { metal: 0.85, rough: 0.25 });
      b.add(G.sph(0.11, 12, 8), hull, 0, 0.02, 0, 0, 0, 0, 0.9, 0.55, 3.2);
      b.add(G.box(0.05, 0.09, 0.14), hull, 0, 0.1, -0.02);
      b.add(G.cyl(0.035, 0.035, 0.02, 10), brass, 0, 0.155, -0.02);
      b.add(G.box(0.006, 0.08, 0.06), brass, 0, 0.04, -0.33);
      b.add(G.box(0.12, 0.006, 0.04), brass, 0, 0.02, -0.32);
      b.add(G.box(0.011, 0.03, 0.18), brass, 0, 0.075, 0.2, 0.25);
      if (c.glow) for (let i = 0; i < 5; i++) for (const x of [-0.1, 0.1]) b.add(G.cyl(0.012, 0.012, 0.01, 8), c.glow, x * 0.95, 0.03, 0.18 - i * 0.08, 0, 0, Math.PI / 2);
      b.add(G.box(0.052, 0.025, 0.08), c.ownerMat, 0, 0.17, -0.02);
      break;
    }
    case 'sauropod': {
      if (vehicle('sauropod')) break;
      const bm = c.body;
      b.add(G.sph(0.14, 10, 7), bm, 0, 0.26, -0.02, 0, 0, 0, 1, 0.85, 1.45);
      for (const [lx, lz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) b.add(G.cyl(0.035, 0.04, 0.2, 6), bm, lx * 0.08, 0.1, lz * 0.11);
      b.add(G.cyl(0.03, 0.06, 0.4, 7), bm, 0, 0.46, 0.22, 0.75);
      b.add(G.box(0.06, 0.05, 0.1), bm, 0, 0.6, 0.38);
      b.add(G.cone(0.06, 0.45, 7), bm, 0, 0.24, -0.38, -1.6);
      b.add(G.box(0.14, 0.08, 0.14), c.trim, 0, 0.43, -0.02);
      b.add(G.cone(0.1, 0.06, 4), mat(0xb4d4dc, { metal: 0.4 }), 0, 0.5, -0.02, 0, Math.PI / 4);
      if (c.glow) {
        b.add(G.cyl(0.01, 0.01, 0.14, 5), c.glow, 0, 0.48, 0.07, Math.PI / 2);
        b.add(G.box(0.142, 0.012, 0.142), c.glow, 0, 0.395, -0.02);
      }
      b.add(G.box(0.143, 0.02, 0.143), c.ownerMat, 0, 0.45, -0.02);
      break;
    }
    case 'theropod':
      if (vehicle('theropod')) break;
      theropod(c, 1, c.body, c.trim);
      break;
    case 'mummy': {
      const wraps = mat(spec.body, { rough: 1 });
      const r = humanoid({ ...c, body: wraps, trim: wraps }, 1, { skinHead: wraps, hat: 'none' });
      b.skinTo = r.bones.chest ?? null;
      b.add(G.box(0.08, 0.03, 0.02), mat(BRASS, { metal: 0.6 }), 0, r.torsoY + 0.045, 0.028);
      b.skinTo = r.bones.head ?? null;
      if (c.glow) for (const x of [-0.014, 0.014]) b.add(G.sph(0.007, 4, 3), c.glow, x, r.headY + 0.004, r.headZ + 0.022);
      b.skinTo = null;
      break;
    }
    case 'jackal': {
      const r = humanoid({ ...c, skin: mat(0x1e1e24) }, 1, { hat: 'none', skinHead: mat(0x1e1e24) });
      b.skinTo = r.bones.head ?? null;
      b.add(G.box(0.024, 0.024, 0.07), mat(0x1e1e24), 0, r.headY - 0.008, r.headZ + 0.045);
      for (const x of [-0.018, 0.018]) b.add(G.cone(0.011, 0.07, 4), mat(0x1e1e24), x, r.headY + 0.055, r.headZ, 0, 0, x > 0 ? -0.15 : 0.15);
      if (c.glow) for (const x of [-0.014, 0.014]) b.add(G.sph(0.007, 4, 3), c.glow, x, r.headY + 0.008, r.headZ + 0.022);
      b.skinTo = r.bones.chest ?? null;
      b.add(G.cyl(0.06, 0.06, 0.016, 12), mat(BRASS, { metal: 0.7, rough: 0.3 }), 0, r.torsoY + 0.045, 0);
      b.skinTo = null;
      break;
    }
    case 'sphinx': {
      const sph = figurePart('sphinx');
      if (sph) {
        const bones = vehicle('sphinx')!;
        // a great human head in the nemes headdress
        const hm = translate(sph.anchors.head, 1).multiply(new THREE.Matrix4().makeScale(2.2, 2.2, 2.2));
        const head = figurePart('head');
        const nemes = figurePart('hat_nemes');
        if (head) b.addPart(head, (pc) => roleMat(c, pc), hm, () => bones.neck);
        if (nemes) b.addPart(nemes, (pc) => roleMat(c, pc), hm, () => bones.neck);
        break;
      }
      quadruped(c, 1, 'lion', c.body, mat(0x2a5ab0));
      const head = new Builder(true);
      head.add(G.sph(0.045, 7, 5), c.skin, 0, 0, 0);
      headgear({ ...c, b: head }, 'nemes', 0, 0.85);
      b.merge(head, 0, 0.36, 0.15);
      break;
    }
    case 'deepone': {
      const sk = mat(spec.skin ?? 0x5a8a70);
      const r = humanoid({ ...c, skin: sk }, 1, { hat: 'none', skinHead: sk });
      b.skinTo = r.bones.head ?? null;
      b.add(G.sph(0.042, 9, 7), smoothOf(sk), 0, r.headY - 0.004, r.headZ + 0.006, 0, 0, 0, 1.15, 0.85, 1.25);
      for (const x of [-0.026, 0.026]) b.add(G.sph(0.012, 6, 4), mat(0xe8e0a0, { emissive: 0x404020 }), x, r.headY + 0.006, r.headZ + 0.034);
      b.add(G.cone(0.016, 0.08, 3), sk, 0, r.headY + 0.03, r.headZ - 0.03, -0.6);
      for (const x of [-0.045, 0.045]) b.add(G.cone(0.012, 0.04, 3), sk, x, r.headY, r.headZ - 0.008, 0, 0, x > 0 ? -1.3 : 1.3);
      b.skinTo = null;
      break;
    }
    case 'shoggoth': {
      if (vehicle('shoggoth')) break;
      const bm = mat(spec.body, { rough: 0.25, metal: 0.1 });
      for (let i = 0; i < 7; i++) {
        const a = i * 1.7;
        b.add(G.sph(0.08 + hash2(i, 3) * 0.05, 8, 6), bm, Math.cos(a) * 0.08, 0.08 + (i % 3) * 0.06, Math.sin(a) * 0.08);
      }
      b.add(G.sph(0.11, 9, 7), bm, 0, 0.18, 0);
      if (c.glow) for (let i = 0; i < 12; i++) b.add(G.sph(0.012 + hash2(i, 9) * 0.01, 4, 3), c.glow, Math.cos(i * 2.3) * 0.12, 0.08 + hash2(i, 5) * 0.2, Math.sin(i * 2.3) * 0.12 + 0.02);
      break;
    }
    case 'starspawn': {
      if (vehicle('starspawn')) break;
      const bm = c.body;
      b.add(G.box(0.08, 0.16, 0.09), bm, -0.06, 0.08, 0);
      b.add(G.box(0.08, 0.16, 0.09), bm, 0.06, 0.08, 0);
      b.add(G.box(0.22, 0.2, 0.14), bm, 0, 0.26, 0);
      b.add(G.sph(0.1, 9, 7), bm, 0, 0.44, 0.02, 0, 0, 0, 1, 1.15, 1);
      for (let i = 0; i < 6; i++) b.add(G.cone(0.016, 0.16, 4), c.trim, -0.06 + (i % 3) * 0.06, 0.32, 0.08 + Math.floor(i / 3) * 0.02, Math.PI + 0.25, 0, (i - 2.5) * 0.12);
      for (const side of [-1, 1]) {
        b.add(G.box(0.07, 0.2, 0.07), bm, side * 0.15, 0.24, 0.02, 0, 0, side * 0.2);
        b.add(G.box(0.36, 0.008, 0.22), mat(spec.trim), side * 0.26, 0.42, -0.08, 0, 0, side * 0.4);
      }
      if (c.glow) for (const x of [-0.035, 0.035]) b.add(G.sph(0.015, 4, 3), c.glow, x, 0.47, 0.1);
      break;
    }
    case 'firebird': {
      if (vehicle('firebird')) break;
      const plume = glowMat(spec.glow ?? 0xffa030, 1.6);
      const k = 1.45;
      b.add(G.sph(0.08 * k, 8, 6), c.body, 0, 0.26 * k, 0, 0, 0, 0, 0.9, 0.85, 1.5);
      b.add(G.sph(0.045 * k, 7, 5), c.body, 0, 0.33 * k, 0.12 * k);
      b.add(G.cone(0.015 * k, 0.05 * k, 4), mat(0xe0b040), 0, 0.33 * k, 0.17 * k, Math.PI / 2);
      for (const side of [-1, 1]) {
        b.add(G.box(0.36 * k, 0.012, 0.15 * k), plume, side * 0.2 * k, 0.3 * k, -0.01, 0, 0, side * 0.45);
        b.add(G.box(0.2 * k, 0.012, 0.1 * k), c.trim, side * 0.36 * k, 0.4 * k, -0.04 * k, 0, 0, side * 0.9);
      }
      for (let i = 0; i < 3; i++) b.add(G.cone(0.035 * k, 0.34 * k, 4), plume, (i - 1) * 0.05 * k, 0.24 * k, -0.27 * k, -1.35 - (i - 1) * 0.12, 0, (i - 1) * 0.25);
      b.add(G.cone(0.02 * k, 0.07 * k, 4), plume, 0, 0.39 * k, 0.1 * k);
      break;
    }
    case 'gaunt': {
      const gm = mat(spec.body, { rough: 0.35 });
      const r = humanoid({ ...c, skin: gm, body: gm, trim: gm, spec: { ...spec, wings: 'none' } }, 1, { noWeapon: true, hat: 'none', skinHead: gm });
      const wings = wingBones(b, new THREE.Vector3(0.05, r.torsoY + 0.05, -0.06), 0.38, r.bones.chest);
      for (const [i, side] of [-1, 1].entries()) {
        b.skinTo = wings[i] ?? null;
        b.add(G.box(0.34, 0.008, 0.2), gm, side * 0.22, r.torsoY + 0.05, -0.06, 0, 0, side * 0.3);
      }
      b.skinTo = null;
      break;
    }
  }
  return b.build();
}

const figureCache = new Map<string, THREE.Group>();

const FLOATERS = new Set(['elemental', 'wraith', 'airship', 'firebird', 'gaunt']);

/** A unit miniature (no base), ~0.45 tall. Cached & cloned (geometry shared). */
export function unitFigure(defId: string, owner: number, race?: RaceId): THREE.Object3D {
  const key = `${defId}|${owner}|${race ?? ''}`;
  let proto = figureCache.get(key);
  if (!proto) {
    const def = unitDef(defId);
    let spec = def.model;
    if (def.id === 'ascendant' && race) {
      const pal = RACES[race].palette;
      spec = { ...spec, body: pal.cloth, trim: pal.accent, glow: pal.accent, skin: pal.skin, hat: RACES[race].luminaryHat };
    }
    const fig = buildFigure(spec, owner, def.id === 'ascendant' ? race : undefined);
    const s = spec.scale ?? 1;
    fig.scale.setScalar(s);
    const flying = def.abilities.includes('flying') || FLOATERS.has(spec.arch);
    if (flying && spec.arch !== 'airship') fig.position.y = 0.12;
    const root = new THREE.Group();
    root.add(fig);
    root.userData.flying = flying;
    root.userData.naval = def.abilities.includes('naval');
    proto = root;
    figureCache.set(key, proto);
  }
  const clone = cloneFigure(proto);
  clone.userData = { ...proto.userData, defId };
  return clone;
}

/**
 * Clone a figure. A rigged one gets its own bones: every skinned mesh of the
 * copy is bound to one new skeleton over the copied bones (sharing the
 * original's bind pose), so the copy can be posed on its own.
 */
function cloneFigure(proto: THREE.Object3D): THREE.Object3D {
  const copy = proto.clone(true);
  const map = new Map<THREE.Object3D, THREE.Object3D>();
  const walk = (a: THREE.Object3D, b: THREE.Object3D) => {
    map.set(a, b);
    a.children.forEach((ch, i) => walk(ch, b.children[i]));
  };
  walk(proto, copy);
  const skeletons = new Map<THREE.Skeleton, THREE.Skeleton>();
  for (const [src, dst] of map) {
    const sm = src as THREE.SkinnedMesh;
    if (!sm.isSkinnedMesh) continue;
    let sk = skeletons.get(sm.skeleton);
    if (!sk) {
      sk = new THREE.Skeleton(sm.skeleton.bones.map((bn) => map.get(bn) as THREE.Bone), sm.skeleton.boneInverses);
      skeletons.set(sm.skeleton, sk);
    }
    (dst as THREE.SkinnedMesh).bind(sk, sm.bindMatrix);
  }
  return copy;
}

export function baseDisc(owner: number, r = 0.2): THREE.Group {
  const b = new Builder();
  b.add(G.cyl(r, r * 1.08, 0.04, 16), mat(0x22201e, { rough: 0.6 }), 0, 0.02, 0);
  b.add(G.cyl(r * 1.1, r * 1.12, 0.025, 16), mat(owner, { emissive: owner, ei: 0.35, rough: 0.4 }), 0, 0.012, 0);
  return b.build(false);
}

/** A ring on the water for ships (instead of a miniature base). */
export function wakeRing(owner: number, r = 0.32): THREE.Group {
  const b = new Builder();
  b.add(G.tor(r, 0.018), mat(owner, { emissive: owner, ei: 0.6, rough: 0.4 }), 0, 0.02, 0, Math.PI / 2);
  return b.build(false);
}

/** Shared clock for waving flags; the map view advances it every frame. */
export const FLAG_TIME = { value: 0 };
const FLAG_GEO = new THREE.PlaneGeometry(0.22, 0.14, 10, 3).translate(0.11, 0, 0);
const flagMats = new Map<number, THREE.MeshStandardMaterial>();

function flagMat(color: number): THREE.MeshStandardMaterial {
  let m = flagMats.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25, roughness: 0.65, side: THREE.DoubleSide, flatShading: true });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.flagTime = FLAG_TIME;
      sh.vertexShader = 'uniform float flagTime;\n' + sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float fx = clamp(position.x / 0.22, 0.0, 1.0);
        float ph = flagTime * 4.5 - position.x * 30.0 + modelMatrix[3].x * 3.1 + modelMatrix[3].z * 1.7;
        transformed.z += (sin(ph) * 0.026 + sin(ph * 2.3) * 0.008) * fx;
        transformed.y += cos(ph * 0.8) * 0.007 * fx - 0.012 * fx * fx;`,
      );
    };
    m.customProgramCacheKey = () => 'flag';
    flagMats.set(color, m);
  }
  return m;
}

export function bannerPole(owner: number, h = 0.7): THREE.Group {
  const b = new Builder();
  b.add(G.cyl(0.012, 0.014, h, 5), mat(0x3a2a1a), 0, h / 2, 0);
  b.add(G.sph(0.022, 6, 4), mat(0xe0c060, { metal: 0.8, rough: 0.3 }), 0, h + 0.01, 0);
  const g = b.build();
  const flag = new THREE.Mesh(FLAG_GEO, flagMat(owner));
  flag.position.set(0.005, h - 0.08, 0);
  flag.castShadow = true;
  g.add(flag);
  return g;
}

/** A point on a model that gives off smoke or sparks; collected while a city is built. */
export interface Emitter {
  x: number;
  y: number;
  z: number;
  kind: 'chimney' | 'hearth' | 'glow';
  color?: number;
}
let EMIT: Emitter[] | null = null;
const emit = (x: number, y: number, z: number, kind: Emitter['kind'], color?: number) => EMIT?.push({ x, y, z, kind, color });

// ───────────────────────── cities ─────────────────────────

const LAMP = 0xffd890;

/** Photographic surfaces for each architecture's walls and roofs. */
const WALL_TEX: Record<CityStyle, SurfaceKind> = {
  victorian: 'brick', teutonic: 'plaster', onion: 'plaster', ziggurat: 'stone', pyramid: 'stone', eldritch: 'stone',
  pagoda: 'plaster', mansard: 'stone', foundry: 'brick', cylinder: 'stone', drowned: 'stone', lamplit: 'brick', terminus: 'brick',
};
const ROOF_TEX: Record<CityStyle, SurfaceKind> = {
  victorian: 'slate', teutonic: 'slate', onion: 'slate', ziggurat: 'stone', pyramid: 'stone', eldritch: 'slate',
  pagoda: 'slate', mansard: 'slate', foundry: 'slate', cylinder: 'stone', drowned: 'stone', lamplit: 'slate', terminus: 'slate',
};

/** A square hipped roof with upturned corners (eaves sweeping up at the tips). */
function sweptRoof(b: Builder, m: THREE.Material, tip: THREE.Material, x: number, y: number, z: number, r: number, h: number, ry: number) {
  b.add(G.cyl(r * 0.18, r, h, 4), m, x, y, z, 0, ry + Math.PI / 4);
  for (let i = 0; i < 4; i++) {
    const a = ry + (i * Math.PI) / 2;
    const cx = x + Math.cos(a) * r * 0.98;
    const cz = z - Math.sin(a) * r * 0.98;
    b.add(G.cone(r * 0.1, r * 0.32, 4), tip, cx, y - h * 0.32, cz, Math.sin(a) * 0.9, 0, Math.cos(a) * 0.9);
  }
}

/** A cylinder lying on its side, half sunk (Martian pits, boilers). */
function lyingCyl(b: Builder, m: THREE.Material, x: number, y: number, z: number, r: number, len: number, ry: number, seg = 12) {
  b.add(G.cyl(r, r, len, seg), m, x, y, z, 0, ry, Math.PI / 2);
}

function gableRoof(b: Builder, m: THREE.Material, x: number, y: number, z: number, w: number, d: number, h: number, ry: number) {
  b.add(G.cyl(0, w * 0.72, d, 3).rotateZ(Math.PI / 2).scale(1, h / (w * 0.36), 1), m, x, y, z, 0, ry + Math.PI / 2);
}

function house(race: RaceId, b: Builder, x: number, z: number, s: number, seed: number, big: boolean) {
  const pal = RACES[race].palette;
  const wall = mat(pal.wall, { tex: WALL_TEX[RACES[race].style], texScale: 3.5 });
  const roof = mat(pal.roof, { tex: ROOF_TEX[RACES[race].style], texScale: 3.5 });
  const ry = Math.round(hash2(seed, 1) * 3) * (Math.PI / 6);
  const win = glowMat(LAMP, 1.6);
  switch (RACES[race].style) {
    case 'victorian': {
      const h = (big ? 0.2 : 0.14) * s;
      b.add(G.box(0.15 * s, h, 0.18 * s), wall, x, h / 2, z, 0, ry);
      gableRoof(b, roof, x, h + 0.04 * s, z, 0.15 * s, 0.19 * s, 0.08 * s, ry);
      b.add(G.box(0.025 * s, 0.07 * s, 0.025 * s), wall, x + 0.04 * s, h + 0.08 * s, z, 0, ry);
      if (hash2(seed, 11) < 0.4) emit(x + 0.04 * s, h + 0.12 * s, z, 'hearth');
      b.add(G.box(0.152 * s, 0.025 * s, 0.03 * s), win, x, h * 0.6, z, 0, ry);
      break;
    }
    case 'teutonic': {
      const h = (big ? 0.18 : 0.13) * s;
      b.add(G.box(0.14 * s, h, 0.16 * s), wall, x, h / 2, z, 0, ry);
      b.add(G.box(0.142 * s, 0.012 * s, 0.162 * s), mat(0x3a2818), x, h * 0.55, z, 0, ry);
      gableRoof(b, roof, x, h + 0.06 * s, z, 0.14 * s, 0.17 * s, 0.13 * s, ry);
      b.add(G.box(0.142 * s, 0.02 * s, 0.03 * s), win, x, h * 0.3, z, 0, ry);
      if (hash2(seed, 11) < 0.35) emit(x, h + 0.13 * s, z, 'hearth');
      break;
    }
    case 'onion': {
      const h = 0.12 * s;
      b.add(G.box(0.14 * s, h, 0.14 * s), wall, x, h / 2, z, 0, ry);
      gableRoof(b, roof, x, h + 0.035 * s, z, 0.14 * s, 0.15 * s, 0.07 * s, ry);
      if (hash2(seed, 5) < 0.3) {
        b.add(G.cyl(0.035 * s, 0.035 * s, 0.08 * s, 8), wall, x, h + 0.05 * s, z);
        b.add(G.sph(0.045 * s, 8, 6), mat(0xe0b040, { metal: 0.7, rough: 0.3 }), x, h + 0.12 * s, z, 0, 0, 0, 1, 1.2, 1);
      }
      b.add(G.box(0.142 * s, 0.022 * s, 0.03 * s), win, x, h * 0.5, z, 0, ry);
      if (hash2(seed, 11) < 0.35) emit(x, h + 0.07 * s, z, 'hearth');
      break;
    }
    case 'ziggurat': {
      b.add(G.box(0.16 * s, 0.06 * s, 0.16 * s), wall, x, 0.03 * s, z, 0, ry);
      b.add(G.box(0.11 * s, 0.05 * s, 0.11 * s), wall, x, 0.085 * s, z, 0, ry);
      b.add(G.box(0.06 * s, 0.04 * s, 0.06 * s), roof, x, 0.13 * s, z, 0, ry);
      if (hash2(seed, 6) < 0.5) {
        b.add(G.oct(0.025 * s).scale(1, 1.6, 1), glowMat(pal.accent, 2), x, 0.18 * s, z);
        if (hash2(seed, 12) < 0.5) emit(x, 0.2 * s, z, 'glow', pal.accent);
      }
      break;
    }
    case 'pyramid': {
      const h = 0.09 * s;
      b.add(G.box(0.15 * s, h, 0.15 * s), wall, x, h / 2, z, 0, ry);
      b.add(G.box(0.155 * s, 0.015 * s, 0.155 * s), mat(0x2a5ab0), x, h, z, 0, ry);
      if (hash2(seed, 7) < 0.35) {
        b.add(G.cyl(0.012 * s, 0.02 * s, 0.2 * s, 4), wall, x + 0.05 * s, 0.1 * s, z + 0.05 * s, 0, Math.PI / 4);
        b.add(G.cone(0.016 * s, 0.03 * s, 4), mat(BRASS, { metal: 0.8, rough: 0.3 }), x + 0.05 * s, 0.215 * s, z + 0.05 * s, 0, Math.PI / 4);
      }
      break;
    }
    case 'eldritch': {
      const h = (0.12 + hash2(seed, 8) * 0.12) * s;
      const tilt = (hash2(seed, 9) - 0.5) * 0.35;
      b.add(G.cyl(0.035 * s, 0.06 * s, h, 5), wall, x, h / 2, z, tilt, ry, -tilt);
      b.add(G.cone(0.05 * s, 0.1 * s, 5), roof, x + Math.sin(-tilt) * h * 0.5, h + 0.03 * s, z + Math.sin(tilt) * h * 0.5, tilt * 1.4, ry, -tilt * 1.4);
      b.add(G.box(0.02 * s, 0.03 * s, 0.065 * s), glowMat(pal.accent, 2), x, h * 0.6, z, tilt, ry, -tilt);
      if (hash2(seed, 13) < 0.3) emit(x, h + 0.08 * s, z, 'glow', pal.accent);
      break;
    }
    case 'pagoda': {
      // A hall on a stone plinth, red pillars, and a sweeping roof of green tiles.
      const h = (big ? 0.13 : 0.1) * s;
      b.add(G.box(0.17 * s, 0.025 * s, 0.17 * s), mat(0x8a847a, { tex: 'stone', texScale: 3.5 }), x, 0.012 * s, z, 0, ry);
      b.add(G.box(0.13 * s, h, 0.13 * s), wall, x, 0.025 * s + h / 2, z, 0, ry);
      for (const [px, pz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const cx = x + (Math.cos(ry) * px + Math.sin(ry) * pz) * 0.07 * s;
        const cz = z + (-Math.sin(ry) * px + Math.cos(ry) * pz) * 0.07 * s;
        b.add(G.cyl(0.009 * s, 0.009 * s, h, 6), mat(0xa82818), cx, 0.025 * s + h / 2, cz);
      }
      sweptRoof(b, roof, mat(0xe0b020, { metal: 0.5 }), x, 0.025 * s + h + 0.03 * s, z, 0.12 * s, 0.06 * s, ry);
      if (big) sweptRoof(b, roof, mat(0xe0b020, { metal: 0.5 }), x, 0.025 * s + h + 0.085 * s, z, 0.07 * s, 0.045 * s, ry);
      b.add(G.box(0.132 * s, 0.022 * s, 0.03 * s), glowMat(0xffb060, 1.6), x, 0.025 * s + h * 0.5, z, 0, ry);
      if (hash2(seed, 14) < 0.3) b.add(G.sph(0.018 * s, 6, 5), glowMat(0xff4a2a, 2), x + 0.08 * s, 0.025 * s + h * 0.9, z, 0, 0, 0, 1, 1.3, 1);
      break;
    }
    case 'mansard': {
      // A Haussmann block: cream stone, iron balconies, and a zinc mansard with dormers.
      const h = (big ? 0.22 : 0.16) * s;
      b.add(G.box(0.15 * s, h, 0.15 * s), wall, x, h / 2, z, 0, ry);
      for (const f of [0.35, 0.7]) b.add(G.box(0.155 * s, 0.008 * s, 0.155 * s), mat(0x2a2a2e, { metal: 0.6 }), x, h * f, z, 0, ry);
      b.add(G.cyl(0.07 * s, 0.108 * s, 0.07 * s, 4), roof, x, h + 0.035 * s, z, 0, ry + Math.PI / 4);
      b.add(G.box(0.15 * s, 0.022 * s, 0.03 * s), win, x, h * 0.55, z, 0, ry);
      b.add(G.box(0.03 * s, 0.03 * s, 0.155 * s), win, x, h + 0.03 * s, z, 0, ry);
      if (hash2(seed, 11) < 0.35) emit(x + 0.04 * s, h + 0.09 * s, z, 'hearth');
      b.add(G.box(0.02 * s, 0.05 * s, 0.02 * s), wall, x + 0.04 * s, h + 0.07 * s, z, 0, ry);
      break;
    }
    case 'foundry': {
      // A shed with a sawtooth roof, a soot-black chimney, and now and then a pit-head frame.
      const h = 0.09 * s;
      b.add(G.box(0.18 * s, h, 0.14 * s), wall, x, h / 2, z, 0, ry);
      for (let i = 0; i < 3; i++) {
        const o = (i - 1) * 0.06 * s;
        b.add(G.cyl(0, 0.04 * s, 0.14 * s, 3).rotateZ(Math.PI / 2), roof, x + Math.cos(ry) * o, h + 0.02 * s, z - Math.sin(ry) * o, 0, ry + Math.PI / 2, 0, 1, 0.9, 1);
      }
      b.add(G.box(0.182 * s, 0.018 * s, 0.03 * s), glowMat(0xff8a3a, 1.8), x, h * 0.45, z, 0, ry);
      if (hash2(seed, 15) < 0.6) {
        b.add(G.cyl(0.015 * s, 0.022 * s, 0.22 * s, 6), mat(0x2a2420), x - 0.06 * s, 0.11 * s, z + 0.04 * s);
        emit(x - 0.06 * s, 0.23 * s, z + 0.04 * s, 'chimney');
      }
      if (hash2(seed, 16) < 0.3) {
        for (const sd of [-1, 1]) b.add(G.box(0.008 * s, 0.24 * s, 0.008 * s), mat(0x3a3430, { metal: 0.4 }), x + 0.06 * s + sd * 0.03 * s, 0.12 * s, z, 0, ry, sd * 0.12);
        b.add(G.tor(0.025 * s, 0.004 * s), mat(0x5a5048, { metal: 0.5 }), x + 0.06 * s, 0.235 * s, z, 0, ry);
      }
      break;
    }
    case 'cylinder': {
      // A Martian pit: a cylinder half sunk in the ground, ringed with red weed.
      const r = (big ? 0.07 : 0.05) * s;
      const metal = mat(pal.wall === 0x8a3a2a ? 0xa8a8b0 : pal.wall, { metal: 0.7, rough: 0.3 });
      b.add(G.cyl(r * 2.1, r * 2.4, 0.02 * s, 10), mat(0x4a2a1a, { rough: 1 }), x, 0.01 * s, z);
      lyingCyl(b, metal, x, r * 0.55, z, r, 0.2 * s, ry);
      b.add(G.cyl(r * 1.02, r * 1.02, 0.01 * s, 12), glowMat(pal.accent, 1.8), x + Math.cos(ry) * 0.1 * s, r * 0.55, z - Math.sin(ry) * 0.1 * s, 0, ry, Math.PI / 2);
      const weed = mat(0x9a2218, { rough: 0.9 });
      for (let i = 0; i < 5; i++) {
        const a = hash2(seed, 20 + i) * Math.PI * 2;
        const d = (0.1 + hash2(seed, 30 + i) * 0.04) * s;
        b.add(G.cone(0.016 * s, (0.05 + hash2(seed, 40 + i) * 0.05) * s, 5), weed, x + Math.cos(a) * d, 0.03 * s, z + Math.sin(a) * d);
      }
      if (hash2(seed, 13) < 0.3) emit(x, r * 1.2, z, 'glow', pal.accent);
      break;
    }
    case 'drowned': {
      // Barnacled stone under a dome of shell, with coral and kelp grown over it.
      const h = 0.1 * s;
      b.add(G.box(0.14 * s, h, 0.14 * s), wall, x, h / 2, z, 0, ry);
      b.add(G.dome(0.085 * s), roof, x, h, z, 0, 0, 0, 1, 0.8, 1);
      const coral = mat(0xd07a6a, { rough: 0.8 });
      for (let i = 0; i < 3; i++) {
        const a = hash2(seed, 21 + i) * Math.PI * 2;
        b.add(G.cone(0.012 * s, (0.08 + hash2(seed, 31 + i) * 0.06) * s, 5), coral, x + Math.cos(a) * 0.075 * s, 0.05 * s, z + Math.sin(a) * 0.075 * s, 0.2, a, 0.15);
      }
      for (let i = 0; i < 2; i++) b.add(G.cyl(0.004 * s, 0.006 * s, 0.14 * s, 4), mat(0x2a5a3a), x - 0.07 * s + i * 0.02 * s, 0.07 * s, z + 0.07 * s, 0.15 * i, 0, -0.1);
      b.add(G.box(0.142 * s, 0.02 * s, 0.03 * s), glowMat(0x7affd8, 1.4), x, h * 0.5, z, 0, ry);
      if (hash2(seed, 13) < 0.25) emit(x, h + 0.05 * s, z, 'glow', 0x7affd8);
      break;
    }
    case 'lamplit': {
      // Tall, narrow terraces of black brick, every window lit against the dark.
      const h = (big ? 0.28 : 0.2) * s;
      b.add(G.box(0.09 * s, h, 0.15 * s), wall, x, h / 2, z, 0, ry);
      gableRoof(b, roof, x, h + 0.035 * s, z, 0.09 * s, 0.16 * s, 0.07 * s, ry);
      for (const f of [0.25, 0.5, 0.75]) b.add(G.box(0.092 * s, 0.02 * s, 0.026 * s), win, x, h * f, z, 0, ry);
      b.add(G.box(0.018 * s, 0.06 * s, 0.018 * s), wall, x, h + 0.06 * s, z - 0.04 * s, 0, ry);
      if (hash2(seed, 11) < 0.45) emit(x, h + 0.1 * s, z - 0.04 * s, 'hearth');
      b.add(G.cyl(0.003 * s, 0.003 * s, 0.1 * s, 3), mat(0x1a1a1a), x + 0.07 * s, 0.05 * s, z);
      b.add(G.sph(0.01 * s, 5, 4), glowMat(LAMP, 3), x + 0.07 * s, 0.1 * s, z);
      break;
    }
    case 'terminus': {
      // A brass-and-glass shed under a barrel vault, with a signal gantry beside it.
      const h = 0.07 * s;
      b.add(G.box(0.18 * s, h, 0.12 * s), wall, x, h / 2, z, 0, ry);
      b.add(G.cyl(0.06 * s, 0.06 * s, 0.182 * s, 10, ).rotateZ(Math.PI / 2), mat(0x9ac8d8, { metal: 0.3, rough: 0.15, opacity: 0.85, emissive: 0x2a4a5a, ei: 0.5 }), x, h, z, 0, ry, 0, 1, 0.8, 1);
      for (const o of [-1, 1]) b.add(G.tor(0.06 * s, 0.005 * s, Math.PI), mat(BRASS, { metal: 0.8, rough: 0.3 }), x + Math.cos(ry) * o * 0.09 * s, h, z - Math.sin(ry) * o * 0.09 * s, 0, ry + Math.PI / 2, 0);
      if (hash2(seed, 17) < 0.45) {
        b.add(G.box(0.006 * s, 0.2 * s, 0.006 * s), mat(0x2a2a2a), x + 0.1 * s, 0.1 * s, z + 0.07 * s);
        b.add(G.box(0.05 * s, 0.006 * s, 0.006 * s), mat(0x2a2a2a), x + 0.1 * s, 0.2 * s, z + 0.07 * s);
        b.add(G.sph(0.01 * s, 5, 4), glowMat(hash2(seed, 18) < 0.5 ? 0x5aff7a : 0xff4a3a, 3), x + 0.12 * s, 0.19 * s, z + 0.07 * s);
      }
      break;
    }
  }
}

function keep(race: RaceId, b: Builder, k: number, tier: number) {
  const pal = RACES[race].palette;
  const wall = mat(pal.wall, { tex: WALL_TEX[RACES[race].style], texScale: 3.5 });
  const roof = mat(pal.roof, { tex: ROOF_TEX[RACES[race].style], texScale: 3.5 });
  const win = glowMat(LAMP, 1.8);
  switch (RACES[race].style) {
    case 'victorian': {
      // Town hall with a clock tower; factory chimneys once it is a town.
      b.add(G.box(0.3 * k, 0.18 * k, 0.2 * k), wall, 0, 0.09 * k, 0);
      gableRoof(b, roof, 0, 0.23 * k, 0, 0.3 * k, 0.21 * k, 0.1 * k, Math.PI / 2);
      b.add(G.box(0.1 * k, 0.5 * k, 0.1 * k), wall, 0, 0.25 * k, 0.02 * k);
      b.add(G.cyl(0.035 * k, 0.035 * k, 0.01 * k, 12), glowMat(0xfff0c0, 1.5), 0, 0.42 * k, 0.073 * k, Math.PI / 2);
      b.add(G.cone(0.08 * k, 0.16 * k, 4), roof, 0, 0.58 * k, 0.02 * k, 0, Math.PI / 4);
      b.add(G.box(0.302 * k, 0.03 * k, 0.04 * k), win, 0, 0.1 * k, 0.0);
      if (tier >= 2) for (const [x, z] of [[-0.42, -0.3], [0.45, -0.22]]) {
        b.add(G.cyl(0.03 * k, 0.04 * k, 0.5 * k, 8), mat(0x6a3a2a), x * k, 0.25 * k, z * k);
        b.add(G.cyl(0.032 * k, 0.032 * k, 0.02 * k, 8), glowMat(0xff8a3a, 2.5), x * k, 0.505 * k, z * k);
        emit(x * k, 0.52 * k, z * k, 'chimney');
      }
      break;
    }
    case 'teutonic': {
      b.add(G.box(0.28 * k, 0.24 * k, 0.22 * k), wall, 0, 0.12 * k, 0);
      gableRoof(b, roof, 0, 0.32 * k, 0, 0.28 * k, 0.23 * k, 0.18 * k, 0);
      for (const x of [-1, 1]) {
        b.add(G.cyl(0.05 * k, 0.05 * k, 0.42 * k, 8), wall, x * 0.15 * k, 0.21 * k, 0.12 * k);
        b.add(G.cone(0.065 * k, 0.2 * k, 8), roof, x * 0.15 * k, 0.52 * k, 0.12 * k);
      }
      b.add(G.box(0.282 * k, 0.03 * k, 0.03 * k), win, 0, 0.14 * k, 0.1 * k);
      if (tier >= 1) {
        b.add(G.box(0.3 * k, 0.14 * k, 0.16 * k), mat(0x5a4a40), 0.05 * k, 0.07 * k, -0.42 * k);
        for (let i = 0; i < 3; i++) b.add(G.cyl(0, 0.07 * k, 0.16 * k, 3), mat(0x3a3a3a), -0.05 * k + i * 0.1 * k, 0.17 * k, -0.42 * k, 0, 0, Math.PI / 2, 1, 1, 0.9);
        for (const x of [-0.12, 0.22]) {
          b.add(G.cyl(0.03 * k, 0.04 * k, 0.55 * k, 8), mat(0x4a3a34), x * k, 0.28 * k, -0.52 * k);
          b.add(G.cyl(0.032 * k, 0.032 * k, 0.02 * k, 8), glowMat(0xff7a2a, 2.5), x * k, 0.555 * k, -0.52 * k);
          emit(x * k, 0.57 * k, -0.52 * k, 'chimney');
        }
      }
      break;
    }
    case 'onion': {
      b.add(G.box(0.26 * k, 0.22 * k, 0.26 * k), wall, 0, 0.11 * k, 0);
      const dome = (x: number, z: number, r: number, h: number, gold: boolean) => {
        b.add(G.cyl(r * 0.6, r * 0.6, h, 10), wall, x, 0.22 * k + h / 2, z);
        b.add(G.sph(r, 10, 8), gold ? mat(0xe0b040, { metal: 0.8, rough: 0.25 }) : roof, x, 0.22 * k + h + r * 0.8, z, 0, 0, 0, 1, 1.3, 1);
        b.add(G.cone(r * 0.25, r * 1.2, 6), mat(0xe0b040, { metal: 0.8 }), x, 0.22 * k + h + r * 2.1, z);
      };
      dome(0, 0, 0.08 * k, 0.12 * k, true);
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) dome(x * 0.1 * k, z * 0.1 * k, 0.045 * k, 0.06 * k, false);
      b.add(G.box(0.262 * k, 0.03 * k, 0.03 * k), win, 0, 0.12 * k, 0.12 * k);
      break;
    }
    case 'ziggurat': {
      const steps = 3 + Math.min(2, tier);
      for (let i = 0; i < steps; i++) b.add(G.box((0.42 - i * 0.08) * k, 0.07 * k, (0.42 - i * 0.08) * k), i % 2 ? roof : wall, 0, (0.035 + i * 0.07) * k, 0);
      b.add(G.oct(0.07 * k).scale(1, 1.8, 1), glowMat(pal.accent, 2.6), 0, (steps * 0.07 + 0.14) * k, 0);
      emit(0, (steps * 0.07 + 0.14) * k, 0, 'glow', pal.accent);
      b.add(G.tor(0.12 * k, 0.008 * k), glowMat(pal.accent, 1.8), 0, (steps * 0.07 + 0.14) * k, 0, Math.PI / 2);
      break;
    }
    case 'pyramid': {
      const h = (0.42 + tier * 0.05) * k;
      b.add(G.cone(0.32 * k, h, 4), wall, 0, h / 2, 0, 0, Math.PI / 4);
      b.add(G.cone(0.06 * k, 0.08 * k, 4), mat(BRASS, { metal: 0.9, rough: 0.2, emissive: 0x4a3008 }), 0, h - 0.03 * k, 0, 0, Math.PI / 4);
      emit(0, h + 0.02 * k, 0, 'glow', 0xffd070);
      for (const x of [-1, 1]) {
        b.add(G.cyl(0.018 * k, 0.03 * k, 0.36 * k, 4), wall, x * 0.38 * k, 0.18 * k, 0.32 * k, 0, Math.PI / 4);
        b.add(G.cone(0.025 * k, 0.05 * k, 4), mat(BRASS, { metal: 0.8 }), x * 0.38 * k, 0.385 * k, 0.32 * k, 0, Math.PI / 4);
      }
      b.add(G.box(0.08 * k, 0.1 * k, 0.02 * k), glowMat(0x5ab0ff, 1.4), 0, 0.05 * k, 0.24 * k);
      break;
    }
    case 'eldritch': {
      for (let i = 0; i < 4; i++) {
        const h = (0.35 + i * 0.12) * k;
        const a = i * 1.9;
        const tilt = (i % 2 ? 0.25 : -0.2);
        b.add(G.cyl(0.03 * k, 0.07 * k, h, 5), wall, Math.cos(a) * 0.1 * k, h / 2, Math.sin(a) * 0.1 * k, tilt, a, tilt * 0.6);
      }
      b.add(G.sph(0.09 * k, 10, 8), glowMat(pal.accent, 1.6), 0, 0.68 * k, 0);
      emit(0, 0.68 * k, 0, 'glow', pal.accent);
      b.add(G.sph(0.04 * k, 8, 6), mat(0x050505), 0, 0.68 * k, 0.065 * k);
      b.add(G.tor(0.15 * k, 0.01 * k), roof, 0, 0.68 * k, 0, 0.5, 0, 0.3);
      break;
    }
    case 'pagoda': {
      // A walled compound with a gate, and a pagoda of five (or seven) storeys.
      const red = mat(0xa82818);
      const gold = mat(0xe0b020, { metal: 0.6, rough: 0.3 });
      b.add(G.box(0.36 * k, 0.04 * k, 0.36 * k), mat(0x8a847a, { tex: 'stone', texScale: 3.5 }), 0, 0.02 * k, 0);
      const storeys = 5 + (tier >= 2 ? 2 : 0);
      for (let i = 0; i < storeys; i++) {
        const w = (0.2 - i * 0.018) * k;
        const y = 0.04 * k + i * 0.09 * k;
        b.add(G.box(w, 0.06 * k, w), i === 0 ? red : wall, 0, y + 0.03 * k, 0);
        sweptRoof(b, roof, gold, 0, y + 0.075 * k, 0, w * 0.85, 0.035 * k, 0);
        b.add(G.box(w * 1.01, 0.015 * k, 0.02 * k), glowMat(0xffb060, 1.6), 0, y + 0.035 * k, w / 2);
      }
      const top = 0.04 * k + storeys * 0.09 * k;
      b.add(G.cyl(0.004 * k, 0.008 * k, 0.1 * k, 4), gold, 0, top + 0.05 * k, 0);
      b.add(G.sph(0.014 * k, 6, 4), glowMat(0xffd060, 2), 0, top + 0.1 * k, 0);
      // The ceremonial gate.
      for (const x of [-1, 1]) b.add(G.cyl(0.012 * k, 0.012 * k, 0.16 * k, 6), red, x * 0.09 * k, 0.08 * k, 0.34 * k);
      sweptRoof(b, roof, gold, 0, 0.18 * k, 0.34 * k, 0.12 * k, 0.03 * k, 0);
      emit(0, top + 0.1 * k, 0, 'glow', 0xffc060);
      break;
    }
    case 'mansard': {
      // A domed Panthéon on columns; once a town, an iron lattice mast beside it.
      b.add(G.box(0.34 * k, 0.2 * k, 0.24 * k), wall, 0, 0.1 * k, 0);
      for (let i = 0; i < 6; i++) b.add(G.cyl(0.012 * k, 0.012 * k, 0.16 * k, 8), wall, (-0.125 + i * 0.05) * k, 0.08 * k, 0.135 * k);
      b.add(G.cyl(0.15 * k, 0.15 * k, 0.012 * k, 4), roof, 0, 0.205 * k, 0.12 * k, Math.PI / 2, Math.PI / 4, 0, 1, 0.35, 1);
      b.add(G.cyl(0.08 * k, 0.08 * k, 0.12 * k, 14), wall, 0, 0.26 * k, 0);
      b.add(G.dome(0.09 * k, 14), mat(0x6a8a7a, { metal: 0.5, rough: 0.4 }), 0, 0.32 * k, 0);
      b.add(G.cyl(0.015 * k, 0.015 * k, 0.06 * k, 8), wall, 0, 0.43 * k, 0);
      b.add(G.box(0.342 * k, 0.03 * k, 0.03 * k), win, 0, 0.1 * k, 0.11 * k);
      if (tier >= 1) {
        const iron = mat(0x5a4a3a, { metal: 0.5, rough: 0.5 });
        const H = (0.55 + tier * 0.08) * k;
        for (const [cx, cz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.add(G.cyl(0.006 * k, 0.01 * k, H, 4), iron, 0.4 * k + cx * 0.03 * k, H / 2, -0.3 * k + cz * 0.03 * k, cz * 0.06, 0, -cx * 0.06);
        b.add(G.box(0.1 * k, 0.012 * k, 0.1 * k), iron, 0.4 * k, H * 0.3, -0.3 * k);
        b.add(G.sph(0.014 * k, 6, 4), glowMat(0xa8d8ff, 2.5), 0.4 * k, H + 0.02 * k, -0.3 * k);
        emit(0.4 * k, H + 0.03 * k, -0.3 * k, 'glow', 0xa8d8ff);
      }
      break;
    }
    case 'foundry': {
      // The engine house: a beam engine, a pit-head frame and a forest of chimneys.
      b.add(G.box(0.3 * k, 0.22 * k, 0.22 * k), wall, 0, 0.11 * k, 0);
      gableRoof(b, roof, 0, 0.27 * k, 0, 0.3 * k, 0.23 * k, 0.1 * k, Math.PI / 2);
      b.add(G.box(0.36 * k, 0.015 * k, 0.03 * k), mat(0x2a2420, { metal: 0.5 }), 0, 0.36 * k, 0, 0, 0, 0.12);
      b.add(G.box(0.302 * k, 0.03 * k, 0.03 * k), glowMat(0xff8a3a, 2), 0, 0.1 * k, 0.11 * k);
      const frame = mat(0x3a3430, { metal: 0.4 });
      for (const sd of [-1, 1]) b.add(G.box(0.012 * k, 0.5 * k, 0.012 * k), frame, 0.32 * k + sd * 0.06 * k, 0.25 * k, 0.15 * k, 0, 0, sd * 0.14);
      b.add(G.tor(0.05 * k, 0.008 * k), mat(0x5a5048, { metal: 0.5 }), 0.32 * k, 0.49 * k, 0.15 * k);
      const n = 2 + Math.min(3, tier);
      for (let i = 0; i < n; i++) {
        const x = (-0.35 + i * 0.12) * k;
        const h = (0.45 + (i % 2) * 0.12) * k;
        b.add(G.cyl(0.025 * k, 0.04 * k, h, 8), mat(0x3a2a24), x, h / 2, -0.32 * k);
        b.add(G.cyl(0.027 * k, 0.027 * k, 0.02 * k, 8), glowMat(0xff6a20, 2.5), x, h, -0.32 * k);
        emit(x, h + 0.02 * k, -0.32 * k, 'chimney');
      }
      break;
    }
    case 'cylinder': {
      // The First Cylinder in its pit, lid unscrewed, handling-arms at work and red weed all round.
      const metal = mat(0xb4b4bc, { metal: 0.75, rough: 0.28 });
      b.add(G.cyl(0.34 * k, 0.4 * k, 0.03 * k, 16), mat(0x4a2a1a, { rough: 1 }), 0, 0.015 * k, 0);
      lyingCyl(b, metal, 0, 0.12 * k, 0, 0.14 * k, 0.46 * k, 0.4, 16);
      b.add(G.cyl(0.13 * k, 0.13 * k, 0.03 * k, 16), metal, 0.27 * k, 0.16 * k, -0.11 * k, 0.5, 0.4, Math.PI / 2 + 0.6);
      b.add(G.cyl(0.13 * k, 0.13 * k, 0.012 * k, 16), glowMat(0xff3a1a, 1.6), 0.21 * k, 0.12 * k, -0.09 * k, 0, 0.4, Math.PI / 2);
      for (let i = 0; i < 3 + tier; i++) {
        const a = i * 2.1;
        b.add(G.cyl(0.006 * k, 0.004 * k, 0.35 * k, 4), metal, Math.cos(a) * 0.2 * k, 0.28 * k, Math.sin(a) * 0.2 * k, Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
      }
      const weed = mat(0x9a2218, { rough: 0.9 });
      for (let i = 0; i < 14; i++) {
        const a = i * 0.45;
        b.add(G.cone(0.02 * k, (0.06 + (i % 3) * 0.03) * k, 5), weed, Math.cos(a) * 0.38 * k, 0.04 * k, Math.sin(a) * 0.38 * k);
      }
      emit(0.21 * k, 0.15 * k, -0.09 * k, 'glow', 0xff3a1a);
      break;
    }
    case 'drowned': {
      // A drowned cathedral risen from the sea, its bell-tower leaning, coral on the buttresses.
      b.add(G.box(0.34 * k, 0.2 * k, 0.18 * k), wall, 0, 0.1 * k, 0, 0, 0, 0.04);
      gableRoof(b, roof, 0, 0.25 * k, 0, 0.34 * k, 0.19 * k, 0.1 * k, Math.PI / 2);
      b.add(G.box(0.1 * k, 0.5 * k, 0.1 * k), wall, -0.2 * k, 0.25 * k, 0.02 * k, 0, 0, 0.09);
      b.add(G.cone(0.08 * k, 0.16 * k, 4), mat(0x4a8a6a, { metal: 0.6, rough: 0.4 }), -0.245 * k, 0.57 * k, 0.02 * k, 0, Math.PI / 4, 0.09);
      b.add(G.cyl(0.05 * k, 0.05 * k, 0.01 * k, 14), glowMat(0x7affd8, 1.8), 0.17 * k, 0.14 * k, 0, 0, 0, Math.PI / 2);
      const coral = mat(0xd07a6a, { rough: 0.8 });
      for (let i = 0; i < 8; i++) b.add(G.cone(0.02 * k, (0.1 + (i % 3) * 0.05) * k, 5), coral, (-0.18 + i * 0.05) * k, 0.06 * k, (i % 2 ? 0.12 : -0.12) * k, (i % 2 ? 0.3 : -0.3), 0, 0);
      emit(0.17 * k, 0.14 * k, 0, 'glow', 0x7affd8);
      break;
    }
    case 'lamplit': {
      // The cathedral of the stolen city: a nave, a spire, a rose window lit for ever, and a dock crane.
      b.add(G.box(0.18 * k, 0.24 * k, 0.36 * k), wall, 0, 0.12 * k, 0);
      gableRoof(b, roof, 0, 0.29 * k, 0, 0.18 * k, 0.37 * k, 0.12 * k, 0);
      b.add(G.box(0.12 * k, 0.48 * k, 0.12 * k), wall, 0, 0.24 * k, 0.2 * k);
      b.add(G.cone(0.085 * k, 0.32 * k, 4), roof, 0, 0.64 * k, 0.2 * k, 0, Math.PI / 4);
      b.add(G.cyl(0.045 * k, 0.045 * k, 0.01 * k, 14), glowMat(0xffd890, 2.2), 0, 0.33 * k, 0.262 * k, Math.PI / 2);
      for (const z of [-0.1, 0, 0.1]) for (const x of [-1, 1]) b.add(G.box(0.01 * k, 0.1 * k, 0.04 * k), win, x * 0.091 * k, 0.14 * k, z * k);
      if (tier >= 1) {
        b.add(G.box(0.03 * k, 0.4 * k, 0.03 * k), mat(0x2a2a2a, { metal: 0.5 }), 0.4 * k, 0.2 * k, -0.25 * k);
        b.add(G.box(0.3 * k, 0.025 * k, 0.025 * k), mat(0x2a2a2a, { metal: 0.5 }), 0.32 * k, 0.4 * k, -0.25 * k);
        b.add(G.sph(0.012 * k, 5, 4), glowMat(LAMP, 3), 0.2 * k, 0.39 * k, -0.25 * k);
      }
      emit(0, 0.33 * k, 0.27 * k, 'glow', 0xffd890);
      break;
    }
    case 'terminus': {
      // The grand terminus: a glass train shed, a clock tower, and a locomotive under steam.
      b.add(G.box(0.4 * k, 0.12 * k, 0.24 * k), wall, 0, 0.06 * k, 0);
      b.add(G.cyl(0.12 * k, 0.12 * k, 0.4 * k, 14).rotateZ(Math.PI / 2), mat(0x9ac8d8, { metal: 0.3, rough: 0.15, opacity: 0.85, emissive: 0x2a4a5a, ei: 0.6 }), 0, 0.12 * k, 0);
      for (let i = 0; i < 5; i++) b.add(G.tor(0.121 * k, 0.006 * k, Math.PI), mat(BRASS, { metal: 0.8, rough: 0.3 }), (-0.2 + i * 0.1) * k, 0.12 * k, 0, 0, Math.PI / 2, 0);
      b.add(G.box(0.1 * k, 0.5 * k, 0.1 * k), wall, -0.26 * k, 0.25 * k, 0.1 * k);
      for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) b.add(G.cyl(0.032 * k, 0.032 * k, 0.008 * k, 12), glowMat(0xfff0c0, 1.6), -0.26 * k + Math.sin(r) * 0.051 * k, 0.42 * k, 0.1 * k + Math.cos(r) * 0.051 * k, Math.PI / 2, r, 0);
      b.add(G.cone(0.075 * k, 0.12 * k, 4), roof, -0.26 * k, 0.56 * k, 0.1 * k, 0, Math.PI / 4);
      b.add(G.box(0.06 * k, 0.06 * k, 0.16 * k), mat(0x1e4a32, { metal: 0.5, rough: 0.4 }), 0.3 * k, 0.04 * k, -0.25 * k);
      b.add(G.cyl(0.012 * k, 0.012 * k, 0.05 * k, 6), mat(0x1a1a1a), 0.3 * k, 0.09 * k, -0.19 * k);
      emit(0.3 * k, 0.12 * k, -0.19 * k, 'chimney');
      break;
    }
  }
}

export function cityModel(city: City): THREE.Group {
  const b = new Builder();
  const tier = cityTier(city.pop);
  const race = city.race;
  const emitters: Emitter[] = [];
  EMIT = emitters;
  keep(race, b, city.isCapital ? 1.2 : 1, tier);
  const n = 3 + tier * 3;
  for (let i = 0; i < n; i++) {
    const ang = i * 2.39996 + hash2(city.id, i) * 0.4;
    const rad = 0.32 + Math.sqrt(i / n) * 0.46;
    house(race, b, Math.cos(ang) * rad, Math.sin(ang) * rad, 0.85 + hash2(i, city.id) * 0.4, city.id * 31 + i, i < 3 && tier >= 2);
  }
  // gas lamps
  for (let i = 0; i < 4 + tier; i++) {
    const a = i * 1.57 + 0.4;
    const r = 0.26 + (i % 2) * 0.3;
    b.add(G.cyl(0.004, 0.004, 0.09, 3), mat(0x1a1a1a), Math.cos(a) * r, 0.045, Math.sin(a) * r);
    b.add(G.sph(0.012, 5, 4), glowMat(LAMP, 3), Math.cos(a) * r, 0.095, Math.sin(a) * r);
  }
  const walls = city.buildings.includes('walls') ? 2 : city.buildings.includes('palisade') ? 1 : 0;
  if (walls) {
    const wm = walls === 2 ? mat(0x8a847a, { tex: 'stone', texScale: 3.5 }) : mat(0x6a5a3a, { rough: 1, tex: 'planks', texScale: 3 });
    const R = 0.86;
    const segs = 12;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const mx = ((Math.cos(a0) + Math.cos(a1)) / 2) * R;
      const mz = ((Math.sin(a0) + Math.sin(a1)) / 2) * R;
      const len = 2 * R * Math.sin(Math.PI / segs);
      if (i === 3) continue; // gate
      if (walls === 1) {
        // earthworks: a low berm with sandbags
        b.add(G.box(len, 0.05, 0.07), wm, mx, 0.025, mz, 0, -(a0 + a1) / 2 + Math.PI / 2);
        b.add(G.box(len * 0.9, 0.025, 0.04), mat(0xc8b48a), mx, 0.06, mz, 0, -(a0 + a1) / 2 + Math.PI / 2);
      } else {
        b.add(G.box(len, 0.12, 0.05), wm, mx, 0.06, mz, 0, -(a0 + a1) / 2 + Math.PI / 2);
        if (i % 3 === 0) {
          // angled bastion
          b.add(G.cyl(0.07, 0.09, 0.14, 4), wm, Math.cos(a0) * R, 0.07, Math.sin(a0) * R, 0, a0);
          b.add(G.cyl(0.008, 0.008, 0.1, 4), mat(IRON), Math.cos(a0) * (R + 0.08), 0.12, Math.sin(a0) * (R + 0.08), Math.PI / 2, -a0 + Math.PI / 2, 0);
        }
      }
    }
  }
  if (city.buildings.includes('station')) {
    // A small station hall with a platform canopy and a waiting locomotive.
    const st = RACES[race].palette;
    b.add(G.box(0.24, 0.08, 0.1), mat(st.wall), -0.5, 0.04, 0.5, 0, 0.5);
    b.add(G.box(0.28, 0.015, 0.14), mat(st.roof), -0.5, 0.09, 0.5, 0, 0.5);
    b.add(G.box(0.07, 0.06, 0.18), mat(0x1a1a1e, { metal: 0.5, rough: 0.4 }), -0.42, 0.05, 0.62, 0, 0.5);
    b.add(G.cyl(0.018, 0.018, 0.05, 6), mat(0x1a1a1e), -0.4, 0.1, 0.68);
    emit(-0.4, 0.13, 0.68, 'chimney');
    b.add(G.box(0.071, 0.012, 0.03), glowMat(LAMP, 2), -0.42, 0.05, 0.72, 0, 0.5);
  }
  if (city.buildings.includes('navalyard') && city.coastal) {
    b.add(G.box(0.08, 0.3, 0.08), mat(0x6a6a6a), 0.62, 0.15, 0.42);
    b.add(G.box(0.3, 0.03, 0.03), mat(0x6a6a6a), 0.5, 0.3, 0.42);
  }
  EMIT = null;
  const g = b.build();
  g.userData.emitters = emitters;
  // Towns stand tall next to the miniatures: multi-storey terraces, real spires.
  // (Surfaces are mapped in world space, so the stretch doesn't distort them.)
  g.scale.y = CITY_HEIGHT;
  const banner = bannerPole(city.owner === -1 ? 0x8a8a8a : city.owner, (city.isCapital ? 1.05 : 0.8) * 1.25);
  banner.position.set(0.2, 0.1 / CITY_HEIGHT, -0.16);
  banner.scale.y = 1 / CITY_HEIGHT;
  g.add(banner);
  return g;
}

/** Vertical scale of city models relative to unit figures. */
export const CITY_HEIGHT = 1.6;

// ───────────────────────── sites & rifts ─────────────────────────

export function siteModel(site: Site): THREE.Group {
  const b = new Builder();
  const stone = mat(0x8a847a);
  switch (site.kind) {
    case 'wellspring': {
      const col = site.thread ? THREAD_INFO[site.thread].color : 0x4affc8;
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        b.add(G.box(0.07, 0.14 + hash2(i, site.id) * 0.12, 0.05), stone, Math.cos(a) * 0.32, 0.08, Math.sin(a) * 0.32, 0, a);
      }
      b.add(G.cyl(0.24, 0.24, 0.03, 12), mat(col, { emissive: col, ei: 1.6, rough: 0.1 }), 0, 0.02, 0);
      b.add(G.oct(0.08).scale(0.7, 1.6, 0.7), glowMat(col, 2.5), 0, 0.42, 0);
      b.add(G.tor(0.14, 0.006), glowMat(col, 2), 0, 0.42, 0, Math.PI / 2);
      break;
    }
    case 'mine': {
      // Pithead: winding tower, wheel, shed and a coal cart.
      for (const x of [-0.08, 0.08]) b.add(G.box(0.025, 0.5, 0.025), mat(0x4a3a2a), x, 0.25, 0, 0, 0, x > 0 ? 0.12 : -0.12);
      b.add(G.box(0.025, 0.4, 0.025), mat(0x4a3a2a), 0, 0.2, -0.15, 0.4);
      b.add(G.tor(0.07, 0.01), mat(IRON, { metal: 0.6 }), 0, 0.48, 0);
      b.add(G.box(0.22, 0.12, 0.16), mat(0x6a4a3a), 0.22, 0.06, 0.15);
      gableRoof(b, mat(0x3a3a40), 0.22, 0.15, 0.15, 0.22, 0.17, 0.06, 0);
      b.add(G.box(0.1, 0.06, 0.08), mat(0x3a2a1a), -0.2, 0.04, 0.25);
      b.add(G.dode(0.05), mat(0x1a1a1a), -0.2, 0.08, 0.25);
      b.add(G.box(0.03, 0.02, 0.03), glowMat(LAMP, 2), 0.13, 0.08, 0.235);
      break;
    }
    case 'wreck': {
      // A broken hull heeled over in the water, a mast still standing, the hold agleam.
      const hull = mat(0x3a2a1e, { rough: 0.9 });
      b.add(G.box(0.5, 0.14, 0.18), hull, 0, 0.02, 0, 0, 0.4, 0.35);
      b.add(G.box(0.16, 0.1, 0.16), hull, 0.24, 0.05, 0.12, 0.2, 0.4, -0.3);
      b.add(G.cyl(0.012, 0.016, 0.5, 6), mat(0x4a3424), -0.05, 0.25, -0.02, 0.35, 0, 0.3);
      b.add(G.box(0.18, 0.008, 0.012), mat(0x4a3424), -0.02, 0.38, -0.1, 0.35, 0, 0.3);
      b.add(G.box(0.14, 0.12, 0.004), mat(0xb8a888, { rough: 1 }), 0.02, 0.32, -0.12, 0.35, 0.4, 0.3);
      if (!site.looted) b.add(G.box(0.1, 0.06, 0.07), mat(0xc8a040, { metal: 0.7, rough: 0.3, emissive: 0x403010 }), 0.08, 0.06, 0.04, 0, 0.4, 0.3);
      for (let i = 0; i < 4; i++) b.add(G.box(0.06, 0.012, 0.03), hull, Math.cos(i * 1.7) * 0.32, 0.005, Math.sin(i * 1.7) * 0.3, 0, i);
      break;
    }
    case 'ruin': {
      const ruinMat = site.looted ? mat(0x5a564e) : stone;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        const h = 0.08 + hash2(i, site.id, 3) * 0.32;
        b.add(G.cyl(0.04, 0.045, h, 6), ruinMat, Math.cos(a) * 0.3, h / 2, Math.sin(a) * 0.3);
      }
      b.add(G.box(0.36, 0.05, 0.08), ruinMat, 0, 0.36, -0.28, 0, 0, 0.08);
      b.add(G.box(0.12, 0.06, 0.08), ruinMat, 0.1, 0.03, 0.12, 0, 0.6, 0);
      b.add(G.box(0.1, 0.05, 0.09), ruinMat, -0.15, 0.025, 0.05, 0, 1.2, 0.2);
      if (!site.looted) b.add(G.box(0.1, 0.07, 0.07), mat(0xc8a040, { metal: 0.7, rough: 0.3, emissive: 0x403010 }), 0, 0.035, 0);
      break;
    }
    case 'keystone': {
      // A rune-cut monolith hovering over a stepped dais, orbited by rings.
      const st = mat(0x3a3646, { rough: 0.5 });
      b.add(G.cyl(0.42, 0.46, 0.06, 8), st, 0, 0.03, 0);
      b.add(G.cyl(0.32, 0.36, 0.06, 8), st, 0, 0.09, 0);
      b.add(G.box(0.12, 0.62, 0.12).rotateY(Math.PI / 4), st, 0, 0.58, 0);
      b.add(G.cone(0.085, 0.14, 4), st, 0, 0.96, 0, 0, Math.PI / 4);
      for (const y of [0.4, 0.55, 0.7]) b.add(G.box(0.124, 0.015, 0.124).rotateY(Math.PI / 4), glowMat(0xffd27a, 2.6), 0, y, 0);
      b.add(G.tor(0.3, 0.012, Math.PI * 2), glowMat(0xffd27a, 1.8), 0, 0.62, 0, Math.PI / 2 + 0.3, 0, 0.2);
      b.add(G.tor(0.36, 0.008, Math.PI * 2), glowMat(0x4affc8, 1.6), 0, 0.5, 0, Math.PI / 2 - 0.35, 0, -0.3);
      for (let i = 0; i < 4; i++) {
        const a = i * (Math.PI / 2) + Math.PI / 4;
        b.add(G.box(0.05, 0.22, 0.05), st, Math.cos(a) * 0.36, 0.17, Math.sin(a) * 0.36);
        b.add(G.oct(0.025), glowMat(0xffd27a, 2), Math.cos(a) * 0.36, 0.31, Math.sin(a) * 0.36);
      }
      break;
    }
    case 'shrine': {
      // A trilithon ring: two uprights and a lintel, three times.
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const cx = Math.cos(a) * 0.26;
        const cz = Math.sin(a) * 0.26;
        const tx = -Math.sin(a) * 0.07;
        const tz = Math.cos(a) * 0.07;
        b.add(G.box(0.05, 0.28, 0.06), stone, cx + tx, 0.14, cz + tz, 0, -a);
        b.add(G.box(0.05, 0.28, 0.06), stone, cx - tx, 0.14, cz - tz, 0, -a);
        b.add(G.box(0.07, 0.05, 0.22), stone, cx, 0.3, cz, 0, -a);
      }
      b.add(G.oct(0.05).scale(1, 1.5, 1), glowMat(0x4affc8, 2), 0, 0.2, 0);
      break;
    }
  }
  const g = b.build();
  // A hull is a big thing on an empty sea.
  if (site.kind === 'wreck') g.scale.setScalar(1.6);
  return g;
}

/** A Rift: a jagged vertical tear in the world, ringed with floating shards. */
export function seamModel(closing: boolean): THREE.Group {
  const g = new THREE.Group();
  const color = closing ? 0xff6a4a : 0x4affc8;
  const edge = 0xb07aff;
  const swirlMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, color: { value: new THREE.Color(color) }, edge: { value: new THREE.Color(edge) }, flicker: { value: closing ? 1 : 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float time; uniform vec3 color; uniform vec3 edge; uniform float flicker; varying vec2 vUv;
      float h(float x){ return fract(sin(x * 91.7) * 43758.5); }
      void main(){
        vec2 p = vUv * 2.0 - 1.0;
        // a tall jagged tear: width varies with height
        float jag = 0.32 + 0.12 * sin(p.y * 9.0 + time * 1.3) + 0.08 * sin(p.y * 23.0 - time * 2.1) + 0.06 * (h(floor(p.y * 12.0)) - 0.5);
        jag *= 1.0 - p.y * p.y * 0.85;
        float d = abs(p.x) / max(jag, 0.02);
        if (d > 1.0) discard;
        float sw = sin(p.y * 14.0 - time * 4.0 + p.x * 8.0) * 0.5 + 0.5;
        vec3 c = mix(color, edge, smoothstep(0.55, 1.0, d));
        float core = 1.0 - d * 0.6;
        float f = 1.0 - flicker * (0.5 + 0.5 * sin(time * 13.0));
        gl_FragColor = vec4(c * (0.6 + sw * 0.9) * core * 1.8 * f, (1.0 - smoothstep(0.85, 1.0, d)) * 0.95);
      }`,
  });
  const tear = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.2), swirlMat);
  tear.position.y = 0.66;
  g.add(tear);
  const shards = new Builder();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const r = 0.36 + hash2(i, 4) * 0.1;
    shards.add(G.oct(0.04 + hash2(i, 2) * 0.03).scale(0.6, 1.8, 0.6), mat(0x2a2240, { emissive: edge, ei: 0.8 }), Math.cos(a) * r, 0.25 + hash2(i, 7) * 0.8, Math.sin(a) * r * 0.5, hash2(i, 1), a, hash2(i, 3));
  }
  const shardGroup = shards.build(false);
  g.add(shardGroup);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.04, 16), mat(0x241c30, { emissive: color, ei: 0.35 }));
  base.position.y = 0.02;
  g.add(base);
  g.userData.swirl = swirlMat;
  g.userData.ring = shardGroup;
  g.userData.disc = tear;
  return g;
}
