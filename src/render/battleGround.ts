/**
 * The ground of a battle: the photographic shader shared by the board's tiles and the
 * land around them, a photographic rock material, and the surroundings themselves —
 * rolling country, cavern walls or an island's rim, with the world's own trees and rocks.
 */
import * as THREE from 'three';
import type { BTile } from '../core/combat/battle';
import { hash2 } from '../core/rng';
import { TERRAIN, type PlaneId, type TerrainId } from '../core/data/terrain';
import { groundTextures } from './textures';
import { SURFACE } from './terrain';
import { PropGeo, PROP_SPECS, type PropSpec } from './props';
import { NOISE_TEX_GLSL, noiseTexture } from './noise';

const glslColor = (c: number) => new THREE.Color(c).toArray().map((x) => x.toFixed(3)).join(', ');

export interface GroundOpts {
  plane: PlaneId;
  terrain: TerrainId;
  photo: boolean;
  /** Glowing hazard tiles on the board. */
  hazard?: boolean;
  /** The land around the board rather than its tiles. */
  skirt?: boolean;
}

/** Photographic ground weighted by the battlefield's terrain, trampled to mud in patches. */
export function patchBattleGround(mat: THREE.MeshStandardMaterial, o: GroundOpts) {
  const gt = groundTextures();
  const [veg, rock] = SURFACE[o.terrain];
  const mudCol = [0x2e261c, 0x140e0c, 0x2a2a34][o.plane];
  const skirt = !!o.skirt;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      tGroundC: { value: gt.ground.color }, tGroundN: { value: gt.ground.normal },
      tDirtC: { value: gt.dirt.color }, tDirtN: { value: gt.dirt.normal },
      tRockC: { value: gt.rock.color }, tRockN: { value: gt.rock.normal },
      mGround: { value: gt.ground.mean }, mDirt: { value: gt.dirt.mean }, mRock: { value: gt.rock.mean },
    });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTileP;\nvarying float vUp;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
#ifdef USE_INSTANCING
vTileP = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
#else
vTileP = (modelMatrix * vec4(position, 1.0)).xyz;
#endif
vUp = normalize(mat3(modelMatrix) * objectNormal).y;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vTileP;
varying float vUp;
uniform sampler2D tGroundC, tGroundN, tDirtC, tDirtN, tRockC, tRockN;
uniform vec3 mGround, mDirt, mRock;
vec3 gW;
vec2 gUv;
float tH(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float tN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(tH(i), tH(i + vec2(1, 0)), f.x), mix(tH(i + vec2(0, 1)), tH(i + vec2(1, 1)), f.x), f.y); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  float n1 = tN(vTileP.xz * 1.3), n2 = tN(vTileP.xz * 5.0), n3 = tN(vTileP.xz * 17.0);
  diffuseColor.rgb *= 0.78 + 0.22 * n2 + 0.12 * n3;
  float mudM = smoothstep(0.5, 0.8, n1 * 0.7 + n2 * 0.4) * step(vTileP.y, 0.05) * ${o.plane === 2 ? '0.2' : '0.7'};
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${glslColor(mudCol)}) * (0.8 + 0.4 * n3), mudM);
  float side = ${skirt ? '0.0' : 'step(vTileP.y, -0.06)'};
  diffuseColor.rgb *= 1.0 - 0.35 * side;
  gW = vec3(0.0);
  if (${o.photo ? '1.0' : '0.0'} > 0.5 && side < 0.5) {
    gUv = vec2(vTileP.x, -vTileP.z) * 0.21;
    // Bare rock where the land is steep.
    float rockW = ${skirt ? `max(${rock.toFixed(2)}, smoothstep(0.86, 0.62, vUp + (n1 - 0.5) * 0.12))` : rock.toFixed(2)};
    float groundW = ${veg.toFixed(2)} * (1.0 - rockW) * (1.0 - mudM);
    gW = vec3(groundW, max(0.0, 1.0 - rockW - groundW), rockW);
    vec3 ph = texture2D(tGroundC, gUv).rgb / mGround * gW.x + texture2D(tDirtC, gUv * 1.13).rgb / mDirt * gW.y + texture2D(tRockC, gUv * 1.3).rgb / mRock * gW.z;
    diffuseColor.rgb *= clamp(ph, 0.0, 2.2);
  }
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
if (gW.x + gW.y + gW.z > 0.0) {
  vec2 nn = (texture2D(tGroundN, gUv).xy * gW.x + texture2D(tDirtN, gUv * 1.13).xy * gW.y + texture2D(tRockN, gUv * 1.3).xy * gW.z) * 2.0 - (gW.x + gW.y + gW.z);
  vec3 wn = (vec4(normal, 0.0) * viewMatrix).xyz;
  wn = normalize(wn + vec3(nn.x, 0.0, -nn.y) * 0.8);
  normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        o.hazard && !skirt ? '#include <emissivemap_fragment>\ntotalEmissiveRadiance = vec3(0.0); if (vColor.r > 0.9 && vColor.g < 0.5) totalEmissiveRadiance = vColor.rgb * 1.4;' : '#include <emissivemap_fragment>',
      );
  };
  mat.customProgramCacheKey = () => `battle-ground-${o.plane}-${!!o.hazard}-${o.terrain}-${o.photo}-${skirt}`;
}

