/**
 * Animation lab (dev tool): a row of unit figures on a plain floor, with
 * buttons for each action. Served by the dev server at /tools/animlab/.
 *   ?units=albion_fusiliers,albion_lancers   which units (default: a spread)
 *   window.lab.pose(kind, u) / walk(on) / hit() / die() for scripted checks
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { loadFigureAssets } from '../../src/render/figureAssets';
import { unitFigure, baseDisc } from '../../src/render/models';
import { FigureAnimator, type ActKind } from '../../src/render/figureAnim';
import { projectile } from '../../src/render/battleView';

const DEFAULT = [
  'albion_fusiliers', 'albion_lancers', 'albion_thaumaturge', 'electorate_sturm', 'albion_maxim', 'electorate_howitzer',
];

async function main() {
  await loadFigureAssets();
  const params = new URLSearchParams(location.search);
  const ids = (params.get('units') ?? DEFAULT.join(',')).split(',').filter(Boolean);
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  document.body.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x3a3c40);
  const cam = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 100);
  const cols = Math.min(ids.length, Number(params.get('cols') ?? 6));
  const rows = Math.ceil(ids.length / cols);
  const gap = Number(params.get('gap') ?? 1.1);
  cam.position.set(0, 1.4 + rows * 0.4, 3.2 + cols * 0.35);
  const controls = new OrbitControls(cam, renderer.domElement);
  controls.target.set(0, 0.35, 0);
  controls.update();
  scene.add(new THREE.HemisphereLight(0xdde4ee, 0x3a3020, 1.4));
  const sun = new THREE.DirectionalLight(0xfff0e0, 2.6);
  sun.position.set(-3, 6, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
  scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: 0x5a5448, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  // ?proj: every kind of shot in flight, side by side.
  if (params.has('proj')) {
    ['arrow', 'bullet', 'shell', 'grenade', 'stone', 'fire', 'magic'].forEach((k, i) => {
      const p = projectile(k, k === 'fire' ? 0xff7a2a : k === 'magic' ? 0xc9a4ff : 0x8a8070, k === 'fire' || k === 'magic' || k === 'bullet');
      p.position.set((i - 3) * 0.5, 0.6, 0);
      p.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0.3, 0.4).normalize());
      p.scale.setScalar(2);
      scene.add(p);
    });
  }
  const anims: FigureAnimator[] = [];
  const figs: THREE.Object3D[] = [];
  ids.forEach((id, i) => {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const g = new THREE.Group();
    const fig = unitFigure(id, 0xb0302a);
    fig.scale.multiplyScalar(Number(params.get('scale') ?? 2.1));
    g.add(baseDisc(0xb0302a, 0.5), fig);
    g.position.set((c - (cols - 1) / 2) * gap, 0, (r - (rows - 1) / 2) * gap * 1.2);
    g.rotation.y = Number(params.get('turn') ?? 0.5);
    scene.add(g);
    figs.push(g);
    anims.push(new FigureAnimator(fig));
  });
  let frozen = params.has('freeze');
  const lab = {
    pose(kind: ActKind, u: number, sub = '') { for (const a of anims) a.pose(kind, u, sub); lab.step(0); },
    play(kind: ActKind, dur = 0.8, sub = '') { for (const a of anims) a.play(kind, dur, sub); },
    walk(on: boolean) { for (const a of anims) a.setMoving(on); },
    hit() { for (const a of anims) a.hit(1); },
    die() { for (const a of anims) a.die(); },
    phase(p: number, dt = 1) { for (const a of anims) { a.setMoving(true); (a as unknown as { move: number }).move = 1; (a as unknown as { phase: number }).phase = p; } lab.step(0); void dt; },
    step(dt: number) { for (const a of anims) a.update(dt); renderer.render(scene, cam); },
    freeze(on: boolean) { frozen = on; },
    turn(r: number) { for (const g of figs) g.rotation.y = r; lab.step(0); },
    view(x: number, y: number, z: number) { cam.position.set(x, y, z); controls.update(); lab.step(0); },
  };
  (window as unknown as { lab: typeof lab }).lab = lab;
  const ui = document.getElementById('ui')!;
  const btn = (label: string, fn: () => void) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = fn;
    ui.appendChild(b);
  };
  let walking = false;
  btn('walk', () => lab.walk((walking = !walking)));
  for (const k of ['melee', 'shoot', 'cast', 'throw', 'cheer', 'brace'] as ActKind[]) btn(k, () => lab.play(k, k === 'cheer' ? 1.6 : 0.9, k === 'shoot' ? 'bullet' : ''));
  btn('hit', () => lab.hit());
  btn('die', () => lab.die());
  let last = performance.now();
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (frozen) return;
    for (const a of anims) {
      if (walking) a.advance(dt * 1.2, dt);
      a.update(dt);
    }
    renderer.render(scene, cam);
  });
  (window as unknown as { labReady: boolean }).labReady = true;
}
void main();
