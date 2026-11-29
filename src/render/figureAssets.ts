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

export function figurePart(name: string): FigurePart | undefined {
  return parts?.get(name);
}

export function figureAssetsReady(): boolean {
  return !!parts;
}

/** Load figures.glb + figures.json. Never rejects: on failure the game uses primitive figures. */
export async function loadFigureAssets(): Promise<void> {
  try {
    const base = `${import.meta.env.BASE_URL}models/`;
    const [gltf, info] = await Promise.all([
      new GLTFLoader().loadAsync(`${base}figures.glb`),
      fetch(`${base}figures.json`).then((r) => r.json() as Promise<{ parts: Record<string, { anchors: Record<string, number[]> }> }>),
    ]);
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
    parts = out;
  } catch (e) {
    console.warn('Figure models unavailable, using simple figures.', e);
  }
}
