/**
 * Procedural rigs for the unit miniatures.
 *
 * The figures are sculpted in Blender (tools/blender/build_figures.py) as
 * single fused meshes without skeletons. Their joints are known, though:
 * the script builds every body from capsules between named joints. This
 * file holds those joints (transcribed from the script) and turns them into
 * bones, each with the capsules it owns; a vertex is skinned to the bones
 * whose capsules it lies nearest, measured in capsule radii, blending across
 * a joint. The result is an ordinary THREE.SkinnedMesh the animator can pose.
 *
 * Coordinates: Blender figures face -Y with Z up; three.js figures face +Z
 * with Y up, so (x, y, z) in Blender becomes (x, z, -y). Human bodies are
 * modelled in metres and scaled by K; creatures are modelled in game units.
 */
import * as THREE from 'three';

export type V3 = readonly [number, number, number];

/** A capsule a bone owns: vertices near it follow the bone. */
export interface BoneSeg {
  a: THREE.Vector3;
  b: THREE.Vector3;
  r: number;
}

export type RigKind = 'humanoid' | 'beast' | 'wings' | 'tripod' | 'gun' | 'blob' | 'tower';

/** What the animator needs to know about one rig (stored on the rig's first bone). */
export interface RigInfo {
  kind: RigKind;
  /** Humanoids: how the arms hold the weapon. */
  pose?: 'rifle' | 'one' | 'pole' | 'lance' | 'rest';
  rider?: boolean;
  robe?: boolean;
  /** Beasts: how the legs move. */
  gait?: 'trot' | 'gallop' | 'amble' | 'crawl' | 'biped' | 'spider';
  /** Wings: bat-like membranes fold, feathered and insect wings beat. */
  wing?: 'bat' | 'feather';
  /** Heavier things move slower and lower. */
  heavy?: boolean;
  /** Legs, in order, with their side (-1 right, 1 left) and whether they are forelegs. */
  legs?: { side: number; front: boolean }[];
}

export interface RigBone {
  tip?: THREE.Vector3;
  role: string;
  /** Which rig (within one figure) the bone belongs to; a figure may hold several (crew, rider and mount). */
  rig: number;
  parent: number;
  pivot: THREE.Vector3;
  segs: BoneSeg[];
  info?: RigInfo;
}

// ───────────────────────── skin weights ─────────────────────────

const TAU = 0.12;
const tmpAB = new THREE.Vector3();
const tmpAP = new THREE.Vector3();

/** Distance from p to the segment ab. */
export function segDist(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): number {
  tmpAB.subVectors(b, a);
  tmpAP.subVectors(p, a);
  const len2 = tmpAB.lengthSq();
  const t = len2 > 1e-12 ? THREE.MathUtils.clamp(tmpAP.dot(tmpAB) / len2, 0, 1) : 0;
  return tmpAP.addScaledVector(tmpAB, -t).length();
}

/** How far p lies from a bone's capsules, in capsule radii (Infinity for a bone with none). */
export function boneDist(p: THREE.Vector3, bone: RigBone): number {
  let d = Infinity;
  for (const s of bone.segs) d = Math.min(d, segDist(p, s.a, s.b) / s.r);
  return d;
}

/**
 * Skin weights for a geometry already in figure space: each vertex follows
 * the candidate bones nearest it (in capsule radii), up to three, blended
 * where two are about as near. Writes skinIndex / skinWeight attributes.
 */
/**
 * How to part the arms from a sculpted body. The bodies are fused where an
 * arm hangs against the coat or robe, so skinning vertex by vertex drags a
 * web of cloth after a lifted arm. Instead each triangle is judged by its
 * middle: inside an arm's capsule, or out to the side and not on the torso
 * or skirt, it belongs to the arm and follows only the arm's bones (and the
 * chest, at the top of the shoulder); otherwise it follows only the body's.
 * The fused strip tears cleanly along that line.
 */
export interface ArmSplit {
  arm: Set<number>;
  chest: number;
  /** Torso below the armpits and the skirt. */
  region: (p: THREE.Vector3) => boolean;
  /** Above this height an arm vertex may blend with the chest (the shoulder). */
  shoulderY: number;
}

