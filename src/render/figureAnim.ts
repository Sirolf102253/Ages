/**
 * The figure animator: poses a rigged unit miniature every frame.
 *
 * Layers, added together on each bone (rotations in the bone's own axes:
 * +x tips what lies above a joint forward and what hangs below it back,
 * +y turns left, +z rolls toward the figure's left):
 *   idle      breathing, a shift of weight, a look about
 *   gait      a walk (or trot, gallop, crawl, scuttle) driven by the distance moved
 *   action    a keyframed blow, shot, spell, throw, cheer or brace, driven
 *             either by the caller (so a blow lands on the frame the hit is
 *             shown) or by its own clock
 *   flinch    a blow received
 *   death     a crumple that holds
 * Machines without bones roll, bob, rumble and recoil as a whole.
 */
import * as THREE from 'three';
import { unitDef } from '../core/data/units';
import type { RigInfo } from './rig';

export type ActKind = 'melee' | 'shoot' | 'cast' | 'throw' | 'cheer' | 'brace' | 'ready';

/** The point in an action (0..1) where a blow lands. */
export const STRIKE = 0.55;
/** The point in an action (0..1) where a shot leaves or a spell is loosed. */
export const RELEASE = 0.4;

type Ease = 'in' | 'out' | 'io';
/** A bone's offset at a key: rotation x, y, z and (optionally) a lift. */
type Off = readonly [number, number, number, number?];
type Pose = Readonly<Record<string, Off>>;
type Key = readonly [number, Pose, Ease?];

const easeFn: Record<Ease, (k: number) => number> = {
  in: (k) => k * k * k,
  out: (k) => 1 - Math.pow(1 - k, 3),
  io: (k) => k * k * (3 - 2 * k),
};

/** Scale every offset in a pose. */
const scaled = (p: Pose, f: number): Pose => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v.map((x) => (x ?? 0) * f) as unknown as Off]));

/** Evaluate keyframes at u, calling `add` for each bone touched. */
function evalKeys(keys: readonly Key[], u: number, w: number, add: (role: string, o: Off, w: number) => void) {
  if (w <= 0) return;
  let i = 0;
  while (i < keys.length - 2 && u > keys[i + 1][0]) i++;
  const [u0, p0] = keys[i];
  const [u1, p1, ease] = keys[i + 1];
  const f = easeFn[ease ?? 'io'](THREE.MathUtils.clamp((u - u0) / Math.max(1e-6, u1 - u0), 0, 1));
  const roles = new Set([...Object.keys(p0), ...Object.keys(p1)]);
  for (const r of roles) {
    const a = p0[r] ?? ZERO;
    const b = p1[r] ?? ZERO;
    add(r, [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, (a[3] ?? 0) + ((b[3] ?? 0) - (a[3] ?? 0)) * f], w);
  }
}
const ZERO: Off = [0, 0, 0, 0];

// ───────────────────────── human actions ─────────────────────────

const CHOP_HIT: Pose = { chest: [0.3, 0.35, 0], armR: [0.75, 0, 0], foreR: [0.3, 0, 0], armL: [0.3, 0, 0.3], legL: [-0.4, 0, 0], shinL: [0.35, 0, 0], legR: [0.25, 0, 0], pelvis: [0, 0.1, 0, -0.01] };
const THRUST_HIT: Pose = { chest: [0.28, 0.25, 0], armR: [-0.6, 0, 0], foreR: [1.25, 0, 0], legL: [-0.45, 0, 0], shinL: [0.3, 0, 0], legR: [0.3, 0, 0], pelvis: [0, 0, 0, -0.01] };
const BAYONET_HIT: Pose = { chest: [0.3, -0.25, 0], head: [0, 0.2, 0], legL: [-0.45, 0, 0], shinL: [0.35, 0, 0], legR: [0.3, 0, 0], pelvis: [0, 0, 0, -0.012] };
const PUNCH_HIT: Pose = { chest: [0.25, 0.35, 0], armR: [-1.45, 0, 0], foreR: [-0.2, 0, 0], armL: [0.35, 0, 0], legL: [-0.3, 0, 0], legR: [0.2, 0, 0] };
const SLAM_HIT: Pose = { armR: [-0.5, 0, 0], armL: [-0.5, 0, 0], chest: [0.5, 0, 0], head: [0.2, 0, 0], legR: [-0.3, 0, 0], shinR: [0.5, 0, 0], legL: [-0.3, 0, 0], shinL: [0.5, 0, 0], pelvis: [0, 0, 0, -0.02] };
const LANCE_HIT: Pose = { chest: [0.45, 0, 0], armR: [-0.35, 0, 0], head: [-0.25, 0, 0] };
const SABRE_HIT: Pose = { chest: [0.35, 0.3, 0], armR: [0.9, 0, 0], foreR: [0.3, 0, 0] };

const HUMAN_MELEE: Record<string, readonly Key[]> = {
  chop: [
    [0, {}],
    [0.42, { chest: [-0.12, -0.35, 0], armR: [-1.2, 0, -0.15], foreR: [-0.6, 0, 0], armL: [-0.3, 0, 0.25], legR: [0.15, 0, 0], legL: [-0.2, 0, 0], pelvis: [0, 0, 0, -0.004] }],
    [STRIKE, CHOP_HIT, 'in'],
    [0.72, scaled(CHOP_HIT, 0.85)],
    [1, {}, 'out'],
  ],
  thrust: [
    [0, {}],
    [0.42, { chest: [-0.05, -0.3, 0], armR: [0.3, 0, 0], foreR: [0.7, 0, 0], legR: [0.2, 0, 0], legL: [-0.1, 0, 0] }],
    [STRIKE, THRUST_HIT, 'in'],
    [0.72, scaled(THRUST_HIT, 0.9)],
    [1, {}, 'out'],
  ],
  bayonet: [
    [0, {}],
    [0.42, { chest: [-0.12, -0.3, 0], head: [0, 0.25, 0], legR: [0.15, 0, 0] }],
    [STRIKE, BAYONET_HIT, 'in'],
    [0.72, scaled(BAYONET_HIT, 0.9)],
    [1, {}, 'out'],
  ],
  punch: [
    [0, {}],
    [0.42, { chest: [-0.05, -0.4, 0], armR: [0.5, 0, -0.15], foreR: [-1.1, 0, 0], armL: [-0.2, 0, 0], foreL: [-0.9, 0, 0] }],
    [STRIKE, PUNCH_HIT, 'in'],
    [0.72, scaled(PUNCH_HIT, 0.85)],
    [1, {}, 'out'],
  ],
  slam: [
    [0, {}],
    [0.45, { armR: [-2.5, 0, 0.15], armL: [-2.5, 0, -0.15], foreR: [-0.4, 0, 0], foreL: [-0.4, 0, 0], chest: [-0.25, 0, 0], head: [-0.2, 0, 0], pelvis: [0, 0, 0, 0.005] }],
    [STRIKE + 0.03, SLAM_HIT, 'in'],
    [0.75, scaled(SLAM_HIT, 0.85)],
    [1, {}, 'out'],
  ],
  lance: [
    [0, {}],
    [0.42, { chest: [-0.12, 0, 0], armR: [0.15, 0, 0] }],
    [STRIKE, LANCE_HIT, 'in'],
    [0.72, scaled(LANCE_HIT, 0.8)],
    [1, {}, 'out'],
  ],
  sabre: [
    [0, {}],
    [0.42, { chest: [-0.1, -0.3, 0], armR: [-1.2, 0, 0], foreR: [-0.5, 0, 0] }],
    [STRIKE, SABRE_HIT, 'in'],
    [0.72, scaled(SABRE_HIT, 0.8)],
    [1, {}, 'out'],
  ],
};

