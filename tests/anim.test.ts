import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { UNITS } from '../src/core/data/units';
import { loadFigureAssetsFrom } from '../src/render/figureAssets';
import { unitFigure } from '../src/render/models';
import { FigureAnimator, RELEASE, STRIKE, solveTwoBone, type ActKind } from '../src/render/figureAnim';
import { boneDist, skinByDistance, type RigBone } from '../src/render/rig';

beforeAll(async () => {
  // Stone-skinned figures ask for photographic textures; in Node an image element that never loads will do.
  const g = globalThis as unknown as { document?: unknown };
  g.document ??= { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, setAttribute() {}, style: {} }) };
  const glb = readFileSync('public/models/figures.glb');
  const info = JSON.parse(readFileSync('public/models/figures.json', 'utf8'));
  await loadFigureAssetsFrom(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), info);
});

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function skinned(fig: THREE.Object3D): THREE.SkinnedMesh[] {
  const out: THREE.SkinnedMesh[] = [];
  fig.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) out.push(o as THREE.SkinnedMesh);
  });
  return out;
}

/** Where a vertex of a skinned mesh is drawn, in the figure's space. */
function drawn(m: THREE.SkinnedMesh, i: number): THREE.Vector3 {
  return m.getVertexPosition(i, new THREE.Vector3());
}

describe('procedural rigs', () => {
  it('skins a vertex to the nearest bone, and blends two across a joint', () => {
    const bones: RigBone[] = [
      { role: 'root', rig: -1, parent: -1, pivot: v(0, 0, 0), segs: [] },
      { role: 'upper', rig: 0, parent: 0, pivot: v(0, 1, 0), segs: [{ a: v(0, 1, 0), b: v(0, 0.5, 0), r: 0.1 }] },
      { role: 'lower', rig: 0, parent: 1, pivot: v(0, 0.5, 0), segs: [{ a: v(0, 0.5, 0), b: v(0, 0, 0), r: 0.1 }] },
    ];
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0.1, 0.9, 0, 0.1, 0.5, 0, 0.1, 0.1, 0], 3));
    skinByDistance(geo, bones, [1, 2]);
    const idx = geo.getAttribute('skinIndex');
    const w = geo.getAttribute('skinWeight');
    expect(idx.getX(0)).toBe(1);
    expect(w.getX(0)).toBeCloseTo(1, 2);
    expect(idx.getX(2)).toBe(2);
    // At the joint: both, about equally.
    expect(w.getX(1)).toBeGreaterThan(0.4);
    expect(w.getY(1)).toBeGreaterThan(0.4);
    for (let i = 0; i < 3; i++) expect(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i)).toBeCloseTo(1, 5);
    expect(boneDist(v(0.2, 0.75, 0), bones[1])).toBeCloseTo(2, 5);
  });

  it('gives men, beasts and machines bones, and every figure rests exactly as sculpted', () => {
    let rigged = 0;
    for (const def of Object.values(UNITS)) {
      const fig = unitFigure(def.id, 0xb0302a);
      const meshes = skinned(fig);
      if (!meshes.length) continue;
      rigged++;
      fig.updateMatrixWorld(true);
      for (const m of meshes) {
        const w = m.geometry.getAttribute('skinWeight');
        const base = m.geometry.getAttribute('position');
        for (let i = 0; i < w.count; i += 13) {
          expect(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i)).toBeCloseTo(1, 4);
          // Unposed, skinning moves nothing.
          expect(drawn(m, i).distanceTo(new THREE.Vector3().fromBufferAttribute(base, i))).toBeLessThan(1e-4);
        }
      }
    }
    expect(rigged).toBeGreaterThan(Object.keys(UNITS).length * 0.6);
    for (const id of ['albion_fusiliers', 'albion_lancers', 'mon_werewolf', 'mon_wyrm', 'mars_tripod', 'mon_spider', 'agartha_colossus', 'albion_maxim', 'electorate_howitzer', 'republic_dame', 'wisdom_horror', 'brine_kraken']) {
      expect(skinned(unitFigure(id, 0)).length, id).toBeGreaterThan(0);
    }
  }, 60_000);

  it('copies of a figure pose independently', () => {
    const a = unitFigure('albion_fusiliers', 0);
    const b = unitFigure('albion_fusiliers', 0);
    const boneA = (a.getObjectByName('legR') as THREE.Bone)!;
    const boneB = (b.getObjectByName('legR') as THREE.Bone)!;
    expect(boneA).not.toBe(boneB);
    const sa = skinned(a)[0].skeleton;
    expect(sa.bones).toContain(boneA);
    expect(skinned(b)[0].skeleton.bones).toContain(boneB);
  });
});

