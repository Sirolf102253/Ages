/**
 * City fortifications on the battlefield: a line of wall across the field,
 * with a gate and (for a Bastion) two round gun towers. Earthworks are a
 * sloped bank topped with sharpened stakes; a Bastion is dressed stone with
 * merlons. Each hex of wall joins up with its neighbours along the line.
 */
import * as THREE from 'three';
import { mat } from './models';

export type FortKind = 'wall' | 'gate' | 'tower';

const STONE = 0x8c857a;
const EARTH = 0x5a4a38;
const TIMBER = 0x6a5440;
const IRON = 0x2a2826;

function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** A length of wall from `a` to `b` (world positions at ground level). */
function span(level: 1 | 2, a: THREE.Vector3, b: THREE.Vector3, mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const len = a.distanceTo(b);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  g.position.copy(mid);
  g.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
  if (level === 2) {
    // Plinth, wall and a walk of merlons.
    g.add(box(0.78, 0.22, len + 0.04, mats.stone));
    g.add(box(0.56, 1.25, len + 0.02, mats.stone));
    const n = Math.max(1, Math.round(len / 0.32));
    for (let i = 0; i < n; i++) {
      if (i % 2) continue;
      const z = -len / 2 + (i + 0.5) * (len / n);
      g.add(box(0.16, 0.2, len / n * 0.9, mats.stone, -0.2, 1.25, z));
      g.add(box(0.16, 0.2, len / n * 0.9, mats.stone, 0.2, 1.25, z));
    }
  } else {
    // An earth bank with a revetment of sharpened stakes.
    const shape = new THREE.Shape();
    shape.moveTo(-0.5, 0);
    shape.lineTo(0.5, 0);
    shape.lineTo(0.2, 0.5);
    shape.lineTo(-0.2, 0.5);
    shape.closePath();
    const bank = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: len + 0.05, bevelEnabled: false }), mats.earth);
    bank.geometry.translate(0, 0, -(len + 0.05) / 2);
    bank.castShadow = bank.receiveShadow = true;
    g.add(bank);
    const n = Math.max(2, Math.round(len / 0.16));
    for (let i = 0; i < n; i++) {
      const z = -len / 2 + (i + 0.5) * (len / n);
      const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.55, 5), mats.timber);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.12, 5), mats.timber);
      tip.position.y = 0.33;
      stake.add(tip);
      stake.position.set(-0.12 + (i % 2) * 0.05, 0.72, z);
      // leaning out towards the attackers (who come from -x in the span's frame after rotation)
      stake.rotation.x = 0;
      stake.rotation.z = 0.35;
      stake.castShadow = true;
      g.add(stake);
    }
  }
  return g;
}

interface Mats {
  stone: THREE.Material;
  slate: THREE.Material;
  earth: THREE.Material;
  timber: THREE.Material;
  iron: THREE.Material;
  flag: THREE.Material;
}

const matCache = new Map<number, Mats>();
function materials(color: number): Mats {
  let m = matCache.get(color);
  if (!m) {
    m = {
      stone: mat(STONE, { tex: 'stone', texScale: 1.4, rough: 0.95 }),
      slate: mat(0x4a4c52, { tex: 'slate', texScale: 2, rough: 0.8 }),
      earth: mat(EARTH, { rough: 1 }),
      timber: mat(TIMBER, { tex: 'planks', texScale: 2.5, rough: 0.9 }),
      iron: mat(IRON, { metal: 0.6, rough: 0.6 }),
      flag: mat(color, { rough: 0.9 }),
    };
    matCache.set(color, m);
  }
  return m;
}

/**
 * Build one hex of fortification at `center`, joining towards `ends` (the
 * midpoints to the neighbouring hexes of the wall line). `outward` points
 * towards the attackers.
 */
