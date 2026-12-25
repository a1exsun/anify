"""A pair of moonlit courtyards: natural poles, pierced plasterwork and a vine walk."""

from math import sin, cos, pi, sqrt
from random import Random
from mathutils import Vector
from atelier import Block, finish, metal, WHITE, INK
from florist import Bouquet, SAGE, dye
from tower import DOWN as Z, PEARL, OCHRE, SABLE, BRASS, LAMP
from tea_garden import MOSS, STONE, CHERRY
from grove import PLANE
from grove import cloud
from jasmine import HOUSE, GLAZE, PARCHMENT, WALNUT, CYPRESS, CHESTNUT
from street import fill

WAY = -77.012
NORTH = -83.636
SOUTH = -71.522
HUE = ("153e36", "2f7955", "78b45f")
POLE = ("819d49", "b4ac57", "668a46", "73964b")
MAPLE = ("652f25", "974e34", "a93629", "ed4836", "ff793c", "ffc94a", "fff7c7")
WISTERIA = ("442873", "834589", "955ead", "b671ce", "d8a7f4", "e1bfff", "f3d8ff")


def grove():
    b = Block("Bamboo")
    r = Random(632)
    fg = Bouquet(r)
    for j in range(8):
        a = j * 2.4
        rad = 0.435 * sqrt(j / 8)
        base = Vector((rad * cos(a), rad * sin(a), 0))
        v = Vector((r.uniform(-0.592, 0.613), r.uniform(-0.67, 0.629), r.uniform(3.4, 6.417)))
        end = base + v
        b.rod(base, end, 0.038, r.choice(POLE), "Culm", 7)
        for k in range(1, 10):
            p = base + v * (k / 9)
            b.rod(p - v * 0.005, p, 0.046, "526840", "Node", 7)
            if k < 4:
                continue
            theta = r.uniform(0, 2 * pi)
            color = dye(SAGE if k % 2 else HUE)
            shoot = p + Vector((cos(theta), sin(theta), r.uniform(0.203, 0.671))) * r.uniform(0.316, 0.929)
            fg.stems(p, shoot, 0.009, color)
            for i in range(8):
                turn = theta + (-1) ** i * r.uniform(0.26, 1.346)
                length = r.uniform(0.269, 0.543)
                fg.leaf(
                    p.lerp(shoot, 0.387 + 0.086 * i),
                    Vector((cos(turn), sin(turn), r.uniform(-0.612, 0.73))) * length,
                    Vector((-sin(turn), cos(turn), 0.167)) * 0.06,
                    color,
                )
    fg.send(b, "Leaves")
    b.barrier((0, 0, 1.775), (0.88, 0.856, 3.61))
    b.save(
        poses=[
            (x, y, Z - 0.035, j * 169, r.uniform(0.701, 1.137))
            for j, (x, y) in enumerate(
                [
                    (54.74, -72.899),
                    (54.84, -75.62),
                    (55.37, -78.657),
                    (54.886, -81.604),
                    (56.292, -82.53),
                    (59.004, -82.811),
                    (88.695, -72.608),
                    (89.271, -75.06),
                    (89.14, -77.72),
                    (88.883, -81.31),
                    (85.111, -82.717),
                    (82.912, -82.33),
                ]
            )
        ]
    )


