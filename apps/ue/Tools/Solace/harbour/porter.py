"""Luggage cart, brass side tables and kentia palms at floor level."""

from math import sin, cos, pi
from mathutils import Vector
from random import Random
from atelier import Block, finish, metal, TEAL, INK, WHITE, CREAM
from tower import DOWN as Z, BRASS, STEEL, JADE, OCHRE, SABLE, PEARL, PAPER, LAMP
from reception import PATINA, EBONY, CLOTH, HIDE, WALNUT, LACQUER
from florist import dye

FLAX = finish("cloth", "d2a876")
HULL = finish("cloth", "2a524e")
PLUM = finish("cloth", "853846")


def case(b, p, w, d, h, skin):
    x, y, z = p

    def box(i, j, k, dx, dy, dz, paint, bevel, title):
        b.box((x + i, y + j, z + k), (dx, dy, dz), paint, bevel, title, segs=2)

    box(0, 0, h / 2, w, d, h, skin, 0.051, "Trunk")
    box(0, 0, 0.679 * h, w + 0.005, d + 0.005, 0.019, EBONY, 0.008, "Closure")
    for sign in (-1, 1):
        u = sign * w * 0.309
        box(u, 0, h / 2, 0.054, d + 0.014, h + 0.011, WALNUT, 0.016, "Binding")
        box(u, -d * 0.5 - 0.012, h * 0.68, 0.078, 0.022, 0.08, BRASS, 0.009, "Clasp")
        box(u, -d * 0.5 - 0.026, h * 0.697, 0.041, 0.017, 0.055, EBONY, 0.004, "Latch")
        for side in (-1, 1):
            for base in (0.028, h - 0.028):
                box(
                    sign * (w * 0.5 - 0.033),
                    side * (d * 0.5 - 0.032),
                    base,
                    0.071,
                    0.073,
                    0.067,
                    PATINA,
                    0.022,
                    "Corner guard",
                )
                b.rod(
                    (x + sign * (w * 0.5 - 0.045), y + side * d * 0.5, z + base),
                    (x + sign * (w * 0.5 - 0.045), y + side * (d * 0.5 + 0.009), z + base),
                    0.007,
                    BRASS,
                    "Rivet",
                    6,
                )
        box(sign * 0.093, -d * 0.5 - 0.012, h * 0.45, 0.054, 0.033, 0.056, BRASS, 0.009, "Bracket")
    arc = [
        (x + u, y - d * 0.5 - v, z + h * 0.45)
        for u, v in ((-0.097, 0), (-0.088, 0.046), (-0.068, 0.055), (0.068, 0.055), (0.088, 0.046), (0.097, 0))
    ]
    b.tube(arc, 0.012, EBONY, "Handle", 8)


def trolley():
    b = Block("Porter", "Clef")
    b.barrier((0, 0, 0.963), (1.122, 0.695, 1.951))
    for s in (-1, 1):
        for t in (-1, 1):
            x, y = 0.449 * s, 0.246 * t
            b.rod((x, y - 0.029, 0.083), (x, y + 0.029, 0.083), 0.083, INK, "Tyre", 16)
            b.rod((x, y - 0.032, 0.083), (x, y + 0.032, 0.083), 0.056, PATINA, "Wheel", 16)
            for v in (-1, 1):
                b.box((x, y + 0.034 * v, 0.146), (0.084, 0.015, 0.131), BRASS, 0.006, "Fork", segs=1)
            b.rod((x, y - 0.047, 0.083), (x, y + 0.047, 0.083), 0.019, STEEL, "Axle", 8)
            b.disc((x, y, 0.193), 0.058, 0.071, INK, 12, name="Caster")
    for z, l, w, h, skin in (
        (0.246, 1.157, 0.722, 0.063, BRASS),
        (0.279, 1.168, 0.735, 0.033, EBONY),
        (0.32, 1.127, 0.701, 0.057, SABLE),
        (0.351, 1.072, 0.638, 0.025, PLUM),
    ):
        b.box((0, 0, z), (l, w, h), skin, 0.017, "Platform")
    for s in (-1, 1):
        path = [(0.517 * s, -0.272, 0.342), (0.517 * s, -0.272, 1.091)]
        for j in range(17):
            a = j * pi / 16
            path.append((s * 0.517, -0.272 * cos(a), 1.347 + 0.29 * sin(a)))
        path.extend([(0.517 * s, 0.272, 1.091), (0.517 * s, 0.272, 0.342)])
        b.tube(path, 0.032, BRASS, "Handle", 10)
        for y in (-0.272, 0.272):
            b.disc((s * 0.517, y, 0.382), 0.055, 0.113, PATINA, 16, name="Socket")
        b.rod((s * 0.517, -0.272, 1.091), (s * 0.517, 0.272, 1.091), 0.028, BRASS, "Push bar", 10)
        b.rod((s * 0.517, -0.161, 1.091), (s * 0.517, 0.161, 1.091), 0.037, SABLE, "Grip", 12)
    path = [(-0.517, 0, 1.638), (-0.517, 0, 1.789)]
    for j in range(13):
        a = j * pi / 12
        path.append((-0.517 * cos(a), 0, 1.812 + 0.316 * sin(a)))
    path.append((0.517, 0, 1.638))
    b.tube(path, 0.031, BRASS, "Crown", 12)
    b.ball((0, 0, 2.193), 0.078, BRASS, "Finial", 16, 10)
    b.rod((-0.51, 0, 1.725), (0.51, 0, 1.725), 0.022, PATINA, "Wardrobe rail", 10)
    case(b, (-0.019, 0, 0.369), 0.881, 0.552, 0.345, HULL)
    case(b, (-0.081, 0.032, 0.731), 0.679, 0.465, 0.277, FLAX)
    case(b, (0.045, 0.027, 1.024), 0.495, 0.402, 0.204, PLUM)
    b.label_face("folio1", (0.037, -0.18, 1.114), (0, -1, 0), 0.113, 0.078, rotate=-11)
    b.save(poses=[(23.039, -3.283, Z, 105, 1)])


