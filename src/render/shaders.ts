/**
 * GLSL snippets and material patching. We extend MeshStandardMaterial via
 * onBeforeCompile so terrain and props keep physically based lighting and
 * shadows while gaining fog of war, hex overlays and glow.
 */
import * as THREE from 'three';
import { groundTextures } from './textures';
import { NOISE_TEX_GLSL, noiseTexture } from './noise';

/** Noise for world shaders: texture lookups (see noise.ts), needs the `noiseTex` uniform. */
export const NOISE_GLSL = NOISE_TEX_GLSL;

/** Shared uniforms for one plane's world materials. */
export interface WorldUniforms {
  fogTex: { value: THREE.DataTexture };
  overlayTex: { value: THREE.DataTexture };
  mapSize: { value: THREE.Vector2 };
  time: { value: number };
  gridAlpha: { value: number };
  unexplored: { value: THREE.Color };
  /**
   * How much remembered (explored, out of sight) ground is lifted towards the unexplored colour,
   * so dark worlds stay legible from memory: 0 on the Surface.
   */
  memoryLift: { value: number };
  glowColor: { value: THREE.Color };
  /** 1 on worlds with a sky: drifting cloud shadows darken the ground. */
  cloudShadow: { value: number };
  /** Strength of procedural surface detail (speckle, bump, strata). */
  detail: { value: number };
  /** Mud (Surface) or ash (Hollow Earth) smeared over flat ground. */
  mud: { value: THREE.Color };
  mudAmount: { value: number };
  /** Photographic ground detail (colour + normal) and each colour map's average. */
  tGroundC: { value: THREE.Texture };
  tGroundN: { value: THREE.Texture };
  tDirtC: { value: THREE.Texture };
  tDirtN: { value: THREE.Texture };
  tRockC: { value: THREE.Texture };
  tRockN: { value: THREE.Texture };
  mGround: { value: THREE.Vector3 };
  mDirt: { value: THREE.Vector3 };
  mRock: { value: THREE.Vector3 };
  /** 0 disables the photographic detail (low quality). */
  texDetail: { value: number };
  noiseTex: { value: THREE.Texture };
}

export function makeWorldUniforms(w: number, h: number, unexplored: number, glow: number): WorldUniforms {
  const fog = new THREE.DataTexture(new Uint8Array(w * h * 4), w, h, THREE.RGBAFormat);
  fog.needsUpdate = true;
  const ov = new THREE.DataTexture(new Uint8Array(w * h * 4), w, h, THREE.RGBAFormat);
  ov.needsUpdate = true;
  const gt = groundTextures();
  return {
    fogTex: { value: fog },
    overlayTex: { value: ov },
    mapSize: { value: new THREE.Vector2(w, h) },
    time: { value: 0 },
    gridAlpha: { value: 0.35 },
    unexplored: { value: new THREE.Color(unexplored) },
    memoryLift: { value: 0 },
    glowColor: { value: new THREE.Color(glow) },
    cloudShadow: { value: 0 },
    detail: { value: 1 },
    mud: { value: new THREE.Color(0x30281e) },
    mudAmount: { value: 0 },
    tGroundC: { value: gt.ground.color },
    tGroundN: { value: gt.ground.normal },
    tDirtC: { value: gt.dirt.color },
    tDirtN: { value: gt.dirt.normal },
    tRockC: { value: gt.rock.color },
    tRockN: { value: gt.rock.normal },
    mGround: { value: gt.ground.mean },
    mDirt: { value: gt.dirt.mean },
    mRock: { value: gt.rock.mean },
    texDetail: { value: 1 },
    noiseTex: { value: noiseTexture() },
  };
}

/** Declarations for the photographic ground detail (terrain only). */
const TERRAIN_TEX_GLSL = /* glsl */ `
uniform sampler2D tGroundC;
uniform sampler2D tGroundN;
uniform sampler2D tDirtC;
uniform sampler2D tDirtN;
uniform sampler2D tRockC;
uniform sampler2D tRockN;
uniform vec3 mGround;
uniform vec3 mDirt;
uniform vec3 mRock;
uniform float texDetail;
varying vec2 vSurf;
vec3 gSurfW;
vec3 gTriW;
vec2 gUvA;
vec2 gUvB;
float gMixAB;
`;

