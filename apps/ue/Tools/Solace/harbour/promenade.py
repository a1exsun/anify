"""Sun Pier ticket arch, lifebuoys and a pair of cast metal coin-operated viewers."""

from math import sin, cos, pi
from mathutils import Vector
from atelier import Block, finish, metal, glow
from tower import DOWN as Z
from cove import PIER, NAVY, TURQUOISE, RED, SAIL, CHALK, STONE, TIMBER
from pier import HONEY, MAPLE, COPPER, BELL, BLUE

CREAM = "fff0ca"
BERRY = "dc4b38"
TEA = "29848b"
SAFETY = "fb532d"
STRIPE = "fff5dc"
GLOBE = glow("ffecc0")
WHEEL = metal("c13521")


def arch():
    b = Block("SeaGate", "Coast")
    for s in [-1, 1]:
        x = 3.295 * s
        b.wall((x, 0, 0.459), (0.94, 0.97, 0.929), STONE, 0.057, "Pier")
        b.box((x, 0, 0.936), (1.075, 1.091, 0.176), CHALK, 0.043, "Plinth")
        b.box((x, 0, 2.468), (0.548, 0.601, 2.968), NAVY, 0.031, "Stanchion")
        for i in range(5):
            for t in [-1, 1]:
                b.box((x + (i - 2) * 0.097, t * 0.303, 2.321), (0.041, 0.047, 2.109), BELL, 0.012, "Reed", segs=1)
        for z, w in [(1.105, 0.671), (1.241, 0.634), (3.44, 0.641), (3.517, 0.696), (3.634, 0.764), (5.451, 0.66)]:
            b.box((x, 0, z), (w, w + 0.037, 0.066), COPPER, 0.012, "Collar", segs=1)
        for i in range(3):
            b.box((x + i * 0.247 * s, 0, 4.53), (0.27, 0.636, 2.087 - i * 0.29), TEA, 0.049, "Fin")
            b.box((x + i * 0.247 * s, 0, 5.584 - i * 0.145), (0.271, 0.652, 0.068), BELL, 0.009, "Lip")
        b.barrier((x, 0, 2.714), (0.579, 0.599, 3.612))
        b.disc((x, 0, 5.726), 0.097, 0.322, NAVY, 12, name="Spigot")
        b.ball((x, 0, 5.963), 0.221, GLOBE, "Lantern", 16, 10)
        b.disc((x, 0, 6.128), 0.176, 0.154, WHEEL, 16, name="Hat", r2=0.038)
        for t in [-1, 1]:
            b.tube(
                [
                    (x, t * 0.482, 1.216),
                    (x, t * 0.97, 1.401),
                    (x, t * 1.225, 1.902),
                    (x, t * 1.275, 2.699),
                    (x, t * 1.042, 3.137),
                    (x, t * 0.147, 3.345),
                ],
                0.071,
                BELL,
                "Loop",
                8,
            )
            b.rod((x, t * 0.299, 3.023), (x, t * 0.999, 3.023), 0.053, NAVY, "Sconce", 8)
            b.ball((x, t * 0.97, 2.794), (0.166, 0.166, 0.266), GLOBE, "Sconce", 14, 8)
            b.disc((x, t * 0.97, 2.985), 0.233, 0.137, RED, 16, name="Shade", r2=0.118)
        for j in range(4):
            y = (j - 1.5) * 0.139
            b.rod((x, y, 2.819 + j * 0.12), (s * 2.173, y, 3.806), 0.057, TURQUOISE, "Gusset", 8)
    for z, w, h, d, c in [
        (4.506, 6.811, 1.702, 0.624, NAVY),
        (3.666, 8.489, 0.212, 0.789, BERRY),
        (3.793, 8.194, 0.058, 0.796, BELL),
        (5.298, 8.263, 0.165, 0.744, TEA),
        (5.446, 7.843, 0.116, 0.814, COPPER),
    ]:
        b.box((0, 0, z), (w, d, h), c, 0.031, "Broadside")
    for side in (-1, 1):
        b.label_face("fascia", (0, side * 0.318, 4.514), (0, side, 0), 6.207, 1.433)
        for j in range(33):
            b.ball(((j - 16) * 0.229, side * 0.413, 3.664), 0.044, GLOBE, "Bulb", 8, 5)
        for j in range(9):
            a = 0.294 + j * 0.319
            b.rod(
                (cos(a) * 0.622, side * 0.077, 5.514 + sin(a) * 0.622),
                (cos(a) * 1.499, side * 0.077, 5.514 + sin(a) * 1.499),
                0.041,
                BELL,
                "Ray",
                8,
            )
    b.disc((0, 0, 5.52), 0.798, 0.353, COPPER, 32, (90, 0, 0), "Gilt sun")
    b.disc((0, 0, 5.527), 0.697, 0.375, glow("ffaf34"), 32, (90, 0, 0), "Dawn")
    b.tube(
        [(cos(i * pi / 48) * 2.05, 0, 5.38 + sin(i * pi / 48) * 1.957) for i in range(49)],
        0.088,
        TURQUOISE,
        "Span",
        8,
    )
    for j in range(17):
        a = (j + 0.5) * pi / 17
        b.ball((2.05 * cos(a), 0, 5.38 + 1.957 * sin(a)), 0.108, BELL, "Star", 10, 6)
    b.save(poses=[(PIER, 42.061, Z)], shadow=True)


