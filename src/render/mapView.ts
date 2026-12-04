/**
 * The strategic map: one scene per plane with terrain, water, scenery and
 * markers for armies, cities, sites and Rifts. Reads GameState; never writes.
 */
import * as THREE from 'three';
import { TERRAIN, type PlaneId } from '../core/data/terrain';
import { unitDef, unitPower } from '../core/data/units';
import { cityTier } from '../core/data/buildings';
import { armyUnits, gridOf } from '../core/state';
import type { Army, GameState } from '../core/types';
import type { BattleOutcome, Engagement } from '../core/engagement';
import type { Engine, SceneLook } from './engine';
import { buildField, buildTerrainMesh, buildUndersideMesh, type TerrainField } from './terrain';
import { buildWater } from './water';
import { PropLayer } from './props';
import { makeWorldUniforms, revealAll, writeFog, type WorldUniforms } from './shaders';
import { buildRailMesh, railCount } from './rails';
import { CloudLayer } from './clouds';
import { NOISE_TEX_GLSL, noiseTexture } from './noise';
import { FLAG_TIME, baseDisc, bannerPole, cityModel, seamModel, siteModel, unitFigure, wakeRing, type Emitter } from './models';
import { FigureAnimator } from './figureAnim';
import { Particles } from './particles';
import { audio } from '../audio/audio';

interface Marker {
  obj: THREE.Object3D;
  key: string;
}

interface PlaneScene {
  plane: PlaneId;
  scene: THREE.Scene;
  field: TerrainField;
  u: WorldUniforms;
  props: PropLayer;
  sun: THREE.DirectionalLight;
  markers: THREE.Group;
  armies: Map<number, Marker>;
  cities: Map<number, Marker>;
  sites: Map<number, Marker>;
  seams: Map<number, Marker>;
  look: SceneLook;
  clearedTiles: Set<number>;
  rails: THREE.Mesh | null;
  railKey: number;
  clouds: CloudLayer;
  smoke: Particles;
  sparks: Particles;
  /** Whether this world has been brought up to date once (changes after that are shown happening). */
  synced: boolean;
}

export interface Overlay {
  range?: Iterable<number>;
  attack?: Iterable<number>;
  path?: { tiles: number[]; turns: number[] };
  hover?: number;
  selected?: number;
}

interface MoveAnim {
  armyId: number;
  points: THREE.Vector3[];
  t: number;
  resolve: () => void;
}

export const LOOKS: Record<PlaneId, SceneLook> = {
  // An overcast, coal-smoked afternoon in the last year of the century: drained
  // colour, cold grey-green shadows, jaundiced highlights, heavy grain.
  0: { exposure: 1.6, bloomStrength: 0.22, bloomRadius: 0.45, bloomThreshold: 0.85, grade: { tint: [1.0, 0.98, 0.93], lift: [0.025, 0.026, 0.024], saturation: 0.76, contrast: 1.1, vignette: 0.5, grain: 0.04, bleach: 0.18, shadows: [0.94, 1.0, 1.02], highlights: [1.05, 1.0, 0.88] } },
  // Ember-lit caverns: blood-dark reds, crushed blacks, smouldering highlights.
  1: { exposure: 1.55, bloomStrength: 0.55, bloomRadius: 0.5, bloomThreshold: 0.7, grade: { tint: [1.05, 0.95, 0.9], lift: [0.018, 0.01, 0.008], saturation: 0.86, contrast: 1.08, vignette: 0.55, grain: 0.045, bleach: 0.15, shadows: [1.0, 0.94, 0.98], highlights: [1.08, 0.97, 0.86] } },
  // The aether: a cold, dead sea of light; sickly teal over bruised violet.
  2: { exposure: 1.3, bloomStrength: 0.6, bloomRadius: 0.6, bloomThreshold: 0.72, grade: { tint: [0.95, 1.0, 1.02], lift: [0.016, 0.018, 0.026], saturation: 0.82, contrast: 1.08, vignette: 0.52, grain: 0.04, bleach: 0.15, shadows: [0.94, 0.96, 1.06], highlights: [1.0, 1.03, 0.95] } },
};

export class MapView {
  /** Each world's scene, built the first time it is needed (the Hollow Earth and Aether can wait). */
  private readonly planes: (PlaneScene | null)[] = [null, null, null];
  current: PlaneId = 0;
  viewer: number;
  revealMap = false;
  private anims: MoveAnim[] = [];
  private pathMarks: { tile: number; n: number }[] = [];
  private emitAcc = 0;
  private readonly tmpV = new THREE.Vector3();
  private labelLayer: HTMLElement;
  private labels = new Map<string, HTMLElement>();
  private state: GameState;
  private bob = 0;
  private unhook: () => void;
  /** Short effects on the map (a town rising, a clash): eased over time, advanced each frame. */
  private tweens: { t: number; dur: number; fn: (k: number) => void; done: () => void }[] = [];

  constructor(private engine: Engine, state: GameState, viewer: number, labelLayer: HTMLElement) {
    this.state = state;
    this.viewer = viewer;
    this.labelLayer = labelLayer;
    this.unhook = engine.onFrame((dt, t) => this.frame(dt, t));
  }

  /** The worlds built so far. */
  private built(): PlaneScene[] {
    return this.planes.filter((p): p is PlaneScene => p !== null);
  }

  /** A world's scene, building it (and bringing it up to date) the first time it is asked for. */
  private scene(plane: PlaneId): PlaneScene {
    const have = this.planes[plane];
    if (have) return have;
    this.engine.beginBusy();
    const ps = this.buildPlane(this.state, plane);
    this.engine.endBusy();
    this.planes[plane] = ps;
    this.updateFog();
    this.sync();
    return ps;
  }

