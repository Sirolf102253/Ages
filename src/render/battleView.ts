/**
 * Tactical battle scene: a raised hex battlefield themed by plane and terrain,
 * unit miniatures with HP bars, and animated moves, strikes, projectiles and
 * spell effects driven by the battle engine's fx stream.
 */
import * as THREE from 'three';
import { BF_H, BF_W, battleGrid, isFortification, type Battle, type BattleFx, type BUnit } from '../core/combat/battle';
import { buildFortification, buildRubble, type FortKind } from './fortifications';
import { ACTIVE_INFO, STATUS_INFO, type StatusId } from '../core/data/abilities';
import { hash2 } from '../core/rng';
import { TERRAIN, type PlaneId } from '../core/data/terrain';
import { SPELLS, THREAD_INFO } from '../core/data/spells';
import type { Engine, SceneLook } from './engine';
import { baseDisc, mat, unitFigure, wakeRing } from './models';
import { FigureAnimator, RELEASE, STRIKE, type ActKind } from './figureAnim';
import { LOOKS as WORLD_LOOKS } from './mapView';
import { PropGeo } from './props';
import { Particles } from './particles';
import { unitDef } from '../core/data/units';
import { audio } from '../audio/audio';
import { groundTextures } from './textures';
import { SURFACE } from './terrain';

const FIG_SCALE = 2.1;
// Chalk, blood and bruise: muted tactical markings.
const REACH = new THREE.Color(0xc8b88a);
const ATTACK = new THREE.Color(0x8a1a12);
const SPELL = new THREE.Color(0x7a5a96);
const HOVER = new THREE.Color(0xe8dcc0);
const grid = battleGrid();

const LOOK: Record<PlaneId, SceneLook> = {
  0: { exposure: 1.6, bloomStrength: 0.3, bloomRadius: 0.45, bloomThreshold: 0.85 },
  1: { exposure: 1.5, bloomStrength: 0.65, bloomRadius: 0.5, bloomThreshold: 0.65 },
  2: { exposure: 1.4, bloomStrength: 0.6, bloomRadius: 0.55, bloomThreshold: 0.7 },
};

interface FortObj {
  group: THREE.Group;
  bar: HTMLDivElement;
  fill: HTMLElement;
  top: THREE.Vector3;
}

interface UnitObj {
  root: THREE.Group;
  fig: THREE.Object3D;
  /** Poses the figure's limbs (or rolls and recoils a machine). */
  anim: FigureAnimator;
  hp: HTMLDivElement;
  hpFill: HTMLElement;
  dead: boolean;
  /** Bumped by whatever last turned the figure, so an older turn stops steering it. */
  turnTok: number;
  badges: HTMLDivElement;
  badgeKey: string;
}

export class BattleView {
  readonly scene = new THREE.Scene();
  private tiles!: THREE.InstancedMesh;
  private tileBase: THREE.Color[] = [];
  private units = new Map<number, UnitObj>();
  private forts = new Map<number, FortObj>();
  private center = new THREE.Vector3();
  private tweens: { t: number; dur: number; fn: (k: number) => void; done: () => void; ease: (k: number) => number }[] = [];
  private unhook: () => void;
  private time = 0;
  private lastSelected: number | null = null;
  /** The last frame's length, for gaits advanced inside tweens. */
  private frameDt = 1 / 60;
  private selRing: THREE.Mesh;
  private markers = new THREE.Group();
  /** Additive sparks, flashes and fire; normally blended smoke and dust. */
  private glowFx = new Particles(900, true);
  private smokeFx = new Particles(700, false);
  /** One permanent light for blasts, so flashes never change the shader light count. */
  private boomLight = new THREE.PointLight(0xffa040, 0, 7, 2);

  constructor(private engine: Engine, private b: Battle, private labels: HTMLElement) {
    const plane = b.plane;
    const terr = TERRAIN[b.terrain];
    // centre field around origin
    const c0 = grid.center(0);
    const c1 = grid.center(grid.size - 1);
    this.center.set((c0.x + c1.x) / 2, 0, (c0.z + c1.z) / 2);

    // atmosphere
    const bg = [0x45464a, 0x0a0404, 0x040c10][plane];
    this.scene.background = new THREE.Color(bg);
    this.scene.fog = new THREE.Fog([0x4f4e4a, 0x120605, 0x081619][plane], 24, 62);
    const sun = new THREE.DirectionalLight([0xe6dccb, 0xd86848, 0xc8d2e0][plane], [3.2, 1.8, 2.2][plane]);
    sun.position.set(-11, 13, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 50 });
    sun.shadow.bias = -0.0005;
    this.scene.add(sun, new THREE.HemisphereLight([0x9aa0a6, 0x8a4434, 0x5a9a94][plane], [0x3a3224, 0x1c1018, 0x2c2044][plane], [1.25, 1.4, 1.15][plane]));

