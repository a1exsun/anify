"""Egret on foot. Segmented tulip fields and the island ferry approach."""

from math import sin, cos, pi
from mathutils import Vector
from random import Random
from atelier import Block, finish, tint
from egret import X, FLOOR, BASE, ROAD, VEIN
from swift import SLIP, WOOD, HULL, SEA, WHITE, MINT, IVORY
from tower import LAMP, BRASS
from molen import RED, DARK, THATCH
from florist import Bouquet, dye, SAGE, MYRTLE, BOX
from grove import cloud

TULIPS = [
    ("883022", "eb3b21", "ff7556"),
    ("b16e1a", "ffc41f", "fff697"),
    ("851f3e", "da3175", "ff91a2"),
    ("50275e", "ad5fcd", "ffbcd3"),
    ("c74b2e", "f99b2d", "fff1bc"),
    ("a46454", "f7d5ae", "ffffff"),
]
GREEN = finish("cloth", "769441")
FIELDS = [(X + 6, -9.684, FLOOR), (X + 6, 9.684, FLOOR, 180, 1)]
BORDER = 17.65
STRIP = 1.687
ROW = 5


def ribbons():
    b = Block("RibbonBeds")
    # Six strips grow to knee height. A perpendicular service path divides them.
    for i in range(6):
        y = (i - 2.5) * STRIP
        for x in (-4.846, 4.846):
            b.wall((x, y, 0.124), (7.957, 1.559, 0.253), THATCH, 0.026, "Cold frame")
            b.box((x, y, 0.268), (7.815, 1.433, 0.151), GREEN, 0.064, "Base")
            # The low colour ribbons keep the planting legible from the boat.
            b.box((x, y, 0.491), (7.56, 1.212, 0.321), TULIPS[i][0], 0.124, "Flowers", segs=2)
            for k in range(5):
                b.box((x - 3.81 + k * 1.901, y + 0.762, 0.153), (0.091, 0.089, 0.331), WOOD, name="Pin")
                b.box((x - 3.81 + k * 1.901, y - 0.762, 0.153), (0.091, 0.089, 0.331), WOOD, name="Pin")
        for s in (-1, 1):
            b.barrier((s * 4.846, y, 0.438), (7.944, 1.563, 0.876))
    b.save(poses=FIELDS)


def tulip(fg, root, wind, c, rng):
    u = rng.uniform(0.092, 0.161)
    base = root + Vector((wind, rng.uniform(-0.068, 0.068), rng.uniform(0.302, 0.509)))
    green = dye(SAGE)
    fg.stems(root, base, 0.015, green)
    for k in range(2):
        t = rng.random() * pi + k * pi
        d = Vector((cos(t), sin(t), 0))
        fg.leaf(
            root,
            d * rng.uniform(0.102, 0.245) + Vector((0, 0, rng.uniform(0.286, 0.391))),
            Vector((-d.y, d.x, 0)) * 0.066,
            green,
        )
    points = [base]
    colors = [c[0]]
    faces = []
    n = 6
    for i in range(n):
        a = 2 * pi * i / n
        d = Vector((cos(a), sin(a), 0)) * u
        points += [
            base + d * 0.97 + Vector((0, 0, u * 0.71)),
            base + d * 0.753 + Vector((wind * 0.41, 0, u * (1.489 + 0.302 * (i % 2)))),
        ]
        colors += [c[1], c[2]]
        j = 2 * i + 1
        k = 2 * ((i + 1) % n) + 1
        faces += [(1 + i * 2, 0, k), (j, k, k + 1, j + 1)]
    fg.points(points, colors, faces)


def bulbs():
    b = Block("Triumph")
    fg = Bouquet(Random(217))
    rng = fg.rng
    for i in range(6):
        y = (i - 2.5) * STRIP
        c = dye(TULIPS[i])
        for j in range(25):
            for k in range(5):
                p = Vector(
                    (
                        -3.828 + 0.319 * j + rng.uniform(-0.066, 0.066),
                        y + 0.294 * (k - 2) + rng.uniform(-0.035, 0.035),
                        0.323,
                    )
                )
                tulip(fg, p, rng.uniform(-0.07, 0.133), c, rng)
    fg.send(b, "Tulips")
    # Two halves from the same cultivar order. Rotate the second pair across the walk.
    b.save(
        poses=[
            (x + s * 4.846, y, z, 0 if y < 0 else 180, 1)
            for x, y, z in [(X + 6, -9.684, FLOOR), (X + 6, 9.684, FLOOR)]
            for s in (-1, 1)
        ]
    )


def customs():
    b = Block("IslandGate", "Miller")
    for s in (-1, 1):
        y = 3.268 * s
        b.wall((18.991, y, 1.939), (0.371, 0.371, 3.891), DARK, 0.035, "Standard")
        for z, h, w, m in (
            (0.252, 0.505, 0.677, VEIN),
            (0.516, 0.133, 0.561, THATCH),
            (2.761, 0.171, 0.423, BRASS),
            (3.471, 0.117, 0.443, RED),
        ):
            b.box((18.991, y, z), (w, w, h), m, 0.023, "Collar")
        b.rod((18.991, y, 2.822), (18.991, 2.258 * s, 3.872), 0.081, THATCH, "Strut")
        b.rod((18.991, y, 3.533), (18.991, 4.739 * s, 3.533), 0.061, THATCH, "Bar")
        b.box((18.991, 4.109 * s, 2.243), (0.121, 1.141, 2.353), DARK, 0.027, "Flag")
        b.label_face("Entry", (19.061, 4.109 * s, 2.243), (1, 0, 0), 1.078, 2.156)
        b.label_face("Entry", (18.922, 4.109 * s, 2.243), (-1, 0, 0), 1.078, 2.156)
        for t in (-0.421, 0.421):
            b.rod((18.991, 4.109 * s + t, 3.535), (18.991, 4.109 * s + t, 3.319), 0.041, BRASS, "Tie")
        # A pair of stone seats frame the view of town.
        b.wall((17.532, 7.847 * s, 0.204), (0.538, 4.179, 0.406), VEIN, 0.024, "Seat")
        for j in range(5):
            b.box((17.283 + j * 0.127, 7.847 * s, 0.433), (0.111, 4.349, 0.08), SLIP, 0.014, "Slat")
    b.box((18.991, 0, 3.897), (0.514, 8.422, 0.328), RED, 0.043, "Beam")
    b.box((18.991, 0, 4.138), (0.633, 8.592, 0.149), THATCH, 0.037, "Cap")
    b.disc((19.288, 0, 4.03), 0.764, 0.163, BRASS, 40, (0, 90, 0), "Blazon")
    b.roundel("Seal", (19.387, 0, 4.03), (1, 0, 0), 0.715)
    b.save(poses=BASE, shadow=True)
