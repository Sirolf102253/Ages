/**
 * Photographic CC0 ground textures (see public/textures/CREDITS.md). The
 * terrain shader uses them as detail: each texture is divided by its own
 * average colour, so the world palette still decides what a hex looks like
 * while the photo supplies grain, patches and relief.
 */
import * as THREE from 'three';

export type GroundKind = 'ground' | 'dirt' | 'rock';

export interface GroundTexture {
  color: THREE.Texture;
  normal: THREE.Texture;
  /** Average linear colour of the colour map (filled in once it loads). */
  mean: THREE.Vector3;
}

let cache: Record<GroundKind, GroundTexture> | null = null;

/** Building surfaces, sampled tri-planar on city models. */
export type SurfaceKind = 'brick' | 'stone' | 'slate' | 'plaster' | 'planks';
const surfaces = new Map<SurfaceKind, GroundTexture>();

function averageColor(img: CanvasImageSource, out: THREE.Vector3) {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  ctx.drawImage(img, 0, 0, 16, 16);
  const d = ctx.getImageData(0, 0, 16, 16).data;
  const lin = new THREE.Color();
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) {
    lin.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace);
    r += lin.r;
    g += lin.g;
    b += lin.b;
  }
  const n = d.length / 4;
  out.set(Math.max(0.02, r / n), Math.max(0.02, g / n), Math.max(0.02, b / n));
}

function loadPair(name: string): GroundTexture {
  const loader = new THREE.TextureLoader();
  const base = `${import.meta.env.BASE_URL}textures/`;
  const mean = new THREE.Vector3(0.25, 0.25, 0.25);
  const color = loader.load(`${base}${name}_color.jpg`, (t) => averageColor(t.image as CanvasImageSource, mean));
  color.colorSpace = THREE.SRGBColorSpace;
  const normal = loader.load(`${base}${name}_normal.jpg`);
  normal.colorSpace = THREE.NoColorSpace;
  for (const t of [color, normal]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
  }
  return { color, normal, mean };
}

/** Load every building surface up front, so one-shot renders (portraits) aren't drawn before they arrive. */
export async function preloadSurfaces(): Promise<void> {
  const kinds: SurfaceKind[] = ['brick', 'stone', 'slate', 'plaster', 'planks'];
  const base = `${import.meta.env.BASE_URL}textures/`;
  const loader = new THREE.TextureLoader();
  await Promise.all(
    kinds.map(async (kind) => {
      if (surfaces.has(kind)) return;
      try {
        const [color, normal] = await Promise.all([loader.loadAsync(`${base}${kind}_color.jpg`), loader.loadAsync(`${base}${kind}_normal.jpg`)]);
        color.colorSpace = THREE.SRGBColorSpace;
        normal.colorSpace = THREE.NoColorSpace;
        for (const t of [color, normal]) {
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.anisotropy = 8;
        }
        const mean = new THREE.Vector3(0.25, 0.25, 0.25);
        averageColor(color.image as CanvasImageSource, mean);
        surfaces.set(kind, { color, normal, mean });
      } catch {
        /* fall back to lazy loading */
      }
    }),
  );
}

export function surfaceTexture(kind: SurfaceKind): GroundTexture {
  let t = surfaces.get(kind);
  if (!t) {
    t = loadPair(kind);
    surfaces.set(kind, t);
  }
  return t;
}

export function groundTextures(): Record<GroundKind, GroundTexture> {
  if (cache) return cache;
  const loader = new THREE.TextureLoader();
  const base = `${import.meta.env.BASE_URL}textures/`;
  const make = (name: GroundKind): GroundTexture => {
    const mean = new THREE.Vector3(0.25, 0.25, 0.25);
    const color = loader.load(`${base}${name}_color.jpg`, (t) => averageColor(t.image as CanvasImageSource, mean));
    color.colorSpace = THREE.SRGBColorSpace;
    const normal = loader.load(`${base}${name}_normal.jpg`);
    normal.colorSpace = THREE.NoColorSpace;
    for (const t of [color, normal]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
    }
    return { color, normal, mean };
  };
  cache = { ground: make('ground'), dirt: make('dirt'), rock: make('rock') };
  return cache;
}