  /** Rebuild a world's scene from the state (after its ground has been repainted). */
  rebuildPlane(plane: PlaneId) {
    const old = this.planes[plane];
    if (!old) return;
    const geos = new Set<THREE.BufferGeometry>();
    old.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) geos.add(m.geometry);
    });
    old.u.fogTex.value.dispose();
    old.clouds.dispose();
    old.smoke.dispose();
    old.sparks.dispose();
    old.u.overlayTex.value.dispose();
    for (const g of geos) g.dispose();
    this.planes[plane] = null;
    this.scene(plane);
    if (this.current === plane) this.showPlane(plane);
  }

  /** Release GPU resources and DOM labels. */
  dispose() {
    this.unhook();
    for (const el of this.labels.values()) el.remove();
    this.labels.clear();
    const geos = new Set<THREE.BufferGeometry>();
    for (const ps of this.built()) {
      ps.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) geos.add(m.geometry);
      });
      ps.u.fogTex.value.dispose();
      ps.clouds.dispose();
      ps.smoke.dispose();
      ps.sparks.dispose();
      ps.u.overlayTex.value.dispose();
    }
    for (const g of geos) g.dispose();
  }

  private buildPlane(state: GameState, plane: PlaneId): PlaneScene {
    const scene = new THREE.Scene();
    const field = buildField(state, plane);
    // Ground colour under the cloud deck: close to the clouds' own shade so edges blend.
    const unexplored = [0x3a3b3c, 0x1a0b08, 0x0a1c20][plane];
    const glow = [0x000000, 0xff5a10, 0x4affc8][plane];
    const u = makeWorldUniforms(state.width, state.height, unexplored, glow);
    u.memoryLift.value = [0, 2.2, 1][plane];
    u.cloudShadow.value = plane === 0 ? 1 : 0;
    u.texDetail.value = this.engine.quality === 'low' ? 0 : 1;
    // Mud on the Surface, ash and cinders below.
    u.mud.value.set([0x3a3024, 0x1c1410, 0x2a2a34][plane]);
    u.mudAmount.value = [0.65, 0.5, 0.15][plane];
    const terrain = buildTerrainMesh(field, u);
    scene.add(terrain);
    if (field.waterLevel != null) scene.add(buildWater(terrain, u, plane === 1 ? 'lightless' : 'sea'));
    const under = buildUndersideMesh(field, u);
    if (under) scene.add(under);
    const props = new PropLayer(state, field, u);
    scene.add(props.group);

    const sun = new THREE.DirectionalLight(0xffffff, 1);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -28;
    sc.right = 28;
    sc.top = 28;
    sc.bottom = -28;
    sc.near = 1;
    sc.far = 90;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.02;
    scene.add(sun, sun.target);

    if (plane === 0) {
      // A low, tired sun through overcast and coal smoke.
      scene.background = new THREE.Color(0x45464a);
      scene.fog = new THREE.Fog(0x4f4e4a, 30, 100);
      sun.color.set(0xe6dccb);
      sun.intensity = 3.2;
      scene.add(new THREE.HemisphereLight(0x9aa0a6, 0x3a3224, 1.25));
    } else if (plane === 1) {
      // Lit from above by the dim red Smoky God at the world's heart.
      scene.background = new THREE.Color(0x0a0404);
      scene.fog = new THREE.Fog(0x1a0a07, 36, 95);
      sun.color.set(0xd86848);
      sun.intensity = 1.8;
      scene.add(new THREE.HemisphereLight(0x9a5440, 0x2a1a22, 2.0));
      scene.add(this.embers(field));
    } else {
      // The luminiferous aether: teal and violet light from everywhere at once.
      scene.background = new THREE.Color(0x040c10);
      scene.fog = new THREE.Fog(0x081619, 38, 125);
      sun.color.set(0xc8d2e0);
      sun.intensity = 2.6;
      scene.add(new THREE.HemisphereLight(0x6aa8a0, 0x34284c, 1.3));
      scene.add(this.voidBackdrop(field));
    }
    const markers = new THREE.Group();
    scene.add(markers);
    const clouds = new CloudLayer(field, plane, terrain);
    scene.add(clouds.mesh, clouds.occluder);
    const smoke = new Particles(700, false);
    const sparks = new Particles(500, true);
    scene.add(smoke.points, sparks.points);
    return { plane, scene, field, u, props, sun, markers, armies: new Map(), cities: new Map(), sites: new Map(), seams: new Map(), look: LOOKS[plane], clearedTiles: new Set(), rails: null, railKey: 0, clouds, smoke, sparks, synced: false };
  }

  private voidBackdrop(field: TerrainField): THREE.Mesh {
    const w = field.maxX - field.minX + 200;
    const h = field.maxZ - field.minZ + 200;
    const mat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, noiseTex: { value: noiseTexture() } },
      depthWrite: false,
      fog: false,
      vertexShader: `varying vec2 vP; void main(){ vP = (modelMatrix * vec4(position,1.0)).xz; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float time; varying vec2 vP;
        float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
        ${NOISE_TEX_GLSL}
        float fbm(vec2 p){ return fbm5(p); }
        void main(){
          vec2 p = vP * 0.025;
          float n = fbm(p + vec2(time*0.01, time*0.006));
          float m = fbm(p*1.7 - vec2(time*0.008, 0.0) + n);
          vec3 c = mix(vec3(0.01,0.05,0.07), vec3(0.06,0.3,0.32), smoothstep(0.35,0.8,n));
          c = mix(c, vec3(0.32,0.14,0.5), smoothstep(0.55,0.9,m)*0.5);
          c += vec3(0.9,0.7,0.3) * smoothstep(0.78,0.95,fbm(p*3.1 + vec2(time*0.02, 0.0))) * 0.25;
          vec2 cell = floor(vP * 1.7);
          vec2 fr = fract(vP * 1.7) - 0.5;
          float st = step(0.985, h21(cell)) * smoothstep(0.09, 0.0, length(fr));
          c += st * vec3(0.95,0.92,1.0) * (0.6+0.4*sin(time*2.0+h21(cell)*30.0)) * 1.6;
          gl_FragColor = vec4(c*1.25, 1.0);
        }`,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set((field.minX + field.maxX) / 2, -16, (field.minZ + field.maxZ) / 2);
    mesh.renderOrder = -1;
    mesh.userData.time = mat.uniforms.time;
    return mesh;
  }

  private embers(field: TerrainField): THREE.Points {
    const n = 700;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = field.minX + Math.random() * (field.maxX - field.minX);
      pos[i * 3 + 1] = Math.random() * 4;
      pos[i * 3 + 2] = field.minZ + Math.random() * (field.maxZ - field.minZ);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffa050, size: 0.06, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    p.userData.embers = true;
    return p;
  }

  // ───────────────────────── public API ─────────────────────────

  get field(): TerrainField {
    return this.scene(this.current).field;
  }

  /** In a game the score follows the visible world; the main menu keeps its own. */
  scoreFollowsWorld = true;

  showPlane(plane: PlaneId) {
    this.current = plane;
    audio.setWorld(plane);
    if (this.scoreFollowsWorld) audio.setMusic(`world${plane}` as 'world0' | 'world1' | 'world2');
    const ps = this.scene(plane);
    this.engine.setScene(ps.scene, ps.look);
    this.engine.rig.heightAt = (x, z) => ps.field.standAt(x, z);
    const f = ps.field;
    this.engine.rig.bounds.min.set(f.minX + 4, f.minZ + 2);
    this.engine.rig.bounds.max.set(f.maxX - 4, f.maxZ + 4);
    for (const el of this.labels.values()) el.style.display = 'none';
  }

  tileWorld(plane: PlaneId, tile: number): THREE.Vector3 {
    const c = gridOf(this.state).center(tile);
    return new THREE.Vector3(c.x, this.scene(plane).field.standAt(c.x, c.z), c.z);
  }

  centerOn(plane: PlaneId, tile: number, instant = false) {
    if (plane !== this.current) this.showPlane(plane);
    const w = this.tileWorld(plane, tile);
    if (instant) this.engine.rig.jumpTo(w.x, w.z + 2.5);
    else this.engine.rig.panTo(w.x, w.z + 2.5);
  }

  pickTile(clientX: number, clientY: number): number {
    const f = this.field;
    const p = this.engine.pickGround(clientX, clientY, (x, z) => f.standAt(x, z));
    if (!p) return -1;
    return f.grid.fromWorld(p.x, p.z);
  }

  setState(state: GameState) {
    this.state = state;
    // A different game: bring the markers up to date quietly, without towns rising and changing hands.
    for (const ps of this.built()) ps.synced = false;
  }

  updateFog() {
    const p = this.state.players[this.viewer];
    for (const ps of this.built()) {
      if (this.revealMap || !p) revealAll(ps.u.fogTex.value);
      else writeFog(ps.u.fogTex.value, p.explored[ps.plane], p.visible[ps.plane]);
      ps.clouds.update(this.revealMap || !p ? null : p.explored[ps.plane]);
    }
  }

  setOverlay(o: Overlay) {
    const ps = this.scene(this.current);
    const tex = ps.u.overlayTex.value;
    const d = tex.image.data as Uint8Array;
    d.fill(0);
    if (o.range) for (const t of o.range) d[t * 4] = 255;
    if (o.attack) for (const t of o.attack) d[t * 4 + 2] = 255;
    if (o.path) o.path.tiles.forEach((t, i) => (d[t * 4 + 1] = o.path!.turns[i] === 0 ? 255 : 128));
    // Number each turn's stopping point once the route takes more than one turn.
    this.pathMarks = [];
    if (o.path && o.path.tiles.length) {
      const { tiles, turns } = o.path;
      if (turns[turns.length - 1] > 0) {
        for (let i = 0; i < tiles.length; i++) {
          if (i === tiles.length - 1 || turns[i + 1] !== turns[i]) this.pathMarks.push({ tile: tiles[i], n: turns[i] + 1 });
        }
      }
    }
    if (o.hover != null && o.hover >= 0) d[o.hover * 4 + 3] = Math.max(d[o.hover * 4 + 3], 64);
    if (o.selected != null && o.selected >= 0) d[o.selected * 4 + 3] = 255;
    tex.needsUpdate = true;
    for (const other of this.built()) if (other !== ps) {
      const od = other.u.overlayTex.value.image.data as Uint8Array;
      if (od.some((v) => v)) {
        od.fill(0);
        other.u.overlayTex.value.needsUpdate = true;
      }
    }
  }

  private isVisible(plane: PlaneId, tile: number): boolean {
    if (this.revealMap) return true;
    const p = this.state.players[this.viewer];
    return !!p && p.visible[plane][tile] === 1;
  }

  private isExplored(plane: PlaneId, tile: number): boolean {
    if (this.revealMap) return true;
    const p = this.state.players[this.viewer];
    return !!p && p.explored[plane][tile] === 1;
  }

  private armyKey(a: Army): string {
    const afloat = !!TERRAIN[this.state.planes[a.plane].terrain[a.tile]]?.water;
    return `${a.owner}|${afloat}|${armyUnits(this.state, a).map((u) => u.def).join(',')}`;
  }

  private buildArmy(a: Army): THREE.Object3D {
    const g = new THREE.Group();
    const anims: FigureAnimator[] = [];
    g.userData.anims = anims;
    /** The unit each figure stands for (the fallen are shown falling). */
    const figUnits: number[] = [];
    g.userData.figUnits = figUnits;
    const color = a.owner === -1 ? 0x9a9a9a : this.state.players[a.owner].color;
    const units = armyUnits(this.state, a)
      .slice()
      .sort((x, y) => (x.def === 'ascendant' ? -1 : y.def === 'ascendant' ? 1 : unitPower(unitDef(y.def)) - unitPower(unitDef(x.def))));
    const naval = (u: (typeof units)[number]) => unitDef(u.def).abilities.includes('naval');
    // A convoy at sea shows its ships, with the leading company standing on deck.
    const convoy = units.some(naval) && !units.every(naval) && !!TERRAIN[this.state.planes[a.plane].terrain[a.tile]]?.water;
    const shown = convoy ? units.filter(naval).slice(0, 2) : units.slice(0, 3);
    const fleet = convoy || (units.length > 0 && units.every(naval));
    if (convoy) {
      const troop = units.find((u) => !naval(u))!;
      const fig = unitFigure(troop.def, color, troop.race);
      fig.scale.multiplyScalar(0.8);
      const deck = shown.length === 1 ? [0, 0] : [-0.2, 0.1];
      fig.position.set(deck[0] - 0.02, 0.07, deck[1] - 0.06);
      fig.rotation.y = 0.5;
      g.add(fig);
      anims.push(new FigureAnimator(fig));
      figUnits.push(troop.id);
    }
    const slots = fleet
      ? shown.length === 1 ? [[0, 0]] : shown.length === 2 ? [[-0.2, 0.1], [0.22, -0.12]] : [[0, 0.05], [-0.34, -0.2], [0.34, 0.25]]
      : shown.length === 1 ? [[0, 0]] : shown.length === 2 ? [[-0.22, 0.05], [0.22, 0.05]] : [[0, -0.18], [-0.3, 0.16], [0.3, 0.16]];
    shown.forEach((u, i) => {
      const fig = unitFigure(u.def, color, u.race);
      anims.push(new FigureAnimator(fig));
      figUnits.push(u.id);
      const big = (unitDef(u.def).model.scale ?? 1) > 1.25;
      const s = (i === 0 ? 1.15 : 0.95) * (fleet ? 1.16 : 1.3);
      fig.scale.multiplyScalar(big ? s * 0.8 : s);
      if (fleet) {
        fig.position.set(slots[i][0], 0, slots[i][1]);
        fig.rotation.y = 0.5;
        const wake = wakeRing(color, big ? 0.42 : 0.32);
        wake.position.copy(fig.position);
        g.add(wake, fig);
        return;
      }
      fig.position.set(slots[i][0], 0.04, slots[i][1]);
      const base = baseDisc(color, big ? 0.32 : 0.23);
      base.position.copy(fig.position).setY(0);
      g.add(base, fig);
    });
    if (units.length > 3 || a.owner !== -1) {
      const pole = bannerPole(color, 0.95);
      pole.position.set(0.42, 0, -0.3);
      g.add(pole);
    }
    g.userData.count = units.length;
    return g;
  }

  /** Bring markers in line with the game state. */
  sync() {
    const s = this.state;
    const grid = gridOf(s);
    for (const ps of this.built()) {
      // Armies
      const seen = new Set<number>();
      for (const a of Object.values(s.armies)) {
        if (a.plane !== ps.plane) continue;
        const own = a.owner === this.viewer;
        if (!own && !this.isVisible(a.plane, a.tile)) continue;
        seen.add(a.id);
        const key = this.armyKey(a);
        let m = ps.armies.get(a.id);
        if (!m || m.key !== key) {
          if (m) ps.markers.remove(m.obj);
          m = { obj: this.buildArmy(a), key };
          ps.armies.set(a.id, m);
          ps.markers.add(m.obj);
        }
        if (!this.anims.some((an) => an.armyId === a.id)) {
          const w = this.tileWorld(ps.plane, a.tile);
          m.obj.position.copy(w);
        }
        m.obj.userData.tile = a.tile;
        m.obj.userData.owner = a.owner;
      }
      for (const [id, m] of ps.armies) if (!seen.has(id)) {
        ps.markers.remove(m.obj);
        ps.armies.delete(id);
      }
      // Railways
      const rk = railCount(s, ps.plane);
      if (rk !== ps.railKey) {
        ps.railKey = rk;
        if (ps.rails) {
          ps.scene.remove(ps.rails);
          ps.rails.geometry.dispose();
        }
        ps.rails = buildRailMesh(s, ps.field, ps.u);
        if (ps.rails) ps.scene.add(ps.rails);
      }
      // Cities
      const seenC = new Set<number>();
      for (const c of Object.values(s.cities)) {
        if (c.plane !== ps.plane || !this.isExplored(c.plane, c.tile)) continue;
        seenC.add(c.id);
        const key = `${c.owner}|${cityTier(c.pop)}|${c.buildings.includes('walls') ? 2 : c.buildings.includes('palisade') ? 1 : 0}|${c.isCapital}|${c.buildings.includes('station')}|${c.buildings.includes('navalyard')}`;
        let m = ps.cities.get(c.id);
        if (!m || m.key !== key) {
          const was = m?.obj.userData as { owner?: number; tier?: number } | undefined;
          if (m) ps.markers.remove(m.obj);
          m = { obj: cityModel(c), key };
          m.obj.position.copy(this.tileWorld(ps.plane, c.tile));
          m.obj.userData.owner = c.owner;
          m.obj.userData.tier = cityTier(c.pop);
          ps.cities.set(c.id, m);
          ps.markers.add(m.obj);
          // Changes seen happening: founded, taken, grown.
          if (ps.synced && this.isVisible(c.plane, c.tile) && ps.plane === this.current) {
            if (!was) {
              if (c.founded >= s.turn - 1) this.townRises(ps, m.obj, c.owner);
            } else if (was.owner !== c.owner) this.townTaken(ps, m.obj, c.owner);
            else if ((was.tier ?? 0) < cityTier(c.pop)) this.townGrows(ps, m.obj);
          }
          if (!ps.clearedTiles.has(c.tile)) {
            ps.props.clearTile(c.tile);
            ps.clearedTiles.add(c.tile);
          }
        }
      }
      for (const [id, m] of ps.cities) if (!seenC.has(id)) {
        const at = m.obj.position;
        if (ps.synced && ps.plane === this.current && !s.cities[id] && this.isVisible(ps.plane, gridOf(s).fromWorld(at.x, at.z))) this.townRazed(ps, m.obj);
        else ps.markers.remove(m.obj);
        ps.cities.delete(id);
      }
      // Sites
      for (const site of Object.values(s.sites)) {
        if (site.plane !== ps.plane || !this.isExplored(site.plane, site.tile)) continue;
        const key = `${site.looted}|${site.owner}`;
        let m = ps.sites.get(site.id);
        if (!m || m.key !== key) {
          if (m) ps.markers.remove(m.obj);
          const obj = siteModel(site);
          if (site.owner >= 0) {
            const flag = bannerPole(s.players[site.owner].color, 0.5);
            flag.position.set(0.3, 0, 0.2);
            obj.add(flag);
          }
          obj.position.copy(this.tileWorld(ps.plane, site.tile));
          m = { obj, key };
          ps.sites.set(site.id, m);
          ps.markers.add(obj);
        }
      }
      // Seams
      const seenS = new Set<number>();
      for (const seam of s.seams) {
        if (!seam.planes.includes(ps.plane) || !this.isExplored(ps.plane, seam.tile)) continue;
        seenS.add(seam.id);
        const key = `${seam.closing}`;
        let m = ps.seams.get(seam.id);
        if (!m || m.key !== key) {
          if (m) ps.markers.remove(m.obj);
          const obj = seamModel(seam.closing);
          obj.position.copy(this.tileWorld(ps.plane, seam.tile));
          m = { obj, key };
          ps.seams.set(seam.id, m);
          ps.markers.add(obj);
        }
      }
      for (const [id, m] of ps.seams) if (!seenS.has(id)) {
        ps.markers.remove(m.obj);
        ps.seams.delete(id);
      }
    }
    for (const ps of this.built()) ps.synced = true;
    void grid;
  }

  private tween(dur: number, fn: (k: number) => void): Promise<void> {
    return new Promise((done) => this.tweens.push({ t: 0, dur, fn, done }));
  }

  private ownerColor(owner: number): number {
    return owner < 0 ? 0x9a9a9a : this.state.players[owner]?.color ?? 0x9a9a9a;
  }

  /** A ring of colour spreading over the ground from a hex, and gone. */
  private ring(ps: PlaneScene, at: THREE.Vector3, color: number, r1 = 1.6, dur = 0.9) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(at).setY(at.y + 0.06);
    ps.scene.add(ring);
    void this.tween(dur, (k) => {
      ring.scale.setScalar(0.3 + (r1 - 0.3) * (1 - Math.pow(1 - k, 3)));
      mat.opacity = 0.7 * (1 - k);
    }).then(() => {
      ps.scene.remove(ring);
      ring.geometry.dispose();
      mat.dispose();
    });
  }

  private puff(ps: PlaneScene, at: THREE.Vector3, n: number, color: number, big = false) {
    ps.smoke.emit({ pos: at.clone().setY(at.y + 0.1), count: n, spread: big ? 0.35 : 0.2, vel: new THREE.Vector3(0, big ? 0.6 : 0.3, 0), velSpread: big ? 0.6 : 0.4, upBias: 0.5, life: big ? [1.6, 2.8] : [0.8, 1.4], size: big ? [0.25, 1.1] : [0.12, 0.45], color, color2: 0xb8b0a4, alpha: 0.65, drag: 1.5 });
  }

  private glitter(ps: PlaneScene, at: THREE.Vector3, n: number, color: number) {
    ps.sparks.emit({ pos: at.clone().setY(at.y + 0.3), count: n, spread: 0.35, vel: new THREE.Vector3(0, 0.9, 0), velSpread: 0.5, life: [0.6, 1.2], size: [0.07, 0.01], color, color2: 0xfff2c0, intensity: 2.6, drag: 1.2 });
  }

  /** A town founded: it rises out of the ground in a puff of dust, its people's colour spreading round it. */
  private townRises(ps: PlaneScene, obj: THREE.Object3D, owner: number) {
    const s0 = obj.scale.clone();
    obj.scale.set(s0.x * 0.9, s0.y * 0.02, s0.z * 0.9);
    this.puff(ps, obj.position, 10, 0x8a7a60);
    this.ring(ps, obj.position, this.ownerColor(owner), 1.8, 1.1);
    audio.bell(57, 0.25);
    void this.tween(0.75, (k) => {
      const e = easeOutBack(k);
      obj.scale.set(s0.x * (0.9 + 0.1 * k), s0.y * Math.max(0.02, e), s0.z * (0.9 + 0.1 * k));
    });
  }

  /** A town taken: smoke and a burst of the new colours, and it rings with the change of hands. */
  private townTaken(ps: PlaneScene, obj: THREE.Object3D, owner: number) {
    const s0 = obj.scale.clone();
    const col = this.ownerColor(owner);
    this.puff(ps, obj.position, 14, 0x4a4440, true);
    this.glitter(ps, obj.position, 26, col);
    this.ring(ps, obj.position, col, 2.2, 1.2);
    audio.bell(52, 0.35);
    void this.tween(0.6, (k) => {
      const sq = Math.sin(k * Math.PI) * (1 - k) * 0.35;
      obj.scale.set(s0.x * (1 + sq * 0.5), s0.y * (1 - sq + 0.15 * Math.sin(k * Math.PI * 2) * (1 - k)), s0.z * (1 + sq * 0.5));
    }).then(() => obj.scale.copy(s0));
  }

  /** A town grown a size: a small swell and a rise of golden motes. */
  private townGrows(ps: PlaneScene, obj: THREE.Object3D) {
    const s0 = obj.scale.clone();
    this.glitter(ps, obj.position, 18, 0xffd070);
    void this.tween(0.5, (k) => {
      const b = 1 + 0.07 * Math.sin(k * Math.PI) * (1 - k * 0.5);
      obj.scale.set(s0.x * b, s0.y * b, s0.z * b);
    }).then(() => obj.scale.copy(s0));
  }

  /** A town razed: it sinks into a column of smoke and embers. */
  private townRazed(ps: PlaneScene, obj: THREE.Object3D) {
    this.puff(ps, obj.position, 18, 0x2a2622, true);
    ps.sparks.emit({ pos: obj.position.clone().setY(obj.position.y + 0.3), count: 24, spread: 0.4, vel: new THREE.Vector3(0, 1.1, 0), velSpread: 0.5, life: [0.8, 1.6], size: [0.06, 0.01], color: 0xffa040, color2: 0xff4010, intensity: 2.8, drag: 0.8 });
    audio.explosion(0, false);
    const y0 = obj.position.y;
    const s0 = obj.scale.clone();
    void this.tween(1.1, (k) => {
      obj.position.y = y0 - 0.5 * k * k;
      obj.scale.set(s0.x * (1 - 0.2 * k), s0.y * (1 - 0.7 * k), s0.z * (1 - 0.2 * k));
    }).then(() => ps.markers.remove(obj));
  }

  /** The figures of a newly selected army come to the ready. */
  salute(armyId: number) {
    for (const ps of this.built()) {
      const m = ps.armies.get(armyId);
      if (!m) continue;
      for (const fa of (m.obj.userData.anims ?? []) as FigureAnimator[]) fa.play('ready', 0.7);
    }
  }

  /**
   * A fight settled without a battlefield, shown where it happens: the
   * attackers close in, there is a crash of steel and smoke, the fallen
   * crumple and the victors cheer. Skipped when the player can't see it.
   */
  async skirmish(e: Engagement, o: BattleOutcome, quick = false): Promise<boolean> {
    if (e.plane !== this.current || e.fromPlane !== e.plane) return false;
    const ps = this.scene(e.plane);
    if (!this.isVisible(e.plane, e.tile) && !this.isVisible(e.plane, e.fromTile)) return false;
    const att = ps.armies.get(e.attackerArmyId);
    const def = e.defenderArmyId != null ? ps.armies.get(e.defenderArmyId) : undefined;
    if (!att) return false;
    const from = att.obj.position.clone();
    const to = def ? def.obj.position.clone() : this.tileWorld(e.plane, e.tile);
    const dir = to.clone().sub(from);
    const meet = from.clone().lerp(to, 0.5);
    const figs = (m: Marker | undefined) => ((m?.obj.userData.anims ?? []) as FigureAnimator[]);
    const units = (m: Marker | undefined) => ((m?.obj.userData.figUnits ?? []) as number[]);
    const attWon = o.attackerWon;
    // Face each other.
    att.obj.rotation.y = Math.atan2(dir.x, dir.z);
    if (def) def.obj.rotation.y = Math.atan2(-dir.x, -dir.z);
    const ranged = (uid: number) => !!this.state.units[uid] && !!unitDef(this.state.units[uid].def).ranged;
    const sp = quick ? 0.75 : 1;
    // The attackers close (weapons drawn back), the defenders take aim or brace.
    figs(def).forEach((fa, i) => fa.play(ranged(units(def)[i]) ? 'shoot' : 'brace', 0.9 * sp, 'bullet'));
    await this.tween(0.32 * sp, (k) => {
      const e2 = k * k * (3 - 2 * k);
      att.obj.position.copy(from).addScaledVector(dir, 0.3 * e2);
      figs(att).forEach((fa) => fa.pose('melee', 0.42 * k));
    });
    // The crash.
    await this.tween(0.08 * sp, (k) => {
      att.obj.position.copy(from).addScaledVector(dir, 0.3 + 0.08 * k * k);
      figs(att).forEach((fa) => fa.pose('melee', 0.42 + 0.13 * k));
    });
    this.puff(ps, meet, 12, 0x5a544c, true);
    ps.sparks.emit({ pos: meet.clone().setY(meet.y + 0.35), count: 22, spread: 0.25, vel: new THREE.Vector3(0, 1.2, 0), velSpread: 1.8, upBias: 0.8, life: [0.25, 0.5], size: [0.08, 0.02], color: 0xfff0c0, color2: 0xff8a30, intensity: 3, gravity: -6 });
    audio.volley(0, 6);
    audio.clash(0, true);
    this.engine.rig.shake(0.06);
    for (const fa of [...figs(att), ...figs(def)]) fa.hit(0.6);
    await this.tween(0.22 * sp, (k) => figs(att).forEach((fa) => fa.pose('melee', 0.55 + 0.45 * k)));
    figs(att).forEach((fa) => fa.end());
    // The fallen go down; the rest of the beaten side gives ground.
    const fallen = (m: Marker | undefined) => units(m).map((uid) => (o.hp[uid] ?? 1) <= 0);
    const loser = attWon ? def : att;
    const winner = attWon ? att : def;
    [att, def].forEach((m) => figs(m).forEach((fa, i) => fallen(m)[i] && fa.die()));
    figs(winner).forEach((fa, i) => !fallen(winner)[i] && fa.play('cheer', 1.2));
    await this.tween(0.3 * sp, (k) => att.obj.position.copy(from).addScaledVector(dir, 0.38 * (1 - k)));
    if (loser && fallen(loser).every(Boolean)) {
      // A whole army lost: it sinks away into the smoke.
      const y0 = loser.obj.position.y;
      await this.tween(0.5 * sp, (k) => (loser.obj.position.y = y0 - 0.4 * k * k));
    } else await this.tween(0.35 * sp, () => {});
    return true;
  }

  /** Animate an army walking a path; resolves when done. */
  animateMove(armyId: number, plane: PlaneId, tiles: number[]): Promise<void> {
    const ps = this.scene(plane);
    const m = ps.armies.get(armyId);
    if (!m || tiles.length === 0 || plane !== this.current) return Promise.resolve();
    const pts = [m.obj.position.clone(), ...tiles.map((t) => this.tileWorld(plane, t))];
    return new Promise((resolve) => {
      this.anims = this.anims.filter((a) => a.armyId !== armyId);
      this.anims.push({ armyId, points: pts, t: 0, resolve });
    });
  }

  isAnimating(): boolean {
    return this.anims.length > 0;
  }

  private frame(dt: number, t: number) {
    const ps = this.scene(this.current);
    if (this.engine.scene !== ps.scene) {
      for (const el of this.labels.values()) el.style.display = 'none';
      return;
    }
    ps.u.time.value = t;
    FLAG_TIME.value = t;
    this.emitAmbient(ps, dt);
    // shadow follows the camera target
    const tgt = this.engine.rig.target;
    // Below, the Smoky God hangs nearly overhead: short shadows, or the pillars would black out the floor.
    if (ps.plane === 1) ps.sun.position.set(tgt.x - 7, 32, tgt.z + 6);
    else ps.sun.position.set(tgt.x - 26, 24, tgt.z + 14);
    ps.sun.target.position.set(tgt.x, 0, tgt.z);
    this.bob += dt;
    for (const m of ps.seams.values()) {
      const sw = m.obj.userData.swirl as THREE.ShaderMaterial;
      sw.uniforms.time.value = t;
      (m.obj.userData.ring as THREE.Object3D).rotation.y = t * 0.35;
      (m.obj.userData.disc as THREE.Mesh).lookAt(this.engine.camera.position.x, m.obj.position.y + 0.66, this.engine.camera.position.z);
    }
    ps.scene.traverse((o) => {
      if (o.userData.time) o.userData.time.value = t;
      if (o.userData.embers) o.position.y = (t * 0.15) % 1;
    });
    // move animations
    for (const an of [...this.anims]) {
      const m = ps.armies.get(an.armyId);
      if (!m) {
        an.resolve();
        this.anims.splice(this.anims.indexOf(an), 1);
        continue;
      }
      // The whole march as one glide: off briskly, easing in at the end, a step's bob per hex,
      // the figures striding (or trotting, or rolling) and turned to the road.
      const n = an.points.length - 1;
      const dur = 0.05 + n / 6.5;
      const figs = (m.obj.userData.anims ?? []) as FigureAnimator[];
      if (an.t === 0) for (const fa of figs) fa.setMoving(true);
      const prev = m.obj.position.clone();
      an.t += dt;
      const k = Math.min(1, an.t / dur);
      const x = (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2) * n;
      const seg = Math.min(n - 1, Math.floor(x));
      const f = Math.min(1, x - seg);
      const a = an.points[seg];
      const b = an.points[seg + 1];
      m.obj.position.lerpVectors(a, b, f);
      m.obj.position.y += Math.sin(f * Math.PI) * (figs.some((fa) => fa.rigged) ? 0.03 : 0.1);
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      if (Math.abs(dx) + Math.abs(dz) > 1e-3) m.obj.rotation.y = turnToward(m.obj.rotation.y, Math.atan2(dx, dz), dt * 14);
      const moved = Math.hypot(m.obj.position.x - prev.x, m.obj.position.z - prev.z);
      for (const fa of figs) fa.advance(moved, dt);
      if (k >= 1) {
        m.obj.position.copy(an.points[an.points.length - 1]);
        for (const fa of figs) fa.setMoving(false);
        this.anims.splice(this.anims.indexOf(an), 1);
        an.resolve();
      }
    }
    for (const tw of [...this.tweens]) {
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.fn(k);
      if (k >= 1) {
        this.tweens.splice(this.tweens.indexOf(tw), 1);
        tw.done();
      }
    }
    // Figures near the eye breathe, look about and settle back to face the viewer after a march.
    const tgt2 = this.engine.rig.target;
    for (const [id, m] of ps.armies) {
      const o = m.obj;
      if (Math.abs(o.position.x - tgt2.x) > 24 || Math.abs(o.position.z - tgt2.z) > 20) continue;
      if (!this.anims.some((an) => an.armyId === id) && Math.abs(o.rotation.y) > 1e-3) o.rotation.y = turnToward(o.rotation.y, 0, dt * 5);
      for (const fa of (o.userData.anims ?? []) as FigureAnimator[]) fa.update(dt);
    }
    this.updateLabels();
  }

  /** Chimney smoke, glowing vents, Rift motes and the Aether's drifting dust. */
  private emitAmbient(ps: PlaneScene, dt: number) {
    const h = this.engine.renderer.domElement.clientHeight || 800;
    const fov = this.engine.camera.fov;
    ps.smoke.update(dt, h, fov);
    ps.sparks.update(dt, h, fov);
    if (this.engine.quality === 'low') return;
    this.emitAcc += dt;
    if (this.emitAcc < 0.1) return;
    const step = this.emitAcc;
    this.emitAcc = 0;
    const tgt = this.engine.rig.target;
    const near = (x: number, z: number) => Math.abs(x - tgt.x) < 22 && Math.abs(z - tgt.z) < 18;
    const v = this.tmpV;
    const smokeCol = [0x6a665e, 0x4a302a, 0x506070][ps.plane];
    const smokeEnd = [0xd0ccc4, 0x7a5a50, 0x90a0b0][ps.plane];
    /** Poisson-ish: whole particles owed this step plus a chance at one more. */
    const owed = (rate: number) => Math.floor(rate * step + Math.random());
    for (const [id, m] of ps.cities) {
      const c = this.state.cities[id];
      if (!c || !near(m.obj.position.x, m.obj.position.z) || !this.isVisible(ps.plane, c.tile)) continue;
      const list = m.obj.userData.emitters as Emitter[] | undefined;
      if (!list) continue;
      for (const e of list) {
        const n = owed(e.kind === 'chimney' ? 5 : e.kind === 'hearth' ? 1.2 : 2.2);
        if (!n) continue;
        v.set(m.obj.position.x + e.x, m.obj.position.y + e.y * m.obj.scale.y, m.obj.position.z + e.z);
        if (e.kind === 'glow') {
          ps.sparks.emit({ pos: v, count: n, spread: 0.04, vel: new THREE.Vector3(0, 0.35, 0), velSpread: 0.08, life: [1.2, 2.0], size: [0.05, 0.01], color: e.color ?? 0xffd890, intensity: 2.2 });
        } else {
          const big = e.kind === 'chimney';
          ps.smoke.emit({ pos: v, count: n, spread: 0.015, vel: new THREE.Vector3(0.1, big ? 0.34 : 0.2, -0.05), velSpread: 0.05, life: big ? [3, 4.5] : [2, 3], size: big ? [0.09, 0.55] : [0.05, 0.26], color: smokeCol, color2: smokeEnd, alpha: big ? 0.75 : 0.45, drag: 0.25 });
        }
      }
    }
    for (const m of ps.seams.values()) {
      if (!near(m.obj.position.x, m.obj.position.z) || !owed(3)) continue;
      const a = Math.random() * Math.PI * 2;
      v.set(m.obj.position.x + Math.cos(a) * 0.45, m.obj.position.y + 0.1, m.obj.position.z + Math.sin(a) * 0.45);
      ps.sparks.emit({ pos: v, count: 1, vel: new THREE.Vector3(-Math.cos(a) * 0.15, 0.45, -Math.sin(a) * 0.15), life: [1.2, 1.8], size: [0.06, 0.01], color: Math.random() < 0.5 ? 0xc08aff : 0x6af0e0, intensity: 2.5 });
    }
    if (ps.plane === 2 && owed(6)) {
      // golden dust drifting on the aetheric currents around the view
      v.set(tgt.x + (Math.random() - 0.5) * 26, 0.3 + Math.random() * 1.8, tgt.z + (Math.random() - 0.5) * 20);
      ps.sparks.emit({ pos: v, count: 2, spread: 0.5, vel: new THREE.Vector3(0.12, 0.05, -0.04), velSpread: 0.05, life: [3, 5], size: [0.06, 0.04], color: 0xffd890, color2: 0x8affe0, intensity: 2 });
    }
  }

  private updateLabels() {
    const s = this.state;
    const ps = this.scene(this.current);
    const used = new Set<string>();
    const show = (key: string, pos: THREE.Vector3, html: string, cls: string) => {
      const pr = this.engine.project(pos);
      if (!pr.visible) return;
      used.add(key);
      let el = this.labels.get(key);
      if (!el) {
        el = document.createElement('div');
        this.labelLayer.appendChild(el);
        this.labels.set(key, el);
      }
      if (el.dataset.html !== html) {
        el.innerHTML = html;
        el.dataset.html = html;
      }
      el.className = cls;
      el.style.display = '';
      el.style.transform = `translate(${pr.x.toFixed(1)}px, ${pr.y.toFixed(1)}px) translate(-50%, -50%)`;
    };
    const zoomFar = this.engine.rig.distance > 40;
    for (const [id, m] of ps.cities) {
      const c = s.cities[id];
      if (!c) continue;
      const color = c.owner === -1 ? '#9a9a9a' : '#' + s.players[c.owner].color.toString(16).padStart(6, '0');
      const pos = m.obj.position.clone().add(new THREE.Vector3(0, -0.05, 0.95));
      show(`c${id}`, pos, `<span class="pop">${c.pop.toFixed(1)}</span><span class="nm">${c.name}</span>`, `label city-label${c.isCapital ? ' capital' : ''}`);
      const el = this.labels.get(`c${id}`);
      if (el) el.style.setProperty('--owner', color);
    }
    if (!zoomFar) {
      for (const [id, m] of ps.armies) {
        const n = m.obj.userData.count as number;
        if (n <= 1) continue;
        const pos = m.obj.position.clone().add(new THREE.Vector3(0.53, 0.88, -0.3));
        const owner = m.obj.userData.owner as number;
        const color = owner === -1 ? '#9a9a9a' : '#' + s.players[owner].color.toString(16).padStart(6, '0');
        show(`a${id}`, pos, `${n}`, 'label army-count');
        const el = this.labels.get(`a${id}`);
        if (el) el.style.setProperty('--owner', color);
      }
    }
    this.pathMarks.forEach((pm, i) => {
      show(`p${i}`, this.tileWorld(this.current, pm.tile).add(new THREE.Vector3(0, 0.12, 0)), `${pm.n}`, 'label path-turn');
    });
    for (const [k, el] of this.labels) if (!used.has(k)) el.style.display = 'none';
  }
}

/** Turn an angle toward a target by the shortest way, at a rate (fraction per frame, clamped). */
function turnToward(a: number, target: number, rate: number): number {
  let d = target - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  const k = Math.min(1, rate);
  const r = a + d * k;
  return Math.abs(d) < 1e-3 ? target : r;
}

function easeOutBack(k: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
}
