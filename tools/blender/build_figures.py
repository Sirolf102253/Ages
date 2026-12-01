#!/usr/bin/env python3
"""
Build the figure parts library for AGES: Iron & Aether with Blender (bpy).

    /opt/bpyenv/bin/python tools/blender/build_figures.py            # export
    /opt/bpyenv/bin/python tools/blender/build_figures.py --preview  # + Cycles preview PNG

Needs the `bpy` module (pip install bpy, Python 3.13) or Blender's own Python.
Writes public/models/figures.glb and public/models/figures.json.

Everything is modelled procedurally at real scale (a man is 1.8 m tall) in
Blender's Z-up space with figures facing -Y, then scaled so a standing figure
is 0.44 units tall in the game. glTF export converts to Y-up facing +Z.

Organic shapes (bodies, heads, the horse) are built from simple volumes,
fused with the voxel remesher, smoothed and decimated, then painted by
region: each face takes the material of the volume whose surface it is
closest to. Small hard-edged kit (belts, buttons, weapons, hats) is added
as separate pieces.

Material names are roles the game maps to per-unit colours:
  body (coat/tunic), trim (trousers), skin, facing (owner colour), owner,
  metal, glow, hide (horse coat).  Any other name keeps its colour from here.
"""
import json
import math
import os
import random
import sys

import bpy  # must come first: it makes bmesh and mathutils importable

import bmesh
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT_DIR = os.path.join(ROOT, 'public', 'models')
K = 0.44 / 1.8  # metres -> game units
PREVIEW = '--preview' in sys.argv
V = Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
SCENE = bpy.context.scene
random.seed(7)

# ───────────────────────── materials ─────────────────────────

# name: (rgb, metallic, roughness, emission strength)
MAT_DEF = {
    'body': ((0.42, 0.10, 0.08), 0.0, 0.85, 0),
    'trim': ((0.12, 0.12, 0.16), 0.0, 0.9, 0),
    'skin': ((0.72, 0.52, 0.42), 0.0, 0.65, 0),
    'facing': ((0.75, 0.62, 0.2), 0.0, 0.7, 0),
    'owner': ((0.25, 0.4, 0.7), 0.0, 0.7, 0),
    'metal': ((0.62, 0.62, 0.64), 0.75, 0.35, 0),
    'glow': ((0.4, 0.9, 1.0), 0.0, 0.4, 4.0),
    'hide': ((0.30, 0.17, 0.09), 0.0, 0.75, 0),
    'leather': ((0.15, 0.10, 0.06), 0.0, 0.6, 0),
    'boots': ((0.06, 0.045, 0.035), 0.0, 0.45, 0),
    'puttee': ((0.32, 0.29, 0.21), 0.0, 0.95, 0),
    'cloth': ((0.38, 0.35, 0.24), 0.0, 0.95, 0),
    'iron': ((0.16, 0.16, 0.17), 0.6, 0.45, 0),
    'brass': ((0.72, 0.53, 0.24), 0.85, 0.32, 0),
    'wood': ((0.30, 0.18, 0.09), 0.0, 0.6, 0),
    'darkwood': ((0.12, 0.08, 0.05), 0.0, 0.7, 0),
    'hair': ((0.12, 0.08, 0.05), 0.0, 0.8, 0),
    'black': ((0.025, 0.025, 0.03), 0.0, 0.35, 0),
    'khaki': ((0.70, 0.62, 0.44), 0.0, 0.9, 0),
    'khaki2': ((0.52, 0.45, 0.31), 0.0, 0.9, 0),
    'fur': ((0.06, 0.05, 0.045), 0.0, 1.0, 0),
    'fur_grey': ((0.30, 0.27, 0.24), 0.0, 1.0, 0),
    'felt': ((0.30, 0.23, 0.15), 0.0, 0.95, 0),
    'tweed': ((0.40, 0.31, 0.20), 0.0, 1.0, 0),
    'steel': ((0.30, 0.33, 0.28), 0.35, 0.55, 0),
    'navy': ((0.05, 0.07, 0.13), 0.0, 0.75, 0),
    'linen': ((0.82, 0.79, 0.70), 0.0, 1.0, 0),
    'lapis': ((0.08, 0.17, 0.45), 0.1, 0.5, 0),
    'white': ((0.80, 0.78, 0.72), 0.0, 0.8, 0),
    'mane': ((0.05, 0.035, 0.03), 0.0, 0.9, 0),
    'hoof': ((0.08, 0.07, 0.06), 0.0, 0.5, 0),
    'canvas': ((0.62, 0.58, 0.47), 0.0, 1.0, 0),
    'deck': ((0.36, 0.30, 0.22), 0.0, 0.8, 0),
    'track': ((0.05, 0.05, 0.05), 0.3, 0.8, 0),
    'stonebody': ((0.4, 0.37, 0.33), 0.0, 0.95, 0),
    'straw': ((0.74, 0.62, 0.36), 0.0, 1.0, 0),
    'scarlet': ((0.55, 0.06, 0.04), 0.0, 0.95, 0),
}
_mats = {}


def material(name):
    if name in _mats:
        return _mats[name]
    rgb, metal, rough, emit = MAT_DEF[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Roughness'].default_value = rough
    if emit:
        bsdf.inputs['Emission Color'].default_value = (*rgb, 1)
        bsdf.inputs['Emission Strength'].default_value = emit
    _mats[name] = m
    return m


# ───────────────────────── geometry helpers ─────────────────────────

def T(v):
    return Matrix.Translation(V(v))


def S(sx, sy, sz):
    return Matrix.Diagonal((sx, sy, sz, 1))


def frame(z_dir, front=(0, -1, 0)):
    """Rotation whose +Z is z_dir and whose -Y faces `front` (as far as possible)."""
    z = V(z_dir).normalized()
    f = V(front)
    f = f - z * f.dot(z)
    if f.length < 1e-4:
        f = V((0, 0, 1)) - z * z.z if abs(z.z) < 0.9 else V((0, -1, 0)) - z * (-z.y)
    f.normalize()
    y = -f
    x = y.cross(z)
    return Matrix((x, y, z)).transposed().to_4x4()


class Prim:
    """A volume used for region painting (signed-distance approximation)."""

    def __init__(self, kind, region, **kw):
        self.kind = kind
        self.region = region
        self.__dict__.update(kw)

    def sd(self, p):
        if self.kind == 'E':
            q = self.inv @ (p - self.c)
            k = V((q.x / self.r[0], q.y / self.r[1], q.z / self.r[2])).length
            return (k - 1) * min(self.r)
        # A flat-ended tapered cylinder: beyond either end the distance grows
        # with the overshoot, so a coat skirt doesn't claim the legs below it.
        d = self.p1 - self.p0
        L = max(1e-9, d.length)
        tr = (p - self.p0).dot(d) / (L * L)
        t = max(0.0, min(1.0, tr))
        q = self.p0 + d * t
        radial = (p - q).length - (self.r0 + (self.r1 - self.r0) * t)
        axial = max(0.0, (tr - 1.0) * L, -tr * L)
        return max(radial, axial) if not self.round else (p - q).length - (self.r0 + (self.r1 - self.r0) * t)


def add_ellipsoid(bm, c, r, rot=None, segs=(20, 14)):
    rot = rot or Matrix.Identity(4)
    bmesh.ops.create_uvsphere(bm, u_segments=segs[0], v_segments=segs[1], radius=1.0, matrix=T(c) @ rot @ S(*r))


def add_cone(bm, p0, p1, r0, r1, segs=16, sx=1.0, sy=1.0, caps=True, front=(0, -1, 0)):
    p0, p1 = V(p0), V(p1)
    d = p1 - p0
    M = T((p0 + p1) / 2) @ frame(d, front) @ S(sx, sy, 1)
    bmesh.ops.create_cone(bm, cap_ends=caps, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=d.length, matrix=M)


def add_box(bm, c, size, rot=None):
    rot = rot or Matrix.Identity(4)
    bmesh.ops.create_cube(bm, size=1.0, matrix=T(c) @ rot @ S(*size))


def add_torus(bm, c, R, r, rot=None, segs=(28, 8), ry_scale=1.0, arc=1.0):
    """Torus in the local XY plane (ry_scale squashes the ring along Y); arc < 1 makes an open arc."""
    rot = rot or Matrix.Identity(4)
    M = T(c) @ rot
    nu, nv = segs
    closed = arc >= 0.999
    cols = nu if closed else nu + 1
    rings = []
    for i in range(cols):
        u = (i / nu) * 2 * math.pi * arc
        ring = []
        for j in range(nv):
            v = j / nv * 2 * math.pi
            rr = R + r * math.cos(v)
            p = V((rr * math.cos(u), rr * math.sin(u) * ry_scale, r * math.sin(v)))
            ring.append(bm.verts.new(M @ p))
        rings.append(ring)
    for i in range(cols if closed else cols - 1):
        a, b = rings[i], rings[(i + 1) % cols]
        for j in range(nv):
            bm.faces.new((a[j], b[j], b[(j + 1) % nv], a[(j + 1) % nv]))


def add_tube(bm, pts, radii, segs=8, caps=True, flat=1.0):
    """A tube along a polyline with per-point radius (flat < 1 squashes it)."""
    pts = [V(p) for p in pts]
    rings = []
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)])
        R = frame(d, (0, 0, 1) if abs(d.normalized().z) < 0.9 else (0, -1, 0))
        ring = []
        for j in range(segs):
            a = j / segs * 2 * math.pi
            q = R @ V((math.cos(a) * radii[i], math.sin(a) * radii[i] * flat, 0))
            ring.append(bm.verts.new(p + q.to_3d()))
        rings.append(ring)
    for i in range(len(rings) - 1):
        a, b = rings[i], rings[i + 1]
        for j in range(segs):
            bm.faces.new((a[j], a[(j + 1) % segs], b[(j + 1) % segs], b[j]))
    if caps:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])


def add_loft(bm, sections, segs=12, M=None):
    """Loft ellipse sections (z, cx, cy, rx, ry) along local Z, capped."""
    M = M or Matrix.Identity(4)
    rings = []
    for (z, cx, cy, rx, ry) in sections:
        ring = []
        for j in range(segs):
            a = j / segs * 2 * math.pi
            ring.append(bm.verts.new(M @ V((cx + math.cos(a) * rx, cy + math.sin(a) * ry, z))))
        rings.append(ring)
    for i in range(len(rings) - 1):
        a, b = rings[i], rings[i + 1]
        for j in range(segs):
            bm.faces.new((a[j], a[(j + 1) % segs], b[(j + 1) % segs], b[j]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])


def cut(bm, keep):
    """Delete vertices for which keep(co) is False."""
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not keep(v.co)], context='VERTS')


def jitter(bm, amount, seed=1):
    rnd = random.Random(seed)
    for v in bm.verts:
        v.co += V((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))) * amount


def link_mesh(name, me):
    ob = bpy.data.objects.new(name, me)
    SCENE.collection.objects.link(ob)
    return ob


def evaluate(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)
    ob.modifiers.clear()
    old = ob.data
    ob.data = me
    bpy.data.meshes.remove(old)
    return me


def fuse(name, build, voxel, tris, smooth_iter=4):
    """Build volumes into a bmesh, voxel-remesh, smooth and decimate to ~tris triangles."""
    bm = bmesh.new()
    build(bm)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = link_mesh(name, me)
    r = ob.modifiers.new('remesh', 'REMESH')
    r.mode = 'VOXEL'
    r.voxel_size = voxel
    s = ob.modifiers.new('smooth', 'SMOOTH')
    s.factor = 0.55
    s.iterations = smooth_iter
    me = evaluate(ob)
    faces = len(me.polygons)
    d = ob.modifiers.new('decimate', 'DECIMATE')
    d.ratio = min(1.0, tris / max(1, faces * 2))
    me = evaluate(ob)
    for p in me.polygons:
        p.use_smooth = True
    bpy.data.objects.remove(ob)
    return me


class Part:
    """One exported part: a single mesh with named material slots."""

    def __init__(self, name, scale=K):
        self.name = name
        self.scale = scale
        self.bm = bmesh.new()
        self.slots = []
        self.anchors = {}

    def slot(self, mat):
        if mat not in self.slots:
            self.slots.append(mat)
        return self.slots.index(mat)

    def add_mesh(self, me):
        self.bm.from_mesh(me)

    def piece(self, mat, build, smooth=True):
        """Build geometry into a temporary bmesh and append it with one material."""
        bm = bmesh.new()
        build(bm)
        idx = self.slot(mat)
        for f in bm.faces:
            f.material_index = idx
            f.smooth = smooth
        me = bpy.data.meshes.new('tmp')
        bm.to_mesh(me)
        bm.free()
        self.bm.from_mesh(me)
        bpy.data.meshes.remove(me)

    def piece_by(self, build, choose, smooth=True):
        """Like piece(), but choose(face) names each face's material."""
        bm = bmesh.new()
        build(bm)
        bm.normal_update()
        for f in bm.faces:
            f.material_index = self.slot(choose(f))
            f.smooth = smooth
        me = bpy.data.meshes.new('tmp')
        bm.to_mesh(me)
        bm.free()
        self.bm.from_mesh(me)
        bpy.data.meshes.remove(me)

    def painted(self, me, prims, region_mat):
        """Append a fused mesh, giving each face the material of its nearest volume."""
        for p in me.polygons:
            c = p.center
            best = min(prims, key=lambda pr: pr.sd(c))
            p.material_index = self.slot(region_mat[best.region])
        self.bm.from_mesh(me)
        bpy.data.meshes.remove(me)


PARTS = []


def finish(part):
    me = bpy.data.meshes.new(part.name)
    part.bm.transform(S(part.scale, part.scale, part.scale))
    part.bm.to_mesh(me)
    part.bm.free()
    for m in part.slots:
        me.materials.append(material(m))
    ob = link_mesh(part.name, me)
    PARTS.append((part, ob))
    return ob


# Blender (x, y, z) -> three.js (x, z, -y)
C3 = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))


def to_three_point(p):
    p = V(p) * K
    return [round(p.x, 5), round(p.z, 5), round(-p.y, 5)]


def to_three_matrix(M):
    """Anchor frame in Blender metres -> column-major matrix in three.js units."""
    M = M.copy()
    M.translation = M.translation * K
    M3 = C3 @ M @ C3.transposed()
    return [round(M3[r][c], 6) for c in range(4) for r in range(4)]


# ───────────────────────── human bodies ─────────────────────────

HEAD_C = V((0, -0.005, 1.70))


