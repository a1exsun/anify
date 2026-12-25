"""Minute. Tall clocks and a bench with loose parts and a balance on the watchmaker's mat."""

from math import cos, sin, pi
from atelier import Block, finish, metal
from lyre import X, WIDTH, BASE, FRONT, address, OAK, WALNUT, INK, BRASS, BONE
from tower import LAMP, JADE, PEARL
from glasswalk import SEAL
from shopfront import glass
from molen import THATCH

LACQUER = finish("oak", "4c2820")
WOOD = finish("oak", "a3572c")
DEEP = finish("oak", "1e3c4a")
GOLD = metal("e6ac52")
COPPER = metal("a7653a")
JET = finish("satin", "141f27", "Metal")
SILVER = metal("bbd3d1")
BAIZE = finish("cloth", "2b5a54")
DIAL = -5.714


def regulator():
    # Facing the street along -Y. The original station hands point along -X.
    return (X + 2 * WIDTH + 0.11, FRONT - (DIAL + 0.181), BASE + 2.141, 90, 0.309)


def timepiece(b, x, y, z, r, index, shell=GOLD):
    b.disc((x - 0.037, y, z), r * 1.06, 0.119, shell, 36, (0, 90, 0), "Bezel", 0.009)
    b.disc((x + 0.019, y, z), r * 1.011, 0.017, DEEP, 36, (0, 90, 0), "Case")
    b.roundel("Time" + str(index), (x + 0.036, y, z), (1, 0, 0), r)
    if index:
        b.disc((x + 0.041, y, z), r * 0.043, 0.023, GOLD, 8, (0, 90, 0), "Bearing")


def grandfather(b, x, y, kind):
    m = (LACQUER, DEEP, WOOD)[kind]
    b.wall((x, y, 0.211), (0.591, 0.797, 0.363), m, 0.027, "Plinth")
    b.wall((x - 0.119, y, 1.126), (0.267, 0.613, 1.48), m, 0.019, "Box")
    b.box((x + 0.028, y, 1.144), (0.053, 0.484, 1.436), "221b1f", name="Back")
    b.wall((x, y, 2.076), (0.539, 0.789, 0.827), m, 0.031, "Hood")
    b.barrier((x + 0.135, y, 1.243), (0.281, 0.686, 1.713))
    for z, h, w, c in (
        (0.11, 0.107, 0.842, m),
        (0.389, 0.094, 0.851, m),
        (0.446, 0.045, 0.714, GOLD),
        (1.656, 0.071, 0.791, m),
        (1.722, 0.033, 0.811, GOLD),
        (2.49, 0.095, 0.864, m),
        (2.539, 0.019, 0.849, GOLD),
    ):
        b.box((x + 0.028, y, z), (0.644, w, h), c, 0.009, "Stringer")
    for s in (-1, 1):
        b.box((x + 0.101, y + 0.288 * s, 1.045), (0.309, 0.065, 1.228), m, 0.011, "Side")
        b.disc((x + 0.271, y + 0.302 * s, 1.041), 0.041, 1.206, WOOD, 10, name="Column")
        for z in (0.511, 1.597):
            b.disc((x + 0.275, y + 0.302 * s, z), 0.054, 0.061, GOLD, 10)
        b.disc((x + 0.142, y + 0.117 * s, 1.476), 0.008, 0.361, GOLD, 8, name="Cord")
        b.disc((x + 0.142, y + 0.117 * s, 1.161), 0.037, 0.316, GOLD, 10, name="Weight", bevel=0.012)
        b.ball((x + 0.051, y + s * 0.32, 2.627), 0.091, GOLD)
    b.disc((x + 0.199, y, 1.262), 0.023, 0.834, GOLD, 10, name="Rod")
    b.disc((x + 0.211, y, 0.838), 0.183, 0.046, GOLD, 28, (0, 90, 0), "Bob", 0.007)
    b.disc((x + 0.238, y, 0.838), 0.112, 0.023, COPPER, 28, (0, 90, 0), "Hub", 0.006)
    glass(b, (x + 0.255, y, 1.047), (1, 0, 0), 0.54, 1.146)
    timepiece(b, x + 0.314, y, 2.111, 0.324, 1 + kind)
    b.disc((x + 0.043, y, 2.518), 0.274, 0.398, m, 24, (0, 90, 0), "Crest")
    b.disc((x + 0.249, y, 2.618), 0.128, 0.035, GOLD, 20, (0, 90, 0), "Boss", 0.012)


def gear(b, x, y, z, r, teeth, m):
    n = teeth * 4
    pts = []
    for i in range(n):
        t = 2 * pi * i / n
        u = r if i % 4 in (0, 1) else r * 0.881
        pts.append((x + u * cos(t), y + u * sin(t), z))
    b.shape(pts, (0, 0, 0.009), m, "Wheel")
    b.disc((x, y, z + 0.012), 0.247 * r, 0.019, GOLD, 12, name="Arbor")
    b.disc((x, y, z + 0.025), r * 0.107, 0.012, JET, 10, name="Pin")
    for i in range(5):
        t = 2 * pi * i / 5
        b.disc((x + r * 0.542 * cos(t), y + r * 0.542 * sin(t), z + 0.0096), r * 0.209, 0.0016, BAIZE, 12)


