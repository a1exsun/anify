"""Bent plane trees and flowering cherries. Vertex pigments, no transparency or leaf cards."""

from math import pi, sin, cos
from random import Random
from functools import lru_cache
import bmesh
from mathutils import Vector
from atelier import Block, tint, finish, metal, TEAL, INK, WHITE
from tower import DOWN as Z, BRASS
from street import CENTRE as Y

CHERRY = ("77444d", "985955", "be6877", "f69798", "ffb9b3", "ffdcce", "fff0de")
PLANE = ("4a4932", "694d39", "2c644c", "5d914d", "99be58", "c4d667", "d9e798")


@lru_cache(None)
def topo(detail):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1)
    bm.verts.index_update()
    points = [v.co.copy() for v in bm.verts]
    triangles = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return points, triangles


def mix(a, b, t):
    return a.lerp(b, min(1, max(0, t)))


def branch(b, rng, palette, path, radii, n=7):
    vecs = list(map(Vector, path))
    verts, faces, colors = [], [], []
    for k, (p, r) in enumerate(zip(vecs, radii)):
        axis = (vecs[min(k + 1, len(vecs) - 1)] - vecs[max(0, k - 1)]).normalized()
        if k == 0:
            u = axis.orthogonal().normalized()
        v = axis.cross(u).normalized()
        u = v.cross(axis)
        for j in range(n):
            a = j * 2 * pi / n
            verts.append(p + (u * cos(a) + v * sin(a)) * r * rng.uniform(0.93, 1.085))
            colors.append(mix(palette[0], palette[1], rng.random()))
            if k:
                i = (k - 1) * n + j
                m = (k - 1) * n + (j + 1) % n
                faces.append((i, m, m + n, i + n))
    faces.extend([tuple(reversed(range(n))), tuple(range(len(verts) - n, len(verts)))])
    b.mesh(verts, faces, finish("oak"), "Bough", True, colors)


def cloud(b, rng, centre, size, palette, detail=2, tufts=20):
    verts, faces, colors = [], [], []
    points, triangles = topo(detail)
    shift = rng.uniform(-0.53, 0.57)
    centre = Vector(centre)

    def splat(origin, axes, detail, irregularity):
        offset = len(verts)
        coords, tris = topo(detail)
        for u in coords:
            p = origin + Vector([x * y for x, y in zip(axes, u)]) * rng.uniform(1 - irregularity, 1 + irregularity)
            f = 1.42 + 1.42 * (p.z - centre.z) / size[2] + shift + 0.24 * u.z + rng.uniform(-0.21, 0.22)
            f = max(0.001, min(3.99, f))
            color = mix(palette[2 + int(f)], palette[3 + int(f)], f % 1)
            verts.append(p)
            colors.append(color)
        faces.extend(tuple(offset + i for i in t) for t in tris)

    splat(centre, size, detail, 0.139)
    for j in range(tufts):
        a = j * 2.399965
        z = rng.uniform(-0.862, 0.962)
        r = (1 - z * z) ** 0.5
        pos = centre + Vector((cos(a) * r * size[0], sin(a) * r * size[1], z * size[2])) * 0.906
        width = rng.uniform(0.181, 0.383)
        splat(pos, (size[0] * width, size[1] * width, size[2] * width * 0.95), 1, 0.184)
    b.mesh(verts, faces, WHITE, "Crown", True, colors)
    # Pointed leaves on the silhouette. Colour changes from vein to tip.
    verts, faces, colors = [], [], []
    for j in range(int(tufts * 2.5)):
        a = rng.uniform(-pi, pi)
        z = rng.uniform(-0.94, 0.84)
        r = (1 - z * z) ** 0.5
        root = centre + Vector((cos(a) * r * size[0], sin(a) * r * size[1], z * size[2])) * 0.994
        side = Vector((-sin(a), cos(a), 0))
        for turn in (-0.56, 0.56):
            vein = (
                Vector((cos(a + turn), sin(a + turn), rng.uniform(-0.87, 0.057)))
                * rng.uniform(0.13, 0.234)
                * size[0]
            )
            across = side * vein.length * 0.286
            i = len(verts)
            verts.extend([root, root + 0.49 * vein + across, root + vein, root + 0.49 * vein - across])
            faces.extend([(i, i + 1, i + 2, i + 3), (i + 3, i + 2, i + 1, i)])
            row = 2 if z < -0.34 else 3
            colors.extend([palette[row], palette[row + 1], palette[row + 2], palette[row + 1]])
    if verts:
        b.mesh(verts, faces, WHITE, "Leaf sprays", False, colors)