def mirror(p):
    return V((-p[0], p[1], p[2]))


def pose_joints(pose, rider):
    """Joint positions (figure's right is -X, facing -Y)."""
    J = {
        'sho_r': V((-0.185, 0.01, 1.43)),
        'hip_r': V((-0.092, 0.0, 0.92)),
    }
    J['sho_l'] = mirror(J['sho_r'])
    J['hip_l'] = mirror(J['hip_r'])
    # legs
    if rider:
        J.update(knee_r=V((-0.27, -0.27, 0.73)), ankle_r=V((-0.27, -0.13, 0.36)))
        J.update(knee_l=mirror(J['knee_r']), ankle_l=mirror(J['ankle_r']))
    elif pose == 'rifle':
        J.update(knee_r=V((-0.10, 0.07, 0.50)), ankle_r=V((-0.11, 0.15, 0.09)), knee_l=V((0.10, -0.13, 0.50)), ankle_l=V((0.11, -0.17, 0.09)))
    else:
        J.update(knee_r=V((-0.10, -0.01, 0.50)), ankle_r=V((-0.105, 0.01, 0.09)), knee_l=V((0.10, -0.02, 0.50)), ankle_l=V((0.105, -0.03, 0.09)))
    # arms
    rest_r = dict(elb_r=V((-0.225, 0.02, 1.15)), wri_r=V((-0.235, -0.01, 0.88)), hand_r=V((-0.235, -0.02, 0.80)))
    rest_l = {k.replace('_r', '_l'): mirror(v) for k, v in rest_r.items()}
    J.update(rest_r)
    J.update(rest_l)
    if pose == 'rifle':
        J.update(elb_r=V((-0.26, 0.07, 1.19)), wri_r=V((-0.14, -0.05, 1.03)), hand_r=V((-0.11, -0.095, 1.01)))
        J.update(elb_l=V((0.20, -0.20, 1.24)), wri_l=V((0.07, -0.37, 1.18)), hand_l=V((0.035, -0.43, 1.17)))
    elif pose == 'one':
        J.update(elb_r=V((-0.27, -0.13, 1.25)), wri_r=V((-0.245, -0.33, 1.27)), hand_r=V((-0.24, -0.40, 1.27)))
        J.update(elb_l=V((0.25, 0.06, 1.17)), wri_l=V((0.27, 0.03, 0.92)), hand_l=V((0.27, 0.02, 0.85)))
    elif pose == 'pole':
        J.update(elb_r=V((-0.26, 0.02, 1.17)), wri_r=V((-0.245, -0.16, 1.11)), hand_r=V((-0.24, -0.22, 1.11)))
    elif pose == 'lance':
        J.update(elb_r=V((-0.27, 0.10, 1.16)), wri_r=V((-0.21, -0.05, 1.05)), hand_r=V((-0.19, -0.11, 1.04)))
        J.update(elb_l=V((0.22, -0.12, 1.18)), wri_l=V((0.12, -0.30, 1.08)), hand_l=V((0.09, -0.35, 1.07)))
    return J


def weapon_anchor(pose, J):
    if pose == 'rifle':
        d = J['hand_l'] - J['hand_r']
        return T(J['hand_r']) @ frame(d, (0, 0, -1))
    if pose == 'one':
        return T(J['hand_r']) @ frame(V((0.12, -0.42, 0.9)), (0, -1, 0))
    if pose == 'pole':
        return T(J['hand_r']) @ frame(V((0.0, -0.1, 1.0)), (0, -1, 0))
    if pose == 'lance':
        return T(J['hand_r']) @ frame(V((0.16, -1.0, 0.12)), (0, 0, 1))
    return T(J['hand_r']) @ frame(V((0.0, -0.3, -1.0)), (0, -1, 0))


def build_body(name, outfit, pose, rider=False):
    J = pose_joints(pose, rider)
    prims = []

    def E(bm, c, r, region, rot=None, segs=(20, 14)):
        rot = rot or Matrix.Identity(4)
        add_ellipsoid(bm, c, r, rot, segs)
        prims.append(Prim('E', region, c=V(c), r=r, inv=rot.to_3x3().transposed()))

    def Cn(bm, p0, p1, r0, r1, region, sy=1.0, segs=16, round_ends=True):
        add_cone(bm, p0, p1, r0, r1, segs=segs, sy=sy)
        prims.append(Prim('C', region, p0=V(p0), p1=V(p1), r0=r0, r1=r1, round=round_ends))

    def build(bm):
        # torso
        E(bm, (0, 0.0, 0.97), (0.155, 0.11, 0.12), 'trousers')
        E(bm, (0, 0.0, 1.10), (0.142, 0.10, 0.12), 'jacket')
        E(bm, (0, -0.005, 1.29), (0.172, 0.112, 0.16), 'jacket')
        Cn(bm, J['sho_r'], J['sho_l'], 0.062, 0.062, 'jacket')
        Cn(bm, (0, 0.0, 1.42), (0, -0.005, 1.62), 0.056, 0.05, 'skin')
        for s in ('r', 'l'):
            sho, elb, wri, hand = J[f'sho_{s}'], J[f'elb_{s}'], J[f'wri_{s}'], J[f'hand_{s}']
            Cn(bm, sho, elb, 0.056, 0.045, 'jacket')
            E(bm, elb, (0.045, 0.045, 0.045), 'jacket', segs=(12, 8))
            Cn(bm, elb, wri, 0.045, 0.034, 'jacket')
            Cn(bm, wri, hand, 0.03, 0.03, 'skin', segs=10)
            E(bm, hand + (hand - wri).normalized() * 0.01, (0.03, 0.022, 0.045), 'skin', rot=frame(hand - wri), segs=(12, 8))
            hip, knee, ank = J[f'hip_{s}'], J[f'knee_{s}'], J[f'ankle_{s}']
            if outfit != 'robe' or rider:
                Cn(bm, hip, knee, 0.082, 0.055, 'trousers')
                E(bm, knee, (0.055, 0.055, 0.055), 'trousers', segs=(12, 8))
                Cn(bm, knee, ank, 0.056, 0.04, 'puttee')
            foot_dir = V((0, -1, 0)) if not rider else V((0, -1, -0.25))
            E(bm, ank + foot_dir * 0.065 + V((0, 0, -0.045)), (0.045, 0.115, 0.042), 'boots', rot=frame(V((0, 0, 1)), foot_dir), segs=(14, 10))
        # garment skirts
        if outfit == 'tunic' and not rider:
            Cn(bm, (0, 0, 1.08), (0, 0.0, 0.86), 0.150, 0.172, 'jacket', sy=0.76, round_ends=False)
        elif outfit == 'tunic' and rider:
            Cn(bm, (0, 0, 1.08), (0, 0.0, 0.92), 0.150, 0.165, 'jacket', sy=0.76, round_ends=False)
        elif outfit == 'coat':
            Cn(bm, (0, 0, 1.10), (0, 0.02, 0.46), 0.155, 0.25, 'jacket', sy=0.8, round_ends=False)
        elif outfit == 'robe':
            Cn(bm, (0, 0, 1.25), (0, 0.02, 0.03), 0.16, 0.31, 'jacket', sy=0.85, round_ends=False)

    me = fuse(name, build, voxel=0.0135, tris=2600)
    part = Part(name)
    region_mat = {'jacket': 'body', 'trousers': 'trim', 'puttee': 'puttee', 'boots': 'boots', 'skin': 'skin'}
    if outfit == 'robe':
        region_mat['trousers'] = 'body'
        region_mat['puttee'] = 'body'
    part.painted(me, prims, region_mat)

    # kit
    waist_z = 1.06
    part.piece('leather', lambda bm: add_torus(bm, (0, 0.0, waist_z), 0.150, 0.018, ry_scale=0.74, segs=(32, 6)))
    part.piece('brass', lambda bm: add_box(bm, (0, -0.118, waist_z), (0.038, 0.012, 0.03)), smooth=False)
    part.piece('facing', lambda bm: add_torus(bm, (0, -0.002, 1.47), 0.06, 0.016, segs=(20, 6)))  # collar
    for s in ('r', 'l'):
        wri, elb = J[f'wri_{s}'], J[f'elb_{s}']
        d = (wri - elb).normalized()
        part.piece('facing', lambda bm, wri=wri, d=d: add_cone(bm, wri - d * 0.035, wri + d * 0.004, 0.039, 0.037, segs=12))  # cuffs
    if outfit in ('tunic', 'coat'):
        # cross-strap, cartridge pouches, haversack, water bottle, buttons
        part.piece('leather', lambda bm: add_torus(bm, (0, 0.0, 1.24), 0.165, 0.012, rot=Matrix.Rotation(0.62, 4, 'Y'), ry_scale=0.72, segs=(32, 5)))
        for x in (-0.085, 0.085):
            part.piece('leather', lambda bm, x=x: add_box(bm, (x, -0.108, waist_z - 0.005), (0.06, 0.03, 0.05), Matrix.Rotation(x * 1.6, 4, 'Z')), smooth=False)
        if not rider:
            part.piece('cloth', lambda bm: add_box(bm, (0.15, 0.06, 0.95), (0.05, 0.12, 0.13), Matrix.Rotation(0.2, 4, 'Y')), smooth=False)
            part.piece('cloth', lambda bm: add_cone(bm, (-0.155, 0.05, 0.90), (-0.155, 0.05, 1.0), 0.05, 0.05, segs=12, sy=0.55, front=(1, 0, 0)))
        for i in range(5):
            z = 1.40 - i * 0.075
            part.piece('brass', lambda bm, z=z: add_ellipsoid(bm, (0, -0.112 - (0.01 if z < 1.2 else 0.0), z), (0.008, 0.005, 0.008), segs=(8, 6)))
        # shoulder straps in the facing colour
        for s in (-1, 1):
            part.piece('facing', lambda bm, s=s: add_box(bm, (s * 0.15, 0.0, 1.475), (0.07, 0.06, 0.012), Matrix.Rotation(-s * 0.25, 4, 'Y')), smooth=False)
    else:
        # robe: rope belt in the facing colour and a hanging tassel
        part.piece('facing', lambda bm: add_torus(bm, (0, 0.0, 1.07), 0.16, 0.014, ry_scale=0.82, segs=(32, 6)))
        part.piece('facing', lambda bm: add_tube(bm, [(0.05, -0.13, 1.06), (0.06, -0.15, 0.9), (0.065, -0.16, 0.74)], [0.012, 0.01, 0.014], segs=6))

    part.anchors['head'] = to_three_point(HEAD_C)
    part.anchors['weapon'] = to_three_matrix(weapon_anchor(pose, J))
    sh = (J['elb_l'] + J['wri_l']) / 2 + V((0.07, -0.02, 0))
    part.anchors['shield'] = to_three_matrix(T(sh) @ frame(V((0, 0, 1)), V((0.7, -0.7, 0))))
    if rider:
        part.anchors['seat'] = to_three_point((0, 0.02, 0.88))
    finish(part)


# ───────────────────────── heads ─────────────────────────

def build_head():
    prims = []

    def E(bm, c, r):
        add_ellipsoid(bm, c, r)
        prims.append(Prim('E', 'skin', c=V(c), r=r, inv=Matrix.Identity(3)))

    def build(bm):
        E(bm, (0, 0.008, 0.012), (0.081, 0.097, 0.1))
        E(bm, (0, -0.033, -0.045), (0.066, 0.068, 0.072))
        E(bm, (0, -0.07, -0.088), (0.03, 0.026, 0.026))  # chin
        E(bm, (0, -0.078, 0.028), (0.058, 0.02, 0.014))  # brow
        for s in (-1, 1):
            E(bm, (s * 0.04, -0.074, -0.02), (0.022, 0.016, 0.018))  # cheekbones
            E(bm, (s * 0.082, 0.004, -0.004), (0.012, 0.026, 0.034))  # ears
        add_cone(bm, (0, -0.088, 0.008), (0, -0.104, -0.036), 0.011, 0.017, segs=10)  # nose
        add_cone(bm, (0, 0.005, -0.05), (0, 0.012, -0.17), 0.05, 0.054, segs=14)  # neck

    me = fuse('head', build, voxel=0.0042, tris=1100, smooth_iter=3)
    part = Part('head')
    part.painted(me, prims, {'skin': 'skin'})
    finish(part)

    hair = Part('hair')

    def cap(bm):
        add_ellipsoid(bm, (0, 0.012, 0.018), (0.087, 0.103, 0.103), segs=(24, 16))
        cut(bm, lambda co: co.z > -0.035 + max(0.0, -co.y - 0.035) * 1.6 and not (co.y < -0.05 and co.z < 0.07))
    hair.piece('hair', cap)
    finish(hair)

    tache = Part('moustache')
    for s in (-1, 1):
        tache.piece('hair', lambda bm, s=s: add_tube(bm, [(0, -0.104, -0.047), (s * 0.022, -0.1, -0.052), (s * 0.042, -0.088, -0.048)], [0.0085, 0.008, 0.004], segs=6))
    finish(tache)


# ───────────────────────── headgear (head centre at origin) ─────────────────────────

def dome(bm, c, r, zcut, segs=(28, 16)):
    add_ellipsoid(bm, c, r, segs=segs)
    cut(bm, lambda co: co.z >= zcut)