const AIM_RIFLE: Pose = { chest: [0.06, -0.3, 0], head: [0.2, 0.28, -0.12], legR: [0.15, 0, 0], legL: [-0.1, 0, 0], pelvis: [0, -0.1, 0, -0.004] };
const AIM_PISTOL: Pose = { armR: [-0.15, 0, 0], foreR: [0.05, 0, 0], chest: [0, -0.25, 0], head: [0, 0.15, 0] };
const DRAW_BOW: Pose = { armR: [-0.12, 0, 0], armL: [-1.45, 0, -0.45], foreL: [-1.6, 0, 0], chest: [0, -0.35, 0], head: [0, 0.2, 0] };
const GATHER: Pose = { armR: [-0.85, 0, -0.1], foreR: [-0.4, 0, 0], armL: [-1.35, 0, 0.35], foreL: [-0.3, 0, 0], chest: [-0.15, 0, 0], head: [-0.25, 0, 0], pelvis: [0, 0, 0, 0.004] };
const LOOSE: Pose = { armR: [-0.4, 0, 0], armL: [-1.55, 0, 0.1], foreL: [0.1, 0, 0], chest: [0.18, 0, 0], head: [0.08, 0, 0] };
// Under a robe the free arm is fused to the cloth below the elbow, so robed casters work with the
// staff held high and the free hand kept forward and low.
const ROBE_GATHER: Pose = { armR: [-1.1, 0, -0.1], foreR: [-0.3, 0, 0], armL: [-0.55, 0, 0.2], foreL: [-0.7, 0, 0], chest: [-0.15, 0, 0], head: [-0.25, 0, 0], pelvis: [0, 0, 0, 0.004] };
const ROBE_LOOSE: Pose = { armR: [-0.45, 0, 0], armL: [-0.75, 0, 0.1], foreL: [-0.2, 0, 0], chest: [0.18, 0, 0], head: [0.08, 0, 0] };
const ROBE_CAST: readonly Key[] = [
  [0, {}],
  [0.36, ROBE_GATHER],
  [RELEASE, ROBE_GATHER],
  [0.48, ROBE_LOOSE, 'in'],
  [0.78, scaled(ROBE_LOOSE, 0.7)],
  [1, {}],
];
const ROBE_CHEER: Pose = { armR: [-1.2, 0, -0.15], foreR: [-0.3, 0, 0], armL: [-0.45, 0, 0.3], chest: [-0.15, 0, 0], head: [-0.3, 0, 0], pelvis: [0, 0, 0, 0.012] };

const WIND_THROW: Pose = { armL: [0.9, 0, 0.3], foreL: [-1.3, 0, 0], chest: [-0.1, 0.45, 0], legL: [0.2, 0, 0], legR: [-0.25, 0, 0] };
const THROWN: Pose = { armL: [-2.1, 0, 0], foreL: [-0.25, 0, 0], chest: [0.3, -0.35, 0], legL: [-0.25, 0, 0], legR: [0.2, 0, 0] };
const BRACED: Pose = { legR: [-0.3, 0, 0], shinR: [0.55, 0, 0], legL: [-0.3, 0, 0], shinL: [0.55, 0, 0], chest: [0.15, 0, 0], pelvis: [0, 0, 0, -0.016] };

const HUMAN_SHOOT: Record<string, readonly Key[]> = {
  rifle: [
    [0, {}],
    [0.34, AIM_RIFLE],
    [RELEASE, AIM_RIFLE],
    [0.46, { chest: [-0.12, -0.36, 0], head: [0.06, 0.28, -0.12], legR: [0.15, 0, 0], legL: [-0.1, 0, 0], pelvis: [0, -0.1, 0, -0.004] }, 'out'],
    [0.72, scaled(AIM_RIFLE, 0.9)],
    [1, {}],
  ],
  pistol: [
    [0, {}],
    [0.34, AIM_PISTOL],
    [RELEASE, AIM_PISTOL],
    [0.46, { armR: [-0.3, 0, 0], foreR: [-0.45, 0, 0], chest: [-0.06, -0.25, 0], head: [0, 0.15, 0] }, 'out'],
    [0.72, AIM_PISTOL],
    [1, {}],
  ],
  bow: [
    [0, {}],
    [0.34, DRAW_BOW],
    [RELEASE, DRAW_BOW],
    [0.47, { armL: [-1.1, 0, -0.1], foreL: [-0.7, 0, 0], armR: [-0.2, 0, 0], chest: [0, -0.3, 0] }, 'out'],
    [0.75, { armL: [-0.6, 0, 0], foreL: [-0.3, 0, 0], chest: [0, -0.2, 0] }],
    [1, {}],
  ],
  cast: [
    [0, {}],
    [0.36, GATHER],
    [RELEASE, GATHER],
    [0.48, LOOSE, 'in'],
    [0.78, scaled(LOOSE, 0.7)],
    [1, {}],
  ],
  throw: [
    [0, {}],
    [0.34, WIND_THROW],
    [RELEASE, WIND_THROW],
    [0.5, THROWN, 'in'],
    [0.75, scaled(THROWN, 0.5)],
    [1, {}],
  ],
  brace: [
    [0, {}],
    [0.3, BRACED],
    [0.8, BRACED],
    [1, {}],
  ],
};

/** Arms (and weapons) up, by how the weapon is held. */
const CHEERS: Record<string, Pose> = {
  rest: { armR: [-2.7, 0, -0.25], foreR: [-0.3, 0, 0], armL: [-0.2, 0, 0.3], chest: [-0.15, 0, 0], head: [-0.3, 0, 0], pelvis: [0, 0, 0, 0.012] },
  one: { armR: [-1.5, 0, -0.2], foreR: [0.3, 0, 0], armL: [-0.2, 0, 0.3], chest: [-0.15, 0, 0], head: [-0.3, 0, 0], pelvis: [0, 0, 0, 0.012] },
  pole: { armR: [-1.0, 0, -0.15], foreR: [-0.4, 0, 0], armL: [-2.4, 0, 0.3], chest: [-0.15, 0, 0], head: [-0.3, 0, 0], pelvis: [0, 0, 0, 0.012] },
  rifle: { armR: [-2.0, 0, -0.35], foreR: [0.2, 0, 0], armL: [0.2, 0, 0.5], chest: [-0.15, 0, 0], head: [-0.3, 0, 0], pelvis: [0, 0, 0, 0.012] },
  lance: { armR: [-0.6, 0, 0], armL: [-2.2, 0, 0.3], chest: [-0.2, 0, 0], head: [-0.3, 0, 0] },
};
const cheerKeys = (up: Pose): readonly Key[] => [
  [0, {}],
  [0.2, up, 'out'],
  [0.4, scaled(up, 0.75)],
  [0.6, up, 'out'],
  [0.8, scaled(up, 0.75)],
  [1, {}],
];

/** Called to attention: straightened up, weapon lifted, eyes front. */
const readyKeys = (p: Pose): readonly Key[] => [
  [0, {}],
  [0.25, p, 'out'],
  [0.7, p],
  [1, {}],
];
const READY: Record<string, Pose> = {
  rest: { chest: [-0.06, 0, 0], head: [-0.08, 0, 0], armR: [0, 0, -0.12], armL: [0, 0, 0.12], pelvis: [0, 0, 0, 0.004] },
  one: { chest: [-0.06, 0, 0], head: [-0.08, 0, 0], armR: [-0.45, 0, 0], foreR: [-0.2, 0, 0], pelvis: [0, 0, 0, 0.004] },
  pole: { chest: [-0.06, 0, 0], head: [-0.08, 0, 0], armR: [-0.25, 0, 0], foreR: [-0.15, 0, 0], pelvis: [0, 0, 0, 0.004] },
  rifle: { chest: [-0.06, 0, 0], head: [-0.08, 0, 0], armR: [-0.18, 0, 0], armL: [-0.18, 0, 0], pelvis: [0, 0, 0, 0.004] },
  lance: { chest: [-0.08, 0, 0], head: [-0.1, 0, 0], armR: [-0.2, 0, 0] },
};

const HUMAN_DEATH: readonly Key[] = [
  [0, {}],
  [0.35, { legR: [-0.7, 0, 0], shinR: [1.3, 0, 0], legL: [-0.6, 0, 0], shinL: [1.2, 0, 0], chest: [0.45, 0, 0.1], head: [0.45, 0, 0], armR: [0, 0, -0.45], armL: [0, 0, 0.45], pelvis: [0, 0, 0, -0.035] }, 'out'],
  [1, { legR: [-0.9, 0, 0], shinR: [1.6, 0, 0], legL: [-0.8, 0, 0], shinL: [1.5, 0, 0], chest: [0.7, 0, 0.15], head: [0.55, 0, 0], armR: [0.3, 0, -0.7], armL: [0.3, 0, 0.7], pelvis: [0, 0, 0, -0.06] }],
];
const RIDER_DEATH: readonly Key[] = [
  [0, {}],
  [1, { chest: [0.6, 0, 0.2], head: [0.5, 0, 0], armR: [0.3, 0, -0.5], armL: [0.3, 0, 0.5] }, 'out'],
];

// ───────────────────────── beast actions ─────────────────────────
// fu/hu: upper fore and hind legs; fl/hl: lower; neck2/tail2 follow neck/tail.

