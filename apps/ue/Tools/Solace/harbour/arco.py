"""Arco, a violin workshop on Lyre Lane. Models stand at true instrument size."""

from math import sin, cos, pi
from atelier import Block, finish, metal
from lyre import X, WIDTH, BASE, FRONT, address, OAK, WALNUT, INK, BRASS, BONE
from tower import LAMP, SABLE
from glasswalk import BISQUE, PARCHMENT
import lib

LACQUER = finish("oak", "b34018")
RIB = finish("oak", "823721")
FIGURE = finish("oak", "dc6e21")
FINGER = finish("oak", "230f12")
CHIN = finish("satin", "23191e")
STRINGS = metal("e2dbc5")
BRIDGE = finish("oak", "f9ca81")
VELVET = finish("cloth", "59304b")
GOLD = metal("e6a945")
RED = finish("oak", "712732")

# Anchor at the lower button and face out along local X. All tuning, bridge and bow
# parts follow the instrument in Blender. The cellos use a longer endpin in the stand.
SHOW = [
    (-0.572, -2.643, 0.899, 0, 1.09),
    (-0.572, -1.946, 0.899, 0, 1.17),
    (-0.496, 2.661, 0.363, 0, 2.357),
    (-0.559, 1.768, 0.899, -15, 1.02),
    (-3.039, -2.977, 0.433, 59, 2.303),
    (-3.026, 2.936, 0.433, -59, 2.303),
    (-5.662, -0.726, 1.117, 0, 1.313),
    (-5.662, 0.128, 1.117, 0, 1.27),
]


def outline():
    # Lower and upper bouts with a curved waist and pointed corners.
    def curve(p0, p1, p2, p3):
        for k in range(8):
            f = k / 8
            yield tuple(
                x * (1 - f) ** 3 + 3 * y * f * (1 - f) ** 2 + 3 * z * f * f * (1 - f) + t * f**3
                for x, y, z, t in zip(p0, p1, p2, p3)
            )

    rim = [
        *curve((0, 0), (0.077, 0), (0.104, 0.026), (0.103, 0.076)),
        *curve((0.103, 0.076), (0.102, 0.119), (0.077, 0.116), (0.086, 0.139)),
        *curve((0.086, 0.139), (0.043, 0.145), (0.041, 0.219), (0.077, 0.229)),
        *curve((0.077, 0.229), (0.055, 0.244), (0.085, 0.247), (0.084, 0.296)),
        *curve((0.084, 0.296), (0.084, 0.338), (0.034, 0.356), (0, 0.356)),
    ]
    return rim + [(0, 0.356)] + [(-y, z) for y, z in reversed(rim[1:])]


