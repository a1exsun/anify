"""Blender offline pass. Splat the static colours and actual light housings at street scale."""

from pathlib import Path
import sys
import json
import bpy
import numpy as np

here = Path(__file__).resolve().parent
root = here.parents[2]
sys.path.insert(0, str(here))
from strata import HEIGHT, SIZE, ORIGIN, PITCH

rng = np.random.default_rng(711)
shape = (len(HEIGHT), SIZE, SIZE)
# Sum coverage separately from energy. Thin brass or painted strips must not mask a lamp.
field = np.zeros((np.prod(shape), 6), np.float32)


def read(items, key, count, dtype=np.float32):
    data = np.empty((len(items), count), dtype)
    items.foreach_get(key, data.ravel())
    return data


def cloud(mesh):
    tri = mesh.loop_triangles
    ids = read(tri, "material_index", 1, np.int32).ravel()
    names = [m.name for m in mesh.materials]
    valid = np.array([s.endswith(("Metal", "Matte", "Glow")) for s in names])[ids]
    corners = read(tri, "loops", 3, np.int32)[valid]
    vi = read(tri, "vertices", 3, np.int32)[valid]
    pts = read(mesh.vertices, "co", 3)[vi]
    pigment = read(mesh.color_attributes["Pigment"].data, "color", 4)[corners, :3].mean(axis=1)
    uv = read(mesh.uv_layers.active.data, "uv", 2)[corners].mean(axis=1)
    tex = np.array([s == "MI_CrownMatte" for s in names])[ids[valid]]
    lit = tex & (uv[:, 1] > 0.5) & (uv[:, 0] < 0.5)
    lamps = np.array([s.endswith("Glow") for s in names])[ids[valid]]
    area = 0.5 * np.linalg.norm(np.cross(pts[:, 1] - pts[:, 0], pts[:, 2] - pts[:, 0]), axis=1)
    # Fixed areal density even on long walls. Retain tiny luminous surfaces.
    counts = np.minimum(200000, (area * 95 + rng.random(len(area))).astype(int) + lamps)
    pick = np.repeat(np.arange(len(area)), counts)
    u, v = rng.random((2, len(pick), 1), dtype=np.float32)
    s = np.sqrt(u)
    t = pts[pick]
    p = t[:, 0] * (1 - s) + s * (t[:, 1] * (1 - v) + t[:, 2] * v)
    weight = np.minimum(1.0, area[pick] * 95 / counts[pick])
    return p, np.column_stack((pigment[pick], lamps[pick], lit[pick], np.ones(len(p)))) * weight[:, None]


def bake():
    for i, path in enumerate(sorted((root / "Intermediate/Solace/harbour").glob("*.json"))):
        record = json.loads(path.read_text())
        key = record["label"]
        if not record["actors"] or key in {
            "Nimbus",
            "Ocean",
            "Ridge",
            "SunsetCoach",
            "Cape",
            "Pavement",
            "Green",
            "Causeway",
            "Stairwell",
            "Flight",
            "Landing",
            "Strand",
            "Koi",
            "Gliders",
            "WindStrips",
        }:
            continue
        group = bpy.data.collections[key]
        for ob in group.objects:
            if ob.type != "MESH":
                continue
            p, colour = cloud(ob.data)
            for pose in record["actors"]:
                x, y, z = pose[:3]
                angle, size = pose[3:] or (0.0, 1.0)
                a = np.radians(angle)
                c, s = np.cos(a) * size, np.sin(a) * size
                px = np.floor((p[:, 0] * c - p[:, 1] * s + x - ORIGIN[0]) / PITCH).astype(int)
                py = np.floor((p[:, 0] * s + p[:, 1] * c + y - ORIGIN[1]) / PITCH).astype(int)
                h = p[:, 2] * size + z + 35.64
                inside = (px >= 0) & (py >= 0) & (px < SIZE) & (py < SIZE) & (h > 0.169) & (h < 61.0)
                k = np.searchsorted((HEIGHT[1:] + HEIGHT[:-1]) * 0.5, h[inside])
                idx = (k * SIZE + py[inside]) * SIZE + px[inside]
                np.add.at(field, idx, colour[inside])
        if i % 50 == 0:
            print(i, key, flush=True)
    target = root / "Intermediate/Solace/district.npy"
    np.save(target, field.reshape((*shape, 6)))
    print("grid", target, field.sum(axis=0), flush=True)


if __name__ == "__main__":
    bake()
