"""Moor's bar. Lever groups, manometer, steam wands, conical grinders and ceramic cup sets."""

from math import cos, sin, pi
from random import Random
from mathutils import Vector
from atelier import Block, finish, metal, INK, TEAL, tabletop
from tower import PEARL, OCHRE, SABLE, PAPER, LAMP, BRASS, STEEL, JADE
from shopfront import MOOR, COBALT, MAPLE, DUCK
from galette import COPPER, shades
from reception import PATINA, EBONY, WALNUT, HIDE, service
import lib

ESTATE = metal("266460")
AQUA = finish("satin", "74c8b1")
CHINA = finish("satin", "ffebd5")
IRON = metal("26313a")
GRAIN = finish("oak", "a2653d")


def demitasse(b, x, y, h, paint, *, full=False, handle=pi / 2):
    b.spin(
        (x, y, h),
        [
            (0, 0),
            (0.049, 0),
            (0.051, 0.019),
            (0.065, 0.026),
            (0.083, 0.061),
            (0.089, 0.106),
            (0.082, 0.106),
            (0.076, 0.065),
            (0.058, 0.032),
            (0, 0.032),
        ],
        paint,
        "Cup",
        16,
    )
    b.spin((x, y, h), [(0.088, 0.091), (0.09, 0.091), (0.091, 0.097), (0.088, 0.097)], BRASS, "Edge", 16)
    if full:
        b.roundel("latte", (x, y, h + 0.095), (0, 0, 1), 0.086, sides=24)
    path = []
    for i in range(11):
        t = pi * (i / 10)
        m = 0.073 + 0.05 * sin(t) - 0.012 * (i / 10)
        path.append((x + m * cos(handle), y + m * sin(handle), h + 0.063 + 0.029 * cos(t)))
    b.tube(path, 0.011, paint, "Loop", 7)


def china(b, x, y, h, paint=CHINA, theta=pi / 2):
    b.spin(
        (x, y, h),
        [
            (0, 0),
            (0.064, 0),
            (0.119, 0.012),
            (0.139, 0.024),
            (0.138, 0.031),
            (0.119, 0.021),
            (0.063, 0.011),
            (0, 0.011),
        ],
        paint,
        "Saucer",
        24,
    )
    demitasse(b, x, y, h + 0.011, paint, full=True, handle=theta)
    a = theta + 0.99
    x += 0.101 * cos(a)
    y += 0.101 * sin(a)
    c = Vector((x, y, h + 0.029))
    q = Vector((-sin(a), cos(a), 0.12))
    b.rod(c - q * 0.074, c + q * 0.095, 0.006, BRASS, "Spoon", 7)
    b.ball(c + q * 0.095, (0.016, 0.017, 0.005), BRASS, "Bowl", 10, 5)


