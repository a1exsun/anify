"""Batch the visible scatter around existing streetlights. No new light actors."""

import bpy
import sys
import json
from mathutils import Vector, Matrix
from math import radians
from pathlib import Path

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent))
import lib


def fixtures():
    for group in ("ArcLight", "SeafrontLamp", "Bunting", "Streamers", "Portico"):
        src = Path(lib.ROOT) / "Saved/Solace/Studio" / (group + ".blend")
        with bpy.data.libraries.load(str(src)) as (inventory, out):
            out.objects = inventory.objects
        points = []
        for ob in out.objects:
            if ob.type != "MESH" or not ob.data.materials[0].name.split(".")[0].endswith("Glow"):
                continue
            center = ob.matrix_basis @ (sum((Vector(v) for v in ob.bound_box), Vector()) / 8)
            points.append(center)
        data = json.loads((Path(lib.OUT) / "harbour" / (group + ".json")).read_text())
        print(group, len(points), len(data["actors"]))
        for pose in data["actors"]:
            rot, s = pose[3:] or (0, 1)
            for p in points:
                yield Vector(pose[:3]) + Matrix.Rotation(radians(rot), 3, "Z") @ (s * p)
        bpy.data.batch_remove(out.objects)
        bpy.data.orphans_purge(do_recursive=True)


def main():
    lib.reset()
    points = list(fixtures())
    # The UV indexes a metre-wide radius from the centre of the XY plane.
    mesh = bpy.data.meshes.new("Mist")
    tile = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    mesh.from_pydata(
        [p + Vector((x, y, 0)) for p in points for x, y in tile],
        [],
        [tuple(range(i, i + 4)) for i in range(0, 4 * len(points), 4)],
    )
    mesh.materials.append(bpy.data.materials.new("MI_MeridianMist"))
    uv = mesh.uv_layers.new(name="UVMap")
    for i, loop in enumerate(mesh.loops):
        x, y = tile[loop.vertex_index % 4]
        uv.data[i].uv = ((1 + x) * 0.5, (1 - y) * 0.5)
    ob = bpy.data.objects.new("Mist", mesh)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    lib.write_fbx(ob, "SM_SolaceMist")


if __name__ == "__main__":
    main()