describe('the figure animator', () => {
  const finite = (fig: THREE.Object3D) => {
    let ok = true;
    fig.traverse((o) => {
      for (const x of [...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray()]) if (!Number.isFinite(x)) ok = false;
    });
    return ok;
  };

  it('every unit walks, fights, shoots, casts, cheers, flinches and dies without breaking', () => {
    for (const def of Object.values(UNITS)) {
      const fig = unitFigure(def.id, 0x2a4ab0);
      const anim = new FigureAnimator(fig);
      anim.setMoving(true);
      for (let i = 0; i < 20; i++) {
        anim.advance(0.05, 1 / 30);
        anim.update(1 / 30);
      }
      anim.setMoving(false);
      for (const kind of ['melee', 'shoot', 'cast', 'throw', 'cheer', 'brace'] as ActKind[]) {
        for (let u = 0; u <= 1; u += 0.1) {
          anim.pose(kind, u, def.ranged?.kind ?? 'bullet');
          anim.update(1 / 30);
        }
        anim.end();
      }
      anim.hit(1.2);
      anim.play('cheer', 0.5);
      for (let i = 0; i < 20; i++) anim.update(1 / 30);
      anim.die();
      for (let i = 0; i < 30; i++) anim.update(1 / 30);
      expect(finite(fig), def.id).toBe(true);
      expect(anim.dead).toBe(true);
    }
  }, 60_000);

  it('a blow lands at the strike: the sword arm comes down from over the head', () => {
    const fig = unitFigure('electorate_sturm', 0);
    const anim = new FigureAnimator(fig);
    const hand = () => {
      fig.updateMatrixWorld(true);
      return (fig.getObjectByName('foreR') as THREE.Bone).getWorldPosition(new THREE.Vector3());
    };
    anim.pose('melee', 0.42);
    for (let i = 0; i < 10; i++) anim.update(0.02);
    const raised = hand().y;
    anim.pose('melee', STRIKE);
    anim.update(0.02);
    const struck = hand().y;
    anim.end();
    anim.update(0.02);
    const rest = hand().y;
    expect(raised).toBeGreaterThan(rest);
    expect(struck).toBeLessThan(raised);
  });

  it('a walk swings the legs to and fro, and stops when the figure does', () => {
    const fig = unitFigure('albion_fusiliers', 0);
    const anim = new FigureAnimator(fig);
    const leg = fig.getObjectByName('legR') as THREE.Bone;
    anim.setMoving(true);
    const seen: number[] = [];
    for (let i = 0; i < 60; i++) {
      anim.advance(0.02, 1 / 60);
      anim.update(1 / 60);
      seen.push(new THREE.Euler().setFromQuaternion(leg.quaternion).x);
    }
    expect(Math.max(...seen)).toBeGreaterThan(0.2);
    expect(Math.min(...seen)).toBeLessThan(-0.2);
    anim.setMoving(false);
    for (let i = 0; i < 60; i++) anim.update(1 / 60);
    expect(Math.abs(new THREE.Euler().setFromQuaternion(leg.quaternion).x)).toBeLessThan(0.05);
  });

  it('machines recoil when they fire', () => {
    const fig = unitFigure('electorate_howitzer', 0);
    const anim = new FigureAnimator(fig);
    const gun = fig.getObjectByName('gun') as THREE.Bone;
    const z0 = gun.position.z;
    anim.pose('shoot', RELEASE + 0.04, 'shell');
    anim.update(0.02);
    expect(gun.position.z).toBeLessThan(z0 - 0.02);
  });
});