export function buildFortification(kind: FortKind, level: 1 | 2, center: THREE.Vector3, ends: THREE.Vector3[], outward: THREE.Vector3, ownerColor: number): THREE.Group {
  const mats = materials(ownerColor);
  const g = new THREE.Group();
  const face = Math.atan2(outward.x, outward.z);
  if (kind === 'wall') {
    for (const e of ends) g.add(span(level, center, e, mats));
    if (level === 2) g.add(box(0.62, 1.32, 0.62, mats.stone, center.x, 0, center.z));
    else {
      const knot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.48, 0.5, 8), mats.earth);
      knot.position.set(center.x, 0.25, center.z);
      g.add(knot);
    }
  } else if (kind === 'gate') {
    // Flanking piers joined to the wall, and the gate itself between them.
    const along = ends.length >= 2 ? ends[1].clone().sub(ends[0]).setY(0).normalize() : new THREE.Vector3(0, 0, 1);
    for (const e of ends) {
      const towards = e.clone().sub(center).setY(0);
      const pierAt = center.clone().addScaledVector(towards.clone().normalize(), 0.42);
      g.add(span(level, pierAt, e, mats));
      const pier = level === 2 ? box(0.6, 1.65, 0.36, mats.stone) : box(0.16, 1.15, 0.16, mats.timber);
      pier.position.x = pierAt.x;
      pier.position.z = pierAt.z;
      pier.rotation.y = Math.atan2(along.x, along.z);
      g.add(pier);
    }
    const doors = new THREE.Group();
    doors.position.copy(center);
    doors.rotation.y = Math.atan2(along.x, along.z);
    if (level === 2) {
      // A gatehouse straddling the wall: dark gates on both faces under a slate roof.
      doors.add(box(1.0, 1.75, 1.05, mats.stone));
      for (const sx of [-1, 1]) {
        doors.add(box(0.04, 1.0, 0.56, mats.timber, sx * 0.51, 0));
        for (const y of [0.2, 0.5, 0.8]) doors.add(box(0.05, 0.05, 0.58, mats.iron, sx * 0.53, y));
        doors.add(box(0.08, 0.16, 0.72, mats.stone, sx * 0.52, 1.02));
      }
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.88, 0.75, 4), mats.slate);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = 2.12;
      roof.castShadow = true;
      doors.add(roof);
    } else {
      // A barricade of timber and wire.
      doors.add(box(0.1, 0.8, 0.7, mats.timber));
      const x1 = box(0.06, 0.06, 0.95, mats.timber, 0, 0.4);
      x1.rotation.x = 0.7;
      const x2 = box(0.06, 0.06, 0.95, mats.timber, 0, 0.4);
      x2.rotation.x = -0.7;
      doors.add(x1, x2);
    }
    g.add(doors);
  } else {
    // A round casemated tower with a crenellated top and the defenders' flag.
    for (const e of ends) g.add(span(level, center, e, mats));
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.9, 1.9, 16), mats.stone);
    body.position.set(center.x, 0.95, center.z);
    body.castShadow = body.receiveShadow = true;
    g.add(body);
    // A string course and a crown of merlons.
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.84, 0.12, 16), mats.stone);
    band.position.set(center.x, 1.84, center.z);
    g.add(band);
    for (let i = 0; i < 12; i++) {
      if (i % 2) continue;
      const a = (i / 12) * Math.PI * 2;
      const m = box(0.26, 0.26, 0.2, mats.stone, center.x + Math.cos(a) * 0.72, 1.9, center.z + Math.sin(a) * 0.72);
      m.rotation.y = -a;
      g.add(m);
    }
    // Gun port facing the attackers.
    const port = box(0.08, 0.16, 0.32, mats.iron);
    port.position.set(center.x + outward.x * 0.86, 1.05, center.z + outward.z * 0.86);
    port.rotation.y = face + Math.PI / 2;
    g.add(port);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 5), mats.iron);
    pole.position.set(center.x, 2.45, center.z);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.26), mats.flag);
    (flag.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    flag.position.set(center.x + 0.21, 2.75, center.z);
    g.add(pole, flag);
    g.userData.top = new THREE.Vector3(center.x + outward.x * 0.5, 1.6, center.z + outward.z * 0.5);
  }
  g.userData.kind = kind;
  return g;
}

/** A heap of broken masonry (or earth and splintered stakes) where a wall stood. */
export function buildRubble(level: 1 | 2, center: THREE.Vector3, seed: number): THREE.Group {
  const mats = materials(0xffffff);
  const g = new THREE.Group();
  const rnd = (k: number) => {
    const x = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  const n = level === 2 ? 9 : 6;
  for (let i = 0; i < n; i++) {
    const s = 0.12 + rnd(i) * 0.2;
    const m = level === 2 ? mats.stone : i % 2 ? mats.earth : mats.timber;
    const piece = level === 2 || i % 2 ? box(s * 1.4, s, s * 1.1, m) : box(0.05, 0.05, 0.5, m);
    const a = rnd(i + 10) * Math.PI * 2;
    const r = rnd(i + 20) * 0.6;
    piece.position.set(center.x + Math.cos(a) * r, rnd(i + 30) * 0.05, center.z + Math.sin(a) * r);
    piece.rotation.set(rnd(i + 40), rnd(i + 50) * 3, rnd(i + 60));
    g.add(piece);
  }
  return g;
}
