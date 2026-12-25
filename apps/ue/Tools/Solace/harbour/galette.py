"""The bakehouse: brass till, bread ovens, fluted pendant shades and flour canisters."""

from math import cos, sin, pi, radians
from random import Random
from mathutils import Vector
from atelier import Block, finish, glow, metal, WHITE, TEAL, INK, CREAM, GOLD, tabletop
from reception import EBONY, WALNUT, PATINA, HIDE, service, cap
from tower import JADE, PEARL, PAPER, LAMP, STEEL, BRASS, OCHRE, SABLE
from shopfront import MATIN, MAPLE, RUSSET, PLASTER, COBALT
from viennoiserie import cake, COUNTER
import lib

COPPER = metal("cd7839")
SOAPSTONE = finish("limestone", "545052")
BRICK = finish("tile", "9f4728")


def till(b, x, y, z, skin):
    # A fan of round mechanical keys behind a customer-facing display.
    def box(u, v, t, w, d, h, paint, name, rot=0):
        b.box((x + u, y + v, z + t), (w, d, h), paint, min(0.022, h * 0.235), name, rot=(0, rot, 0))

    box(0, 0, 0.042, 0.511, 0.458, 0.081, EBONY, "Plinth")
    box(0, 0, 0.12, 0.473, 0.431, 0.121, skin, "Drawer")
    box(-0.239, 0, 0.115, 0.066, 0.165, 0.028, BRASS, "Latch")
    box(0, 0, 0.183, 0.489, 0.454, 0.029, BRASS, "Lip")
    box(0.113, 0, 0.297, 0.229, 0.425, 0.226, skin, "Cap")
    box(-0.085, 0, 0.209, 0.27, 0.402, 0.061, skin, "Keybed", -24)
    for j in range(3):
        xx = -0.182 + 0.073 * j
        h = 0.208 + 0.036 * j
        for k in range(6):
            v = (k - 2.5) * 0.061
            b.rod((x + xx, y + v, z + h - 0.043), (x + xx - 0.008, y + v, z + h + 0.008), 0.011, PATINA, "Stem", 6)
            b.disc((x + xx - 0.009, y + v, z + h + 0.013), 0.024, 0.012, BRASS, 12, rot=(0, -24, 0), name="Key")
            b.disc(
                (x + xx - 0.011, y + v, z + h + 0.018),
                0.019,
                0.011,
                PAPER if k != 5 else INK,
                12,
                rot=(0, -24, 0),
                name="Ivory",
            )
    for sign in (-1, 1):
        yy = y + 0.184 * sign
        b.rod((x + 0.079, yy, z + 0.329), (x + 0.086, yy, z + 0.522), 0.015, BRASS, "Support", 8)
        b.rod(
            (x + 0.109, y + 0.221 * sign, z + 0.317),
            (x + 0.109, y + 0.283 * sign, z + 0.317),
            0.035,
            BRASS,
            "Spindle",
        )
    b.rod((x + 0.11, y + 0.276, z + 0.317), (x - 0.053, y + 0.276, z + 0.24), 0.016, BRASS, "Lever")
    b.rod((x - 0.053, y + 0.276, z + 0.24), (x - 0.053, y + 0.37, z + 0.24), 0.024, SABLE, "Handle")
    box(0.087, 0, 0.555, 0.111, 0.416, 0.218, BRASS, "Price")
    box(0.087, 0, 0.667, 0.112, 0.424, 0.016, PATINA, "Cap")
    b.label_face("register", (x + 0.145, y, z + 0.555), (1, 0, 0), 0.382, 0.186, kind="Glow")
    # Receipt paper roll.
    b.rod((x + 0.067, y - 0.088, z + 0.379), (x + 0.067, y + 0.088, z + 0.379), 0.068, PAPER, "Paper", 16)
    box(-0.026, 0, 0.435, 0.216, 0.168, 0.006, CREAM, "Receipt", -12)


