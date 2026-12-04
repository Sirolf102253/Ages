/**
 * Renderer, camera rig and post-processing. One Engine renders whichever
 * scene is active (strategic plane or tactical battle).
 */
import * as THREE from 'three';
import { ResolutionGovernor } from './resolution';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

export type Quality = 'low' | 'medium' | 'high';

/** Final colour grade applied after tone mapping. */
export interface Grade {
  tint: [number, number, number];
  lift: [number, number, number];
  saturation: number;
  contrast: number;
  vignette: number;
  grain: number;
  /** Bleach bypass: a silver-retained, high-contrast, drained look (0 = off). */
  bleach?: number;
  /** Split toning: multipliers for the shadows and the highlights. */
  shadows?: [number, number, number];
  highlights?: [number, number, number];
}

export const NEUTRAL_GRADE: Grade = { tint: [1, 1, 1], lift: [0, 0, 0], saturation: 1, contrast: 1, vignette: 0.3, grain: 0.02 };

export interface SceneLook {
  exposure: number;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  grade?: Grade;
}

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    tint: { value: new THREE.Vector3(1, 1, 1) },
    lift: { value: new THREE.Vector3(0, 0, 0) },
    saturation: { value: 1 },
    contrast: { value: 1 },
    vignette: { value: 0.3 },
    grain: { value: 0.02 },
    bleach: { value: 0 },
    shadows: { value: new THREE.Vector3(1, 1, 1) },
    highlights: { value: new THREE.Vector3(1, 1, 1) },
    time: { value: 0 },
    aspect: { value: 1 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 tint; uniform vec3 lift; uniform float saturation; uniform float contrast; uniform float vignette; uniform float grain; uniform float bleach; uniform vec3 shadows; uniform vec3 highlights; uniform float time; uniform float aspect; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec4 src = texture2D(tDiffuse, vUv);
      vec3 c = src.rgb * tint;
      c += lift * (1.0 - c);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, saturation);
      // Pivot near display mid-grey so contrast doesn't simply darken a dim scene.
      c = (c - 0.42) * contrast + 0.42;
      float bl = dot(clamp(c, 0.0, 1.0), vec3(0.2126, 0.7152, 0.0722));
      vec3 ov = mix(2.0 * c * bl, 1.0 - 2.0 * (1.0 - c) * (1.0 - bl), step(0.5, bl));
      c = mix(c, ov, bleach);
      c *= mix(shadows, highlights, smoothstep(0.05, 0.75, bl));
      vec2 d = (vUv - 0.5) * vec2(aspect, 1.0);
      c *= 1.0 - vignette * smoothstep(0.35, 1.05, length(d) * 1.25);
      c += (h(vUv * 1000.0 + time) - 0.5) * grain;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), src.a);
    }`,
};

export class CameraRig {
  target = new THREE.Vector3();
  goal = new THREE.Vector3();
  distance = 22;
  goalDistance = 22;
  yaw = 0;
  goalYaw = 0;
  minDistance = 6;
  maxDistance = 48;
  bounds = new THREE.Box2(new THREE.Vector2(-1e9, -1e9), new THREE.Vector2(1e9, 1e9));
  /** Pitch interpolates between these as you zoom (radians from horizontal). */
  pitchNear = 0.78;
  pitchFar = 1.12;
  heightAt: (x: number, z: number) => number = () => 0;
  /** Current shake amplitude in world units; decays on its own. */
  private shakeAmp = 0;
  private shakeT = 0;

  constructor(readonly camera: THREE.PerspectiveCamera) {}

  /** Jolt the camera, e.g. for a shell burst. Respects the reduced-motion setting. */
  shake(amount: number) {
    if (CameraRig.reduceMotion) return;
    this.shakeAmp = Math.min(0.5, Math.max(this.shakeAmp, amount));
  }

  static reduceMotion = false;

  /**
   * A brief push in toward a point (a killing blow, a shell landing), the
   * eye drawn a little toward it and the frame tightening, then easing back.
   * Respects the reduced-motion setting.
   */
  punch(at: THREE.Vector3, amount = 1) {
    if (CameraRig.reduceMotion) return;
    if (amount < this.punchAmp * 0.6) return;
    this.punchAmp = Math.min(1.5, amount);
    this.punchT = 0;
    this.punchAt.copy(at);
  }
  private punchAmp = 0;
  private punchT = 0;
  private punchAt = new THREE.Vector3();

  pitch(): number {
    const t = (this.distance - this.minDistance) / (this.maxDistance - this.minDistance);
    return this.pitchNear + (this.pitchFar - this.pitchNear) * Math.max(0, Math.min(1, t));
  }

  jumpTo(x: number, z: number) {
    this.goal.set(x, 0, z);
    this.clamp();
    this.target.copy(this.goal);
  }

  panTo(x: number, z: number) {
    this.goal.set(x, 0, z);
    this.clamp();
  }

  panBy(dx: number, dz: number) {
    // Move relative to camera yaw.
    const c = Math.cos(this.goalYaw);
    const s = Math.sin(this.goalYaw);
    this.goal.x += dx * c - dz * s;
    this.goal.z += dx * s + dz * c;
    this.clamp();
  }

  zoomBy(f: number) {
    this.goalDistance = Math.max(this.minDistance, Math.min(this.maxDistance, this.goalDistance * f));
  }

  clamp() {
    this.goal.x = Math.max(this.bounds.min.x, Math.min(this.bounds.max.x, this.goal.x));
    this.goal.z = Math.max(this.bounds.min.y, Math.min(this.bounds.max.y, this.goal.z));
  }

  update(dt: number) {
    const k = 1 - Math.exp(-dt * 9);
    this.target.lerp(this.goal, k);
    this.distance += (this.goalDistance - this.distance) * k;
    this.yaw += (this.goalYaw - this.yaw) * k;
    const ground = Math.max(0, this.heightAt(this.target.x, this.target.z));
    this.target.y += (ground - this.target.y) * k;
    const p = this.pitch();
    // A punch: quick in (0.08 s), slow out (0.5 s).
    let pk = 0;
    if (this.punchAmp > 0) {
      this.punchT += dt;
      const t = this.punchT;
      pk = this.punchAmp * (t < 0.08 ? t / 0.08 : Math.max(0, 1 - (t - 0.08) / 0.5) ** 2);
      if (t > 0.6) this.punchAmp = 0;
    }
    const look = pk > 0 ? this.target.clone().lerp(this.punchAt.clone().setY(this.target.y), 0.12 * pk) : this.target;
    const off = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(p), Math.sin(p), Math.cos(this.yaw) * Math.cos(p)).multiplyScalar(this.distance * (1 - 0.06 * pk));
    this.camera.position.copy(look).add(off);
    this.camera.lookAt(look);
    if (this.shakeAmp > 0.002) {
      this.shakeT += dt;
      const a = this.shakeAmp;
      const t = this.shakeT * 38;
      this.camera.position.x += Math.sin(t * 1.1) * a;
      this.camera.position.y += Math.sin(t * 1.7 + 1.3) * a * 0.6;
      this.camera.position.z += Math.cos(t * 0.9 + 0.4) * a;
      this.shakeAmp *= Math.exp(-dt * 7);
    } else this.shakeAmp = 0;
  }
}

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  readonly rig: CameraRig;
  scene: THREE.Scene = new THREE.Scene();
  private composer!: EffectComposer;
  private renderPass!: RenderPass;
  private bloom!: UnrealBloomPass;
  private gtao: GTAOPass | null = null;
  private smaa: SMAAPass | null = null;
  private output!: OutputPass;
  private grade!: ShaderPass;
  private clock = new THREE.Clock();
  private frameHooks: ((dt: number, t: number) => void)[] = [];
  quality: Quality;
  look: SceneLook = { exposure: 1, bloomStrength: 0.4, bloomRadius: 0.5, bloomThreshold: 0.85 };
  running = false;
  /** Skip drawing while a full-screen 2D view (the Empire map) covers the canvas. */
  idle = false;
  elapsed = 0;
  /** The graphics driver WebGL is running on, and whether it's a CPU fallback. */
  readonly gpu: { renderer: string; software: boolean };
  /** Smoothed frames per second (real time, not clamped). */
  fps = 60;
  dynamicResolution = true;
  private fpsWindow: number[] = [];
  private governor?: ResolutionGovernor;

  /** Fraction of the native resolution we render at (dynamic resolution). */
  get renderScale(): number {
    return this.governor?.scale ?? 1;
  }

  set renderScale(v: number) {
    if (!this.governor) return;
    if (v >= 1) this.governor.reset();
    else this.governor.scale = v;
  }

  /**
   * Main-thread work that is not drawing (an AI turn, building a world):
   * frames during it are not held against the graphics card.
   */
  beginBusy(): void {
    this.governor?.beginBusy();
  }

  endBusy(): void {
    this.governor?.endBusy();
  }

  constructor(readonly canvas: HTMLCanvasElement, quality: Quality = 'medium') {
    this.quality = quality;
    try {
      CameraRig.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      /* no matchMedia */
    }
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = quality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.gpu = Engine.detectGpu(this.renderer);
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.5, 400);
    this.rig = new CameraRig(this.camera);
    this.buildComposer();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  private buildComposer() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), { type: THREE.HalfFloatType, samples: this.quality === 'high' ? 4 : 0 });
    this.composer = new EffectComposer(this.renderer, target);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    if (this.quality === 'high') {
      this.gtao = new GTAOPass(this.scene, this.camera, size.x, size.y);
      this.gtao.blendIntensity = 0.75;
      // Overlays such as the fog-of-war cloud deck are not ground: kept in the
      // occlusion pass, they would hide the land beneath from it.
      const ao = this.gtao as unknown as { _overrideVisibility(): void; _visibilityCache: THREE.Object3D[]; scene: THREE.Scene };
      const hideLines = ao._overrideVisibility.bind(ao);
      ao._overrideVisibility = () => {
        hideLines();
        ao.scene.traverse((o) => {
          if (o.userData.noAO && o.visible) {
            o.visible = false;
            ao._visibilityCache.push(o);
          }
        });
      };
      this.composer.addPass(this.gtao);
    }
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), this.look.bloomStrength, this.look.bloomRadius, this.look.bloomThreshold);
    this.composer.addPass(this.bloom);
    this.output = new OutputPass();
    this.composer.addPass(this.output);
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    if (this.quality !== 'low') {
      this.smaa = new SMAAPass();
      this.composer.addPass(this.smaa);
    }
  }

  setQuality(q: Quality) {
    if (q === this.quality) return;
    this.quality = q;
    this.renderer.shadowMap.enabled = q !== 'low';
    this.composer.dispose();
    this.gtao = null;
    this.smaa = null;
    this.buildComposer();
    this.setScene(this.scene, this.look);
    this.resize();
  }

  setScene(scene: THREE.Scene, look: Partial<SceneLook> = {}) {
    this.scene = scene;
    this.look = { ...this.look, grade: undefined, ...look };
    this.renderPass.scene = scene;
    if (this.gtao) this.gtao.scene = scene;
    this.renderer.toneMappingExposure = this.look.exposure;
    this.bloom.strength = this.look.bloomStrength;
    this.bloom.radius = this.look.bloomRadius;
    this.bloom.threshold = this.look.bloomThreshold;
    const g = this.look.grade ?? NEUTRAL_GRADE;
    const u = this.grade.uniforms;
    u.tint.value.set(...g.tint);
    u.lift.value.set(...g.lift);
    u.saturation.value = g.saturation;
    u.contrast.value = g.contrast;
    u.vignette.value = g.vignette;
    u.grain.value = this.quality === 'low' ? 0 : g.grain;
    u.bleach.value = g.bleach ?? 0;
    u.shadows.value.set(...(g.shadows ?? [1, 1, 1]));
    u.highlights.value.set(...(g.highlights ?? [1, 1, 1]));
  }

  onFrame(fn: (dt: number, t: number) => void): () => void {
    this.frameHooks.push(fn);
    return () => {
      this.frameHooks = this.frameHooks.filter((f) => f !== fn);
    };
  }

  static detectGpu(r: THREE.WebGLRenderer): { renderer: string; software: boolean } {
    let renderer = 'unknown';
    try {
      const gl = r.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      renderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    } catch {
      /* not available */
    }
    return { renderer, software: /swiftshader|llvmpipe|softpipe|software|basic render|lavapipe/i.test(renderer) };
  }

  /** Track real frame times (for the F3 readout); let the governor adjust the render resolution. */
  private trackFrame(realDt: number) {
    if (realDt <= 0 || realDt > 1) return;
    this.fpsWindow.push(realDt);
    if (this.fpsWindow.length > 60) this.fpsWindow.shift();
    const avg = this.fpsWindow.reduce((a, b) => a + b, 0) / this.fpsWindow.length;
    this.fps = 1 / avg;
    if (!this.dynamicResolution || this.idle) return;
    this.governor ??= new ResolutionGovernor(this.gpu.software ? 0.5 : 0.7);
    if (this.governor.frame(realDt) != null) this.resize();
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality === 'high' ? 2 : this.quality === 'medium' ? 1.25 : 1) * this.renderScale;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    if (this.grade) this.grade.uniforms.aspect.value = this.camera.aspect;
  }

  renderOnce(dt = 0.016) {
    this.elapsed += dt;
    this.grade.uniforms.time.value = this.elapsed % 100;
    for (const f of this.frameHooks) f(dt, this.elapsed);
    this.rig.update(dt);
    this.composer.render(dt);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.clock.start();
    const loop = () => {
      if (!this.running) return;
      const real = this.clock.getDelta();
      this.trackFrame(real);
      const dt = Math.min(0.1, real);
      if (!this.idle) this.renderOnce(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /** Screen → normalised device coordinates. */
  ndc(clientX: number, clientY: number): THREE.Vector2 {
    const r = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  }

  /** Intersect a screen ray with a height field (iterative refinement). */
  pickGround(clientX: number, clientY: number, heightAt: (x: number, z: number) => number): THREE.Vector3 | null {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(this.ndc(clientX, clientY), this.camera);
    const o = ray.ray.origin;
    const d = ray.ray.direction;
    if (Math.abs(d.y) < 1e-4) return null;
    let y = 0;
    let p = new THREE.Vector3();
    for (let i = 0; i < 6; i++) {
      const t = (y - o.y) / d.y;
      if (t < 0) return null;
      p = o.clone().addScaledVector(d, t);
      y = Math.max(0, heightAt(p.x, p.z));
    }
    return p;
  }

  /** World → CSS pixel coordinates (for HTML labels). */
  project(v: THREE.Vector3): { x: number; y: number; visible: boolean } {
    const p = v.clone().project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    return { x: ((p.x + 1) / 2) * r.width + r.left, y: ((1 - p.y) / 2) * r.height + r.top, visible: p.z < 1 && p.z > -1 && Math.abs(p.x) < 1.2 && Math.abs(p.y) < 1.2 };
  }
}
