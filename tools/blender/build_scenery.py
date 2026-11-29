#!/usr/bin/env python3
"""
Build map scenery for AGES: Iron & Aether with Blender (bpy): conifers,
broadleaf trees, blasted dead trees and heath shrubs. Colour is painted into
the vertices (darker inside and under the canopy, lighter on sunlit tops and
tips) because the map draws thousands of instanced copies with one material.

    /opt/bpyenv/bin/python tools/blender/build_scenery.py [--preview]

Writes public/models/scenery.glb. Modelled directly in game units (a pine is
about 0.85 tall; a soldier figure is 0.44 before map scaling).
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(__file__))
import build_figures as bf  # noqa: E402  (also resets the scene and loads bpy)

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Color, Matrix, Vector  # noqa: E402

V = Vector
OUT = os.path.join(bf.OUT_DIR, 'scenery.glb')
PREVIEW = '--preview' in sys.argv
OBJS = []


def srgb(hexv):
    return ((hexv >> 16 & 255) / 255, (hexv >> 8 & 255) / 255, (hexv & 255) / 255)


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def paint(bm, fn):
    """Set every face corner's colour from fn(vertex_co, vertex_normal)."""
    layer = bm.loops.layers.color.get('Col') or bm.loops.layers.color.new('Col')
    bm.normal_update()
    for f in bm.faces:
        for loop in f.loops:
            c = fn(loop.vert.co, loop.vert.normal)
            loop[layer] = (*c, 1.0)


def veg_material():
    m = bpy.data.materials.get('veg')
    if m:
        return m
    m = bpy.data.materials.new('veg')
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (1, 1, 1, 1)
    bsdf.inputs['Roughness'].default_value = 0.85
    attr = m.node_tree.nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'Col'
    m.node_tree.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    return m


def emit(name, bm, smooth=True):
    for f in bm.faces:
        f.smooth = smooth
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    # Keep only the painted layer so it exports as COLOR_0.
    for attr in [a for a in me.color_attributes if a.name != 'Col']:
        me.color_attributes.remove(attr)
    me.color_attributes.active_color = me.color_attributes['Col']
    me.materials.append(veg_material())
    ob = bf.link_mesh(name, me)
    OBJS.append(ob)
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    print(f'{name}: {tris} tris')
    return ob


def merge_mesh(bm, me):
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)


# ───────────────────────── conifer ─────────────────────────

def pine(seed):
    rnd = random.Random(seed)
    bm = bmesh.new()
    bark, needles_dark, needles_light = srgb(0x2b2119), srgb(0x18221a), srgb(0x34432a)
    bf.add_cone(bm, (0, 0, 0), (0, 0, 0.78), 0.028, 0.006, segs=6)
    trunk_faces = set(bm.faces)
    tiers = 6
    for k in range(tiers):
        z0 = 0.13 + k * 0.105
        h = 0.2 - k * 0.012
        r = 0.27 * (1 - k / (tiers + 0.6)) * rnd.uniform(0.9, 1.08)
        n = 9
        rot = rnd.uniform(0, math.pi)
        apex = bm.verts.new((rnd.uniform(-0.01, 0.01), rnd.uniform(-0.01, 0.01), z0 + h))
        under = bm.verts.new((0, 0, z0 + 0.04))
        rim = []
        for i in range(n * 2):
            a = rot + i / (n * 2) * 2 * math.pi
            outer = i % 2 == 0
            rr = r * (1.0 if outer else 0.6) * rnd.uniform(0.88, 1.1)
            droop = (0.045 if outer else 0.0) + rnd.uniform(0, 0.015)
            rim.append(bm.verts.new((math.cos(a) * rr, math.sin(a) * rr, z0 - droop)))
        for i in range(len(rim)):
            a, b = rim[i], rim[(i + 1) % len(rim)]
            bm.faces.new((apex, a, b))
            bm.faces.new((under, b, a))
    bf.add_cone(bm, (0, 0, 0.13 + tiers * 0.105 - 0.02), (0, 0, 0.13 + tiers * 0.105 + 0.1), 0.03, 0.0, segs=6)

    def col(co, n):
        r = math.hypot(co.x, co.y)
        if r < 0.03 and co.z < 0.13:
            return bark
        t = 0.35 + 0.4 * max(0.0, n.z) + r * 1.2 + rnd.uniform(-0.08, 0.08)
        return mix(needles_dark, needles_light, t * (0.7 + co.z * 0.4))
    paint(bm, col)
    return emit(f'tree_pine{seed}', bm)


# ───────────────────────── broadleaf ─────────────────────────

