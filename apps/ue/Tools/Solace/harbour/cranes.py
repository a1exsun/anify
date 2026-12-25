"""Shelf of little seaside friends. The fingers, drive, return bins and toys are separate editable parts."""

from math import pi, sin, cos, radians
from random import Random
from atelier import Block, finish, metal, glow
from mathutils import Vector, Matrix
from breakers import HALL, D, INDIGO, RUBY, LEMON, AQUA, PALE, SAFFRON, TEAL, GARNET, BOTTLE, CHROME, BRASS, WOOD
from terminus import PANE
import lib

EYE = "132434"
PEACH = "f89479"
FEET = "ed9b3d"
BLACK = metal("263445")
ECRU = "fff3c6"
MINT = "69c7b8"
CLOVER = "81b34a"
MULBERRY = "953f60"
SPOTS = [(6.589, v, 0) for v in (-4.801, -3.351, 3.351, 4.801)]


def local(a):
    x, y, theta = a
    return HALL[0] + x, HALL[1] + y, HALL[2] + 0.023, theta, 1


def toy(b, centre, size, turn, bird, back):
    basis = Matrix.Rotation(radians(turn), 3, "Z")

    def p(x, y, z):
        return Vector(centre) + (basis @ Vector((x, y, z))) * size

    def puff(pos, dims, skin, label, tilt=(0, 0, 0), n=8, m=5):
        ob = lib.sphere((0, 0, 0), tuple(r * size for r in dims), "Blank", n, m)
        lib.move([ob], p(*pos), rot=(tilt[0], tilt[1], turn + tilt[2]))
        return b.dress(ob, skin, label)

    if bird:
        puff((0.052, 0, 0.84), (0.665, 0.719, 0.858), back, "Tuxedo", n=10, m=7)
        puff((-0.194, 0, 0.774), (0.523, 0.614, 0.649), ECRU, "Belly")
        puff((-0.016, 0, 1.443), (0.732, 0.751, 0.699), back, "Crown", n=11, m=7)
        puff((-0.649, 0, 1.22), (0.331, 0.237, 0.105), FEET, "Bill", (0, -6, 0))
        for s in (-1, 1):
            puff((-0.442, s * 0.246, 1.382), (0.337, 0.358, 0.458), ECRU, "Mask", (s * 11, 0, 0))
            puff((0.168, s * 0.701, 0.902), (0.284, 0.183, 0.568), back, "Flipper", (s * 32, 20, 0))
            puff((-0.291, s * 0.318, 0.102), (0.364, 0.249, 0.121), FEET, "Foot")
    else:
        puff((0.19, 0, 0.779), (0.886, 0.673, 0.781), back, "Seal", n=10, m=7)
        puff((0, 0, 1.375), (0.743, 0.773, 0.743), back, "Head", n=11, m=7)
        for s in (-1, 1):
            puff((-0.604, s * 0.12, 1.25), (0.243, 0.182, 0.176), ECRU, "Muzzle")
            puff((0.876, s * 0.22, 0.224), (0.476, 0.241, 0.17), back, "Tail", (0, -20, s * 16))
            puff((-0.109, s * 0.697, 0.404), (0.458, 0.313, 0.168), back, "Flipper", (-s * 21, 0, s * 24))
        puff((-0.854, 0, 1.377), (0.071, 0.104, 0.064), EYE, "Nose")
    for s in (-1, 1):
        x = -0.749 if bird else -0.677
        puff((x, s * 0.249, 1.481), (0.061, 0.069, 0.092), EYE, "Eye")
        puff((x - 0.053, s * 0.248, 1.517), (0.015, 0.021, 0.025), PALE, "Catch", n=5, m=3)
        puff((x + 0.137, s * 0.452, 1.31), (0.043, 0.109, 0.064), PEACH, "Blush", (0, 0, -s * 31), n=6, m=4)