def build_hats():
    def hat(name):
        return Part(f'hat_{name}')

    p = hat('pith')
    p.piece('khaki', lambda bm: dome(bm, (0, 0.006, 0.035), (0.104, 0.125, 0.115), 0.03))
    p.piece('khaki', lambda bm: add_cone(bm, (0, 0.006, 0.045), (0, 0.006, 0.02), 0.104, 0.148, segs=32, sy=1.12, caps=False))
    p.piece('khaki2', lambda bm: add_torus(bm, (0, 0.006, 0.055), 0.104, 0.012, ry_scale=1.13, segs=(32, 6)))
    p.piece('brass', lambda bm: add_ellipsoid(bm, (0, 0.006, 0.152), (0.012, 0.012, 0.01), segs=(10, 6)))
    finish(p)

    p = hat('shako')
    p.piece('black', lambda bm: add_cone(bm, (0, 0.0, 0.035), (0, 0.0, 0.2), 0.096, 0.108, segs=24, sy=1.08))
    p.piece('black', lambda bm: add_box(bm, (0, -0.108, 0.04), (0.15, 0.065, 0.008), Matrix.Rotation(0.3, 4, 'X')), smooth=False)
    p.piece('owner', lambda bm: add_ellipsoid(bm, (0, -0.085, 0.215), (0.024, 0.024, 0.03), segs=(12, 8)))
    p.piece('brass', lambda bm: add_ellipsoid(bm, (0, -0.112, 0.13), (0.03, 0.006, 0.036), segs=(12, 8)))
    p.piece('brass', lambda bm: add_torus(bm, (0, 0.0, 0.045), 0.098, 0.005, ry_scale=1.08, segs=(28, 4)))
    finish(p)

    p = hat('busby')

    def busby(bm):
        add_cone(bm, (0, 0.0, 0.03), (0, 0.0, 0.25), 0.104, 0.11, segs=24, sy=1.05)
        add_ellipsoid(bm, (0, 0.0, 0.25), (0.11, 0.115, 0.03), segs=(24, 8))
        jitter(bm, 0.006, 3)
    p.piece('fur', busby)
    p.piece('owner', lambda bm: add_cone(bm, (0.08, 0.02, 0.23), (0.12, 0.03, 0.12), 0.035, 0.02, segs=10))
    p.piece('white', lambda bm: add_cone(bm, (-0.07, -0.06, 0.2), (-0.08, -0.07, 0.36), 0.022, 0.004, segs=10))
    finish(p)

    p = hat('pickelhaube')
    p.piece('black', lambda bm: dome(bm, (0, 0.0, 0.04), (0.1, 0.116, 0.104), 0.032))
    p.piece('black', lambda bm: add_box(bm, (0, -0.11, 0.04), (0.13, 0.06, 0.007), Matrix.Rotation(0.25, 4, 'X')), smooth=False)
    p.piece('black', lambda bm: add_box(bm, (0, 0.11, 0.035), (0.12, 0.05, 0.007), Matrix.Rotation(-0.35, 4, 'X')), smooth=False)
    p.piece('brass', lambda bm: add_cone(bm, (0, 0.0, 0.13), (0, 0.0, 0.155), 0.03, 0.022, segs=14))
    p.piece('brass', lambda bm: add_cone(bm, (0, 0.0, 0.155), (0, 0.0, 0.24), 0.013, 0.002, segs=10))
    p.piece('brass', lambda bm: add_ellipsoid(bm, (0, -0.104, 0.085), (0.034, 0.008, 0.042), segs=(12, 8)))
    finish(p)

    p = hat('stahlhelm')
    p.piece('steel', lambda bm: dome(bm, (0, 0.008, 0.03), (0.112, 0.128, 0.112), 0.02))
    p.piece('steel', lambda bm: add_cone(bm, (0, 0.008, 0.03), (0, 0.02, -0.045), 0.112, 0.136, segs=32, sy=1.12, caps=False))
    for s in (-1, 1):
        p.piece('steel', lambda bm, s=s: add_cone(bm, (s * 0.105, -0.02, 0.07), (s * 0.122, -0.02, 0.07), 0.01, 0.01, segs=8))
    finish(p)

    p = hat('papakha')

    def papakha(bm):
        add_cone(bm, (0, 0.0, 0.02), (0, 0.0, 0.17), 0.1, 0.112, segs=24, sy=1.05)
        jitter(bm, 0.007, 5)
    p.piece('fur_grey', papakha)
    p.piece('owner', lambda bm: add_cone(bm, (0, 0.0, 0.168), (0, 0.0, 0.176), 0.1, 0.098, segs=24, sy=1.05))
    finish(p)

    def tophat(pp, z0=0.07):
        pp.piece('black', lambda bm: add_cone(bm, (0, 0.0, z0), (0, 0.0, z0 + 0.19), 0.087, 0.094, segs=24, sy=1.1))
        pp.piece('black', lambda bm: add_cone(bm, (0, 0.0, z0 + 0.004), (0, 0.0, z0 - 0.004), 0.094, 0.14, segs=28, sy=1.15))
        pp.piece('black', lambda bm: add_torus(bm, (0, 0.0, z0 + 0.004), 0.138, 0.007, ry_scale=1.15, segs=(28, 6)))
        pp.piece('owner', lambda bm: add_cone(bm, (0, 0.0, z0 + 0.008), (0, 0.0, z0 + 0.034), 0.0885, 0.089, segs=24, sy=1.1, caps=False))

    p = hat('tophat')
    tophat(p)
    finish(p)

    p = hat('hood')

    def hood(bm):
        add_ellipsoid(bm, (0, 0.02, 0.01), (0.122, 0.135, 0.14), segs=(26, 18))
        cut(bm, lambda co: not (co.y < -0.05 and abs(co.x) < 0.075 and -0.11 < co.z < 0.07))
        add_cone(bm, (0, 0.025, -0.06), (0, 0.04, -0.25), 0.122, 0.2, segs=26, sy=0.95, caps=False)
    p.piece('body', hood)
    p.piece('black', lambda bm: add_ellipsoid(bm, (0, -0.035, -0.01), (0.075, 0.07, 0.1), segs=(16, 12)))
    for s in (-1, 1):
        p.piece('glow', lambda bm, s=s: add_ellipsoid(bm, (s * 0.026, -0.098, 0.005), (0.009, 0.004, 0.006), segs=(8, 6)))
    finish(p)

    p = hat('nemes')
    p.piece('brass', lambda bm: dome(bm, (0, 0.012, 0.02), (0.104, 0.12, 0.112), 0.0))
    for z in (0.03, 0.06, 0.09):
        p.piece('lapis', lambda bm, z=z: add_torus(bm, (0, 0.012, z), 0.1 - (z - 0.03) * 0.25, 0.008, ry_scale=1.15, segs=(28, 4)))
    for s in (-1, 1):
        p.piece('lapis', lambda bm, s=s: add_loft(bm, [(0.02, 0, 0, 0.03, 0.012), (-0.1, 0, -0.01, 0.034, 0.012), (-0.2, 0, -0.012, 0.03, 0.01)], segs=8, M=T((s * 0.088, -0.04, 0.0))))
    p.piece('brass', lambda bm: add_loft(bm, [(0.02, 0, 0, 0.07, 0.02), (-0.12, 0, 0, 0.05, 0.02), (-0.22, 0, 0, 0.02, 0.015)], segs=10, M=T((0, 0.1, 0.0))))
    p.piece('brass', lambda bm: add_tube(bm, [(0, -0.118, 0.06), (0, -0.13, 0.085), (0, -0.122, 0.105)], [0.008, 0.007, 0.01], segs=6))
    finish(p)

    p = hat('crest')
    p.piece('metal', lambda bm: dome(bm, (0, 0.006, 0.02), (0.108, 0.122, 0.118), -0.02))
    for s in (-1, 1):
        p.piece('metal', lambda bm, s=s: add_box(bm, (s * 0.085, -0.06, -0.05), (0.012, 0.06, 0.08), Matrix.Rotation(-s * 0.2, 4, 'Z')), smooth=False)
    p.piece('glow', lambda bm: add_loft(bm, [(-0.13, 0.0, 0, 0.01, 0.02), (-0.06, 0.0, 0, 0.012, 0.03), (0.0, 0.0, 0, 0.012, 0.03), (0.08, 0.0, 0, 0.01, 0.02)], segs=8, M=T((0, 0.0, 0.17)) @ Matrix.Rotation(math.pi / 2, 4, 'X')))
    finish(p)

    p = hat('deerstalker')
    p.piece('tweed', lambda bm: dome(bm, (0, 0.006, 0.03), (0.1, 0.114, 0.095), 0.02))
    for sgn in (-1, 1):
        p.piece('tweed', lambda bm, sgn=sgn: add_box(bm, (0, sgn * 0.12, 0.03), (0.11, 0.05, 0.008), Matrix.Rotation(-sgn * 0.3, 4, 'X')), smooth=False)
        p.piece('tweed', lambda bm, sgn=sgn: add_box(bm, (sgn * 0.075, 0.0, 0.1), (0.03, 0.06, 0.012), Matrix.Rotation(sgn * 0.7, 4, 'Y')), smooth=False)
    p.piece('tweed', lambda bm: add_ellipsoid(bm, (0, 0.006, 0.125), (0.012, 0.012, 0.008), segs=(8, 6)))
    finish(p)

    p = hat('goggles')
    p.piece('leather', lambda bm: dome(bm, (0, 0.008, 0.012), (0.094, 0.108, 0.108), 0.0))
    for s in (-1, 1):
        p.piece('leather', lambda bm, s=s: add_box(bm, (s * 0.085, 0.0, -0.03), (0.014, 0.06, 0.08)), smooth=False)
        p.piece('brass', lambda bm, s=s: add_cone(bm, (s * 0.034, -0.09, 0.055), (s * 0.034, -0.118, 0.055), 0.026, 0.024, segs=14, front=(0, 0, 1)))
        p.piece('glow', lambda bm, s=s: add_cone(bm, (s * 0.034, -0.116, 0.055), (s * 0.034, -0.12, 0.055), 0.019, 0.019, segs=14, front=(0, 0, 1)))
    p.piece('leather', lambda bm: add_torus(bm, (0, 0.0, 0.055), 0.098, 0.008, ry_scale=1.1, segs=(28, 4)))
    finish(p)

    p = hat('slouch')
    p.piece('felt', lambda bm: add_cone(bm, (0, 0.0, 0.04), (0, 0.0, 0.15), 0.1, 0.082, segs=24, sy=1.1))

    def brim(bm):
        add_cone(bm, (0, 0.0, 0.048), (0, 0.0, 0.040), 0.1, 0.175, segs=36, sy=1.08)
        for v in bm.verts:
            if v.co.x > 0.06:
                v.co.z += (v.co.x - 0.06) * 1.25
    p.piece('felt', brim)
    p.piece('black', lambda bm: add_cone(bm, (0, 0.0, 0.05), (0, 0.0, 0.075), 0.1, 0.098, segs=24, sy=1.1, caps=False))
    p.piece('brass', lambda bm: add_ellipsoid(bm, (0.1, -0.01, 0.1), (0.006, 0.022, 0.022), segs=(10, 6)))
    finish(p)

    p = hat('bandages')

    def wrap(bm):
        add_ellipsoid(bm, (0, -0.012, -0.012), (0.092, 0.11, 0.128), segs=(24, 18))
        for i in range(5):
            add_torus(bm, (0, -0.01, -0.07 + i * 0.035), 0.094 - abs(i - 2) * 0.008, 0.007, rot=Matrix.Rotation(0.18 * (i - 2), 4, 'X'), ry_scale=1.15, segs=(24, 4))
    p.piece('linen', wrap)
    for s in (-1, 1):
        p.piece('black', lambda bm, s=s: add_cone(bm, (s * 0.03, -0.1, 0.0), (s * 0.03, -0.112, 0.0), 0.02, 0.02, segs=12, front=(0, 0, 1)))
    tophat(p, z0=0.085)
    finish(p)

    p = hat('tiara')
    p.piece('hair', lambda bm: add_ellipsoid(bm, (0, 0.07, 0.07), (0.055, 0.05, 0.06), segs=(14, 10)))
    p.piece('brass', lambda bm: add_torus(bm, (0, 0.006, 0.07), 0.096, 0.006, rot=Matrix.Rotation(-0.25, 4, 'X'), ry_scale=1.12, segs=(28, 4), arc=0.55))
    p.piece('glow', lambda bm: add_ellipsoid(bm, (0, -0.103, 0.1), (0.012, 0.006, 0.016), segs=(10, 6)))
    finish(p)

    p = hat('conical')
    # A broad straw hat of the East, with a band in the owner's colour.
    p.piece('straw', lambda bm: add_cone(bm, (0, 0.0, 0.055), (0, 0.0, 0.16), 0.215, 0.006, segs=28))
    p.piece('straw', lambda bm: add_cone(bm, (0, 0.0, 0.05), (0, 0.0, 0.055), 0.217, 0.215, segs=28, caps=False))
    p.piece('owner', lambda bm: add_cone(bm, (0, 0.0, 0.03), (0, 0.0, 0.06), 0.1, 0.098, segs=20, sy=1.08, caps=False))
    finish(p)

    p = hat('mandarin')
    # An official's cap: black, with a turned-up brim, a scarlet silk fringe and a knob of rank.
    p.piece('black', lambda bm: dome(bm, (0, 0.0, 0.04), (0.104, 0.116, 0.075), 0.036))
    p.piece('black', lambda bm: add_cone(bm, (0, 0.0, 0.03), (0, 0.0, 0.07), 0.124, 0.118, segs=26, sy=1.08))
    p.piece('scarlet', lambda bm: add_cone(bm, (0, 0.0, 0.07), (0, 0.0, 0.118), 0.1, 0.012, segs=24, sy=1.06))
    p.piece('owner', lambda bm: add_ellipsoid(bm, (0, 0.0, 0.13), (0.02, 0.02, 0.02), segs=(12, 8)))
    finish(p)

    p = hat('captain')
    p.piece('navy', lambda bm: add_ellipsoid(bm, (0, 0.005, 0.108), (0.112, 0.124, 0.035), segs=(26, 10)))
    p.piece('black', lambda bm: add_cone(bm, (0, 0.0, 0.04), (0, 0.0, 0.098), 0.098, 0.1, segs=24, sy=1.1))
    p.piece('black', lambda bm: add_box(bm, (0, -0.112, 0.045), (0.13, 0.055, 0.007), Matrix.Rotation(0.32, 4, 'X')), smooth=False)
    p.piece('brass', lambda bm: add_ellipsoid(bm, (0, -0.11, 0.075), (0.026, 0.006, 0.016), segs=(10, 6)))
    finish(p)


# ───────────────────────── weapons (grip at origin, long axis +Z, front -Y) ─────────────────────────

