/**
 * GLSL snippets and material patching. We extend MeshStandardMaterial via
 * onBeforeCompile so terrain and props keep physically based lighting and
 * shadows while gaining fog of war, hex overlays and glow.
 */
import * as THREE from 'three';

export const NOISE_GLSL = /* glsl */ `
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm2(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*vnoise(p); p*=2.03; a*=0.5; } return s; }
`;

/** Shared uniforms for one plane's world materials. */
export interface WorldUniforms {
  fogTex: { value: THREE.DataTexture };
  overlayTex: { value: THREE.DataTexture };
  mapSize: { value: THREE.Vector2 };
  time: { value: number };
  gridAlpha: { value: number };
  unexplored: { value: THREE.Color };
  glowColor: { value: THREE.Color };
  /** 1 on worlds with a sky: drifting cloud shadows darken the ground. */
  cloudShadow: { value: number };
  /** Strength of procedural surface detail (speckle, bump, strata). */
  detail: { value: number };
  /** Mud (Surface) or ash (Hollow Earth) smeared over flat ground. */
  mud: { value: THREE.Color };
  mudAmount: { value: number };
}

export function makeWorldUniforms(w: number, h: number, unexplored: number, glow: number): WorldUniforms {
  const fog = new THREE.DataTexture(new Uint8Array(w * h * 4), w, h, THREE.RGBAFormat);
  fog.needsUpdate = true;
  const ov = new THREE.DataTexture(new Uint8Array(w * h * 4), w, h, THREE.RGBAFormat);
  ov.needsUpdate = true;
  return {
    fogTex: { value: fog },
    overlayTex: { value: ov },
    mapSize: { value: new THREE.Vector2(w, h) },
    time: { value: 0 },
    gridAlpha: { value: 0.35 },
    unexplored: { value: new THREE.Color(unexplored) },
    glowColor: { value: new THREE.Color(glow) },
    cloudShadow: { value: 0 },
    detail: { value: 1 },
    mud: { value: new THREE.Color(0x30281e) },
    mudAmount: { value: 0 },
  };
}

const FOG_FETCH = /* glsl */ `
float fetchFog(float idx){
  if (idx < -0.5) return 0.5;
  int i = int(idx + 0.5);
  int w = int(mapSize.x);
  return texelFetch(fogTex, ivec2(i - (i / w) * w, i / w), 0).r;
}
`;

const FOG_APPLY = /* glsl */ `
{
  float fv = vFog;
  vec3 c = gl_FragColor.rgb;
  if (cloudShadow > 0.5) {
    float cs = smoothstep(0.5, 0.7, fbm2(vWorldP.xz * 0.065 + vec2(time * 0.011, time * 0.006)));
    c *= 1.0 - 0.3 * cs;
  }
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 dim = mix(vec3(lum), c, 0.3) * 0.5;
  float cloud = fbm2(vWorldP.xz * 0.35 + vec2(time * 0.03, time * 0.017));
  vec3 mist = unexplored * (0.7 + 0.6 * cloud);
  c = fv < 0.5 ? mix(mist, dim, smoothstep(0.0, 0.5, fv)) : mix(dim, c, smoothstep(0.5, 1.0, fv));
  gl_FragColor.rgb = c;
}
`;

/**
 * Patch a standard material with world features.
 * opts.terrain: hex grid + overlays + per-vertex glow; opts.instanced: per-instance hex for fog.
 */
export function patchWorldMaterial(
  mat: THREE.MeshStandardMaterial,
  u: WorldUniforms,
  opts: { terrain?: boolean; instanced?: boolean; glow?: boolean; discardUnexplored?: boolean; voidClip?: number } = {},
) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    const hexAttr = opts.instanced ? 'instHex' : 'hexIdx';
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float ${hexAttr};
${opts.glow ? 'attribute float glow; varying float vGlow;' : ''}
uniform sampler2D fogTex;
uniform vec2 mapSize;
varying float vFog;
varying vec3 vWorldP;
${FOG_FETCH}`,
      )
      .replace(
        '#include <fog_vertex>',
        `#include <fog_vertex>
vFog = fetchFog(${hexAttr});
${opts.glow ? 'vGlow = glow;' : ''}
#ifdef USE_INSTANCING
vWorldP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#else
vWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;
#endif`,
      );

    let frag = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
