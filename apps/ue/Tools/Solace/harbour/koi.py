"""An articulated school of ornamental carp. UV stores fish number and local body coordinates."""

from math import pi, cos, sin
from random import Random
from atelier import Block, finish, tint
from fair import BASE
from florist import Bouquet
from mathutils import Vector

# Each ellipse is independent. Parameters here and in swim.py use metres.
POOL_Y = -68.84
WATER = 0.486
KOHAKU = ("fffbdd", "fd4b22", "ce2214")
SHOWA = ("212a34", "fffddd", "e94417")
YAMABUKI = ("ffe268", "ffa83d", "ef8515")
TANCHO = ("fffcec", "ffffed", "e24024")
ASAGI = ("38486c", "bccbe2", "df7c47")


def carp(b, rng, index, length, skin):
    g = Bouquet(rng)
    first, second, spot = map(tint, skin)
    n = 12
    pts = []
    colours = []
    # Pointing towards the positive x-axis. The first station is the peduncle.
    levels = [
        (-0.348, 0.021, 0.043),
        (-0.233, 0.049, 0.079),
        (-0.115, 0.079, 0.103),
        (-0.012, 0.097, 0.127),
        (0.118, 0.108, 0.138),
        (0.204, 0.102, 0.131),
        (0.27, 0.09, 0.114),
        (0.37, 0.066, 0.085),
        (0.42, 0.03, 0.036),
    ]
    for i, (x, w, h) in enumerate(levels):
        for j in range(n):
            q = j * 2 * pi / n
            pts.append(Vector((x, w * cos(q), h * sin(q))))
            pigment = first if (i + index) % 5 in (1, 2, 3) else second
            if i in (6, 7) and 0 < j < 6 or skin != TANCHO and 0 < j < 5 and (i + index) % 4 == 0:
                pigment = spot
            if sin(q) < -0.1:
                pigment = tint("eabf96")
            colours.append(tuple(v * rng.uniform(0.905, 1.0) for v in pigment))
    faces = [
        (j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i)
        for j in range(len(levels) - 1)
        for i in range(n)
    ]
    g.points(pts, colours, faces + [tuple(reversed(range(n))), tuple(range(len(pts) - n, len(pts)))])
    for s in (-1, 1):
        g.points(
            [(-0.313, 0, 0), (-0.492, 0.017 * s, 0.169 * s), (-0.439, 0, 0.008 * s), (-0.43, 0.011, 0)],
            (second, first, second, second),
            ((0, 1, 2, 3),),
            True,
        )
        g.points(
            [
                (0.177, 0.092 * s, 0.021),
                (0.071, 0.211 * s, -0.014),
                (-0.028, 0.196 * s, -0.018),
                (0.057, 0.064 * s, 0.009),
            ],
            (spot, first, first, spot),
            ((0, 1, 2, 3),),
            True,
        )
        g.points(
            [
                (-0.066, 0.061 * s, 0),
                (-0.195, 0.135 * s, -0.031),
                (-0.227, 0.09 * s, -0.025),
                (-0.127, 0.051 * s, 0),
            ],
            (spot, first, first, spot),
            ((0, 1, 2, 3),),
            True,
        )
        # Small faceted eyes with a pale outer rim.
        eye = Vector((0.302, 0.068 * s, 0.055))
        tangent = Vector((0, -0.65 * s, 0.73))
        for k, c in enumerate((tint("ffe78a"), tint("14263c"))):
            r = 0.029 - 0.009 * k
            point = eye + Vector((0, 0.007 * k * s, 0.009 * k))
            g.points(
                [point + Vector((r * cos(a), 0, 0)) + tangent * r * sin(a) for a in [i * pi / 4 for i in range(8)]],
                [c] * 8,
                [tuple(range(8))],
                True,
            )
    g.points([(-0.19, 0, 0.071), (-0.018, 0, 0.189), (0.111, 0, 0.122)], (second, spot, second), ((0, 1, 2),), True)
    a = index * 2.4
    cx, cy = cos(a) * 2.53, sin(a) * 1.708
    vectors = [Vector(p) * length for p in g.verts]
    ob = b.mesh(
        [(cx + p.x, cy + p.y, 0.297 + p.z) for p in vectors],
        g.faces,
        finish("plain", "ffffff", "Carp"),
        "Koi %d" % index,
        True,
        g.colors,
    )
    for loop in ob.data.loops:
        p = vectors[loop.vertex_index]
        ob.data.uv_layers.active.data[loop.index].uv = (index + 0.5 + p.x, 0.5 - p.y)


def school():
    b = Block("Koi")
    rng = Random(2314)
    for i, skin in enumerate([KOHAKU, SHOWA, YAMABUKI, TANCHO, ASAGI, KOHAKU, YAMABUKI, KOHAKU]):
        carp(b, rng, i, rng.uniform(0.429, 0.779), skin)
    b.save(poses=[(BASE[0] + s * r, POOL_Y, BASE[2]) for s in (-1, 1) for r in (4.14, 10.71)], ambient=False)