def broadleaf(seed):
    rnd = random.Random(seed)
    leaf_dark, leaf_mid, leaf_light, bark = srgb(0x1f2614), srgb(0x343c1f), srgb(0x4b5230), srgb(0x2d241b)
    centres = [V((0, 0, 0.5))]
    for i in range(5):
        a = i / 5 * 2 * math.pi + rnd.uniform(-0.3, 0.3)
        centres.append(V((math.cos(a) * 0.12, math.sin(a) * 0.12, 0.44 + rnd.uniform(-0.04, 0.08))))
    centres.append(V((rnd.uniform(-0.04, 0.04), rnd.uniform(-0.04, 0.04), 0.62)))

    def canopy(bm):
        for i, c in enumerate(centres):
            r = rnd.uniform(0.09, 0.13) if i else 0.15
            bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r, matrix=Matrix.Translation(c))
        for v in bm.verts:
            v.co += v.co.normalized() * 0.0 + V((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))) * 0.018
    me = bf.fuse(f'canopy{seed}', canopy, voxel=0.018, tris=170, smooth_iter=2)
    bm = bmesh.new()
    merge_mesh(bm, me)

    def leaf_col(co, n):
        t = 0.45 + 0.45 * n.z + (co.z - 0.5) * 1.5 + rnd.uniform(-0.12, 0.12)
        c = mix(leaf_dark, leaf_mid, t * 1.4) if t < 0.7 else mix(leaf_mid, leaf_light, (t - 0.7) * 2)
        return c
    paint(bm, leaf_col)
    tb = bmesh.new()
    bf.add_tube(tb, [(0, 0, -0.02), (0.005, 0.0, 0.18), (-0.008, 0.004, 0.34)], [0.034, 0.026, 0.02], segs=6)
    for i in range(3):
        a = i / 3 * 2 * math.pi + rnd.uniform(0, 1)
        bf.add_tube(tb, [(0, 0, 0.3), (math.cos(a) * 0.06, math.sin(a) * 0.06, 0.4), (math.cos(a) * 0.1, math.sin(a) * 0.1, 0.47)], [0.016, 0.011, 0.006], segs=5)
    paint(tb, lambda co, n: mix(bark, srgb(0x3a3026), co.z * 1.5))
    tme = bpy.data.meshes.new('t')
    tb.to_mesh(tme)
    tb.free()
    merge_mesh(bm, tme)
    return emit(f'tree_broadleaf{seed}', bm)


# ───────────────────────── dead tree & shrub ─────────────────────────

def dead(seed):
    rnd = random.Random(seed)
    bm = bmesh.new()
    pts = [(0, 0, -0.02)]
    x = y = 0.0
    for i in range(1, 6):
        x += rnd.uniform(-0.02, 0.02)
        y += rnd.uniform(-0.02, 0.02)
        pts.append((x, y, i * 0.095))
    bf.add_tube(bm, pts, [0.03, 0.026, 0.021, 0.016, 0.011, 0.005], segs=6)
    for i in range(5):
        base = V(pts[rnd.randint(2, 4)])
        a = rnd.uniform(0, 2 * math.pi)
        L = rnd.uniform(0.1, 0.18)
        mid = base + V((math.cos(a) * L * 0.5, math.sin(a) * L * 0.5, L * 0.45))
        tip = base + V((math.cos(a + rnd.uniform(-0.4, 0.4)) * L, math.sin(a + rnd.uniform(-0.4, 0.4)) * L, L * rnd.uniform(0.5, 1.0)))
        bf.add_tube(bm, [base, mid, tip], [0.011, 0.007, 0.002], segs=4)
        if rnd.random() < 0.6:
            tw = mid + V((rnd.uniform(-0.05, 0.05), rnd.uniform(-0.05, 0.05), 0.06))
            bf.add_tube(bm, [mid, tw], [0.005, 0.0015], segs=4)
    paint(bm, lambda co, n: mix(srgb(0x231c17), srgb(0x4a4238), co.z * 1.3 + rnd.uniform(-0.1, 0.1)))
    return emit(f'tree_dead{seed}', bm)


def shrub(seed):
    rnd = random.Random(seed)

    def clumps(bm):
        for i in range(4):
            a = rnd.uniform(0, 2 * math.pi)
            c = V((math.cos(a) * 0.05, math.sin(a) * 0.05, 0.04 + rnd.uniform(0, 0.03)))
            bmesh.ops.create_icosphere(bm, subdivisions=2, radius=rnd.uniform(0.05, 0.075), matrix=Matrix.Translation(c) @ Matrix.Diagonal((1, 1, 0.75, 1)))
        for v in bm.verts:
            v.co += V((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))) * 0.012
    me = bf.fuse(f'shrub{seed}', clumps, voxel=0.012, tris=70, smooth_iter=2)
    bm = bmesh.new()
    merge_mesh(bm, me)
    heather, gorse = srgb(0x3b2a30), srgb(0x3a3a20)
    base = heather if seed % 2 else gorse
    paint(bm, lambda co, n: mix(tuple(x * 0.55 for x in base), tuple(min(1, x * 1.35) for x in base), 0.4 + 0.5 * n.z + rnd.uniform(-0.1, 0.1)))
    return emit(f'shrub{seed}', bm)


def main():
    for s in (1, 2):
        pine(s)
        broadleaf(s)
        dead(s)
        shrub(s)
    for ob in bpy.context.scene.objects:
        ob.select_set(ob in OBJS)
    bpy.ops.export_scene.gltf(
        filepath=OUT, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
        export_texcoords=False, export_normals=True, export_materials='EXPORT', export_vertex_color='ACTIVE',
        export_animations=False, export_cameras=False, export_extras=False,
    )
    print(f'wrote {OUT} ({os.path.getsize(OUT) // 1024} KB)')
    if PREVIEW:
        preview()


def preview():
    for o in bpy.context.scene.objects:
        o.hide_render = o not in OBJS
    for i, ob in enumerate(OBJS):
        ob.location = ((i % 4) * 0.55, (i // 4) * 0.6, 0)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    bpy.context.scene.collection.objects.link(cam)
    cam.location = (0.85, -2.6, 0.9)
    cam.rotation_euler = (math.radians(76), 0, 0)
    bpy.context.scene.camera = cam
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(45), math.radians(-20), math.radians(-30))
    bpy.context.scene.collection.objects.link(sun)
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.3, 0.3, 0.32, 1)
    bpy.context.scene.world = w
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 24
    sc.render.resolution_x, sc.render.resolution_y = 1200, 700
    sc.render.filepath = os.path.join(os.path.dirname(__file__), 'preview_scenery.png')
    bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    main()
