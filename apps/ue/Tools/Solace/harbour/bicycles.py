"""Spoked wheels, double top tubes and bent cane baskets on the station cycleway."""

from math import pi, sin, cos
from random import Random
from atelier import Block, finish, metal, glow, INK
from tower import DOWN as Z, STEEL, BRASS, PEARL, LAMP, JADE
from reception import WALNUT, EBONY, PATINA
from street import CENTRE as Y
from quarter import RUBY, NIGHT, GILT, LAGOON
from porter import case, FLAX, PLUM
from grove import branch, cloud, PLANE

R = 0.349
AXLE = 0.525
RUBBER = "282738"
FERN = metal("4ba696")
CANE = "d58b44"
GOLD = "f0b866"
BELL = metal("bbcaca")


def wheel(b, u, forward):
    def pt(t, r, x=0.0):
        return x, u + r * cos(t), R + r * sin(t)

    for h, r, skin, n in [
        (R - 0.026, 0.026, RUBBER, 8),
        (R - 0.043, 0.009, "f1dab0", 6),
        (R - 0.061, 0.013, STEEL, 6),
    ]:
        b.tube([pt(2 * pi * j / 36, h) for j in range(36)], r, skin, "Tyre" if n == 8 else "Rim", n, True)
    for j in range(20):
        t = j * pi / 10
        b.rod(pt(t, 0.291), pt(t + 0.25, 0.026, 0.033 * (-1) ** j), 0.0037, STEEL, "Spoke", 4)
    b.rod(pt(0, 0, -0.079), pt(0, 0, 0.079), 0.041, BELL, "Hub", 12)
    b.rod(pt(0, 0, -0.091), pt(0, 0, 0.091), 0.017, PATINA, "Axle", 8)
    pts = []
    for j in range(19):
        t = 0.192 + 2.714 * j / 18 + (-0.52 if forward else 0.47)
        for a in (-1, 1):
            pts.append(pt(t, 0.368, a * 0.027))
    b.mesh(pts, [(j * 2, j * 2 + 1, j * 2 + 3, j * 2 + 2) for j in range(18)], BELL, "Mudguard")
    for q in (-1, 1):
        b.rod(pt(0.38 if forward else 2.73, 0.366, q * 0.028), pt(0, 0, q * 0.064), 0.006, STEEL, "Brace", 5)


def pannier(b):
    for j in range(8):
        r = j / 7
        x = 0.166 + 0.045 * r
        y = 0.114 + 0.029 * r
        z = 0.764 + 0.221 * r
        b.tube(
            [
                (x * u, 0.676 + y * v, z)
                for u, v in [
                    (-0.82, -1),
                    (0.82, -1),
                    (1, -0.82),
                    (1, 0.82),
                    (0.82, 1),
                    (-0.82, 1),
                    (-1, 0.82),
                    (-1, -0.82),
                ]
            ],
            0.016 if j == 7 else 0.013,
            GOLD if j % 2 else CANE,
            "Plait",
            6,
            True,
        )
    for i in range(16):
        x = cos(i * pi / 8)
        y = sin(i * pi / 8)
        s = 1 / max(abs(x), abs(y))
        b.rod(
            (x * 0.167 * s, 0.676 + y * 0.118 * s, 0.756),
            (x * 0.213 * s, 0.676 + y * 0.149 * s, 0.986),
            0.009,
            WALNUT,
            "Cane",
            5,
        )
    b.box((0, 0.676, 0.763), (0.322, 0.207, 0.038), WALNUT, 0.014, "Floor")
    b.box((0, 0.652, 0.914), (0.251, 0.146, 0.266), "c8af7a", 0.03, "Groceries")
    for i in range(2):
        b.ball(
            (-0.057 + 0.098 * i, 0.654, 1.088 + 0.037 * i), (0.042, 0.047, 0.218 - 0.034 * i), GOLD, "Baton", 8, 6
        )
    for i in (-1, 1):
        b.rod((i * 0.067, AXLE, R), (i * 0.149, 0.75, 0.756), 0.012, STEEL, "Brace", 6)