    // ground around the field
    const groundCol = new THREE.Color(terr.color).multiplyScalar(plane === 1 ? 0.7 : 0.85);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48), new THREE.MeshStandardMaterial({ color: groundCol, roughness: 0.95 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.21;
    ground.receiveShadow = true;
    if (plane !== 2) this.scene.add(ground);

    // hex tiles
    const hexGeo = new THREE.CylinderGeometry(0.998, 1.0, 0.4, 6, 1);
    // The grid is pointy-top along z, which is how CylinderGeometry already lies.
    hexGeo.translate(0, -0.2, 0);
    const tileMat = new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true });
    this.tiles = new THREE.InstancedMesh(hexGeo, tileMat, grid.size);
    const m = new THREE.Matrix4();
    for (let i = 0; i < grid.size; i++) {
      const w = this.tileWorld(i);
      const t = b.tiles[i];
      const lift = t.kind === 'hazard' ? -0.08 : t.kind === 'water' ? -0.16 : t.kind === 'chasm' ? -0.75 : t.deco === 'ford' ? -0.1 : t.deco === 'trench' ? -0.07 : 0;
      m.makeTranslation(w.x, lift + (hash2(i, 3) - 0.5) * 0.04, w.z);
      // Out in the Aether a chasm is open void: no tile at all, only the sky below.
      if (t.kind === 'chasm' && plane === 2) m.makeScale(0.0001, 0.0001, 0.0001).setPosition(w.x, -5, w.z);
      this.tiles.setMatrixAt(i, m);
      // Battle hexes are seen up close with little scenery, so lift the map palette a touch.
      const base = new THREE.Color(terr.color).lerp(new THREE.Color(terr.color2), hash2(i, 9)).multiplyScalar(plane === 1 ? 1.55 : 1.4);
      if (t.kind === 'rough') base.multiplyScalar(0.85);
      if (t.kind === 'wall' || t.kind === 'gate' || t.kind === 'tower' || t.deco === 'rubble') base.multiplyScalar(0.7);
      if (t.kind === 'hazard') base.setHex(0xff5a18);
      if (t.kind === 'water') base.setHex(plane === 1 ? 0x10181a : 0x22302c).lerp(new THREE.Color(plane === 1 ? 0x080e10 : 0x182422), hash2(i, 11));
      // Rivers and pools on dry land run clearer than the coal-dark sea.
      if (t.kind === 'water' && (b.layout === 'river' || b.layout === 'pools')) base.setHex(plane === 1 ? 0x1a3036 : 0x325a62).lerp(new THREE.Color(plane === 1 ? 0x10222a : 0x24464e), hash2(i, 11));
      if (t.deco === 'shoal') base.setHex(plane === 1 ? 0x2a3a36 : 0x4a6a5e).lerp(new THREE.Color(0x3a5048), hash2(i, 12) * 0.5);
      if (t.deco === 'fog') base.lerp(new THREE.Color(0x8a9496), 0.35);
      if (t.kind === 'chasm') base.setHex(plane === 1 ? 0x060504 : 0x0c0a09);
      if (t.deco === 'ford') base.setHex(plane === 1 ? 0x2a3a36 : 0x4a6a5e).lerp(new THREE.Color(0x6a7a6a), hash2(i, 14) * 0.4);
      if (t.deco === 'bridge') base.setHex(0x6a4a2a).lerp(new THREE.Color(0x4a3220), hash2(i, 13) * 0.5);
      if (t.deco === 'trench') base.multiplyScalar(0.55);
      this.tileBase.push(base);
      this.tiles.setColorAt(i, base);
    }
    this.tiles.receiveShadow = true;
    // Fog banks lie over the water in soft, low layers.
    const fogMat = new THREE.MeshBasicMaterial({ color: plane === 1 ? 0x8a9a98 : 0xd0d6d6, transparent: true, opacity: 0.2, depthWrite: false });
    for (let i = 0; i < grid.size; i++) {
      if (b.tiles[i].deco !== 'fog') continue;
      const w = this.tileWorld(i);
      for (let k = 0; k < 3; k++) {
        const disc = new THREE.Mesh(new THREE.CircleGeometry(0.85 + hash2(i, k, 41) * 0.5, 18), fogMat);
        disc.rotation.x = -Math.PI / 2;
        disc.position.set(w.x + (hash2(i, k, 42) - 0.5) * 0.6, 0.12 + k * 0.22, w.z + (hash2(i, k, 43) - 0.5) * 0.6);
        this.scene.add(disc);
      }
    }
    this.scene.add(this.tiles);
    const hazard = b.tiles.some((t) => t.kind === 'hazard');
    tileMat.emissive = new THREE.Color(hazard ? 0xffffff : 0);
    // Trampled, muddy ground rather than clean board tiles.
    const mudCol = [0x2e261c, 0x140e0c, 0x2a2a34][plane];
    // Photographic ground on the tile tops, weighted by the battlefield's terrain.
    const gt = groundTextures();
    const [veg, rock] = SURFACE[b.terrain];
    const photo = engine.quality === 'low' ? 0 : 1;
    tileMat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, {
        tGroundC: { value: gt.ground.color }, tGroundN: { value: gt.ground.normal },
        tDirtC: { value: gt.dirt.color }, tDirtN: { value: gt.dirt.normal },
        tRockC: { value: gt.rock.color }, tRockN: { value: gt.rock.normal },
        mGround: { value: gt.ground.mean }, mDirt: { value: gt.dirt.mean }, mRock: { value: gt.rock.mean },
      });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTileP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTileP = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vTileP;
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
  float mudM = smoothstep(0.5, 0.8, n1 * 0.7 + n2 * 0.4) * step(vTileP.y, 0.05) * ${plane === 2 ? '0.2' : '0.7'};
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${new THREE.Color(mudCol).toArray().map((x) => x.toFixed(3)).join(', ')}) * (0.8 + 0.4 * n3), mudM);
  float side = step(vTileP.y, -0.06);
  diffuseColor.rgb *= 1.0 - 0.35 * side;
  gW = vec3(0.0);
  if (${photo.toFixed(1)} > 0.5 && side < 0.5) {
    gUv = vec2(vTileP.x, -vTileP.z) * 0.21;
    float rockW = ${rock.toFixed(2)};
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
          hazard ? '#include <emissivemap_fragment>\ntotalEmissiveRadiance = vec3(0.0); if (vColor.r > 0.9 && vColor.g < 0.5) totalEmissiveRadiance = vColor.rgb * 1.4;' : '#include <emissivemap_fragment>',
        );
    };
    tileMat.customProgramCacheKey = () => `battle-tile-${plane}-${hazard}-${b.terrain}-${photo}`;

    // obstacles
    this.buildObstacles();
    this.buildFeatures();
    this.buildForts();
    // scenery ring
    this.buildScenery(plane);
    this.scene.add(this.markers, this.glowFx.points, this.smokeFx.points, this.boomLight);

    this.selRing = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.05, 6, 32), mat(0xf6dc9c, { emissive: 0xf6dc9c, ei: 1.6 }));
    this.selRing.rotation.x = Math.PI / 2;
    this.selRing.visible = false;
    this.scene.add(this.selRing);

    for (const u of b.units) this.addUnit(u);
    this.unhook = engine.onFrame((dt) => this.frame(dt));
  }

  look(): SceneLook {
    return { ...LOOK[this.b.plane], grade: WORLD_LOOKS[this.b.plane].grade };
  }

  tileWorld(i: number): THREE.Vector3 {
    const c = grid.center(i);
    return new THREE.Vector3(c.x - this.center.x, 0, c.z - this.center.z);
  }

  private buildObstacles() {
    const b = this.b;
    const pick = (deco: string): (() => THREE.BufferGeometry) | null => {
      switch (deco) {
        case 'trees': return b.plane === 2 ? PropGeo.coral : PropGeo.pine;
        case 'rocks': return PropGeo.boulder;
        case 'crystals': return PropGeo.crystal;
        case 'fungi': return PropGeo.mushroom;
        case 'spires': return PropGeo.monolith;
        case 'reeds': return PropGeo.reed;
        case 'dunes': return PropGeo.rock;
        default: return null;
      }
    };
    const glowy = new Set(['crystals', 'fungi']);
    for (let i = 0; i < b.tiles.length; i++) {
      const t = b.tiles[i];
      if (t.kind === 'open' || t.kind === 'hazard') continue;
      const g = pick(t.deco);
      if (!g) continue;
      const n = t.kind === 'block' ? 3 : 2;
      for (let k = 0; k < n; k++) {
        const color = t.deco === 'crystals' ? 0x80d0ff : t.deco === 'fungi' ? [0xb070ff, 0x60d0ff, 0xff70c0][k % 3] : t.deco === 'trees' && b.plane === 2 ? 0x4affc8 : t.deco === 'spires' ? 0x3a3a46 : 0xffffff;
        const material = glowy.has(t.deco) || (t.deco === 'trees' && b.plane === 2)
          ? mat(color, { emissive: color, ei: 0.6, rough: 0.4 })
          : new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, color: t.deco === 'rocks' ? [0x8a857c, 0x4a3a34, 0x4a4a58][b.plane] : t.deco === 'spires' ? 0x3a3a46 : 0xffffff });
        const mesh = new THREE.Mesh(g(), material);
        const w = this.tileWorld(i);
        const ang = hash2(i, k) * Math.PI * 2;
        const r = k === 0 ? 0.1 : 0.45;
        const s = (t.kind === 'block' ? 2.0 : 1.4) * (0.8 + hash2(i, k, 5) * 0.4);
        mesh.position.set(w.x + Math.cos(ang) * r, 0, w.z + Math.sin(ang) * r);
        mesh.scale.setScalar(t.deco === 'rocks' && k === 0 ? s * 1.3 : s);
        mesh.rotation.y = hash2(i, k, 7) * 6;
        mesh.castShadow = true;
        this.scene.add(mesh);
      }
    }
  }

  /** Houses, hedges, trenches, pillars, ruined walls and bridges of the battlefield's layout. */
  private buildFeatures() {
    const b = this.b;
    const flat = (c: number, o: { rough?: number; metal?: number } = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: o.rough ?? 0.85, metalness: o.metal ?? 0, flatShading: true });
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      return mesh;
    };
    const wall = flat(0xb8a888);
    const roof = flat(0x5a3a2a);
    const stone = flat([0x8a847a, 0x5a5048, 0x4a4a58][b.plane]);
    const green = flat(0x34502a, { rough: 1 });
    const sand = flat(0xa89878, { rough: 1 });
    const wood = flat(0x5a3e24);
    for (let i = 0; i < b.tiles.length; i++) {
      const t = b.tiles[i];
      const w = this.tileWorld(i);
      const h = (k: number) => hash2(i, k, 77);
      switch (t.deco) {
        case 'house': {
          const ry = Math.floor(h(1) * 4) * (Math.PI / 2) + 0.2;
          add(new THREE.BoxGeometry(1.15, 0.75, 0.95), wall, w.x, 0.375, w.z, ry);
          add(new THREE.CylinderGeometry(0, 0.82, 1.0, 3).rotateZ(Math.PI / 2).scale(1, 0.55, 1), roof, w.x, 0.95, w.z, ry + Math.PI / 2);
          add(new THREE.BoxGeometry(0.15, 0.35, 0.15), wall, w.x + 0.3, 1.05, w.z, ry);
          break;
        }
        case 'hedge':
          for (let k = 0; k < 3; k++) add(new THREE.BoxGeometry(0.55, 0.32, 0.28), green, w.x + (k - 1) * 0.45, 0.16, w.z + (h(k) - 0.5) * 0.3, h(k + 5) * 0.6 - 0.3);
          break;
        case 'trench':
          for (const z of [-0.55, 0.55]) for (let k = 0; k < 3; k++) add(new THREE.BoxGeometry(0.34, 0.12, 0.2), sand, w.x + (k - 1) * 0.36, 0.02, w.z + z, (h(k + 9) - 0.5) * 0.4);
          break;
        case 'pillar':
          if (b.plane === 1) add(new THREE.ConeGeometry(0.5, 2.6, 7), stone, w.x, 1.3, w.z, h(2) * 6);
          else {
            add(new THREE.CylinderGeometry(0.32, 0.38, 2.2, 10), stone, w.x, 1.1, w.z);
            add(new THREE.BoxGeometry(0.85, 0.18, 0.85), stone, w.x, 2.25, w.z, h(2));
          }
          break;
        case 'ruin':
          add(new THREE.BoxGeometry(1.2, 0.5 + h(3) * 0.6, 0.28), stone, w.x, 0.4, w.z, h(4) * 3, 0, (h(5) - 0.5) * 0.25);
          add(new THREE.BoxGeometry(0.5, 0.35, 0.4), stone, w.x + 0.35, 0.17, w.z + 0.35, h(6) * 3);
          break;
        case 'bridge':
          for (const z of [-0.62, 0.62]) {
            add(new THREE.BoxGeometry(1.8, 0.08, 0.07), wood, w.x, 0.28, w.z + z);
            for (const x of [-0.7, 0, 0.7]) add(new THREE.BoxGeometry(0.08, 0.3, 0.08), wood, w.x + x, 0.14, w.z + z);
          }
          break;
      }
    }
  }

  /** The city's walls, gate and towers (and rubble where the siege already brought them down). */
  private buildForts() {
    const b = this.b;
    const w = b.walls;
    if (!w) return;
    const outward = new THREE.Vector3(-1, 0, 0);
    const color = b.sides[1].color;
    for (let r = 0; r < BF_H; r++) {
      const i = grid.index(w.col, r);
      const t = b.tiles[i];
      const c = this.tileWorld(i);
      if (t.deco === 'rubble') {
        this.scene.add(buildRubble(w.level, c, i));
        continue;
      }
      if (!isFortification(t)) continue;
      const ends: THREE.Vector3[] = [];
      for (const rr of [r - 1, r + 1]) {
        if (rr < 0 || rr >= BF_H) continue;
        ends.push(c.clone().add(this.tileWorld(grid.index(w.col, rr))).multiplyScalar(0.5));
      }
      // The ends of the line run on to the edge of the field.
      if (r === 0) ends.push(c.clone().add(new THREE.Vector3(0, 0, -0.9)));
      if (r === BF_H - 1) ends.push(c.clone().add(new THREE.Vector3(0, 0, 0.9)));
      const group = buildFortification(t.kind as FortKind, w.level, c, ends, outward, color);
      this.scene.add(group);
      const bar = document.createElement('div');
      bar.className = 'hpbar fort';
      const fill = document.createElement('i');
      fill.style.background = '#b8b0a0';
      bar.appendChild(fill);
      this.labels.appendChild(bar);
      const top = (group.userData.top as THREE.Vector3 | undefined) ?? c.clone().setY(t.kind === 'gate' ? 1.4 : 1.2);
      this.forts.set(i, { group, bar, fill, top });
      this.damageLook(i);
    }
  }

  /** Battered walls lean and darken; at 0 they collapse into rubble. */
  private damageLook(pos: number) {
    const f = this.forts.get(pos);
    const t = this.b.tiles[pos];
    if (!f || !t.maxHp) return;
    const k = Math.max(0, (t.hp ?? 0) / t.maxHp);
    f.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.scale.y = 0.82 + 0.18 * k;
    });
  }

  private async collapse(pos: number) {
    const f = this.forts.get(pos);
    if (!f) return;
    this.forts.delete(pos);
    f.bar.remove();
    const at = this.tileWorld(pos);
    this.explode(at.clone().setY(0.5), true);
    this.dust(at, 14, 0x8a8478);
    this.smokeFx.emit({ pos: at.clone().setY(0.6), count: 18, spread: 0.5, vel: new THREE.Vector3(0, 0.5, 0), velSpread: 0.6, life: [1.6, 3], size: [0.4, 1.4], color: 0x7a7468, color2: 0xa8a294, alpha: 0.6, drag: 1.4 });
    audio.fall(this.pan(at), true);
    const y0 = f.group.position.y;
    await this.tween(0.7, (k) => {
      f.group.position.y = y0 - k * k * 1.5;
      f.group.rotation.z = k * 0.12;
    });
    this.scene.remove(f.group);
    this.scene.add(buildRubble(this.b.walls?.level ?? 2, at, pos));
  }

  private buildScenery(plane: PlaneId) {
    const geo = plane === 0 ? PropGeo.pine() : plane === 1 ? PropGeo.stalagmite() : PropGeo.monolith();
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, color: plane === 2 ? 0x34343e : 0xffffff });
    const count = 70;
    const inst = new THREE.InstancedMesh(geo, material, count);
    const m = new THREE.Matrix4();
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + hash2(i, 1) * 0.2;
      const r = 15 + hash2(i, 2) * 10;
      const s = 2 + hash2(i, 3) * 3;
      m.compose(new THREE.Vector3(Math.cos(a) * r, -0.2, Math.sin(a) * r * 0.8), new THREE.Quaternion(), new THREE.Vector3(s, s * (plane === 1 ? 2.5 : 1.2), s));
      inst.setMatrixAt(i, m);
    }
    inst.castShadow = false;
    this.scene.add(inst);
    if (plane === 2) {
      const under = new THREE.Mesh(PropGeo.underside().scale(11, 7, 8), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true }));
      under.position.y = -0.25;
      this.scene.add(under);
    }
  }

  private addUnit(u: BUnit) {
    const owner = this.b.sides[u.side].color;
    const race = undefined;
    const root = new THREE.Group();
    const fig = unitFigure(u.def, owner, race);
    fig.scale.multiplyScalar(FIG_SCALE);
    const base = fig.userData.naval ? wakeRing(owner, 0.75) : baseDisc(owner, 0.5);
    root.add(base, fig);
    root.position.copy(this.tileWorld(u.pos));
    if (fig.userData.naval) root.position.y = -0.12;
    root.rotation.y = u.side === 0 ? Math.PI / 2 : -Math.PI / 2;
    this.scene.add(root);
    const hp = document.createElement('div');
    hp.className = 'hpbar';
    const fill = document.createElement('i');
    fill.style.background = u.side === 0 ? '#e6c27a' : '#ef6b56';
    hp.appendChild(fill);
    this.labels.appendChild(hp);
    const badges = document.createElement('div');
    badges.className = 'status-badges';
    this.labels.appendChild(badges);
    this.units.set(u.uid, { root, fig, anim: new FigureAnimator(fig), hp, hpFill: fill, dead: !u.alive, turnTok: 0, badges, badgeKey: '' });
    if (!u.alive) root.visible = false;
  }

  setAscendantRace(uid: number, race: Parameters<typeof unitFigure>[2]) {
    const o = this.units.get(uid);
    if (!o) return;
    const u = this.b.units.find((x) => x.uid === uid)!;
    o.root.remove(o.fig);
    const fig = unitFigure(u.def, this.b.sides[u.side].color, race);
    fig.scale.multiplyScalar(FIG_SCALE);
    o.root.add(fig);
    o.fig = fig;
    o.anim = new FigureAnimator(fig);
  }

  /** Tile tint overlay. */
  highlight(opts: { reach?: Iterable<number>; attack?: Iterable<number>; spell?: Iterable<number>; hover?: number; selected?: number | null }) {
    const tint = new THREE.Color();
    const reach = new Set(opts.reach ?? []);
    const attack = new Set(opts.attack ?? []);
    const spell = new Set(opts.spell ?? []);
    for (let i = 0; i < grid.size; i++) {
      tint.copy(this.tileBase[i]);
      if (reach.has(i)) tint.lerp(REACH, 0.32);
      if (attack.has(i)) tint.lerp(ATTACK, 0.55);
      if (spell.has(i)) tint.lerp(SPELL, 0.5);
      if (opts.hover === i) tint.lerp(HOVER, 0.25);
      this.tiles.setColorAt(i, tint);
    }
    this.tiles.instanceColor!.needsUpdate = true;
    // A unit taken in hand comes to the ready.
    if (opts.selected != null && opts.selected !== this.lastSelected) {
      const o = this.units.get(opts.selected);
      if (o && !o.dead && !this.busy()) o.anim.play('ready', 0.6);
    }
    this.lastSelected = opts.selected ?? null;
    if (opts.selected != null) {
      const u = this.b.units.find((x) => x.uid === opts.selected);
      if (u && u.alive) {
        this.selRing.visible = true;
        this.selRing.position.copy(this.tileWorld(u.pos)).setY(0.06);
      } else this.selRing.visible = false;
    } else this.selRing.visible = false;
  }

  pickTile(clientX: number, clientY: number): number {
    const p = this.engine.pickGround(clientX, clientY, () => 0);
    if (!p) return -1;
    return grid.fromWorld(p.x + this.center.x, p.z + this.center.z);
  }

  // ───────────────────────── animation ─────────────────────────

  /** Dev/test switch: skip animation timing entirely. */
  static instant = false;
  /** How quickly battles play (Settings: 1 steady, 1.4 brisk, 2 swift). */
  static speed = battlePace();

  private tween(dur: number, fn: (k: number) => void, ease: (k: number) => number = linear): Promise<void> {
    if (BattleView.instant) {
      fn(1);
      return Promise.resolve();
    }
    return new Promise((done) => this.tweens.push({ t: 0, dur, fn, done, ease }));
  }

  /** A blow lands: the target is knocked back along `dir` and squashed, then springs up again. */
  private recoil(uid: number, dir: THREE.Vector3, power = 1) {
    const o = this.units.get(uid);
    if (!o || o.dead) return;
    o.anim.hit(power);
    const base = o.root.position.clone();
    const push = dir.clone().setY(0).normalize().multiplyScalar(0.16 * power);
    const s0 = o.root.scale.clone();
    void this.tween(0.22, (k) => {
      if (o.dead) return;
      const kick = Math.sin(Math.min(1, k * 1.6) * Math.PI) * (1 - k * 0.4);
      o.root.position.set(base.x + push.x * kick, o.root.position.y, base.z + push.z * kick);
      const sq = 1 - 0.14 * power * Math.sin(k * Math.PI) * (1 - k);
      o.root.scale.set(s0.x * (2 - sq), s0.y * sq, s0.z * (2 - sq));
    }).then(() => {
      if (o.dead) return;
      o.root.position.set(base.x, o.root.position.y, base.z);
      o.root.scale.copy(s0);
    });
  }

  /** A beat of stillness on impact, so a hit registers. */
  private hitStop(dmg: number | undefined): Promise<void> {
    return dmg ? this.wait(Math.min(0.09, 0.035 + dmg * 0.008)) : Promise.resolve();
  }

  private floatText(pos: THREE.Vector3, text: string, cls = '', color?: string) {
    const p = this.engine.project(pos);
    const el = document.createElement('div');
    // Heavy blows print large.
    const n = /^-(\d+)$/.exec(text);
    if (n && Number(n[1]) >= 6) cls += ' heavy';
    el.className = `float-num ${cls}`;
    el.textContent = text;
    if (color) el.style.color = color;
    el.style.left = `${p.x}px`;
    el.style.top = `${p.y}px`;
    this.labels.appendChild(el);
    setTimeout(() => el.remove(), 1200);
  }

  private unitPos(uid: number): THREE.Vector3 {
    const o = this.units.get(uid);
    return o ? o.root.position.clone() : new THREE.Vector3();
  }

  private flash(uid: number, color: number) {
    const o = this.units.get(uid);
    if (!o) return;
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 8), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.copy(o.root.position).setY(0.6);
    this.scene.add(glow);
    void this.tween(0.35, (k) => {
      glow.scale.setScalar(1 + k * 0.8);
      (glow.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - k);
    }).then(() => this.scene.remove(glow));
  }

  // ───────────────────────── effects ─────────────────────────

  /** Stereo position of a point on screen, -1 (left) … 1 (right). */
  private pan(at: THREE.Vector3): number {
    const p = this.engine.project(at);
    return (p.x / Math.max(1, window.innerWidth)) * 2 - 1;
  }

  private archOf(uid: number): string {
    const u = this.b.units.find((x) => x.uid === uid);
    return u ? unitDef(u.def).model.arch : '';
  }

  private weaponOf(uid: number): string {
    const u = this.b.units.find((x) => x.uid === uid);
    return u ? unitDef(u.def).model.weapon ?? 'none' : 'none';
  }

  private dust(at: THREE.Vector3, n = 4, color = 0x9a8a70) {
    const wet = this.isWater(at);
    this.smokeFx.emit({ pos: at.clone().setY(at.y + 0.05), count: n, spread: 0.18, velSpread: 0.5, upBias: 0.4, vel: new THREE.Vector3(0, 0.25, 0), life: [0.5, 0.9], size: [0.18, 0.5], color: wet ? 0xdfeaf0 : color, alpha: wet ? 0.7 : 0.45, drag: 3 });
  }

  private isWater(at: THREE.Vector3): boolean {
    const t = grid.fromWorld(at.x + this.center.x, at.z + this.center.z);
    return t >= 0 && this.b.tiles[t]?.kind === 'water';
  }

  private muzzle(from: THREE.Vector3, to: THREE.Vector3, heavy: boolean) {
    const dir = to.clone().sub(from).setY(0).normalize();
    const at = from.clone().addScaledVector(dir, 0.3);
    this.glowFx.emit({ pos: at, count: heavy ? 12 : 6, spread: 0.04, vel: dir.clone().multiplyScalar(heavy ? 2.5 : 1.6), velSpread: 0.8, life: [0.1, 0.2], size: [heavy ? 0.8 : 0.45, 0.1], color: 0xfff0b0, color2: 0xff7a20, intensity: 3.2 });
    this.flashLight(at, 0xffc070, heavy ? 18 : 8);
    this.smokeFx.emit({ pos: at, count: heavy ? 9 : 4, spread: 0.06, vel: dir.clone().multiplyScalar(0.6).setY(0.25), velSpread: 0.35, life: [1.2, 2.2], size: [0.16, heavy ? 0.9 : 0.55], color: 0xd8d4cc, color2: 0xa8a49c, alpha: 0.55, drag: 1.6 });
    if (heavy) this.engine.rig.shake(0.05);
  }

  private flashLight(at: THREE.Vector3, color: number, power: number) {
    this.boomLight.color.set(color);
    this.boomLight.position.copy(at).setY(at.y + 0.6);
    this.boomLight.intensity = Math.max(this.boomLight.intensity, power);
  }

  private explode(at: THREE.Vector3, big: boolean) {
    const s = big ? 1 : 0.65;
    this.flashLight(at, 0xffa040, big ? 40 : 22);
    this.glowFx.emit({ pos: at, count: 3, life: [0.12, 0.18], size: [1.6 * s, 2.2 * s], color: 0xfff4d0, intensity: 2.2 });
    this.glowFx.emit({ pos: at, count: Math.round(26 * s), spread: 0.15 * s, velSpread: 2.4 * s, upBias: 0.8, vel: new THREE.Vector3(0, 0.9, 0), life: [0.35, 0.65], size: [0.9 * s, 0.25], color: 0xfff2c0, color2: 0xff4a10, intensity: 3.2, drag: 4 });
    this.glowFx.emit({ pos: at, count: Math.round(14 * s), spread: 0.05, velSpread: 4 * s, upBias: 1, vel: new THREE.Vector3(0, 2, 0), life: [0.4, 0.8], size: [0.07, 0.03], color: 0xffd080, intensity: 3, gravity: -9, drag: 0.8 });
    this.smokeFx.emit({ pos: at, count: Math.round(14 * s), spread: 0.2 * s, velSpread: 0.9 * s, upBias: 0.6, vel: new THREE.Vector3(0, 0.7, 0), life: [1.4, 2.6], size: [0.35 * s, 1.3 * s], color: 0x3a3430, color2: 0x8a847c, alpha: 0.75, drag: 1.8 });
    this.smokeFx.emit({ pos: at, count: Math.round(10 * s), spread: 0.1, velSpread: 3 * s, upBias: 1, vel: new THREE.Vector3(0, 2.4, 0), life: [0.5, 0.9], size: [0.07, 0.05], color: 0x4a3a2a, alpha: 1, gravity: -9 });
    this.engine.rig.shake(big ? 0.2 : 0.09);
  }

  private sparks(at: THREE.Vector3, color = 0xfff0c0, n = 8) {
    this.glowFx.emit({ pos: at, count: n, spread: 0.05, velSpread: 2.4, upBias: 1, vel: new THREE.Vector3(0, 1.2, 0), life: [0.2, 0.4], size: [0.08, 0.02], color, intensity: 3, gravity: -7 });
  }

  private arcane(at: THREE.Vector3, color: number, n = 16) {
    this.glowFx.emit({ pos: at, count: n, spread: 0.3, velSpread: 1.0, vel: new THREE.Vector3(0, 1.0, 0), life: [0.6, 1.1], size: [0.26, 0.03], color, color2: 0xffffff, intensity: 2.6, drag: 1.5 });
    this.glowFx.emit({ pos: at, count: 2, life: [0.3, 0.4], size: [1.4, 2.2], color, intensity: 1.4 });
    this.flashLight(at, color, 14);
  }

  private async die(uid: number) {
    const o = this.units.get(uid);
    if (!o || o.dead) return;
    o.dead = true;
    o.turnTok++;
    const bu = this.b.units.find((x) => x.uid === uid);
    const arch = bu ? unitDef(bu.def).model.arch : null;
    const at = o.root.position.clone().setY(o.root.position.y + 0.3);
    const machine = !!arch && ['landship', 'airship', 'ship', 'submarine', 'artillery', 'gunteam', 'tripod', 'tower'].includes(arch);
    if (machine) this.explode(at, arch !== 'gunteam');
    else this.dust(o.root.position, 6, 0x6a6058);
    audio.fall(this.pan(at), machine);
    o.anim.die();
    const y0 = o.root.position.y;
    const side = Math.sign(Math.sin(uid * 12.9898)) || 1;
    // A rigged figure crumples first (knees going, the body folding), then goes over.
    const limp = o.anim.rigged && !machine;
    if (limp) await this.tween(0.2, () => {});
    await this.tween(0.32, (k) => {
      o.root.rotation.z = side * k * (machine ? 0.35 : limp ? 0.75 : 1.35);
      o.root.position.y = y0 - (machine ? k * 0.5 : k * k * 0.12);
    }, easeInQuad);
    if (!machine) this.dust(o.root.position, 4, 0x6a6058);
    await this.tween(0.35, (k) => {
      o.root.position.y = y0 - (machine ? 0.5 + k * 0.3 : 0.12 + k * 0.5);
    }, easeInQuad);
    o.root.visible = false;
    o.hp.style.display = 'none';
    o.badges.style.display = 'none';
  }

  async playFx(list: BattleFx[], fast = false): Promise<void> {
    const sp = (fast ? 0.5 : 1) / BattleView.speed;
    for (const fx of list) {
      switch (fx.t) {
        case 'move': {
          const o = this.units.get(fx.uid);
          if (!o) break;
          // One glide along the whole path: quick off the mark, easing into place, striding (or
          // trotting, galloping, scuttling) all the way, a footfall per hex.
          const pts = [o.root.position.clone(), ...fx.path.map((t) => this.tileWorld(t))];
          const flying = !!o.fig.userData.flying;
          const naval = !!o.fig.userData.naval;
          const heavyFoot = ['cavalry', 'beast', 'drake', 'sauropod', 'theropod', 'jackal'].includes(this.archOf(fx.uid));
          const hop = flying ? 0.05 : o.anim.rigged ? 0.03 : 0.1;
          const n = pts.length - 1;
          let last = 0;
          const prev = o.root.position.clone();
          const tok = ++o.turnTok;
          o.anim.setMoving(true);
          await this.tween((0.07 + n * 0.12) * sp, (k) => {
            const x = k * n;
            const seg = Math.min(n - 1, Math.floor(x));
            const f = x - seg;
            const a = pts[seg];
            const c = pts[seg + 1];
            o.root.position.lerpVectors(a, c, f);
            o.root.position.y = naval ? -0.12 : Math.sin(f * Math.PI) * hop;
            if (o.turnTok === tok) o.root.rotation.y = Math.atan2(c.x - a.x, c.z - a.z);
            o.anim.advance(Math.hypot(o.root.position.x - prev.x, o.root.position.z - prev.z), this.frameDt);
            prev.copy(o.root.position);
            // Each hex reached: a puff of dust and a footfall.
            const reached = Math.floor(x + 1e-6);
            while (last < reached && last < n) {
              last++;
              if (!flying) this.dust(pts[last], naval ? 3 : 2);
              if (!flying && !naval) audio.steps(this.pan(pts[last]), heavyFoot, 1);
            }
          }, easeInOutSine);
          o.anim.setMoving(false);
          void this.faceFoe(fx.uid, sp);
          break;
        }
        case 'melee': {
          const a = this.units.get(fx.uid);
          const d = this.units.get(fx.target);
          if (!a || !d) break;
          const from = a.root.position.clone();
          const to = d.root.position.clone();
          const dir = to.clone().sub(from);
          a.turnTok++;
          a.root.rotation.y = Math.atan2(dir.x, dir.z);
          // The blow drawn back (weapon up, weight back)...
          await this.tween(0.16 * sp, (k) => {
            a.root.position.copy(from).addScaledVector(dir, -0.06 * k);
            a.anim.pose('melee', 0.42 * k);
          }, easeOutQuad);
          // ...and struck, landing on this frame.
          await this.tween(0.08 * sp, (k) => {
            a.root.position.copy(from).addScaledVector(dir, -0.06 + 0.46 * k);
            a.anim.pose('melee', 0.42 + (STRIKE - 0.42) * k);
          }, easeInCubic);
          this.flash(fx.target, 0xff5030);
          const big = ['cavalry', 'beast', 'drake', 'sauropod', 'theropod', 'golem', 'shoggoth', 'tripod', 'tower', 'landship'].includes(this.archOf(fx.uid));
          if (fx.dmg) this.recoil(fx.target, dir, big ? 1.4 : 1);
          if (fx.dmg && (big || fx.dmg >= 5)) this.engine.rig.shake(big ? 0.07 : 0.04);
          const hitAt = from.clone().addScaledVector(dir, 0.62).setY(0.55);
          if (fx.dmg) this.sparks(hitAt, 0xffe0a0, 9);
          const steel = ['sword', 'spear', 'axe', 'hammer', 'lance', 'rifle', 'cane'].includes(this.weaponOf(fx.uid));
          if (steel) audio.clash(this.pan(hitAt), this.weaponOf(fx.uid) === 'hammer' || this.weaponOf(fx.uid) === 'axe');
          else audio.thud(this.pan(hitAt));
          this.dust(to, 3);
          this.floatText(to.clone().setY(1.6), fx.dmg ? `-${fx.dmg}` : 'miss', fx.dmg ? '' : 'miss');
          if (fx.killed) void this.die(fx.target);
          // A killing blow or a crushing one draws the eye in.
          if (fx.killed) this.engine.rig.punch(to, 1);
          else if (fx.dmg && big && fx.dmg >= 5) this.engine.rig.punch(to, 0.5);
          await this.hitStop(fx.dmg);
          // Follow through and recover.
          await this.tween(0.16 * sp, (k) => {
            a.root.position.copy(from).addScaledVector(dir, 0.4 * (1 - k));
            a.anim.pose('melee', STRIKE + (1 - STRIKE) * k);
          }, easeOutCubic);
          a.anim.end();
          void this.faceFoe(fx.uid, sp);
          await this.wait(0.04 * sp);
          break;
        }
        case 'ranged': {
          if (fx.kind === 'torpedo') {
            // A torpedo runs just under the surface, trailing bubbles, and bursts against the hull.
            const from = this.unitPos(fx.uid).setY(0.02);
            const to = this.unitPos(fx.target).setY(0.02);
            const sub = this.units.get(fx.uid);
            sub?.anim.pose('shoot', RELEASE, 'torpedo');
            sub?.anim.finish(0.5 * sp);
            audio.thud(this.pan(from));
            const fish = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.45, 6), mat(0x2a2e30));
            fish.rotation.z = Math.PI / 2;
            fish.rotation.y = -Math.atan2(to.z - from.z, to.x - from.x);
            this.scene.add(fish);
            let trailT = 0;
            await this.tween((0.5 + from.distanceTo(to) * 0.06) * sp, (k) => {
              fish.position.lerpVectors(from, to, k);
              if (k - trailT > 0.05) {
                trailT = k;
                this.smokeFx.emit({ pos: fish.position.clone().setY(0.08), count: 2, spread: 0.06, life: [0.5, 0.9], size: [0.08, 0.22], color: 0xd8e8e8, alpha: 0.6, velSpread: 0.05 });
              }
            });
            this.scene.remove(fish);
            audio.explosion(this.pan(to), true);
            this.explode(to.clone().setY(0.25), true);
            this.smokeFx.emit({ pos: to.clone().setY(0.3), count: 14, spread: 0.3, vel: new THREE.Vector3(0, 2.2, 0), velSpread: 0.6, life: [0.6, 1.1], size: [0.2, 0.5], color: 0xe8f0f0, alpha: 0.8 });
            this.flash(fx.target, 0x6aa8ff);
            this.floatText(to.clone().setY(1.6), fx.dmg ? `-${fx.dmg}` : 'miss', fx.dmg ? '' : 'miss');
            if (fx.killed) void this.die(fx.target);
            await this.wait(0.1 * sp);
            break;
          }
          const from = this.unitPos(fx.uid).setY(0.9);
          const to = this.unitPos(fx.target).setY(0.8);
          const shooter = this.units.get(fx.uid);
          // Turn to bear and take aim (draw, level the piece, gather the spell); loose on the last frame.
          if (shooter) await this.aim(shooter, to, fx.kind, sp);
          const KIND_COLOR: Record<string, number> = { fire: 0xff7a2a, magic: 0xc9a4ff, light: 0xffe8a0, lightning: 0xa8d8ff, vril: 0x4ff0d0, eldritch: 0x6aff9a, bullet: 0xffd070, shell: 0x2a2a2a, grenade: 0x3a4030, stone: 0x8a8070, arrow: 0xf0e0b0 };
          const color = KIND_COLOR[fx.kind] ?? 0xf0e0b0;
          const glow = ['fire', 'magic', 'light', 'lightning', 'vril', 'eldritch', 'bullet'].includes(fx.kind);
          const gun = fx.kind === 'bullet' || fx.kind === 'shell' || fx.kind === 'grenade';
          const arcaneKind = ['magic', 'light', 'lightning', 'vril', 'eldritch', 'fire'].includes(fx.kind);
          if (gun) this.muzzle(from, to, fx.kind === 'shell');
          const pf = this.pan(from);
          if (fx.kind === 'shell') audio.cannon(pf, true);
          else if (fx.kind === 'grenade') audio.rifle(pf, 0.2);
          else if (fx.kind === 'bullet') {
            const arch = this.archOf(fx.uid);
            const w = this.weaponOf(fx.uid);
            if (arch === 'gunteam') audio.maxim(pf);
            else if (w === 'pistol') audio.rifle(pf, 0.1);
            else audio.volley(pf, 5);
          } else if (arcaneKind) audio.magic(fx.kind, pf);
          else audio.thud(pf);
          const proj = projectile(fx.kind, color, glow);
          this.scene.add(proj);
          const dist = from.distanceTo(to);
          const arc = fx.kind === 'bullet' || fx.kind === 'lightning' ? 0.02 : fx.kind === 'shell' ? 0.2 : fx.kind === 'arrow' ? 0.16 : 0.12;
          const along = (k: number, out: THREE.Vector3) => out.lerpVectors(from, to, k).setY(out.y + Math.sin(k * Math.PI) * dist * arc);
          const ahead = new THREE.Vector3();
          let trailT = 0;
          await this.tween((fx.kind === 'bullet' ? 0.1 + dist * 0.012 : 0.22 + dist * 0.03) * sp, (k) => {
            shooter?.anim.pose('shoot', RELEASE + 0.3 * k, fx.kind);
            along(k, proj.position);
            // Pointed along its flight (arrows nose over at the top of the arc); thrown things tumble.
            along(Math.min(1, k + 0.02), ahead).sub(proj.position);
            if (ahead.lengthSq() > 1e-10) proj.quaternion.setFromUnitVectors(Z_AXIS, ahead.normalize());
            if (fx.kind === 'grenade' || fx.kind === 'stone') proj.rotateX(k * 18);
            if (k - trailT > 0.06) {
              trailT = k;
              if (fx.kind === 'shell' || fx.kind === 'grenade') this.smokeFx.emit({ pos: proj.position, count: 1, life: [0.5, 0.9], size: [0.1, 0.35], color: 0xb0aca4, alpha: 0.5, velSpread: 0.1 });
              else if (arcaneKind) this.glowFx.emit({ pos: proj.position, count: 2, spread: 0.05, velSpread: 0.25, life: [0.2, 0.45], size: [0.16, 0.02], color, intensity: 2.4 });
              else if (fx.kind === 'bullet') this.glowFx.emit({ pos: proj.position, count: 1, life: [0.08, 0.12], size: [0.07, 0.02], color: 0xffd890, intensity: 2.5 });
            }
          });
          this.scene.remove(proj);
          const pt = this.pan(to);
          if (fx.kind === 'shell') audio.explosion(pt, true);
          else if (fx.kind === 'grenade') audio.explosion(pt, false);
          else if (arcaneKind) audio.magic(fx.kind, pt, true);
          if (fx.kind === 'shell') this.explode(to.clone().setY(0.3), true);
          else if (fx.kind === 'grenade') this.explode(to.clone().setY(0.3), false);
          else if (arcaneKind) this.arcane(to, color, fx.kind === 'fire' ? 20 : 14);
          else if (fx.kind === 'bullet' && fx.dmg) this.sparks(to, 0xffe8b0, 5);
          else this.dust(to, 3);
          if (fx.kind === 'fire') this.smokeFx.emit({ pos: to, count: 5, spread: 0.2, vel: new THREE.Vector3(0, 0.6, 0), velSpread: 0.2, life: [0.9, 1.5], size: [0.2, 0.6], color: 0x2a2420, alpha: 0.5 });
          this.flash(fx.target, color);
          if (fx.dmg) this.recoil(fx.target, to.clone().sub(from), fx.kind === 'shell' ? 1.3 : 0.8);
          this.floatText(to.clone().setY(1.6), fx.dmg ? `-${fx.dmg}` : 'miss', fx.dmg ? '' : 'miss');
          if (fx.killed) void this.die(fx.target);
          if (fx.killed) this.engine.rig.punch(to, 0.9);
          else if (fx.kind === 'shell' && fx.dmg) this.engine.rig.punch(to, 0.5);
          shooter?.anim.finish(0.22 * sp);
          void this.faceFoe(fx.uid, sp, 0.15 * sp);
          await this.hitStop(fx.dmg);
          await this.wait(0.06 * sp);
          break;
        }
        case 'breach': {
          const f = this.forts.get(fx.pos);
          const at = this.tileWorld(fx.pos);
          const hit = (f?.top ?? at.clone().setY(0.8)).clone();
          const a = this.units.get(fx.uid);
          if (!fx.ranged && a) {
            const from = a.root.position.clone();
            const dir = at.clone().sub(from);
            a.turnTok++;
            a.root.rotation.y = Math.atan2(dir.x, dir.z);
            await this.tween(0.14 * sp, (k) => {
              a.root.position.copy(from).addScaledVector(dir, 0.3 * k);
              a.anim.pose('melee', STRIKE * k);
            }, easeInQuad);
            const heavy = ['hammer', 'axe'].includes(this.weaponOf(fx.uid)) || this.archOf(fx.uid) !== 'infantry';
            audio.thud(this.pan(hit));
            if (heavy) audio.clash(this.pan(hit), true);
            this.sparks(hit.clone().setY(0.7), 0xd8d0c0, 7);
            this.dust(at, 5, 0x8a8478);
            await this.tween(0.16 * sp, (k) => {
              a.root.position.copy(from).addScaledVector(dir, 0.3 * (1 - k));
              a.anim.pose('melee', STRIKE + (1 - STRIKE) * k);
            });
            a.anim.end();
            void this.faceFoe(fx.uid, sp);
          } else if (a) {
            const from = this.unitPos(fx.uid).setY(0.9);
            const kind = fx.kind ?? 'shell';
            await this.aim(a, hit, kind, sp);
            a.anim.finish(0.4 * sp);
            this.muzzle(from, hit, kind === 'shell');
            audio.cannon(this.pan(from), kind === 'shell');
            const proj = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), mat(0x2a2a2a));
            this.scene.add(proj);
            const dist = from.distanceTo(hit);
            await this.tween((0.22 + dist * 0.03) * sp, (k) => {
              proj.position.lerpVectors(from, hit, k);
              proj.position.y += Math.sin(k * Math.PI) * dist * 0.2;
            });
            this.scene.remove(proj);
            audio.explosion(this.pan(hit), kind === 'shell');
            this.explode(hit, kind === 'shell');
          }
          this.floatText(hit.clone().setY(hit.y + 0.6), fx.dmg ? `-${fx.dmg}` : 'glances off', fx.dmg ? '' : 'miss');
          this.damageLook(fx.pos);
          if (fx.destroyed) await this.collapse(fx.pos);
          await this.wait(0.1 * sp);
          break;
        }
        case 'ability': {
          const at = this.unitPos(fx.uid);
          // Rallying cries are cheered, devices worked; shots and blows animate with their own effects.
          const gesture: ActKind | null = fx.ability === 'rally' || fx.ability === 'terror' ? 'cheer' : fx.ability === 'web' || fx.ability === 'smoke' || fx.ability === 'searchlight' ? 'cast' : null;
          if (gesture) this.units.get(fx.uid)?.anim.play(gesture, (gesture === 'cheer' ? 0.9 : 0.6) * sp);
          this.floatText(at.clone().setY(2.0), ACTIVE_INFO[fx.ability].name, 'ability');
          this.glowFx.emit({ pos: at.clone().setY(0.15), count: 18, spread: 0.45, vel: new THREE.Vector3(0, 0.8, 0), velSpread: 0.25, life: [0.4, 0.8], size: [0.12, 0.02], color: 0xffd890, intensity: 2.2 });
          if (fx.ability === 'rally') audio.bell(0, 0.4);
          await this.wait(0.3 * sp);
          break;
        }
        case 'status': {
          const info = STATUS_INFO[fx.status];
          const at = this.unitPos(fx.uid);
          if (fx.dmg != null) {
            if (fx.status === 'burning') this.smokeFx.emit({ pos: at.clone().setY(0.6), count: 6, spread: 0.25, vel: new THREE.Vector3(0, 0.7, 0), velSpread: 0.2, life: [0.8, 1.4], size: [0.2, 0.6], color: 0x2a2420, alpha: 0.5 });
            if (fx.status === 'burning') this.glowFx.emit({ pos: at.clone().setY(0.5), count: 10, spread: 0.25, vel: new THREE.Vector3(0, 0.9, 0), velSpread: 0.3, life: [0.3, 0.6], size: [0.25, 0.05], color: 0xffa040, color2: 0xff4010, intensity: 2.6 });
            this.floatText(at.clone().setY(1.6), `-${fx.dmg}`, '', info.color);
            this.flash(fx.uid, fx.status === 'burning' ? 0xff7a2a : 0x7fb04a);
            if (fx.dmg) this.units.get(fx.uid)?.anim.hit(0.5);
            if (fx.killed) void this.die(fx.uid);
            await this.wait(0.25 * sp);
          } else if (fx.gained) {
            this.floatText(at.clone().setY(1.9), info.name, 'status', info.color);
          }
          break;
        }
        case 'tower': {
          const f = this.forts.get(fx.pos);
          const from = (f?.top ?? this.tileWorld(fx.pos).setY(1.6)).clone();
          const to = this.unitPos(fx.target).setY(0.8);
          this.muzzle(from, to, false);
          audio.volley(this.pan(from), 4);
          const proj = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffd070 }));
          this.scene.add(proj);
          await this.tween((0.1 + from.distanceTo(to) * 0.012) * sp, (k) => proj.position.lerpVectors(from, to, k));
          this.scene.remove(proj);
          if (fx.dmg) this.sparks(to, 0xffe8b0, 5);
          if (fx.dmg) this.units.get(fx.target)?.anim.hit(0.7);
          this.flash(fx.target, 0xffd070);
          this.floatText(to.clone().setY(1.6), fx.dmg ? `-${fx.dmg}` : 'miss', fx.dmg ? '' : 'miss');
          if (fx.killed) void this.die(fx.target);
          await this.wait(0.1 * sp);
          break;
        }
        case 'spell': {
          const s = SPELLS[fx.spell];
          const color = THREAD_INFO[s.thread].color;
          audio.magic(s.thread, fx.caster != null ? this.pan(this.unitPos(fx.caster)) : 0);
          const caster = fx.caster != null ? this.units.get(fx.caster) : undefined;
          if (fx.caster != null) {
            this.flash(fx.caster, color);
            this.glowFx.emit({ pos: this.unitPos(fx.caster).setY(0.2), count: 24, spread: 0.45, vel: new THREE.Vector3(0, 1.4, 0), velSpread: 0.3, life: [0.5, 0.9], size: [0.14, 0.02], color, intensity: 2.5 });
          }
          // The caster gathers the working (arms up, head back) and looses it.
          if (caster) await this.tween(0.18 * sp, (k) => caster.anim.pose('cast', RELEASE * k), easeOutQuad);
          else await this.wait(0.15 * sp);
          caster?.anim.pose('cast', RELEASE + 0.02);
          caster?.anim.finish(0.4 * sp);
          if (s.combat?.type === 'damage' && fx.hits.length > 2) this.engine.rig.shake(0.1);
          for (const hit of fx.hits) {
            this.flash(hit.uid, color);
            this.arcane(this.unitPos(hit.uid).setY(0.5), color, hit.dmg ? 18 : 10);
            const pos = this.unitPos(hit.uid).setY(1.7);
            if (hit.dmg != null) this.floatText(pos, hit.dmg ? `-${hit.dmg}` : 'resisted', hit.dmg ? '' : 'miss');
            if (hit.dmg) this.units.get(hit.uid)?.anim.hit(0.8);
            else if (hit.heal != null) this.floatText(pos, `+${hit.heal}`, 'heal');
            else this.floatText(pos, s.name, 'heal');
            if (hit.killed) void this.die(hit.uid);
          }
          await this.wait(0.35 * sp);
          break;
        }
        case 'heal':
        case 'regen': {
          const target = fx.t === 'heal' ? fx.target : fx.uid;
          this.flash(target, 0x8aff7a);
          audio.heal(this.pan(this.unitPos(target)));
          this.glowFx.emit({ pos: this.unitPos(target).setY(0.1), count: 10, spread: 0.3, vel: new THREE.Vector3(0, 1, 0), velSpread: 0.2, life: [0.6, 1.0], size: [0.1, 0.02], color: 0x8aff7a, intensity: 2 });
          this.floatText(this.unitPos(target).setY(1.6), `+${fx.amount}`, 'heal');
          if (fx.t === 'heal') await this.wait(0.25 * sp);
          break;
        }
        case 'defend':
          this.flash(fx.uid, 0x8ab8ff);
          this.units.get(fx.uid)?.anim.play('brace', 0.7 * sp);
          break;
        default:
          break;
      }
    }
  }

  /** Turn to bear on a point and take aim, posed up to the moment of release. */
  private aim(o: UnitObj, at: THREE.Vector3, kind: string, sp: number): Promise<void> {
    if (!o.anim.rigged) {
      o.anim.pose('shoot', RELEASE, kind);
      return Promise.resolve();
    }
    const dir = at.clone().sub(o.root.position);
    const r0 = o.root.rotation.y;
    const d = angleTo(r0, Math.atan2(dir.x, dir.z));
    const tok = ++o.turnTok;
    return this.tween(0.15 * sp, (k) => {
      if (o.turnTok === tok) o.root.rotation.y = r0 + d * k;
      o.anim.pose('shoot', RELEASE * k, kind);
    }, easeOutQuad);
  }

  /** Turn a unit back to face the enemy's side of the field (without holding up the battle). */
  private faceFoe(uid: number, sp: number, delay = 0): Promise<void> {
    const o = this.units.get(uid);
    const u = this.b.units.find((x) => x.uid === uid);
    if (!o || !u || o.dead) return Promise.resolve();
    const tok = ++o.turnTok;
    const face = u.side === 0 ? Math.PI / 2 : -Math.PI / 2;
    let r0 = 0;
    let d = 0;
    return this.tween(delay + 0.22 * sp, (k) => {
      if (o.turnTok !== tok || o.dead) return;
      const t = delay > 0 ? Math.max(0, (k * (delay + 0.22 * sp) - delay) / (0.22 * sp)) : k;
      if (t === 0) {
        r0 = o.root.rotation.y;
        d = angleTo(r0, face);
        return;
      }
      o.root.rotation.y = r0 + d * easeOutCubic(t);
    });
  }

  /** The winners cheer: weapons up, a hop, a roar. */
  celebrate(side: number) {
    for (const u of this.b.units) {
      if (!u.alive || u.side !== side) continue;
      const o = this.units.get(u.uid);
      if (o && !o.dead) o.anim.play('cheer', 1.3 + Math.random() * 0.4);
    }
  }

  private wait(s: number): Promise<void> {
    return this.tween(s, () => {});
  }

  busy(): boolean {
    return this.tweens.length > 0;
  }

  private frame(dt: number) {
    this.time += dt;
    this.frameDt = dt;
    for (const o of this.units.values()) if (o.root.visible) o.anim.update(dt);
    const h = this.engine.renderer.domElement.clientHeight || 800;
    this.glowFx.update(dt, h, this.engine.camera.fov);
    this.boomLight.intensity *= Math.exp(-dt * 9);
    this.smokeFx.update(dt, h, this.engine.camera.fov);
    for (const tw of [...this.tweens]) {
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.fn(tw.ease(k));
      if (k >= 1) {
        this.tweens.splice(this.tweens.indexOf(tw), 1);
        tw.done();
      }
    }
    this.selRing.rotation.z += dt;
    for (const [pos, f] of this.forts) {
      const t = this.b.tiles[pos];
      const p = this.engine.project(f.top.clone().setY(f.top.y + 0.55));
      f.bar.style.display = p.visible && t.maxHp ? '' : 'none';
      f.bar.style.left = `${p.x}px`;
      f.bar.style.top = `${p.y}px`;
      f.fill.style.width = `${Math.max(0, ((t.hp ?? 0) / (t.maxHp ?? 1)) * 100)}%`;
    }
    // HP bars
    for (const u of this.b.units) {
      const o = this.units.get(u.uid);
      if (!o) continue;
      if (!u.alive && !o.dead) void this.die(u.uid);
      if (o.dead) continue;
      const p = this.engine.project(o.root.position.clone().setY(1.25 + (o.fig.userData.flying ? 0.3 : 0)));
      o.hp.style.display = p.visible ? '' : 'none';
      o.hp.style.left = `${p.x}px`;
      o.hp.style.top = `${p.y}px`;
      o.hpFill.style.width = `${(u.hp / u.maxHp) * 100}%`;
      const key = Object.keys(u.status).join(',');
      if (key !== o.badgeKey) {
        o.badgeKey = key;
        o.badges.replaceChildren(...(Object.keys(u.status) as StatusId[]).map((st) => {
          const b = document.createElement('span');
          b.textContent = STATUS_INFO[st].badge;
          b.style.background = STATUS_INFO[st].color;
          b.title = STATUS_INFO[st].name;
          return b;
        }));
      }
      o.badges.style.display = p.visible && key ? '' : 'none';
      o.badges.style.left = `${p.x}px`;
      o.badges.style.top = `${p.y + 6}px`;
      if (o.fig.userData.flying) o.fig.position.y = 0.25 + Math.sin(this.time * 2 + u.uid) * 0.06;
    }
  }

  dispose() {
    this.unhook();
    this.glowFx.dispose();
    this.smokeFx.dispose();
    for (const o of this.units.values()) {
      o.hp.remove();
      o.badges.remove();
    }
    for (const f of this.forts.values()) f.bar.remove();
    this.labels.querySelectorAll('.float-num').forEach((e) => e.remove());
  }

  static readonly W = BF_W;
  static readonly H = BF_H;
}

