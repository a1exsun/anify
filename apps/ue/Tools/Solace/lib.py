"""Blender mesh toolkit for the Solace.

Everything is authored in UE space: metres, Z up, +X toward the back of the flat,
-Y the clerestory wall. Each helper returns a Blender object using one palette
material; export() joins the scene, box-maps UVs at 1 UV = 1 m and writes an FBX.
"""
import math
import os

from daylight import map_receivers
from reflections import ProbeScene
import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.environ.get("SOLACE_OUT", os.path.join(ROOT, "Intermediate", "Solace"))


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _rot(rot):
    return Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()


def _finish(bm, mat, smooth=True, keep_uv=False):
    me = bpy.data.meshes.new(mat)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(bpy.data.materials.get(mat) or bpy.data.materials.new(mat))
    me.polygons.foreach_set("use_smooth", [smooth] * len(me.polygons))
    ob = bpy.data.objects.new(mat, me)
    bpy.context.scene.collection.objects.link(ob)
    ob["keep_uv"] = keep_uv
    return ob


def move(objs, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    """Transform finished parts as a group (rotation in degrees about the world origin, then translate)."""
    m = Matrix.Translation(Vector(loc)) @ _rot(rot) @ Matrix.Diagonal((*scale, 1))
    for ob in objs if isinstance(objs, (list, tuple)) else [objs]:
        ob.matrix_world = m @ ob.matrix_world
    return objs


def box(c, s, mat, bevel=0.0, segs=2, rot=(0, 0, 0)):
    """Axis box centred at c with full size s; bevel rounds every edge."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((*s, 1)))
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(s) * 0.49), offset_type='OFFSET',
                        segments=segs, profile=0.5, affect='EDGES', clamp_overlap=True)
    bm.transform(Matrix.Translation(Vector(c)) @ _rot(rot))
    return _finish(bm, mat)


def cut_slab(bounds, opening, z, thickness, mat, bevel):
    """A bevelled countertop with a through-cut for a drop-in basin."""
    bm = bmesh.new()

    def loop(rect, height):
        a, b, c, d = rect
        return [bm.verts.new((x, y, height)) for x, y in ((a, b), (c, b), (c, d), (a, d))]

    rings = [loop(rect, height) for rect, height in (
        (bounds, z), (opening, z), (opening, z - thickness), (bounds, z - thickness)
    )]
    for start, end in zip(rings, rings[1:] + rings[:1]):
        for i in range(4):
            bm.faces.new((start[i-1], start[i], end[i], end[i-1]))
    bm.normal_update()
    bmesh.ops.bevel(bm, geom=[e for e in bm.edges if e.calc_face_angle() > 0.1],
                    offset=bevel, segments=3, profile=0.5, affect='EDGES', clamp_overlap=True)
    return _finish(bm, mat)


def cyl(c, r, h, mat, segs=32, rot=(0, 0, 0), r2=None, bevel=0.0):
    """Cylinder/cone along local Z, centred at c. r = bottom radius, r2 = top radius."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r, radius2=r if r2 is None else r2, depth=h)
    if bevel > 0:
        rim = [e for e in bm.edges if len(e.link_faces) == 2 and any(len(f.verts) > 4 for f in e.link_faces)]
        bmesh.ops.bevel(bm, geom=rim, offset=bevel, offset_type='OFFSET', segments=2, profile=0.5, affect='EDGES')
    bm.transform(Matrix.Translation(Vector(c)) @ _rot(rot))
    return _finish(bm, mat)


def rod(p0, p1, r, mat, segs=12):
    """Thin cylinder between two points."""
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r, radius2=r, depth=d.length)
    bm.transform(Matrix.Translation((p0 + p1) / 2) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4())
    return _finish(bm, mat)


def sphere(c, r, mat, segs=32, rings=16):
    """UV sphere; r is a radius or an (rx, ry, rz) tuple."""
    r = (r, r, r) if isinstance(r, (int, float)) else r
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    bm.transform(Matrix.Translation(Vector(c)) @ Matrix.Diagonal((*r, 1)))
    return _finish(bm, mat)


