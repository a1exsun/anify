"""Bake three orthographic elevations from the real editable buildings for the canal.

Run after the fish hall, the bridge and the tea pavilion have been built. These
views are a depth approximation, not dynamic reflections of actors or the sky.
"""

from math import radians
from mathutils import Vector, Matrix
from pathlib import Path
import json
import sys
import bpy
import numpy as np

here = Path(__file__).resolve().parent
sys.path[:0] = [str(here), str(here.parent)]
from atelier import SOURCE, ART, MANIFEST
from koi import WATER, POOL_Y
from fair import BASE


def capture(names, direction, width, center_z, size):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.world = bpy.data.worlds.new("Window")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.54, 0.74, 0.86, 1)
    bg.inputs[1].default_value = 0.77
    for name in names:
        with bpy.data.libraries.load(str(SOURCE / (name + ".blend"))) as (src, dst):
            dst.objects = src.objects
        actors = json.loads((MANIFEST / (name + ".json")).read_text())["actors"]
        for src in dst.objects:
            if src.type != "MESH" or src.data.materials[0].name.endswith(("Pane", "Pool", "Ripple")):
                continue
            for pose in actors:
                obj = src.copy()
                transform = Matrix.Translation(pose[:3])
                if len(pose) > 3:
                    transform = transform @ Matrix.Rotation(radians(pose[3]), 4, "Z") @ Matrix.Scale(pose[4], 4)
                obj.matrix_world = transform @ src.matrix_basis
                scene.collection.objects.link(obj)
    center = Vector((BASE[0], POOL_Y, BASE[2] + center_z))
    d = Vector((*direction, 0))
    bpy.ops.object.camera_add(location=center - d * 38)
    scene.camera = bpy.context.object
    scene.camera.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    scene.camera.data.type = "ORTHO"
    scene.camera.data.ortho_scale = width
    bpy.ops.object.light_add(type="SUN", rotation=(radians(42), radians(-22), radians(39)))
    bpy.context.object.data.energy = 2.1
    bpy.context.object.data.angle = 0.093
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 5
    scene.cycles.max_bounces = 1
    scene.cycles.use_denoising = False
    scene.render.use_persistent_data = False
    scene.render.resolution_percentage = 100
    w, h = size
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.filepath = str(SOURCE.parent / "bank.exr")
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(scene.render.filepath, check_existing=False)
    buf = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(buf)
    return buf.reshape(h, w, 4).copy()


def bake():
    result = np.ones((1024, 1024, 4), np.float32)
    result[:, :, :3] = (0.416, 0.57, 0.662)
    result[704:, :, :] = capture(
        ("LotusHouse", "LotusSigns", "CeladonRoof", "TeaBar", "TeaCakes", "TeaTable", "TeaScreen"),
        (0, -1),
        32,
        5,
        (1024, 320),
    )
    result[384:704, :, :] = capture(
        ("FishHall", "FishGate", "Bunting", *("Canvas" + str(i) for i in range(6))), (0, 1), 32, 5, (1024, 320)
    )
    result[128:384, :512, :] = capture(("MoonBridge",), (1, 0), 12, 3, (512, 256))
    result[128:384, 512:, :] = result[128:384, :512, :]
    image = bpy.data.images.new("Shoreline", width=1024, height=1024, float_buffer=True, alpha=False)
    image.pixels.foreach_set(result.ravel())
    scene = bpy.context.scene
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.color_depth = "8"
    scene.render.dither_intensity = 0
    image.save_render(str(ART / "T_SolaceShoreline.png"), scene=scene)


bake()
