/** Unit portraits rendered from the 3D miniatures into cached data URLs. */
import * as THREE from 'three';
import type { RaceId } from '../core/data/races';
import { unitDef } from '../core/data/units';
import { unitFigure, baseDisc } from './models';

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene;
let camera: THREE.PerspectiveCamera;
const cache = new Map<string, string>();
const SIZE = 128;

function init() {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(SIZE, SIZE, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  scene = new THREE.Scene();
  const key = new THREE.DirectionalLight(0xfff2e0, 3);
  key.position.set(1.5, 2.5, 2.5);
  const rim = new THREE.DirectionalLight(0x9ab8ff, 1.6);
  rim.position.set(-2, 1.5, -2);
  scene.add(key, rim, new THREE.HemisphereLight(0xdde8ff, 0x3a2a20, 1.2));
  camera = new THREE.PerspectiveCamera(30, 1, 0.05, 20);
}

export function portrait(defId: string, owner: number, race?: RaceId): string {
  const key = `${defId}|${owner}|${race ?? ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  if (!renderer) init();
  const fig = unitFigure(defId, owner, race);
  const base = baseDisc(owner, 0.18);
  const root = new THREE.Group();
  root.add(base, fig);
  root.rotation.y = -0.5;
  scene.add(root);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const dist = Math.max(size.y, size.x * 0.9, 0.35) * 2.1;
  const big = (unitDef(defId).model.scale ?? 1) > 1.2;
  camera.position.set(center.x + dist * 0.35, center.y + dist * 0.25 + (big ? 0.05 : 0), center.z + dist);
  camera.lookAt(center.x, center.y + size.y * 0.05, center.z);
  renderer!.render(scene, camera);
  const url = renderer!.domElement.toDataURL('image/png');
  scene.remove(root);
  cache.set(key, url);
  return url;
}