def wrap(b, x, y, z, tag="bonjour", colour=HIDE):
    b.box((x, y, z + 0.195), (0.161, 0.269, 0.39), colour, 0.014, "Kraft bag", segs=1)
    b.label_face(tag, (x + 0.082, y, z + 0.196), (1, 0, 0), 0.209, 0.216)
    for s in (-1, 1):
        b.tube(
            [(x + 0.043 * s, y + 0.067 * cos(pi * k / 8), z + 0.378 + 0.134 * sin(pi * k / 8)) for k in range(9)],
            0.006,
            EBONY,
            "Loop",
            5,
        )
        b.box((x + 0.044 * s, y, z + 0.378), (0.079, 0.282, 0.017), MAPLE, 0.004, "Fold", segs=1)


def cashier():
    b = Block("Cashier", "Knead")
    x, y = COUNTER, 2.312
    b.wall((x, y, 0.521), (1.194, 2.115, 1.042), WALNUT, 0.042, "Stand")
    b.box((x, y, 0.088), (1.212, 2.129, 0.174), EBONY, 0.014, "Trim")
    b.box((x, y, 1.021), (1.237, 2.164, 0.042), BRASS, 0.008, "Strip")
    stone = tabletop(
        lib.box((x, y, 1.08), (1.313, 2.216, 0.084), "Blank", 0.021), 0.063, [(x + 0.374, y - 0.677, 0.078)]
    )
    b.dress(stone, PEARL, "Stone")
    for j in range(16):
        b.box((x + 0.601, y + (j - 7.5) * 0.132, 0.598), (0.036, 0.06, 0.747), OCHRE, 0.011, "Groove", segs=1)
    b.box((x + 0.623, y, 0.578), (0.048, 0.626, 0.641), BRASS, 0.017, "Plate")
    b.label_face("bonjour", (x + 0.649, y, 0.578), (1, 0, 0), 0.593, 0.606)
    till(b, x + 0.093, y - 0.214, 1.123, RUSSET)
    service(b, x + 0.374, y - 0.677, 1.123)
    for j in range(2):
        wrap(b, x + 0.145 - 0.273 * j, y + 0.49 + 0.213 * j, 1.123)
    b.save(poses=[MATIN])


def oven(b, x, y):
    # Double deck oven with deep trim, brass gauge, a stepped hood and flue.
    b.barrier((x, y, 1.29), (1.19, 2.218, 2.58))
    b.box((x, y, 1.101), (1.19, 2.209, 2.202), SOAPSTONE, 0.043, "Range")
    b.box((x, y, 0.084), (1.217, 2.244, 0.161), EBONY, 0.025, "Foot")
    for i in range(6):
        b.box((x + 0.599, y, 0.205 + 0.046 * i), (0.032, 1.938, 0.023), INK, 0.005, "Vent", segs=1)
    for dz in (0, 0.829):
        h = 0.897 + dz
        b.box((x + 0.603, y, h), (0.137, 2.119, 0.779), STEEL, 0.033, "Door")
        b.box((x + 0.69, y - 0.159, h - 0.043), (0.109, 1.627, 0.506), INK, 0.026, "Glazing")
        b.box((x + 0.742, y - 0.159, h - 0.043), (0.041, 1.562, 0.427), "533832", 0.019, "Firebrick")
        for j in range(2):
            b.box(
                (x + 0.764, y - 0.159, h - 0.189 + 0.293 * j), (0.012, 1.416, 0.012), glow("ef8135"), name="Element"
            )
        for j in range(5):
            b.box(
                (x + 0.769, y - 0.16 + (j - 2) * 0.278, h - 0.121),
                (0.014, 0.253, 0.098),
                finish("crust", "d07731"),
                0.019,
                "Rising",
            )
        b.rod((x + 0.837, y - 0.948, h + 0.232), (x + 0.837, y + 0.618, h + 0.232), 0.041, COPPER, "Handle", 12)
        for t in (-0.891, 0.548):
            b.rod((x + 0.656, y + t, h + 0.232), (x + 0.832, y + t, h + 0.232), 0.036, STEEL, "Stanchion")
        u = y + 0.851
        b.box((x + 0.699, u, h), (0.086, 0.323, 0.731), EBONY, 0.017, "Panel")
        b.label_face("heat", (x + 0.745, u, h + 0.215), (1, 0, 0), 0.279, 0.141, kind="Glow")
        for j in range(2):
            q = h + 0.004 - 0.216 * j
            b.rod((x + 0.738, u, q), (x + 0.804, u, q), 0.093, BRASS, "Wheel", 16)
            b.rod((x + 0.8, u, q), (x + 0.818, u, q), 0.076, EBONY, "Control", 16)
            b.box((x + 0.816, u, q + 0.033), (0.015, 0.013, 0.062), PAPER, name="Mark")
    b.box((x, y, 2.27), (1.33, 2.48, 0.19), COPPER, 0.049, "Hood lip")
    for j in range(6):
        b.box(
            (x - j * 0.066, y, 2.42 + 0.114 * j),
            (1.312 - j * 0.132, 2.391 - 0.282 * j, 0.133),
            COPPER,
            0.015,
            "Hood",
            segs=1,
        )
    b.disc((x - 0.315, y, 3.63), 0.284, 1.21, STEEL, 24, name="Flue")
    for h in (3.155, 3.929):
        b.disc((x - 0.315, y, h), 0.3, 0.062, INK, 24, name="Collar")