def espresso(b, x, y, z):
    def box(p, size, paint, bevel, name):
        b.box(Vector((x, y, z)) + Vector(p), size, paint, bevel, name)

    for i in (-1, 1):
        for j in (-1, 1):
            b.disc((x + 0.261 * i, y + 0.537 * j, z + 0.032), 0.041, 0.064, EBONY, 10, name="Foot")
    box((0, 0, 0.105), (0.673, 1.276, 0.091), STEEL, 0.021, "Plinth")
    box((-0.168, 0, 0.325), (0.313, 1.268, 0.484), ESTATE, 0.049, "Boiler")
    box((-0.008, 0, 0.486), (0.619, 1.299, 0.231), ESTATE, 0.061, "Cap")
    box((0.123, 0, 0.15), (0.39, 1.106, 0.022), IRON, 0.006, "Sink")
    for j in range(26):
        box((0.122, (j - 12.5) * 0.042, 0.161), (0.396, 0.009, 0.008), STEEL, 0, "Rib")
    box((-0.001, 0, 0.58), (0.563, 1.239, 0.061), BRASS, 0.021, "Lip")
    box((0.294, 0, 0.473), (0.037, 1.176, 0.146), IRON, 0.016, "Panel")
    box((-0.323, 0, 0.33), (0.031, 1.074, 0.346), COPPER, 0.014, "Back")
    b.roundel("seal", (x - 0.342, y, z + 0.334), (-1, 0, 0), 0.149)
    for j in range(2):
        s = 1 - 2 * j
        v = y + 0.267 * s
        b.disc((x + 0.206, v, z + 0.366), 0.098, 0.067, BRASS, 24, name="Group")
        b.disc((x + 0.206, v, z + 0.323), 0.071, 0.034, STEEL, 24, name="Head")
        b.rod((x + 0.208, v, z + 0.323), (x + 0.391, v + 0.081 * s, z + 0.312), 0.017, STEEL, "Arm")
        b.rod(
            (x + 0.313, v + 0.05 * s, z + 0.317), (x + 0.505, v + 0.134 * s, z + 0.302), 0.026, EBONY, "Handle", 12
        )
        for k in (-1, 1):
            b.rod(
                (x + 0.2, v + 0.03 * k, z + 0.319), (x + 0.207, v + 0.029 * k, z + 0.282), 0.011, PATINA, "Nozzle"
            )
        for k in range(4):
            u = v + 0.063 * (k - 1.5)
            b.rod((x + 0.306, u, z + 0.466), (x + 0.327, u, z + 0.466), 0.027, STEEL, "Key")
            b.rod(
                (x + 0.327, u, z + 0.466), (x + 0.33, u, z + 0.466), 0.017, LAMP if k == j else EBONY, "Indicator"
            )
        u = y + 0.533 * s
        b.rod((x + 0.307, u, z + 0.478), (x + 0.375, u, z + 0.478), 0.061, BRASS, "Valve", 16)
        b.rod((x + 0.352, u, z + 0.478), (x + 0.423, u, z + 0.478), 0.068, EBONY, "Knob", 16)
        b.rod((x + 0.419, u, z + 0.478), (x + 0.425, u, z + 0.478), 0.024, BRASS, "Pin", 12)
        b.tube(
            [
                (x + 0.182, u, z + 0.393),
                (x + 0.182, u, z + 0.348),
                (x + 0.19, u + 0.086 * s, z + 0.307),
                (x + 0.223, u + 0.119 * s, z + 0.205),
                (x + 0.218, u + 0.119 * s, z + 0.171),
            ],
            0.014,
            STEEL,
            "Steam wand",
        )
        for t in (-1, 1):
            b.rod(
                (x + 0.266 * s, y + 0.586 * t, z + 0.608),
                (x + 0.266 * s, y + 0.586 * t, z + 0.659),
                0.011,
                STEEL,
                "Upright",
            )
        b.rod((x + 0.266 * s, y - 0.586, z + 0.656), (x + 0.266 * s, y + 0.586, z + 0.656), 0.011, STEEL, "Rail")
        b.rod((x - 0.266, y + 0.586 * s, z + 0.656), (x + 0.266, y + 0.586 * s, z + 0.656), 0.011, STEEL, "Cross")
        for k in range(4):
            demitasse(b, x + s * 0.103, y + 0.251 * (k - 1.5), z + 0.612, CHINA if k % 2 else AQUA, handle=j * pi)
    b.rod((x + 0.298, y, z + 0.49), (x + 0.338, y, z + 0.49), 0.08, BRASS, "Gauge", 24)
    b.roundel("bar", (x + 0.339, y, z + 0.49), (1, 0, 0), 0.067, sides=24)
    demitasse(b, x + 0.199, y + 0.268, z + 0.166, CHINA, handle=-pi / 2)