const BITE_HIT: Pose = { body: [0.16, 0, 0, -0.004], neck: [0.45, 0, 0], neck2: [0.35, 0, 0], fu: [0.25, 0, 0], hu: [-0.25, 0, 0], tail: [0.3, 0, 0] };
const REAR_UP: Pose = { body: [-0.4, 0, 0, 0.01], hu: [0.4, 0, 0], hl: [-0.2, 0, 0], fu: [-0.7, 0, 0], fl: [1.1, 0, 0], neck: [-0.3, 0, 0], tail: [0.3, 0, 0] };
const REAR_HIT: Pose = { body: [0.12, 0, 0], fu: [0.3, 0, 0], hu: [-0.15, 0, 0], neck: [0.3, 0, 0], neck2: [0.2, 0, 0] };

const BEAST_MELEE: Record<string, readonly Key[]> = {
  bite: [
    [0, {}],
    [0.42, { body: [-0.14, 0, 0, 0.006], neck: [-0.35, 0, 0], neck2: [-0.25, 0, 0], fu: [-0.35, 0, 0], hu: [0.1, 0, 0] }],
    [STRIKE, BITE_HIT, 'in'],
    [0.72, scaled(BITE_HIT, 0.8)],
    [1, {}, 'out'],
  ],
  rear: [
    [0, {}],
    [0.42, REAR_UP],
    [STRIKE + 0.03, REAR_HIT, 'in'],
    [0.75, scaled(REAR_HIT, 0.6)],
    [1, {}, 'out'],
  ],
  gore: [
    [0, {}],
    [0.42, { neck: [0.55, 0, 0], neck2: [0.3, 0, 0], body: [0.08, 0, 0], hu: [-0.1, 0, 0] }],
    [STRIKE, { neck: [-0.35, 0, 0], neck2: [-0.2, 0, 0], body: [-0.1, 0, 0, 0.006], fu: [-0.2, 0, 0] }, 'in'],
    [0.72, { neck: [-0.2, 0, 0] }],
    [1, {}, 'out'],
  ],
};

const BEAST_SHOOT: readonly Key[] = [
  [0, {}],
  [0.36, { neck: [-0.4, 0, 0], neck2: [-0.3, 0, 0], body: [-0.12, 0, 0] }],
  [RELEASE, { neck: [-0.42, 0, 0], neck2: [-0.32, 0, 0], body: [-0.12, 0, 0] }],
  [0.46, { neck: [0.25, 0, 0], neck2: [0.2, 0, 0], body: [0.06, 0, 0] }, 'in'],
  [0.8, { neck: [0.2, 0, 0], neck2: [0.15, 0, 0] }],
  [1, {}],
];

const BEAST_CHEER: Pose = { body: [-0.35, 0, 0, 0.01], fu: [-0.6, 0, 0], fl: [0.8, 0, 0], hu: [0.35, 0, 0], neck: [-0.5, 0, 0], neck2: [-0.3, 0, 0], tail: [0.4, 0, 0] };

const BEAST_DEATH: readonly Key[] = [
  [0, {}],
  [0.4, { fu: [0.5, 0, 0], fl: [-1.0, 0, 0], hu: [-0.5, 0, 0], hl: [1.0, 0, 0], body: [0.1, 0, 0, -0.03], neck: [0.5, 0, 0], tail: [-0.3, 0, 0] }, 'out'],
  [1, { fu: [0.9, 0, 0], fl: [-1.6, 0, 0], hu: [-0.8, 0, 0], hl: [1.5, 0, 0], body: [0.15, 0, 0, -0.06], neck: [0.7, 0, 0], neck2: [0.3, 0, 0], tail: [-0.4, 0, 0] }],
];

// ───────────────────────── bones and layers ─────────────────────────

class BoneRef {
  rx = 0;
  ry = 0;
  rz = 0;
  px = 0;
  py = 0;
  pz = 0;
  /** Swelling (0 = as sculpted). */
  ds = 0;
  readonly rest: THREE.Quaternion;
  readonly restPos: THREE.Vector3;
  constructor(readonly bone: THREE.Bone) {
    this.rest = bone.quaternion.clone();
    this.restPos = bone.position.clone();
  }
  reset() {
    this.rx = this.ry = this.rz = this.px = this.py = this.pz = this.ds = 0;
  }
  add(o: Off, w: number) {
    this.rx += o[0] * w;
    this.ry += o[1] * w;
    this.rz += o[2] * w;
    this.py += (o[3] ?? 0) * w;
  }
  apply() {
    E.set(this.rx, this.ry, this.rz);
    this.bone.quaternion.copy(this.rest).multiply(Q.setFromEuler(E));
    this.bone.position.set(this.restPos.x + this.px, this.restPos.y + this.py, this.restPos.z + this.pz);
    this.bone.scale.setScalar(Math.max(0.05, 1 + this.ds));
  }
}
const E = new THREE.Euler();
const Q = new THREE.Quaternion();
const Y_AXIS = new THREE.Vector3(0, 1, 0);

interface Act {
  kind: ActKind;
  sub: string;
  u: number;
  /** Self-clocked: seconds for the whole action (0 when the caller drives u). */
  dur: number;
}

/** What every layer sees this frame. */
interface Frame {
  t: number;
  dt: number;
  move: number;
  phase: number;
  act: Act | null;
  actW: number;
  hit: number;
  hitSide: number;
  death: number;
  flying: boolean;
}

abstract class Ctl {
  readonly b: Record<string, BoneRef> = {};
  constructor(
    bones: THREE.Bone[],
    readonly info: RigInfo,
    readonly seed: number,
  ) {
    for (const bone of bones) this.b[bone.userData.role as string] = new BoneRef(bone);
  }
  add(role: string, o: Off, w = 1) {
    this.b[role]?.add(o, w);
  }
  abstract update(f: Frame): void;
  /** After the pose is applied: corrections that need the posed skeleton (inverse kinematics). */
  post?(f: Frame): void;
}

// ───────────────────────── inverse kinematics ─────────────────────────

const ikA = new THREE.Vector3();
const ikB = new THREE.Vector3();
const ikQ = new THREE.Quaternion();
const ikP = new THREE.Quaternion();

/** Turn a bone (in the world) so the point `from` it carries moves toward `to`. */
function aimBone(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
  const p = bone.getWorldPosition(new THREE.Vector3());
  ikA.subVectors(from, p).normalize();
  ikB.subVectors(to, p).normalize();
  if (ikA.lengthSq() < 1e-9 || ikB.lengthSq() < 1e-9) return;
  const delta = new THREE.Quaternion().setFromUnitVectors(ikA, ikB);
  const world = delta.multiply(bone.getWorldQuaternion(ikQ));
  bone.parent!.getWorldQuaternion(ikP).invert();
  bone.quaternion.copy(ikP.multiply(world));
  bone.updateWorldMatrix(false, true);
}

/** Turn a bone so a direction it carries (in its own frame) points along `dir` in the world. */
function pointBone(bone: THREE.Object3D, local: THREE.Vector3, dir: THREE.Vector3) {
  const wq = bone.getWorldQuaternion(new THREE.Quaternion());
  const cur = local.clone().applyQuaternion(wq).normalize();
  const delta = new THREE.Quaternion().setFromUnitVectors(cur, dir.clone().normalize());
  bone.parent!.getWorldQuaternion(ikP).invert();
  bone.quaternion.copy(ikP.multiply(delta.multiply(wq)));
  bone.updateWorldMatrix(false, true);
}

/**
 * Two-bone inverse kinematics: bend an upper and lower limb so the end
 * joint reaches `target`, the middle joint swinging toward `pole`.
 */
export function solveTwoBone(upper: THREE.Object3D, lower: THREE.Object3D, end: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3) {
  const S = upper.getWorldPosition(new THREE.Vector3());
  const E = lower.getWorldPosition(new THREE.Vector3());
  const W = end.getWorldPosition(new THREE.Vector3());
  const L1 = S.distanceTo(E);
  const L2 = E.distanceTo(W);
  const d = target.clone().sub(S);
  const dist = THREE.MathUtils.clamp(d.length(), Math.abs(L1 - L2) + 1e-5, L1 + L2 - 1e-5);
  const n = d.normalize();
  const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const p = pole.clone().addScaledVector(n, -pole.dot(n));
  if (p.lengthSq() < 1e-9) p.set(n.y, -n.x, 0);
  p.normalize();
  const elbow = S.clone().addScaledVector(n, a).addScaledVector(p, h);
  aimBone(upper, E, elbow);
  aimBone(lower, end.getWorldPosition(new THREE.Vector3()), S.clone().addScaledVector(n, dist));
}

const noise = (t: number) => Math.sin(t) * 0.6 + Math.sin(t * 2.3 + 1.3) * 0.3 + Math.sin(t * 5.1 + 0.4) * 0.1;

class HumanCtl extends Ctl {
  constructor(
    bones: THREE.Bone[],
    info: RigInfo,
    seed: number,
    private readonly style: Style,
    private readonly fig?: THREE.Object3D,
    private readonly skeleton?: THREE.Skeleton,
  ) {
    super(bones, info, seed);
  }