def compound():
    b = Block("QuietCourt", "Piazza")

    def enclosure(x, y, count, dx=1):
        for j in range(count):
            length = 3.789
            u = x + dx * (j + 0.5) * length
            v = y + (1 - dx) * (j + 0.5) * length

            def panel(z, l, d, h, skin, name):
                b.box((u, v, z), (l, d, h) if dx else (d, l, h), skin, name=name)

            panel(1.413, length, 0.204, 2.832, PARCHMENT, "Plaster")
            panel(0.298, length, 0.326, 0.651, STONE, "Plinth")
            panel(2.754, length, 0.271, 0.144, CHESTNUT, "Ribbon")
            panel(2.894, length, 0.435, 0.168, GLAZE, "Tile cap")
            panel(3.013, length, 0.165, 0.089, GLAZE, "Crest")
            b.barrier((u, v, 1.496), (length, 0.28, 3.047) if dx else (0.28, length, 3.047))
            px, py = u + dx * length * 0.5, v + (1 - dx) * length * 0.5
            b.box((px, py, 1.493), (0.412, 0.412, 3.031), PEARL, 0.02, "Pier")
            b.box((px, py, 3.065), (0.514, 0.536, 0.133), GLAZE, 0.019, "Coping")
            for s in (-1, 1):
                mx = u + s * (1 - dx) * 0.109
                my = v + s * dx * 0.109
                rot = (90, 0, 0) if dx else (0, 90, 0)
                b.disc((mx, my, 1.717), 0.739, 0.066, WALNUT, 24, rot, "Lattice")
                b.disc(
                    (mx + s * (1 - dx) * 0.035, my + s * dx * 0.035, 1.717), 0.632, 0.027, MOSS, 24, rot, "Recess"
                )
                for j in range(-3, 4):
                    for sign in (-1, 1):
                        root = Vector((mx + s * (1 - dx) * 0.063, my + s * dx * 0.063, 1.717))
                        A = Vector((dx, 1 - dx, sign)) * 0.707
                        C = Vector((dx, 1 - dx, -sign)) * 0.707
                        peak = sqrt(0.655**2 - (0.178 * j) ** 2)
                        b.rod(
                            root + C * 0.178 * j - A * peak,
                            root + C * 0.178 * j + A * peak,
                            0.018,
                            CYPRESS,
                            "Lattice",
                            5,
                        )

    enclosure(53.65, NORTH, 10)
    enclosure(53.657, NORTH, 5, 0)
    enclosure(90.97, NORTH, 5, 0)
    # The rear court and side passages open level with the two doors.
    for left, right in ((53.78, 61.66), (81.34, 90.813)):
        b.barrier(((left + right) * 0.5, (NORTH + SOUTH) * 0.5, -0.126), (right - left, SOUTH - NORTH, 0.252))
        fill(b, left, NORTH, right, SOUTH, 0, finish("granite", "d5ccc0", "Paved"), "Gravel", 2.91)
        for j in range(6):
            for k in (-1, 1):
                x = (left if left > 71 else right) + (1 if left > 71 else -1) * (j + 0.5) * 0.861
                b.box((x, WAY + k * 0.484, -0.031), (0.839, 0.947, 0.088), STONE, 0.016, "Tread", segs=1)
        for i in range(8):
            x = 56.732 if left < 71 else 86.66
            for j in (-1, 1):
                b.box(
                    (x + 0.471 * j, WAY + 1.25 + i * 0.576, -0.04),
                    (0.932, 0.551, 0.102),
                    STONE,
                    0.017,
                    "Lane",
                    segs=1,
                )
    b.save(poses=[(0, 0, Z)], shadow=True)


def shade_walk():
    b = Block("Wisteria")
    rng = Random(2565)
    for x in (-1.263, 1.263):
        for y in (-1.17, 1.17):
            b.wall((x, y, 1.607), (0.159, 0.155, 3.214), CHESTNUT, 0.017, "Pillar")
            b.box((x, y, 0.233), (0.273, 0.261, 0.503), STONE, 0.01, "Sill")
            b.box((x, y, 2.979), (0.238, 0.229, 0.063), BRASS, 0.012, "Brace")
            b.box((x, y, 3.239), (0.279, 0.312, 0.163), CHERRY, 0.016, "Capital")
        b.box((x, 0, 3.367), (0.141, 3.625, 0.221), SABLE, 0.012, "Purlin")
        b.box((0, x * 0.91, 3.102), (3.321, 0.168, 0.161), CHESTNUT, 0.012, "Brace")
    for j in range(11):
        y = (j - 5) * 0.317
        b.box((0, y, 3.55), (3.633, 0.12, 0.15), CYPRESS, 0.015, "Lath")
        for s in (-1, 1):
            b.box((s * 1.78, y, 3.547), (0.077, 0.132, 0.17), BRASS, 0.009, "Cap")
        for k in range(3):
            x = rng.uniform(-1.746, 1.746)
            cloud(b, rng, (x, y, 3.72), (0.622, 0.48, 0.333), dye(PLANE), 1, 4)
            d = rng.uniform(0.41, 0.938)
            v = y + 0.123
            b.rod((x, v, 3.665), (x + 0.06, v, 3.54 - d), 0.013, "466331", "Vine", 5)
            for m in range(4):
                z = 3.527 - d * 0.263 * m
                a = 0.209 - m * 0.045
                cloud(b, rng, (x + 0.019 * m, v, z), (a, a, d * 0.276), dye(WISTERIA), 1, 2)
    b.save(poses=[(56.747, -74.396, Z), (86.526, -74.396, Z, 121, 0.997)])