def kentia(b, rng, stem=(0, 0, 0.667)):
    leaf, face, colors = [], [], []
    base = Vector(stem)
    # Each frond folds over a pale central rib. Leaflets hang lower towards the tips.
    for k in range(12):
        a = 2.399963 * k
        dx = Vector((cos(a), sin(a), 0))
        dy = Vector((-sin(a), cos(a), 0))
        dz = Vector((0, 0, 1))
        length = 1.233 + k * 0.083
        reach = rng.uniform(0.658, 1.168) * (1 - 0.043 * k)
        mid = base + dx * rng.uniform(0.013, 0.091)

        def vein(t):
            return (
                mid
                + dx * (reach * (0.38 * t + 0.62 * t * t))
                + dz * (length * (1.16 * t - 0.39 * t * t - (1 - k / 13) * 0.295 * t**4))
            )

        b.tube([vein(j / 11) for j in range(12)], 0.009, "728537", "Palm rachis", 5)
        tints = dye(
            rng.choice(
                [("204639", "4b8255", "87b261"), ("234e42", "376d54", "66ab64"), ("284b39", "608a3e", "a8c459")]
            )
        )
        for i in range(12):
            t = 0.376 + i * 0.053
            for s in (-1, 1):
                q = vein(t)
                l = rng.uniform(0.203, 0.322) * sin((t - 0.28) * 4.05) ** 0.62
                u = (s * dy * 0.797 + dx * 0.58 + dz * (0.74 - t)) * l
                wing = dx * (-0.01 - 0.02 * t) + dz * 0.025
                centre = q + u * 0.493
                tip = q + u - dz * l * 0.433
                idx = len(leaf)
                leaf.extend([q, centre + wing, tip, centre - wing, centre + dz * 0.019])
                colors.extend([tints[0], tints[1], tints[2], tints[1], tints[2]])
                for j in range(4):
                    f = (idx + j, idx + (j + 1) % 4, idx + 4)
                    face.extend([f, f[::-1]])
    b.mesh(leaf, face, WHITE, "Palm pinnae", False, colors)


def planter():
    b = Block("Palm")
    b.barrier((0, 0, 0.495), (0.641, 0.641, 0.99))
    b.spin(
        (0, 0, 0),
        [
            (0, 0),
            (0.31, 0),
            (0.32, 0.032),
            (0.311, 0.112),
            (0.392, 0.523),
            (0.411, 0.634),
            (0.399, 0.698),
            (0.37, 0.704),
            (0.343, 0.523),
            (0, 0.402),
        ],
        JADE,
        "Jardiniere",
        32,
    )
    for h, r in ((0.046, 0.324), (0.593, 0.406), (0.641, 0.414), (0.689, 0.409)):
        b.spin(
            (0, 0, h), [(r - 0.023, 0), (r, 0), (r, 0.012), (r - 0.023, 0.012), (r - 0.023, 0)], BRASS, "Band", 32
        )
    for j in range(24):
        a = j * pi / 12
        b.rod(
            (0.306 * cos(a), 0.306 * sin(a), 0.061),
            (0.407 * cos(a), 0.407 * sin(a), 0.591),
            0.011,
            PATINA,
            "Reed",
            6,
        )
    b.disc((0, 0, 0.636), 0.361, 0.024, EBONY, 24, name="Loam")
    kentia(b, Random(582), (0, 0, 0.63))
    b.save(
        poses=[
            (33.496, -6.665, Z, 0, 1),
            (33.551, 6.401, Z, 156, 1.039),
            (23.167, 6.373, Z, 271, 1),
            (23.166, -6.58, Z, 171, 0.909),
        ]
    )
