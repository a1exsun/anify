"""Cocos walk. Uneven leaf scars, recurved pinnae and tree wells on the eastern waterfront."""

from math import pi, sin, cos
from mathutils import Vector
from random import Random
from atelier import Block, finish
from florist import dye
from tower import DOWN as Z
from cove import TURQUOISE, CHALK
from halo import BRASS

# The gates, rescue ramp, gallery route and both service lanes stay open.
ORCHARD = [(58.12, 36.61), (65.32, 39.60), (65.17, 52.92), (77.87, 37.85), (77.36, 53.25), (87.45, 55.16)]
QUAY = (
    [(x, 79.15) for x in (103.31, 111.83, 120.5, 129.17, 137.97, 146.93)]
    + [(102.26, y) for y in (36.83, 45.75, 54.47)]
    + [(137.40, y) for y in (36.83, 47.31, 61.14, 68.54)]
)


def palms():
    b = Block("Cocos")
    rng = Random(1253)
    z = Vector((0, 0, 1))

    def stem(t):
        return Vector((0.95 * t * t, 0.131 * sin(4.13 * t), 5.86 * t))

    scars = dye(("60472f", "9a7454", "b59371", "dfb172", "b8885f"))
    verts, faces, cols = [], [], []
    rings = 24
    n = 10
    for i in range(rings + 1):
        f = i / rings
        size = 0.141 + 0.05 * f + 0.137 * (1 - f) ** 10 + 0.037 * cos(f * 4.0)
        for k, (delta, bulge, col) in enumerate(
            ((0, 0.004, 0), (0.111, 0.026, 4), (0.20, 0.024, 2), (0.815, 0, 1))
        ):
            for j in range(n):
                angle = j * 2 * pi / n
                t = (i + delta + 0.109 * cos(angle + 1.4 * i) + 0.036 * sin(angle * 3 + f * 7.0)) / rings
                r = size + bulge + 0.007 * sin(angle * 6)
                v = stem(t) + Vector((r * cos(angle), r * sin(angle), 0))
                verts.append(v)
                cols.append(scars[col])
                if i or k:
                    a = len(verts) - 1
                    c = a + 1 if j < n - 1 else a - (n - 1)
                    faces.append((a - n, c - n, c, a))
    b.mesh(verts, faces, finish("render"), "Leaf scars", True, cols)
    b.barrier((0.06, 0, 1.134), (0.459, 0.423, 2.33))
    base = stem(1.008)
    for j in range(12):
        a = j * 2.4
        b.ball(
            base + Vector((cos(a) * 0.214, sin(a) * 0.214, 0.16 - 0.037 * j)),
            (0.125, 0.131, 0.218),
            rng.choice(["a19c43", "d7bd57", "9a7b44"]),
            "Fruit",
            7,
            5,
        )

    vertices, faces, cols = [], [], []
    for j in range(15):
        # Golden angle spacing. New leaves stand taller at the heart.
        level = j / 14.0
        a = j * 2.39996
        x = Vector((cos(a), sin(a), 0))
        y = Vector((-sin(a), cos(a), 0))
        reach = 3.12 - level**3 * 2.41 + rng.uniform(-0.36, 0.21)
        sag = 1.637 - 2.66 * level
        rise = 1.21 + 1.05 * level
        start = base - z * (0.22 - 0.55 * level)

        def vein(t):
            return start + x * (reach * t) + z * (rise * sin(t * 2.175) - sag * t * t * 1.40)

        b.tube([vein(t * 0.1) for t in range(11)], 0.023, "88923b", "Midrib", 5)
        colors = dye(
            rng.choice(
                [("254236", "347653", "80aa62"), ("34583c", "689244", "b5c74c"), ("204c49", "3b8962", "a5c959")]
            )
        )
        for sign in (-1, 1):
            for i in range(16):
                t = 0.132 + 0.054 * i + rng.uniform(-0.011, 0.009)
                spread = rng.uniform(0.52, 0.87) * sin(pi * t) ** 0.62
                q = vein(t)
                tip = q + (y * sign * 0.817 + x * (0.42 + 0.14 * t) - z * (0.50 + 0.85 * t - level * 0.6)) * spread
                w = Vector((0, 0, 0.066)) + x * (0.106 - 0.051 * t)
                mid = 0.402 * q + 0.598 * tip + z * 0.173
                idx = len(vertices)
                vertices.extend((q, mid + w, tip, mid - w, mid + z * 0.049))
                cols.extend((colors[0], colors[2], colors[2], colors[1], colors[1]))
                for k in range(4):
                    tri = (idx + k, idx + (k + 1) % 4, idx + 4)
                    faces.extend((tri, tri[::-1]))
    b.mesh(vertices, faces, "ffffff", "Plumes", False, cols)
    poses = [
        (x, y, Z - 0.016 if (x, y) in ORCHARD else Z + 0.002, rng.randrange(0, 359), rng.uniform(0.83, 1.26))
        for x, y in ORCHARD + QUAY
    ]
    b.save(poses=poses, shadow=True)


def surround():
    b = Block("CocosSeat")
    b.spin(
        (0, 0, 0),
        [(0.34, 0), (0.804, 0), (0.872, 0.071), (0.872, 0.329), (0.86, 0.371), (0.577, 0.366), (0.34, 0.19)],
        CHALK,
        "Kerb",
        24,
    )
    b.disc((0, 0, 0.261), 0.601, 0.064, "584838", 20, name="Soil")
    b.disc((0, 0, 0.311), 0.881, 0.043, TURQUOISE, 24, name="Mosaic")
    b.disc((0, 0, 0.352), 0.582, 0.071, "72543a", 20, name="Mulch")
    for j in range(24):
        t = j * pi / 12
        b.box(
            (0.75 * cos(t), 0.75 * sin(t), 0.414),
            (0.395, 0.161, 0.08),
            finish("oak", "b57443"),
            0.013,
            "Seat",
            rot=(0, 0, 15 * j),
            segs=1,
        )
        b.disc((0.811 * cos(t), 0.811 * sin(t), 0.455), 0.015, 0.007, BRASS, 6, name="Fastener")
    for j in range(3):
        b.barrier((0, 0, 0.207), (1.712, 0.726, 0.445), (0, 60 * j, 0))
    b.save(poses=[(x, y, Z + 0.002) for x, y in QUAY])