describe('inverse kinematics', () => {
  it('bends a two-bone limb so its end reaches the target, the elbow toward the pole', () => {
    const root = new THREE.Object3D();
    const upper = new THREE.Bone();
    const lower = new THREE.Bone();
    const end = new THREE.Bone();
    root.add(upper);
    upper.add(lower);
    lower.add(end);
    lower.position.set(0, -1, 0);
    end.position.set(0, -1, 0);
    root.updateMatrixWorld(true);
    const target = new THREE.Vector3(0.6, -1.2, 0.5);
    solveTwoBone(upper, lower, end, target, new THREE.Vector3(0, 0, 1));
    root.updateMatrixWorld(true);
    expect(end.getWorldPosition(new THREE.Vector3()).distanceTo(target)).toBeLessThan(1e-4);
    // Bone lengths are kept, and the elbow bends toward the pole.
    const e = lower.getWorldPosition(new THREE.Vector3());
    expect(e.length()).toBeCloseTo(1, 4);
    expect(e.z).toBeGreaterThan(0.25);
  });

  it('a rifleman shoulders the piece level, both hands on it', () => {
    const fig = unitFigure('albion_fusiliers', 0);
    const anim = new FigureAnimator(fig);
    anim.pose('shoot', RELEASE - 0.02, 'bullet');
    for (let i = 0; i < 10; i++) anim.update(0.03);
    fig.updateMatrixWorld(true);
    const grip = (role: string) => {
      const b = fig.getObjectByName(role) as THREE.Bone;
      return new THREE.Vector3().fromArray(b.userData.tip as number[]).applyMatrix4(b.matrixWorld);
    };
    const r = grip('handR');
    const l = grip('handL');
    const barrel = l.clone().sub(r).normalize();
    // Along the line of fire (the figure faces +z), near level.
    expect(barrel.z).toBeGreaterThan(0.9);
    expect(Math.abs(barrel.y)).toBeLessThan(0.2);
    // The right hand is up at the shoulder, not down at the hip.
    const shoulder = (fig.getObjectByName('armR') as THREE.Bone).getWorldPosition(new THREE.Vector3());
    expect(shoulder.y - r.y).toBeLessThan(0.1 * shoulder.y);
  });
});

describe('the walking tower and the seething mass', () => {
  it('the tower steps its legs in diagonal pairs', () => {
    const fig = unitFigure('republic_dame', 0);
    const anim = new FigureAnimator(fig);
    const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
    const footY = (k: number) => {
      const leg = fig.getObjectByName(`leg${k}`) as THREE.Bone;
      fig.updateMatrixWorld(true);
      return new THREE.Vector3(corners[k][0] * 0.1, -0.22, corners[k][1] * 0.1).applyMatrix4(leg.matrixWorld).y;
    };
    anim.setMoving(true);
    const track: number[][] = [[], [], [], []];
    for (let i = 0; i < 60; i++) {
      anim.advance(0.05, 1 / 30);
      anim.update(1 / 30);
      for (let k = 0; k < 4; k++) track[k].push(footY(k));
    }
    const corr = (a: number[], b: number[]) => {
      const ma = a.reduce((x, y) => x + y) / a.length;
      const mb = b.reduce((x, y) => x + y) / b.length;
      let ab = 0, aa = 0, bb = 0;
      a.forEach((x, i) => {
        ab += (x - ma) * (b[i] - mb);
        aa += (x - ma) ** 2;
        bb += (b[i] - mb) ** 2;
      });
      return ab / Math.sqrt(aa * bb);
    };
    // Diagonal feet rise and fall together; neighbours by turns.
    expect(corr(track[0], track[2])).toBeGreaterThan(0.5);
    expect(corr(track[0], track[1])).toBeLessThan(0);
    expect(Math.max(...track[0]) - Math.min(...track[0])).toBeGreaterThan(0.01);
  });

  it("a shoggoth's lobes swell and draw in out of step", () => {
    const fig = unitFigure('wisdom_horror', 0);
    const anim = new FigureAnimator(fig);
    anim.update(0.5);
    const sizes = [0, 1, 2, 3, 4, 5].map((i) => (fig.getObjectByName(`lobe${i}`) as THREE.Bone).scale.x);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeGreaterThan(0.02);
  });
});
