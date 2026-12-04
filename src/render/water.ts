/**
 * Animated water: wind ripples, a fresnel reflection of the sky, sun glints,
 * depth tint, foam that rolls in on the shore, and fog of war.
 */
import * as THREE from 'three';
import { NOISE_GLSL, type WorldUniforms } from './shaders';

/** How each world's water looks: the Surface's grey sea, or the Lightless Sea below. */
interface WaterLook {
  shallow: [number, number, number];
  deep: [number, number, number];
  /** What the water mirrors: the horizon, overhead, and the clouds in it. */
  skyLow: [number, number, number];
  skyHigh: [number, number, number];
  skyCloud: [number, number, number];
  reflect: number;
  roughness: number;
  glint: [number, number, number];
  foam: [number, number, number];
}

const LOOKS: Record<'sea' | 'lightless', WaterLook> = {
  sea: {
    shallow: [0.13, 0.2, 0.17],
    deep: [0.03, 0.065, 0.075],
    skyLow: [0.42, 0.45, 0.46],
    skyHigh: [0.2, 0.23, 0.26],
    skyCloud: [0.5, 0.5, 0.49],
    reflect: 1,
    roughness: 0.32,
    glint: [1.6, 1.45, 1.2],
    foam: [0.66, 0.66, 0.62],
  },
  lightless: {
    shallow: [0.07, 0.1, 0.1],
    deep: [0.012, 0.02, 0.026],
    skyLow: [0.22, 0.07, 0.04],
    skyHigh: [0.05, 0.02, 0.02],
    skyCloud: [0.3, 0.1, 0.05],
    reflect: 0.8,
    // Rougher, so the lava-light spreads into a sheen instead of hot blotches.
    roughness: 0.55,
    glint: [0.62, 0.24, 0.13],
    foam: [0.32, 0.34, 0.33],
  },
};

const v3 = (c: [number, number, number]) => `vec3(${c.map((x) => x.toFixed(3)).join(', ')})`;

/**
 * The water sits on the terrain's own lattice and knows its depth from the terrain's own
 * heights, so the foam and the shallows follow the shoreline the ground actually draws.
 */
