"""Blender authoring for the walkable city. Metres, +X east, +Y south like the home."""

from collections import defaultdict
from pathlib import Path
from math import cos, pi, sin
from functools import lru_cache
import json
import os
import bpy
import bmesh
from mathutils.geometry import delaunay_2d_cdt
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import numpy as np
import lib

ART = Path(__file__).resolve().parents[1] / "Models" / "Meridian"
SOURCE = Path(lib.ROOT) / "Saved" / "Solace" / "Studio"
MANIFEST = Path(lib.OUT) / "harbour"
WHITE = "ffffff"
CREAM = "f2dfba"
HONEY = "e3ab61"
OAK = "b17449"
TEAL = "285357"
INK = "233137"
BRONZE = "725443"
WINE = "b54d31"
GOLD = "edc375"


# A finish holds one texture-chart name, an sRGB paint swatch and a BRDF.
def finish(tile="plain", color=WHITE, kind="Matte"):
    return tile, color, kind


def metal(color=GOLD):
    return finish("satin", color, "Metal")


def glow(color=CREAM):
    return finish("plain", color, "Glow")


def tint(hex_code):
    return tuple((int(hex_code[i : i + 2], 16) / 255.0) ** 2.2 for i in (0, 2, 4))


@lru_cache(None)
def areas(label):
    return json.loads((ART / (label + ".json")).read_text())


def orient(normal):
    # Explicit right vector, as seen from *in front* of the decal in UE.
    n = Vector(normal).normalized()
    right = Vector((n.y, -n.x, 0)).normalized() if abs(n.z) < 0.99 else Vector((0, 1, 0))
    return right, right.cross(n)


def point(pos, right, up, u, v):
    return Vector(pos) + right * u + up * v