def violin():
    b = Block("Cello")
    rim = outline()
    b.shape([(-0.019, w * 0.974, z) for w, z in rim], (0.036, 0, 0), RIB, "Ribs")
    for x, d, m in [(-0.022, 0.004, LACQUER), (0.017, 0.006, FIGURE)]:
        b.shape([(x, w, z) for w, z in rim], (d, 0, 0), m, "Belly" if x > 0 else "Back")
        b.tube(
            [(x + d if x > 0 else x, w * 0.967, 0.178 + 0.976 * (z - 0.178)) for w, z in rim],
            0.0011,
            FINGER,
            "Purfling",
            5,
            True,
        )
    # Scroll, mortise, nut and fingerboard.
    b.shape(
        [
            (-0.011, -0.013, 0.345),
            (-0.002, -0.013, 0.485),
            (0.017, -0.013, 0.554),
            (0.035, -0.013, 0.555),
            (0.024, -0.013, 0.476),
            (0.028, -0.013, 0.341),
        ],
        (0, 0.026, 0),
        FIGURE,
        "Neck",
        0.002,
    )
    for i in range(4):
        side = -1 if i % 2 else 1
        x = 0.013 + 0.004 * i
        z = 0.501 + i * 0.0165
        b.rod((x, -0.017 * side, z), (x, 0.027 * side, z), 0.003, FINGER, "Peg", 8)
        b.ball((x, 0.031 * side, z), (0.007, 0.005, 0.009), CHIN, "Key")
    for k, (d, y, r) in enumerate(((0.017, 0, 0.016), (0.029, 0.0, 0.010), (0.034, 0, 0.006))):
        b.disc((0.027, y, 0.566), r, d, LACQUER if k != 1 else FIGURE, 18, (90, 0, 0), "Scroll", 0.0007)
    b.shape(
        [(0.038, -0.021, 0.216), (0.038, 0.021, 0.216), (0.031, 0.012, 0.489), (0.031, -0.012, 0.489)],
        (-0.008, 0, 0),
        FINGER,
        "Fingerboard",
    )
    b.box((0.032, 0, 0.488), (0.009, 0.027, 0.004), CHIN, name="Nut")
    b.shape(
        [(0.034, -0.009, 0.014), (0.034, 0.009, 0.014), (0.04, 0.021, 0.109), (0.04, -0.021, 0.109)],
        (-0.009, 0, 0),
        FINGER,
        "Tailpiece",
    )
    b.ball((0.031, 0.045, 0.034), (0.013, 0.042, 0.029), CHIN, "Chin rest", 18)
    b.ball((0.032, 0.045, 0.04), (0.012, 0.037, 0.024), FINGER, "Cup", 18)
    b.rod((0, 0, -0.005), (0, 0, 0.011), 0.006, CHIN, "Button")
    b.rod((0.036, 0, 0.027), (0.0, 0, 0.0), 0.003, CHIN, "Button loop")
    for side in (-1, 1):
        b.tube(
            [
                (0.024, side * y, z)
                for y, z in [
                    (0.053, 0.118),
                    (0.056, 0.115),
                    (0.059, 0.12),
                    (0.046, 0.132),
                    (0.04, 0.154),
                    (0.037, 0.173),
                    (0.028, 0.182),
                    (0.026, 0.188),
                    (0.031, 0.193),
                ]
            ],
            0.0023,
            FINGER,
            "Sound hole",
            8,
        )
        for w, z in ((0.053, 0.117), (0.03, 0.19)):
            b.disc((0.024, side * w, z), 0.0045, 0.002, CHIN, 12, (0, 90, 0), "Eye")
        b.rod((0.021, 0.019 * side, 0.157), (0.051, 0.016 * side, 0.157), 0.004, BRIDGE, "Bridge foot", 8)
    b.box((0.05, 0, 0.157), (0.013, 0.049, 0.006), BRIDGE, 0.001, "Bridge")
    for k in range(4):
        w = (k - 1.5) * 0.0091
        b.tube(
            [(0.041, w, 0.107), (0.057, w, 0.157), (0.041, w * 0.507, 0.489), (0.025, w, 0.544 - k * 0.016)],
            0.00088,
            STRINGS,
            "String",
            5,
        )
        b.disc((0.041, w, 0.099), 0.0021, 0.006, GOLD, 8, (0, 90, 0), "Tuner")
    b.rod((0.018, -0.151, -0.011), (0.018, -0.151, 0.677), 0.0033, RIB, "Bow", 8)
    b.box((0.018, -0.138, 0.051), (0.013, 0.024, 0.057), FINGER, 0.002, "Frog")
    b.box((0.018, -0.14, 0.674), (0.011, 0.027, 0.011), BRIDGE, 0.002, "Head")
    b.box((0.018, -0.129, 0.37), (0.006, 0.002, 0.605), BONE, name="Hair")
    b.save(poses=[(X + WIDTH + y, FRONT - x, BASE + z, yaw - 90, r) for x, y, z, yaw, r in SHOW])