const FOG_FETCH = /* glsl */ `
float fetchFog(float idx){
  if (idx < -0.5) return 0.5;
  int i = int(idx + 0.5);
  int w = int(mapSize.x);
  return texelFetch(fogTex, ivec2(i - (i / w) * w, i / w), 0).r;
}
`;

// Hexes explored but out of sight are dimmed; the markings on them should not be.
const MARKS_OVER_FOG = /* glsl */ `
if (vFog >= 0.25 && vFog < 0.999) gl_FragColor.rgb = mix(gl_FragColor.rgb, gOvCol * 0.62, gOvMark * (1.0 - smoothstep(0.5, 1.0, vFog)));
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
  // Remembered ground: grey and dim, but never lost in the dark of an unlit world.
  vec3 dim = mix(vec3(lum), c, 0.3) * 0.5 * (1.0 + 0.1 * memoryLift) + unexplored * memoryLift * (1.0 - smoothstep(0.0, 0.07, lum));
  if (fv < 0.5) {
    float cloud = fbm2(vWorldP.xz * 0.35 + vec2(time * 0.03, time * 0.017));
    vec3 mist = unexplored * (0.7 + 0.6 * cloud);
    c = mix(mist, dim, smoothstep(0.0, 0.5, fv));
  } else if (fv < 0.999) {
    c = mix(dim, c, smoothstep(0.5, 1.0, fv));
  }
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
${opts.terrain ? 'attribute vec2 surf; varying vec2 vSurf;' : ''}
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
${opts.terrain ? 'vSurf = surf;' : ''}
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
uniform float memoryLift;
uniform vec3 glowColor;
uniform float cloudShadow;
uniform float detail;
uniform vec3 mud;
uniform float mudAmount;
${opts.terrain ? TERRAIN_TEX_GLSL : ''}
varying float vFog;
varying vec3 vWorldP;
${opts.glow ? 'varying float vGlow;' : ''}
${NOISE_GLSL}
// Map markings (range edge, targets, path), kept to redraw over the dimming of hexes out of sight.
float gOvMark = 0.0;
vec3 gOvCol = vec3(0.0);
// The overlay of the hex across the edge of this one nearest to l (offset from its centre).
vec4 ovAcross(vec2 l, ivec2 cell){
  int k = int(floor(atan(l.y, l.x) / 1.0471976 + 0.5));
  k = (k + 6) % 6;
  ivec2 d = k == 0 ? ivec2(1, 0) : k == 1 ? ivec2(0, 1) : k == 2 ? ivec2(-1, 1) : k == 3 ? ivec2(-1, 0) : k == 4 ? ivec2(0, -1) : ivec2(1, -1);
  int r = cell.y;
  int q = cell.x - (r - (r & 1)) / 2 + d.x;
  r += d.y;
  ivec2 n = ivec2(q + (r - (r & 1)) / 2, r);
  if (n.x < 0 || n.y < 0 || n.x >= int(mapSize.x) || n.y >= int(mapSize.y)) return vec4(0.0);
  return texelFetch(overlayTex, n, 0);
}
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
  // Slope from the smooth normal: the facets' own would switch masks on and off triangle by triangle.
  float slope = 1.0 - abs(normalize((vec4(vNormal, 0.0) * viewMatrix).xyz).y);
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
  // Not on the beach or the sea-bed, though.
  float mudMask = smoothstep(0.62, 0.95, m + 0.25 * low) * flatGround * mudAmount * smoothstep(0.06, 0.2, vWorldP.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, mud * (0.85 + 0.3 * fine), mudMask);
  // Photographic ground: grass worn to dirt, churned earth, and rock on the steeps.
  gSurfW = vec3(0.0, 1.0, 0.0);
  if (texDetail > 0.0) {
    float rockW = clamp(max(vSurf.y, smoothstep(0.3, 0.62, slope)), 0.0, 1.0);
    float groundW = vSurf.x * (1.0 - rockW) * (1.0 - mudMask);
    gSurfW = vec3(groundW, max(0.0, 1.0 - rockW - groundW), rockW);
    gUvA = vec2(vWorldP.x, -vWorldP.z) * 0.32;
    gUvB = vec2(vWorldP.x * 0.766 - vWorldP.z * 0.643, -(vWorldP.x * 0.643 + vWorldP.z * 0.766)) * 0.11 + 0.37;
    gMixAB = smoothstep(0.35, 0.65, fbm2(vWorldP.xz * 0.19 + 5.0));
    gTriW = pow(abs(gn), vec3(4.0));
    gTriW /= gTriW.x + gTriW.y + gTriW.z;
    vec3 cg = mix(texture2D(tGroundC, gUvA).rgb, texture2D(tGroundC, gUvB).rgb, gMixAB) / mGround;
    vec3 cd = mix(texture2D(tDirtC, gUvA * 1.13).rgb, texture2D(tDirtC, gUvB * 1.13).rgb, gMixAB) / mDirt;
    vec3 cr = (texture2D(tRockC, vWorldP.zy * 0.45).rgb * gTriW.x + texture2D(tRockC, gUvA * 1.4).rgb * gTriW.y + texture2D(tRockC, vWorldP.xy * 0.45).rgb * gTriW.z) / mRock;
    vec3 photo = cg * gSurfW.x + cd * gSurfW.y + cr * gSurfW.z;
    diffuseColor.rgb *= mix(vec3(1.0), clamp(photo, 0.0, 2.2), texDetail * smoothstep(0.08, 0.3, vFog));
  }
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
  // The range is one region: a faint wash inside, and a chalk line only where it ends.
  if (ov.r > 0.5) {
    float rim = 1.0 - ovAcross(hi.yz, cell).r;
    float chalk = (1.0 - smoothstep(0.03, 0.07, edge)) * rim;
    float glowIn = (1.0 - smoothstep(0.0, 0.3, edge)) * rim;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.72, 0.55), 0.06 + 0.16 * glowIn + 0.6 * chalk);
    gOvMark = 0.16 * glowIn + 0.6 * chalk;
    gOvCol = vec3(0.78, 0.72, 0.55);
  }
  float atk = ov.b * (0.3 + 0.6 * band);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.07, 0.04), atk);
  if (atk > gOvMark) { gOvMark = atk; gOvCol = vec3(0.55, 0.07, 0.04); }
  // path (g = 1 this turn, 0.5 later)
  float pathDot = 1.0 - smoothstep(0.17, 0.24, length(hi.yz));
  vec3 pathCol = mix(vec3(0.5, 0.26, 0.12), vec3(0.88, 0.66, 0.26), step(0.75, ov.g));
  float pathM = step(0.1, ov.g) * max(pathDot, band * 0.35);
  diffuseColor.rgb = mix(diffuseColor.rgb, pathCol, pathM);
  if (pathM > 0.0) { gOvMark = max(gOvMark, pathM); gOvCol = pathCol; }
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
  // Central differences a texel wide, so the bumps don't facet into texel squares.
  vec2 ex = vec2(0.5, 0.0);
  vec3 pert = vec3(vnoise(bp - ex) - vnoise(bp + ex), 0.0, vnoise(bp - ex.yx) - vnoise(bp + ex.yx)) * 0.27 * detail;
  normal = normalize(normal + (viewMatrix * vec4(pert, 0.0)).xyz);
  if (texDetail > 0.0) {
    // Planar normal maps (u = +x, v = -z) for ground and dirt; tri-planar for rock.
    vec2 ng = mix(texture2D(tGroundN, gUvA).xy, texture2D(tGroundN, gUvB).xy, gMixAB) * 2.0 - 1.0;
    vec2 nd = mix(texture2D(tDirtN, gUvA * 1.13).xy, texture2D(tDirtN, gUvB * 1.13).xy, gMixAB) * 2.0 - 1.0;
    vec2 rx = texture2D(tRockN, vWorldP.zy * 0.45).xy * 2.0 - 1.0;
    vec2 ry = texture2D(tRockN, gUvA * 1.4).xy * 2.0 - 1.0;
    vec2 rz = texture2D(tRockN, vWorldP.xy * 0.45).xy * 2.0 - 1.0;
    vec2 flatN = ng * gSurfW.x + nd * gSurfW.y + ry * gSurfW.z * gTriW.y;
    vec3 tp = vec3(flatN.x, 0.0, -flatN.y)
      + gSurfW.z * (vec3(0.0, rx.y, rx.x) * gTriW.x + vec3(rz.x, rz.y, 0.0) * gTriW.z);
    vec3 wn = (vec4(normal, 0.0) * viewMatrix).xyz;
    wn = normalize(wn + tp * 0.75 * texDetail);
    normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
  }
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

    frag = frag.replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${FOG_APPLY}${opts.terrain ? MARKS_OVER_FOG : ''}`);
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