// ───────────────────────── projectiles ─────────────────────────

const Z_AXIS = new THREE.Vector3(0, 0, 1);
const projGeo = new Map<string, THREE.BufferGeometry>();
const projMat = new Map<string, THREE.Material>();
function cached<T>(m: Map<string, T>, k: string, make: () => T): T {
  let v = m.get(k);
  if (!v) m.set(k, (v = make()));
  return v;
}

/** A shot in flight, modelled along +z (the battle view turns it to its flight). */
export function projectile(kind: string, color: number, glow: boolean): THREE.Object3D {
  const g = new THREE.Group();
  const lit = (c: number, k = 3) => cached(projMat, `glow${c}|${k}`, () => {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    return m;
  });
  switch (kind) {
    case 'arrow': {
      // Shaft, head and fletching.
      g.add(new THREE.Mesh(cached(projGeo, 'shaft', () => new THREE.CylinderGeometry(0.008, 0.008, 0.34, 4).rotateX(Math.PI / 2)), mat(0x6a4a2a)));
      const head = new THREE.Mesh(cached(projGeo, 'head', () => new THREE.ConeGeometry(0.018, 0.06, 4).rotateX(Math.PI / 2)), mat(0x8a8a90, { metal: 0.7 }));
      head.position.z = 0.19;
      g.add(head);
      for (const r of [0, Math.PI / 2]) {
        const f = new THREE.Mesh(cached(projGeo, 'fletch', () => new THREE.BoxGeometry(0.04, 0.002, 0.06)), mat(0xd8d0c0));
        f.position.z = -0.15;
        f.rotation.z = r;
        g.add(f);
      }
      break;
    }
    case 'bullet':
      // A tracer streak.
      g.add(new THREE.Mesh(cached(projGeo, 'tracer', () => new THREE.CylinderGeometry(0.012, 0.004, 0.42, 5).rotateX(Math.PI / 2)), lit(0xffd890, 3.5)));
      break;
    case 'shell':
      g.add(new THREE.Mesh(cached(projGeo, 'shell', () => new THREE.CapsuleGeometry(0.05, 0.08, 4, 8).rotateX(Math.PI / 2)), mat(0x2a2a2a, { metal: 0.6 })));
      break;
    case 'grenade':
      g.add(new THREE.Mesh(cached(projGeo, 'grenade', () => new THREE.CylinderGeometry(0.035, 0.035, 0.09, 8).rotateX(Math.PI / 2)), mat(0x3a4030, { metal: 0.3 })));
      g.add(new THREE.Mesh(cached(projGeo, 'handle', () => new THREE.CylinderGeometry(0.012, 0.012, 0.16, 5).rotateX(Math.PI / 2).translate(0, 0, -0.12)), mat(0x6a4a2a)));
      break;
    case 'stone':
      g.add(new THREE.Mesh(cached(projGeo, 'stone', () => new THREE.DodecahedronGeometry(0.06, 0)), mat(color)));
      break;
    default:
      if (glow) {
        // A bolt of light: a bright core and a long fading tail.
        g.add(new THREE.Mesh(cached(projGeo, 'core', () => new THREE.SphereGeometry(0.12, 10, 8)), lit(color, 3)));
        const tail = new THREE.Mesh(cached(projGeo, 'tail', () => new THREE.ConeGeometry(0.1, 0.5, 10, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.27)), lit(color, 1.6));
        g.add(tail);
      } else g.add(new THREE.Mesh(cached(projGeo, 'ball', () => new THREE.SphereGeometry(0.07, 8, 6)), mat(color)));
  }
  return g;
}