  /** The rest pose of a bone, in the figure's own frame (from the skeleton's bind). */
  private rest(bone: THREE.Bone): THREE.Matrix4 | null {
    const i = this.skeleton?.bones.indexOf(bone) ?? -1;
    return i < 0 ? null : this.skeleton!.boneInverses[i].clone().invert();
  }

  /**
   * Riflemen shoulder the piece to fire and drive it forward with both hands
   * to stab: the right arm reaches the wrist to the shoulder, the wrist turns
   * the rifle onto the line, and the left arm reaches for the fore-end where
   * it held it at rest.
   */
  override post(f: Frame) {
    const { pose, rider } = this.info;
    if (pose !== 'rifle' || rider || !f.act || f.death >= 0 || !this.fig || this.style.crew) return;
    const a = f.act;
    const shoot = a.kind === 'shoot';
    if (!shoot && a.kind !== 'melee') return;
    const u = a.u;
    const env = u < 0.3 ? easeFn.io(u / 0.3) : u < 0.72 ? 1 : 1 - easeFn.io((u - 0.72) / 0.28);
    const w = env * f.actW;
    if (w <= 0.001) return;
    const { armR, foreR, handR, armL, foreL, handL, pelvis } = this.b;
    if (!armR || !foreR || !handR || !armL || !foreL || !handL || !pelvis) return;
    const tR = handR.bone.userData.tip as number[] | undefined;
    const tL = handL.bone.userData.tip as number[] | undefined;
    const tipR = tR && new THREE.Vector3().fromArray(tR);
    const tipL = tL && new THREE.Vector3().fromArray(tL);
    const restR = this.rest(handR.bone);
    const restL = this.rest(handL.bone);
    if (!tipR || !tipL || !restR || !restL) return;
    const bones = [armR, foreR, handR, armL, foreL, handL].map((r) => r.bone);
    const before = bones.map((b) => b.quaternion.clone());
    pelvis.bone.updateWorldMatrix(true, true);
    // The line of fire: the figure's forward, level (the kick throws the muzzle up); the bayonet aims low.
    const fq = this.fig.getWorldQuaternion(new THREE.Quaternion());
    const F = new THREE.Vector3(0, 0, 1).applyQuaternion(fq).setY(0).normalize();
    const U = new THREE.Vector3(0, 1, 0);
    const kick = shoot && u > RELEASE ? Math.max(0, 1 - (u - RELEASE) / 0.2) * Math.min(1, (u - RELEASE) / 0.03) : 0;
    const push = shoot ? 0 : u < 0.42 ? -0.35 * easeFn.io(u / 0.42) : u < STRIKE ? -0.35 + 1.35 * easeFn.in((u - 0.42) / (STRIKE - 0.42)) : 1 - 0.4 * easeFn.io((u - STRIKE) / (1 - STRIKE));
    const D = F.clone().addScaledVector(U, shoot ? -0.04 + 0.16 * kick : -0.3).normalize();
    const S_R = armR.bone.getWorldPosition(new THREE.Vector3());
    const S_L = armL.bone.getWorldPosition(new THREE.Vector3());
    const L = foreR.bone.getWorldPosition(new THREE.Vector3()).distanceTo(S_R);
    const inward = S_L.clone().sub(S_R).setY(0).normalize();
    // The right wrist: a forearm's length ahead of the shoulder pocket, a little in and down.
    const target = S_R.clone()
      .addScaledVector(D, (shoot ? 0.62 - 0.16 * kick : 0.6 + 0.6 * push) * L)
      .addScaledVector(inward, 0.32 * L)
      .addScaledVector(U, -(shoot ? 0.2 : 0.45) * L);
    solveTwoBone(armR.bone, foreR.bone, handR.bone, target, inward.clone().negate().addScaledVector(U, -0.7));
    // The rifle's line at rest (grip to grip), in the right hand's frame, turned onto D.
    const gR = tipR.clone().applyMatrix4(restR);
    const gL = tipL.clone().applyMatrix4(restL);
    const restRot = new THREE.Quaternion().setFromRotationMatrix(restR);
    const barrel = gL.clone().sub(gR).normalize().applyQuaternion(restRot.clone().invert());
    pointBone(handR.bone, barrel, D);
    // Where the left wrist sat on the rifle at rest, carried with the rifle.
    const carry = handR.bone.matrixWorld.clone().multiply(restR.clone().invert());
    const wristL = new THREE.Vector3().setFromMatrixPosition(restL).applyMatrix4(carry);
    solveTwoBone(armL.bone, foreL.bone, handL.bone, wristL, inward.clone().addScaledVector(U, -0.9));
    const handLWorld = new THREE.Quaternion().setFromRotationMatrix(carry).multiply(new THREE.Quaternion().setFromRotationMatrix(restL));
    handL.bone.parent!.getWorldQuaternion(ikP).invert();
    handL.bone.quaternion.copy(ikP.multiply(handLWorld));
    // Blend from the keyframed pose by the action's weight.
    if (w < 0.999) bones.forEach((b, i) => b.quaternion.copy(before[i].slerp(b.quaternion, w)));
  }
  update(f: Frame) {
    const { pose = 'rest', rider, robe, heavy } = this.info;
    const t = f.t * (heavy ? 0.7 : 1) + this.seed * 7;
    const alive = f.death < 0;
    const idle = alive ? 1 - 0.75 * f.move : 0;
    // Breathing, weight shifting from foot to foot, a glance about.
    const br = Math.sin(t * 1.7);
    this.add('chest', [0.025 * br, 0, 0], idle);
    this.add('head', [-0.015 * br + 0.06 * noise(t * 0.21 + 3), 0.35 * noise(t * 0.25), 0], idle);
    if (pose === 'rest' || pose === 'one') {
      this.add('armR', [0, 0, -0.03 * br], idle);
      this.add('armL', [0, 0, 0.03 * br], idle);
    }
    if (pose === 'one') this.add('armR', [0.05 * Math.sin(t * 0.8), 0, 0], idle);
    if (!rider) {
      const sway = Math.sin(t * 0.45);
      this.add('pelvis', [0, 0.04 * noise(t * 0.17), 0.035 * sway], idle);
      this.add('chest', [0, 0, -0.03 * sway], idle);
      this.add('legR', [0, 0, -0.035 * sway], idle);
      this.add('legL', [0, 0, -0.035 * sway], idle);
    }
    // Walking: legs and arms swinging, hips rolling, a bob at each step.
    if (f.move > 0.001 && alive) {
      const w = f.move;
      const s = Math.sin(f.phase);
      const c = Math.cos(f.phase);
      if (rider) {
        this.add('chest', [0.06 + 0.07 * Math.sin(f.phase * 2), 0, 0], w);
        this.add('head', [-0.05 * Math.sin(f.phase * 2), 0, 0], w);
      } else {
        const A = robe ? 0.5 : heavy ? 0.42 : 0.55;
        const B = robe ? 0.7 : 0.95;
        this.add('legR', [-A * s, 0, 0], w);
        this.add('legL', [A * s, 0, 0], w);
        this.add('shinR', [B * Math.pow(Math.max(0, c), 1.5) + 0.1, 0, 0], w);
        this.add('shinL', [B * Math.pow(Math.max(0, -c), 1.5) + 0.1, 0, 0], w);
        const swingR = pose === 'rest' ? 0.45 : pose === 'one' || pose === 'pole' ? 0.08 : 0;
        const swingL = pose === 'rest' || pose === 'one' || pose === 'pole' ? 0.45 : 0;
        this.add('armR', [swingR * s, 0, 0], w);
        this.add('armL', [-swingL * s, 0, 0], w);
        if (pose === 'rest') {
          this.add('foreR', [-0.25, 0, 0], w);
          this.add('foreL', [-0.25, 0, 0], w);
        }
        this.add('pelvis', [0, 0.1 * s, 0, (heavy ? 0.012 : 0.008) * Math.cos(f.phase * 2) - 0.004], w);
        this.add('chest', [heavy ? 0.04 : 0.09, -0.14 * s, 0], w);
        this.add('head', [-0.05, 0.08 * s, 0], w);
      }
    }
    // An action: a blow, a shot, a spell, a cheer.
    if (f.act && alive) {
      const keys = this.keysFor(f.act);
      if (keys) evalKeys(keys, f.act.u, f.actW, (r, o, w) => this.add(r, o, w));
    }
    // A blow received: thrown back, knees giving.
    if (f.hit > 0 && alive) {
      const e = f.hit;
      this.add('chest', [-0.32, 0, 0.1 * f.hitSide], e);
      this.add('head', [0.3, 0, 0], e);
      this.add('armR', [0.1, 0, -0.18], e);
      this.add('armL', [0.1, 0, 0.18], e);
      if (!rider) {
        this.add('shinR', [0.3, 0, 0], e);
        this.add('shinL', [0.3, 0, 0], e);
        this.add('legR', [-0.12, 0, 0], e);
        this.add('legL', [-0.12, 0, 0], e);
        this.add('pelvis', [0, 0, 0, -0.006], e);
      }
    }
    if (!alive) evalKeys(rider ? RIDER_DEATH : HUMAN_DEATH, f.death, 1, (r, o, w) => this.add(r, o, w));
    // Under a robe the legs barely show: bend them less, so the hem doesn't fold through itself.
    if (robe) for (const r of ['legR', 'legL', 'shinR', 'shinL']) {
      const b = this.b[r];
      if (b) {
        b.rx *= 0.45;
        b.ry *= 0.45;
        b.rz *= 0.45;
      }
    }
  }

