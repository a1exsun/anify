"""Bake two contact radii and soft sunlight onto a shared orthographic plate from the editable city in Blender."""

from pathlib import Path
from math import sin, cos, pi, radians
from mathutils import Vector
import json
import os
import sys
import bpy

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here))
sys.path.insert(0, str(here.parent))
from atelier import SOURCE, MANIFEST

# Ground surfaces and the atmospheric shell cannot be their own occluders.
EXCLUDED = {
    "SunsetCoach",
    "Stillwater",
    "Ocean",
    "Strand",
    "Koi",
    "Gliders",
    "LongHand",
    "ShortHand",
    "Green",
    "Pavement",
    "Causeway",
    "Cape",
    "Nimbus",
    "Ridge",
    "Basin",
    "Stairwell",
    "Flight",
    "Landing",
}
BASE = -35.64
WIDTH = 172
CENTER = 65


def install(scene):
    for path in sorted(MANIFEST.glob("*.json")):
        record = json.loads(path.read_text())
        name = record["label"]
        if name in EXCLUDED or not record["actors"]:
            continue
        with bpy.data.libraries.load(str(SOURCE / (name + ".blend"))) as (src, dst):
            dst.objects = src.objects
        points, faces = [], []
        for ob in dst.objects:
            if not ob or ob.type != "MESH":
                continue
            # Blender appends .001 etc. when more than one file owns the same material.
            if ob.data.materials[0].name.partition(".")[0].endswith(("Pane", "Pool", "Jet", "Sky")):
                continue
            n = len(points)
            transform = ob.matrix_basis
            points.extend(transform @ v.co for v in ob.data.vertices)
            faces.extend(tuple(n + i for i in f.vertices) for f in ob.data.polygons)
        # Only the collapsed geometry is needed. Keeping every unlinked source mesh,
        # texture and node tree alive makes later library loads progressively slower.
        bpy.data.batch_remove([ob for ob in dst.objects if ob])
        bpy.data.orphans_purge(do_recursive=True)
        if not faces:
            continue
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(points, [], faces)
        mesh.update()
        for position in record["actors"]:
            obj = bpy.data.objects.new(name, mesh)
            obj.location = position[:3]
            if len(position) == 5:
                obj.rotation_euler.z = radians(position[3])
                obj.scale = (position[4],) * 3
            obj.visible_camera = False
            scene.collection.objects.link(obj)
        print(name, len(faces), flush=True)


def mask():
    mat = bpy.data.materials.new("Hemisphere")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    emission = nodes.new("ShaderNodeEmission")
    mix = nodes.new("ShaderNodeMixRGB")
    mix.inputs[0].default_value = 0.36
    for j, r in enumerate((0.76, 5.47)):
        ao = nodes.new("ShaderNodeAmbientOcclusion")
        ao.inputs["Distance"].default_value = r
        ao.samples = 1
        links.new(ao.outputs["AO"], mix.inputs[j + 1])
    emission.inputs["Color"].default_value = (1, 0, 0, 1)
    links.new(mix.outputs[0], emission.inputs["Strength"])
    diffuse = nodes.new("ShaderNodeBsdfDiffuse")
    diffuse.inputs[0].default_value = (0, 1, 0, 1)
    combine = nodes.new("ShaderNodeAddShader")
    links.new(diffuse.outputs[0], combine.inputs[0])
    links.new(emission.outputs[0], combine.inputs[1])
    links.new(combine.outputs[0], nodes.get("Material Output").inputs[0])
    return mat


def render():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    install(scene)
    # Orthographic world-XY lookup. Cut out Shell Beach so umbrellas, boardwalk
    # piles and footprints land on the actual gradient instead of a flat plane.
    from cove import WEST, EAST, level

    receiver = bpy.data.meshes.new("Receiver")
    verts, faces = [], []

    def span(x0, y0, x1, y1, ramp=False):
        k = len(verts)
        for x, y in [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]:
            verts.append((x, y, BASE + 0.028 + (level(y) if ramp else 0)))
        faces.append((k, k + 1, k + 2, k + 3))

    span(-32, -90, 160, 57)
    span(-32, 57, WEST, 90)
    span(EAST, 57, 160, 90)
    span(WEST, 57, EAST, 90, True)
    receiver.from_pydata(verts, [], faces)
    receiver.update()
    floor = bpy.data.objects.new("Receiver", receiver)
    scene.collection.objects.link(floor)
    floor.visible_shadow = False
    floor.visible_diffuse = False
    floor.data.materials.append(mask())
    # Same orientation as the original apartment Day actor and the Nimbus sun disk.
    pitch, yaw = map(radians, (-23, -17))
    direction = Vector((cos(pitch) * cos(yaw), cos(pitch) * sin(yaw), sin(pitch)))
    bpy.ops.object.light_add(type="SUN", location=(0, 0, BASE + 50))
    sun = bpy.context.object
    sun.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    sun.data.energy = 0.946 * pi / -sin(pitch)
    sun.data.angle = radians(1.79)
    bpy.ops.object.camera_add(location=(CENTER, 0, BASE + 6))
    scene.camera = bpy.context.object
    scene.camera.data.type = "ORTHO"
    scene.camera.data.ortho_scale = WIDTH
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.max_bounces = 0
    scene.cycles.samples = int(os.getenv("RAYS", "48"))
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.025
    scene.cycles.use_denoising = True
    scene.render.resolution_percentage = 100
    scene.render.resolution_x = scene.render.resolution_y = int(os.getenv("MASK_WIDTH", "2048"))
    scene.view_settings.view_transform = "Raw"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_depth = "8"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.filter_size = 1.28
    scene.render.dither_intensity = 0
    scene.render.filepath = str(SOURCE.parent / "Contact.png")
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    render()