export function skinByDistance(geo: THREE.BufferGeometry, bones: RigBone[], candidates: number[], split?: ArmSplit): void {
  const pos = geo.getAttribute('position');
  const n = pos.count;
  const idx = new Uint16Array(n * 4);
  const wts = new Float32Array(n * 4);
  const cand = candidates.filter((i) => bones[i]?.segs.length);
  const p = new THREE.Vector3();
  const c = new THREE.Vector3();
  const weigh = (v: number, list: number[]) => {
    if (!list.length) {
      wts[v * 4] = 1;
      return;
    }
    const d = list.map((b) => boneDist(p, bones[b]));
    const order = list.map((_, i) => i).sort((x, y) => d[x] - d[y]);
    const d0 = d[order[0]];
    let sum = 0;
    for (let k = 0; k < Math.min(3, order.length); k++) {
      const w = Math.exp(-(d[order[k]] - d0) / TAU);
      if (w < 0.03) break;
      idx[v * 4 + k] = list[order[k]];
      wts[v * 4 + k] = w;
      sum += w;
    }
    for (let k = 0; k < 4; k++) wts[v * 4 + k] /= sum;
  };
  const armC = split ? cand.filter((b) => split.arm.has(b)) : [];
  if (!split || geo.index || !armC.length) {
    for (let v = 0; v < n; v++) {
      p.fromBufferAttribute(pos, v);
      weigh(v, cand);
    }
  } else {
    const bodyC = cand.filter((b) => !split.arm.has(b));
    for (let t = 0; t + 2 < n; t += 3) {
      c.set(0, 0, 0);
      for (let k = 0; k < 3; k++) c.add(p.fromBufferAttribute(pos, t + k));
      c.divideScalar(3);
      let dArm = Infinity;
      for (const b of armC) dArm = Math.min(dArm, boneDist(c, bones[b]));
      let isArm: boolean;
      if (dArm < 1.12) isArm = true;
      else if (split.region(c)) isArm = false;
      else {
        let dBody = Infinity;
        for (const b of bodyC) dBody = Math.min(dBody, boneDist(c, bones[b]));
        isArm = dArm < dBody;
      }
      for (let k = 0; k < 3; k++) {
        p.fromBufferAttribute(pos, t + k);
        const list = isArm ? cand.filter((b) => split.arm.has(b) || (b === split.chest && p.y > split.shoulderY)) : bodyC;
        weigh(t + k, list.length ? list : cand);
      }
    }
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(wts, 4));
}

/** Skin a whole geometry rigidly to one bone. */
export function skinRigid(geo: THREE.BufferGeometry, bone: number): void {
  const n = geo.getAttribute('position').count;
  const idx = new Uint16Array(n * 4);
  const wts = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) {
    idx[v * 4] = bone;
    wts[v * 4] = 1;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(wts, 4));
}