def belt(b, y=0, z=0.861):
    def ring(t, r, x):
        return x, y + sin(t) * r, z + cos(t) * r

    n = 48
    for i in range(4):
        for j in range(2):
            # Four white reflective wraps separated by broad orange arcs.
            a = i * pi / 2 - 0.162 + 0.324 * j
            length = pi / 2 - 0.324 if j else 0.324
            b.tube(
                [ring(a + length * k / 12, 0.312, 0.0) for k in range(13)],
                0.092,
                SAFETY if j else STRIPE,
                "Jacket",
                10,
            )
            if j == 0:
                b.tube([ring(a + 0.162, 0.404, -0.028), ring(a + 0.162, 0.489, -0.048)], 0.016, CREAM, "Loop", 6)
    b.tube(
        [ring(i * pi / 24, 0.482 - 0.044 * sin(i * pi / 12) ** 2, -0.038) for i in range(n)],
        0.014,
        CREAM,
        "Grab rope",
        6,
        True,
    )
    for s in [-1, 1]:
        b.tube(
            [
                (0.149, y + 0.138 * s, z + 0.305),
                (0.026, y + 0.138 * s, z + 0.226),
                (-0.131, y + 0.138 * s, z + 0.407),
            ],
            0.016,
            BELL,
            "Cradle",
            6,
        )


def life():
    b = Block("LifeRing")
    b.box((0.137, 0, 0.832), (0.063, 0.856, 0.641), NAVY, 0.028, "Mount")
    belt(b)
    b.save(
        poses=[(PIER + s * 2.531, y, Z, 0 if s == 1 else 180, 1) for y in (63.086, 84.833, 99.279) for s in (-1, 1)]
    )


def viewer():
    b = Block("Scope")
    # The eyepieces face the inside of the pier at standing eye height.
    b.spin(
        (0, 0, 0.012),
        [
            (0, 0),
            (0.309, 0),
            (0.305, 0.063),
            (0.237, 0.091),
            (0.193, 0.18),
            (0.122, 0.266),
            (0.084, 1.06),
            (0.181, 1.167),
            (0.181, 1.276),
            (0, 1.276),
        ],
        TURQUOISE,
        "Column",
        20,
    )
    b.disc((0, 0, 1.302), 0.166, 0.085, BELL, 16, name="Ring")
    b.barrier((0, 0, 0.903), (0.586, 0.719, 1.759))
    b.box((0, 0, 1.613), (0.413, 0.641, 0.379), NAVY, 0.167, "Housing", segs=4)
    b.box((0, 0, 1.613), (0.449, 0.623, 0.341), metal("c6c0ae"), 0.137, "Case", segs=4)
    for s in (-1, 1):
        b.box((0, s * 0.337, 1.391), (0.164, 0.1, 0.486), TURQUOISE, 0.029, "Flange")
        b.rod((0, 0, 1.33), (0, s * 0.368, 1.33), 0.087, TURQUOISE, "Upright", 10)
        b.rod((0, s * 0.207, 1.514), (0, s * 0.427, 1.514), 0.083, NAVY, "Pivot", 12)
        b.rod((0, s * 0.43, 1.514), (0, s * 0.451, 1.514), 0.046, COPPER, "Screw", 8)
        b.tube(
            [
                (0, s * 0.352, 1.592),
                (-0.173, s * 0.441, 1.551),
                (-0.199, s * 0.452, 1.375),
                (-0.112, s * 0.413, 1.316),
                (0, s * 0.317, 1.328),
            ],
            0.029,
            NAVY,
            "Grip",
            10,
        )
        for x, r, w, c in [
            (-0.231, 0.068, 0.129, NAVY),
            (-0.292, 0.057, 0.043, BLUE),
            (-0.317, 0.041, 0.02, "547c87"),
            (0.251, 0.113, 0.139, COPPER),
            (0.313, 0.084, 0.063, NAVY),
            (0.347, 0.068, 0.023, "5092b3"),
        ]:
            b.disc((x, s * (0.093 if x < 0 else 0.142), 1.636), r, w, c, 16, (0, 90, 0), "Lens")
    b.disc((-0.214, 0, 1.518), 0.039, 0.066, COPPER, 16, (0, 90, 0), "Focus")
    b.box((-0.102, 0, 1.126), (0.165, 0.257, 0.276), NAVY, 0.023, "Coins")
    b.box((-0.189, 0, 1.148), (0.021, 0.181, 0.046), COPPER, 0.008, "Plate")
    b.box((-0.202, 0, 1.15), (0.012, 0.121, 0.014), "181e22", name="Slot")
    b.save(poses=[(PIER + s * 7.466, 126.405, Z, 90.0, 1) for s in (-1, 1)])