def build_weapons():
    p = Part('wpn_rifle')
    p.piece('wood', lambda bm: add_loft(bm, [(-0.40, 0, 0.015, 0.021, 0.062), (-0.30, 0, 0.01, 0.021, 0.05), (-0.06, 0, 0.0, 0.016, 0.022), (0.0, 0, 0.0, 0.017, 0.022)], segs=10))
    p.piece('wood', lambda bm: add_loft(bm, [(0.0, 0, 0.004, 0.018, 0.026), (0.3, 0, 0.002, 0.017, 0.021), (0.56, 0, 0.0, 0.015, 0.017)], segs=10))
    p.piece('iron', lambda bm: add_box(bm, (0, 0.012, 0.07), (0.027, 0.03, 0.12)), smooth=False)
    p.piece('iron', lambda bm: add_box(bm, (0, -0.036, 0.07), (0.022, 0.045, 0.06)), smooth=False)
    p.piece('iron', lambda bm: add_cone(bm, (0, 0.012, 0.5), (0, 0.012, 0.79), 0.0095, 0.0085, segs=10))
    p.piece('iron', lambda bm: add_box(bm, (0, 0.006, 0.57), (0.024, 0.03, 0.03)), smooth=False)
    p.piece('iron', lambda bm: add_tube(bm, [(0.0, 0.02, 0.09), (-0.035, 0.025, 0.085), (-0.05, 0.02, 0.07)], [0.004, 0.004, 0.008], segs=6))
    p.piece('metal', lambda bm: add_loft(bm, [(0.76, 0, -0.012, 0.004, 0.012), (1.0, 0, -0.012, 0.003, 0.011), (1.17, 0, -0.008, 0.001, 0.002)], segs=6))
    p.piece('leather', lambda bm: add_tube(bm, [(0, -0.04, -0.3), (0, -0.09, 0.05), (0, -0.04, 0.45)], [0.006, 0.006, 0.006], segs=4, flat=0.4))
    finish(p)

    p = Part('wpn_sword')
    p.piece('leather', lambda bm: add_cone(bm, (0, 0, -0.06), (0, 0, 0.075), 0.014, 0.012, segs=10))
    p.piece('brass', lambda bm: add_ellipsoid(bm, (0, 0, -0.07), (0.016, 0.016, 0.014), segs=(10, 6)))
    p.piece('brass', lambda bm: add_torus(bm, (0, -0.03, 0.0), 0.06, 0.005, rot=Matrix.Rotation(math.pi / 2, 4, 'Y'), arc=0.5, segs=(14, 5)))
    p.piece('brass', lambda bm: add_box(bm, (0, 0.0, 0.08), (0.02, 0.07, 0.01)), smooth=False)
    secs = []
    for i in range(9):
        t = i / 8
        secs.append((0.085 + t * 0.8, 0, 0.045 * t * t, 0.0035, 0.017 * (1 - t) + 0.003))
    p.piece('metal', lambda bm: add_loft(bm, secs, segs=6))
    finish(p)

    p = Part('wpn_pistol')
    p.piece('wood', lambda bm: add_box(bm, (0, -0.045, -0.025), (0.022, 0.075, 0.03), Matrix.Rotation(-0.35, 4, 'X')), smooth=False)
    p.piece('iron', lambda bm: add_box(bm, (0, 0.005, 0.035), (0.02, 0.035, 0.07)), smooth=False)
    p.piece('iron', lambda bm: add_cone(bm, (0, 0.006, 0.02), (0, 0.006, 0.06), 0.019, 0.019, segs=10))
    p.piece('iron', lambda bm: add_cone(bm, (0, 0.016, 0.06), (0, 0.016, 0.2), 0.008, 0.007, segs=8))
    finish(p)

    p = Part('wpn_cane')
    p.piece('black', lambda bm: add_cone(bm, (0, 0, 0.0), (0, 0, 0.86), 0.011, 0.009, segs=8))
    p.piece('brass', lambda bm: add_ellipsoid(bm, (0, 0, -0.02), (0.02, 0.02, 0.022), segs=(10, 8)))
    finish(p)

    p = Part('wpn_axe')
    p.piece('wood', lambda bm: add_cone(bm, (0, 0, -0.08), (0, 0, 0.66), 0.016, 0.014, segs=8))
    p.piece('metal', lambda bm: add_loft(bm, [(-0.05, 0, 0.0, 0.009, 0.02), (0.0, 0, -0.07, 0.006, 0.03), (0.06, 0, -0.12, 0.002, 0.06)], segs=6, M=T((0, 0, 0.58)) @ Matrix.Rotation(math.pi / 2, 4, 'X')))
    finish(p)

    p = Part('wpn_hammer')
    p.piece('wood', lambda bm: add_cone(bm, (0, 0, -0.08), (0, 0, 0.64), 0.016, 0.014, segs=8))
    p.piece('metal', lambda bm: add_box(bm, (0, 0.0, 0.6), (0.06, 0.15, 0.07)), smooth=False)
    finish(p)

    p = Part('wpn_spear')
    p.piece('wood', lambda bm: add_cone(bm, (0, 0, -1.0), (0, 0, 1.22), 0.015, 0.013, segs=8))
    p.piece('metal', lambda bm: add_loft(bm, [(1.2, 0, 0, 0.012, 0.012), (1.28, 0, 0, 0.005, 0.035), (1.45, 0, 0, 0.002, 0.003)], segs=6))
    finish(p)

    p = Part('wpn_lance')
    p.piece('wood', lambda bm: add_cone(bm, (0, 0, -0.6), (0, 0, 2.55), 0.02, 0.013, segs=8))
    p.piece('metal', lambda bm: add_cone(bm, (0, 0, 2.55), (0, 0, 2.72), 0.016, 0.001, segs=8))
    p.piece('owner', lambda bm: add_loft(bm, [(2.25, 0.07, 0, 0.07, 0.002), (2.47, 0.07, 0, 0.07, 0.002)], segs=4))
    finish(p)

    p = Part('wpn_staff')

    def staff(bm):
        pts = [(math.sin(i * 1.7) * 0.008, math.cos(i * 1.3) * 0.008, -0.95 + i * 0.19) for i in range(11)]
        add_tube(bm, pts, [0.016 - i * 0.0006 for i in range(11)], segs=7)
    p.piece('darkwood', staff)
    for a in range(3):
        ang = a / 3 * 2 * math.pi
        p.piece('brass', lambda bm, ang=ang: add_tube(bm, [(0, 0, 0.98), (math.cos(ang) * 0.045, math.sin(ang) * 0.045, 1.05), (math.cos(ang) * 0.02, math.sin(ang) * 0.02, 1.13)], [0.006, 0.005, 0.003], segs=5))
    p.piece('glow', lambda bm: add_ellipsoid(bm, (0, 0, 1.06), (0.035, 0.035, 0.035), segs=(12, 8)))
    finish(p)

    p = Part('wpn_bow')
    pts = []
    for i in range(13):
        t = -1 + i / 6
        pts.append((0, -0.06 * (1 - t * t) + 0.03 * t ** 4, t * 0.62))
    p.piece('darkwood', lambda bm: add_tube(bm, pts, [0.012 - abs(i - 6) * 0.0012 for i in range(13)], segs=6, caps=True))
    p.piece('white', lambda bm: add_tube(bm, [pts[0], (0, 0.0, 0.0), pts[-1]], [0.002, 0.002, 0.002], segs=4))
    finish(p)

    p = Part('shield')
    p.piece('owner', lambda bm: add_cone(bm, (0, 0.0, 0), (0, -0.03, 0), 0.24, 0.23, segs=28, front=(0, 0, 1)))
    p.piece('brass', lambda bm: add_ellipsoid(bm, (0, -0.035, 0), (0.05, 0.03, 0.05), segs=(12, 8)))
    p.piece('brass', lambda bm: add_torus(bm, (0, -0.016, 0), 0.236, 0.012, rot=Matrix.Rotation(math.pi / 2, 4, 'X'), segs=(32, 5)))
    finish(p)


# ───────────────────────── horse ─────────────────────────

def build_horse():
    prims = []
    legs = {
        'fl': [V((0.15, -0.46, 1.06)), V((0.15, -0.52, 0.56)), V((0.15, -0.52, 0.18)), V((0.15, -0.55, 0.06))],
        'fr': [V((-0.15, -0.46, 1.06)), V((-0.15, -0.40, 0.56)), V((-0.15, -0.34, 0.18)), V((-0.15, -0.36, 0.06))],
        'hl': [V((0.16, 0.5, 1.02)), V((0.15, 0.66, 0.56)), V((0.15, 0.56, 0.18)), V((0.15, 0.53, 0.06))],
        'hr': [V((-0.16, 0.5, 1.02)), V((-0.15, 0.62, 0.56)), V((-0.15, 0.62, 0.18)), V((-0.15, 0.6, 0.06))],
    }

    def E(bm, c, r, rot=None):
        rot = rot or Matrix.Identity(4)
        add_ellipsoid(bm, c, r, rot)
        prims.append(Prim('E', 'hide', c=V(c), r=r, inv=rot.to_3x3().transposed()))

    def Cn(bm, a, b, r0, r1, region='hide'):
        add_cone(bm, a, b, r0, r1, segs=14)
        prims.append(Prim('C', region, p0=V(a), p1=V(b), r0=r0, r1=r1, round=True))

    def build(bm):
        E(bm, (0, 0.05, 1.22), (0.25, 0.6, 0.3))
        E(bm, (0, -0.42, 1.26), (0.23, 0.3, 0.32))
        E(bm, (0, 0.48, 1.28), (0.26, 0.3, 0.29))
        Cn(bm, (0, -0.5, 1.38), (0, -0.82, 1.86), 0.19, 0.105)
        E(bm, (0, -0.68, 1.66), (0.11, 0.18, 0.2), rot=Matrix.Rotation(-0.6, 4, 'X'))
        Cn(bm, (0, -0.86, 1.9), (0, -1.17, 1.5), 0.095, 0.062)
        E(bm, (0, -0.9, 1.84), (0.085, 0.1, 0.09))
        E(bm, (0, -1.16, 1.5), (0.068, 0.075, 0.07))
        for s in (-1, 1):
            Cn(bm, (s * 0.045, -0.86, 1.96), (s * 0.05, -0.83, 2.08), 0.025, 0.006)
        for name, (a, b, c, d) in legs.items():
            hind = name[0] == 'h'
            Cn(bm, a, b, 0.11 if hind else 0.085, 0.052)
            E(bm, b, (0.052, 0.058, 0.06))
            Cn(bm, b, c, 0.04, 0.034)
            E(bm, c, (0.045, 0.05, 0.045))
            Cn(bm, c, d + V((0, 0, 0.03)), 0.042, 0.046)

    me = fuse('horse', build, voxel=0.022, tris=4200, smooth_iter=5)
    part = Part('horse')
    part.painted(me, prims, {'hide': 'hide'})
    for (a, b, c, d) in legs.values():
        part.piece('hoof', lambda bm, d=d: add_cone(bm, d + V((0, 0, 0.04)), d + V((0, 0, -0.05)), 0.05, 0.062, segs=12))
    part.piece('mane', lambda bm: add_tube(bm, [(0, -0.48, 1.6), (0, -0.62, 1.79), (0, -0.76, 1.97), (0, -0.86, 2.02)], [0.05, 0.05, 0.045, 0.03], segs=6, flat=0.45))
    part.piece('mane', lambda bm: add_tube(bm, [(0, 0.74, 1.36), (0, 0.86, 1.2), (0, 0.92, 0.95), (0, 0.9, 0.72)], [0.045, 0.06, 0.07, 0.04], segs=8))
    # tack: saddle blanket (owner colour), saddle, girth, bridle, reins, stirrups
    part.piece('owner', lambda bm: add_box(bm, (0, -0.06, 1.47), (0.5, 0.62, 0.02), Matrix.Rotation(0.0, 4, 'X')), smooth=False)
    part.piece('owner', lambda bm: add_cone(bm, (0, -0.06, 1.505), (0, -0.06, 1.39), 0.24, 0.28, segs=24, sy=1.35, caps=False))
    part.piece('leather', lambda bm: add_loft(bm, [(-0.22, 0, 0, 0.17, 0.05), (-0.05, 0, 0.0, 0.2, 0.045), (0.12, 0, 0.01, 0.17, 0.06), (0.2, 0, 0.03, 0.12, 0.06)], segs=12, M=T((0, -0.06, 1.55)) @ Matrix.Rotation(math.pi / 2, 4, 'X')))
    part.piece('leather', lambda bm: add_torus(bm, (0, -0.2, 1.22), 0.27, 0.018, rot=Matrix.Rotation(math.pi / 2, 4, 'Y'), ry_scale=1.12, segs=(32, 5)))
    part.piece('leather', lambda bm: add_torus(bm, (0, -1.05, 1.62), 0.075, 0.01, rot=Matrix.Rotation(-0.9, 4, 'X'), segs=(20, 4)))
    part.piece('leather', lambda bm: add_torus(bm, (0, -0.9, 1.86), 0.09, 0.009, rot=Matrix.Rotation(1.1, 4, 'X'), segs=(20, 4)))
    for s in (-1, 1):
        part.piece('leather', lambda bm, s=s: add_tube(bm, [(s * 0.07, -1.12, 1.52), (s * 0.12, -0.8, 1.45), (s * 0.12, -0.45, 1.6)], [0.008, 0.008, 0.008], segs=4))
        part.piece('leather', lambda bm, s=s: add_tube(bm, [(s * 0.2, -0.06, 1.52), (s * 0.27, -0.08, 1.2), (s * 0.28, -0.1, 0.98)], [0.01, 0.01, 0.01], segs=4))
        part.piece('iron', lambda bm, s=s: add_torus(bm, (s * 0.28, -0.1, 0.95), 0.04, 0.008, rot=Matrix.Rotation(math.pi / 2, 4, 'Y'), segs=(14, 4)))
    part.anchors['saddle'] = to_three_point((0, -0.06, 1.6))
    finish(part)


# ───────────────────────── vehicles ─────────────────────────

def wheel(part, c, r, spokes=12):
    """An iron-shod wooden wheel in the YZ plane (axle along X)."""
    rot = Matrix.Rotation(math.pi / 2, 4, 'Y')
    part.piece('iron', lambda bm: add_torus(bm, c, r, 0.028, rot=rot, segs=(32, 6)))
    part.piece('wood', lambda bm: add_torus(bm, c, r - 0.045, 0.03, rot=rot, segs=(32, 5)))
    part.piece('darkwood', lambda bm: add_cone(bm, V(c) + V((-0.09, 0, 0)), V(c) + V((0.09, 0, 0)), 0.07, 0.06, segs=10))
    for i in range(spokes):
        a = i / spokes * 2 * math.pi
        tip = V(c) + V((0, math.cos(a) * (r - 0.06), math.sin(a) * (r - 0.06)))
        part.piece('wood', lambda bm, tip=tip: add_cone(bm, c, tip, 0.022, 0.016, segs=5))


