/**
 * A drifting cloud deck over land the viewer has never explored. The deck is
 * one plane whose alpha comes from a blurred mask of explored hexes, broken up
 * by animated noise so the edge billows rather than following hex outlines.
 */
import * as THREE from 'three';
import type { PlaneId } from '../core/data/terrain';
import type { TerrainField } from './terrain';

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
  private readonly canvas: HTMLCanvasElement;
  private readonly scratch: HTMLCanvasElement;
  private readonly tex: THREE.CanvasTexture;
  private readonly mat: THREE.ShaderMaterial;
  private lastKey = -2;

  constructor(
    private readonly field: TerrainField,
    plane: PlaneId,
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
      },
      vertexShader: `varying vec2 vP; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: `uniform sampler2D mask; uniform vec4 bounds; uniform float time; uniform vec3 lit; uniform vec3 shade; uniform float opacity; uniform float scale; varying vec2 vP;
        float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
        float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
        float fbm(vec2 p){ float a=0.5,s=0.0; for(int i=0;i<5;i++){ s+=a*vn(p); p*=2.03; a*=0.5; } return s; }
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
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.set(field.minX + w / 2, st.y, field.minZ + h / 2);
    this.mesh.renderOrder = 5;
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
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.mesh.visible = explored !== null && key < explored.length;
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
    const cx = this.canvas.getContext('2d')!;
    cx.fillStyle = '#fff';
    cx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    cx.filter = `blur(${PX_PER_UNIT * 1.1}px)`;
    cx.drawImage(this.scratch, 0, 0);
    cx.filter = 'none';
    this.tex.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.tex.dispose();
  }
}
