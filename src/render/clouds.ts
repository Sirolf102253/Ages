/**
 * A drifting cloud deck over land the viewer has never explored. The deck is
 * one plane whose alpha comes from a blurred mask of explored hexes, broken up
 * by animated noise so the edge billows rather than following hex outlines.
 */
import * as THREE from 'three';
import type { PlaneId } from '../core/data/terrain';
import type { TerrainField } from './terrain';
import { NOISE_TEX_GLSL, noiseTexture } from './noise';

const PX_PER_UNIT = 4;

const STYLE: Record<PlaneId, { y: number; lit: number; shade: number; opacity: number; scale: number }> = {
  // Coal-smoke cumulus over the Surface.
  0: { y: 1.7, lit: 0x8e8a82, shade: 0x2c2c2e, opacity: 0.97, scale: 0.2 },
  // Sulphurous vapour drifting under the cavern roof.
  1: { y: 2.6, lit: 0x6e3224, shade: 0x160806, opacity: 0.96, scale: 0.26 },
  // Nebular banks between the islands of the Aether.
  2: { y: 1.0, lit: 0x3a7a76, shade: 0x170c28, opacity: 0.92, scale: 0.17 },
};

export class CloudLayer {
  readonly mesh: THREE.Mesh;
  /**
   * Draws nothing, but stands in for the deck in the ambient-occlusion pass
   * wherever the deck is thick, so the ground hidden under it casts no
   * occlusion through it (the deck itself is kept out of that pass).
   */
  readonly occluder: THREE.Mesh;
  private readonly canvas: HTMLCanvasElement;
  private readonly scratch: HTMLCanvasElement;
  private readonly tex: THREE.CanvasTexture;
  private readonly mat: THREE.ShaderMaterial;
  private lastKey = -2;
  /** Whose map it was (each viewer has their own: hot-seat seats can match in count). */
  private lastSrc: ArrayLike<number> | null = null;