def trim(b, paint):
    b.barrier((0, 0, 1.077), (1.208, 1.351, 2.262))
    b.box((0.093, 0, 0.366), (0.906, 1.327, 0.731), paint, 0.039, "Case")
    b.box((0.093, 0, 0.069), (0.954, 1.361, 0.116), INDIGO, 0.013, "Foot")
    b.box((0.093, 0, 0.727), (0.979, 1.352, 0.072), ECRU, 0.016, "Sill")
    b.box((0.476, 0, 1.393), (0.071, 1.31, 1.326), MINT, name="Back")
    b.box((0.066, 0, 1.991), (0.991, 1.361, 0.248), INDIGO, 0.029, "Head")
    b.box((-0.439, 0, 2.036), (0.146, 1.37, 0.612), paint, 0.049, "Lightbox")
    b.label_face("catch", (-0.515, 0, 2.04), (-1, 0, 0), 1.11, 0.544, kind="Glow")
    for s in (-1, 1):
        y = 0.643 * s
        b.box((0.031, y, 1.322), (0.946, 0.027, 1.206), PANE, name="Side")
        for x in (-0.406, 0.454):
            b.box((x, y, 1.309), (0.078, 0.076, 1.274), paint, 0.017, "Post", segs=1)
            b.box((x - 0.032, y + s * 0.032, 1.309), (0.024, 0.023, 1.193), TEAL, name="Tube")
        b.rod((-0.143, s * 0.579, 1.732), (-0.143, -s * 0.016, 1.732), 0.026, CHROME, "Rail")
        b.box((0.067, y, 1.875), (0.909, 0.092, 0.064), SAFFRON, name="Header")
        b.disc((-0.409, s * 0.49, 0.451), 0.088, 0.029, BRASS, 18, (0, -90, 0), "Rosette")
        b.roundel("coin", (-0.426, s * 0.49, 0.451), (-1, 0, 0), 0.079, sides=18)
    b.box((-0.391, 0, 1.283), (0.022, 1.216, 0.983), PANE, name="Case light")
    b.box((-0.499, 0, 0.811), (0.437, 1.309, 0.137), ECRU, 0.027, "Console")
    b.box((-0.498, 0, 0.743), (0.431, 1.297, 0.038), INDIGO, name="Seam")
    # Slot, joystick and the two coloured drop buttons.
    b.box((-0.418, 0, 0.39), (0.187, 0.636, 0.476), INDIGO, 0.054, "Return")
    b.box((-0.517, 0, 0.399), (0.016, 0.552, 0.308), BLACK, 0.013, "Chute")
    b.box((-0.543, 0, 0.536), (0.04, 0.543, 0.053), CHROME, 0.012, "Lip")
    b.disc((-0.56, -0.271, 0.899), 0.113, 0.044, INDIGO, 18, name="Base")
    b.disc((-0.56, -0.271, 0.992), 0.027, 0.168, CHROME, 10, name="Stick")
    b.ball((-0.56, -0.271, 1.082), 0.079, RUBY, "Knob")
    for j in range(2):
        y = 0.119 + 0.221 * j
        b.disc((-0.546, y, 0.891), 0.089, 0.033, INDIGO, 14, name="Base")
        b.disc((-0.546, y, 0.923), 0.071, 0.044, SAFFRON if j else GARNET, 14, name="Drop", bevel=0.008)


def cabinet():
    b = Block("Claw", "Gala")
    trim(b, RUBY)
    b.save(poses=list(map(local, SPOTS)))


def prizes(b, i, bird):
    rng = Random(131 + i)
    y = [0.283, -0.211, 0.107, -0.146][i]
    # Retractor and slack feed.
    b.box((-0.143, y, 1.752), (0.198, 0.212, 0.116), BOTTLE, 0.019, "Truck")
    b.disc((-0.143, y, 1.613), 0.041, 0.229, CHROME, 10, name="Reel")
    b.disc((-0.143, y, 1.513), 0.093, 0.138, LEMON, 12, name="Motor", r2=0.063)
    for j in range(3):
        a = 2 * pi * j / 3
        pts = [
            (-0.143 + r * cos(a), y + r * sin(a), z)
            for r, z in ((0.034, 1.48), (0.142, 1.409), (0.187, 1.278), (0.146, 1.23), (0.104, 1.215))
        ]
        b.tube(pts, 0.016, CHROME, "Claw", 7)
        b.ball(pts[1], 0.029, RUBY, "Joint", 8, 4)
        b.ball(pts[-1], 0.021, BLACK, "Tip", 7, 4)
    b.tube(
        [
            (-0.122 + 0.036 * cos(j * 0.897), y + 0.073 + 0.036 * sin(j * 0.897), 1.77 - j * 0.006)
            for j in range(37)
        ],
        0.007,
        INDIGO,
        "Cable",
        5,
    )
    for j in range(5):
        if not j % 2 or j % 4 == 1:
            u = 0.218
        else:
            u = 0.063
        toy(
            b,
            (u, -0.461 + j * 0.227, 0.766),
            0.125,
            rng.uniform(-36, 36),
            not bird if j == 2 else bird,
            rng.choice([INDIGO, "176d86", MULBERRY]) if bird else rng.choice(["9cc5bb", "deb788", "b8c4d6"]),
        )
    for j in range(3):
        toy(
            b,
            (-0.131, (j - 1) * 0.383, 0.766),
            0.151,
            rng.uniform(-22, 22),
            bird,
            [INDIGO, MULBERRY, "305782"][j] if bird else ["7abcca", "e8be90", "f0a881"][j],
        )


def plush():
    b = Block("Puffins", "Gala")
    prizes(b, 0, True)
    b.save(poses=list(map(local, SPOTS[::2])))


def seals():
    b = Block("SealPups", "Gala")
    prizes(b, 1, False)
    b.save(poses=list(map(local, SPOTS[1::2])))
