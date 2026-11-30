/** Animated water surface with depth tint, shore foam and fog of war. */
import * as THREE from 'three';
import { clampedHex, type TerrainField } from './terrain';
import { NOISE_GLSL, type WorldUniforms } from './shaders';

export function buildWater(field: TerrainField, u: WorldUniforms, step = 0.5, color = 0x1d5a7a): THREE.Mesh {
  const nx = Math.ceil((field.maxX - field.minX) / step) + 1;
  const nz = Math.ceil((field.maxZ - field.minZ) / step) + 1;
  const pos = new Float32Array(nx * nz * 3);
  const depth = new Float32Array(nx * nz);
  const hex = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    const x = field.minX + i * step;
    const z = field.minZ + j * step;
    pos[k * 3] = x;
    pos[k * 3 + 1] = 0;
    pos[k * 3 + 2] = z;
    depth[k] = -field.heightAt(x, z);
    hex[k] = clampedHex(field.grid, x, z);
  }
  const idx: number[] = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i;
    // Skip quads that are fully above ground.
    if (depth[a] < -0.25 && depth[a + 1] < -0.25 && depth[a + nx] < -0.25 && depth[a + nx + 1] < -0.25) continue;
    idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('depth', new THREE.BufferAttribute(depth, 1));
  geo.setAttribute('hexIdx', new THREE.BufferAttribute(hex, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.16, metalness: 0.1, transparent: true });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute float depth; attribute float hexIdx;
uniform sampler2D fogTex; uniform vec2 mapSize; uniform float time;
varying float vDepth; varying float vFog; varying vec3 vWorldP;
float fetchFog(float idx){ if (idx < -0.5) return 0.5; int i = int(idx + 0.5); int w = int(mapSize.x); return texelFetch(fogTex, ivec2(i - (i / w) * w, i / w), 0).r; }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
transformed.y += sin(position.x * 0.9 + time * 1.1) * 0.025 + cos(position.z * 1.2 + time * 0.8) * 0.02;`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
vDepth = depth; vFog = fetchFog(hexIdx); vWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float time; uniform vec3 unexplored;
varying float vDepth; varying float vFog; varying vec3 vWorldP;
${NOISE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  // Cold, oily, coal-stained water (blacker still on the Lightless Sea below).
  vec3 shallow = vec3(0.17, 0.24, 0.21) * ${color === 0x1d5a7a ? '1.0' : '0.4'};
  vec3 deep = vec3(0.025, 0.055, 0.065) * ${color === 0x1d5a7a ? '1.0' : '0.5'};
  float d = clamp(vDepth / 0.9, 0.0, 1.0);
  diffuseColor.rgb = mix(shallow, deep, d);
  float n = fbm2(vWorldP.xz * 1.6 + vec2(time * 0.15, time * 0.1));
  float foam = (1.0 - smoothstep(0.0, 0.16, vDepth)) * (0.6 + 0.4 * n);
  foam += smoothstep(0.78, 0.86, n) * 0.25 * (1.0 - d);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.6, 0.56), clamp(foam * 0.8, 0.0, 1.0));
  diffuseColor.a = mix(0.62, 0.92, d) + foam * 0.2;
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec2 p = vWorldP.xz;
  float e = 0.15;
  float h0 = fbm2(p * 1.3 + time * 0.2);
  float hx = fbm2((p + vec2(e, 0.0)) * 1.3 + time * 0.2);
  float hz = fbm2((p + vec2(0.0, e)) * 1.3 + time * 0.2);
  vec3 pert = vec3(h0 - hx, 0.0, h0 - hz) * 2.2;
  normal = normalize(normal + (viewMatrix * vec4(pert, 0.0)).xyz);
}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
{
  float fv = vFog;
  vec3 c = gl_FragColor.rgb;
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 dim = mix(vec3(lum), c, 0.3) * 0.42;
  float cloud = fbm2(vWorldP.xz * 0.35 + vec2(time * 0.03, time * 0.017));
  vec3 mist = unexplored * (0.7 + 0.6 * cloud);
  c = fv < 0.5 ? mix(mist, dim, smoothstep(0.0, 0.5, fv)) : mix(dim, c, smoothstep(0.5, 1.0, fv));
  gl_FragColor.rgb = c;
  gl_FragColor.a = mix(1.0, gl_FragColor.a, step(0.25, fv));
}`);
  };
  mat.customProgramCacheKey = () => 'water';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  mesh.name = 'water';
  return mesh;
}