export function buildWater(terrain: THREE.Mesh, u: WorldUniforms, kind: 'sea' | 'lightless' = 'sea'): THREE.Mesh {
  const look = LOOKS[kind];
  const tPos = terrain.geometry.getAttribute('position') as THREE.BufferAttribute;
  const tIdx = terrain.geometry.getIndex()!;
  const count = tPos.count;
  const pos = new Float32Array(count * 3);
  const depth = new Float32Array(count);
  for (let k = 0; k < count; k++) {
    pos[k * 3] = tPos.getX(k);
    pos[k * 3 + 2] = tPos.getZ(k);
    depth[k] = -tPos.getY(k);
  }
  const idx: number[] = [];
  for (let i = 0; i < tIdx.count; i += 3) {
    const a = tIdx.getX(i), b = tIdx.getX(i + 1), c = tIdx.getX(i + 2);
    // Skip ground well above the water.
    if (depth[a] < -0.25 && depth[b] < -0.25 && depth[c] < -0.25) continue;
    idx.push(a, b, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('depth', new THREE.BufferAttribute(depth, 1));
  geo.setAttribute('hexIdx', terrain.geometry.getAttribute('hexIdx'));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: look.roughness, metalness: 0.0, transparent: true });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute float depth; attribute float hexIdx;
uniform sampler2D fogTex; uniform vec2 mapSize; uniform float time;
varying float vDepth; varying float vFog; varying vec3 vWorldP;
float fetchFog(float idx){ if (idx < -0.5) return 0.5; int i = int(idx + 0.5); int w = int(mapSize.x); return texelFetch(fogTex, ivec2(i - (i / w) * w, i / w), 0).r; }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
// A slow swell, dying away in the shallows.
transformed.y += (sin(position.x * 0.7 + position.z * 0.3 + time * 0.9) * 0.022 + cos(position.z * 0.9 - position.x * 0.2 + time * 0.7) * 0.018) * smoothstep(0.0, 0.5, depth);`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
vDepth = depth; vFog = fetchFog(hexIdx); vWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float time; uniform vec3 unexplored; uniform float memoryLift;
varying float vDepth; varying float vFog; varying vec3 vWorldP;
${NOISE_GLSL}
vec3 waterN;
float wFoam;
// Slope of one train of waves running along d: (wavelength, speed, steepness).
vec2 waveSlope(vec2 p, vec2 d, float len, float speed, float steep) {
  float k = 6.2832 / len;
  float ph = k * dot(d, p) - speed * k * time;
  // Sharpened crests: wind waves are peaked, not sinusoidal.
  float c = cos(ph);
  return d * steep * c * (0.6 + 0.4 * sin(ph));
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float d = clamp(vDepth / 0.9, 0.0, 1.0);
  float n = fbm2(vWorldP.xz * 0.9 + vec2(time * 0.05, time * 0.03));
  // Murk and silt in patches, darker in the deep.
  vec3 shallow = ${v3(look.shallow)} * (0.85 + 0.3 * n);
  vec3 deep = ${v3(look.deep)} * (0.9 + 0.2 * n);
  diffuseColor.rgb = mix(shallow, deep, smoothstep(0.0, 0.55, d));
  // Foam: a lip on the beach, and lines of surf rolling in towards it.
  float shore = 1.0 - smoothstep(0.0, 0.5, vDepth);
  float lip = 1.0 - smoothstep(0.0, 0.06 + n * 0.05, vDepth);
  float rollers = smoothstep(0.86, 0.99, sin(vDepth * 30.0 + time * 1.7 + n * 9.0)) * (1.0 - smoothstep(0.0, 0.22, vDepth))
    * smoothstep(0.42, 0.68, fbm2(vWorldP.xz * 1.7 + vec2(time * 0.1, -time * 0.05)));
  float flecks = smoothstep(0.8, 0.9, fbm2(vWorldP.xz * 2.6 - vec2(time * 0.12, time * 0.07))) * 0.35;
  wFoam = clamp(lip * (0.55 + 0.45 * n) + rollers * (0.35 + 0.65 * fbm2(vWorldP.xz * 3.0 + time * 0.2)) + flecks * (1.0 - d * 0.6), 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, ${v3(look.foam)}, wFoam * 0.85);
  // See-through shallows over the beach; the deep is opaque.
  diffuseColor.a = mix(0.76, 0.97, smoothstep(0.0, 0.35, d)) + wFoam * 0.3;
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec2 p = vWorldP.xz;
  vec2 s = vec2(0.0);
  s += waveSlope(p, normalize(vec2(0.86, 0.5)), 2.6, 0.55, 0.13);
  s += waveSlope(p, normalize(vec2(0.3, 0.95)), 1.45, 0.42, 0.11);
  s += waveSlope(p, normalize(vec2(-0.6, 0.8)), 0.9, 0.36, 0.08);
  s += waveSlope(p, normalize(vec2(0.95, -0.3)), 0.55, 0.3, 0.07);
  // Cat's-paws: gusts ruffle patches of the water.
  float gust = fbm2(p * 0.35 + vec2(time * 0.06, -time * 0.04));
  s *= 0.55 + 0.9 * gust;
  // Fine chop on top.
  vec2 q = p * 3.4 + vec2(time * 0.35, time * 0.22);
  // Central differences a texel wide (0.5 lattice units). Narrower ones fall inside a single
  // bilinear texel, where the slope is constant, and facet the water into visible squares.
  vec2 ex = vec2(0.5, 0.0);
  s += vec2(vnoise(q + ex) - vnoise(q - ex), vnoise(q + ex.yx) - vnoise(q - ex.yx)) * 0.07;
  // A finer, faster octave breaks highlights into glitter (and fades with the mips at a distance).
  vec2 q2 = p * 8.5 + vec2(-time * 0.5, time * 0.42);
  s += vec2(vnoise(q2 + ex) - vnoise(q2 - ex), vnoise(q2 + ex.yx) - vnoise(q2 - ex.yx)) * 0.05;
  // Calmer right on the beach.
  s *= smoothstep(0.0, 0.25, vDepth) * 0.7 + 0.3;
  waterN = normalize(vec3(-s.x, 1.0, -s.y));
  normal = normalize((viewMatrix * vec4(waterN, 0.0)).xyz);
}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
{
  vec3 c = gl_FragColor.rgb;
  // The sky (or the cavern roof) in the water, strongest at a glancing look.
  vec3 V = normalize(cameraPosition - vWorldP);
  vec3 R = reflect(-V, waterN);
  float ndv = max(dot(waterN, V), 0.0);
  float fres = 0.1 + 0.55 * pow(1.0 - ndv, 3.0);
  vec3 sky = mix(${v3(look.skyLow)}, ${v3(look.skyHigh)}, smoothstep(0.0, 0.9, R.y));
  // Clouds reflect off a softened surface: the full ripple normal makes the lookup jump
  // between neighbouring pixels, and the texture then drops to a coarse, blocky mip.
  vec3 Rc = reflect(-V, normalize(mix(vec3(0.0, 1.0, 0.0), waterN, 0.3)));
  float cl = fbm5(Rc.xz / max(Rc.y, 0.25) * 1.8 + vec2(time * 0.02, time * 0.012));
  sky = mix(sky, ${v3(look.skyCloud)}, smoothstep(0.42, 0.75, cl) * 0.8);
  c = mix(c, sky, fres * ${look.reflect.toFixed(2)} * (1.0 - wFoam * 0.7));
  // Glints where the ripples catch the bright sky ahead (the sun itself is behind the onlooker).
  vec3 L = normalize(vec3(-0.25, 0.42, -0.87));
  float spec = pow(max(dot(R, L), 0.0), 220.0) * 2.2 + pow(max(dot(R, L), 0.0), 24.0) * 0.08;
  c += ${v3(look.glint)} * spec * (1.0 - wFoam) * smoothstep(0.02, 0.3, vDepth);
  gl_FragColor.a = clamp(gl_FragColor.a + spec * 0.5, 0.0, 1.0);
  // Fog of war.
  float fv = vFog;
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 dim = mix(vec3(lum), c, 0.3) * 0.42 * (1.0 + 0.1 * memoryLift) + unexplored * memoryLift * 0.8 * (1.0 - smoothstep(0.0, 0.07, lum));
  float cloud = fbm2(vWorldP.xz * 0.35 + vec2(time * 0.03, time * 0.017));
  vec3 mist = unexplored * (0.7 + 0.6 * cloud);
  c = fv < 0.5 ? mix(mist, dim, smoothstep(0.0, 0.5, fv)) : mix(dim, c, smoothstep(0.5, 1.0, fv));
  gl_FragColor.rgb = c;
  gl_FragColor.a = mix(1.0, gl_FragColor.a, step(0.25, fv));
}`);
  };
  mat.customProgramCacheKey = () => 'water-' + kind;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  mesh.name = 'water';
  return mesh;
}
