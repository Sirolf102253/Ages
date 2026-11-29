/**
 * A small pooled particle system on THREE.Points. Simulation runs on the CPU
 * (a few hundred particles at most); the shader draws soft billboards sized in
 * world units. Use one additive system for fire, sparks and magic and one
 * normally blended system for smoke and dust.
 */
import * as THREE from 'three';

export interface EmitOpts {
  pos: THREE.Vector3;
  count?: number;
  /** Random offset radius around pos. */
  spread?: number;
  vel?: THREE.Vector3;
  /** Random velocity magnitude added in a random direction. */
  velSpread?: number;
  /** Fraction of the random velocity kept on the vertical axis (1 = sphere). */
  upBias?: number;
  life?: [number, number];
  /** World-space size at birth and at death. */
  size?: [number, number];
  color: number;
  color2?: number;
  /** Brightness multiplier, >1 feeds the bloom pass on additive systems. */
  intensity?: number;
  alpha?: number;
  gravity?: number;
  drag?: number;
}

const tmpC = new THREE.Color();

export class Particles {
  readonly points: THREE.Points;
  private readonly max: number;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly s0: Float32Array;
  private readonly s1: Float32Array;
  private readonly c0: Float32Array;
  private readonly c1: Float32Array;
  private readonly a0: Float32Array;
  private readonly grav: Float32Array;
  private readonly drag: Float32Array;
  private readonly size: Float32Array;
  private readonly color: Float32Array;
  private readonly mat: THREE.ShaderMaterial;
  private cursor = 0;
  private live = 0;

  constructor(max: number, additive: boolean) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.age = new Float32Array(max);
    this.life = new Float32Array(max);
    this.s0 = new Float32Array(max);
    this.s1 = new Float32Array(max);
    this.c0 = new Float32Array(max * 3);
    this.c1 = new Float32Array(max * 3);
    this.a0 = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.size = new Float32Array(max);
    this.color = new Float32Array(max * 4);
    const seed = new Float32Array(max);
    for (let i = 0; i < max; i++) seed[i] = Math.random() * 6.283;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.color, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { pxScale: { value: 400 }, lumpy: { value: additive ? 0 : 1 } },
      vertexShader: /* glsl */ `
        attribute float aSize; attribute vec4 aColor; attribute float aSeed;
        uniform float pxScale;
        varying vec4 vColor; varying float vSeed;
        void main(){
          vColor = aColor; vSeed = aSeed;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize <= 0.0 ? 0.0 : aSize * pxScale / max(0.1, -mv.z);
        }`,
      fragmentShader: /* glsl */ `
        uniform float lumpy;
        varying vec4 vColor; varying float vSeed;
        float blob(vec2 p, vec2 c, float r){ return smoothstep(r, 0.0, length(p - c)); }
        void main(){
          vec2 p = gl_PointCoord - 0.5;
          float s = blob(p, vec2(0.0), 0.5);
          if (lumpy > 0.5) {
            vec2 d1 = 0.17 * vec2(cos(vSeed), sin(vSeed));
            vec2 d2 = 0.17 * vec2(cos(vSeed + 2.4), sin(vSeed + 2.4));
            s = max(s * 0.75, max(blob(p, d1, 0.33), blob(p, d2, 0.3)));
            // a lighter crown, darker underside
            vec3 c = vColor.rgb * (0.85 + 0.3 * (0.5 - p.y));
            gl_FragColor = vec4(c, vColor.a * s);
          } else {
            s = pow(s, 1.6);
            gl_FragColor = vec4(vColor.rgb, vColor.a * s);
          }
          if (gl_FragColor.a < 0.004) discard;
        }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 7 : 6;
  }

  emit(o: EmitOpts) {
    const n = o.count ?? 1;
    const [l0, l1] = o.life ?? [0.6, 1.0];
    const [sz0, sz1] = o.size ?? [0.2, 0.4];
    const spread = o.spread ?? 0;
    const vs = o.velSpread ?? 0;
    const up = o.upBias ?? 1;
    const inten = o.intensity ?? 1;
    tmpC.set(o.color);
    const cr = tmpC.r * inten, cg = tmpC.g * inten, cb = tmpC.b * inten;
    tmpC.set(o.color2 ?? o.color);
    const er = tmpC.r * inten, eg = tmpC.g * inten, eb = tmpC.b * inten;
    for (let k = 0; k < n; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      if (this.age[i] >= this.life[i]) this.live++;
      const j = i * 3;
      const rx = Math.random() * 2 - 1, ry = Math.random() * 2 - 1, rz = Math.random() * 2 - 1;
      this.pos[j] = o.pos.x + rx * spread;
      this.pos[j + 1] = o.pos.y + Math.abs(ry) * spread * 0.5;
      this.pos[j + 2] = o.pos.z + rz * spread;
      let dx = Math.random() * 2 - 1, dy = (Math.random() * 2 - 1) * up, dz = Math.random() * 2 - 1;
      const dl = Math.hypot(dx, dy, dz) || 1;
      const m = (vs * (0.4 + 0.6 * Math.random())) / dl;
      dx *= m;
      dy *= m;
      dz *= m;
      this.vel[j] = (o.vel?.x ?? 0) + dx;
      this.vel[j + 1] = (o.vel?.y ?? 0) + dy;
      this.vel[j + 2] = (o.vel?.z ?? 0) + dz;
      this.age[i] = 0;
      this.life[i] = l0 + Math.random() * (l1 - l0);
      this.s0[i] = sz0 * (0.8 + Math.random() * 0.4);
      this.s1[i] = sz1 * (0.8 + Math.random() * 0.4);
      this.c0[j] = cr; this.c0[j + 1] = cg; this.c0[j + 2] = cb;
      this.c1[j] = er; this.c1[j + 1] = eg; this.c1[j + 2] = eb;
      this.a0[i] = o.alpha ?? 1;
      this.grav[i] = o.gravity ?? 0;
      this.drag[i] = o.drag ?? 0;
    }
  }

  /** Advance the simulation. viewportH and fov (degrees) size the sprites. */
  update(dt: number, viewportH: number, fov: number) {
    this.mat.uniforms.pxScale.value = viewportH / (2 * Math.tan((fov * Math.PI) / 360));
    if (this.live === 0) return;
    let live = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.age[i] >= this.life[i]) {
        this.size[i] = 0;
        continue;
      }
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) {
        this.size[i] = 0;
        continue;
      }
      live++;
      const j = i * 3;
      const t = this.age[i] / this.life[i];
      const dk = Math.exp(-this.drag[i] * dt);
      this.vel[j] *= dk;
      this.vel[j + 1] = this.vel[j + 1] * dk + this.grav[i] * dt;
      this.vel[j + 2] *= dk;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      const q = i * 4;
      this.color[q] = this.c0[j] + (this.c1[j] - this.c0[j]) * t;
      this.color[q + 1] = this.c0[j + 1] + (this.c1[j + 1] - this.c0[j + 1]) * t;
      this.color[q + 2] = this.c0[j + 2] + (this.c1[j + 2] - this.c0[j + 2]) * t;
      this.color[q + 3] = this.a0[i] * Math.min(1, t * 8) * Math.pow(1 - t, 1.3);
    }
    this.live = live;
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.aSize.needsUpdate = true;
    g.attributes.aColor.needsUpdate = true;
  }

  clear() {
    this.age.fill(1);
    this.life.fill(0);
    this.size.fill(0);
    this.live = 0;
    this.points.geometry.attributes.aSize.needsUpdate = true;
  }

  dispose() {
    this.points.geometry.dispose();
    this.mat.dispose();
  }
}