def music(b, x, y, z):
    b.disc((x, y, z + 0.51), 0.027, 0.966, INK, 10)
    for i in range(3):
        a = i * 2 * pi / 3
        b.rod((x, y, z + 0.247), (x + 0.322 * cos(a), y + 0.322 * sin(a), z), 0.021, INK, "Foot")
    b.box((x, y, z + 1.131), (0.055, 0.636, 0.438), WALNUT, 0.024, "Rest")
    b.box((x + 0.022, y, z + 0.93), (0.112, 0.642, 0.039), OAK, 0.008, "Lip")
    for i in range(2):
        t = y + 0.144 - i * 0.288
        b.label_face("Page" + str(i), (x + 0.031, t, z + 1.14), (1, 0, 0), 0.282, 0.374)
    b.barrier((x, y, z + 0.651), (0.247, 0.642, 1.307))


def studio():
    b = Block("Arco", "Lyre")
    for x, y, z, yaw, r in SHOW:
        b.wall((x, y, z * 0.5), (0.561, 0.637, z - 0.021), RED, 0.015, "Pedestal")
        b.box((x, y, z - 0.012), (0.589, 0.665, 0.034), VELVET, 0.007, "Lining")
        b.box((x, y, 0.115), (0.584, 0.654, 0.173), WALNUT, 0.011, "Foot")
        b.box((x, y, z - 0.05), (0.579, 0.653, 0.024), GOLD, name="Band")
        b.barrier((x, y, z + 0.288 * r), (0.26 * r, 0.34 * r, 0.572 * r))
        # Rest just behind the neck.
        t = yaw * pi / 180
        b.rod(
            (x - 0.071 * r * cos(t), y - 0.071 * r * sin(t), z),
            (x - 0.071 * r * cos(t), y - 0.071 * r * sin(t), z + 0.377 * r),
            0.011 * r,
            INK,
            "Stand",
        )
        b.rod(
            (x - 0.071 * r * cos(t), y - 0.071 * r * sin(t), z + 0.374 * r),
            (x - 0.013 * r * cos(t), y - 0.013 * r * sin(t), z + 0.361 * r),
            0.012 * r,
            BRASS,
            "Neck cradle",
        )
    for side in (-1, 1):
        b.box((-2.746, 4.09 * side, 2.306), (0.938, 0.074, 1.445), GOLD, 0.015, "Frame")
        b.label_face("Quartet", (-2.746, 4.045 * side, 2.306), (0, -side, 0), 0.883, 1.324)
        b.box((-4.551, 4.09 * side, 2.309), (1.134, 0.089, 1.786), WALNUT, 0.031, "Frame")
        b.label_face("Exhibit1", (-4.551, 4.034 * side, 2.309), (0, -side, 0), 1.029, 1.715)
    for y in (-3.01, 2.851):
        b.disc((-4.71, y, 0.542), 0.309, 0.126, VELVET, 24, name="Stool", bevel=0.035)
        for k in range(3):
            a = k * 2 * pi / 3
            b.rod(
                (-4.71 + 0.235 * cos(a), y + 0.235 * sin(a), 0.029),
                (-4.71 + 0.168 * cos(a), y + 0.168 * sin(a), 0.511),
                0.032,
                WALNUT,
                "Leg",
            )
        b.barrier((-4.71, y, 0.276), (0.547, 0.547, 0.548))
    music(b, -4.249, 1.413, 0.029)
    music(b, -4.249, -1.413, 0.029)
    b.box((-5.928, -2.62, 2.197), (0.105, 1.281, 1.937), WALNUT, 0.034, "Backboard")
    b.label_face("Quartet", (-5.867, -2.62, 2.197), (1, 0, 0), 1.239, 1.858)
    b.box((-5.919, 2.518, 2.207), (0.121, 1.207, 2.015), WALNUT, 0.041, "Backboard")
    b.label_face("Exhibit1", (-5.846, 2.518, 2.207), (1, 0, 0), 1.146, 1.911)
    b.typeface("A R C O", (-5.938, 0, 2.712), (1, 0, 0), 2.37, 0.361, BRASS, 0.056)
    b.save(poses=[address(1)])