def shades(b, x, ys, paint):
    for j, y in enumerate(ys):
        h = 2.411 + 0.106 * (j % 2)
        b.disc((x, y, 4.147), 0.126, 0.137, BRASS, 16, name="Ceiling rose")
        b.rod((x, y, h + 0.331), (x, y, 4.128), 0.013, EBONY, "Cable", 8)
        b.spin(
            (x, y, h),
            [
                (0.367, 0),
                (0.377, 0.02),
                (0.36, 0.046),
                (0.211, 0.105),
                (0.176, 0.191),
                (0.121, 0.233),
                (0.043, 0.247),
                (0.043, 0.335),
                (0, 0.337),
            ],
            paint,
            "Bakery pendant",
            32,
        )
        for k in range(20):
            a = k * pi / 10
            b.tube(
                [
                    (x + r * cos(a), y + r * sin(a), h + z)
                    for z, r in ((0.023, 0.373), (0.106, 0.215), (0.194, 0.176), (0.236, 0.118), (0.248, 0.047))
                ],
                0.007,
                BRASS,
                "Rib",
                5,
            )
        b.disc((x, y, h + 0.014), 0.367, 0.017, LAMP, 32, name="Diffuser")
        b.ball((x, y, h + 0.025), 0.099, LAMP, "Bulb", 12, 6)
        b.disc((x, y, h), 0.372, 0.009, BRASS, 32, name="Band")
        b.disc((x, y, h - 0.005), 0.354, 0.006, LAMP, 32, name="Milk glass")


def kneader(b, x, y, z, paint):
    # A dough hook curls into the turned stainless bowl.
    b.box((x, y, z + 0.035), (0.447, 0.699, 0.07), paint, 0.03, "Mixer base")
    b.box((x, y + 0.219, z + 0.282), (0.241, 0.197, 0.468), paint, 0.061, "Mixer post", segs=3)
    b.box((x, y + 0.019, z + 0.526), (0.291, 0.681, 0.241), paint, 0.104, "Motor", segs=4)
    b.box((x, y + 0.019, z + 0.545), (0.299, 0.685, 0.045), BRASS, 0.021, "Band")
    b.rod((x + 0.146, y + 0.187, z + 0.559), (x + 0.172, y + 0.187, z + 0.559), 0.052, EBONY, "Dial", 16)
    for j in range(4):
        b.box((x + 0.147, y + 0.064 - 0.072 * j, z + 0.513), (0.008, 0.039, 0.012), PAPER, name="Marker")
    v = y - 0.122
    b.disc((x, v, z + 0.407), 0.096, 0.054, PATINA, 16, name="Shaft")
    b.spin(
        (x, v, z + 0.069),
        [
            (0, 0),
            (0.127, 0),
            (0.12, 0.052),
            (0.186, 0.113),
            (0.204, 0.239),
            (0.217, 0.24),
            (0.217, 0.259),
            (0.198, 0.257),
            (0.177, 0.122),
            (0.113, 0.063),
            (0, 0.063),
        ],
        STEEL,
        "Mixing bowl",
    )
    b.tube(
        [(x, v, z + 0.396), (x, v, z + 0.278)]
        + [(x + 0.089 * sin(t / 12 * pi), v, z + 0.182 + 0.094 * cos(t / 12 * pi)) for t in range(18)],
        0.012,
        BRASS,
        "Dough hook",
    )
    b.tube(
        [
            (
                (x, v - 0.18, z + 0.204 + 0.088 * cos(pi * i / 8))
                if i in (0, 8)
                else (x, v - 0.207 - 0.064 * sin(pi * i / 8), z + 0.204 + 0.088 * cos(pi * i / 8))
            )
            for i in range(9)
        ],
        0.014,
        STEEL,
        "Handle",
    )