def grinder(b, x, y, h, skin):
    b.box((x, y, h + 0.03), (0.436, 0.301, 0.06), IRON, 0.018, "Tray")
    b.spin(
        (x - 0.064, y, h + 0.057),
        [(0, 0), (0.124, 0), (0.142, 0.139), (0.145, 0.264), (0.116, 0.347), (0.104, 0.391), (0, 0.391)],
        skin,
        "Mill",
    )
    b.disc((x - 0.064, y, h + 0.441), 0.154, 0.042, BRASS, 24, name="Setting")
    for i in range(16):
        a = 2 * pi * i / 16
        b.disc((x - 0.064 + 0.151 * cos(a), y + 0.151 * sin(a), h + 0.444), 0.009, 0.031, IRON, 5, name="Index")
    origin = (x - 0.064, y, h + 0.461)
    b.spin(origin, [(0.064, 0), (0.172, 0.152), (0.172, 0.312)], finish("plain", "ffffff", "Pane"), "Hopper")
    height = 0.207 if skin == IRON else 0.261
    b.spin(
        origin,
        [(0, 0), (0.061, 0), (0.166, 0.152), (0.166, height), (0, height + 0.023)],
        finish("oak", "763d27"),
        "Beans",
    )
    rng = Random(int(y * 273))
    for row in range(4):
        z = height - 0.033 * row
        r = 0.157 if z > 0.147 else 0.053 + 0.676 * z
        count = round(r * 114)
        for i in range(count):
            t = (i + row * 0.479) * 2 * pi / count
            tint = rng.choice(["572c1a", "88472c", "73321b", "ab6542", "603724"])
            b.ball(
                (origin[0] + r * cos(t), y + r * sin(t), origin[2] + z + rng.uniform(-0.004, 0.003)),
                (0.017, 0.018, 0.013),
                tint,
                "Roast",
                7,
                4,
            )
    b.disc((x - 0.064, y, h + 0.778), 0.181, 0.027, EBONY, 16, name="Cover")
    b.disc((x - 0.064, y, h + 0.795), 0.113, 0.01, BRASS, 16, name="Emblem")
    b.tube(
        [
            (x + 0.036, y, h + 0.274),
            (x + 0.134, y, h + 0.274),
            (x + 0.157, y, h + 0.231),
            (x + 0.157, y, h + 0.201),
        ],
        0.043,
        STEEL,
        "Spout",
    )
    b.spin(
        (x + 0.148, y, h + 0.061),
        [(0, 0), (0.063, 0), (0.076, 0.102), (0.07, 0.102), (0.057, 0.007), (0, 0.007)],
        STEEL,
        "Dosing tin",
        16,
    )


def blend(b, x, y, h, index):
    paint = [MAPLE, HIDE, finish("cloth", "e1c38e")][index]
    b.box((x, y, h + 0.178), (0.158, 0.247, 0.353), paint, 0.017, "Coffee bag", segs=1)
    b.box((x, y, h + 0.349), (0.12, 0.25, 0.047), paint, 0.014, "Shoulder", segs=1)
    b.box((x, y, h + 0.383), (0.045, 0.278, 0.061), paint, 0.014, "Fold", segs=1)
    b.box((x, y, h + 0.396), (0.051, 0.281, 0.015), PATINA, 0.004, "Clamp", segs=1)
    b.label_face("blend" + str(index), (x + 0.081, y, h + 0.171), (1, 0, 0), 0.227, 0.23)


def kettle(b, x, y, z):
    b.spin(
        (x, y, z),
        [(0, 0), (0.102, 0), (0.127, 0.034), (0.114, 0.127), (0.069, 0.188), (0.079, 0.201), (0, 0.196)],
        COPPER,
        "Kettle",
    )
    b.spin(
        (x, y, z + 0.193),
        [(0, 0), (0.074, 0), (0.072, 0.015), (0.028, 0.029), (0.017, 0.044), (0.029, 0.052), (0, 0.06)],
        EBONY,
        "Lid",
        16,
    )
    b.tube(
        [
            (x, y + d, z + h)
            for d, h in (
                (0.085, 0.056),
                (0.137, 0.042),
                (0.182, 0.073),
                (0.193, 0.135),
                (0.176, 0.187),
                (0.079, 0.231),
                (0.069, 0.218),
            )
        ],
        0.013,
        EBONY,
        "Grip",
    )
    b.tube(
        [
            (x, y - d, z + h)
            for d, h in (
                (0.103, 0.032),
                (0.174, 0.018),
                (0.199, 0.033),
                (0.207, 0.067),
                (0.214, 0.202),
                (0.235, 0.226),
                (0.26, 0.232),
            )
        ],
        0.012,
        COPPER,
        "Gooseneck",
    )