  private keysFor(a: Act): readonly Key[] | null {
    const { pose = 'rest', rider, heavy } = this.info;
    switch (a.kind) {
      case 'melee':
        if (rider) return HUMAN_MELEE[pose === 'lance' ? 'lance' : 'sabre'];
        return HUMAN_MELEE[pose === 'rifle' ? 'bayonet' : pose === 'pole' ? 'thrust' : pose === 'one' ? 'chop' : heavy ? 'slam' : 'punch'];
      case 'shoot': {
        if (this.style.crew) return HUMAN_SHOOT.brace;
        const k = a.sub;
        if (k === 'grenade' || k === 'stone' || (k === 'arrow' && this.style.weapon !== 'bow')) return pose === 'rifle' ? HUMAN_SHOOT.rifle : HUMAN_SHOOT.throw;
        if (k === 'arrow') return HUMAN_SHOOT.bow;
        if (pose === 'rifle') return HUMAN_SHOOT.rifle;
        if (k === 'bullet') return pose === 'one' || rider ? HUMAN_SHOOT.pistol : this.info.robe ? ROBE_CAST : HUMAN_SHOOT.cast;
        return this.info.robe ? ROBE_CAST : HUMAN_SHOOT.cast;
      }
      case 'cast':
        if (this.info.robe) return ROBE_CAST;
        return pose === 'rifle' && !this.style.caster ? HUMAN_SHOOT.brace : HUMAN_SHOOT.cast;
      case 'throw':
        return HUMAN_SHOOT.throw;
      case 'brace':
        return rider ? null : HUMAN_SHOOT.brace;
      case 'cheer':
        if (this.info.robe && !rider) return cheerKeys(ROBE_CHEER);
        return cheerKeys(CHEERS[rider && pose !== 'lance' ? 'one' : pose] ?? CHEERS.rest);
      case 'ready':
        return readyKeys(READY[rider && pose !== 'lance' ? 'one' : pose] ?? READY.rest);
    }
    return null;
  }
}

/** Gait timing of each leg, as a fraction of the stride. */
function legOffset(gait: string, side: number, front: boolean, i: number): number {
  switch (gait) {
    case 'gallop':
      return front ? (side > 0 ? 0.5 : 0.62) : side > 0 ? 0 : 0.12;
    case 'amble':
      return front ? (side > 0 ? 0.25 : 0.75) : side > 0 ? 0 : 0.5;
    case 'biped':
      return side > 0 ? 0 : 0.5;
    case 'spider':
      return ((i + (side > 0 ? 1 : 0)) % 2) * 0.5;
    default: // trot and crawl: diagonal pairs
      return (side > 0) === front ? 0 : 0.5;
  }
}

class BeastCtl extends Ctl {
  private legs: { up: BoneRef | undefined; lo: BoneRef | undefined; side: number; front: boolean; off: number }[] = [];
  constructor(bones: THREE.Bone[], info: RigInfo, seed: number, private readonly style: Style) {
    super(bones, info, seed);
    const gait = info.gait ?? 'trot';
    (info.legs ?? []).forEach((l, i) => {
      const k = (gait === 'spider' ? i % 4 : i);
      this.legs.push({ up: this.b[`leg${i}`], lo: this.b[`leg${i}lo`], side: l.side, front: l.front, off: legOffset(gait, l.side, l.front, k) * Math.PI * 2 });
    });
  }
  override add(role: string, o: Off, w = 1) {
    if (role === 'fu' || role === 'hu' || role === 'fl' || role === 'hl') {
      const front = role[0] === 'f';
      for (const l of this.legs) if (l.front === front) (role[1] === 'u' ? l.up : l.lo)?.add(o, w);
      return;
    }
    super.add(role, o, w);
    if (role === 'neck' || role === 'tail') this.b[`${role}2`]?.add(o, w * 0.6);
  }
  update(f: Frame) {
    const { gait = 'trot', heavy } = this.info;
    const t = f.t * (heavy ? 0.6 : 1) + this.seed * 5;
    const alive = f.death < 0;
    const idle = alive ? 1 - 0.7 * f.move : 0;
    const sideways = gait === 'crawl' || gait === 'spider';
    // Breathing, a look about, the tail swishing.
    this.add('body', [0.012 * Math.sin(t * 1.4), 0, 0, 0.0025 * Math.sin(t * 1.4)], idle);
    this.add('neck', [0.06 * noise(t * 0.3 + 2), 0.3 * noise(t * 0.22), 0], idle);
    this.add('tail', [0, 0.18 * Math.sin(t * 1.1), 0], idle);
    this.b.tail2?.add([0, 0.25 * Math.sin(t * 1.1 - 0.8), 0], idle);
    if (gait === 'spider') for (const l of this.legs) l.up?.add([0, 0, l.side * 0.04 * Math.sin(t * 3 + l.off)], idle);
    // Gait.
    if (f.move > 0.001 && alive) {
      const w = f.move;
      const A = (gait === 'gallop' ? 0.6 : gait === 'amble' ? 0.3 : gait === 'biped' ? 0.6 : 0.45) * (heavy ? 0.75 : 1);
      for (const l of this.legs) {
        const p = f.phase + l.off;
        const s = Math.sin(p);
        const lift = Math.pow(Math.max(0, Math.cos(p)), 1.3);
        if (sideways) {
          l.up?.add([0, -l.side * A * s, l.side * 0.35 * lift], w);
        } else {
          l.up?.add([-A * s, 0, 0], w);
          l.lo?.add([(l.front ? 0.9 : 0.7) * lift, 0, 0], w);
        }
      }
      if (gait === 'gallop') {
        this.add('body', [0.07 * Math.sin(f.phase), 0, 0, 0.02 * Math.sin(f.phase + 0.8)], w);
        this.add('neck', [-0.14 * Math.sin(f.phase - 0.5), 0, 0], w);
        this.add('tail', [0.35, 0.1 * Math.sin(f.phase), 0], w);
      } else if (sideways) {
        this.add('body', [0, 0.12 * Math.sin(f.phase), 0, 0.004 * Math.cos(f.phase * 2)], w);
        this.add('neck', [0, -0.12 * Math.sin(f.phase), 0], w);
        this.add('tail', [0, -0.25 * Math.sin(f.phase), 0], w);
      } else {
        const bob = (heavy ? 0.012 : 0.008) * Math.cos(f.phase * 2);
        this.add('body', [0, 0.04 * Math.sin(f.phase), 0, bob], w);
        this.add('neck', [0.08 * Math.cos(f.phase * 2), 0, 0], w);
        this.add('tail', [0.15, 0.2 * Math.sin(f.phase), 0], w);
        this.b.arm0?.add([0.2 * Math.sin(f.phase), 0, 0], w);
        this.b.arm1?.add([-0.2 * Math.sin(f.phase), 0, 0], w);
      }
    }
    if (f.act && alive) {
      const keys = this.keysFor(f.act);
      if (keys) evalKeys(keys, f.act.u, f.actW, (r, o, w) => this.add(r, o, w));
    }
    if (f.hit > 0 && alive) {
      this.add('body', [-0.1, 0, 0.12 * f.hitSide], f.hit);
      this.add('neck', [-0.3, 0, 0], f.hit);
      this.add('tail', [0.2, 0, 0], f.hit);
    }
    if (!alive) {
      if (sideways) {
        for (const l of this.legs) l.up?.add([0, 0, l.side * 0.9], Math.min(1, f.death * 2));
        this.add('body', [0, 0, 0, -0.04], f.death);
      } else evalKeys(BEAST_DEATH, f.death, 1, (r, o, w) => this.add(r, o, w));
    }
  }

