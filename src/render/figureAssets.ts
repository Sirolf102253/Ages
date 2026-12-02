/**
 * The figure parts library modelled in Blender (tools/blender/build_figures.py):
 * bodies in several outfits and poses, a head, hats, weapons and a horse,
 * plus anchor points (head, weapon grip, shield, saddle, seat) in figures.json.
 * Loaded once at start-up; models.ts assembles unit miniatures from it and
 * falls back to simple shapes if it isn't available.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface PartPiece {
  geo: THREE.BufferGeometry;
  /** Material role name from Blender (body, trim, skin, facing, owner, metal, glow, hide…) */
  role: string;
  color: THREE.Color;
  metalness: number;
  roughness: number;
}

export interface FigurePart {
  pieces: PartPiece[];
  anchors: Record<string, number[]>;
}

let parts: Map<string, FigurePart> | null = null;
let scenery: Map<string, THREE.BufferGeometry> | null = null;

/** A vertex-coloured scenery mesh (trees, shrubs) from scenery.glb, or undefined. */
export function sceneryGeo(name: string): THREE.BufferGeometry | undefined {
  return scenery?.get(name)?.clone();
}

export function figurePart(name: string): FigurePart | undefined {
  return parts?.get(name);
}

export function figureAssetsReady(): boolean {
  return !!parts;
}

type FigureInfo = { parts: Record<string, { anchors: Record<string, number[]> }> };

/** Use a parts library already in memory (tests read figures.glb from disk). */
export async function loadFigureAssetsFrom(glb: ArrayBuffer, info: FigureInfo): Promise<void> {
  parts = readParts(await new GLTFLoader().parseAsync(glb, ''), info);
}

function readParts(gltf: { scene: THREE.Object3D }, info: FigureInfo): Map<string, FigurePart> {
  const out = new Map<string, FigurePart>();
  gltf.scene.updateMatrixWorld(true);
  for (const node of gltf.scene.children) {
    const pieces: PartPiece[] = [];
    node.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const src = m.material as THREE.MeshStandardMaterial;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', m.geometry.getAttribute('position').clone());
      geo.setAttribute('normal', m.geometry.getAttribute('normal').clone());
      if (m.geometry.index) geo.setIndex(m.geometry.index.clone());
      geo.applyMatrix4(m.matrixWorld);
      pieces.push({ geo, role: src.name, color: src.color.clone(), metalness: src.metalness, roughness: src.roughness });
    });
    out.set(node.name, { pieces, anchors: info.parts[node.name]?.anchors ?? {} });
  }
  return out;
}

/** Load figures.glb + figures.json. Never rejects: on failure the game uses primitive figures. */
export async function loadFigureAssets(): Promise<void> {
  try {
    const base = `${import.meta.env.BASE_URL}models/`;
    const [gltf, info] = await Promise.all([
      new GLTFLoader().loadAsync(`${base}figures.glb`),
      fetch(`${base}figures.json`).then((r) => r.json() as Promise<FigureInfo>),
    ]);
    parts = readParts(gltf, info);
  } catch (e) {
    console.warn('Figure models unavailable, using simple figures.', e);
  }
  try {
    const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/scenery.glb`);
    gltf.scene.updateMatrixWorld(true);
    const out = new Map<string, THREE.BufferGeometry>();
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const src = m.geometry;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', src.getAttribute('position').clone());
      geo.setAttribute('normal', src.getAttribute('normal').clone());
      // vertex colours as plain RGB floats (glTF may store normalised RGBA)
      // Blender's exporter adds a blank COLOR_0; the painted layer arrives as COLOR_1.
      const c = src.getAttribute('color_1') ?? src.getAttribute('color');
      const rgb = new Float32Array(src.getAttribute('position').count * 3);
      for (let i = 0; i < rgb.length / 3; i++) {
        rgb[i * 3] = c ? c.getX(i) : 1;
        rgb[i * 3 + 1] = c ? c.getY(i) : 1;
        rgb[i * 3 + 2] = c ? c.getZ(i) : 1;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
      if (src.index) geo.setIndex(src.index.clone());
      geo.applyMatrix4(m.matrixWorld);
      out.set(m.name, geo.index ? geo.toNonIndexed() : geo);
    });
    scenery = out;
  } catch (e) {
    console.warn('Scenery models unavailable, using simple trees.', e);
  }
}
