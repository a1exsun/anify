"""Cut ice, cedar trays, and three kinds of fish. Local head axis +X."""

from math import pi, cos, sin
from random import Random
from mathutils import Vector
from atelier import Block, finish, metal, tint, WHITE, GOLD
from tower import BRASS, STEEL, SABLE
from fair import BLUE, BONE, IRON, JADE, CORAL, BOARDS, TRIM
from kiosk import OFFSETS, TOP, placement, CUT
from produce import trug
from florist import Bouquet, dye

BREAM = ("9a2e3e", "f27560", "ffd8b2", "af383c")
MACKEREL = ("18445e", "568f95", "c9e9d8", "294857")
SMELT = ("537483", "9db5ba", "fbffdb", "447e8f")


def swimmer(g, b, p, long, angle, palette):
    top, mid, belly, fin = dye(palette)
    a = Vector((cos(angle), sin(angle), 0))
    q = Vector((-sin(angle), cos(angle), 0))
    up = Vector((0, 0, 1))

    def local(x, y, z):
        return Vector(p) + (x * a + y * q + z * up) * long

    cross = 0.178 if palette == BREAM else 0.108
    thick = 0.078 if palette == BREAM else 0.067
    section = [
        (-0.335, 0.17),
        (-0.209, 0.502),
        (-0.014, 0.886),
        (0.139, 1),
        (0.301, 0.802),
        (0.412, 0.587),
        (0.491, 0.213),
        (0.504, 0.072),
    ]
    n = 10
    pts = []
    c = []
    for x, r in section:
        for j in range(n):
            t = pi * 2 * j / n
            pts.append(local(x, r * cross * cos(t), r * thick * sin(t)))
            c.append(mid.lerp(top if cos(t) > 0 else belly, abs(cos(t)) ** 0.586))
    quads = [
        (j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i)
        for j in range(len(section) - 1)
        for i in range(n)
    ]
    g.points(pts, c, quads + [tuple(reversed(range(n))), tuple(range(len(pts) - n, len(pts)))])
    for s in (-1, 1):
        # Split fork, dorsal and pelvic fins.
        g.points(
            (
                local(-0.277, 0, 0),
                local(-0.521, s * 0.123, 0),
                local(-0.466, s * 0.023, 0),
                local(-0.448, 0, 0.006),
            ),
            (mid, fin, fin, fin),
            ((0, 1, 2, 3),),
            True,
        )
        g.points(
            (
                local(0.252, s * cross * 0.862, 0),
                local(-0.061, s * cross * 0.702, 0),
                local(-0.04, s * cross * 1.35, 0.021),
            ),
            (fin, mid, fin),
            ((0, 1, 2),),
            True,
        )
    g.points(
        (
            local(0.271, 0, 0.065),
            local(0.083, -0.031, 0.083),
            local(0.038, -0.063, 0.09),
            local(0.198, -0.065, 0.058),
        ),
        (mid, fin, fin, mid),
        ((0, 1, 2, 3),),
        True,
    )
    if palette == MACKEREL:
        for k in range(6):
            x = -0.133 + k * 0.064
            g.points(
                [local(x + 0.032, 0.09, 0.023), local(x - 0.012, 0.047, 0.072), local(x + 0.021, 0.067, 0.07)],
                [top] * 3,
                [(0, 1, 2)],
                True,
            )
    loc = local(0.364, 0.018, 0.041)
    b.disc(loc, 0.031 * long, 0.009, BRASS, 8, name="Limbar ring")
    b.disc(loc + up * 0.006, 0.0215 * long, 0.006, "1b2637", 8, name="Eye")


def catch():
    b = Block("Shoal")
    r = Random(34)
    g = Bouquet(r)
    for j, y in enumerate(OFFSETS):
        trug(b, -0.451, y, TOP, 0.814, 1.567, 0.138)
        b.box((-0.451, y, TOP + 0.07), (0.766, 1.507, 0.074), finish("terrazzo", "a2dae7"), 0.013, "Chilled slab")
        for l in range(6):
            for m in range(12):
                b.box(
                    (-0.451 + 0.117 * (l - 2.5), y + (m - 5.5) * 0.12, TOP + 0.101),
                    (0.126, 0.127, 0.061),
                    r.choice(("cff2f4", "f9fbf2", "87cddd", "a1dde2")),
                    name="Ice",
                    rot=(r.uniform(-8, 8), r.uniform(-15, 15), r.uniform(0, 90)),
                )
        count = [6, 9, 10][j]
        for line in range(1 if j < 2 else 2):
            for i in range(count):
                l = [0.546, 0.601, 0.333][j] * r.uniform(0.957, 1.054)
                x = -0.452 + (line - 0.5) * 0.359 if j == 2 else -0.452
                swimmer(
                    g,
                    b,
                    (x + r.uniform(-0.011, 0.011), y + 1.429 * ((i + 0.5) / count - 0.5), TOP + 0.112 + l * 0.065),
                    l,
                    r.uniform(0.09, 0.157) if j < 2 else r.uniform(-0.08, 0.118),
                    (BREAM, MACKEREL, SMELT)[j],
                )
        b.box((-2.512, y, 0.932), (0.614, 1.447, 0.089), STEEL, 0.018, "Board")
        b.box((-2.512, y, 1.005), (0.553, 1.281, 0.067), CUT, 0.013, "End grain")
        for s in (-1, 1):
            b.rod((-2.828, y + s * 0.74, 1.177), (-2.561, y + s * 0.74, 1.177), 0.029, STEEL, "Standpipe")
            b.tube(
                [
                    (-2.561, y + s * 0.74, 1.177),
                    (-2.476, y + s * 0.74, 1.177),
                    (-2.416, y + s * 0.74, 1.125),
                    (-2.416, y + s * 0.74, 1.081),
                ],
                0.018,
                STEEL,
                "Spout",
            )
    g.send(b, "Sea bream • blue mackerel • smelt")
    b.save(poses=[placement(2)])