  private keysFor(a: Act): readonly Key[] | null {
    const { gait } = this.info;
    switch (a.kind) {
      case 'melee':
        if (gait === 'spider' || gait === 'crawl') return SPIDER_MELEE;
        if (this.style.antlers) return BEAST_MELEE.gore;
        return BEAST_MELEE[gait === 'gallop' || gait === 'amble' ? 'rear' : 'bite'];
      case 'shoot':
      case 'cast':
      case 'throw':
        return BEAST_SHOOT;
      case 'cheer':
        return cheerKeys(BEAST_CHEER);
      case 'ready':
        return readyKeys({ neck: [-0.3, 0, 0], neck2: [-0.15, 0, 0], body: [-0.05, 0, 0, 0.006], tail: [0.25, 0, 0] });
      case 'brace':
        return [[0, {}], [0.3, { body: [0.1, 0, 0, -0.008], neck: [0.2, 0, 0], fu: [-0.15, 0, 0] }], [0.8, { body: [0.1, 0, 0, -0.008], neck: [0.2, 0, 0] }], [1, {}]];
    }
    return null;
  }
}

/** A scuttler's blow: forelegs up, then down on the foe. */
const SPIDER_MELEE: readonly Key[] = [
  [0, {}],
  [0.42, { body: [-0.25, 0, 0, 0.01], neck: [-0.2, 0, 0] }],
  [STRIKE, { body: [0.18, 0, 0, -0.004], neck: [0.3, 0, 0] }, 'in'],
  [0.72, { body: [0.1, 0, 0] }],
  [1, {}, 'out'],
];

class WingCtl extends Ctl {
  private wings: { root: BoneRef | undefined; tip: BoneRef | undefined; side: number }[] = [];
  constructor(bones: THREE.Bone[], info: RigInfo, seed: number) {
    super(bones, info, seed);
    (info.legs ?? []).forEach((l, i) => this.wings.push({ root: this.b[`wing${i}`], tip: this.b[`wing${i}tip`], side: l.side }));
  }
  update(f: Frame) {
    const bat = this.info.wing === 'bat';
    const t = f.t + this.seed * 3;
    const alive = f.death < 0;
    // Aloft: a steady beat, harder when moving. Grounded: folded, now and then a stretch.
    const beat = f.flying ? 1 : Math.max(f.move, f.act?.kind === 'cheer' ? f.actW : 0);
    const rate = (f.flying ? 2.2 : 3) + 1.6 * f.move;
    const flap = Math.sin(t * rate * Math.PI * 2 * 0.5);
    const stretch = f.flying ? 0 : Math.max(0, Math.sin(t * 0.35) - 0.85) * 4;
    for (const wg of this.wings) {
      const s = wg.side;
      if (!alive) {
        wg.root?.add([0.2, 0, -s * 0.7], f.death);
        continue;
      }
      // Folded: swept back and down.
      const fold = (1 - beat) * (bat ? 1 : 0.6) * (1 - stretch);
      wg.root?.add([0, -s * 0.45, -s * 0.35], fold);
      wg.tip?.add([0, -s * 0.5, -s * 0.6], fold);
      // Beating.
      const amp = bat ? 0.6 : 0.5;
      wg.root?.add([0, 0, s * amp * flap], beat);
      wg.tip?.add([0, 0, s * amp * 0.8 * Math.sin(t * rate * Math.PI - 0.7)], beat);
      wg.root?.add([0, 0, s * 0.4 * Math.sin(t * 6)], stretch);
      if (f.act && (f.act.kind === 'melee' || f.act.kind === 'shoot' || f.act.kind === 'cast')) {
        // Wings thrown wide before the blow, beaten down on it.
        evalKeys(WING_STRIKE, f.act.u, f.actW, (_r, o, w) => wg.root?.add([o[0], o[1], s * o[2]], w));
      }
      if (f.hit > 0) wg.root?.add([0, 0, s * 0.35], f.hit);
    }
  }
}

const WING_STRIKE: readonly Key[] = [
  [0, {}],
  [0.42, { w: [0, 0, 0.7] }],
  [STRIKE, { w: [0, 0, -0.45] }, 'in'],
  [1, {}, 'out'],
];

/**
 * A shapeless mass: lobes swell and draw in out of step, a ripple runs
 * through it front to back as it surges along, it gathers itself and
 * flings the front of its bulk at a foe, and in death it slumps flat.
 */
class BlobCtl extends Ctl {
  private lobes: { r: BoneRef; dir: THREE.Vector3; front: number; i: number }[] = [];
  constructor(bones: THREE.Bone[], info: RigInfo, seed: number) {
    super(bones, info, seed);
    for (let i = 0; i < 6; i++) {
      const r = this.b[`lobe${i}`];
      if (!r) continue;
      const dir = r.restPos.clone().setY(0).normalize();
      this.lobes.push({ r, dir, front: dir.z, i });
    }
  }
  update(f: Frame) {
    const t = f.t + this.seed * 9;
    const alive = f.death < 0;
    const body = this.b.body;
    const crown = this.b.crown;
    if (!alive) {
      const k = easeFn.out(f.death);
      for (const l of this.lobes) {
        l.r.ds += 0.25 * k;
        l.r.py -= 0.05 * k;
      }
      if (body) body.py -= 0.03 * k;
      if (crown) {
        crown.py -= 0.08 * k;
        crown.ds -= 0.3 * k;
      }
      return;
    }
    // Seething: each lobe on its own slow breath, the crown bobbing, the mass turning.
    for (const l of this.lobes) {
      const b = Math.sin(t * (1.4 + 0.25 * l.i) + l.i * 2.1);
      l.r.ds += 0.09 * b;
      l.r.px += l.dir.x * 0.01 * b;
      l.r.pz += l.dir.z * 0.01 * b;
      // Surging along: a ripple runs from the back to the front.
      if (f.move > 0) {
        const w = Math.sin(f.phase * 2 - l.front * 2.5);
        l.r.ds += 0.16 * w * f.move;
        l.r.py += 0.012 * Math.max(0, w) * f.move;
      }
    }
    if (crown) {
      crown.py += 0.01 * Math.sin(t * 1.1);
      crown.ds += 0.06 * Math.sin(t * 1.7 + 1);
    }
    if (body) {
      body.ry += 0.2 * Math.sin(t * 0.25);
      body.rx += 0.08 * f.move;
    }
    // Gathering and flinging itself forward; spitting or reaching out with the mind.
    if (f.act) {
      const u = f.act.u;
      const w = f.actW;
      const gather = u < 0.42 ? easeFn.io(u / 0.42) : u < STRIKE ? 1 - easeFn.in((u - 0.42) / (STRIKE - 0.42)) : 0;
      const fling = u < 0.42 ? 0 : u < STRIKE ? easeFn.in((u - 0.42) / (STRIKE - 0.42)) : 1 - easeFn.out((u - STRIKE) / (1 - STRIKE));
      const melee = f.act.kind === 'melee';
      for (const l of this.lobes) {
        const fr = Math.max(0, l.front);
        l.r.ds += (-0.12 * gather + (melee ? 0.35 * fr : 0.15) * fling) * w;
        if (melee) l.r.pz += 0.07 * fr * fling * w;
      }
      if (crown) crown.ds += (0.15 * gather + (melee ? 0 : 0.35 * fling)) * w;
      if (body) body.rx += (-0.1 * gather + (melee ? 0.22 : 0.05) * fling) * w;
      if (f.act.kind === 'cheer') for (const l of this.lobes) l.r.ds += 0.2 * Math.sin(u * Math.PI * 4 + l.i) * w;
    }
    if (f.hit > 0) {
      for (const l of this.lobes) l.r.ds -= 0.15 * f.hit;
      if (body) body.rz += 0.1 * f.hit * f.hitSide;
    }
  }
}

/**
 * The walking iron tower: four splayed legs stepping in diagonal pairs, the
 * whole tower rocking over them; it rears its front legs and brings them
 * down on a foe, and when it falls its legs splay and it sinks.
 */
class TowerCtl extends Ctl {
  private legs: { r: BoneRef | undefined; L: THREE.Vector3; out: THREE.Vector3; front: boolean; off: number }[] = [];
  constructor(bones: THREE.Bone[], info: RigInfo, seed: number) {
    super(bones, info, seed);
    [[1, 1], [1, -1], [-1, -1], [-1, 1]].forEach(([cx, cz], k) => {
      this.legs.push({
        r: this.b[`leg${k}`],
        L: new THREE.Vector3(cx * 0.1, -0.22, cz * 0.1),
        out: new THREE.Vector3(cx, 0, cz).normalize(),
        front: cz > 0,
        off: (cx * cz > 0 ? 0 : 1) * Math.PI,
      });
    });
  }
  /** Rotate a leg so its foot moves by d (small): ω = L × d / |L|². */
  private moveFoot(l: TowerCtl['legs'][number], d: THREE.Vector3, w: number) {
    const r = new THREE.Vector3().crossVectors(l.L, d).divideScalar(l.L.lengthSq());
    l.r?.add([r.x, r.y, r.z], w);
  }