def jars(b, x, y, h, n=6):
    for j in range(n):
        v = y + j * 0.216
        b.spin(
            (x, v, h),
            [(0, 0), (0.083, 0), (0.092, 0.021), (0.092, 0.177), (0.076, 0.215), (0.076, 0.227), (0, 0.227)],
            ("c84030", "d8822c", "985329")[j // 2 % 3],
            "Preserves",
            14,
        )
        b.disc((x, v, h + 0.115), 0.093, 0.108, PAPER, 14, name="Apron")
        b.disc((x, v, h + 0.231), 0.086, 0.027, BRASS, 14, name="Top")
        b.roundel("bonjour", (x + 0.095, v, h + 0.114), (1, 0, 0), 0.05, sides=16)


def bakehouse():
    b = Block("Bakehouse", "Knead")
    oven(b, -10.456, -3.136)
    x = -10.604
    b.wall((x, 1.486, 0.467), (0.973, 6.744, 0.934), MAPLE, 0.023, "Prep")
    b.box((x, 1.486, 0.061), (1.004, 6.773, 0.122), EBONY, 0.013, "Recess")
    for j in range(8):
        v = 1.486 + (j - 3.5) * 0.84
        b.box((x + 0.49, v, 0.486), (0.055, 0.804, 0.681), RUSSET, 0.018, "Cabinet")
        b.box((x + 0.521, v, 0.486), (0.029, 0.714, 0.58), WALNUT, 0.011, "Field", segs=1)
        for side in (-1, 1):
            b.box((x + 0.556, v + side * 0.114, 0.729), (0.042, 0.023, 0.023), BRASS, name="Fitting")
        b.rod((x + 0.578, v - 0.133, 0.729), (x + 0.578, v + 0.133, 0.729), 0.015, BRASS, "Pull", 8)
    b.dress(tabletop(lib.box((x, 1.486, 0.94), (1.11, 6.781, 0.104), "Blank", 0.015), 0.104), PEARL, "Prep stone")
    y = -0.685
    b.box((-11.165, y, 2.518), (0.189, 2.426, 2.424), EBONY, 0.017, "Bill")
    b.box((-11.078, y, 2.518), (0.052, 2.301, 2.301), MAPLE, 0.013, "Frame")
    b.label_face("menu", (-11.047, y, 2.518), (1, 0, 0), 2.241, 2.241)
    for s in (-1, 1):
        v = y + s * 0.594
        b.tube(
            [(-11.23, v, 3.833), (-10.628, v, 3.833), (-10.59, v, 3.79), (-10.59, v, 3.677)], 0.027, BRASS, "Lamp"
        )
        b.rod((-10.59, v - 0.411, 3.653), (-10.59, v + 0.411, 3.653), 0.07, PATINA, "Shade", 16)
        b.rod((-10.606, v - 0.372, 3.614), (-10.606, v + 0.372, 3.614), 0.052, LAMP, "Strip", 12)
    b.lamp((-9.96, y, 2.829), 69, 2.842, (1, 0.84, 0.613))
    kneader(b, x + 0.095, -1.313, 0.993, RUSSET)
    # Backboard and mill shelves.
    b.box((-11.171, 2.823, 2.243), (0.156, 4.244, 2.147), WALNUT, 0.016, "Hutch")
    b.label_face("rye", (-11.088, 2.823, 2.243), (1, 0, 0), 4.173, 2.093)
    for q in (-1, 1):
        b.box((-10.908, 2.824 + q * 2.079, 2.258), (0.548, 0.079, 2.146), MAPLE, 0.012, "Cheek")
    for j in range(4):
        h = 1.408 + 0.649 * j
        b.box((-10.896, 2.823, h - 0.031), (0.56, 4.226, 0.062), OCHRE, 0.013, "Shelf")
        b.box((-10.613, 2.823, h - 0.016), (0.018, 4.207, 0.017), BRASS, name="Inlay")
        if j < 3:
            for i in range(11):
                if (i, j) in ((1, 0), (7, 0), (8, 0), (9, 0), (10, 0), (4, 2), (7, 1)):
                    continue
                v = 1.122 + i * 0.342
                k = (i // 4 + j) % 3
                wrap(b, -10.863 + 0.028 * sin(i * 2 + j), v, h, "flour" + str(k), [HIDE, PAPER, "c16945"][k])
            if j == 0:
                jars(b, -10.766, 3.401, h, 7)
    jars(b, x, 0.353, 0.993, 7)
    for j in range(3):
        b.box(
            (x, 3.691, 0.993 + 0.063 * (j + 0.5)),
            (0.746, 1.169, 0.061),
            MAPLE,
            0.021,
            "Cutting board",
            rot=(0, 0, j * 3),
        )
    cake(b, 2, (x, 3.664, 1.182))
    b.rod((x - 0.271, 2.123, 1.069), (x + 0.269, 2.643, 1.069), 0.076, MAPLE, "Rolling pin", 16)
    b.rod((x - 0.393, 2.006, 1.069), (x + 0.391, 2.762, 1.069), 0.031, RUSSET, "Handles", 12)
    shades(b, -6.046, [-2.689, -1.153, 0.391, 2.296], COPPER)
    b.save(poses=[MATIN])


def moulding(b, x, y, h, w):
    b.box((x, y + 0.052, h + 0.085), (w - 0.04, 0.52, 0.166), finish("cloth", "f4c575"), 0.031, "Canvas", segs=1)
    for j in range(4):
        b.box((x, y - 0.224, h + 0.021 + 0.038 * j), (w, 0.033, 0.023), MAPLE, 0.008, "Crate", segs=1)
    for j in range(7):
        b.box(
            (x + (j - 3) * (w - 0.058) / 6, y - 0.222, h + 0.089),
            (0.037, 0.048, 0.172),
            OCHRE,
            0.007,
            "Batten",
            segs=1,
        )
    for q in (-1, 1):
        b.box(
            (x + q * (w / 2 - 0.02), y + 0.045, h + 0.089), (0.048, 0.537, 0.174), WALNUT, 0.007, "Batten", segs=1
        )


def bakery_rack(b, x, y):
    # A two-sided display with an open mid shelf, chalk prices, and a wavy wheat valance.
    b.barrier((x, y, 1.133), (3.529, 0.819, 2.266))
    b.box((x, y, 0.365), (3.456, 0.772, 0.73), WALNUT, 0.019, "Case")
    b.box((x, y + 0.319, 1.638), (3.518, 0.102, 1.923), EBONY, 0.027, "Back")
    b.label_face("rye", (x, y + 0.265, 1.655), (0, -1, 0), 3.396, 1.766)
    for s in (-1, 1):
        b.box((x + 1.722 * s, y, 1.325), (0.092, 0.813, 2.65), OCHRE, 0.016, "End")
        b.box((x + 1.723 * s, y - 0.413, 1.354), (0.047, 0.026, 2.557), BRASS, 0.009, "Band")
        b.ball((x + 1.723 * s, y - 0.369, 2.669), 0.085, BRASS, "Finial")
        b.box((x + s * 0.834, y - 0.402, 0.354), (1.624, 0.056, 0.671), MAPLE, 0.015, "Drawer")
        b.box((x + s * 0.834, y - 0.432, 0.354), (1.494, 0.039, 0.575), WALNUT, 0.013, "Relief")
        b.rod((x + s * 0.834, y - 0.43, 0.396), (x + s * 0.834, y - 0.49, 0.396), 0.06, BRASS, "Knob", 12)
    for j in range(4):
        h = 0.755 + 0.608 * j
        b.box((x, y - 0.018, h - 0.042), (3.515, 0.845, 0.084), OCHRE, 0.016, "Rack")
        b.box((x, y - 0.447, h - 0.041), (3.539, 0.033, 0.045), BRASS, 0.009, "Rail")
        if j == 3:
            b.box((x, y, 2.628), (3.616, 0.914, 0.104), WALNUT, 0.019, "Crown")
            b.label_face("spice", (x, y - 0.464, 2.618), (0, -1, 0), 0.616, 0.132)
        elif j < 2:
            for k in range(3):
                u = x + 1.099 * (k - 1)
                moulding(b, u, y - 0.108, h, 1.066)
                if j:
                    for i in range(3):
                        cake(b, 2, (u + 0.327 * (i - 1), y - 0.166, h + 0.166), pi / 2 + 0.05 * (i - 1), 0.998)
                else:
                    for i in range(6):
                        cake(b, 3, (u + 0.152 * (i - 2.5), y - 0.039, h + 0.164), 0.04 * sin(i * 3), 1.021)
                        if i > 1:
                            cake(b, 3, (u + 0.152 * (i - 3), y - 0.027, h + 0.251), 0.03, 1.012)
                b.box((u, y - 0.481, h - 0.041), (0.318, 0.028, 0.11), PATINA, 0.009, "Price")
                b.label_face("breadTag" + str(3 - j), (u, y - 0.498, h - 0.04), (0, -1, 0), 0.307, 0.094)
        else:
            for i in range(10):
                u = x + 0.327 * (i - 4.5)
                b.box((u, y, h + 0.208), (0.278, 0.195, 0.416), HIDE, 0.013, "Bag", segs=1)
                b.box((u, y, h + 0.411), (0.299, 0.163, 0.026), EBONY, 0.005, "Fold", segs=1)
                b.label_face("flour" + str((i // 4) % 3), (u, y - 0.1, h + 0.217), (0, -1, 0), 0.256, 0.264)
    b.lamp((x, y - 1.437, 1.895), 56, 2.643, (1, 0.844, 0.614))


def wicker(b, x, y, h, r, seed):
    rng = Random(seed)
    b.spin(
        (x, y, h),
        [
            (0, 0),
            (0.78 * r, 0),
            (0.809 * r, 0.026),
            (r, 0.379),
            (r + 0.013, 0.414),
            (r - 0.018, 0.429),
            (r - 0.041, 0.379),
            (0.78 * r, 0.093),
            (0, 0.093),
        ],
        OCHRE,
        "Wicker",
        24,
    )
    for i in range(20):
        t = pi * i / 10
        b.rod(
            (x + 0.793 * r * cos(t), y + 0.793 * r * sin(t), h + 0.01),
            (x + r * cos(t), y + r * sin(t), h + 0.403),
            0.012,
            WALNUT,
            "Weft",
            5,
        )
    for i in range(7):
        b.disc((x, y, h + 0.046 + 0.053 * i), r * (0.845 + 0.026 * i), 0.024, MAPLE, 24, name="Bound row")
    for j in range(8):
        t = j * pi / 3.5 + seed
        dist = 0.19 if j < 7 else 0
        u = x + dist * cos(t)
        v = y + dist * sin(t)
        # Scored baguettes tilted away from the centre.
        s = rng.uniform(1.19, 1.553)
        a = 0.127 * sin(7 * t + 0.7) + dist * 0.931
        axis = Vector((cos(t) * sin(a), sin(t) * sin(a), cos(a)))
        centre = Vector((u, v, h + 0.09)) + axis * (0.307 * s)
        d = Vector((-sin(t), cos(t), 0))
        e = axis.cross(d)
        vertices = []
        faces = []
        for i in range(17):
            f = (i - 8) / 8
            for k in range(8):
                phi = k * pi / 4
                spread = 0.072 * (1 - f**6) ** 0.439
                vertices.append(centre + axis * (0.31 * f * s) + spread * (cos(phi) * d + sin(phi) * e))
                if i:
                    m = (i - 1) * 8 + k
                    n = (i - 1) * 8 + (k + 1) % 8
                    faces.append((m, n, n + 8, m + 8))
        b.mesh(vertices, faces, finish("crust", ("df8f33", "c26e27", "e8a236")[j % 3]), "French stick", True)
        for k in range(3):
            off = centre + axis * (0.084 * s * k)
            b.rod(
                off + d * 0.064 - e * 0.028 + axis * 0.039,
                off + d * 0.064 + e * 0.028 - axis * 0.039,
                0.013,
                CREAM,
                "Cut",
                6,
            )


def boulangerie():
    b = Block("BreadBin", "Knead")
    bakery_rack(b, -3.126, 4.736)
    # At the two front windows, still life of wheat bags and baguettes.
    for sign in (-1, 1):
        y = 3.23 * sign
        x = -0.834
        b.wall((x, y, 0.466), (0.864, 2.824, 0.932), SABLE, 0.012, "Window dresser")
        b.box((x, y, 0.934), (0.899, 2.873, 0.086), MAPLE, 0.019, "Window ledge")
        b.box((x, y, 0.143), (0.884, 2.866, 0.159), EBONY, 0.023, "Base")
        for d in (-1, 1):
            b.label_face("rye", (x + d * 0.437, y, 0.51), (d, 0, 0), 2.738, 0.654)
        for j in range(3):
            v = y + (j - 1) * 0.889
            if j % 2 == int(sign == 1):
                wicker(b, x, v, 0.978, 0.338, j + sign * 4)
            else:
                b.box((x, v, 1.104), (0.727, 0.835, 0.252), MAPLE, 0.013, "Crate")
                for k in range(2):
                    wrap(b, x + 0.131, v + (k - 0.5) * 0.367, 1.23, "flour" + str((j + k) % 3))
                wrap(b, x - 0.146, v, 1.23, "bonjour", RUSSET)
    # Rolling tray cart below the return window.
    x, y = -3.196, -4.688
    b.barrier((x, y, 0.448), (1.847, 0.796, 0.897))
    for s in (-1, 1):
        for q in (-1, 1):
            u = x + s * 0.821
            v = y + q * 0.312
            b.rod((u, v - 0.037, 0.089), (u, v + 0.037, 0.089), 0.088, INK, "Caster", 14)
            b.rod((u, v - 0.043, 0.089), (u, v + 0.043, 0.089), 0.056, PATINA, "Hub", 12)
            b.rod((u, v, 0.089), (u, v, 0.913), 0.032, STEEL, "Upright", 10)
        b.tube(
            [
                (x + s * 0.895, y + t, 0.821 + h)
                for t, h in (
                    (-0.362, 0),
                    (-0.362, 0.211),
                    (-0.328, 0.234),
                    (0.328, 0.234),
                    (0.362, 0.211),
                    (0.362, 0),
                )
            ],
            0.022,
            BRASS,
            "Rail",
            8,
        )
    for j in range(3):
        h = 0.22 + 0.33 * j
        b.box((x, y, h - 0.019), (1.829, 0.773, 0.038), OCHRE, 0.012, "Plank")
        if j < 2:
            for u in (-0.57, 0, 0.57):
                b.box((x + u, y, h + 0.032), (0.545, 0.632, 0.064), SOAPSTONE, 0.019, "Baking tin")
                b.box((x + u, y, h + 0.065), (0.503, 0.596, 0.012), EBONY, 0.005, "Inner")
        else:
            b.box((x, y, h + 0.011), (1.689, 0.694, 0.021), finish("rye"), 0.009, "Runner")
            for i in range(4):
                cake(b, 2, (x + 0.396 * (i - 1.5), y, h + 0.022), pi / 2 + 0.18)
    b.save(poses=[MATIN])