def lathe(profile, mat, c=(0, 0, 0), segs=48, rot=(0, 0, 0)):
    """Spin a list of (radius, z) points around Z. Points at radius 0 close the ends."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r <= 1e-6:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / segs), r * math.sin(2 * math.pi * i / segs), z))
                          for i in range(segs)])
    for a, b in zip(rings, rings[1:]):
        for i in range(segs):
            j = (i + 1) % segs
            quad = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
            verts = list(dict.fromkeys(quad))
            if len(verts) >= 3:
                bm.faces.new(verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.transform(Matrix.Translation(Vector(c)) @ _rot(rot))
    return _finish(bm, mat)


def sweep(profile, path, mat, up=(0, 0, 1), closed=False, caps=True):
    """Extrude a 2D profile along a planar polyline with mitred corners (mouldings, frames, rails).

    profile: closed list of (u, v); v runs along `up`, u runs to the right of the travel
    direction (travel x up). path: 3D points lying in the plane perpendicular to `up`.
    """
    up = Vector(up).normalized()
    pts = [Vector(p) for p in path]
    n = len(pts)

    def side(i):
        return (pts[(i + 1) % n] - pts[i]).normalized().cross(up)

    bm = bmesh.new()
    rings = []
    for i, p in enumerate(pts):
        s_out = side(i) if (closed or i < n - 1) else side(i - 1)
        s_in = side(i - 1) if (closed or i > 0) else s_out
        m = (s_in + s_out) / max(1e-4, 1.0 + s_in.dot(s_out))
        rings.append([bm.verts.new(p + m * u + up * v) for u, v in profile])
    k = len(profile)
    for i in range(n if closed else n - 1):
        a, b = rings[i], rings[(i + 1) % n]
        for j in range(k):
            bm.faces.new((a[j], a[(j + 1) % k], b[(j + 1) % k], b[j]))
    if caps and not closed:
        bm.faces.new(rings[0])
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return _finish(bm, mat)


def tube(path, r, mat, segs=10, closed=False):
    """Round tube along any 3D polyline (parallel-transport frames). r may be a per-point list."""
    pts = [Vector(p) for p in path]
    n = len(pts)
    radii = r if isinstance(r, (list, tuple)) else [r] * n
    bm = bmesh.new()
    normal = None
    rings = []
    for i, p in enumerate(pts):
        t = (pts[(i + 1) % n if closed else min(i + 1, n - 1)] - pts[(i - 1) % n if closed else max(i - 1, 0)]).normalized()
        if normal is None:
            normal = t.orthogonal().normalized()
        normal = (normal - t * normal.dot(t)).normalized()
        binormal = t.cross(normal)
        rings.append([bm.verts.new(p + (normal * math.cos(2 * math.pi * j / segs) + binormal * math.sin(2 * math.pi * j / segs)) * radii[i])
                      for j in range(segs)])
    for i in range(n if closed else n - 1):
        a, b = rings[i], rings[(i + 1) % n]
        for j in range(segs):
            bm.faces.new((a[j], a[(j + 1) % segs], b[(j + 1) % segs], b[j]))
    if not closed:
        bm.faces.new(rings[0])
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return _finish(bm, mat)


def prism(outline, vec, mat, bevel=0.0):
    """Extrude a planar 3D polygon outline along vec (arches, brackets, shaped panels)."""
    bm = bmesh.new()
    face = bm.faces.new([bm.verts.new(p) for p in outline])
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    bmesh.ops.translate(bm, vec=Vector(vec), verts=[g for g in ext["geom"] if isinstance(g, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, offset_type='OFFSET', segments=2, profile=0.5,
                        affect='EDGES', clamp_overlap=True)
    return _finish(bm, mat, smooth=bevel > 0)


def surface(fn, nu, nv, mat, uv=False, closed_u=False):
    """Parametric sheet: fn(u, v) -> point for u, v in [0, 1] (curtains, cloth, leaves, water).

    uv=True stores (u, v) as texture coordinates instead of the box mapping.
    """
    bm = bmesh.new()
    layer = bm.loops.layers.uv.verify()
    cols = nu if closed_u else nu + 1
    grid = [[bm.verts.new(fn(i / nu, j / nv)) for i in range(cols)] for j in range(nv + 1)]
    for j in range(nv):
        for i in range(nu):
            i1 = (i + 1) % cols
            f = bm.faces.new((grid[j][i], grid[j][i1], grid[j + 1][i1], grid[j + 1][i]))
            for loop, (a, b) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                loop[layer].uv = (a / nu, b / nv)
    return _finish(bm, mat, keep_uv=uv)


def quad(corners, mat, uvs=((0, 0), (1, 0), (1, 1), (0, 1))):
    """Single textured quad (screens, pictures, backdrops) with explicit 0-1 UVs."""
    bm = bmesh.new()
    layer = bm.loops.layers.uv.verify()
    f = bm.faces.new([bm.verts.new(p) for p in corners])
    for loop, t in zip(f.loops, uvs):
        loop[layer].uv = t
    return _finish(bm, mat, smooth=False, keep_uv=True)


def soft_box(c, s, mat, radius=0.05, puff=0.0, cuts=8, rot=(0, 0, 0), tufts=None, tuft_depth=0.02):
    """Rounded upholstery block: box of full size s with corner `radius`, bulging by `puff`.

    tufts: optional list of (x, y) button positions on the top face (local metres from centre).
    """
    half = Vector(s) / 2
    inner = Vector([max(h - radius, 1e-4) for h in half])
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    for v in bm.verts:
        t = v.co.copy()  # unit cube coordinates in [-1, 1]
        p = Vector((t.x * half.x, t.y * half.y, t.z * half.z))
        q = Vector((max(-inner.x, min(inner.x, p.x)), max(-inner.y, min(inner.y, p.y)), max(-inner.z, min(inner.z, p.z))))
        d = p - q
        v.co = q + (d.normalized() * radius if d.length > 1e-9 else d)
        if puff:
            for axis in range(3):
                if abs(t[axis]) > 0.999:
                    a, b = [t[k] for k in range(3) if k != axis]
                    v.co[axis] += math.copysign(puff * (1 - a * a) * (1 - b * b), t[axis])
        if tufts and t.z > 0.999:
            for tx, ty in tufts:
                d2 = (v.co.x - tx) ** 2 + (v.co.y - ty) ** 2
                v.co.z -= tuft_depth * math.exp(-d2 / (0.045 ** 2))
    bm.transform(Matrix.Translation(Vector(c)) @ _rot(rot))
    return _finish(bm, mat)


def cut(target, cutter):
    """Boolean-subtract cutter from target (door arches, window openings); the cutter is consumed."""
    mod = target.modifiers.new("cut", 'BOOLEAN')
    mod.operation = 'DIFFERENCE'
    mod.object = cutter
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(target.evaluated_get(dg))
    target.modifiers.clear()
    target.data = me
    bpy.data.objects.remove(cutter)
    return target


def arc(c, r, a0, a1, n, plane="XZ"):
    """n+1 points on a circular arc (degrees) in the given plane, for sweep/tube/prism paths."""
    c = Vector(c)
    pts = []
    for i in range(n + 1):
        a = math.radians(a0 + (a1 - a0) * i / n)
        d = {"XY": Vector((math.cos(a), math.sin(a), 0)), "XZ": Vector((math.cos(a), 0, math.sin(a))),
             "YZ": Vector((0, math.cos(a), math.sin(a)))}[plane]
        pts.append(c + d * r)
    return pts


def rounded_rect(w, h, r, n=6):
    """Closed 2D outline of a w x h rectangle with corner radius r, centred on the origin."""
    pts = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def _box_uv(bm, scale):
    layer = bm.loops.layers.uv.verify()
    keep = bm.faces.layers.int.get("keep_uv")
    for f in bm.faces:
        if keep and f[keep]:
            continue
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[layer].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                loop[layer].uv = (co.y * scale, co.z * scale)
            else:
                loop[layer].uv = (co.x * scale, co.z * scale)


def join_scene(name, uv_scale=1.0):
    """Apply modifiers, join every mesh object and box-map the UVs. Returns the joined object."""
    dg = bpy.context.evaluated_depsgraph_get()
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for ob in objs:
        if ob.modifiers:
            me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
            ob.modifiers.clear()
            ob.data = me
        # Offset adjacent boards independently but keep a continuous grain on each piece.
        material = ob.data.materials[0].name
        if name in ("SM_SolaceKitchen", "SM_SolaceShell") and material in ("MI_Walnut", "MI_WalnutDark"):
            layer = ob.data.uv_layers.active or ob.data.uv_layers.new(name="UVMap")
            vertical = ob.dimensions.z > max(ob.dimensions.x, ob.dimensions.y)
            offset = len(ob.data.polygons) * 0.137 + sum(ob.bound_box[0]) * 0.741
            for face in ob.data.polygons:
                axis = max(range(3), key=lambda i: abs(face.normal[i]))
                for index in face.loop_indices:
                    vertex = ob.data.vertices[ob.data.loops[index].vertex_index].co
                    u, v = [vertex[i] for i in range(3) if i != axis]
                    if vertical and axis != 2:
                        u, v = v, u
                    layer.data[index].uv = (u * 0.32 + offset, v * 0.61 - offset)
            ob["keep_uv"] = True
        attr = ob.data.attributes.get("keep_uv") or ob.data.attributes.new("keep_uv", 'INT', 'FACE')
        attr.data.foreach_set("value", [int(bool(ob.get("keep_uv")))] * len(ob.data.polygons))
        if not ob.data.uv_layers:
            ob.data.uv_layers.new(name="UVMap")
        ob.data.uv_layers[0].name = "UVMap"
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ob.name = ob.data.name = name
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.normal_update()
    _box_uv(bm, uv_scale)
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.set_sharp_from_angle(angle=math.radians(40))
    return ob


pieces = []
probe_scene = ProbeScene()


def export(name, uv_scale=1.0, pivot=(0, 0, 0)):
    """Join the scene and write <OUT>/meshes/<name>.fbx (Y mirrored so UE's importer restores this layout)."""
    ob = join_scene(name, uv_scale)
    # Blender resets between room exports. Retain plain CPU data for the probe bake.
    pieces.append(([tuple(v.co) for v in ob.data.vertices],
                   [(tuple(f.vertices), ob.data.materials[f.material_index].name) for f in ob.data.polygons]))
    map_receivers(ob)
    probe_scene.add(ob.data, *pieces[-1])
    # Keep the closed pose in world space for offline probes, then localise the FBX.
    ob.data.transform(Matrix.Translation(-Vector(pivot)))
    write_fbx(ob, name)


def write_fbx(ob, name):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.scale(bm, vec=(1, -1, 1), verts=bm.verts[:])
    bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bm.to_mesh(ob.data)
    bm.free()
    os.makedirs(os.path.join(OUT, "meshes"), exist_ok=True)
    path = os.path.join(OUT, "meshes", f"{name}.fbx")
    bpy.ops.export_scene.fbx(filepath=path, use_selection=True, apply_scale_options='FBX_SCALE_ALL',
                             axis_forward='-Y', axis_up='Z', mesh_smooth_type='EDGE',
                             bake_space_transform=True, add_leaf_bones=False)
    print(f"[solace] {name}: {len(ob.data.polygons)} faces, {len(ob.data.materials)} materials -> {path}")