def tabletop(obj, step, pins=()):
    """Sample thin contact shadows on a top face without splitting the rim or the material."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.normal_update()
    face = max((f for f in bm.faces if f.normal.z > 0.9999), key=lambda f: f.calc_area())
    rim = list(face.verts)
    h = rim[0].co.z
    coords = [v.co.xy for v in rim]
    boundary = tuple(range(len(rim)))
    x, y = map(min, zip(*coords))
    X, Y = map(max, zip(*coords))
    # Add near-object rings and a coarser fill. Constrained triangulation crops to the outline.
    for u, v, r in pins:
        for count, d in ((1, 0), (9, 0.74), (14, 1.04), (14, 1.36), (12, 1.89)):
            for j in range(count):
                a = 2 * pi * j / count
                coords.append(Vector((u + cos(a) * r * d, v + sin(a) * r * d)))
    for j in range(max(1, round((Y - y) / step))):
        v = y + (0.5 + j) * step
        for i in range(max(1, round((X - x) / step))):
            u = x + (0.31 + (j % 2) * 0.45 + i) * step
            if all((u - px) ** 2 + (v - py) ** 2 > (r * 1.526) ** 2 for px, py, r in pins):
                coords.append(Vector((u, v)))
    pts, _, faces, orig, _, _ = delaunay_2d_cdt(coords, [], [boundary], 1, 0.00015)
    verts = {}
    for i in {k for tri in faces for k in tri}:
        match = next((q for q in orig[i] if q < len(rim)), None)
        verts[i] = rim[match] if match is not None else bm.verts.new((*pts[i], h))
    bm.faces.remove(face)
    for tri in faces:
        bm.faces.new([verts[k] for k in tri])
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return obj


class Block:
    def __init__(self, label, chart="Meridian"):
        # The apartment and the city share one UE asset folder and one FBX staging area.
        reserved = {
            "Bedroom",
            "Contacts",
            "Dining",
            "Dressing",
            "Entry",
            "Kitchen",
            "Laundry",
            "Light",
            "Lounge",
            "Music",
            "Occlusion",
            "Shell",
            "Study",
            "Wet",
            "HomeLeaf",
        }
        if label.casefold() in {name.casefold() for name in reserved}:
            raise ValueError("Reserved home mesh: " + label)
        lib.reset()
        self.label = label
        self.chart = chart
        self.actors = []
        self.solids = []
        self.lamps = []
        self.textures = set()
        self.names = defaultdict(int)

    def material(self, chart, kind):
        name = f"MI_{chart}{kind}"
        mat = bpy.data.materials.get(name)
        if mat:
            return mat
        path = ART / f"T_Solace{chart}.png"
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(str(path), check_existing=True)
        mat["chart_extent"] = tuple(tex.image.size)
        tex.location = -810, 310
        col = nodes.new("ShaderNodeVertexColor")
        col.layer_name = "Pigment"
        col.location = -800, -40
        product = nodes.new("ShaderNodeMixRGB")
        product.location = -460, 120
        product.blend_type = "MULTIPLY"
        product.inputs[0].default_value = 1
        links.new(tex.outputs[0], product.inputs[1])
        links.new(col.outputs[0], product.inputs[2])
        bsdf = nodes.get("Principled BSDF")
        links.new(product.outputs[0], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.34 if kind == "Metal" else 0.74
        bsdf.inputs["Metallic"].default_value = 0.68 if kind == "Metal" else 0.0
        if kind == "Glow":
            links.new(product.outputs[0], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = 1.8
        return mat

    def dress(self, ob, skin, name, direct=False):
        tile, code, kind = skin if isinstance(skin, tuple) else ("plain", skin, "Matte")
        atlas = self.chart if tile in areas(self.chart) else "Meridian"
        x, y, w, h, gap = areas(atlas)[tile]
        mat = self.material(atlas, kind)
        self.textures.add(atlas)
        me = ob.data
        ob.name = name
        ob.data.materials[0] = mat
        ob["keep_uv"] = True
        channel = me.uv_layers.active or me.uv_layers.new(name="UVMap")
        channel.name = "UVMap"
        # Fit continuous grain to the part, with mirrored alternating stone slabs.
        if not direct:
            coords = [v.co for v in me.vertices]
            lo = tuple(min(p[j] for p in coords) for j in range(3))
            span = tuple(max(0.0001, max(p[j] for p in coords) - lo[j]) for j in range(3))
            for face in me.polygons:
                main = max(range(3), key=lambda j: abs(face.normal[j]))
                i, j = ((1, 2), (0, 2), (0, 1))[main]
                if tile == "oak" and span[i] > span[j]:
                    i, j = j, i
                for loop in face.loop_indices:
                    p = coords[me.loops[loop].vertex_index]
                    channel.data[loop].uv = (p[i] - lo[i]) / span[i], (p[j] - lo[j]) / span[j]
        if kind not in {"Pool", "Jet", "Ripple"}:
            pixels = np.empty((len(me.loops), 2), dtype=np.float32)
            channel.data.foreach_get("uv", pixels.ravel())
            pixels *= (w - 2 * gap - 1, h - 2 * gap - 1)
            width, height = mat["chart_extent"]
            pixels += (x + gap + 0.5, height - y - h + gap + 0.5)
            pixels /= (width, height)
            channel.data.foreach_set("uv", pixels.ravel())
        c = me.color_attributes.new(name="Pigment", type="FLOAT_COLOR", domain="CORNER")
        c.data.foreach_set("color", np.tile(np.asarray((*tint(code), 1.0), np.float32), len(me.loops)))
        me.color_attributes.active_color = c
        self.names[name] += 1
        return ob

    def mesh(self, vertices, faces, skin, name, smooth=False, colors=None):
        data = bpy.data.meshes.new(name)
        data.from_pydata(vertices, [], faces)
        data.update()
        if smooth:
            data.polygons.foreach_set("use_smooth", [True] * len(faces))
        ob = bpy.data.objects.new(name, data)
        bpy.context.scene.collection.objects.link(ob)
        data.materials.append(bpy.data.materials.get("Blank") or bpy.data.materials.new("Blank"))
        self.dress(ob, skin, name)
        if colors is not None:
            rgba = np.ones((len(data.loops), 4), np.float32)
            rgba[:, :3] = np.asarray(colors)[[l.vertex_index for l in data.loops]]
            data.color_attributes["Pigment"].data.foreach_set("color", rgba.ravel())
        return ob

    def box(self, p, size, skin, rim=0.0, name="Panel", rot=(0, 0, 0), segs=2):
        return self.dress(lib.box(p, size, "Blank", rim, segs, rot), skin, name)

    def disc(self, p, radius, h, skin, sides=24, rot=(0, 0, 0), name="Disc", bevel=0.0, r2=None):
        return self.dress(lib.cyl(p, radius, h, "Blank", sides, rot, r2, bevel), skin, name)

    def rod(self, start, end, r, skin, name="Rail", sides=10):
        return self.dress(lib.rod(start, end, r, "Blank", sides), skin, name)

    def ball(self, p, r, skin, name="Finial", sides=12, rings=8):
        return self.dress(lib.sphere(p, r, "Blank", sides, rings), skin, name)

    def tube(self, path, r, skin, name="Bend", sides=10, closed=False):
        return self.dress(lib.tube(path, r, "Blank", sides, closed), skin, name)

    def spin(self, p, profile, skin, name="Vessel", sides=24):
        return self.dress(lib.lathe(profile, "Blank", p, sides), skin, name)

    def shape(self, boundary, offset, skin, name="Cut", rim=0.0):
        return self.dress(lib.prism(boundary, offset, "Blank", rim), skin, name)

    def label_face(self, key, p, n, width, height, *, color=WHITE, kind="Matte", rotate=0):
        r, up = orient(n)
        if rotate:
            a = rotate * pi / 180
            r, up = r * cos(a) + up * sin(a), up * cos(a) - r * sin(a)
        uv = ((0, 0), (0, 1), (1, 1), (1, 0))
        corners = [point(p, r, up, (u - 0.5) * width, (v - 0.5) * height) for u, v in uv]
        return self.dress(lib.quad(corners, "Blank", uv), finish(key, color, kind), key, True)

    def roundel(self, key, p, n, radius, skin=WHITE, sides=48):
        """Cut to the inscribed circle of a square print."""
        right, up = orient(n)
        bm = bmesh.new()
        uv = bm.loops.layers.uv.new("UVMap")
        ring = [(cos(2 * pi * i / sides), sin(2 * pi * i / sides)) for i in range(sides)]
        face = bm.faces.new([bm.verts.new(point(p, right, up, radius * u, radius * v)) for u, v in reversed(ring)])
        for loop, (u, v) in zip(face.loops, reversed(ring)):
            loop[uv].uv = ((u + 1) / 2, (v + 1) / 2)
        return self.dress(lib._finish(bm, "Blank", smooth=False, keep_uv=True), finish(key, skin), key, True)

    def typeface(self, text, p, n, w, h, skin, depth=0.034, font="NewYork.ttf", resolution=4):
        """Raised shop lettering. Store only the converted outlines, not font files."""
        path = "/System/Library/Fonts/" + font
        curve = bpy.data.curves.new("Type", "FONT")
        family = bpy.data.fonts.load(path)
        curve.font = family
        curve.body = text
        curve.extrude = 0.025
        curve.resolution_u = resolution
        obj = bpy.data.objects.new("Type", curve)
        bpy.context.scene.collection.objects.link(obj)
        deps = bpy.context.evaluated_depsgraph_get()
        mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(deps))
        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.curves.remove(curve)
        bpy.data.fonts.remove(family)
        assert len(mesh.vertices), text
        r, up = orient(n)
        lo = [min(v.co[i] for v in mesh.vertices) for i in range(3)]
        width = [max(v.co[i] for v in mesh.vertices) - lo[i] for i in range(3)]
        for v in mesh.vertices:
            x, y, z = [(c - a) / d - 0.5 for c, a, d in zip(v.co, lo, width)]
            v.co = Vector(p) + r * (x * w) + up * (y * h) + Vector(n) * (depth * z)
        mesh.flip_normals()
        mesh.update()
        mesh.materials.append(bpy.data.materials.get("Blank") or bpy.data.materials.new("Blank"))
        letters = bpy.data.objects.new(text, mesh)
        bpy.context.scene.collection.objects.link(letters)
        return self.dress(letters, skin, text)

    def barrier(self, p, size, rot=(0, 0, 0)):
        assert min(size) > 0.0
        self.solids.append([p, size, rot])

    def wall(self, p, size, skin, rim=0.0, name="Wall"):
        self.barrier(p, size)
        return self.box(p, size, skin, rim, name)

    def lamp(self, p, lumens, radius, color=(1, 0.86, 0.7)):
        self.lamps.append((p, lumens, radius, color))

    def save(self, *, poses=None, dynamic=False, shadow=False, ambient=True):
        # Static detail is already on the Cycles plate. Only building shells that shade
        # interior walls and moving objects need to draw into the live cascades.
        SOURCE.mkdir(parents=True, exist_ok=True)
        MANIFEST.mkdir(parents=True, exist_ok=True)
        name = "SM_Solace" + self.label
        scene = bpy.context.scene
        scene.name = self.label
        for obj in scene.objects:
            if obj.type == "MESH":
                obj.data.set_sharp_from_angle(angle=pi * 40 / 180)
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.file.pack_all()
        bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE / (self.label + ".blend")), compress=True)
        ob = lib.join_scene(name)
        me = ob.data
        if ambient and os.getenv("FAST") != "1":
            shade(me)
        tris = len(me.loop_triangles)
        self.actors = [] if dynamic else poses if poses is not None else [(0, 0, 0)]
        record = dict(
            label=self.label,
            charts=sorted(self.textures),
            actors=self.actors,
            shadow=shadow,
            solids=self.solids,
            lamps=self.lamps,
            counts=self.names,
            triangles=tris,
            slots=[m.name for m in me.materials],
        )
        (MANIFEST / (self.label + ".json")).write_text(json.dumps(record, ensure_ascii=False, indent=1) + "\n")
        lib.write_fbx(ob, name)
        print(
            f"[meridian] {self.label} {tris} triangles, {sum(self.names.values())} parts, {len(self.solids)} blockers",
            flush=True,
        )


def shade(mesh):
    """Short-range occlusion. Cache by position and normal so UV seams stay continuous."""
    points = [v.co.copy() for v in mesh.vertices]
    tree = BVHTree.FromPolygons(points, [tuple(f.vertices) for f in mesh.polygons])
    cache = {}
    colors = mesh.color_attributes["Pigment"].data
    rgba = np.empty((len(mesh.loops), 4), dtype=np.float32)
    colors.foreach_get("color", rgba.ravel())
    normals = np.empty((len(mesh.loops), 3), dtype=np.float32)
    mesh.corner_normals.foreach_get("vector", normals.ravel())
    weights = np.empty((len(mesh.loops), 1), dtype=np.float32)
    weights.fill(1.0)
    rays = [
        Vector((cos(i * 2.4) * r, sin(i * 2.4) * r, (1 - r * r) ** 0.5))
        for i in range(12)
        for r in [((i + 0.5) / 12) ** 0.5]
    ]
    emissive = {i for i, mat in enumerate(mesh.materials) if mat.name.endswith("Glow")}
    for f in mesh.polygons:
        if f.material_index in emissive:
            continue
        n = f.normal
        if n.length < 0.95:
            continue
        for i in f.loop_indices:
            loop = mesh.loops[i]
            p = points[loop.vertex_index]
            normal = Vector(normals[i]) if f.use_smooth else n
            key = loop.vertex_index, tuple(round(x, 2) for x in normal)
            if key not in cache:
                orient_ray = normal.to_track_quat("Z", "Y")
                origin = p + normal * 0.005 + (f.center - p).normalized() * 0.003
                total = 0.0
                for ray in rays:
                    dist = tree.ray_cast(origin, orient_ray @ ray, 0.52)[3]
                    if dist is not None:
                        total += 1.0 - dist / 0.52
                cache[key] = 1.0 - 0.62 * total / len(rays)
            weights[i, 0] = cache[key]
    rgba[:, :3] *= weights
    colors.foreach_set("color", rgba.ravel())