  /**
   * Step a splayed leg: swing it forward about the vertical (which keeps the
   * foot's height) and lift it about its own sideways axis.
   */
  private step(l: TowerCtl['legs'][number], lift: number, fwd: number, w: number) {
    const L = l.L;
    const yaw = Math.abs(L.x) > 1e-4 ? -fwd / L.x : 0;
    const a = new THREE.Vector3(-L.z, 0, L.x).normalize();
    const up = new THREE.Vector3().crossVectors(a, L).y;
    const q = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, yaw * w).multiply(new THREE.Quaternion().setFromAxisAngle(a, (Math.abs(up) > 1e-5 ? lift / up : 0) * w));
    const e = new THREE.Euler().setFromQuaternion(q);
    l.r?.add([e.x, e.y, e.z], 1);
  }
  update(f: Frame) {
    const alive = f.death < 0;
    const body = this.b.body;
    if (!alive) {
      for (const l of this.legs) this.moveFoot(l, l.out.clone().multiplyScalar(0.09).setY(0.02), Math.min(1, f.death * 1.5));
      body?.add([0.12, 0, 0.18, -0.12], f.death);
      return;
    }
    if (f.move > 0.001) {
      const w = f.move;
      for (const l of this.legs) {
        const p = f.phase + l.off;
        this.step(l, 0.05 * Math.max(0, Math.sin(p)), 0.05 * Math.cos(p), w);
      }
      // Rocking over the planted pair.
      body?.add([0.03, 0, 0.035 * Math.sin(f.phase), 0.01 * Math.abs(Math.sin(f.phase))], w);
    }
    if (f.act && f.act.kind === 'melee') {
      const u = f.act.u;
      const up = u < 0.42 ? easeFn.io(u / 0.42) : u < STRIKE ? 1 - easeFn.in((u - 0.42) / (STRIKE - 0.42)) * 1.15 : -0.15 * (1 - easeFn.out((u - STRIKE) / (1 - STRIKE)));
      for (const l of this.legs) if (l.front) this.step(l, 0.1, 0.03, up * f.actW);
      body?.add([-0.12 * Math.max(0, up), 0, 0], f.actW);
    } else if (f.act && f.act.kind !== 'cheer') {
      // Bracing for the discharge of the mast.
      body?.add([0, 0, 0, -0.006], f.actW);
    }
    if (f.hit > 0) body?.add([-0.04, 0, 0.05 * f.hitSide], f.hit);
  }
}

class TripodCtl extends Ctl {
  private legs: { up: BoneRef | undefined; lo: BoneRef | undefined; L: THREE.Vector3; out: THREE.Vector3 }[] = [];
  constructor(bones: THREE.Bone[], info: RigInfo, seed: number) {
    super(bones, info, seed);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + Math.PI / 2;
      const H = 0.6;
      const L = new THREE.Vector3(Math.cos(a) * 0.25, 0.012 - (H - 0.06), Math.sin(a) * 0.25);
      this.legs.push({ up: this.b[`leg${k}`], lo: this.b[`leg${k}lo`], L, out: new THREE.Vector3(Math.cos(a), 0, Math.sin(a)) });
    }
  }
  /** Rotate a leg so its foot moves by d (small): ω = L × d / |L|². */
  private moveFoot(i: number, d: THREE.Vector3, w: number) {
    const l = this.legs[i];
    const r = new THREE.Vector3().crossVectors(l.L, d).divideScalar(l.L.lengthSq());
    l.up?.add([r.x, r.y, r.z], w);
  }
  update(f: Frame) {
    const t = f.t * 0.6 + this.seed * 4;
    const alive = f.death < 0;
    const idle = alive ? 1 : 0;
    // The hood turns, searching; the tentacles drift.
    this.add('body', [0.03 * Math.sin(t * 0.5), 0.35 * noise(t * 0.2), 0], idle);
    for (let i = 0; i < 3; i++) this.add(`ten${i}`, [0.15 * Math.sin(t * 1.3 + i), 0, 0.12 * Math.sin(t * 0.9 + i * 2)], 1);
    if (f.move > 0.001 && alive) {
      const w = f.move;
      for (let k = 0; k < 3; k++) {
        const p = f.phase + (k * Math.PI * 2) / 3;
        const lift = Math.max(0, Math.sin(p));
        this.moveFoot(k, new THREE.Vector3(0, 0.12 * lift, 0.09 * Math.cos(p)), w);
      }
      this.add('body', [0.06, 0, 0.05 * Math.sin(f.phase), 0.015 * Math.sin(f.phase * 3)], w);
    }
    if (f.act && alive) {
      const u = f.act.u;
      if (f.act.kind === 'melee') {
        // Rear the front leg up and bring it down on the foe.
        const up = u < 0.42 ? easeFn.io(u / 0.42) : u < STRIKE ? 1 - easeFn.in((u - 0.42) / (STRIKE - 0.42)) * 1.2 : -0.2 * (1 - easeFn.out((u - STRIKE) / (1 - STRIKE)));
        this.moveFoot(0, new THREE.Vector3(0, 0.2, 0.08), up * f.actW);
        this.add('body', [0.15 * Math.max(0, -up + 0.3), 0, 0], f.actW);
      } else {
        // The heat-ray swings up to bear, and the hood leans in behind it.
        evalKeys(TRIPOD_AIM, u, f.actW, (r, o, w) => this.add(r, o, w));
      }
    }
    if (f.hit > 0 && alive) this.add('body', [-0.12, 0, 0.12 * f.hitSide], f.hit);
    if (!alive) {
      for (let k = 0; k < 3; k++) this.moveFoot(k, this.legs[k].out.clone().multiplyScalar(0.16).setY(-0.02), Math.min(1, f.death * 1.5));
      this.add('body', [0.3, 0, 0.2, -0.25], f.death);
      for (let i = 0; i < 3; i++) this.add(`ten${i}`, [0.5, 0, 0], f.death);
    }
  }
}

const TRIPOD_AIM: readonly Key[] = [
  [0, {}],
  [0.36, { arm: [-0.35, 0.15, 0], body: [0.1, 0, 0] }],
  [0.85, { arm: [-0.35, 0.15, 0], body: [0.1, 0, 0] }],
  [1, {}],
];

class GunCtl extends Ctl {
  update(f: Frame) {
    const g = this.b.gun;
    if (!g || !f.act || f.death >= 0 || f.act.kind !== 'shoot') return;
    const u = f.act.u;
    if (u < RELEASE) return;
    const k = (u - RELEASE) / (1 - RELEASE);
    if (this.isMaxim) {
      // A burst: the gun chatters on its tripod.
      const e = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      g.rx += -0.04 * Math.abs(Math.sin(f.t * 55)) * e;
      g.ry += 0.03 * Math.sin(f.t * 37) * e;
      g.pz += -0.006 * Math.abs(Math.sin(f.t * 60)) * e;
    } else {
      // A heavy gun leaps back on its trail and runs out again.
      const e = k < 0.08 ? easeFn.out(k / 0.08) : 1 - easeFn.io((k - 0.08) / 0.92);
      g.pz += -0.06 * e;
      g.rx += -0.12 * e;
    }
  }
  isMaxim = false;
}