def bench(b):
    b.wall((-3.309, 1.937, 0.457), (0.999, 3.411, 0.855), DEEP, 0.024, "Workbench")
    b.box((-3.309, 1.937, 0.906), (1.141, 3.515, 0.091), WOOD, 0.017, "Desk")
    for j in range(3):
        for i in range(3):
            y = 0.881 + 1.077 * i
            b.box((-2.807, y, 0.247 + j * 0.223), (0.079, 1.028, 0.193), JADE, 0.011, "Drawer")
            b.rod((-2.778, y, 0.247 + j * 0.223), (-2.71, y, 0.247 + j * 0.223), 0.031, GOLD, "Pull")
    b.box((-3.234, 1.67, 0.959), (0.821, 1.337, 0.021), BAIZE, 0.013, "Baize pad")
    for j, (x, y, r, t, m) in enumerate(
        [
            (-3.18, 1.284, 0.152, 24, COPPER),
            (-3.389, 1.631, 0.18, 27, BRASS),
            (-3.092, 1.816, 0.103, 17, SILVER),
            (-3.389, 2.017, 0.079, 16, BRASS),
            (-3.158, 2.176, 0.094, 18, GOLD),
        ]
    ):
        gear(b, x, y, 0.97, r, t, m)
    # Spring tweezers, the loupe and a shaded brass work light.
    for i in (-1, 1):
        b.rod((-2.951 + i * 0.014, 1.938, 0.987), (-2.923, 2.264, 0.991), 0.008, SILVER, "Tweezers", 7)
    for z, h, r, m in [
        (0.982, 0.058, 0.119, JET),
        (1.061, 0.119, 0.091, JET),
        (1.113, 0.016, 0.111, GOLD),
        (1.127, 0.01, 0.089, SILVER),
    ]:
        b.disc((-3.292, 0.718, z), r, h, m, 24, name="Loupe", bevel=0.005)
    b.disc((-3.498, 2.772, 0.991), 0.187, 0.079, GOLD, 24, name="Base", bevel=0.019)
    b.tube(
        [
            (-3.498, 2.772, 1.01),
            (-3.498, 2.772, 1.498),
            (-3.426, 2.702, 1.702),
            (-3.229, 2.385, 1.77),
            (-3.143, 2.285, 1.681),
        ],
        0.021,
        GOLD,
        "Arm",
    )
    b.disc((-3.143, 2.285, 1.577), 0.236, 0.216, DEEP, 24, name="Shade", r2=0.109)
    b.disc((-3.143, 2.285, 1.465), 0.215, 0.024, LAMP, 20, name="Light")
    for j in range(3):
        b.disc((-3.271, 3.233, 0.986 + j * 0.077), 0.215, 0.073, COPPER, 24, name="Case", bevel=0.011)


def minute():
    b = Block("Minute", "Lyre")
    grandfather(b, -0.663, 2.211, 1)
    for i in range(3):
        grandfather(b, -5.51, -3.326 + i * 1.032, i)
    # The central regulator uses the same pair of hands and time as Clock Station.
    b.wall((DIAL - 0.127, 0.11, 2.137), (0.193, 2.243, 2.438), DEEP, 0.029, "Standard")
    b.box((DIAL - 0.009, 0.11, 2.138), (0.148, 2.121, 2.291), LACQUER, 0.026, "Frame")
    timepiece(b, DIAL + 0.145, 0.11, 2.141, 0.942, 0)
    for i in range(2):
        t = 1.861 + i * 1.396
        b.box((-5.948, t, 2.173), (0.161, 1.118, 1.891), DEEP, 0.024, "Frame")
        b.label_face("Exhibit2", (-5.859, t, 2.173), (1, 0, 0), 1.031, 1.718)
    for side in (-1, 1):
        y = side * 2.624
        u, w = (3.401, 0.751) if side > 0 else (y, 2.36)
        b.wall((-0.588, u, 0.433), (0.841, w, 0.801), DEEP, 0.024, "Display")
        b.box((-0.588, u, 0.871), (0.912, w + 0.033, 0.104), BAIZE, 0.026, "Pad")
        for i in range(3):
            t = y + side * (-0.732 + i * 0.721)
            if side > 0 and i < 2:
                continue
            for s in (-1, 1):
                b.disc((-0.439, t + s * 0.129, 0.985), 0.052, 0.123, GOLD, 10, name="Foot")
                b.ball((-0.514, t + s * 0.167, 1.378), (0.101, 0.132, 0.097), GOLD, "Bell")
            b.box((-0.523, t, 1.439), (0.064, 0.439, 0.032), JET, 0.013, "Handle")
            timepiece(b, -0.444, t, 1.201, 0.231, i + 1)
    bench(b)
    b.save(poses=[address(2)])