def build_wagon():
    p = Part('wagon')
    # bed and flared side boards
    p.piece('wood', lambda bm: add_box(bm, (0, 0, 0.82), (1.05, 2.6, 0.12)), smooth=False)
    for s in (-1, 1):
        p.piece('wood', lambda bm, s=s: add_box(bm, (s * 0.58, 0, 1.0), (0.05, 2.6, 0.32), Matrix.Rotation(s * 0.18, 4, 'Y')), smooth=False)
        for i in range(5):
            y = -1.1 + i * 0.55
            p.piece('darkwood', lambda bm, s=s, y=y: add_box(bm, (s * 0.61, y, 1.0), (0.04, 0.06, 0.34), Matrix.Rotation(s * 0.18, 4, 'Y')), smooth=False)
    for y in (-1.3, 1.3):
        p.piece('wood', lambda bm, y=y: add_box(bm, (0, y, 1.0), (1.12, 0.05, 0.3)), smooth=False)
    # axles and wheels: big at the back, small in front
    for y, r in ((0.85, 0.62), (-0.85, 0.48)):
        p.piece('iron', lambda bm, y=y, r=r: add_cone(bm, (-0.72, y, r), (0.72, y, r), 0.035, 0.035, segs=8))
        for s in (-1, 1):
            wheel(p, (s * 0.7, y, r), r)
    # canvas over hoops, sagging between them and puckered at the ends
    hoops = [-1.2, -0.6, 0.0, 0.6, 1.2]
    for y in hoops:
        p.piece('wood', lambda bm, y=y: add_torus(bm, (0, y, 1.12), 0.66, 0.025, rot=Matrix.Rotation(math.pi / 2, 4, 'X'), arc=0.5, segs=(18, 4)))

    def canvas(bm):
        rings = []
        n_y, n_a = 25, 16
        for i in range(n_y):
            y = -1.32 + i * (2.64 / (n_y - 1))
            near = min(abs(y - h) for h in hoops)
            sag = 0.05 * math.sin(min(1.0, near / 0.3) * math.pi / 2)
            end = max(0.0, (abs(y) - 1.15) / 0.17)
            ring = []
            for j in range(n_a + 1):
                a = j / n_a * math.pi
                r = 0.7 - sag - end * 0.32
                ring.append(bm.verts.new((math.cos(a) * r, y, 1.12 + math.sin(a) * (r + 0.05))))
            rings.append(ring)
        for i in range(n_y - 1):
            for j in range(n_a):
                bm.faces.new((rings[i][j], rings[i][j + 1], rings[i + 1][j + 1], rings[i + 1][j]))
        for ring, rev in ((rings[0], True), (rings[-1], False)):
            c = bm.verts.new((0, ring[0].co.y, 1.12))
            for j in range(n_a):
                f = (c, ring[j + 1], ring[j]) if rev else (c, ring[j], ring[j + 1])
                bm.faces.new(f)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    p.piece('canvas', canvas)
    # draught pole, a barrel lashed at the tail, and a pennant
    p.piece('wood', lambda bm: add_cone(bm, (0, -1.2, 0.55), (0, -2.5, 0.42), 0.04, 0.035, segs=6))
    p.piece('wood', lambda bm: add_cone(bm, (-0.3, -2.4, 0.43), (0.3, -2.4, 0.43), 0.025, 0.025, segs=5))

    def barrel(bm):
        add_loft(bm, [(-0.22, 0, 0, 0.17, 0.17), (0.0, 0, 0, 0.2, 0.2), (0.22, 0, 0, 0.17, 0.17)], segs=12, M=T((0.32, 1.45, 1.0)) @ Matrix.Rotation(math.pi / 2, 4, 'Y'))
    p.piece('wood', barrel)
    for x in (0.18, 0.46):
        p.piece('iron', lambda bm, x=x: add_torus(bm, (x, 1.45, 1.0), 0.185, 0.012, rot=Matrix.Rotation(math.pi / 2, 4, 'Y'), segs=(16, 4)))
    p.piece('darkwood', lambda bm: add_cone(bm, (0.55, -1.3, 1.0), (0.55, -1.3, 2.25), 0.02, 0.016, segs=6))
    p.piece('owner', lambda bm: add_box(bm, (0.55, -1.52, 2.12), (0.01, 0.42, 0.22)), smooth=False)
    finish(p)


# ───────────────────────── warships, airships, landships, guns (game units) ─────────────────────────

FWD = Matrix.Rotation(math.pi / 2, 4, 'X')  # loft local +Z -> world -Y (forward), local +Y -> up


def ship_hull(part, length, beam, freeboard, draft, ram=False, sheer=0.0):
    """A lofted hull, cut flat at the deck; waterline and below painted in the trim colour."""
    def build(bm):
        secs = []
        n = 18
        for i in range(n + 1):
            t = i / n
            stern = min(1.0, t / 0.12) ** 0.45
            bow = 1 - max(0.0, (t - 0.55) / 0.45) ** 1.6
            w = max(0.004, beam * 0.5 * stern * bow)
            top = freeboard + sheer * max(0.0, t - 0.7) / 0.3
            depth = draft * (0.6 + 0.4 * bow)
            secs.append((t * length - length / 2, 0, (top - depth) / 2, w, (top + depth) / 2 + 0.004))
        if ram:
            secs.append((length / 2 + 0.03, 0, -draft * 0.6, 0.004, 0.006))
        add_loft(bm, secs, segs=16, M=FWD)
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, freeboard), plane_no=(0, 0, 1), clear_outer=True)
        edges = [e for e in bm.edges if e.is_boundary]
        bmesh.ops.holes_fill(bm, edges=edges, sides=0)

    def choose(f):
        c = f.calc_center_median()
        if f.normal.z > 0.9 and c.z > freeboard - 0.002:
            return 'deck'
        return 'trim' if c.z < 0.004 else 'body'
    part.piece_by(build, choose)


def turret(part, y, z, r, guns=2, barrel=0.11, mat='metal'):
    part.piece(mat, lambda bm: add_cone(bm, (0, y, z), (0, y, z + r * 0.55), r, r * 0.86, segs=14))
    for i in range(guns):
        x = (i - (guns - 1) / 2) * r * 0.42
        part.piece('iron', lambda bm, x=x: add_cone(bm, (x, y - r * 0.6, z + r * 0.3), (x, y - r * 0.6 - barrel, z + r * 0.34), r * 0.14, r * 0.1, segs=8))


def funnel(part, y, z0, h, r, rake=0.02, mat='body'):
    part.piece(mat, lambda bm: add_cone(bm, (0, y, z0), (0, y + rake, z0 + h), r, r * 0.95, segs=12, sy=1.35))
    part.piece('black', lambda bm: add_cone(bm, (0, y + rake * 0.85, z0 + h * 0.86), (0, y + rake, z0 + h + 0.002), r * 0.97, r * 0.97, segs=12, sy=1.35))


def lifeboat(part, x, y, z, L=0.06):
    part.piece('white', lambda bm: add_loft(bm, [(-L / 2, 0, 0, 0.002, 0.004), (-L / 3, 0, 0, 0.011, 0.008), (L / 3, 0, 0, 0.011, 0.008), (L / 2, 0, 0, 0.002, 0.004)], segs=8, M=T((x, y, z)) @ FWD))


def flagstaff(part, x, y, z, h):
    part.piece('iron', lambda bm: add_cone(bm, (x, y, z), (x, y, z + h), 0.003, 0.002, segs=4))
    part.piece('owner', lambda bm: add_box(bm, (x, y + 0.022, z + h - 0.018), (0.002, 0.04, 0.026)), smooth=False)


def build_ships():
    # Dreadnought: three twin turrets, two funnels, tripod mast, boats
    p = Part('ship_dreadnought', scale=1.0)
    L = 0.62
    ship_hull(p, L, 0.112, 0.045, 0.03, ram=True, sheer=0.012)
    p.piece('body', lambda bm: add_box(bm, (0, -0.1, 0.07), (0.07, 0.07, 0.05)), smooth=False)
    p.piece('body', lambda bm: add_box(bm, (0, -0.12, 0.1), (0.05, 0.035, 0.024)), smooth=False)
    p.piece('body', lambda bm: add_box(bm, (0, 0.06, 0.062), (0.064, 0.12, 0.034)), smooth=False)
    for y in (-0.04, 0.05):
        funnel(p, y, 0.07, 0.085, 0.017)
    for a in range(3):
        ang = a / 3 * 2 * math.pi
        p.piece('iron', lambda bm, ang=ang: add_cone(bm, (math.cos(ang) * 0.018, -0.1 + math.sin(ang) * 0.018, 0.12), (0, -0.1, 0.24), 0.0035, 0.003, segs=5))
    p.piece('body', lambda bm: add_box(bm, (0, -0.1, 0.24), (0.035, 0.03, 0.018)), smooth=False)
    p.piece('iron', lambda bm: add_cone(bm, (0, 0.14, 0.07), (0, 0.14, 0.2), 0.004, 0.003, segs=5))
    turret(p, -0.2, 0.045, 0.03, barrel=0.1)
    turret(p, -0.255, 0.045, 0.026, barrel=0.08)
    p.piece('metal', lambda bm: add_cone(bm, (0, 0.22, 0.045), (0, 0.22, 0.062), 0.03, 0.026, segs=14))
    for i in range(2):
        x = (i - 0.5) * 0.013
        p.piece('iron', lambda bm, x=x: add_cone(bm, (x, 0.24, 0.054), (x, 0.33, 0.058), 0.0042, 0.003, segs=8))
    for s in (-1, 1):
        lifeboat(p, s * 0.04, 0.0, 0.1)
        for y in (-0.06, 0.12):
            p.piece('iron', lambda bm, s=s, y=y: add_cone(bm, (s * 0.056, y, 0.035), (s * 0.075, y - 0.03, 0.036), 0.004, 0.003, segs=6))
    flagstaff(p, 0, 0.3, 0.045, 0.06)
    finish(p)

    # Monitor: barely above the water, one heavy turret
    p = Part('ship_monitor', scale=1.0)
    ship_hull(p, 0.5, 0.12, 0.018, 0.03)
    turret(p, -0.1, 0.018, 0.045, barrel=0.11)
    p.piece('body', lambda bm: add_box(bm, (0, 0.05, 0.035), (0.045, 0.06, 0.034)), smooth=False)
    funnel(p, 0.09, 0.03, 0.07, 0.016)
    p.piece('iron', lambda bm: add_cone(bm, (0, 0.04, 0.05), (0, 0.04, 0.15), 0.003, 0.002, segs=5))
    flagstaff(p, 0, 0.22, 0.018, 0.06)
    finish(p)

    # Troopship: a high-sided merchant steamer
    p = Part('ship_troopship', scale=1.0)
    ship_hull(p, 0.52, 0.1, 0.06, 0.03, sheer=0.015)
    p.piece('white', lambda bm: add_box(bm, (0, 0.0, 0.08), (0.075, 0.12, 0.04)), smooth=False)
    p.piece('white', lambda bm: add_box(bm, (0, -0.02, 0.108), (0.06, 0.06, 0.02)), smooth=False)
    funnel(p, 0.02, 0.1, 0.09, 0.016, mat='metal')
    for y in (-0.15, 0.16):
        p.piece('iron', lambda bm, y=y: add_cone(bm, (0, y, 0.06), (0, y, 0.21), 0.0035, 0.0025, segs=5))
        p.piece('iron', lambda bm, y=y: add_cone(bm, (0, y, 0.08), (0.02, y - 0.06 * (1 if y < 0 else -1), 0.12), 0.002, 0.002, segs=4))
        p.piece('deck', lambda bm, y=y: add_box(bm, (0, y + (0.04 if y < 0 else -0.04), 0.066), (0.05, 0.04, 0.01)), smooth=False)
    for s in (-1, 1):
        for y in (-0.03, 0.04):
            lifeboat(p, s * 0.042, y, 0.105, 0.04)
    flagstaff(p, 0, 0.25, 0.06, 0.05)
    finish(p)

    # Submarine: a spindle hull with a saw-toothed spine, ram, and great round windows
    p = Part('submarine', scale=1.0)
    secs = []
    for i in range(17):
        t = i / 16
        r = 0.075 * math.sin(math.pi * min(1.0, t * 1.04)) ** 0.7 + 0.003
        secs.append((t * 0.6 - 0.3, 0, 0.0, r * 0.95, r))
    p.piece('body', lambda bm: add_loft(bm, secs, segs=16, M=FWD))
    p.piece('trim', lambda bm: add_cone(bm, (0, -0.29, 0.0), (0, -0.4, 0.0), 0.012, 0.0, segs=8))
    for i in range(9):
        y = -0.22 + i * 0.05
        h = 0.03 + 0.01 * math.sin(i)
        p.piece('trim', lambda bm, y=y, h=h: add_loft(bm, [(0.0, 0, 0, 0.003, 0.02), (h, 0, 0.012, 0.002, 0.004)], segs=4, M=T((0, y, 0.066))))
    p.piece('body', lambda bm: add_loft(bm, [(0.0, 0, 0, 0.026, 0.04), (0.04, 0, 0, 0.022, 0.034), (0.05, 0, 0, 0.016, 0.026)], segs=12, M=T((0, -0.06, 0.06))))
    for s in (-1, 1):
        for i in range(4):
            y = -0.15 + i * 0.07
            p.piece('glow', lambda bm, s=s, y=y: add_cone(bm, (s * 0.06, y, 0.012), (s * 0.072, y, 0.012), 0.014, 0.014, segs=12, front=(0, 0, 1)))
            p.piece('trim', lambda bm, s=s, y=y: add_torus(bm, (s * 0.071, y, 0.012), 0.015, 0.003, rot=Matrix.Rotation(math.pi / 2, 4, 'Y'), segs=(14, 4)))
        p.piece('trim', lambda bm, s=s: add_box(bm, (s * 0.07, 0.24, 0.0), (0.06, 0.04, 0.004), Matrix.Rotation(s * 0.2, 4, 'Y')), smooth=False)
    p.piece('trim', lambda bm: add_box(bm, (0, 0.27, 0.0), (0.004, 0.05, 0.08)), smooth=False)
    for a in range(4):
        ang = a / 4 * 2 * math.pi
        p.piece('trim', lambda bm, ang=ang: add_box(bm, (math.cos(ang) * 0.02, 0.31, math.sin(ang) * 0.02), (0.006, 0.004, 0.05), Matrix.Rotation(ang, 4, 'Y')), smooth=False)
    finish(p)


