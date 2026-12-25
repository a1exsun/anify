"""Make a portable, editable city atlas after build.py, independent of the Unreal project."""

from pathlib import Path
from tempfile import TemporaryDirectory
import sys
from math import radians, cos, sin, pi
import json
import re
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[3]
DIRECTORY = ROOT / "Saved/Solace"
FILES = DIRECTORY / "Studio"
POSES = ROOT / "Intermediate/Solace/harbour"
FLOOR = -35.64


def parked():
    """Rest transforms from the carriage, lift, instrument and wheel blueprints in C++."""
    z = FLOOR
    poses = {
        "Cabin": [(20.8, -0.23, 0)],
        "Braids": [(6.683, -73.93, -19.408)],
        "Cedar": [(6.683, -73.93, -21.355)],
        "TideBall": [(145.43, 64.55, z + 0.913)],
        "TideMarker": [(148.90, 64.55, z + 1.563)],
        "TideReadout": [(149.01, 64.55, z + 1.833)],
        "Swift": [(-37.11, 0, z - 0.696)],
        "Pippin": [(29.791, -41.62, z + 1.124)],
        "HaloRim": [(120.5, 63.4, z + 17.48)],
        "HaloGate": [(120.175, 62.06, z + 1.25)],
    }
    for s in [-1, 1]:
        poses.setdefault("StreetLeaf", []).append((34.75, -0.23 + s * 0.82, z))
        poses.setdefault("PippinLeaf", []).append((28.111, -41.62 + s * 0.46, z + 1.124))
        for end in [0, 1]:
            poses.setdefault("PeakLeaf", []).append(
                (27.908, -41.62 - 32.8 * end + s * 0.46, z + 1.124 + 7.288 * end)
            )
            sign = 1 - 2 * end
            poses.setdefault("LandLeaf", []).append((-37.11 - 74 * end + sign * 5.25, s * 0.46, z - 0.696))
            poses.setdefault("SwiftLeaf", []).append((-37.11 + sign * 4.97, s * 0.46, z - 0.696))
            for landing in [0, 1]:
                poses.setdefault("LiftLeaf", []).append(
                    (20.8 - sign * (1.25 + 0.08 * landing), -0.23 + s * 0.36, z * end * landing)
                )
    for i in range(12):
        angle = radians(i * 30)
        x = 120.5 + 13.4 * sin(angle)
        h = z + 17.48 - 13.4 * cos(angle) - 2.83
        poses.setdefault(["HaloBerry", "HaloLagoon", "HaloGold"][i % 3], []).append((x, 63.4, h))
        poses.setdefault("HaloLeaf", []).append((x - 0.325, 62.2, h))
    return poses