/**
 * Faceted rock with the photographic rock texture laid on from all three sides,
 * so boulders read as stone rather than as painted facets.
 */
export function rockMaterial(color: number, photo: boolean, instanced = false): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, vertexColors: true, flatShading: true, roughness: 0.9 });
  if (!photo) return m;
  const gt = groundTextures();
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tRockC: { value: gt.rock.color }, tRockN: { value: gt.rock.normal }, mRock: { value: gt.rock.mean } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRockP;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
#ifdef USE_INSTANCING
vRockP = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
#else
vRockP = (modelMatrix * vec4(position, 1.0)).xyz;
#endif`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRockP;\nuniform sampler2D tRockC, tRockN;\nuniform vec3 mRock;\nvec3 rTri;')
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
{
  vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  rTri = pow(abs(wn), vec3(4.0));
  rTri /= rTri.x + rTri.y + rTri.z;
  vec3 p = vRockP * 0.55;
  vec3 c = texture2D(tRockC, p.zy).rgb * rTri.x + texture2D(tRockC, p.xz).rgb * rTri.y + texture2D(tRockC, p.xy).rgb * rTri.z;
  diffuseColor.rgb *= clamp(c / mRock, 0.0, 2.2);
  vec2 nx = texture2D(tRockN, p.zy).xy * 2.0 - 1.0, ny = texture2D(tRockN, p.xz).xy * 2.0 - 1.0, nz = texture2D(tRockN, p.xy).xy * 2.0 - 1.0;
  wn = normalize(wn + (vec3(0.0, nx.y, nx.x) * rTri.x + vec3(ny.x, 0.0, ny.y) * rTri.y + vec3(nz.x, nz.y, 0.0) * rTri.z) * 0.7);
  normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
}`,
      );
  };
  m.customProgramCacheKey = () => `battle-rock-${instanced}`;
  return m;
}

/** A smooth value noise over the plane in [0, 1]. */
function vnoise(x: number, z: number, seed: number): number {
  const xi = Math.floor(x), zi = Math.floor(z);
  let u = x - xi, v = z - zi;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hash2(xi, zi, seed), b = hash2(xi + 1, zi, seed), c = hash2(xi, zi + 1, seed), d = hash2(xi + 1, zi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, z: number, seed: number, oct = 4): number {
  let s = 0, w = 0.5, t = 0;
  for (let i = 0; i < oct; i++) {
    s += vnoise(x, z, seed + i * 17) * w;
    t += w;
    x = x * 2.03 + 3.1;
    z = z * 2.03 - 1.7;
    w *= 0.5;
  }
  return s / t;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How the land rises around a battle: gentle swells, hills, crags or cavern walls. */
interface Relief {
  amp: number;
  /** Craggy ridges on top of the swell. */
  crag?: number;
  /** Cavern walls closing in, this high. */
  wall?: number;
  /** Long parallel dunes. */
  dunes?: boolean;
}

const RELIEF: Partial<Record<TerrainId, Relief>> = {
  grass: { amp: 1.1 },
  plains: { amp: 0.7 },
  forest: { amp: 1.4 },
  hills: { amp: 3.4, crag: 0.6 },
  mountain: { amp: 5.5, crag: 3 },
  tundra: { amp: 1.8, crag: 0.4 },
  desert: { amp: 1.2, dunes: true },
  swamp: { amp: 0.25 },
  cavern: { amp: 1.2, crag: 0.8, wall: 16 },
  fungal: { amp: 0.9, crag: 0.4, wall: 14 },
  crystal: { amp: 1.2, crag: 1, wall: 16 },
  magma: { amp: 1.4, crag: 1.2, wall: 15 },
  bedrock: { amp: 1.4, crag: 1, wall: 17 },
  undersea: { amp: 1, crag: 0.6, wall: 15 },
  starglass: { amp: 0.4, crag: 0.3 },
  aethergrove: { amp: 0.5 },
  cloudmoor: { amp: 0.4 },
  shardspire: { amp: 0.5, crag: 0.5 },
};

/** Extra scenery for the battle's surroundings where the map's own is thin. */
const EXTRA: Partial<Record<TerrainId, PropSpec[]>> = {
  mountain: [
    { geo: PropGeo.rock, material: 'std', perTile: [1, 3], scale: [0.8, 1.6], tint: [0x625e58, 0x56524e] },
    { geo: PropGeo.pine2, material: 'std', perTile: [0, 1], scale: [0.7, 1], tint: [0xc8ccc0], castShadow: true },
  ],
  hills: [{ geo: PropGeo.heather, material: 'std', perTile: [1, 3], scale: [0.8, 1.3], tint: [0xffffff, 0xc8c0a8] }],
  desert: [{ geo: PropGeo.deadTree2, material: 'std', perTile: [0, 1], scale: [0.6, 0.9], tint: [0xc8b8a0], castShadow: true }],
  cavern: [{ geo: PropGeo.stalagmite, material: 'std', perTile: [1, 2], scale: [0.8, 1.8], tint: [0xffffff, 0xd0c0b0], castShadow: true }],
  magma: [{ geo: PropGeo.stalagmite, material: 'std', perTile: [0, 2], scale: [0.8, 1.6], tint: [0x8a6a5a], castShadow: true }],
  undersea: [{ geo: PropGeo.stalagmite, material: 'std', perTile: [1, 2], scale: [0.8, 1.6], tint: [0x9aa8a8], castShadow: true }],
  crystal: [{ geo: PropGeo.stalagmite, material: 'std', perTile: [0, 1], scale: [0.8, 1.6], tint: [0xb0b8c8], castShadow: true }],
  fungal: [{ geo: PropGeo.stalagmite, material: 'std', perTile: [0, 1], scale: [0.8, 1.4], tint: [0xc0b0a0], castShadow: true }],
};

/** How much bigger the battle's miniatures are than the map's. */
const SCENERY_SCALE = 2.3;

export interface Surroundings {
  group: THREE.Group;
  /** Drifting cloud below an island, if any. */
  update(dt: number): void;
  dispose(): void;
}

/**
 * The land around the board, built on a lattice that is fine near the board and coarse far off.
 * Each point takes after the board tile nearest it: water at the edge runs on outward as a
 * river or sea, a chasm as a ravine; elsewhere the ground swells into the terrain's own relief.
 */
export function buildSurroundings(tiles: BTile[], centers: THREE.Vector3[], plane: PlaneId, terrain: TerrainId, photo: boolean, riverWater: boolean, detail = 1): Surroundings {
  const group = new THREE.Group();
  group.name = 'surroundings';
  const disposables: { dispose(): void }[] = [];
  const relief = RELIEF[terrain] ?? { amp: 0.6 };
  const sea = !!TERRAIN[terrain].water;
  const island = plane === 2;
  let cloudMat: THREE.ShaderMaterial | null = null;
  let waterMat: THREE.MeshStandardMaterial | null = null;

  // Lattice coordinates: fine within the board's reach, then widening steps out to the haze.
  const axis = (inner: number, outer: number) => {
    const out: number[] = [0];
    let v = 0, step = 0.35;
    while (v < outer) {
      if (v >= inner) step = Math.min(step * 1.12, 4);
      v += step;
      out.push(v);
    }
    return [...out.slice(1).map((x) => -x).reverse(), ...out];
  };
  const xs = axis(15.5, island ? 26 : 78);
  const zs = axis(11.5, island ? 22 : 78);
  const nx = xs.length, nz = zs.length;
  const count = nx * nz;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  /** 0 under the board, 1 open land, 2 water, 3 off the island, 4 under a water tile. */
  const kind = new Uint8Array(count);
  const under = new Float32Array(count);
  const dist = new Float32Array(count);
  /** On an island: how far inside its rim a point lies. */
  const rimGap = new Float32Array(count);

  const nearest = (x: number, z: number) => {
    let best = 1e9, bi = 0;
    for (let i = 0; i < centers.length; i++) {
      const dx = centers[i].x - x, dz = centers[i].z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < best) { best = d2; bi = i; }
    }
    return { d: Math.sqrt(best), i: bi };
  };
  const wet = (t: BTile) => t.kind === 'water' || t.deco === 'ford' || t.deco === 'bridge';
  const baseA = new THREE.Color(TERRAIN[terrain].color), baseB = new THREE.Color(TERRAIN[terrain].color2);
  const lift = plane === 1 ? 1.55 : 1.4;
  const c = new THREE.Color();

  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const x = xs[i], z = zs[j];
      const nb = nearest(x, z);
      const inBoard = nb.d < 0.97;
      // Banks and island rims wander rather than tracing the board's hexes, more so further out.
      const wob = 2.6 * smooth(0.3, 7, nb.d - 0.9);
      const wx = x + (fbm(x * 0.21, z * 0.21, 5, 2) - 0.5) * wob;
      const wz = z + (fbm(x * 0.21, z * 0.21, 9, 2) - 0.5) * wob;
      const nr = inBoard ? nb : nearest(wx, wz);
      const t = tiles[nr.i];
      const d = Math.max(0, nr.d - 0.9);
      dist[k] = d;
      const n = fbm(x * 0.06, z * 0.06, 21);
      // The onlooker's side (+z) stays low, so nothing stands between the camera and the board.
      const near = smooth(4, 12, z);
      const rise = smooth(0.5, 15, d) * (1 - 0.65 * near);
      let y = -0.13 + relief.amp * rise * (0.2 + 0.8 * n);
      if (relief.crag) {
        const r = 1 - Math.abs(fbm(x * 0.13, z * 0.13, 33, 3) * 2 - 1);
        y += relief.crag * rise * r * r;
      }
      if (relief.dunes) y += 0.5 * rise * Math.sin(x * 0.35 + z * 0.18 + n * 6) * (0.5 + n);
      if (relief.wall) y += relief.wall * smooth(0, 1, (d - 8 - 8 * near - 5 * n) / 9) * (0.7 + 0.6 * fbm(x * 0.09, z * 0.09, 44, 3));
      // Hummocks and tussocks right up to the board, and a slight dip at its edge so the board reads as a dais.
      y += 0.16 * smooth(0.2, 2.5, d) * (fbm(x * 0.55, z * 0.55, 51, 3) - 0.5) - 0.06 * (1 - smooth(0.3, 2, d));
      let kd = 1;
      if (inBoard) {
        kd = t.kind === 'water' ? 4 : 0;
        y = t.kind === 'water' || t.kind === 'chasm' ? -0.95 : -0.13;
      } else if (sea || wet(t)) {
        kd = 2;
        y = Math.min(y, -0.42 - 0.1 * n);
      } else if (t.kind === 'chasm') {
        y = -3.5;
      }
      rimGap[k] = 99;
      let px = x, pz = z;
      if (island && !inBoard) {
        const rim = 2.2 + 4.5 * fbm(x * 0.1, z * 0.1, 61, 3);
        rimGap[k] = Math.max(0, rim - d);
        if (d > rim) {
          // Pull the point in onto the rim, so the island's edge is a smooth line, not the lattice's steps.
          kd = 3;
          const dx = wx - centers[nr.i].x, dz = wz - centers[nr.i].z, l = Math.hypot(dx, dz) || 1;
          px -= ((d - rim) * dx) / l;
          pz -= ((d - rim) * dz) / l;
        }
        y -= 0.6 * smooth(rim - 0.8, rim, Math.min(d, rim));
      }
      kind[k] = kd;
      pos[k * 3] = px;
      pos[k * 3 + 1] = y;
      pos[k * 3 + 2] = pz;
      // The island's belly: deepest under the middle of the board.
      const e = Math.sqrt((x / 17) ** 2 + (z / 13) ** 2);
      under[k] = -0.9 - 9 * Math.pow(Math.max(0, 1 - e), 0.7) * (0.75 + 0.5 * fbm(x * 0.2, z * 0.2, 71, 3));
      // The board's palette, varied in broad patches, darker on the high ground and in the hollows.
      c.copy(baseA).lerp(baseB, fbm(x * 0.15, z * 0.15, 81, 3)).multiplyScalar(lift * (0.82 + 0.3 * fbm(x * 0.4, z * 0.4, 83, 2)));
      if (relief.wall) c.multiplyScalar(1 - 0.45 * smooth(1, 10, y));
      // A shade darker than the board, deepening with distance, so the eye stays on the field.
      if (!inBoard) c.multiplyScalar(0.88 - 0.18 * smooth(1, 14, d));
      col[k * 3] = c.r;
      col[k * 3 + 1] = c.g;
      col[k * 3 + 2] = c.b;
    }
  }

  const idx: number[] = [];
  const waterIdx: number[] = [];
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, cc = a + nx, d = cc + 1;
      const quad = [a, b, cc, d];
      if (island && quad.every((q) => kind[q] === 3)) continue;
      // Up-facing winding.
      idx.push(a, cc, b, b, cc, d);
      if (!island && quad.some((q) => kind[q] === 2 || kind[q] === 4)) waterIdx.push(a, cc, b, b, cc, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  patchBattleGround(groundMat, { plane, terrain, photo, skirt: true });
  const ground = new THREE.Mesh(geo, groundMat);
  ground.receiveShadow = true;
  ground.name = 'battle-ground';
  group.add(ground);
  disposables.push(geo, groundMat);

  // Open water over the board's water tiles and running on beyond it: one rippling sheet.
  if (waterIdx.length) {
    const wpos = new Float32Array(count * 3);
    for (let k = 0; k < count; k++) {
      wpos[k * 3] = pos[k * 3];
      wpos[k * 3 + 1] = -0.13;
      wpos[k * 3 + 2] = pos[k * 3 + 2];
    }
    const wgeo = new THREE.BufferGeometry();
    wgeo.setAttribute('position', new THREE.BufferAttribute(wpos, 3));
    wgeo.setIndex(waterIdx);
    wgeo.computeVertexNormals();
    waterMat = battleWater(plane, riverWater && !sea);
    const water = new THREE.Mesh(wgeo, waterMat);
    water.receiveShadow = true;
    water.name = 'battle-water';
    water.userData.noAO = true;
    group.add(water);
    disposables.push(wgeo, waterMat);
  }

  if (island) {
    // The rock beneath: the same lattice hung downward, meeting the top at the rim.
    const upos = new Float32Array(count * 3);
    const ucol = new Float32Array(count * 3);
    const top = new THREE.Color(0x4a4258), bot = new THREE.Color(0x120e1c);
    for (let k = 0; k < count; k++) {
      upos[k * 3] = pos[k * 3];
      upos[k * 3 + 2] = pos[k * 3 + 2];
      const ty = pos[k * 3 + 1];
      const y = ty + (Math.min(ty - 0.5, under[k]) - ty) * smooth(0, 1.6, rimGap[k]);
      upos[k * 3 + 1] = y;
      c.copy(top).lerp(bot, smooth(-1, -8, y));
      ucol[k * 3] = c.r;
      ucol[k * 3 + 1] = c.g;
      ucol[k * 3 + 2] = c.b;
    }
    const uidx: number[] = [];
    for (let i = 0; i < idx.length; i += 3) uidx.push(idx[i], idx[i + 2], idx[i + 1]);
    const ugeo = new THREE.BufferGeometry();
    ugeo.setAttribute('position', new THREE.BufferAttribute(upos, 3));
    ugeo.setAttribute('color', new THREE.BufferAttribute(ucol, 3));
    ugeo.setIndex(uidx);
    ugeo.computeVertexNormals();
    const umat = rockMaterial(0xffffff, photo);
    const belly = new THREE.Mesh(ugeo, umat);
    group.add(belly);
    disposables.push(ugeo, umat);
    const clouds = buildCloudSea();
    group.add(clouds);
    cloudMat = clouds.material as THREE.ShaderMaterial;
    disposables.push(clouds.geometry, cloudMat);
  }

  // Scenery: the world's trees and rocks, thick at the board's edge and thinning into the haze.
  const specs = [...(PROP_SPECS[terrain] ?? []), ...(EXTRA[terrain] ?? [])];
  if (!sea && specs.length) group.add(...scatter(specs, photo, detail, (x, z) => {
    // Height and kind at a point, from the lattice.
    const i = lower(xs, x), j = lower(zs, z);
    if (i < 0 || j < 0) return null;
    const k = j * nx + i;
    if (kind[k] !== 1 || kind[k + 1] !== 1 || kind[k + nx] !== 1 || kind[k + nx + 1] !== 1) return null;
    const fx = (x - xs[i]) / (xs[i + 1] - xs[i]), fz = (z - zs[j]) / (zs[j + 1] - zs[j]);
    const h = (q: number) => pos[q * 3 + 1];
    const y = (h(k) * (1 - fx) + h(k + 1) * fx) * (1 - fz) + (h(k + nx) * (1 - fx) + h(k + nx + 1) * fx) * fz;
    return { y, d: dist[k] };
  }, island ? 22 : 40, disposables));

  let time = 0;
  return {
    group,
    update(dt) {
      time += dt;
      if (cloudMat) cloudMat.uniforms.time.value = time;
      if (waterMat) waterTime.value = time;
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

/** The last index whose coordinate is at or below v (and has a next), or -1. */
function lower(a: number[], v: number): number {
  if (v < a[0] || v >= a[a.length - 1]) return -1;
  let lo = 0, hi = a.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (a[mid] <= v) lo = mid;
    else hi = mid;
  }
  return lo;
}

function scatter(
  specs: PropSpec[],
  photo: boolean,
  detail: number,
  at: (x: number, z: number) => { y: number; d: number } | null,
  reach: number,
  disposables: { dispose(): void }[],
): THREE.Object3D[] {
  // Mean props per map hex for each spec, and the area a map hex covers at battle scale.
  const means = specs.map((s) => (s.perTile[0] + s.perTile[1]) / 2);
  const total = means.reduce((a, b) => a + b, 0);
  const hexArea = 2.6 * SCENERY_SCALE * SCENERY_SCALE;
  const density = Math.min(0.5, total / hexArea);
  const step = 1 / Math.sqrt(density);
  type Bucket = { near: THREE.Matrix4[]; far: THREE.Matrix4[]; nearC: THREE.Color[]; farC: THREE.Color[] };
  const buckets = specs.map((): Bucket => ({ near: [], far: [], nearC: [], farC: [] }));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  let n = 0;
  for (let gz = -reach; gz < 18; gz += step) {
    for (let gx = -reach; gx < reach; gx += step) {
      n++;
      const x = gx + (hash2(n, 1, 301) - 0.5) * step, z = gz + (hash2(n, 2, 301) - 0.5) * step;
      const r = Math.hypot(x, z);
      if (r > reach) continue;
      const p = at(x, z);
      if (!p) continue;
      // Clear of the board, and well clear on the onlooker's side; thinning far off.
      const minD = z > 6 ? 3.5 : 0.7;
      if (p.d < minD) continue;
      const keep = (1 - 0.85 * smooth(reach * 0.55, reach, r)) * (0.6 + 0.4 * smooth(minD, minD + 2.5, p.d)) * (p.d < 8 ? 1 : detail);
      if (hash2(n, 3, 301) > keep) continue;
      let pick = hash2(n, 4, 301) * total, si = 0;
      while (si < specs.length - 1 && pick >= means[si]) pick -= means[si++];
      const s = specs[si];
      const big = SCENERY_SCALE * (s.scale[0] + hash2(n, 5, 301) * (s.scale[1] - s.scale[0]));
      // Low growth only on the onlooker's side.
      const sc = z > 6 && big > 1.6 ? big * 0.6 : big;
      e.set((hash2(n, 6, 301) - 0.5) * 0.12, hash2(n, 7, 301) * Math.PI * 2, (hash2(n, 8, 301) - 0.5) * 0.12);
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(x, p.y + (s.yOffset ?? 0) - 0.03, z), q, new THREE.Vector3(sc, sc, sc));
      const nearBoard = p.d < 9 && Math.abs(x) < 22 && z > -16;
      const b = buckets[si];
      (nearBoard ? b.near : b.far).push(m.clone());
      (nearBoard ? b.nearC : b.farC).push(new THREE.Color(s.tint[Math.floor(hash2(n, 9, 301) * s.tint.length)]));
    }
  }
  const smoothMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const rockMat = rockMaterial(0xffffff, photo, true);
  disposables.push(smoothMat, rockMat);
  const out: THREE.Object3D[] = [];
  specs.forEach((s, si) => {
    const b = buckets[si];
    if (!b.near.length && !b.far.length) return;
    const geo = s.geo();
    disposables.push(geo);
    const rocky = s.geo === PropGeo.rock || s.geo === PropGeo.boulder || s.geo === PropGeo.stalagmite || s.geo === PropGeo.monolith;
    const material = s.material === 'glow' ? glowMaterial(s.emissive ?? 1, disposables) : rocky ? rockMat : smoothMat;
    for (const [mats, cols, cast] of [[b.near, b.nearC, !!s.castShadow], [b.far, b.farC, false]] as const) {
      if (!mats.length) continue;
      const inst = new THREE.InstancedMesh(geo, material, mats.length);
      mats.forEach((mm, i) => {
        inst.setMatrixAt(i, mm);
        inst.setColorAt(i, cols[i]);
      });
      inst.castShadow = cast;
      inst.receiveShadow = true;
      inst.computeBoundingSphere();
      out.push(inst);
    }
  });
  return out;
}

function glowMaterial(intensity: number, disposables: { dispose(): void }[]): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.1, flatShading: true, emissive: 0xffffff, emissiveIntensity: intensity });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;');
  };
  m.customProgramCacheKey = () => 'battle-glow';
  disposables.push(m);
  return m;
}

const waterTime = { value: 0 };

/** How a battle's water looks: the Surface's grey sea, a clearer river, or the Lightless Sea below. */
const WATER = {
  sea: { shallow: [0.1, 0.16, 0.14], deep: [0.025, 0.05, 0.06], skyLow: [0.36, 0.39, 0.4], skyHigh: [0.17, 0.2, 0.23], skyCloud: [0.44, 0.44, 0.43], glint: [1.3, 1.18, 0.98], alpha: 0.97 },
  river: { shallow: [0.065, 0.11, 0.105], deep: [0.025, 0.05, 0.055], skyLow: [0.36, 0.39, 0.4], skyHigh: [0.17, 0.2, 0.23], skyCloud: [0.44, 0.44, 0.43], glint: [1.3, 1.18, 0.98], alpha: 0.92 },
  lightless: { shallow: [0.05, 0.075, 0.075], deep: [0.012, 0.02, 0.025], skyLow: [0.16, 0.06, 0.035], skyHigh: [0.04, 0.015, 0.015], skyCloud: [0.2, 0.08, 0.04], glint: [0.55, 0.24, 0.13], alpha: 0.9 },
};

/**
 * Wind-rippled water mirroring the sky (or the cavern's glow), with glints and patches of murk.
 * The tiles below show faintly through it, so shoals and fords still read.
 */
function battleWater(plane: PlaneId, clear: boolean): THREE.MeshStandardMaterial {
  const w = plane === 1 ? WATER.lightless : clear ? WATER.river : WATER.sea;
  const v3 = (c: number[]) => `vec3(${c.map((x) => x.toFixed(3)).join(', ')})`;
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0, transparent: true, depthWrite: false });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.time = waterTime;
    sh.uniforms.noiseTex = { value: noiseTexture() };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWaterP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWaterP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float time;
varying vec3 vWaterP;
${NOISE_TEX_GLSL}
vec3 waterN;
vec2 waveSlope(vec2 p, vec2 d, float len, float speed, float steep) {
  float k = 6.2832 / len;
  float ph = k * dot(d, p) - speed * k * time;
  float c = cos(ph);
  return d * steep * c * (0.6 + 0.4 * sin(ph));
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  float n = fbm2(vWaterP.xz * 0.45 + vec2(time * 0.05, time * 0.03));
  diffuseColor.rgb = mix(${v3(w.shallow)}, ${v3(w.deep)}, 0.55 + 0.45 * n);
  float flecks = smoothstep(0.8, 0.9, fbm2(vWaterP.xz * 1.3 - vec2(time * 0.12, time * 0.07))) * 0.12;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.52, 0.5), flecks);
  diffuseColor.a = ${w.alpha.toFixed(2)};
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  vec2 p = vWaterP.xz * 0.7;
  vec2 s = vec2(0.0);
  s += waveSlope(p, normalize(vec2(0.86, 0.5)), 2.6, 0.55, 0.13);
  s += waveSlope(p, normalize(vec2(0.3, 0.95)), 1.45, 0.42, 0.11);
  s += waveSlope(p, normalize(vec2(-0.6, 0.8)), 0.9, 0.36, 0.08);
  s += waveSlope(p, normalize(vec2(0.95, -0.3)), 0.55, 0.3, 0.07);
  s *= 0.55 + 0.9 * fbm2(p * 0.35 + vec2(time * 0.06, -time * 0.04));
  vec2 q = p * 3.4 + vec2(time * 0.35, time * 0.22);
  // Central differences a texel wide (0.5 lattice units). Narrower ones fall inside a single
  // bilinear texel, where the slope is constant, and facet the water into visible squares.
  vec2 ex = vec2(0.5, 0.0);
  s += vec2(vnoise(q + ex) - vnoise(q - ex), vnoise(q + ex.yx) - vnoise(q - ex.yx)) * 0.07;
  // A finer, faster octave breaks highlights into glitter (and fades with the mips at a distance).
  vec2 q2 = p * 8.5 + vec2(-time * 0.5, time * 0.42);
  s += vec2(vnoise(q2 + ex) - vnoise(q2 - ex), vnoise(q2 + ex.yx) - vnoise(q2 - ex.yx)) * 0.05;
  waterN = normalize(vec3(-s.x, 1.0, -s.y));
  normal = normalize((viewMatrix * vec4(waterN, 0.0)).xyz);
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
{
  vec3 c = gl_FragColor.rgb;
  vec3 V = normalize(cameraPosition - vWaterP);
  vec3 R = reflect(-V, waterN);
  float fres = 0.1 + 0.55 * pow(1.0 - max(dot(waterN, V), 0.0), 3.0);
  vec3 sky = mix(${v3(w.skyLow)}, ${v3(w.skyHigh)}, smoothstep(0.0, 0.9, R.y));
  // Clouds reflect off a softened surface: the full ripple normal makes the lookup jump
  // between neighbouring pixels, and the texture then drops to a coarse, blocky mip.
  vec3 Rc = reflect(-V, normalize(mix(vec3(0.0, 1.0, 0.0), waterN, 0.3)));
  float cl = fbm5(Rc.xz / max(Rc.y, 0.25) * 1.8 + vec2(time * 0.02, time * 0.012));
  sky = mix(sky, ${v3(w.skyCloud)}, smoothstep(0.42, 0.75, cl) * 0.8);
  c = mix(c, sky, fres * 0.55);
  vec3 L = normalize(vec3(-0.25, 0.42, -0.87));
  float spec = pow(max(dot(R, L), 0.0), 260.0) * 1.6 + pow(max(dot(R, L), 0.0), 24.0) * 0.04;
  c += ${v3(w.glint)} * spec;
  gl_FragColor = vec4(c, clamp(gl_FragColor.a + spec * 0.5, 0.0, 1.0));
}`,
      );
  };
  mat.customProgramCacheKey = () => `battle-water-${plane}-${clear}`;
  return mat;
}

/** A slow sea of cloud far below an Aether island, fading into the dark. */
function buildCloudSea(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(220, 220).rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: { time: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }',
    fragmentShader: `uniform float time; varying vec3 vP;
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fb(vec2 p){ float s = 0.0, w = 0.5; for (int i = 0; i < 5; i++) { s += n(p) * w; p = p * 2.03 + 3.1; w *= 0.5; } return s; }
void main(){
  vec2 p = vP.xz * 0.045 + vec2(time * 0.006, time * 0.004);
  float c = fb(p + fb(p * 1.7 - time * 0.003) * 0.8);
  float cover = smoothstep(0.38, 0.72, c);
  float fade = 1.0 - smoothstep(30.0, 105.0, length(vP.xz));
  vec3 col = mix(vec3(0.05, 0.1, 0.13), vec3(0.34, 0.42, 0.5), smoothstep(0.45, 0.85, c));
  gl_FragColor = vec4(col, cover * fade * 0.85);
}`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = -16;
  mesh.renderOrder = -1;
  return mesh;
}
