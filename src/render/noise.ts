/**
 * A precomputed, tileable noise texture shared by every world shader.
 *
 * Shaders used to evaluate value-noise and fBm with hashes for every pixel,
 * which made the terrain, clouds and aether sky very expensive. Now one
 * texture fetch returns the same kinds of noise, and mipmapping removes the
 * shimmer from fine grain:
 *   R  value noise              (period 256 lattice cells)
 *   G  4-octave fBm             (amplitudes 0.5 … 0.0625, like the old fbm2)
 *   B  5-octave fBm             (for clouds and the aether sky)
 * Sample with uv = p / 256 and RepeatWrapping.
 */
import * as THREE from 'three';

export const NOISE_PERIOD = 256;
const RES = 512;

let tex: THREE.DataTexture | null = null;

export function noiseTexture(): THREE.DataTexture {
  if (tex) return tex;
  const P = NOISE_PERIOD;
  // Deterministic lattice (a small LCG, so every run looks the same).
  const lat = new Float32Array(P * P);
  let seed = 0x9e3779b9;
  for (let i = 0; i < lat.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    lat[i] = seed / 4294967296;
  }
  const vn = (x: number, y: number): number => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    let fx = x - xi;
    let fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % P) + P) % P;
    const y0 = ((yi % P) + P) % P;
    const x1 = (x0 + 1) % P;
    const y1 = (y0 + 1) % P;
    const a = lat[y0 * P + x0];
    const b = lat[y0 * P + x1];
    const c = lat[y1 * P + x0];
    const d = lat[y1 * P + x1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  const data = new Uint8Array(RES * RES * 4);
  const k = P / RES;
  for (let j = 0; j < RES; j++) {
    for (let i = 0; i < RES; i++) {
      const x = i * k;
      const y = j * k;
      let f4 = 0;
      let f5 = 0;
      let amp = 0.5;
      let fr = 1;
      for (let o = 0; o < 5; o++) {
        const v = vn(x * fr + o * 17.3, y * fr + o * 31.7);
        if (o < 4) f4 += amp * v;
        f5 += amp * v;
        amp *= 0.5;
        fr *= 2;
      }
      const q = (j * RES + i) * 4;
      data[q] = Math.round(vn(x, y) * 255);
      data[q + 1] = Math.round(Math.min(1, f4) * 255);
      data[q + 2] = Math.round(Math.min(1, f5) * 255);
      data[q + 3] = 255;
    }
  }
  tex = new THREE.DataTexture(data, RES, RES, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** GLSL: texture-backed noise. Declares the `noiseTex` uniform. */
export const NOISE_TEX_GLSL = /* glsl */ `
uniform sampler2D noiseTex;
float vnoise(vec2 p){ return texture2D(noiseTex, p * 0.00390625).r; }
float fbm2(vec2 p){ return texture2D(noiseTex, p * 0.00390625).g; }
float fbm5(vec2 p){ return texture2D(noiseTex, p * 0.00390625).b; }
`;
