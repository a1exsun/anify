"""Cut and rooted flowers, boxwood and stone beds for the shared gardens."""

from math import sin, cos, pi, sqrt
from random import Random
from mathutils import Vector
from functools import lru_cache
from atelier import Block, finish, tint, WHITE
from grove import cloud
from tower import DOWN as Z
from street import CENTRE as Y

BOX = ("4a4932", "694d39", "214539", "396e4a", "6fa447", "9bc94d", "c4df85")
MYRTLE = ("543c29", "774b2c", "184638", "1f6256", "31836b", "6cb778", "beda98")
SAGE = ("334c35", "6e9b43", "bed947")
GOLD = ("e96a17", "ffb414", "fff5aa", "9f3519", "ffbc35")
LILAC = ("713e93", "b170d8", "ffd8ee", "f7c556", "fffeb5")
ROSE = ("b41e56", "fd5781", "ffcec6", "e89b32", "ffe35a")
PEARL = ("eead7f", "fff4dc", "fffafe", "e9761b", "ffcb26")


@lru_cache(None)
def dye(palette):
    return [Vector(tint(c)) for c in palette]


class Bouquet:
    """Compact faceted stems, creased leaves, recurved corollas and a golden disk."""

    def __init__(self, rng):
        self.rng = rng
        self.verts, self.faces, self.colors = [], [], []

    def points(self, p, colours, tris, paired=False):
        k = len(self.verts)
        self.verts.extend(p)
        self.colors.extend(colours)
        for face in tris:
            indices = tuple(k + i for i in face)
            self.faces.append(indices)
            if paired:
                self.faces.append(tuple(reversed(indices)))

    def leaf(self, base, direction, side, colours):
        along = direction * 0.47
        u = Vector((0, 0, direction.length * 0.093))
        a, b, c = colours
        self.points(
            (base, base + along - side, base + direction, base + along + side, base + along + u),
            (a, b, c, b, c),
            ((0, 1, 4), (4, 1, 2), (4, 2, 3), (4, 3, 0)),
            True,
        )

    def stems(self, base, tip, radius, green):
        axis = tip - base
        a, b, _ = green
        verts = []
        for p in (base, tip):
            for i in range(4):
                u = pi * i / 2
                verts.append(p + Vector((radius * cos(u), radius * sin(u), 0)))
        self.points(verts, [a] * 4 + [b] * 4, [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)])

    def bloom(self, p, n, scale, colours, count=7, bend=0.31):
        petal = dye(colours)
        normal = Vector(n).normalized()
        u = normal.orthogonal().normalized()
        v = normal.cross(u)
        z = normal * scale
        ring = []
        for i in range(count):
            a = 2 * pi * i / count
            d = (cos(a) * u + sin(a) * v) * scale
            side = (-sin(a) * u + cos(a) * v) * (scale * 2.09 / count)
            m = p + d * 0.625 + z * bend * 0.35
            end = p + d * self.rng.uniform(0.904, 1.065) + z * (bend + self.rng.uniform(-0.09, 0.14))
            self.points(
                (p, m - side, end - side * 0.58, end + side * 0.58, m + side),
                (petal[0], petal[1], petal[2], petal[2], petal[1]),
                ((0, 1, 4), (1, 2, 3, 4)),
                True,
            )
            ring.append(p + d * 0.31 + z * 0.092)
        self.points(
            [p + z * 0.326] + ring,
            [petal[4]] + [petal[3]] * count,
            [(0, i + 1, (i + 1) % count + 1) for i in range(count)],
        )

    def plant(self, p, h, colour, w=0.095, spread=0.105, leaves=4, petals=7):
        rng = self.rng
        p = Vector(p)
        d = Vector((rng.uniform(-spread, spread), rng.uniform(-spread, spread), h))
        self.stems(p, p + d, w * 0.071, dye(SAGE))
        angle = rng.random() * 6.28
        for j in range(leaves):
            a = angle + j * 2.39996
            t = j / (leaves + 0.85)
            scale = w * (1 - 0.35 * t) * rng.uniform(1.121, 1.63)
            self.leaf(
                p + d * (0.115 + 0.727 * t),
                Vector((cos(a), sin(a), rng.uniform(0.317, 1.275))) * scale,
                Vector((-sin(a), cos(a), 0)) * scale * 0.26,
                dye(SAGE),
            )
        self.bloom(p + d, Vector((d.x, d.y, h * 0.397)), w, colour, petals)

    def tufts(self, p, size, count=9):
        angle = self.rng.random() * pi
        for i in range(count):
            a = angle + i * 2.4
            l = size * self.rng.uniform(0.7, 1.212)
            r = self.rng.uniform(0.357, 0.95)
            self.leaf(
                Vector(p),
                Vector((r * cos(a), r * sin(a), 1.38 - r)) * l,
                Vector((-sin(a), cos(a), 0.141)) * l * 0.132,
                dye(SAGE),
            )

    def send(self, b, name):
        b.mesh(self.verts, self.faces, WHITE, name, False, self.colors)