/** Whole-figure motion for machines and spirits. */
function rootMotion(arch: string, f: Frame, seed: number, inner: THREE.Object3D, rest: { pos: THREE.Vector3; scale: THREE.Vector3 }) {
  const t = f.t + seed * 10;
  let rx = 0;
  let ry = 0;
  let rz = 0;
  let py = 0;
  let sx = 1;
  let sy = 1;
  const shot = f.act && f.act.kind !== 'cheer' && f.act.u >= RELEASE ? Math.exp(-(f.act.u - RELEASE) * 12) * f.actW : 0;
  switch (arch) {
    case 'ship':
    case 'submarine':
      rz = 0.03 * Math.sin(t * 0.9) - 0.06 * shot;
      rx = 0.02 * Math.sin(t * 0.7 + 1) - 0.04 * f.move;
      py = 0.01 * Math.sin(t * 1.1);
      break;
    case 'airship':
      py = 0.025 * Math.sin(t * 0.8);
      rx = 0.03 * Math.sin(t * 0.6) + 0.06 * f.move - 0.05 * shot;
      rz = 0.02 * Math.sin(t * 0.5 + 2);
      break;
    case 'landship':
      py = f.move * 0.004 * Math.sin(t * 40);
      rx = f.move * 0.015 * Math.sin(f.phase * 2) - 0.05 * shot;
      break;
    case 'tower':
      rz = 0.015 * Math.sin(t * 0.5);
      break;
    case 'elemental':
      ry = t * 0.8;
      py = 0.03 * Math.sin(t * 1.5);
      sx = sy = 1 + 0.06 * Math.sin(t * 3) + 0.2 * shot;
      break;
    case 'wraith':
      py = 0.03 * Math.sin(t * 1.3);
      rz = 0.06 * Math.sin(t * 0.9);
      rx = 0.08 * f.move;
      break;
    case 'shoggoth':
      sx = 1 + 0.05 * Math.sin(t * 2) + 0.06 * f.move * Math.sin(f.phase * 2);
      sy = 1 - 0.06 * Math.sin(t * 2) - 0.08 * f.move * Math.sin(f.phase * 2);
      break;
    case 'settler':
      rz = f.move * 0.03 * Math.sin(f.phase * 2);
      py = f.move * 0.004 * Math.abs(Math.sin(f.phase * 3));
      break;
    default:
      return;
  }
  if (f.hit > 0) rz += 0.06 * f.hit * f.hitSide;
  if (f.death >= 0) return;
  inner.position.set(rest.pos.x, rest.pos.y + py, rest.pos.z);
  inner.rotation.set(rx, ry, rz);
  inner.scale.set(rest.scale.x * sx, rest.scale.y * sy, rest.scale.z * sx);
}

// ───────────────────────── the animator ─────────────────────────

interface Style {
  arch: string;
  weapon: string;
  flying: boolean;
  antlers: boolean;
  caster: boolean;
  crew: boolean;
}

/** World distance for one full stride, by archetype (scaled by the figure's size). */
function strideOf(arch: string, heavy: boolean): number {
  if (arch === 'cavalry' || arch === 'beast' || arch === 'drake' || arch === 'sphinx') return 0.6;
  if (arch === 'tripod' || arch === 'tower') return 1.2;
  if (heavy) return 0.75;
  return 0.42;
}

let seedCounter = 1;

export class FigureAnimator {
  private ctls: Ctl[] = [];
  private inner: THREE.Object3D | undefined;
  private innerRest: { pos: THREE.Vector3; scale: THREE.Vector3 } | undefined;
  private readonly style: Style;
  private readonly seed = (seedCounter++ * 0.618034) % 1;
  private t = this.seed * 100;
  private moveTarget = 0;
  private move = 0;
  private phase = this.seed * Math.PI * 2;
  private act: Act | null = null;
  private actW = 0;
  private hitT = -1;
  private hitSide = 1;
  private deathT = -1;
  private readonly stride: number;
  /** Whether the figure has bones (machines and spirits move as a whole). */
  readonly rigged: boolean;

  constructor(private readonly fig: THREE.Object3D) {
    const def = unitDef((fig.userData.defId as string) ?? 'albion_fusiliers');
    this.style = {
      arch: def.model.arch,
      weapon: def.model.weapon ?? 'none',
      flying: !!fig.userData.flying,
      antlers: !!def.model.antlers,
      caster: def.model.arch === 'mage' || def.model.arch === 'ascendant',
      crew: def.model.arch === 'gunteam' || def.model.arch === 'artillery',
    };
    this.inner = fig.children.find((c) => !(c as THREE.Bone).isBone);
    if (this.inner) this.innerRest = { pos: this.inner.position.clone(), scale: this.inner.scale.clone() };
    // Gather the bones of each rig.
    let skeleton: THREE.Skeleton | undefined;
    fig.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) skeleton ??= (o as THREE.SkinnedMesh).skeleton;
    });
    const rigs = new Map<number, THREE.Bone[]>();
    fig.traverse((o) => {
      const bn = o as THREE.Bone;
      if (!bn.isBone || bn.userData.rig == null || bn.userData.rig < 0) return;
      const list = rigs.get(bn.userData.rig) ?? [];
      list.push(bn);
      rigs.set(bn.userData.rig, list);
    });
    let heavy = false;
    let n = 0;
    for (const bones of rigs.values()) {
      const info = bones.find((b) => b.userData.info)?.userData.info as RigInfo | undefined;
      if (!info) continue;
      const seed = this.seed + n++ * 0.37;
      heavy ||= !!info.heavy;
      if (info.kind === 'humanoid') this.ctls.push(new HumanCtl(bones, info, seed, this.style, fig, skeleton));
      else if (info.kind === 'beast') this.ctls.push(new BeastCtl(bones, info, seed, this.style));
      else if (info.kind === 'wings') this.ctls.push(new WingCtl(bones, info, seed));
      else if (info.kind === 'tripod') this.ctls.push(new TripodCtl(bones, info, seed));
      else if (info.kind === 'blob') this.ctls.push(new BlobCtl(bones, info, seed));
      else if (info.kind === 'tower') this.ctls.push(new TowerCtl(bones, info, seed));
      else if (info.kind === 'gun') {
        const g = new GunCtl(bones, info, seed);
        g.isMaxim = this.style.arch === 'gunteam';
        this.ctls.push(g);
      }
    }
    this.rigged = this.ctls.length > 0;
    this.stride = strideOf(this.style.arch, heavy || (def.model.scale ?? 1) > 1.2);
  }

  /** Start or stop walking (the gait blends in and out). */
  setMoving(on: boolean) {
    this.moveTarget = on ? 1 : 0;
  }

  /**
   * Advance the gait by a distance moved in the world. Strides are capped at
   * a brisk rate, so a fast glide reads as a run rather than a blur of legs.
   */
  advance(worldDist: number, dt: number) {
    const ws = this.fig.getWorldScale(V).x || 1;
    const cycles = worldDist / (this.stride * ws);
    const cap = dt * 3.2;
    this.phase += Math.min(cycles, cap) * Math.PI * 2;
  }

  /** Drive an action to a point (0..1); the caller times it, so a blow lands on cue. */
  pose(kind: ActKind, u: number, sub = '') {
    if (!this.act || this.act.kind !== kind || this.act.dur) this.act = { kind, sub, u, dur: 0 };
    this.act.u = u;
    this.act.sub = sub;
  }

  /** Drop the current action at once (its pose has already returned to rest). */
  end() {
    this.act = null;
  }

  /** Let the current action run to its end on its own, over `dur` seconds. */
  finish(dur = 0.25) {
    if (!this.act) return;
    this.act.dur = dur / Math.max(0.01, 1 - this.act.u);
  }

  /** Play a whole action on its own clock. */
  play(kind: ActKind, dur: number, sub = '') {
    this.act = { kind, sub, u: 0, dur };
  }

  /** A blow received, from the side `side` (-1 right, 1 left). */
  hit(power = 1, side = Math.random() < 0.5 ? -1 : 1) {
    this.hitT = 0;
    this.hitSide = side * Math.min(1.5, power);
  }

  die() {
    if (this.deathT < 0) this.deathT = 0;
  }

  get dead(): boolean {
    return this.deathT >= 0;
  }

  update(dt: number) {
    this.t += dt;
    this.move += (this.moveTarget - this.move) * Math.min(1, dt * 10);
    if (this.moveTarget === 0 && this.move < 0.01) this.move = 0;
    if (this.act) {
      if (this.act.dur > 0) {
        this.act.u += dt / this.act.dur;
        if (this.act.u >= 1) this.act = null;
      }
      this.actW = Math.min(1, this.actW + dt * 12);
    }
    if (!this.act) this.actW = 0;
    let hit = 0;
    if (this.hitT >= 0) {
      this.hitT += dt;
      const k = this.hitT / 0.32;
      hit = k >= 1 ? 0 : k < 0.15 ? k / 0.15 : Math.pow(1 - (k - 0.15) / 0.85, 2);
      if (k >= 1) this.hitT = -1;
    }
    if (this.deathT >= 0) this.deathT = Math.min(1, this.deathT + dt / 0.6);
    const f: Frame = {
      t: this.t,
      dt,
      move: this.move,
      phase: this.phase,
      act: this.act,
      actW: this.actW,
      hit,
      hitSide: Math.sign(this.hitSide) * Math.min(1, Math.abs(this.hitSide)),
      death: this.deathT,
      flying: this.style.flying,
    };
    f.hit *= Math.min(1.5, Math.abs(this.hitSide) || 1);
    for (const c of this.ctls) {
      for (const r of Object.values(c.b)) r.reset();
      c.update(f);
      for (const r of Object.values(c.b)) r.apply();
      c.post?.(f);
    }
    if (this.inner && this.innerRest) rootMotion(this.style.arch, f, this.seed, this.inner, this.innerRest);
  }
}
const V = new THREE.Vector3();