// ───────────────────────── easing ─────────────────────────

/** The shortest turn from one heading to another. */
function angleTo(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function linear(k: number): number {
  return k;
}
function easeInQuad(k: number): number {
  return k * k;
}
function easeOutQuad(k: number): number {
  return 1 - (1 - k) * (1 - k);
}
function easeInCubic(k: number): number {
  return k * k * k;
}
function easeOutCubic(k: number): number {
  return 1 - Math.pow(1 - k, 3);
}
function easeInOutSine(k: number): number {
  return -(Math.cos(Math.PI * k) - 1) / 2;
}

// ───────────────────────── pace ─────────────────────────

export const BATTLE_PACES = [
  { value: 1, label: 'Steady' },
  { value: 1.4, label: 'Brisk' },
  { value: 2, label: 'Swift' },
];

/** The battle pace chosen in Settings (brisk unless changed). */
export function battlePace(): number {
  try {
    const v = Number(localStorage.getItem('ages.battlePace'));
    return BATTLE_PACES.some((p) => p.value === v) ? v : 1.4;
  } catch {
    return 1.4;
  }
}

export function setBattlePace(v: number): void {
  BattleView.speed = v;
  try {
    localStorage.setItem('ages.battlePace', String(v));
  } catch {
    /* ignore */
  }
}