def light(scene):
    world = bpy.data.worlds.new("Estuary")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.67, 0.843, 1, 1)
    bg.inputs[1].default_value = 0.742
    scene.world = world
    sun = bpy.data.lights.new("Morning", "SUN")
    sun.energy = 6.37
    sun.angle = radians(1.79)
    sun.color = (1, 0.891, 0.746)
    ob = bpy.data.objects.new("Morning", sun)
    scene.collection.objects.link(ob)
    ob.location = (-64, -24, 78)
    elevation, azimuth = map(radians, (-23, 17))
    direction = Vector((cos(elevation) * cos(azimuth), cos(elevation) * sin(azimuth), sin(elevation)))
    ob.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def views(scene):
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1200
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = 0.21
    for i, (name, pos, target, lens) in enumerate(
        [
            ("Cape Street", (79, 44, 16), (26, -4, -17), 29),
            ("Sail Park", (62, -8, -33.81), (76, 4, -32.73), 28),
            ("The Southern Walk", (47, 101, 9), (100, 48, -31), 32),
            ("Island Crossing", (-173.61, -94.17, 6), (-199, -20, -25), 29),
            ("Market Lane", (71.5, -31.8, -33.9), (71.5, -46, -32.82), 26),
            ("Whale Hall", (13.5, 45, -33.8), (13.5, 60, -29.5), 24),
            ("Upper Station", (36, -57, -18), (17, -79, -28), 33),
            ("Tide Harp", (-230.66, 4.41, -34), (-210, 4.41, -33), 27),
            ("Matin", (32.22, -13.47, -33.89), (26, -14.34, -34.2), 24),
            ("Cape Club", (-85.67, -55.51, -31.04), (-103, -50, -29), 28),
            ("Birch Hotel", (145.47, 12.44, -34.17), (147.6, 12.44, -34.5), 26),
            ("Lantern Hill", (14.5, -73.82, -25.58), (4, -73.82, -22.21), 26),
        ]
    ):
        cam = bpy.data.cameras.new(name)
        cam.lens = lens
        cam.clip_end = 2100
        eye = bpy.data.objects.new(name, cam)
        scene.collection.objects.link(eye)
        eye.location = (pos[0], -pos[1], pos[2])
        v = Vector((target[0], -target[1], target[2])) - eye.location
        eye.rotation_euler = v.to_track_quat("-Z", "Y").to_euler()
        if not i:
            scene.camera = eye
        scene.timeline_markers.new(name, frame=1 + 24 * i).camera = eye
    scene.frame_end = 24 * (i + 1)
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.clip_end = 2200
            space.shading.color_type = "TEXTURE"
            space.region_3d.view_perspective = "CAMERA"
            space.overlay.show_overlays = False


def preview(palette):
    """Lightweight offline equivalents. The runtime has its own water and Fresnel graphs."""
    pane = palette["MI_MeridianPane"]
    shader = pane.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Alpha"].default_value = 0.099
    shader.inputs["Roughness"].default_value = 0.118
    water = palette["MI_MeridianTide"]
    nodes, links = water.node_tree.nodes, water.node_tree.links
    shader = nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = 0.167
    shader.inputs["IOR"].default_value = 1.34
    # Two wavelengths, in metres, remain continuous over the separate beach faces.
    geo = nodes.new("ShaderNodeNewGeometry")
    geo.location = (-984, -121)
    lat = nodes.new("ShaderNodeVectorMath")
    lat.location = (-761, -121)
    lat.operation = "MULTIPLY"
    lat.inputs[1].default_value = (1, 2.43, 1)
    links.new(geo.outputs["Position"], lat.inputs[0])
    for i in range(2):
        waves = nodes.new("ShaderNodeTexNoise")
        waves.location = (-512, -112 - 368 * i)
        waves.inputs["Scale"].default_value = (0.246, 1.081)[i]
        waves.inputs["Detail"].default_value = (3.0, 1.9)[i]
        links.new(lat.outputs[0], waves.inputs["Vector"])
        bump = nodes.new("ShaderNodeBump")
        bump.location = (-269 + 217 * i, -156 - 247 * i)
        bump.inputs["Strength"].default_value = (0.239, 0.202)[i]
        bump.inputs["Distance"].default_value = (0.186, 0.062)[i]
        links.new(waves.outputs["Fac"], bump.inputs["Height"])
        if i:
            links.new(normal, bump.inputs["Normal"])
        normal = bump.outputs["Normal"]
    links.new(normal, shader.inputs["Normal"])


def components(cache):
    """Join the meshes per block in scratch space. All of the loose parts stay in Studio."""
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from lib import join_scene

    for p in sorted(POSES.glob("*.json")):
        name = p.stem
        bpy.ops.wm.open_mainfile(filepath=str(FILES / (name + ".blend")), load_ui=False)
        for image in bpy.data.images:
            if image.source == "FILE":
                path = ROOT / "Tools/Solace/Models/Meridian" / Path(image.filepath).name
                if not image.packed_file or image.packed_file.data != path.read_bytes():
                    raise ValueError(f"Rebuild {name} with the current atlas {path.name}")
        joined = join_scene(name)
        size = len(joined.data.loop_triangles)
        expected = json.loads(p.read_text())["triangles"]
        if size != expected:
            raise ValueError((p, size, expected))
        bpy.data.libraries.write(str(cache / (name + ".blend")), {joined}, compress=True)
        print("block", name, size, flush=True)