  constructor(
    private readonly field: TerrainField,
    plane: PlaneId,
    /** The ground the deck lies over: it rises over peaks and cavern walls that stand above it. */
    terrain?: THREE.Mesh,
  ) {
    const w = field.maxX - field.minX;
    const h = field.maxZ - field.minZ;
    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.ceil(w * PX_PER_UNIT);
    this.canvas.height = Math.ceil(h * PX_PER_UNIT);
    this.scratch = document.createElement('canvas');
    this.scratch.width = this.canvas.width;
    this.scratch.height = this.canvas.height;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.NoColorSpace;
    this.tex.minFilter = THREE.LinearFilter;
    this.tex.generateMipmaps = false;
    this.tex.flipY = false;
    const st = STYLE[plane];
    const lit = new THREE.Color(st.lit);
    const shade = new THREE.Color(st.shade);
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        mask: { value: this.tex },
        bounds: { value: new THREE.Vector4(field.minX, field.minZ, w, h) },
        time: { value: 0 },
        lit: { value: new THREE.Vector3(lit.r, lit.g, lit.b) },
        shade: { value: new THREE.Vector3(shade.r, shade.g, shade.b) },
        opacity: { value: st.opacity },
        scale: { value: st.scale },
        noiseTex: { value: noiseTexture() },
      },
      vertexShader: `varying vec2 vP; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: `uniform sampler2D mask; uniform vec4 bounds; uniform float time; uniform vec3 lit; uniform vec3 shade; uniform float opacity; uniform float scale; varying vec2 vP;
        ${NOISE_TEX_GLSL}
        float fbm(vec2 p){ return fbm5(p); }
        void main(){
          vec2 uv = (vP - bounds.xy) / bounds.zw;
          float m = texture2D(mask, uv).r;
          if (m < 0.01) discard;
          vec2 drift = vec2(time * 0.05, time * 0.03);
          float n = fbm(vP * scale + drift);
          float n2 = fbm(vP * scale * 3.1 - drift * 1.7 + n);
          float d = m * 1.3 - 0.3 + (n - 0.5) * 0.8 + (n2 - 0.5) * 0.3;
          float a = smoothstep(0.12, 0.5, d);
          if (a < 0.003) discard;
          // light from the upper left: compare with a sample nudged toward the sun
          float n3 = fbm((vP + vec2(-0.6, -0.4)) * scale + drift);
          float lightF = clamp(0.55 + (n - n3) * 3.0 + (n2 - 0.5) * 0.6, 0.0, 1.0);
          vec3 c = mix(shade, lit, lightF);
          // thin edges read as wisps, darker underneath
          c *= mix(0.75, 1.0, smoothstep(0.12, 0.7, d));
          gl_FragColor = vec4(c, a * opacity);
        }`,
    });
    const deck = deckGeometry(field, st.y, terrain);
    this.mesh = new THREE.Mesh(deck, this.mat);
    const occ = new THREE.BufferGeometry();
    occ.setAttribute('position', deck.getAttribute('position'));
    occ.setAttribute('normal', deck.getAttribute('normal'));
    occ.setIndex([]);
    this.occluder = new THREE.Mesh(occ, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    this.occluder.userData.cols = Math.ceil((field.maxX - field.minX) / DECK_CELL) + 1;
    this.occluder.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.userData.noAO = true;
    this.mesh.frustumCulled = false;
    this.mesh.userData.time = this.mat.uniforms.time;
  }

  /** Redraw the mask. `explored` null means the whole map is revealed. */
  update(explored: ArrayLike<number> | null) {
    let key = -1;
    if (explored) {
      key = 0;
      for (let i = 0; i < explored.length; i++) key += explored[i];
    }
    if (key === this.lastKey && explored === this.lastSrc) return;
    this.lastKey = key;
    this.lastSrc = explored;
    this.mesh.visible = explored !== null && key < explored.length;
    this.occluder.visible = this.mesh.visible;
    if (!this.mesh.visible || !explored) return;

    const f = this.field;
    const sx = this.scratch.getContext('2d')!;
    sx.fillStyle = '#fff';
    sx.fillRect(0, 0, this.scratch.width, this.scratch.height);
    sx.fillStyle = '#000';
    const r = 1.0 * PX_PER_UNIT;
    for (let t = 0; t < explored.length; t++) {
      if (!explored[t]) continue;
      const c = f.grid.center(t);
      sx.beginPath();
      sx.arc((c.x - f.minX) * PX_PER_UNIT, (c.z - f.minZ) * PX_PER_UNIT, r, 0, Math.PI * 2);
      sx.fill();
    }
    const cx = this.canvas.getContext('2d', { willReadFrequently: true })!;
    cx.fillStyle = '#fff';
    cx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    cx.filter = `blur(${PX_PER_UNIT * 1.1}px)`;
    cx.drawImage(this.scratch, 0, 0);
    cx.filter = 'none';
    this.tex.needsUpdate = true;

    // The occluder covers the cells where the deck is thick.
    const px = cx.getImageData(0, 0, this.canvas.width, this.canvas.height).data;
    const nx = this.occluder.userData.cols as number;
    const nz = this.occluder.geometry.getAttribute('position').count / nx;
    const idx: number[] = [];
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const x = Math.min(this.canvas.width - 1, Math.floor((i + 0.5) * DECK_CELL * PX_PER_UNIT));
        const y = Math.min(this.canvas.height - 1, Math.floor((j + 0.5) * DECK_CELL * PX_PER_UNIT));
        if (px[(y * this.canvas.width + x) * 4] < 150) continue;
        const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    this.occluder.geometry.setIndex(idx);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.occluder.geometry.dispose();
    (this.occluder.material as THREE.Material).dispose();
    this.mat.dispose();
    this.tex.dispose();
  }
}

const DECK_CELL = 0.5;

/**
 * The cloud deck: flat at its height, but draped over whatever ground stands
 * above it (mountains on the Surface, the walls of the caverns below), with
 * room to spare and smoothed so it billows rather than follows the rock.
 */
function deckGeometry(field: TerrainField, y0: number, terrain?: THREE.Mesh): THREE.BufferGeometry {
  const nx = Math.ceil((field.maxX - field.minX) / DECK_CELL) + 1;
  const nz = Math.ceil((field.maxZ - field.minZ) / DECK_CELL) + 1;
  const lift = new Float32Array(nx * nz);
  if (terrain) {
    const top = new Float32Array(nx * nz).fill(-Infinity);
    const p = terrain.geometry.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      const i = Math.round((p.getX(k) - field.minX) / DECK_CELL);
      const j = Math.round((p.getZ(k) - field.minZ) / DECK_CELL);
      if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
      const v = j * nx + i;
      if (p.getY(k) > top[v]) top[v] = p.getY(k);
    }
    // Clear the rock by a margin, a cell or two out from it.
    const raw = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        let m = -Infinity;
        for (let dj = -2; dj <= 2; dj++) {
          for (let di = -2; di <= 2; di++) {
            const a = i + di, b = j + dj;
            if (a >= 0 && b >= 0 && a < nx && b < nz) m = Math.max(m, top[b * nx + a]);
          }
        }
        raw[j * nx + i] = Math.max(0, m + 0.35 - y0);
      }
    }
    // Soften, then keep the margin where the blur would sink it.
    let cur = raw;
    for (let pass = 0; pass < 3; pass++) {
      const next = new Float32Array(nx * nz);
      for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
          let sum = 0, n = 0;
          for (let dj = -2; dj <= 2; dj++) {
            for (let di = -2; di <= 2; di++) {
              const a = i + di, b = j + dj;
              if (a >= 0 && b >= 0 && a < nx && b < nz) { sum += cur[b * nx + a]; n++; }
            }
          }
          next[j * nx + i] = sum / n;
        }
      }
      cur = next;
    }
    for (let v = 0; v < lift.length; v++) lift[v] = Math.max(cur[v], raw[v] - 0.2);
  }
  const pos = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const v = j * nx + i;
      pos[v * 3] = Math.min(field.maxX, field.minX + i * DECK_CELL);
      pos[v * 3 + 1] = y0 + lift[v];
      pos[v * 3 + 2] = Math.min(field.maxZ, field.minZ + j * DECK_CELL);
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  // The occlusion pass shades by normal: without them every pixel reads as a crevice.
  geo.computeVertexNormals();
  return geo;
}