def cycle(label, colour, poses, basket):
    b = Block(label)
    for s in (-1, 1):
        wheel(b, s * AXLE, s > 0)
        for y, z in [(-0.267, 0.732), (-0.067, 0.29)]:
            b.rod((s * 0.065, -AXLE, R), (s * 0.034, y, z), 0.016, colour, "Rear stay")
        b.tube(
            [(s * 0.058, AXLE, R), (s * 0.052, 0.473, 0.476), (s * 0.044, 0.366, 0.679), (0, 0.355, 0.733)],
            0.018,
            colour,
            "Fork",
            8,
        )
        b.rod((s * 0.052, -AXLE, R), (s * 0.071, -0.638, 0.763), 0.009, STEEL, "Rack", 6)
        b.rod((s * 0.082, -0.751, 0.76), (s * 0.061, -0.294, 0.76), 0.012, STEEL, "Rack", 6)
        b.disc((s * 0.065, -AXLE, R), 0.025, 0.019, BRASS, 10, (0, 90, 0), "Nut")
        shift = 0.144 * s
        b.rod((s * 0.077, -0.067, 0.29), (s * 0.092, -0.067 + shift, 0.29 + 0.054 * s), 0.016, BELL, "Crank")
        b.box((s * 0.138, -0.067 + shift, 0.29 + 0.054 * s), (0.138, 0.076, 0.029), RUBBER, 0.011, "Pedal")
    for u, v in [
        ((0, -0.067, 0.29), (0, -0.302, 0.84)),
        ((0, -0.067, 0.29), (0, 0.371, 0.673)),
        ((0, 0.392, 0.643), (0, 0.275, 0.931)),
    ]:
        b.rod(u, v, 0.029, colour, "Frame", 10)
    for z in (0, 0.051):
        b.tube(
            [(0, -0.201, 0.629 - z), (0, -0.086, 0.582 - z), (0, 0.114, 0.61 - z), (0, 0.336, 0.779 - z)],
            0.014,
            colour,
            "Twin tube",
            8,
        )
    b.rod((0, -0.286, 0.819), (0, -0.321, 0.924), 0.018, BELL, "Seat post")
    b.ball((0, -0.292, 0.934), (0.112, 0.156, 0.046), EBONY, "Leather saddle", 12, 6)
    b.rod((0, 0.311, 0.796), (0, 0.226, 1.084), 0.018, BELL, "Quill")
    b.rod((0, 0.226, 1.078), (0, 0.341, 1.081), 0.021, BELL, "Stem")
    b.tube(
        [
            (-0.279, 0.192, 1.119),
            (-0.213, 0.298, 1.105),
            (-0.143, 0.341, 1.086),
            (0.143, 0.341, 1.086),
            (0.213, 0.298, 1.105),
            (0.279, 0.192, 1.119),
        ],
        0.016,
        BELL,
        "Bar",
        8,
    )
    for s in (-1, 1):
        b.rod((0.264 * s, 0.211, 1.114), (0.299 * s, 0.116, 1.14), 0.027, EBONY, "Grip")
    b.ball((0.128, 0.334, 1.119), 0.043, BRASS, "Bell", 10, 6)
    b.disc((0.057, -0.067, 0.29), 0.112, 0.032, colour, 20, (0, 90, 0), "Chain guard")
    b.tube(
        [
            (0.041, -0.067, 0.393),
            (0.041, -0.55, 0.389),
            (0.041, -0.576, 0.339),
            (0.041, -0.532, 0.299),
            (0.041, -0.08, 0.187),
        ],
        0.011,
        RUBBER,
        "Chain",
        6,
    )
    b.box((0, -0.554, 0.764), (0.144, 0.399, 0.026), BELL, 0.009, "Carrier", segs=1)
    b.rod((-0.036, -0.188, 0.337), (-0.191, -0.279, 0.004), 0.013, STEEL, "Stand", 6)
    if basket:
        pannier(b)
    else:
        b.rod((0, 0.359, 0.756), (0, 0.481, 0.831), 0.035, STEEL, "Headlamp")
        b.rod((0, 0.481, 0.831), (0, 0.545, 0.831), 0.065, LAMP, "Lens", 16)
        b.box((0, -0.561, 0.891), (0.247, 0.327, 0.216), PLUM, 0.044, "Pack")
        b.box((0, -0.561, 0.992), (0.268, 0.338, 0.074), WALNUT, 0.026, "Flap")
    b.barrier((0, 0, 0.483), (0.438, 1.789, 0.993))
    b.save(poses=poses)


def wheels():
    cycle("ParcelBike", RUBY, [(139.75, Y - 9.973, Z, 73, 1), (139.75, Y + 6.412, Z, -77, 0.951)], True)
    cycle("CityBike", FERN, [(139.797, Y - 8.671, Z, -107, 0.968), (139.83, Y + 7.682, Z, 103, 1)], False)