def bed(b, rng, scheme):
    # A segmented limestone curb. Separate end stones meet two straight lengths.
    b.barrier((0, 0, 0.116), (2.59, 1.112, 0.32))
    b.barrier((0, 0, 0.12), (3.035, 0.83, 0.328))
    ashlar = finish("limestone", "d8b781")
    soil = finish("render", "604333")
    b.box((0, 0, 0.076), (1.956, 1.133, 0.226), soil, name="Loam")
    for s in (-1, 1):
        b.disc((s * 0.961, 0, 0.068), 0.562, 0.238, soil, 24, name="End soil")
        for j in range(4):
            x = (j - 1.5) * 0.482
            b.box((x, s * 0.573, 0.115), (0.478, 0.135, 0.309), ashlar, 0.017, "Stone", segs=1)
            b.box(
                (x, s * 0.573, 0.27), (0.478, 0.167, 0.047), finish("limestone", "ffedbf"), 0.012, "Coping", segs=1
            )
        for i in range(7):
            a = i * pi / 7 - 0.5 * pi + 0.004
            c = a + pi / 7 - 0.008
            for h, d, r, t, skin in [
                (-0.037, 0.303, 0.50, 0.64, ashlar),
                (0.257, 0.035, 0.48, 0.662, finish("limestone", "ffedbf")),
            ]:
                points = [
                    (s * (0.964 + k * cos(u)), s * k * sin(u), h) for k, u in ((r, a), (t, a), (t, c), (r, c))
                ]
                b.shape(points, (0, 0, d), skin, "Voussoir", 0.006)
    plants = Bouquet(rng)
    for i in range(3):
        for j in range(13):
            y = (i - 1) * 0.289 + rng.uniform(-0.057, 0.057)
            x = (j - 6) * 0.211 + rng.uniform(-0.032, 0.032)
            c = rng.choice(scheme if i == 1 or j % 3 else (PEARL,))
            h = rng.uniform(0.205, 0.365) + 0.164 * (i == 1)
            plants.plant((x, y, 0.153), h, c, rng.uniform(0.081, 0.129), 0.101, 3, 6 + i)
            if (i + j) % 2 == 0:
                plants.tufts((x + 0.037, y, 0.179), 0.154, 5)
    plants.send(b, "Summer flowers")


def terraces():
    b = Block("Daisy")
    bed(b, Random(718), (GOLD, GOLD, PEARL, ROSE))
    b.save(
        poses=[(58.31, Y + s * 5.91, Z, 90 * s, 1.136) for s in (-1, 1)]
        + [(71.5 + 4.25 * s, Y - 15.934 * s, Z, 90, 1.08) for s in (-1, 1)]
        + [(84.243, Y + s * 5.786, Z, 90, 0.917) for s in (-1, 1)]
    )
    b = Block("Violet")
    bed(b, Random(213), (LILAC, PEARL, LILAC, ROSE))
    b.save(
        poses=[(58.31, Y + s * 15.32, Z, 90 * s, 1.29) for s in (-1, 1)]
        + [(71.5 - 4.25 * s, Y - 15.9 * s, Z, -90, 1.08) for s in (-1, 1)]
        + [(84.243, Y + s * 14.992, Z, 90, 1.24) for s in (-1, 1)]
    )


def shrubbery():
    b = Block("Boxwood")
    rng = Random(2241)
    blades = Bouquet(rng)
    for i in range(7):
        x = (i - 3) * 0.496
        height = 0.448 + 0.192 * cos(i * 2.41)
        cloud(
            b,
            rng,
            (x, rng.uniform(-0.135, 0.135), height * 0.646),
            (rng.uniform(0.452, 0.692), rng.uniform(0.427, 0.635), height),
            dye(BOX if i % 3 else MYRTLE),
            2,
            4,
        )
        for s in (-1, 1):
            blades.tufts((x, s * rng.uniform(0.359, 0.59), -0.026), rng.uniform(0.272, 0.459), 7)
    blades.send(b, "Sedge")
    b.barrier((0, 0, 0.312), (3.651, 0.932, 0.697))
    b.save(
        poses=[(x, Y + s * 5.226, Z, (s + 1) * 90, 0.949) for s in (-1, 1) for x in (64.09, 78.91)]
        + [(x, Y + s * 18.014, Z, (s - 1) * 90, 1) for s in (-1, 1) for x in (60.662, 64.79, 78.185, 82.133)]
        + [(57.669, Y + s * 10.34, Z, 90 * s, 1.07) for s in (-1, 1)]
        + [(71.5 + s * 4.22, Y + s * 10.443, Z, 90 * s, 1) for s in (-1, 1)]
    )


def petals():
    b = Block("Petals")
    rng = Random(733)
    blades = Bouquet(rng)
    for i in range(137):
        a = rng.random() * pi * 2
        r = rng.uniform(0.696, 2.592)
        p = Vector((r * cos(a), r * sin(a), 0.008 + rng.uniform(0, 0.003)))
        theta = rng.random() * pi
        v = Vector((cos(theta), sin(theta), 0.023)) * rng.uniform(0.014, 0.044)
        side = Vector((v.y, -v.x, 0.005)) * 0.525
        back, mid, tip = dye(rng.choice([("c56a5a", "f5a895", "fcc9ce"), ("d29672", "f2cda1", "fff1c7")]))
        blades.points([p - v, p + side, p + v, p - side], [back, mid, tip, mid], [(0, 1, 2, 3)])
    blades.send(b, "Petal scatter")
    b.save(
        poses=[
            (39.193, Y + 8.241, Z, 23, 1),
            (39.193, Y - 15.559, Z, 0, 0.846),
            (53.46, Y - 7.2, Z, 57, 0.876),
            (53.46, Y + 14.31, Z, 239, 0.988),
        ]
        + [
            (x, Y + y, Z - 0.016, yaw, s)
            for x, y, yaw, s in (
                (61.83, 7.23, 9, 1.2),
                (65.39, -14.71, 73, 1.159),
                (80.418, -7.13, 73, 0.955),
                (78.404, 14.69, 81, 1.2),
            )
        ],
        ambient=False,
    )