/** The bone whose capsules lie nearest the middle of a geometry (0, the figure's root, if none has any). */
export function nearestBone(geo: THREE.BufferGeometry, bones: RigBone[]): number {
  geo.computeBoundingBox();
  const c = geo.boundingBox!.getCenter(new THREE.Vector3());
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < bones.length; i++) {
    const d = boneDist(c, bones[i]);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

// ───────────────────────── human bodies ─────────────────────────

/** Blender metres to game units (a man is 0.44 tall). */
export const K = 0.44 / 1.8;

type Pose = NonNullable<RigInfo['pose']>;

const mirror = (p: V3): V3 => [-p[0], p[1], p[2]];

/** The joints of a body in a pose, in Blender metres (the figure's right is -X, facing -Y): pose_joints() in the Blender script. */
export function humanJoints(pose: Pose, rider: boolean): Record<string, V3> {
  const J: Record<string, V3> = { sho_r: [-0.185, 0.01, 1.43], hip_r: [-0.092, 0.0, 0.92] };
  J.sho_l = mirror(J.sho_r);
  J.hip_l = mirror(J.hip_r);
  if (rider) {
    J.knee_r = [-0.27, -0.27, 0.73];
    J.ankle_r = [-0.27, -0.13, 0.36];
    J.knee_l = mirror(J.knee_r);
    J.ankle_l = mirror(J.ankle_r);
  } else if (pose === 'rifle') {
    Object.assign(J, { knee_r: [-0.1, 0.07, 0.5], ankle_r: [-0.11, 0.15, 0.09], knee_l: [0.1, -0.13, 0.5], ankle_l: [0.11, -0.17, 0.09] });
  } else {
    Object.assign(J, { knee_r: [-0.1, -0.01, 0.5], ankle_r: [-0.105, 0.01, 0.09], knee_l: [0.1, -0.02, 0.5], ankle_l: [0.105, -0.03, 0.09] });
  }
  Object.assign(J, { elb_r: [-0.225, 0.02, 1.15], wri_r: [-0.235, -0.01, 0.88], hand_r: [-0.235, -0.02, 0.8] });
  Object.assign(J, { elb_l: mirror(J.elb_r), wri_l: mirror(J.wri_r), hand_l: mirror(J.hand_r) });
  if (pose === 'rifle') {
    Object.assign(J, { elb_r: [-0.26, 0.07, 1.19], wri_r: [-0.14, -0.05, 1.03], hand_r: [-0.11, -0.095, 1.01] });
    Object.assign(J, { elb_l: [0.2, -0.2, 1.24], wri_l: [0.07, -0.37, 1.18], hand_l: [0.035, -0.43, 1.17] });
  } else if (pose === 'one') {
    Object.assign(J, { elb_r: [-0.27, -0.13, 1.25], wri_r: [-0.245, -0.33, 1.27], hand_r: [-0.24, -0.4, 1.27] });
    Object.assign(J, { elb_l: [0.25, 0.06, 1.17], wri_l: [0.27, 0.03, 0.92], hand_l: [0.27, 0.02, 0.85] });
  } else if (pose === 'pole') {
    Object.assign(J, { elb_r: [-0.26, 0.02, 1.17], wri_r: [-0.245, -0.16, 1.11], hand_r: [-0.24, -0.22, 1.11] });
  } else if (pose === 'lance') {
    Object.assign(J, { elb_r: [-0.27, 0.1, 1.16], wri_r: [-0.21, -0.05, 1.05], hand_r: [-0.19, -0.11, 1.04] });
    Object.assign(J, { elb_l: [0.22, -0.12, 1.18], wri_l: [0.12, -0.3, 1.08], hand_l: [0.09, -0.35, 1.07] });
  }
  return J;
}

/** One bone to be made: role, parent role, pivot and capsules (all in figure space). */
export interface BonePlan {
  role: string;
  parent: string | null;
  pivot: THREE.Vector3;
  segs: BoneSeg[];
  /** A point the bone carries (a hand's grip), in figure space: inverse kinematics aims it. */
  tip?: THREE.Vector3;
}

/** Blender metres (body) to figure space at scale s. */
const metres = (s: number) => (p: V3) => new THREE.Vector3(p[0] * K * s, p[2] * K * s, -p[1] * K * s);

/** The bones of a sculpted human body at scale s. */
export function humanBones(pose: Pose, rider: boolean, s: number): BonePlan[] {
  const J = humanJoints(pose, rider);
  const P = metres(s);
  const R = (r: number) => r * K * s;
  const seg = (a: V3, b: V3, r: number): BoneSeg => ({ a: P(a), b: P(b), r: R(r) });
  const out: BonePlan[] = [
    { role: 'pelvis', parent: null, pivot: P([0, 0, 0.95]), segs: [seg([0, 0, 0.88], [0, 0, 1.06], 0.15)] },
    { role: 'chest', parent: 'pelvis', pivot: P([0, 0, 1.06]), segs: [seg([0, 0, 1.1], [0, -0.005, 1.36], 0.17)] },
    { role: 'head', parent: 'chest', pivot: P([0, 0, 1.44]), segs: [seg([0, -0.005, 1.47], [0, -0.005, 1.72], 0.075)] },
  ];
  for (const [S, side] of [['R', 'r'], ['L', 'l']] as const) {
    const sho = J[`sho_${side}`];
    const elb = J[`elb_${side}`];
    const wri = J[`wri_${side}`];
    const hand = J[`hand_${side}`];
    const dir = [hand[0] - wri[0], hand[1] - wri[1], hand[2] - wri[2]];
    const dl = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    const tip: V3 = [hand[0] + (dir[0] / dl) * 0.05, hand[1] + (dir[1] / dl) * 0.05, hand[2] + (dir[2] / dl) * 0.05];
    out.push({ role: `arm${S}`, parent: 'chest', pivot: P(sho), segs: [seg(sho, elb, 0.06)] });
    out.push({ role: `fore${S}`, parent: `arm${S}`, pivot: P(elb), segs: [seg(elb, wri, 0.048)] });
    // The wrist: a weapon turns in the hand, so a rifle can be aimed while the arms reach.
    out.push({ role: `hand${S}`, parent: `fore${S}`, pivot: P(wri), segs: [seg(wri, tip, 0.04)], tip: P(hand) });
    const hip = J[`hip_${side}`];
    const knee = J[`knee_${side}`];
    const ank = J[`ankle_${side}`];
    const fd: V3 = rider ? [0, -0.97, -0.24] : [0, -1, 0];
    const toe: V3 = [ank[0] + fd[0] * 0.13, ank[1] + fd[1] * 0.13, ank[2] + fd[2] * 0.13 - 0.045];
    out.push({ role: `leg${S}`, parent: 'pelvis', pivot: P(hip), segs: [seg(hip, knee, 0.085)] });
    out.push({ role: `shin${S}`, parent: `leg${S}`, pivot: P(knee), segs: [seg(knee, ank, 0.06), seg(ank, toe, 0.05)] });
  }
  return out;
}

/**
 * The garment skirt of a body (the coat or robe below the waist, cones in
 * build_body()): true for a point on or inside it. Arms never take these
 * points, so lifting an arm doesn't drag the skirt up with it.
 */
export function inSkirt(outfit: 'tunic' | 'coat' | 'robe', rider: boolean, s: number): (p: THREE.Vector3) => boolean {
  const [z0, r0, z1, r1, sy] =
    outfit === 'robe' ? [1.25, 0.16, 0.03, 0.31, 0.85] : outfit === 'coat' ? [1.1, 0.155, 0.46, 0.25, 0.8] : rider ? [1.08, 0.15, 0.92, 0.165, 0.76] : [1.08, 0.15, 0.86, 0.172, 0.76];
  const k = K * s;
  return (p) => {
    const bz = p.y / k;
    if (bz > z0 + 0.02 || bz < z1 - 0.02) return false;
    const f = THREE.MathUtils.clamp((z0 - bz) / (z0 - z1), 0, 1);
    const r = (r0 + (r1 - r0) * f) * 1.12;
    const bx = p.x / k;
    const by = -p.z / k;
    return (bx / r) ** 2 + (by / (r * sy)) ** 2 <= 1;
  };
}

/** The torso below the armpits, or the skirt: where an arm hanging against the body is cut free of it. */
export function torsoSide(outfit: 'tunic' | 'coat' | 'robe', rider: boolean, s: number): (p: THREE.Vector3) => boolean {
  const skirt = inSkirt(outfit, rider, s);
  const k = K * s;
  return (p) => {
    if (skirt(p)) return true;
    const bx = p.x / k;
    const by = -p.z / k;
    const bz = p.y / k;
    if (bz > 1.34 || bz < 0.95) return false;
    const cz = bz > 1.2 ? 1.29 : 1.1;
    const [rx, ry, rz] = bz > 1.2 ? [0.172, 0.112, 0.16] : [0.142, 0.1, 0.12];
    return (bx / (rx * 1.18)) ** 2 + ((by + 0.005) / (ry * 1.18)) ** 2 + ((bz - cz) / (rz * 1.18)) ** 2 <= 1;
  };
}

/** Which bones each material of a body may follow (the rest of the kit rides the torso). */
export function humanCandidates(role: string): string[] {
  switch (role) {
    case 'skin':
      return ['head', 'chest', 'foreR', 'foreL', 'handR', 'handL'];
    case 'trim':
    case 'puttee':
    case 'boots':
      return ['pelvis', 'legR', 'shinR', 'legL', 'shinL'];
    case 'facing':
      return ['chest', 'foreR', 'foreL', 'handR', 'handL', 'pelvis'];
    case 'leather':
    case 'brass':
    case 'cloth':
      return ['pelvis', 'chest'];
    default:
      return ['pelvis', 'chest', 'armR', 'foreR', 'handR', 'armL', 'foreL', 'handL', 'legR', 'shinR', 'legL', 'shinL', 'head'];
  }
}

// ───────────────────────── creatures ─────────────────────────

type Seg3 = readonly [V3, V3, number];

interface LimbDef {
  side: -1 | 1;
  front: boolean;
  pts: V3[];
  r: number[];
}

interface ChainDef {
  pivot: V3;
  segs: Seg3[];
  /** A second bone further along (a head on a neck, the tip of a tail). */
  next?: { pivot: V3; segs: Seg3[] };
}

interface WingDef {
  side: -1 | 1;
  root: V3;
  /** Capsules of the inner wing (pivoting at the root). */
  inner: Seg3[];
  /** The outer wing, pivoting at the wrist, for wings that fold. */
  wrist?: V3;
  outer?: Seg3[];
}

/** A four- (or two-, or eight-) legged creature from the parts library. */
export interface BeastDef {
  gait: NonNullable<RigInfo['gait']>;
  heavy?: boolean;
  body: { pivot: V3; segs: Seg3[] };
  neck?: ChainDef;
  tail?: ChainDef;
  legs: LimbDef[];
  /** Small forelimbs that hang (a tyrant lizard's arms). */
  arms?: LimbDef[];
  wings?: { kind: 'bat' | 'feather'; defs: WingDef[] };
}

/** A creature that stands like a man (golem, star-spawn). */
export interface BipedDef {
  heavy?: boolean;
  pelvis: { pivot: V3; segs: Seg3[] };
  chest: { pivot: V3; segs: Seg3[] };
  head: { pivot: V3; segs: Seg3[] };
  arm: (s: -1 | 1) => { pts: V3[]; r: number[] };
  leg: (s: -1 | 1) => { pts: V3[]; r: number[] };
  wings?: WingDef[];
}

const sides: (-1 | 1)[] = [-1, 1];
const sv = (s: number, p: V3): V3 => [s * p[0], p[1], p[2]];
const both = (front: boolean, pts: V3[], r: number[]): LimbDef[] => sides.map((s) => ({ side: s, front, pts: pts.map((p) => sv(s, p)), r }));

/** bat_wing() in the Blender script: arm bone to the wrist, three fingers, and the web between. */
function batWing(s: -1 | 1, root: V3, span: number, up: number): WingDef {
  const wrist: V3 = [root[0] + s * span * 0.45, root[1] + 0.02, root[2] + up];
  const tips: V3[] = [
    [wrist[0] + s * span * 0.55, wrist[1] + 0.06, wrist[2] + 0.02],
    [wrist[0] + s * span * 0.42, wrist[1] + 0.18, wrist[2] - 0.06],
    [wrist[0] + s * span * 0.25, wrist[1] + 0.26, wrist[2] - 0.14],
  ];
  const back: V3 = [root[0] + s * span * 0.12, root[1] + 0.22, root[2] - 0.08];
  return { side: s, root, inner: [[root, wrist, 0.03], [root, back, 0.03]], wrist, outer: tips.map((t) => [wrist, t, 0.03] as Seg3) };
}

/** feather_wing() in the Blender script: a panel fanning back from the root, primaries at the tip. */
function featherWing(s: -1 | 1, root: V3, span: number): WingDef {
  const tip: V3 = [root[0] + s * span, root[1], root[2]];
  const segs: Seg3[] = [
    [root, tip, 0.045],
    [root, [root[0] + s * span * 0.55, root[1] + 0.15, root[2] + 0.03], 0.045],
    [root, [root[0] + s * span * 0.2, root[1] + 0.12, root[2]], 0.04],
    [tip, [tip[0] + s * 0.11, tip[1] + 0.06, tip[2] - 0.08], 0.04],
  ];
  return { side: s, root, inner: segs };
}

/** Creatures in game units, Blender axes (build_creatures() in the Blender script). */
export const BEASTS: Record<string, BeastDef> = {
  wolf: {
    gait: 'trot',
    body: { pivot: [0, 0.02, 0.17], segs: [[[0, 0.11, 0.17], [0, -0.07, 0.17], 0.065], [[0, -0.11, 0.215], [0, -0.06, 0.2], 0.055]] },
    neck: { pivot: [0, -0.11, 0.2], segs: [[[0, -0.12, 0.2], [0, -0.17, 0.25], 0.042]], next: { pivot: [0, -0.17, 0.25], segs: [[[0, -0.19, 0.26], [0, -0.275, 0.236], 0.038], [[0, -0.18, 0.285], [0, -0.175, 0.33], 0.03]] } },
    tail: { pivot: [0, 0.15, 0.18], segs: [[[0, 0.16, 0.18], [0, 0.27, 0.12], 0.025]] },
    legs: [
      ...both(true, [[0.035, -0.08, 0.16], [0.036, -0.095, 0.09], [0.034, -0.1, 0.02]], [0.03, 0.02, 0.018]),
      ...both(false, [[0.035, 0.12, 0.16], [0.038, 0.155, 0.1], [0.034, 0.13, 0.05], [0.034, 0.12, 0.015]], [0.035, 0.022, 0.016, 0.018]),
    ],
  },
  stag: {
    gait: 'trot',
    body: { pivot: [0, 0, 0.25], segs: [[[0, 0.1, 0.25], [0, -0.09, 0.26], 0.062]] },
    neck: { pivot: [0, -0.1, 0.28], segs: [[[0, -0.1, 0.28], [0, -0.15, 0.38], 0.034]], next: { pivot: [0, -0.155, 0.39], segs: [[[0, -0.15, 0.4], [0, -0.2, 0.4], 0.04], [[0, -0.165, 0.42], [0, -0.13, 0.58], 0.06]] } },
    legs: [
      ...both(true, [[0.03, -0.08, 0.23], [0.032, -0.085, 0.13], [0.03, -0.09, 0.012]], [0.022, 0.013, 0.012]),
      ...both(false, [[0.03, 0.1, 0.24], [0.033, 0.135, 0.12], [0.03, 0.11, 0.012]], [0.026, 0.013, 0.012]),
    ],
  },
  lizard: {
    gait: 'crawl',
    body: { pivot: [0, 0, 0.06], segs: [[[0, 0.1, 0.06], [0, -0.1, 0.06], 0.045]] },
    neck: { pivot: [0, -0.12, 0.065], segs: [[[0, -0.14, 0.07], [0, -0.21, 0.07], 0.035]] },
    tail: { pivot: [0, 0.12, 0.06], segs: [[[0, 0.12, 0.06], [0, 0.23, 0.043], 0.03]], next: { pivot: [0, 0.23, 0.043], segs: [[[0, 0.23, 0.043], [0, 0.34, 0.025], 0.025]] } },
    legs: [
      ...both(true, [[0.04, -0.07, 0.06], [0.09, -0.08, 0.05], [0.1, -0.1, 0.008]], [0.016, 0.012, 0.012]),
      ...both(false, [[0.04, 0.08, 0.06], [0.09, 0.1, 0.05], [0.1, 0.08, 0.008]], [0.018, 0.012, 0.012]),
    ],
  },
  bear: {
    gait: 'trot',
    heavy: true,
    body: { pivot: [0, 0.02, 0.21], segs: [[[0, 0.15, 0.21], [0, -0.08, 0.24], 0.095]] },
    neck: { pivot: [0, -0.11, 0.23], segs: [[[0, -0.12, 0.23], [0, -0.17, 0.22], 0.06]], next: { pivot: [0, -0.17, 0.22], segs: [[[0, -0.19, 0.22], [0, -0.27, 0.195], 0.05], [[0, -0.18, 0.26], [0, -0.18, 0.26], 0.03]] } },
    legs: [
      ...both(true, [[0.06, -0.08, 0.18], [0.062, -0.09, 0.09], [0.06, -0.1, 0.02]], [0.045, 0.035, 0.032]),
      ...both(false, [[0.06, 0.12, 0.18], [0.064, 0.15, 0.09], [0.06, 0.13, 0.02]], [0.05, 0.035, 0.032]),
    ],
  },
  sphinx: {
    gait: 'trot',
    body: { pivot: [0, 0.02, 0.18], segs: [[[0, 0.15, 0.18], [0, -0.09, 0.2], 0.075]] },
    neck: { pivot: [0, -0.11, 0.23], segs: [[[0, -0.12, 0.24], [0, -0.15, 0.3], 0.05], [[0, -0.16, 0.33], [0, -0.16, 0.42], 0.09]] },
    tail: { pivot: [0, 0.15, 0.18], segs: [[[0, 0.16, 0.18], [0, 0.33, 0.1], 0.02]] },
    legs: [
      ...both(true, [[0.045, -0.1, 0.16], [0.048, -0.14, 0.08], [0.046, -0.17, 0.02]], [0.035, 0.026, 0.026]),
      ...both(false, [[0.045, 0.12, 0.17], [0.05, 0.16, 0.08], [0.046, 0.12, 0.02]], [0.04, 0.026, 0.026]),
    ],
    wings: { kind: 'feather', defs: sides.map((s) => featherWing(s, [s * 0.05, -0.02, 0.24], 0.3)) },
  },
  theropod: {
    gait: 'biped',
    body: { pivot: [0, 0.0, 0.24], segs: [[[0, 0.12, 0.24], [0, -0.08, 0.27], 0.075], [[0, 0.06, 0.2], [0, -0.08, 0.2], 0.048]] },
    neck: { pivot: [0, -0.09, 0.28], segs: [[[0, -0.1, 0.29], [0, -0.15, 0.34], 0.05]], next: { pivot: [0, -0.15, 0.34], segs: [[[0, -0.15, 0.355], [0, -0.28, 0.33], 0.045]] } },
    tail: { pivot: [0, 0.11, 0.25], segs: [[[0, 0.12, 0.25], [0, 0.28, 0.215], 0.04]], next: { pivot: [0, 0.28, 0.215], segs: [[[0, 0.28, 0.215], [0, 0.44, 0.18], 0.03]] } },
    legs: both(true, [[0.05, 0.03, 0.23], [0.056, -0.03, 0.12], [0.05, 0.05, 0.05], [0.05, -0.03, 0.012]], [0.045, 0.028, 0.018, 0.015]),
    arms: both(true, [[0.04, -0.09, 0.24], [0.05, -0.12, 0.2], [0.045, -0.15, 0.2]], [0.016, 0.012, 0.01]),
  },
  sauropod: {
    gait: 'amble',
    heavy: true,
    body: { pivot: [0, 0.01, 0.25], segs: [[[0, 0.15, 0.25], [0, -0.1, 0.25], 0.11], [[0, 0, 0.37], [0, 0, 0.5], 0.09]] },
    neck: { pivot: [0, -0.12, 0.3], segs: [[[0, -0.12, 0.3], [0, -0.185, 0.43], 0.055]], next: { pivot: [0, -0.185, 0.43], segs: [[[0, -0.185, 0.43], [0, -0.31, 0.59], 0.04]] } },
    tail: { pivot: [0, 0.16, 0.26], segs: [[[0, 0.17, 0.27], [0, 0.33, 0.2], 0.05]], next: { pivot: [0, 0.33, 0.2], segs: [[[0, 0.33, 0.2], [0, 0.5, 0.14], 0.03]] } },
    legs: [
      ...both(true, [[0.07, -0.1, 0.2], [0.075, -0.1, 0.1], [0.075, -0.1, 0.015]], [0.045, 0.038, 0.04]),
      ...both(false, [[0.07, 0.12, 0.2], [0.075, 0.12, 0.1], [0.075, 0.12, 0.015]], [0.045, 0.038, 0.04]),
    ],
  },
  drake: {
    gait: 'trot',
    body: { pivot: [0, 0.02, 0.2], segs: [[[0, 0.16, 0.2], [0, -0.09, 0.22], 0.075]] },
    neck: { pivot: [0, -0.11, 0.24], segs: [[[0, -0.12, 0.25], [0, -0.22, 0.36], 0.042]], next: { pivot: [0, -0.22, 0.36], segs: [[[0, -0.24, 0.38], [0, -0.33, 0.35], 0.04], [[0, -0.24, 0.4], [0, -0.15, 0.47], 0.03]] } },
    tail: { pivot: [0, 0.15, 0.2], segs: [[[0, 0.16, 0.2], [0, 0.33, 0.15], 0.035]], next: { pivot: [0, 0.33, 0.15], segs: [[[0, 0.33, 0.15], [0, 0.5, 0.1], 0.025]] } },
    legs: [
      ...both(true, [[0.05, -0.08, 0.18], [0.06, -0.11, 0.09], [0.06, -0.14, 0.015]], [0.032, 0.024, 0.022]),
      ...both(false, [[0.05, 0.12, 0.18], [0.065, 0.16, 0.09], [0.06, 0.12, 0.015]], [0.038, 0.024, 0.022]),
    ],
    wings: { kind: 'bat', defs: sides.map((s) => batWing(s, [s * 0.05, -0.05, 0.27], 0.42, 0.16)) },
  },
  firebird: {
    gait: 'trot',
    body: { pivot: [0, 0, 0.3], segs: [[[0, 0.07, 0.3], [0, -0.07, 0.32], 0.05]] },
    neck: { pivot: [0, -0.08, 0.33], segs: [[[0, -0.09, 0.35], [0, -0.16, 0.34], 0.032], [[0, -0.1, 0.375], [0, -0.1, 0.43], 0.02]] },
    tail: { pivot: [0, 0.08, 0.3], segs: [[[0, 0.08, 0.3], [0, 0.42, 0.33], 0.07]] },
    legs: [],
    wings: { kind: 'feather', defs: sides.map((s) => featherWing(s, [s * 0.03, -0.02, 0.32], 0.32)) },
  },
  spider: {
    gait: 'spider',
    body: { pivot: [0, 0.02, 0.1], segs: [[[0, 0.18, 0.11], [0, 0.04, 0.11], 0.08], [[0, -0.02, 0.09], [0, -0.11, 0.08], 0.05]] },
    legs: sides.flatMap((s) =>
      [0, 1, 2, 3].map((i): LimbDef => {
        const y = -0.08 + i * 0.03;
        const spread = 0.7 - i * 0.35;
        return { side: s, front: i < 2, pts: [[s * 0.04, y, 0.09], [s * 0.14, y - spread * 0.08, 0.18], [s * 0.24, y - spread * 0.16, 0]], r: [0.014, 0.012, 0.01] };
      }),
    ),
  },
};

export const BIPEDS: Record<string, BipedDef> = {
  golem: {
    heavy: true,
    pelvis: { pivot: [0, 0, 0.19], segs: [[[0, 0, 0.17], [0, 0, 0.21], 0.09]] },
    chest: { pivot: [0, 0, 0.22], segs: [[[0, 0, 0.25], [0, 0, 0.34], 0.11], [[-0.12, 0, 0.36], [0.12, 0, 0.36], 0.05]] },
    head: { pivot: [0, -0.01, 0.39], segs: [[[0, -0.015, 0.41], [0, -0.03, 0.46], 0.045]] },
    arm: (s) => ({ pts: [[s * 0.14, 0, 0.35], [s * 0.17, -0.01, 0.22], [s * 0.16, -0.03, 0.1]], r: [0.045, 0.04, 0.05] }),
    leg: (s) => ({ pts: [[s * 0.06, 0, 0.17], [s * 0.065, -0.01, 0.09], [s * 0.065, 0, 0.02]], r: [0.05, 0.045, 0.05] }),
  },
  starspawn: {
    heavy: true,
    pelvis: { pivot: [0, 0, 0.16], segs: [[[0, 0, 0.13], [0, 0, 0.19], 0.08]] },
    chest: { pivot: [0, 0, 0.2], segs: [[[0, 0, 0.22], [0, 0, 0.34], 0.105]] },
    head: { pivot: [0, -0.01, 0.37], segs: [[[0, -0.01, 0.41], [0, -0.01, 0.47], 0.075], [[0, -0.075, 0.38], [0, -0.07, 0.21], 0.035]] },
    arm: (s) => ({ pts: [[s * 0.12, 0, 0.34], [s * 0.15, -0.04, 0.24], [s * 0.13, -0.11, 0.16]], r: [0.04, 0.033, 0.03] }),
    leg: (s) => ({ pts: [[s * 0.06, 0, 0.15], [s * 0.07, -0.03, 0.08], [s * 0.07, 0, 0.015]], r: [0.045, 0.038, 0.04] }),
    wings: sides.map((s) => batWing(s, [s * 0.07, 0.05, 0.36], 0.42, 0.18)),
  },
};

/** The horse in Blender metres (build_horse() in the Blender script). */
export const HORSE: BeastDef = {
  gait: 'gallop',
  body: { pivot: [0, 0, 1.24], segs: [[[0, 0.5, 1.26], [0, -0.45, 1.26], 0.3]] },
  neck: {
    pivot: [0, -0.48, 1.38],
    segs: [[[0, -0.5, 1.38], [0, -0.84, 1.88], 0.17]],
    next: { pivot: [0, -0.84, 1.88], segs: [[[0, -0.88, 1.88], [0, -1.17, 1.5], 0.1], [[0, -0.86, 1.96], [0, -0.85, 2.08], 0.06]] },
  },
  tail: { pivot: [0, 0.72, 1.36], segs: [[[0, 0.74, 1.36], [0, 0.9, 0.72], 0.08]] },
  legs: [
    { side: 1, front: true, pts: [[0.15, -0.46, 1.06], [0.15, -0.52, 0.56], [0.15, -0.52, 0.18], [0.15, -0.55, 0.02]], r: [0.1, 0.06, 0.05, 0.065] },
    { side: -1, front: true, pts: [[-0.15, -0.46, 1.06], [-0.15, -0.4, 0.56], [-0.15, -0.34, 0.18], [-0.15, -0.36, 0.02]], r: [0.1, 0.06, 0.05, 0.065] },
    { side: 1, front: false, pts: [[0.16, 0.5, 1.02], [0.15, 0.66, 0.56], [0.15, 0.56, 0.18], [0.15, 0.53, 0.02]], r: [0.12, 0.06, 0.05, 0.065] },
    { side: -1, front: false, pts: [[-0.16, 0.5, 1.02], [-0.15, 0.62, 0.56], [-0.15, 0.62, 0.18], [-0.15, 0.6, 0.02]], r: [0.12, 0.06, 0.05, 0.065] },
  ],
};

/**
 * Turn a creature definition into bones. `toFig` maps the definition's
 * points (Blender axes) into figure space; `scale` multiplies radii.
 */
export function beastBones(def: BeastDef, toFig: (p: V3) => THREE.Vector3, scale: number): { plans: BonePlan[]; info: RigInfo; wings?: { plans: BonePlan[]; info: RigInfo } } {
  const segs = (list: Seg3[]): BoneSeg[] => list.map(([a, b, r]) => ({ a: toFig(a), b: toFig(b), r: r * scale }));
  const plans: BonePlan[] = [{ role: 'body', parent: null, pivot: toFig(def.body.pivot), segs: segs(def.body.segs) }];
  const chain = (c: ChainDef | undefined, role: string) => {
    if (!c) return;
    plans.push({ role, parent: 'body', pivot: toFig(c.pivot), segs: segs(c.segs) });
    if (c.next) plans.push({ role: `${role}2`, parent: role, pivot: toFig(c.next.pivot), segs: segs(c.next.segs) });
  };
  chain(def.neck, 'neck');
  chain(def.tail, 'tail');
  const limb = (l: LimbDef, role: string) => {
    plans.push({ role, parent: 'body', pivot: toFig(l.pts[0]), segs: [{ a: toFig(l.pts[0]), b: toFig(l.pts[1]), r: l.r[0] * scale }] });
    const lower: BoneSeg[] = [];
    for (let i = 1; i < l.pts.length - 1; i++) lower.push({ a: toFig(l.pts[i]), b: toFig(l.pts[i + 1]), r: Math.max(l.r[i], l.r[i + 1]) * scale });
    plans.push({ role: `${role}lo`, parent: role, pivot: toFig(l.pts[1]), segs: lower });
  };
  def.legs.forEach((l, i) => limb(l, `leg${i}`));
  def.arms?.forEach((l, i) => limb(l, `arm${i}`));
  const info: RigInfo = { kind: 'beast', gait: def.gait, heavy: def.heavy, legs: def.legs.map((l) => ({ side: l.side, front: l.front })) };
  return { plans, info, wings: def.wings ? wingPlans(def.wings.defs, def.wings.kind, toFig, scale) : undefined };
}

/** A pair (or more) of wings as a rig of their own, to hang under a body bone. */
export function wingPlans(defs: WingDef[], kind: 'bat' | 'feather', toFig: (p: V3) => THREE.Vector3, scale = 1): { plans: BonePlan[]; info: RigInfo } {
  const segs = (list: Seg3[]): BoneSeg[] => list.map(([a, b, r]) => ({ a: toFig(a), b: toFig(b), r: r * scale }));
  const plans: BonePlan[] = [];
  defs.forEach((w, i) => {
    plans.push({ role: `wing${i}`, parent: null, pivot: toFig(w.root), segs: segs(w.inner) });
    if (w.wrist && w.outer) plans.push({ role: `wing${i}tip`, parent: `wing${i}`, pivot: toFig(w.wrist), segs: segs(w.outer) });
  });
  return { plans, info: { kind: 'wings', wing: kind, legs: defs.map((w) => ({ side: w.side, front: true })) } };
}

/** Bones for a creature that stands like a man, named as a human's so it moves like one. */
export function bipedBones(def: BipedDef, toFig: (p: V3) => THREE.Vector3): BonePlan[] {
  const segs = (list: Seg3[]): BoneSeg[] => list.map(([a, b, r]) => ({ a: toFig(a), b: toFig(b), r }));
  const out: BonePlan[] = [
    { role: 'pelvis', parent: null, pivot: toFig(def.pelvis.pivot), segs: segs(def.pelvis.segs) },
    { role: 'chest', parent: 'pelvis', pivot: toFig(def.chest.pivot), segs: segs(def.chest.segs) },
    { role: 'head', parent: 'chest', pivot: toFig(def.head.pivot), segs: segs(def.head.segs) },
  ];
  for (const [S, s] of [['R', -1], ['L', 1]] as const) {
    const arm = def.arm(s);
    out.push({ role: `arm${S}`, parent: 'chest', pivot: toFig(arm.pts[0]), segs: segs([[arm.pts[0], arm.pts[1], arm.r[0]]]) });
    out.push({ role: `fore${S}`, parent: `arm${S}`, pivot: toFig(arm.pts[1]), segs: segs([[arm.pts[1], arm.pts[2], Math.max(arm.r[1], arm.r[2])]]) });
    const leg = def.leg(s);
    out.push({ role: `leg${S}`, parent: 'pelvis', pivot: toFig(leg.pts[0]), segs: segs([[leg.pts[0], leg.pts[1], leg.r[0]]]) });
    out.push({ role: `shin${S}`, parent: `leg${S}`, pivot: toFig(leg.pts[1]), segs: segs([[leg.pts[1], leg.pts[2], Math.max(leg.r[1], leg.r[2])]]) });
  }
  return out;
}

/** Blender axes to three.js axes, in game units. */
export const gameUnits = (p: V3) => new THREE.Vector3(p[0], p[2], -p[1]);
/** Blender metres to three.js axes, scaled by K and then by s. */
export const metresAt = metres;

/**
 * A heaving, shapeless mass (the shoggoth and its kin, in game units): a
 * core and six lobes round it, high and low by turns, and a crown. Each lobe
 * swells and draws in on its own, so the whole thing seethes.
 */
export function blobBones(toFig: (p: V3) => THREE.Vector3, scale: number): BonePlan[] {
  const v = (x: number, y: number, z: number) => toFig([x, -z, y]);
  const plans: BonePlan[] = [{ role: 'body', parent: null, pivot: v(0, 0.02, 0), segs: [{ a: v(0, 0.06, 0), b: v(0, 0.24, 0), r: 0.09 * scale }] }];
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const y = 0.1 + (k % 2) * 0.07;
    const p = v(Math.cos(a) * 0.09, y, Math.sin(a) * 0.09);
    plans.push({ role: `lobe${k}`, parent: 'body', pivot: p, segs: [{ a: p, b: v(Math.cos(a) * 0.17, y, Math.sin(a) * 0.17), r: 0.07 * scale }] });
  }
  plans.push({ role: 'crown', parent: 'body', pivot: v(0, 0.24, 0), segs: [{ a: v(0, 0.24, 0), b: v(0, 0.3, 0), r: 0.08 * scale }] });
  return plans;
}

/** The walking iron tower: the tower itself, and four legs from the first platform to the feet. */
export function towerBones(): BonePlan[] {
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const plans: BonePlan[] = [{ role: 'body', parent: null, pivot: v(0, 0.22, 0), segs: [{ a: v(0, 0.24, 0), b: v(0, 0.95, 0), r: 0.1 }] }];
  [[1, 1], [1, -1], [-1, -1], [-1, 1]].forEach(([cx, cz], k) => {
    const top = v(cx * 0.1, 0.22, cz * 0.1);
    plans.push({ role: `leg${k}`, parent: 'body', pivot: top, segs: [{ a: top, b: v(cx * 0.2, 0, cz * 0.2), r: 0.04 }] });
  });
  return plans;
}