def build_airship():
    p = Part('airship', scale=1.0)
    secs = []
    for i in range(21):
        t = i / 20
        r = 0.088 * (math.sin(math.pi * t) ** 0.55) + 0.002
        secs.append((t * 0.64 - 0.32, 0, 0, r, r))
    p.piece('body', lambda bm: add_loft(bm, secs, segs=14, M=T((0, 0, 0.42)) @ FWD), smooth=False)
    # owner-colour band and cruciform tail fins
    p.piece('owner', lambda bm: add_cone(bm, (0, 0.05, 0.42), (0, 0.09, 0.42), 0.0885, 0.0875, segs=14, caps=False))
    for a in range(4):
        ang = a / 4 * 2 * math.pi
        p.piece('trim', lambda bm, ang=ang: add_box(bm, (math.cos(ang) * 0.07, 0.27, 0.42 + math.sin(ang) * 0.07), (0.004, 0.08, 0.06), Matrix.Rotation(ang, 4, 'Y')), smooth=False)
    # control car slung forward, engine cars with propellers
    p.piece('trim', lambda bm: add_loft(bm, [(-0.06, 0, 0, 0.012, 0.012), (-0.03, 0, 0, 0.022, 0.02), (0.05, 0, 0, 0.022, 0.02), (0.07, 0, 0, 0.01, 0.012)], segs=10, M=T((0, -0.1, 0.315)) @ FWD))
    p.piece('glow', lambda bm: add_box(bm, (0, -0.1, 0.32), (0.046, 0.08, 0.008)), smooth=False)
    for s, y in ((-1, 0.06), (1, 0.06), (0, 0.17)):
        x = s * 0.05
        z = 0.32 if s else 0.322
        p.piece('trim', lambda bm, x=x, y=y, z=z: add_loft(bm, [(-0.025, 0, 0, 0.006, 0.006), (0.0, 0, 0, 0.014, 0.013), (0.03, 0, 0, 0.008, 0.008)], segs=8, M=T((x, y, z)) @ FWD))
        for b in range(2):
            ang = b * math.pi / 2 + 0.4
            p.piece('darkwood', lambda bm, x=x, y=y, z=z, ang=ang: add_box(bm, (x, y + 0.033, z), (0.06, 0.003, 0.008), Matrix.Rotation(ang, 4, 'Y')), smooth=False)
        p.piece('iron', lambda bm, x=x, y=y, z=z: add_cone(bm, (x, y - 0.01, z + 0.01), (x * 0.6, y - 0.01, 0.35), 0.002, 0.002, segs=4))
    for y in (-0.06, 0.12):
        p.piece('iron', lambda bm, y=y: add_cone(bm, (0, y - 0.04, 0.33), (0, y, 0.338), 0.002, 0.002, segs=4))
    finish(p)


def build_landship():
    p = Part('landship', scale=1.0)
    # rhomboid track frames on both sides (tracks run all the way round)
    prof = [(-0.25, 0.03), (-0.2, 0.0), (0.16, 0.0), (0.26, 0.09), (0.22, 0.2), (-0.21, 0.2), (-0.27, 0.12)]

    def side(bm, x0, x1):
        top, bot = [], []
        for (y, z) in prof:
            top.append(bm.verts.new((x0, y, z)))
            bot.append(bm.verts.new((x1, y, z)))
        bm.faces.new(top)
        bm.faces.new(list(reversed(bot)))
        n = len(prof)
        for i in range(n):
            bm.faces.new((top[i], bot[i], bot[(i + 1) % n], top[(i + 1) % n]))
    for s in (-1, 1):
        p.piece('track', lambda bm, s=s: side(bm, s * 0.13, s * 0.09), smooth=False)
        # grousers along the run of the track
        for i in range(len(prof)):
            (y0, z0), (y1, z1) = prof[i], prof[(i + 1) % len(prof)]
            seg = math.hypot(y1 - y0, z1 - z0)
            k = max(1, int(seg / 0.03))
            for j in range(k):
                t = (j + 0.5) / k
                y, z = y0 + (y1 - y0) * t, z0 + (z1 - z0) * t
                ang = math.atan2(z1 - z0, y1 - y0)
                p.piece('iron', lambda bm, s=s, y=y, z=z, ang=ang: add_box(bm, (s * 0.11, y, z), (0.046, 0.008, 0.012), Matrix.Rotation(ang, 4, 'X')), smooth=False)
        p.piece('body', lambda bm, s=s: add_box(bm, (s * 0.145, 0.02, 0.1), (0.04, 0.12, 0.08)), smooth=False)  # sponson
        p.piece('iron', lambda bm, s=s: add_cone(bm, (s * 0.16, -0.03, 0.105), (s * 0.165, -0.13, 0.11), 0.01, 0.008, segs=8))
    p.piece('body', lambda bm: add_box(bm, (0, -0.01, 0.12), (0.18, 0.4, 0.14)), smooth=False)  # hull between the tracks
    p.piece('body', lambda bm: add_cone(bm, (0, 0.02, 0.19), (0, 0.02, 0.23), 0.06, 0.052, segs=10))
    p.piece('iron', lambda bm: add_cone(bm, (0, -0.03, 0.21), (0, -0.16, 0.215), 0.012, 0.01, segs=8))
    p.piece('metal', lambda bm: add_cone(bm, (0.05, 0.14, 0.19), (0.05, 0.15, 0.3), 0.018, 0.016, segs=10))
    p.piece('glow', lambda bm: add_cone(bm, (0.05, 0.15, 0.3), (0.05, 0.15, 0.305), 0.016, 0.016, segs=10))
    p.piece('owner', lambda bm: add_box(bm, (0, -0.01, 0.191), (0.18, 0.12, 0.004)), smooth=False)
    finish(p)


def build_guns():
    # Field howitzer on a wheeled carriage with a gun shield
    p = Part('howitzer', scale=1.0)
    for s in (-1, 1):
        rot = Matrix.Rotation(math.pi / 2, 4, 'Y')
        c = (s * 0.1, 0.0, 0.075)
        p.piece('iron', lambda bm, c=c, rot=rot: add_torus(bm, c, 0.072, 0.006, rot=rot, segs=(24, 4)))
        p.piece('darkwood', lambda bm, c=c: add_cone(bm, V(c) + V((-0.015, 0, 0)), V(c) + V((0.015, 0, 0)), 0.012, 0.012, segs=8))
        for i in range(10):
            a = i / 10 * 2 * math.pi
            tip = V(c) + V((0, math.cos(a) * 0.066, math.sin(a) * 0.066))
            p.piece('wood', lambda bm, c=c, tip=tip: add_cone(bm, c, tip, 0.004, 0.003, segs=4))
    p.piece('iron', lambda bm: add_cone(bm, (-0.1, 0, 0.075), (0.1, 0, 0.075), 0.007, 0.007, segs=6))
    p.piece('body', lambda bm: add_box(bm, (0, -0.03, 0.13), (0.17, 0.008, 0.1), Matrix.Rotation(-0.12, 4, 'X')), smooth=False)
    p.piece('metal', lambda bm: add_cone(bm, (0, 0.03, 0.12), (0, -0.17, 0.2), 0.026, 0.02, segs=12))
    p.piece('metal', lambda bm: add_cone(bm, (0, 0.04, 0.1), (0, -0.07, 0.14), 0.014, 0.014, segs=8))
    p.piece('body', lambda bm: add_loft(bm, [(0.0, 0, 0, 0.022, 0.012), (0.25, 0, 0, 0.014, 0.01)], segs=6, M=T((0, 0.02, 0.07)) @ Matrix.Rotation(-math.pi / 2 - 0.2, 4, 'X')), smooth=False)
    p.piece('iron', lambda bm: add_box(bm, (0, 0.27, 0.02), (0.05, 0.012, 0.03)), smooth=False)
    p.piece('owner', lambda bm: add_box(bm, (0, -0.036, 0.18), (0.08, 0.003, 0.016), Matrix.Rotation(-0.12, 4, 'X')), smooth=False)
    finish(p)

    # Maxim machine gun on a tripod, with water jacket and ammunition box
    p = Part('maxim', scale=1.0)
    for a in (0.0, 2.2, 4.1):
        p.piece('iron', lambda bm, a=a: add_cone(bm, (0, 0, 0.12), (math.sin(a) * 0.085, math.cos(a) * 0.085 + 0.02, 0.0), 0.005, 0.004, segs=5))
    p.piece('metal', lambda bm: add_box(bm, (0, 0.0, 0.135), (0.032, 0.09, 0.04)), smooth=False)
    p.piece('brass', lambda bm: add_cone(bm, (0, -0.04, 0.138), (0, -0.16, 0.14), 0.016, 0.016, segs=12))
    p.piece('iron', lambda bm: add_cone(bm, (0, -0.16, 0.14), (0, -0.19, 0.14), 0.006, 0.006, segs=6))
    p.piece('metal', lambda bm: add_box(bm, (0, -0.07, 0.15), (0.09, 0.006, 0.07)), smooth=False)
    p.piece('wood', lambda bm: add_box(bm, (0.06, 0.03, 0.02), (0.045, 0.06, 0.04)), smooth=False)
    p.piece('leather', lambda bm: add_tube(bm, [(0.04, 0.02, 0.04), (0.03, 0.0, 0.1), (0.016, -0.02, 0.135)], [0.005, 0.005, 0.005], segs=4, flat=0.4))
    p.piece('owner', lambda bm: add_box(bm, (0, -0.074, 0.18), (0.06, 0.003, 0.012)), smooth=False)
    finish(p)


# ───────────────────────── creatures (game units) ─────────────────────────

def pt3(p):
    """A point in game units (Blender axes) -> three.js coordinates."""
    p = V(p)
    return [round(p.x, 5), round(p.z, 5), round(-p.y, 5)]


class Creature:
    """Collects volumes for one creature body, then fuses and paints it."""

    def __init__(self, name):
        self.part = Part(name, scale=1.0)
        self.prims = []
        self.ops = []

    def E(self, c, r, region='body', rot=None, segs=(16, 12)):
        rot = rot or Matrix.Identity(4)
        self.ops.append(lambda bm: add_ellipsoid(bm, c, r, rot, segs))
        self.prims.append(Prim('E', region, c=V(c), r=r, inv=rot.to_3x3().transposed()))

    def C(self, a, b, r0, r1, region='body'):
        self.ops.append(lambda bm: add_cone(bm, a, b, r0, r1, segs=12))
        self.prims.append(Prim('C', region, p0=V(a), p1=V(b), r0=r0, r1=r1, round=True))

    def limb(self, pts, radii, region='body'):
        for i in range(len(pts) - 1):
            self.C(pts[i], pts[i + 1], radii[i], radii[i + 1], region)
            self.E(pts[i + 1], (radii[i + 1],) * 3, region, segs=(10, 8))

    def fuse(self, voxel, tris, region_mat, rough=0.0):
        def build(bm):
            for op in self.ops:
                op(bm)
        me = fuse(self.part.name, build, voxel=voxel, tris=tris, smooth_iter=3)
        if rough:
            rnd = random.Random(len(self.part.name))
            for v in me.vertices:
                v.co += V((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))) * rough
        self.part.painted(me, self.prims, region_mat)
        return self.part


def eyes(part, xs, y, z, r=0.008, mat='glow'):
    for x in xs:
        part.piece(mat, lambda bm, x=x: add_ellipsoid(bm, (x, y, z), (r, r * 0.7, r), segs=(8, 6)))


def bat_wing(part, s, root, span, up=0.12, bone='body', web='trim'):
    """A membranous wing: arm bone to the wrist, finger bones, webbing between (two-sided)."""
    root = V(root)
    wrist = root + V((s * span * 0.45, 0.02, up))
    tips = [wrist + V((s * span * 0.55, 0.06, 0.02)), wrist + V((s * span * 0.42, 0.18, -0.06)), wrist + V((s * span * 0.25, 0.26, -0.14)), root + V((s * span * 0.12, 0.22, -0.08))]
    part.piece(bone, lambda bm: add_tube(bm, [root, wrist], [0.012, 0.008], segs=6))
    for t in tips[:3]:
        part.piece(bone, lambda bm, t=t: add_tube(bm, [wrist, t], [0.006, 0.002], segs=4))

    def web_faces(bm):
        vr = bm.verts.new(root)
        vw = bm.verts.new(wrist)
        vt = [bm.verts.new(t) for t in tips]
        tris = [(vw, vt[0], vt[1]), (vw, vt[1], vt[2]), (vw, vt[2], vr), (vr, vt[2], vt[3])]
        for (a, b, c) in tris:
            bm.faces.new((a, b, c))
        for (a, b, c) in tris:
            # second side, offset a hair so it isn't coplanar
            a2, b2, c2 = (bm.verts.new(x.co + V((0, 0, -0.001))) for x in (a, b, c))
            bm.faces.new((a2, c2, b2))
    part.piece(web, web_faces, smooth=False)


def feather_wing(part, s, root, span, mat='trim', tip_mat=None):
    """A feathered wing: a shaped panel with a scalloped trailing edge, and broad primaries."""
    root = V(root)
    # leading edge rises then sweeps back; trailing edge scallops between feather tips
    lead = [root + V((s * span * t, -0.02 * math.sin(t * math.pi), 0.1 * math.sin(t * math.pi * 0.9))) for t in (0.0, 0.25, 0.5, 0.75, 1.0)]
    trail = []
    for i in range(9):
        t = 1 - i / 8
        depth = 0.07 + 0.09 * math.sin(t * math.pi * 0.8 + 0.3)
        scallop = 0.018 if i % 2 else 0.0
        trail.append(root + V((s * span * t * 0.98, depth - scallop, 0.08 * math.sin(t * math.pi * 0.9) - 0.02)))

    def panel(bm):
        outline = lead + trail
        for off in (0.0, -0.002):
            vs = [bm.verts.new(p + V((0, 0, off))) for p in outline]
            c = bm.verts.new(sum((p for p in outline), V()) / len(outline) + V((0, 0, off)))
            for i in range(len(vs)):
                a, b = vs[i], vs[(i + 1) % len(vs)]
                bm.faces.new((c, a, b) if (off == 0.0) == (s > 0) else (c, b, a))
    part.piece(mat, panel, smooth=False)
    # primaries: broad flat feathers fanning from the wing tip
    tip = lead[-1]
    for k in range(4):
        ang = 0.3 + k * 0.35
        d = V((s * math.cos(ang) * 0.9, math.sin(ang), -0.15)).normalized()
        L = 0.13 - k * 0.015
        m = tip_mat if tip_mat else mat
        base = tip - V((s * 0.02 * k, -0.01 * k, 0))
        part.piece(m, lambda bm, base=base, d=d, L=L: add_loft(bm, [(0.0, 0, 0, 0.014, 0.0025), (L * 0.6, 0, 0, 0.022, 0.002), (L, 0, 0, 0.004, 0.001)], segs=4, M=T(base) @ frame(d, (0, 0, 1))), smooth=False)


