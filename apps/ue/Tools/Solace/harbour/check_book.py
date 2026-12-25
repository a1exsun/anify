"""Check the saved city against the editable city manifests in a fresh Blender process."""

from collections import defaultdict
from itertools import chain
from math import radians
from pathlib import Path
import json
import sys

import bpy
from mathutils import Matrix

sys.path.insert(0, str(Path(__file__).resolve().parent))
from city_book import POSES, ROOT, parked


def check_book():
    scene = bpy.context.scene
    assert not bpy.data.libraries, "Linked assets would be missing outside this project"
    images = set()
    for image in bpy.data.images:
        if image.source != "FILE":
            continue
        filename = Path(image.filepath).name
        assert image.packed_file, filename
        original = ROOT / "Tools/Solace/Models/Meridian" / filename
        assert image.packed_file.data == original.read_bytes(), filename
        images.add(filename)

    instances = defaultdict(list)
    for obj in scene.objects:
        if obj.instance_type == "COLLECTION":
            instances[obj.instance_collection.name].append(obj)

    poses = parked()
    charts = set()
    triangles = placed = 0
    for file in sorted(POSES.glob("*.json")):
        spec = json.loads(file.read_text())
        key = file.stem
        assert spec["label"] == key
        charts.update(spec["charts"])
        meshes = [o.data for o in bpy.data.collections[key].objects if o.type == "MESH"]
        assert meshes and all(m.color_attributes.get("Pigment") and m.uv_layers for m in meshes), key
        count = sum(len(m.loop_triangles) for m in meshes)
        assert count == spec["triangles"], (key, count, spec["triangles"])
        slots = {m.name for m in chain.from_iterable(mesh.materials for mesh in meshes)}
        assert slots == set(spec["slots"]), (key, slots, spec["slots"])
        triangles += count
        expected = spec["actors"] or poses.pop(key)
        objects = {o.name: o for o in instances.pop(key)}
        assert len(objects) == len(expected), key
        for i, (x, y, z, *extra) in enumerate(expected, 1):
            yaw, scale = extra or (0, 1)
            transform = (
                Matrix.Translation((x, -y, z))
                @ Matrix.Rotation(-radians(yaw), 4, "Z")
                @ Matrix.Diagonal((scale, -scale, scale, 1))
            )
            obj = objects[f"{key} • {i:02d}"]
            delta = obj.matrix_world - transform
            assert max(abs(n) for row in delta for n in row) < 0.0001, obj.name
            placed += 1
    assert not instances and not poses, (instances.keys(), poses.keys())
    expected_files = {f"T_Solace{chart}.png" for chart in charts}
    assert expected_files == images, expected_files ^ images
    markers = scene.timeline_markers
    assert len(markers) == len(bpy.data.cameras) > 0
    assert all(m.camera and m.camera.data.clip_end > 800 for m in markers)
    print(f"Verified {placed} instances, {triangles} source triangles, {len(images)} charts, {len(markers)} cameras")


if __name__ == "__main__":
    check_book()