def arcade():
    b = Block("PostBag", "Eastside")
    # Cast post box, open slot, brass handle, cast pillar flutes and collection schedule.
    b.spin(
        (0, 0, 0),
        [
            (0, 0),
            (0.414, 0),
            (0.417, 0.117),
            (0.391, 0.152),
            (0.336, 0.21),
            (0.318, 1.174),
            (0.359, 1.214),
            (0.359, 1.278),
            (0.311, 1.311),
            (0.287, 1.387),
            (0.121, 1.442),
            (0, 1.449),
        ],
        LAGOON,
        "Cast box",
        32,
    )
    for z, r in [(0.115, 0.423), (0.186, 0.361), (0.288, 0.333), (1.213, 0.365), (1.273, 0.369)]:
        b.disc((0, 0, z), r, 0.019, BRASS, 32, name="Bead")
    for j in range(14):
        a = (j + 1) * 2 * pi / 15
        b.disc((-0.318 * cos(a), 0.318 * sin(a), 0.653), 0.013, 0.697, STEEL, 6, name="Flute")
    b.box((-0.299, 0, 0.678), (0.115, 0.435, 0.776), NIGHT, 0.041, "Door")
    b.box((-0.366, 0, 0.678), (0.036, 0.379, 0.686), LAGOON, 0.017, "Door panel")
    b.box((-0.391, 0, 0.659), (0.026, 0.286, 0.174), BRASS, 0.007, "Frame")
    b.label_face("post", (-0.407, 0, 0.659), (-1, 0, 0), 0.271, 0.132)
    b.box((-0.356, 0, 1.093), (0.131, 0.437, 0.136), GILT, 0.013, "Slot")
    b.box((-0.429, 0, 1.084), (0.036, 0.381, 0.068), INK, name="Mouth")
    b.box((-0.406, 0, 1.176), (0.209, 0.457, 0.044), LAGOON, 0.017, "Hood", rot=(0, -11, 0))
    b.rod((-0.37, -0.124, 0.467), (-0.429, -0.124, 0.467), 0.031, BRASS, "Lock", 12)
    b.barrier((0, 0, 0.674), (0.734, 0.754, 1.438))
    b.save(poses=[(143.315, Y - 15.617, Z, 16, 1)])


def racks():
    b = Block("CycleHoop")
    for s in (-1, 1):
        v = s * 0.649
        for i in (-1, 1):
            y = v + i * 0.35
            x = -0.117
            b.tube(
                [
                    (x - 0.394, y, 0.026),
                    (x - 0.394, y, 0.603),
                    (x - 0.351, y, 0.689),
                    (x - 0.29, y, 0.731),
                    (x + 0.29, y, 0.731),
                    (x + 0.351, y, 0.689),
                    (x + 0.394, y, 0.603),
                    (x + 0.394, y, 0.026),
                ],
                0.029,
                LAGOON,
                "Hoop",
                8,
            )
            for j in [-1, 1]:
                b.disc((x + j * 0.394, y, 0.033), 0.088, 0.069, NIGHT, 10, name="Mounting plate")
                b.disc((x + j * 0.394, y, 0.49), 0.032, 0.088, GILT, 10, name="Marker")
            b.barrier((x, y, 0.356), (0.847, 0.062, 0.759))
        b.box((0, v, 0.002), (1.781, 0.068, 0.009), STEEL, name="Parking guide")
    b.save(poses=[(139.804, Y + y, Z) for y in (-9.322, 7.057)])


def fig():
    from atelier import tint
    from reception import EBONY
    from mathutils import Vector

    b = Block("Ficus")
    rng = Random(5257)
    greens = ("644126", "955b41", "175850", "2d7861", "81ad68", "c4d576", "fff3bc")
    palette = [Vector(tint(c)) for c in greens]
    b.barrier((0, 0, 0.583), (1.116, 1.116, 1.181))
    b.spin(
        (0, 0, 0),
        [
            (0, 0),
            (0.471, 0.001),
            (0.526, 0.151),
            (0.418, 0.251),
            (0.661, 0.437),
            (0.641, 0.626),
            (0.721, 0.681),
            (0.715, 0.842),
            (0.61, 0.842),
            (0.608, 0.739),
            (0, 0.739),
        ],
        PEARL,
        "Urn",
        24,
    )
    b.disc((0, 0, 0.742), 0.606, 0.047, EBONY, 24, name="Soil")
    for z, r in ((0.213, 0.467), (0.683, 0.723), (0.805, 0.729)):
        b.disc((0, 0, z), r, 0.041, LAGOON, 24, name="Glaze line")
    branch(
        b,
        rng,
        palette,
        [(0, 0, 0.716), (-0.024, 0.041, 1.918), (0.074, -0.04, 2.503), (0.016, 0.064, 3.371)],
        [0.176, 0.12, 0.105, 0.066],
    )
    for i in range(6):
        a = i * 2.399
        p = (0.739 * cos(a), 0.758 * sin(a), 2.701 + 0.114 * i)
        branch(
            b,
            rng,
            palette,
            [(0, 0, 1.776 + 0.167 * i), (0.471 * cos(a), 0.471 * sin(a), p[2] - 0.283), p],
            [0.085, 0.051, 0.031],
        )
        cloud(b, rng, p, (0.569, 0.574, 0.61), palette, 2, 7)
    cloud(b, rng, (0, 0, 3.591), (0.961, 0.896, 0.833), palette, 2, 11)
    b.save(
        poses=[
            (139.896, Y + y, Z, j * 83, 0.944 + j * 0.027) for j, y in enumerate([-16.703, -4.286, 3.899, 16.588])
        ]
    )