def build_creatures():
    # Dire wolf (werewolf packs and summoned beasts)
    w = Creature('wolf')
    w.E((0, -0.07, 0.17), (0.055, 0.075, 0.068))
    w.E((0, 0.04, 0.165), (0.048, 0.09, 0.055))
    w.E((0, 0.11, 0.17), (0.05, 0.06, 0.058))
    w.E((0, -0.11, 0.215), (0.055, 0.05, 0.05), 'trim')  # hackles
    w.C((0, -0.12, 0.2), (0, -0.17, 0.25), 0.042, 0.032)
    w.E((0, -0.19, 0.26), (0.035, 0.045, 0.034))
    w.C((0, -0.21, 0.25), (0, -0.275, 0.236), 0.022, 0.013)
    for s in (-1, 1):
        w.C((s * 0.02, -0.18, 0.285), (s * 0.026, -0.175, 0.33), 0.013, 0.002)
        w.limb([(s * 0.035, -0.08, 0.16), (s * 0.036, -0.095, 0.09), (s * 0.034, -0.1, 0.02)], [0.03, 0.02, 0.018])
        w.limb([(s * 0.035, 0.12, 0.16), (s * 0.038, 0.155, 0.1), (s * 0.034, 0.13, 0.05), (s * 0.034, 0.12, 0.015)], [0.035, 0.022, 0.016, 0.018])
    w.C((0, 0.16, 0.18), (0, 0.27, 0.12), 0.022, 0.016, 'trim')
    p = w.fuse(0.0075, 1800, {'body': 'body', 'trim': 'trim'})
    eyes(p, (-0.016, 0.016), -0.225, 0.27, 0.006)
    finish(p)

    # Stag (Herne's stag)
    st = Creature('stag')
    st.E((0, 0.0, 0.25), (0.05, 0.12, 0.058))
    st.E((0, -0.08, 0.26), (0.052, 0.06, 0.064))
    st.E((0, 0.09, 0.26), (0.05, 0.06, 0.06))
    st.C((0, -0.1, 0.28), (0, -0.15, 0.38), 0.034, 0.024)
    st.E((0, -0.17, 0.4), (0.025, 0.045, 0.028))
    for s in (-1, 1):
        st.limb([(s * 0.03, -0.08, 0.23), (s * 0.032, -0.085, 0.13), (s * 0.03, -0.09, 0.012)], [0.022, 0.013, 0.012])
        st.limb([(s * 0.03, 0.1, 0.24), (s * 0.033, 0.135, 0.12), (s * 0.03, 0.11, 0.012)], [0.026, 0.013, 0.012])
    p = st.fuse(0.006, 1500, {'body': 'body'})
    for s in (-1, 1):
        base = V((s * 0.015, -0.165, 0.42))
        beam = [base, base + V((s * 0.04, 0.01, 0.06)), base + V((s * 0.07, 0.02, 0.11)), base + V((s * 0.075, 0.04, 0.16))]
        p.piece('trim', lambda bm, beam=beam: add_tube(bm, beam, [0.006, 0.005, 0.004, 0.002], segs=5))
        for k in (1, 2):
            tine = [beam[k], beam[k] + V((s * 0.01, -0.03, 0.04))]
            p.piece('trim', lambda bm, tine=tine: add_tube(bm, tine, [0.004, 0.001], segs=4))
    eyes(p, (-0.017, 0.017), -0.2, 0.41, 0.005)
    finish(p)

    # Fire salamander (a low lizard)
    lz = Creature('lizard')
    lz.E((0, 0.0, 0.06), (0.05, 0.13, 0.034))
    lz.E((0, -0.17, 0.07), (0.035, 0.05, 0.024))
    lz.C((0, 0.12, 0.06), (0, 0.34, 0.025), 0.03, 0.004)
    for s in (-1, 1):
        lz.limb([(s * 0.04, -0.07, 0.06), (s * 0.09, -0.08, 0.05), (s * 0.1, -0.1, 0.008)], [0.016, 0.012, 0.012])
        lz.limb([(s * 0.04, 0.08, 0.06), (s * 0.09, 0.1, 0.05), (s * 0.1, 0.08, 0.008)], [0.018, 0.012, 0.012])
    p = lz.fuse(0.0055, 1200, {'body': 'body'})
    for i in range(8):
        y = -0.12 + i * 0.045
        p.piece('trim', lambda bm, y=y: add_cone(bm, (0, y, 0.085), (0, y + 0.01, 0.115 - i * 0.003), 0.012, 0.0, segs=5))
    eyes(p, (-0.022, 0.022), -0.19, 0.08, 0.007)
    finish(p)

    # War bear (Ursine Lancers' mount)
    br = Creature('bear')
    br.E((0, 0.03, 0.2), (0.09, 0.15, 0.095))
    br.E((0, -0.07, 0.25), (0.085, 0.075, 0.07))
    br.C((0, -0.12, 0.23), (0, -0.17, 0.22), 0.06, 0.05)
    br.E((0, -0.19, 0.22), (0.05, 0.055, 0.045))
    br.C((0, -0.22, 0.21), (0, -0.27, 0.195), 0.026, 0.018)
    for s in (-1, 1):
        br.E((s * 0.035, -0.18, 0.26), (0.015, 0.01, 0.015))
        br.limb([(s * 0.06, -0.08, 0.18), (s * 0.062, -0.09, 0.09), (s * 0.06, -0.1, 0.02)], [0.045, 0.035, 0.032])
        br.limb([(s * 0.06, 0.12, 0.18), (s * 0.064, 0.15, 0.09), (s * 0.06, 0.13, 0.02)], [0.05, 0.035, 0.032])
    p = br.fuse(0.0085, 1800, {'body': 'body'}, rough=0.002)
    p.piece('owner', lambda bm: add_box(bm, (0, 0.0, 0.29), (0.15, 0.17, 0.012)), smooth=False)
    p.piece('leather', lambda bm: add_box(bm, (0, -0.005, 0.3), (0.1, 0.1, 0.025)), smooth=False)
    eyes(p, (-0.02, 0.02), -0.23, 0.235, 0.005, mat='black')
    p.anchors['saddle'] = pt3((0, -0.005, 0.31))
    finish(p)

    # Sphinx: a lion's body and feathered wings (the head is a human head added in the game)
    sx = Creature('sphinx')
    sx.E((0, 0.03, 0.18), (0.068, 0.14, 0.068))
    sx.E((0, -0.09, 0.2), (0.072, 0.07, 0.08))
    sx.C((0, -0.12, 0.24), (0, -0.15, 0.3), 0.05, 0.04)
    for s in (-1, 1):
        sx.limb([(s * 0.045, -0.1, 0.16), (s * 0.048, -0.14, 0.08), (s * 0.046, -0.17, 0.02)], [0.035, 0.026, 0.026])
        sx.limb([(s * 0.045, 0.12, 0.17), (s * 0.05, 0.16, 0.08), (s * 0.046, 0.12, 0.02)], [0.04, 0.026, 0.026])
    sx.C((0, 0.16, 0.18), (0, 0.32, 0.1), 0.012, 0.008)
    p = sx.fuse(0.0075, 1800, {'body': 'body'})
    p.piece('trim', lambda bm: add_ellipsoid(bm, (0, 0.33, 0.1), (0.016, 0.02, 0.016), segs=(8, 6)))
    for s in (-1, 1):
        feather_wing(p, s, (s * 0.05, -0.02, 0.24), 0.3, mat='trim', tip_mat='brass')
    p.anchors['head'] = pt3((0, -0.16, 0.33))
    finish(p)

    # Tyrant lizard (also the saurian riders' raptor)
    th = Creature('theropod')
    th.E((0, 0.03, 0.24), (0.058, 0.13, 0.075))
    th.E((0, -0.07, 0.27), (0.06, 0.06, 0.07))
    th.E((0, -0.02, 0.2), (0.048, 0.1, 0.045), 'trim')
    th.C((0, -0.1, 0.29), (0, -0.15, 0.34), 0.05, 0.04)
    th.E((0, -0.2, 0.355), (0.04, 0.08, 0.042))
    th.C((0, -0.2, 0.33), (0, -0.27, 0.32), 0.03, 0.02)
    th.C((0, 0.12, 0.25), (0, 0.44, 0.18), 0.05, 0.006)
    for s in (-1, 1):
        th.limb([(s * 0.05, 0.03, 0.23), (s * 0.056, -0.03, 0.12), (s * 0.05, 0.05, 0.05), (s * 0.05, -0.03, 0.012)], [0.045, 0.028, 0.018, 0.015])
        th.limb([(s * 0.04, -0.09, 0.24), (s * 0.05, -0.12, 0.2), (s * 0.045, -0.15, 0.2)], [0.012, 0.009, 0.007])
    p = th.fuse(0.007, 2000, {'body': 'body', 'trim': 'trim'})
    for i in range(6):
        y = -0.16 + i * 0.012
        p.piece('white', lambda bm, y=y: add_cone(bm, (0.025, y - 0.08, 0.325), (0.025, y - 0.08, 0.31), 0.004, 0.0, segs=4))
        p.piece('white', lambda bm, y=y: add_cone(bm, (-0.025, y - 0.08, 0.325), (-0.025, y - 0.08, 0.31), 0.004, 0.0, segs=4))
    eyes(p, (-0.03, 0.03), -0.23, 0.375, 0.006, mat='black')
    p.anchors['saddle'] = pt3((0, -0.02, 0.33))
    finish(p)

    # Thunder lizard: a sauropod with a howdah
    sp = Creature('sauropod')
    sp.E((0, 0.02, 0.25), (0.11, 0.17, 0.11))
    sp.C((0, -0.12, 0.3), (0, -0.25, 0.56), 0.065, 0.03)
    sp.E((0, -0.28, 0.585), (0.026, 0.05, 0.024))
    sp.C((0, 0.17, 0.27), (0, 0.5, 0.14), 0.06, 0.006)
    for s in (-1, 1):
        for y in (-0.1, 0.12):
            sp.limb([(s * 0.07, y, 0.2), (s * 0.075, y, 0.1), (s * 0.075, y, 0.015)], [0.045, 0.038, 0.04])
    p = sp.fuse(0.009, 2000, {'body': 'body'})
    p.piece('trim', lambda bm: add_box(bm, (0, 0.0, 0.37), (0.13, 0.14, 0.03)), smooth=False)
    for x in (-0.055, 0.055):
        for y in (-0.055, 0.055):
            p.piece('darkwood', lambda bm, x=x, y=y: add_cone(bm, (x, y, 0.38), (x, y, 0.46), 0.005, 0.005, segs=5))
    p.piece('trim', lambda bm: add_cone(bm, (0, 0.0, 0.46), (0, 0.0, 0.52), 0.1, 0.0, segs=4))
    p.piece('owner', lambda bm: add_box(bm, (0, 0.0, 0.392), (0.14, 0.15, 0.01)), smooth=False)
    p.piece('glow', lambda bm: add_ellipsoid(bm, (0, 0.0, 0.42), (0.02, 0.02, 0.035), segs=(6, 4)), smooth=False)
    eyes(p, (-0.02, 0.02), -0.3, 0.595, 0.005, mat='black')
    finish(p)

    # Elder wyrm: a winged, horned drake
    dr = Creature('drake')
    dr.E((0, 0.02, 0.2), (0.07, 0.16, 0.072))
    dr.E((0, -0.09, 0.22), (0.068, 0.07, 0.075))
    dr.C((0, -0.12, 0.25), (0, -0.22, 0.36), 0.05, 0.032)
    dr.E((0, -0.27, 0.38), (0.036, 0.065, 0.032))
    dr.C((0, -0.27, 0.36), (0, -0.33, 0.35), 0.022, 0.016)
    dr.C((0, 0.16, 0.2), (0, 0.5, 0.1), 0.045, 0.004)
    dr.E((0, 0.0, 0.17), (0.055, 0.14, 0.045), 'trim')
    for s in (-1, 1):
        dr.limb([(s * 0.05, -0.08, 0.18), (s * 0.06, -0.11, 0.09), (s * 0.06, -0.14, 0.015)], [0.032, 0.024, 0.022])
        dr.limb([(s * 0.05, 0.12, 0.18), (s * 0.065, 0.16, 0.09), (s * 0.06, 0.12, 0.015)], [0.038, 0.024, 0.022])
    p = dr.fuse(0.007, 2200, {'body': 'body', 'trim': 'trim'})
    for s in (-1, 1):
        p.piece('trim', lambda bm, s=s: add_tube(bm, [(s * 0.02, -0.24, 0.4), (s * 0.04, -0.2, 0.45), (s * 0.05, -0.15, 0.47)], [0.01, 0.006, 0.001], segs=5))
        bat_wing(p, s, (s * 0.05, -0.05, 0.27), 0.42, up=0.16, bone='body', web='trim')
    for i in range(9):
        y = -0.18 + i * 0.06
        z = 0.27 - max(0, i - 4) * 0.025
        p.piece('trim', lambda bm, y=y, z=z: add_cone(bm, (0, y, z), (0, y + 0.012, z + 0.035), 0.012, 0.0, segs=4))
    eyes(p, (-0.022, 0.022), -0.3, 0.395, 0.006)
    finish(p)

    # Firebird
    fb = Creature('firebird')
    fb.E((0, 0.0, 0.3), (0.045, 0.1, 0.05))
    fb.E((0, -0.1, 0.35), (0.03, 0.035, 0.03))
    p = fb.fuse(0.005, 900, {'body': 'body'})
    p.piece('brass', lambda bm: add_cone(bm, (0, -0.125, 0.35), (0, -0.16, 0.34), 0.01, 0.0, segs=6))
    for s in (-1, 1):
        feather_wing(p, s, (s * 0.03, -0.02, 0.32), 0.32, mat='body', tip_mat='glow')
    for k in range(3):
        a = (k - 1) * 0.35
        pts = [(0, 0.08, 0.3), (math.sin(a) * 0.06, 0.2, 0.27), (math.sin(a) * 0.12, 0.32, 0.3), (math.sin(a) * 0.15, 0.42, 0.36)]
        p.piece('glow', lambda bm, pts=pts: add_tube(bm, pts, [0.012, 0.016, 0.018, 0.004], segs=5, flat=0.35))
    for k in range(3):
        p.piece('glow', lambda bm, k=k: add_tube(bm, [(0, -0.1, 0.375), ((k - 1) * 0.01, -0.09 + k * 0.01, 0.43)], [0.004, 0.001], segs=4))
    eyes(p, (-0.02, 0.02), -0.12, 0.36, 0.005, mat='black')
    finish(p)

    # Giant cave spider
    spd = Creature('spider')
    spd.E((0, -0.05, 0.09), (0.055, 0.065, 0.042))
    spd.E((0, 0.1, 0.11), (0.08, 0.11, 0.075))
    spd.E((0, 0.12, 0.175), (0.04, 0.06, 0.012), 'trim')
    p = spd.fuse(0.0065, 1300, {'body': 'body', 'trim': 'trim'})
    for s in (-1, 1):
        for i in range(4):
            y = -0.08 + i * 0.03
            spread = 0.7 - i * 0.35
            knee = V((s * 0.14, y - spread * 0.08, 0.18))
            foot = V((s * 0.24, y - spread * 0.16, 0.0))
            p.piece('body', lambda bm, y=y, knee=knee, foot=foot, s=s: add_tube(bm, [(s * 0.04, y, 0.09), knee, foot], [0.012, 0.008, 0.002], segs=5))
    for x in (-0.012, 0.012):
        p.piece('trim', lambda bm, x=x: add_cone(bm, (x, -0.105, 0.075), (x * 0.6, -0.12, 0.04), 0.007, 0.0, segs=5))
    eyes(p, (-0.02, -0.008, 0.008, 0.02), -0.105, 0.11, 0.0055)
    finish(p)

    # Stone golem
    g = Creature('golem')
    g.E((0, 0.0, 0.3), (0.12, 0.08, 0.1))
    g.E((0, 0.0, 0.19), (0.09, 0.065, 0.06))
    g.E((0, -0.015, 0.43), (0.042, 0.045, 0.048))
    for s in (-1, 1):
        g.E((s * 0.13, 0.0, 0.36), (0.055, 0.055, 0.05))
        g.limb([(s * 0.14, 0.0, 0.35), (s * 0.17, -0.01, 0.22), (s * 0.16, -0.03, 0.1)], [0.045, 0.04, 0.05])
        g.limb([(s * 0.06, 0.0, 0.17), (s * 0.065, -0.01, 0.09), (s * 0.065, 0.0, 0.02)], [0.05, 0.045, 0.05])
    p = g.fuse(0.011, 900, {'body': 'stonebody'}, rough=0.006)
    p.piece('glow', lambda bm: add_ellipsoid(bm, (0, -0.075, 0.31), (0.03, 0.012, 0.035), segs=(8, 6)))
    eyes(p, (-0.016, 0.016), -0.055, 0.44, 0.007)
    finish(p)

    # Amorphous horror: a heaving mass of bubbles, eyes and mouths
    sh = Creature('shoggoth')
    rnd = random.Random(11)
    for i in range(14):
        a = rnd.uniform(0, 2 * math.pi)
        r = rnd.uniform(0.02, 0.12)
        sh.E((math.cos(a) * r, math.sin(a) * r, rnd.uniform(0.05, 0.22)), (rnd.uniform(0.05, 0.09),) * 3, 'body' if i % 3 else 'trim')
    p = sh.fuse(0.0085, 1400, {'body': 'body', 'trim': 'trim'})
    for i in range(16):
        a = rnd.uniform(0, 2 * math.pi)
        z = rnd.uniform(0.06, 0.26)
        rr = 0.15 - abs(z - 0.15) * 0.4
        p.piece('glow' if i % 3 else 'black', lambda bm, a=a, z=z, rr=rr: add_ellipsoid(bm, (math.cos(a) * rr, math.sin(a) * rr, z), (0.012, 0.012, 0.012), segs=(8, 6)))
    finish(p)

    # Star-spawn: bulky, octopus-headed, bat-winged
    ss = Creature('starspawn')
    ss.E((0, 0.0, 0.28), (0.11, 0.08, 0.11))
    ss.E((0, 0.0, 0.16), (0.08, 0.06, 0.05))
    ss.E((0, -0.01, 0.43), (0.07, 0.075, 0.075))
    for s in (-1, 1):
        ss.limb([(s * 0.12, 0.0, 0.34), (s * 0.15, -0.04, 0.24), (s * 0.13, -0.1, 0.18)], [0.04, 0.033, 0.03])
        ss.limb([(s * 0.06, 0.0, 0.15), (s * 0.07, -0.03, 0.08), (s * 0.07, 0.0, 0.015)], [0.045, 0.038, 0.04])
    p = ss.fuse(0.0085, 1700, {'body': 'body'})
    for k in range(7):
        a = (k - 3) * 0.13
        pts = [(math.sin(a) * 0.05, -0.06, 0.4), (math.sin(a) * 0.07, -0.085, 0.33), (math.sin(a) * 0.08 + 0.01 * k, -0.08, 0.26), (math.sin(a) * 0.1, -0.05, 0.2)]
        p.piece('trim', lambda bm, pts=pts: add_tube(bm, pts, [0.012, 0.01, 0.007, 0.002], segs=5))
    for s in (-1, 1):
        bat_wing(p, s, (s * 0.07, 0.05, 0.36), 0.42, up=0.18, bone='body', web='trim')
        for f in range(3):
            p.piece('black', lambda bm, s=s, f=f: add_cone(bm, (s * 0.13 + (f - 1) * 0.01, -0.11, 0.18), (s * 0.13 + (f - 1) * 0.012, -0.14, 0.15), 0.005, 0.0, segs=4))
    eyes(p, (-0.03, 0.03), -0.07, 0.45, 0.009)
    finish(p)


