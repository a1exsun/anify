"""Analogue photography lab. The exhibition was shot in the playable city."""

from math import pi, sin, cos
from random import Random
from atelier import Block, finish, glow, metal, WHITE, INK, GOLD, CREAM, tabletop
from tower import SABLE, BRASS, STEEL, PEARL, LAMP
from mews import address, WALNUT, TOFFEE, GRIT, BLACK, WARM, SAGE
from terminus import PANE
import lib

DARK = finish("satin", "161e24")
LEATHER = finish("cloth", "50312b")
FRAME = finish("oak", "3a2527")
GLASS = metal("28485c")
BLUE = "457f9e"
DEEP = "101c29"
SLIP = "fff8df"
LIME = finish("satin", "458375")
VERMILION = finish("cloth", "9f282a")
T = 1.01


def exhibition():
    b = Block("Exposure", "Sunroom")
    b.box((4.225, -3.189, 1.86), (0.072, 5.652, 3.597), FRAME, 0.013, "Wall lining")
    for j in range(12):
        y = -5.155 + (j % 4) * 1.311
        z = 2.491 - (j // 4) * 0.864
        b.box((4.162, y, z), (0.087, 1.174, 0.814), BRASS, 0.012, "Frame")
        b.box((4.117, y, z), (0.056, 1.142, 0.771), DARK, 0.009, "Edge")
        b.box((4.09, y, z), (0.018, 1.098, 0.721), SLIP, name="Border")
        b.label_face("print" + str(j), (4.075, y, z + 0.043), (-1, 0, 0), 1.011, 0.604, kind="Glow")
        b.label_face("caption" + str(j), (4.074, y, z - 0.301), (-1, 0, 0), 0.744, 0.09)
    b.box((4.091, -3.185, 3.297), (0.083, 3.745, 0.731), BRASS, 0.016, "Lintel")
    b.label_face("title", (4.041, -3.185, 3.297), (-1, 0, 0), 3.692, 0.695)
    b.box((4.013, -3.19, 0.263), (0.416, 5.754, 0.526), LEATHER, 0.022, "Seat")
    b.barrier((4.029, -3.194, 1.639), (0.402, 5.755, 3.21))
    for j in range(5):
        b.box((3.945, -5.467 + j * 1.138, 0.513), (0.468, 1.098, 0.128), VERMILION, 0.045, "Velvet")
    for j in range(4):
        y = -5.155 + 1.311 * j
        b.rod((3.811, y, 3.708), (3.811, y, 3.441), 0.024, DARK, "Track")
        b.disc((3.898, y, 3.411), 0.118, 0.248, BLACK, 16, (0, -58, 0), "Light")
        b.disc((3.992, y, 3.347), 0.107, 0.053, LAMP, 16, (0, -58, 0), "Lamp")
    b.lamp((3.04, -3.387, 2.223), 67, 3.919, (1, 0.91, 0.72))
    b.save(poses=[address(0)])


def film(b, x, y, z, i, w=0.151):
    b.box(
        (x, y, z + 0.64 * w),
        (w, 0.86 * w, 1.28 * w),
        ("f4ad3e", "23585a", "a24132", "5d4476")[i],
        0.004,
        "Film carton",
        segs=1,
    )
    b.label_face("roll" + str(i), (x, y + 0.43 * w + 0.002, z + 0.636 * w), (0, 1, 0), w * 0.998, 1.268 * w)


def lens(b, x, y, z, size, reach):
    for i, (u, a, h, c) in enumerate(
        (
            (0.08, 1.16, 0.19, DARK),
            (0.278, 1.05, 0.236, STEEL),
            (0.601, 1, 0.479, BLACK),
            (0.836, 0.946, 0.091, BRASS),
            (0.919, 1.013, 0.163, DARK),
            (0.994, 0.886, 0.016, STEEL),
            (1.002, 0.799, 0.019, DEEP),
            (1.013, 0.688, 0.022, GLASS),
            (1.028, 0.494, 0.011, BLUE),
            (1.038, 0.39, 0.018, DEEP),
        )
    ):
        b.disc((x, y + u * reach, z), a * size, reach * h, c, 24, (90, 0, 0), "Objective")
    b.ball(
        (x - 0.236 * size, y + reach * 1.058, z + 0.34 * size),
        (0.132 * size, 0.029 * size, 0.111 * size),
        LAMP,
        "Coating",
        8,
        4,
    )
    for j in range(18):
        a = j * pi / 9
        b.rod(
            (x + size * cos(a), y + 0.397 * reach, z + size * sin(a)),
            (x + size * cos(a), y + 0.761 * reach, z + size * sin(a)),
            size * 0.023,
            STEEL,
            "Focus",
            4,
        )


def reflex(b, x, y, z, i):
    c = (DARK, LEATHER, LIME)[i]
    b.box((x, y, z + 0.086), (0.269, 0.095, 0.168), c, 0.015, "Body")
    for v in (0.018, 0.16):
        b.box((x, y, z + v), (0.272, 0.097, 0.033), STEEL, 0.006, "Trim")
    b.box((x + 0.108, y + 0.042, z + 0.087), (0.056, 0.067, 0.124), DARK, 0.015, "Grip")
    if i != 1:
        b.shape(
            [
                (x + u, y - 0.044, z + h)
                for u, h in ((-0.091, 0.159), (-0.059, 0.216), (0.031, 0.216), (0.059, 0.159))
            ],
            (0, 0.091, 0),
            DARK,
            "Prism",
            0.004,
        )
        b.label_face("brand" + str(i), (x - 0.013, y + 0.049, z + 0.19), (0, 1, 0), 0.087, 0.037, kind="Glow")
    else:
        b.box((x - 0.083, y + 0.045, z + 0.142), (0.062, 0.017, 0.038), DARK, 0.004, "Rangefinder")
        b.box((x - 0.083, y + 0.055, z + 0.142), (0.051, 0.007, 0.027), GLASS, name="Finder")
    b.disc((x + 0.091, y, z + 0.19), 0.028, 0.033, BLACK, 14, name="Advance")
    b.disc((x + 0.091, y, z + 0.214), 0.017, 0.014, BRASS, 14, name="Shutter")
    b.disc((x - 0.108, y, z + 0.186), 0.018, 0.023, STEEL, 14, name="Rewind")
    lens(b, x - 0.012, y + 0.043, z + 0.089, 0.065, 0.136 if i != 1 else 0.081)


def counter():
    b = Block("SunLab", "Sunroom")
    x, y = -0.631, -4.82
    b.wall((x, y, 0.499), (5.88, 0.938, 0.973), FRAME, 0.026, "Counter")
    tabletop(b.box((x, y, T - 0.053), (6.016, 1.017, 0.106), PEARL, 0.011, "Ivory"), 0.073)
    for j in range(4):
        b.box((x - 2.16 + j * 1.444, y + 0.474, 0.573), (1.371, 0.043, 0.56), SABLE, 0.017, "Panel")
        b.label_face(
            "negative" + str(j), (x - 2.16 + j * 1.444, y + 0.502, 0.573), (0, 1, 0), 0.77, 0.481, kind="Glow"
        )
    b.label_face("process", (x, -6.115, 2.658), (0, 1, 0), 3.738, 1.169, kind="Glow")
    b.box((x, -6.146, 2.658), (3.832, 0.051, 1.25), BLACK, 0.021, "Board")
    for i in range(3):
        u = x + 0.86 * (i - 1)
        b.box((u, y + 0.051, T + 0.067), (0.723, 0.46, 0.134), FRAME, 0.012, "Plinth")
        b.box((u, y + 0.051, T + 0.142), (0.647, 0.401, 0.028), SABLE, 0.011, "Felt")
        b.label_face("glass" + str(i), (u, y + 0.283, T + 0.071), (0, 1, 0), 0.26, 0.109)
        reflex(b, u, y + 0.021, T + 0.156, i)
    for s in (-1, 1):
        u = x + s * 2.17
        for j in range(3):
            b.box(
                (u, y - 0.123 * j + 0.088, T + 0.106 * j + 0.054),
                (1.254, 0.761 - 0.246 * j, 0.108),
                WALNUT,
                0.012,
                "Riser",
            )
            for k in range(5):
                film(b, u + (k - 2) * 0.227, y + 0.336 - 0.248 * j, T + 0.108 + 0.106 * j, (j + (s == 1)) % 4)
    # Workshop shelves and hanging negatives above the enlarger.
    for h in (1.035, 1.924):
        b.box((x, -5.941, h), (5.417, 0.329, 0.084), TOFFEE, 0.006, "Shelf")
    for k in range(20):
        film(b, x + (k - 9.5) * 0.238, -5.921, 1.077, (k // 5) % 4, 0.212)
    for s in (-1, 1):
        b.box((x + s * 2.624, -5.936, 1.271), (0.07, 0.29, 1.368), WALNUT, name="Side")
    b.lamp((x, -4.44, 2.538), 68, 3.874)
    b.save(poses=[address(0)])


def bellows():
    b = Block("FieldCamera", "Sunroom")
    x, y = 2.159, -1.129
    for j in range(3):
        a = pi * 2 * j / 3 + 0.3

        def p(r, z, side=0):
            return (x + r * cos(a) - side * sin(a), y + r * sin(a) + side * cos(a), z)

        b.rod(p(0.061, 1.248), p(0.542, 0.056), 0.027, SABLE, "Leg", 8)
        b.rod(p(0.519, 0.101), p(0.569, 0.011), 0.036, DARK, "Foot", 8)
        for s in (-1, 1):
            b.rod(p(0.071, 1.241, s * 0.038), p(0.374, 0.457, s * 0.038), 0.019, TOFFEE, "Flitch", 6)
        b.rod(p(0.366, 0.47, -0.073), p(0.366, 0.47, 0.073), 0.023, BRASS, "Clamp")
        b.rod(p(0.335, 0.56), p(0, 0.437), 0.009, BRASS, "Brace")
    b.barrier((x, y, 0.831), (1.082, 1.061, 1.712))
    b.disc((x, y, 1.24), 0.153, 0.107, WALNUT, 18, name="Head")
    b.disc((x, y, 1.292), 0.119, 0.091, BRASS, 18, name="Pan")
    b.box((x, y, 1.377), (0.53, 0.606, 0.104), TOFFEE, 0.017, "Bed")
    for s in (-1, 1):
        b.box((x + s * 0.218, y, 1.407), (0.031, 0.627, 0.066), BRASS, 0.008, "Gear")
        b.box((x, y + s * 0.217, 1.589), (0.437, 0.066, 0.381), WALNUT, 0.012, "Standard")
        b.box((x, y + s * 0.25, 1.589), (0.362, 0.029, 0.314), TOFFEE, 0.007, "Standard")
        b.disc((x + 0.247 * s, y + 0.217, 1.593), 0.061, 0.058, BRASS, 12, (0, 90, 0), "Pin")
        b.disc((x + 0.244 * s, y - 0.244, 1.416), 0.047, 0.052, BLACK, 12, (0, 90, 0), "Wheel")
    b.box((x, y - 0.264, 1.601), (0.308, 0.015, 0.253), DARK, 0.008, "Ground glass")
    b.label_face("brand0", (x, y - 0.275, 1.601), (0, -1, 0), 0.234, 0.093)
    for j in range(13):
        b.box((x, y - 0.163 + j * 0.027, 1.587), (0.382, 0.023, 0.349), LEATHER, 0.009, "Bellows", segs=1)
        b.box((x, y - 0.15 + j * 0.027, 1.587), (0.342, 0.019, 0.311), DARK, name="Gusset")
    lens(b, x, y + 0.26, 1.593, 0.124, 0.169)
    b.tube(
        [
            (x - 0.207, y + 0.231, 1.581),
            (x - 0.356, y + 0.154, 1.308),
            (x - 0.379, y + 0.119, 1.209),
            (x - 0.416, y + 0.081, 1.166),
        ],
        0.008,
        INK,
        "Release",
        6,
    )
    b.ball((x - 0.417, y + 0.083, 1.139), (0.034, 0.037, 0.068), DARK, "Bulb")
    # In the opposite window show paper prints on a wire.
    for z in (0.863, 1.421, 1.977):
        b.rod((-3.98, -0.327, z), (-1.154, -0.327, z), 0.009, WALNUT, "Line", 6)
    for j in range(12):
        v = -3.654 + (j % 4) * 0.704
        z = 1.786 - (j // 4) * 0.557
        b.box((v, -0.319, z), (0.553, 0.011, 0.382), SLIP, name="Contact print")
        for s in (-1, 1):
            b.label_face("print" + str(j), (v, -0.319 + 0.008 * s, z), (0, s, 0), 0.493, 0.319)
        b.box((v, -0.318, z + 0.177), (0.03, 0.049, 0.103), TOFFEE, 0.004, "Peg", rot=(0, -8, 0))
    for v in (-3.98, -1.154):
        b.rod((v, -0.327, 0.363), (v, -0.327, 2.53), 0.022, WALNUT, "Pole")
    b.barrier((-2.56, -0.326, 1.21), (2.849, 0.063, 2.442))
    b.save(poses=[address(0)])