def lantern():
    b = Block("GardenLamp")
    b.barrier((0, 0, 0.623), (0.427, 0.417, 1.316))
    b.spin(
        (0, 0, 0),
        [
            (0, 0),
            (0.311, 0),
            (0.311, 0.083),
            (0.125, 0.196),
            (0.074, 0.627),
            (0.124, 0.702),
            (0.26, 0.768),
            (0.277, 0.826),
            (0, 0.826),
        ],
        STONE,
        "Stone",
        8,
    )
    b.box((0, 0, 0.984), (0.318, 0.318, 0.33), LAMP, 0.054, "Light")
    for u in (-0.168, 0.168):
        for v in (-0.168, 0.168):
            b.box((u, v, 0.974), (0.064, 0.064, 0.316), MOSS, name="Strut")
    b.spin(
        (0, 0, 1.116),
        [(0, 0), (0.318, 0), (0.407, 0.039), (0.12, 0.165), (0.089, 0.245), (0, 0.245)],
        MOSS,
        "Roof",
        8,
    )
    b.ball((0, 0, 1.395), 0.068, BRASS, "Finial")
    b.save(
        poses=[
            (x, y, Z)
            for x, y in [
                (55.53, -76.998),
                (57.998, -78.609),
                (60.455, -74.356),
                (59.861, -81.31),
                (83.571, -75.755),
                (85.291, -78.91),
                (87.284, -81.766),
                (87.565, -72.072),
            ]
        ]
    )


def maple():
    from grove import branch

    b = Block("Maple")
    rng = Random(300)
    palette = dye(MAPLE)
    b.barrier((0, 0, 1.66), (0.601, 0.587, 3.448))
    branch(
        b,
        rng,
        palette,
        [
            (0, 0, -0.047),
            (0.068, 0.264, 0.619),
            (0.052, 0.29, 1.04),
            (-0.27, 0.046, 1.876),
            (-0.317, 0.009, 2.301),
            (-0.124, 0.098, 3.039),
            (0.052, 0.112, 4.741),
        ],
        [0.297, 0.204, 0.167, 0.135, 0.124, 0.071, 0.014],
    )
    for k in range(6):
        a = k * 2.4
        branch(
            b,
            rng,
            palette,
            [
                (0.068, 0.264, 0.619),
                (0.312 * cos(a), 0.312 * sin(a), 0.118),
                (0.699 * cos(a), 0.699 * sin(a), -0.011),
            ],
            [0.104, 0.093, 0.022],
            6,
        )
    for k in range(12):
        a = k * 2.371
        r = 1.944 - k * 0.116
        z = 2.704 + k * 0.177
        v = Vector((cos(a), sin(a), 0))
        u = Vector((-sin(a), cos(a), 0))
        p = r * v + Vector((0, 0, z))
        m = v * r * 0.641 + Vector((0, 0, z - 0.371))
        branch(
            b,
            rng,
            palette,
            [(-0.29 + 0.011 * k, 0.108, z - 0.812), m + u * 0.28, m, p],
            [0.093, 0.069, 0.05, 0.024],
        )
        cloud(b, rng, p, (1.03, 0.961, 0.576), palette, 2, 9)
        cloud(b, rng, p + u * 0.535 + Vector((0, 0, 0.283)), (0.674, 0.75, 0.496), palette, 1, 9)
    b.save(
        poses=[
            (57.393, -80.941, Z),
            (84.451, -80.363, Z, 163, 1.072),
            (53.231, -58.761, Z, -16, 1.29),
            (89.348, -69.991, Z, -66, 1.127),
        ]
    )