# ───────────────────────── export ─────────────────────────

def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for outfit in ('tunic', 'coat', 'robe'):
        for pose in ('rifle', 'one', 'pole', 'rest'):
            if outfit == 'robe' and pose == 'rifle':
                continue
            build_body(f'body_{outfit}_{pose}', outfit, pose)
    for pose in ('one', 'lance', 'rest'):
        build_body(f'rider_{pose}', 'tunic', pose, rider=True)
    build_head()
    build_hats()
    build_weapons()
    build_horse()
    build_wagon()
    build_ships()
    build_airship()
    build_landship()
    build_guns()
    build_creatures()

    info = {'scale': K, 'parts': {}}
    for part, ob in PARTS:
        tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        info['parts'][part.name] = {'tris': tris, 'materials': part.slots, 'anchors': part.anchors}
    glb = os.path.join(OUT_DIR, 'figures.glb')
    bpy.ops.export_scene.gltf(
        filepath=glb, export_format='GLB', use_selection=False, export_yup=True, export_apply=True,
        export_texcoords=False, export_normals=True, export_materials='EXPORT', export_vertex_color='NONE',
        export_animations=False, export_cameras=False, export_extras=False,
    )
    with open(os.path.join(OUT_DIR, 'figures.json'), 'w') as f:
        json.dump(info, f, indent=1)
    total = sum(p['tris'] for p in info['parts'].values())
    print(f'wrote {glb} ({os.path.getsize(glb) // 1024} KB), {len(PARTS)} parts, {total} triangles')

    if PREVIEW:
        preview()
    if '--vehicles' in sys.argv:
        preview_vehicles()
    if '--creatures' in sys.argv:
        preview_lineup(['wolf', 'stag', 'lizard', 'bear', 'sphinx', 'theropod', 'sauropod', 'drake', 'firebird', 'spider', 'golem', 'shoggoth', 'starspawn'], 'preview_creatures.png')


def preview_lineup(names_wanted, filename, cols=7, gap=0.62):
    names = {p.name: ob for p, ob in PARTS}
    for o in list(SCENE.collection.objects):
        o.hide_render = True
    for i, name in enumerate(names_wanted):
        ob = names[name].copy()
        ob.data = names[name].data
        ob.matrix_world = Matrix.Translation(((i % cols) * gap, (i // cols) * 0.9, 0)) @ Matrix.Rotation(-0.8, 4, 'Z')
        ob.hide_render = False
        SCENE.collection.objects.link(ob)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    SCENE.collection.objects.link(cam)
    cam.location = ((cols - 1) * gap / 2, -4.6, 2.3)
    cam.rotation_euler = (math.radians(63), 0, 0)
    SCENE.camera = cam
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(45), math.radians(-25), math.radians(-30))
    SCENE.collection.objects.link(sun)
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.3, 0.3, 0.32, 1)
    SCENE.world = world
    SCENE.render.engine = 'CYCLES'
    SCENE.cycles.samples = 24
    SCENE.render.resolution_x, SCENE.render.resolution_y = 1600, 800
    SCENE.render.filepath = os.path.join(ROOT, 'tools', 'blender', filename)
    bpy.ops.render.render(write_still=True)


def preview_vehicles():
    """Render the vehicles (game units) in a row with Cycles."""
    names = {p.name: ob for p, ob in PARTS}
    for o in list(SCENE.collection.objects):
        o.hide_render = True
    row = [('ship_dreadnought', 0, 0), ('ship_monitor', 0.75, 0), ('ship_troopship', 1.4, 0), ('submarine', 2.05, 0),
           ('airship', 0.2, 0.9), ('landship', 1.0, 0.9), ('howitzer', 1.55, 0.9), ('maxim', 1.95, 0.9)]
    for name, x, y in row:
        ob = names[name].copy()
        ob.data = names[name].data
        ob.matrix_world = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(-0.9, 4, 'Z')
        ob.hide_render = False
        SCENE.collection.objects.link(ob)
    sea = bpy.data.objects.new('sea', bpy.data.meshes.new('sea'))
    bm = bmesh.new()
    add_box(bm, (1.0, 0.0, -0.05), (3.2, 0.7, 0.1))
    bm.to_mesh(sea.data)
    bm.free()
    m = bpy.data.materials.new('seamat')
    m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.04, 0.07, 0.08, 1)
    sea.data.materials.append(m)
    SCENE.collection.objects.link(sea)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    SCENE.collection.objects.link(cam)
    cam.location = (1.05, -2.2, 1.6)
    cam.rotation_euler = (math.radians(58), 0, 0)
    SCENE.camera = cam
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(45), math.radians(-25), math.radians(-30))
    SCENE.collection.objects.link(sun)
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.3, 0.3, 0.32, 1)
    SCENE.world = world
    SCENE.render.engine = 'CYCLES'
    SCENE.cycles.samples = 24
    SCENE.render.resolution_x, SCENE.render.resolution_y = 1600, 900
    SCENE.render.filepath = os.path.join(ROOT, 'tools', 'blender', 'preview_vehicles.png')
    bpy.ops.render.render(write_still=True)


def preview():
    """Render a line-up of assembled figures with Cycles for a quick visual check."""
    import mathutils
    out = os.path.join(ROOT, 'tools', 'blender', 'preview.png')
    names = {p.name: ob for p, ob in PARTS}
    info = {p.name: p.anchors for p, _ in PARTS}

    def place(name, M):
        ob = names[name].copy()
        ob.data = names[name].data
        ob.matrix_world = M
        ob.hide_render = False
        SCENE.collection.objects.link(ob)

    def figure(x, body, hat, weapon):
        base = Matrix.Translation((x, 0, 0))
        place(body, base)
        hc = info[body]['head']  # three.js coords -> blender
        h = V((hc[0], -hc[2], hc[1]))
        place('head', base @ T(h))
        place('hair', base @ T(h))
        if hat:
            place(f'hat_{hat}', base @ T(h))
        if weapon:
            m = info[body]['weapon']
            M3 = Matrix([[m[c * 4 + r] for c in range(4)] for r in range(4)])
            Mb = C3.transposed() @ M3 @ C3
            place(f'wpn_{weapon}', base @ Mb)
    for o in list(SCENE.collection.objects):
        o.hide_render = True
    figs = [('body_tunic_rifle', 'pickelhaube', 'rifle'), ('body_coat_rifle', 'pith', 'rifle'), ('body_tunic_one', 'busby', 'sword'),
            ('body_coat_pole', 'papakha', 'spear'), ('body_robe_pole', 'hood', 'staff'), ('body_tunic_rest', 'tophat', None),
            ('body_coat_one', 'deerstalker', 'cane'), ('body_robe_one', 'nemes', 'pistol')]
    for i, (b, hat, w) in enumerate(figs):
        figure(i * 0.32, b, hat, w)
    # a lancer: horse with a rider in the saddle, seen from the side
    hx = len(figs) * 0.32 + 0.35
    HM = Matrix.Translation((hx, 0.1, 0)) @ Matrix.Rotation(1.25, 4, 'Z')
    place('horse', HM)
    sa = info['horse']['saddle']
    se = info['rider_lance']['seat']
    off = V((sa[0] - se[0], -(sa[2] - se[2]), sa[1] - se[1]))
    RM = HM @ T(off)
    place('rider_lance', RM)
    hc = info['rider_lance']['head']
    h = V((hc[0], -hc[2], hc[1]))
    place('head', RM @ T(h))
    place('hair', RM @ T(h))
    place('hat_shako', RM @ T(h))
    m = info['rider_lance']['weapon']
    M3 = Matrix([[m[c * 4 + r] for c in range(4)] for r in range(4)])
    place('wpn_lance', RM @ (C3.transposed() @ M3 @ C3))
    # a rifleman in profile
    PM = Matrix.Translation((-0.4, 0.0, 0)) @ Matrix.Rotation(-1.4, 4, 'Z')
    place('body_tunic_rifle', PM)
    hc = info['body_tunic_rifle']['head']
    h = V((hc[0], -hc[2], hc[1]))
    place('head', PM @ T(h))
    place('hair', PM @ T(h))
    place('moustache', PM @ T(h))
    place('hat_stahlhelm', PM @ T(h))
    m = info['body_tunic_rifle']['weapon']
    M3 = Matrix([[m[c * 4 + r] for c in range(4)] for r in range(4)])
    place('wpn_rifle', PM @ (C3.transposed() @ M3 @ C3))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    SCENE.collection.objects.link(cam)
    cx = (len(figs) * 0.32 + 0.6 - 0.5) / 2
    cam.location = (cx, -5.2, 0.42)
    cam.rotation_euler = (math.radians(87.5), 0, 0)
    cam.data.lens = 50
    SCENE.camera = cam
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(50), math.radians(-20), math.radians(-30))
    SCENE.collection.objects.link(sun)
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.25, 0.25, 0.27, 1)
    SCENE.world = world
    SCENE.render.engine = 'CYCLES'
    SCENE.cycles.samples = 24
    SCENE.cycles.device = 'CPU'
    SCENE.render.resolution_x = 1600
    SCENE.render.resolution_y = 560
    SCENE.render.filepath = out
    bpy.ops.render.render(write_still=True)
    print('preview', out)


if __name__ == '__main__':
    main()