def populate(cache):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    scene = bpy.context.scene
    scene.name = "Port Meridian"
    scene["Coordinates"] = "X east, Y north, Z up. Placed instances mirror Y from the game."
    out = bpy.data.collections.new("Port Meridian • Streets")
    scene.collection.children.link(out)
    rest = parked()
    palette = {}
    images = {}
    total = 0
    for j, fp in enumerate(sorted(POSES.glob("*.json"))):
        data = json.loads(fp.read_text())
        name = data["label"]
        placements = data["actors"] or rest.pop(name)
        collection = bpy.data.collections.new(name)
        with bpy.data.libraries.load(str(cache / (name + ".blend")), link=False) as (source, dest):
            dest.objects = list(source.objects)
        for ob in dest.objects:
            if ob.type != "MESH":
                raise ValueError((name, ob.name))
            collection.objects.link(ob)
            if name == "Nimbus":
                ob.visible_shadow = False
                ob.visible_diffuse = False
                ob.visible_glossy = False
            for k, m in enumerate(ob.data.materials):
                key = re.sub(r"\.\d{3,}$", "", m.name)
                assert key in data["slots"], (key, name)
                if key not in palette:
                    palette[key] = m
                    for node in m.node_tree.nodes:
                        if node.type == "TEX_IMAGE":
                            tex = node.image
                            assert tex.packed_file, tex.name
                            basename = Path(tex.filepath).name
                            if basename in images:
                                node.image = images[basename]
                            else:
                                images[basename] = tex
                            if name == "Nimbus":
                                shader = m.node_tree.nodes.get("Principled BSDF")
                                m.node_tree.links.new(node.outputs[0], shader.inputs["Emission Color"])
                                shader.inputs["Emission Strength"].default_value = 1.6
                ob.data.materials[k] = palette[key]
        for i, (point, lumens, radius, color) in enumerate(data["lamps"]):
            fill = bpy.data.lights.new(f"{name} • Fill {i+1}", "POINT")
            # An editable Cycles approximation of the authored lamp positions.
            fill.color = color
            fill.energy = lumens * 0.57
            fill.shadow_soft_size = 0.265
            fill.use_custom_distance = True
            fill.cutoff_distance = radius
            bulb = bpy.data.objects.new(fill.name, fill)
            bulb.location = point
            collection.objects.link(bulb)
        for i, p in enumerate(placements):
            x, y, z = p[:3]
            yaw, scale = p[3:] if len(p) == 5 else (0, 1)
            root = bpy.data.objects.new(f"{name} • {i+1:02d}", None)
            root.instance_type = "COLLECTION"
            root.instance_collection = collection
            root.empty_display_size = 0.164
            root.location = x, -y, z
            root.rotation_euler.z = -radians(yaw)
            root.scale = scale, -scale, scale
            out.objects.link(root)
            total += 1
        if j % 30 == 0:
            print("district", j, name, len(dest.objects), total, flush=True)
    assert not rest, rest
    bpy.data.orphans_purge(do_recursive=True)
    print(
        "placement",
        total,
        "objects",
        len(bpy.data.objects),
        "files",
        len(images),
        "materials",
        len(palette),
        flush=True,
    )
    preview(palette)
    light(scene)
    views(scene)
    bpy.ops.wm.save_as_mainfile(filepath=str(DIRECTORY / "Meridian.blend"), compress=True)


if __name__ == "__main__":
    with TemporaryDirectory(prefix="Meridian-", dir=DIRECTORY) as work:
        components(Path(work))
        populate(Path(work))