uniform sampler2D overlayTex;
uniform vec2 mapSize;
uniform float time;
uniform float gridAlpha;
uniform vec3 unexplored;
uniform vec3 glowColor;
uniform float cloudShadow;
uniform float detail;
uniform vec3 mud;
uniform float mudAmount;
varying float vFog;
varying vec3 vWorldP;
${opts.glow ? 'varying float vGlow;' : ''}
${NOISE_GLSL}
vec4 hexInfo(vec2 p, out ivec2 cell){
  float q = 0.57735027 * p.x - 0.33333333 * p.y;
  float r = 0.66666667 * p.y;
  vec3 cube = vec3(q, r, -q - r);
  vec3 rc = floor(cube + 0.5);
  vec3 d = abs(rc - cube);
  if (d.x > d.y && d.x > d.z) rc.x = -rc.y - rc.z; else if (d.y > d.z) rc.y = -rc.x - rc.z;
  vec2 ctr = vec2(1.7320508 * (rc.x + rc.y * 0.5), 1.5 * rc.y);
  vec2 l = p - ctr;
  float n = max(abs(l.x), max(abs(dot(l, vec2(0.5, 0.8660254))), abs(dot(l, vec2(-0.5, 0.8660254)))));
  int ir = int(rc.y);
  int iq = int(rc.x);
  cell = ivec2(iq + (ir - (ir & 1)) / 2, ir);
  return vec4(0.8660254 - n, l, 0.0);
}`,
    );

    if (opts.voidClip != null) {
      frag = frag.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nif (vWorldP.y < ${opts.voidClip.toFixed(2)}) discard;`);
    }
    if (opts.discardUnexplored) {
      frag = frag.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nif (vFog < 0.08) discard;`);
    }

    if (opts.terrain) {
      // Procedural surface detail: speckle, slope-aware rock strata and a fine bump.
      frag = frag.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec3 gn = normalize(cross(dFdx(vWorldP), dFdy(vWorldP)));
  float slope = 1.0 - abs(gn.y);
  float fine = vnoise(vWorldP.xz * 9.0);
  float broad = fbm2(vWorldP.xz * 1.6 + 7.3);
  diffuseColor.rgb *= mix(1.0, 0.88 + 0.16 * fine + 0.12 * (broad - 0.5), detail);
  float strata = 0.5 + 0.5 * sin(vWorldP.y * 24.0 + fbm2(vWorldP.xz * 1.3) * 7.0);
  float steep = smoothstep(0.32, 0.62, slope) * smoothstep(-0.3, 0.2, vWorldP.y);
  diffuseColor.rgb *= mix(1.0, 0.78 + 0.3 * strata, steep * detail);
  // Churned mud and ash on the flats, worst in the hollows.
  float m = fbm2(vWorldP.xz * 0.75 + 3.1) + 0.35 * vnoise(vWorldP.xz * 4.0);
  float flatGround = 1.0 - smoothstep(0.15, 0.4, slope);
  float low = 1.0 - smoothstep(0.05, 0.6, vWorldP.y);
  float mudMask = smoothstep(0.62, 0.95, m + 0.25 * low) * flatGround * mudAmount;
  diffuseColor.rgb = mix(diffuseColor.rgb, mud * (0.85 + 0.3 * fine), mudMask);
  // Wheel ruts and trampled tracks: thin dark streaks.
  float rut = smoothstep(0.035, 0.0, abs(fbm2(vWorldP.xz * 0.5 + 11.0) - 0.5)) * flatGround * mudAmount;
  diffuseColor.rgb *= 1.0 - 0.25 * rut;
}
{
  ivec2 cell;
  vec4 hi = hexInfo(vWorldP.xz, cell);
  float edge = hi.x;
  vec4 ov = vec4(0.0);
  if (cell.x >= 0 && cell.y >= 0 && cell.x < int(mapSize.x) && cell.y < int(mapSize.y)) ov = texelFetch(overlayTex, cell, 0);
  float line = 1.0 - smoothstep(0.0, 0.04, edge);
  float landMask = smoothstep(-0.45, -0.25, vWorldP.y);
  diffuseColor.rgb *= 1.0 - line * gridAlpha * landMask * step(0.25, vFog);
  // movement range (r), attackable (b), domain tint (a)
  float band = 1.0 - smoothstep(0.0, 0.12, edge);
  // Muted, chalk-and-blood map markings rather than bright UI colours.
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.72, 0.55), ov.r * (0.1 + 0.55 * band));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.07, 0.04), ov.b * (0.3 + 0.6 * band));
  // path (g = 1 this turn, 0.5 later)
  float pathDot = 1.0 - smoothstep(0.17, 0.24, length(hi.yz));
  vec3 pathCol = mix(vec3(0.5, 0.26, 0.12), vec3(0.88, 0.66, 0.26), step(0.75, ov.g));
  diffuseColor.rgb = mix(diffuseColor.rgb, pathCol, step(0.1, ov.g) * max(pathDot, band * 0.35));
  // hover/selected (a > 0.5 selected, 0.25 hover)
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.86, 0.66), step(0.1, ov.a) * band * (0.45 + 0.5 * step(0.5, ov.a)));
}`,
      );
    }

    if (opts.terrain) {
      frag = frag.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  vec2 bp = vWorldP.xz * 5.0;
  float e = 0.06;
  float b0 = vnoise(bp);
  float bx = vnoise(bp + vec2(e * 5.0, 0.0));
  float bz = vnoise(bp + vec2(0.0, e * 5.0));
  vec3 pert = vec3(b0 - bx, 0.0, b0 - bz) * 0.9 * detail;
  normal = normalize(normal + (viewMatrix * vec4(pert, 0.0)).xyz);
}`,
      );
    }

    if (opts.glow) {
      frag = frag.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
{
  float flow = fbm2(vWorldP.xz * 1.3 + vec2(time * 0.12, -time * 0.07));
  float pulse = 0.65 + 0.35 * sin(time * 1.7 + vWorldP.x * 0.7 + vWorldP.z * 0.5);
  totalEmissiveRadiance += glowColor * vGlow * (0.45 + 1.4 * flow * flow) * pulse * 1.5;
}`,
      );
    }

    frag = frag.replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${FOG_APPLY}`);
    shader.fragmentShader = frag;
  };
  mat.customProgramCacheKey = () => `world-${opts.terrain ? 1 : 0}-${opts.instanced ? 1 : 0}-${opts.glow ? 1 : 0}-${opts.discardUnexplored ? 1 : 0}-${opts.voidClip ?? 'n'}`;
}

/** Fill fog texture from a player's explored/visible arrays. */
export function writeFog(tex: THREE.DataTexture, explored: number[], visible: number[]) {
  const data = tex.image.data as Uint8Array;
  for (let i = 0; i < explored.length; i++) {
    const v = visible[i] ? 255 : explored[i] ? 128 : 0;
    data[i * 4] = v;
  }
  tex.needsUpdate = true;
}

export function revealAll(tex: THREE.DataTexture) {
  const data = tex.image.data as Uint8Array;
  for (let i = 0; i < data.length; i += 4) data[i] = 255;
  tex.needsUpdate = true;
}