def bar():
    b = Block("Barista", "Brew")
    x = -6.868
    y = -1.618
    b.wall((x, y, 0.515), (1.129, 6.085, 1.03), WALNUT, 0.031, "Coffee bar")
    b.box((x, y, 0.107), (1.168, 6.133, 0.194), EBONY, 0.018, "Plinth")
    for i in range(3):
        v = y + 2 * (i - 1)
        b.label_face("scale", (x + 0.57, v, 0.602), (1, 0, 0), 2, 0.827)
    b.box((x, y, 0.994), (1.176, 6.168, 0.043), BRASS, 0.011, "Inlay")
    top = lib.box((x, y, 1.052), (1.256, 6.193, 0.073), "Blank", 0.015)
    b.dress(tabletop(top, 0.103, [(x + 0.304, y + 0.236, 0.14), (x + 0.267, y + 0.602, 0.139)]), PEARL, "Marble")
    b.rod((x + 0.773, y - 2.957, 0.191), (x + 0.773, y + 2.957, 0.191), 0.042, BRASS, "Foot rail", 14)
    for i in (-2, -1, 0, 1, 2):
        v = y + 1.442 * i
        b.rod((x + 0.555, v, 0.191), (x + 0.772, v, 0.191), 0.036, BRASS, "Bracket", 10)
        b.ball((x + 0.772, v, 0.191), 0.051, PATINA, "Boss", 10, 6)
    b.rod((x + 0.584, y, 0.613), (x + 0.638, y, 0.613), 0.389, BRASS, "Seal", 40)
    b.roundel("seal", (x + 0.642, y, 0.613), (1, 0, 0), 0.371)
    z = 1.089
    espresso(b, x - 0.119, y - 1.21, z)
    for k in range(2):
        grinder(b, x - 0.138, y - 2.039 - 0.377 * k, z, (IRON, COPPER)[k])
    b.dress(
        tabletop(lib.box((x + 0.256, y + 0.424, z + 0.016), (0.439, 0.787, 0.032), "Blank", 0.012), 0.036),
        SABLE,
        "Serving board",
    )
    china(b, x + 0.26, y + 0.24, z + 0.032, AQUA, pi * 0.76)
    china(b, x + 0.26, y + 0.604, z + 0.032, CHINA)
    kettle(b, x - 0.146, y + 0.232, z)
    # Stacked porcelain and inverted takeaway cups.
    for j in range(3):
        yy = y + 1.013 + j * 0.25
        for k in range(4 - j):
            b.spin(
                (x + 0.012, yy, z + k * 0.028),
                [(0.04, 0), (0.081, 0.018), (0.116, 0.03), (0.117, 0.036), (0, 0.012)],
                CHINA,
                "Saucers",
                14,
            )
        for k in range(j + 3):
            b.disc(
                (x - 0.326, yy, z + 0.071 + k * 0.023),
                0.059,
                0.14,
                ("eedfc9", TEAL, "d48b42")[j],
                12,
                name="To go",
                r2=0.089,
            )
            b.disc((x - 0.326, yy, z + 0.137 + k * 0.023), 0.092, 0.012, PAPER, 12, name="Rim")
    b.box((x + 0.214, y + 1.935, z + 0.032), (0.286, 0.472, 0.062), EBONY, 0.007, "Stand")
    for s in (-1, 1):
        b.rod(
            (x + 0.189, y + 1.93 + s * 0.145, z + 0.035),
            (x + 0.205, y + 1.93 + s * 0.145, z + 0.287),
            0.021,
            BRASS,
            "Yoke",
        )
    b.box((x + 0.206, y + 1.93, z + 0.332), (0.05, 0.418, 0.376), BRASS, 0.014, "Today's coffee")
    b.label_face("blend0", (x + 0.235, y + 1.93, z + 0.332), (1, 0, 0), 0.387, 0.36)
    service(b, x + 0.337, y + 2.511, z)
    for j in range(3):
        blend(b, x - 0.152, y + 1.957 + j * 0.375, z, j)
    shades(b, x, [-3.33, -1.689, -0.048, 1.183], DUCK)
    b.lamp((x + 1.026, y - 1.29, 2.197), 54, 2.644, (1, 0.871, 0.681))
    b.save(poses=[MOOR])


def urn(b, x, y, z, i):
    b.spin(
        (x, y, z),
        [(0, 0), (0.18, 0), (0.195, 0.048), (0.195, 0.391), (0.157, 0.467), (0.158, 0.496), (0, 0.496)],
        (ESTATE, COPPER, IRON)[i],
        "Tea caddy",
    )
    b.disc((x, y, z + 0.502), 0.176, 0.036, BRASS, name="Cover")
    b.ball((x, y, z + 0.54), (0.039, 0.039, 0.034), EBONY, "Finial")
    b.box((x + 0.198, y, z + 0.214), (0.018, 0.18, 0.173), BRASS, 0.005, "Blend")
    b.label_face("blendTag" + str(i), (x + 0.21, y, z + 0.214), (1, 0, 0), 0.157, 0.153)