def avenue(name, seed, pigment, poses):
    b = Block(name)
    rng = Random(seed)
    palette = [Vector(tint(c)) for c in pigment]
    b.barrier((0, 0, 1.298), (0.561, 0.566, 2.637))
    branch(
        b,
        rng,
        palette,
        [
            (0, 0, -0.09),
            (0, 0, 0.148),
            (-0.053, 0.093, 1.176),
            (0.06, 0.041, 2.173),
            (0.104, 0.05, 2.709),
            (-0.12, 0.069, 3.218),
            (-0.13, -0.103, 4.624),
            (0.081, -0.329, 5.684),
        ],
        [0.497, 0.385, 0.249, 0.242, 0.235, 0.193, 0.137, 0.073],
        12,
    )
    for i in range(6):
        a = i * pi / 3
        branch(
            b,
            rng,
            palette,
            [
                (0, 0, 0.492),
                (0.29 * cos(a), 0.29 * sin(a), 0.13),
                (0.642 * cos(a + 0.242), 0.642 * sin(a + 0.242), -0.02),
            ],
            [0.166, 0.137, 0.047],
            6,
        )
    for i in range(9):
        a = i * 2.402
        d = rng.uniform(1.627, 2.358) if i < 6 else rng.uniform(1.039, 1.63)
        level = 2.295 + i * 0.238
        h = level + rng.uniform(1.501, 2.198)
        end = Vector((d * cos(a), d * sin(a), h))
        yoke = Vector((0.532 * d * cos(a - 0.23), 0.532 * d * sin(a - 0.23), level + 0.639))
        split = yoke.lerp(end, 0.639) + Vector((0.162, -0.122, 0.024))
        branch(b, rng, palette, [(0.017, 0.035, level), yoke, split, end], [0.136, 0.114, 0.08, 0.029])
        for j in (-1, 1):
            t = a + 0.48 * j
            branch(
                b,
                rng,
                palette,
                [yoke, (0.7 * d * cos(t), 0.7 * d * sin(t), h - 0.747), (d * cos(t), d * sin(t), h + 0.028)],
                [0.067, 0.048, 0.019],
                5,
            )
        cloud(b, rng, end, (1.295, 1.352, 1.087), palette, 2, 12)
    cloud(b, rng, (0, 0, 5.906), (2.095, 1.996, 1.418), palette, 2, 18)
    b.save(poses=poses)


def plane():
    avenue(
        "Plane",
        159,
        PLANE,
        [
            (39.193, Y - 9, Z, 137, 0.902),
            (39.193, Y + 15, Z, 8, 0.956),
            (53.46, Y - 15.043, Z, 39, 1.083),
            (53.46, Y + 7.621, Z, 177, 0.963),
            (63.224, Y - 10.025, Z, 9, 1.282),
            (64.569, Y + 13.58, Z, 67, 0.93),
            (79.779, Y - 13.87, Z, 178, 1.117),
            (82.23, Y + 9.927, Z, 232, 1.222),
        ],
    )


def cherry():
    avenue(
        "Cherry",
        245,
        CHERRY,
        [
            (39.193, Y + 8.241, Z, -34, 0.873),
            (39.193, Y - 15.559, Z, 87, 0.993),
            (53.46, Y - 7.2, Z, 147, 0.946),
            (53.46, Y + 14.31, Z, 44, 1.039),
            (61.83, Y + 7.23, Z, 9, 1.062),
            (65.39, Y - 14.71, Z, 73, 1.083),
            (80.418, Y - 7.13, Z, 73, 1.038),
            (78.404, Y + 14.69, Z, 81, 1.238),
        ],
    )