def still():
    b = Block("Scullery", "Brew")
    x = -10.649
    y = -1.768
    b.wall((x, y, 0.47), (0.952, 6.275, 0.94), ESTATE, 0.031, "Buffet")
    for i in range(9):
        v = y + 0.689 * (i - 4)
        b.box((x + 0.494, v, 0.497), (0.045, 0.672, 0.706), COBALT, 0.016, "Door")
        b.box((x + 0.517, v, 0.493), (0.023, 0.605, 0.623), TEAL, 0.011, "Recess")
        b.rod((x + 0.52, v, 0.705), (x + 0.585, v, 0.705), 0.035, BRASS, "Pull", 10)
    b.box((x, y, 0.94), (1.107, 6.333, 0.083), OCHRE, 0.016, "Worktop")
    b.box((x, y, 0.984), (1.149, 6.385, 0.055), PEARL, 0.013, "Counter")
    b.box((-11.158, y, 2.44), (0.174, 6.26, 2.88), EBONY, 0.024, "Hutch")
    b.box((-11.034, y, 2.424), (0.091, 2.677, 2.696), BRASS, 0.021, "Bezel")
    b.label_face("chalk", (-10.982, y, 2.424), (1, 0, 0), 2.591, 2.596)
    for s in (-1, 1):
        v = y + s * 2.238
        for m in (-1, 1):
            b.box((-10.847, v + 0.819 * m, 2.437), (0.572, 0.061, 2.831), MAPLE, 0.011, "Upright")
        for j in range(4):
            h = 1.711 + 0.719 * j
            b.box((-10.869, v, h - 0.031), (0.552, 1.641, 0.062), SABLE, 0.014, "Shelf")
            b.box((-10.601, v, h), (0.045, 1.614, 0.026), BRASS, 0.006, "Rail")
            if j == 0:
                for i in range(3):
                    urn(b, -10.871, v + s * (i - 1) * 0.495, 1.012, i)
            elif j == 2:
                for i in range(5):
                    for k in range(2):
                        demitasse(
                            b,
                            -10.892,
                            v + 0.302 * (i - 2),
                            h - 0.715 + 0.091 * k,
                            CHINA if i % 2 else AQUA,
                            handle=0,
                        )
            else:
                for i in range(5):
                    if j == 3 and i == 1 and s > 0:
                        continue
                    blend(b, -10.818, v + 0.303 * (i - 2), h - 0.712, (j + i // 2) % 3)
    # A copper pour-over rack with ribbed cones and short carafes.
    for i in range(4):
        v = y + 0.481 * (i - 1.5)
        b.spin(
            (x, v, 1.012),
            [
                (0, 0),
                (0.103, 0),
                (0.13, 0.03),
                (0.14, 0.062),
                (0.081, 0.176),
                (0.093, 0.192),
                (0.084, 0.197),
                (0.075, 0.181),
                (0.128, 0.063),
                (0, 0.015),
            ],
            ESTATE,
            "Carafe",
        )
        b.tube(
            [(x, v + 0.092 + 0.118 * sin(pi * i / 8), 1.13 + 0.063 * cos(pi * i / 8)) for i in range(9)],
            0.013,
            EBONY,
            "Handle",
        )
        b.spin((x, v, 1.228), [(0.026, 0), (0.136, 0.166), (0.126, 0.171), (0.014, 0.016)], COPPER, "Dripper")
        for k in range(14):
            a = k * pi / 7
            b.rod(
                (x + 0.026 * cos(a), v + 0.026 * sin(a), 1.235),
                (x + 0.131 * cos(a), v + 0.131 * sin(a), 1.388),
                0.005,
                BRASS,
                "Rib",
                5,
            )
    for s in (-1, 1):
        b.rod((x + s * 0.095, y - 0.997, 1.338), (x + s * 0.095, y + 0.997, 1.338), 0.017, BRASS, "Rack")
        for t in (-1, 1):
            b.rod(
                (x + s * 0.095, y + t * 0.985, 1.012),
                (x + s * 0.095, y + t * 0.985, 1.339),
                0.019,
                BRASS,
                "Support",
            )
    b.lamp((x + 1.366, y, 2.72), 99, 3.212, (1, 0.93, 0.813))
    b.save(poses=[MOOR])
