"""Summer sundaes and coastal porcelain; the last two counters of the market."""

from math import sin, cos, pi
from random import Random
from mathutils import Vector
from atelier import Block, finish, metal, tabletop, WHITE
from kiosk import OFFSETS, TOP, placement, CUT, SWATCH, BORDER
from fair import BLUE, BONE, IRON, JADE, CORAL, BOARDS, TRIM, QUINCE
from tower import BRASS, STEEL, SABLE, LAMP
from florist import Bouquet, ROSE

COBALT = "194e90"
GINGER = "db8654"
GLAZE = "b7e1da"
MILK = "ffedd6"
INDIGO = "27426c"
PAPAYA = "fd9164"
TILES = finish("tile", "cff2f2")
EARTH = finish("terrazzo", "fff4dc")


def teapot(b, x, y, z, colour, band, s=1):
    def place(u, v, w):
        return (x + u * s, y + v * s, z + w * s)

    def spin(profile, col, name):
        b.spin((x, y, z), [(r * s, h * s) for r, h in profile], col, name, 16)

    spin(
        [
            (0, 0),
            (0.106, 0),
            (0.106, 0.018),
            (0.154, 0.049),
            (0.181, 0.126),
            (0.174, 0.192),
            (0.138, 0.247),
            (0.11, 0.259),
            (0, 0.259),
        ],
        colour,
        "Body",
    )
    spin(
        [
            (0.103, 0.235),
            (0.114, 0.258),
            (0.115, 0.272),
            (0.061, 0.29),
            (0.018, 0.29),
            (0.018, 0.31),
            (0.037, 0.319),
            (0.028, 0.337),
            (0, 0.338),
        ],
        band,
        "Knob",
    )
    spin([(0.18, 0.143), (0.184, 0.146), (0.183, 0.152), (0.179, 0.153)], band, "Ring")
    b.tube(
        [
            place(0, 0.13, 0.192),
            place(0, 0.214, 0.21),
            place(0, 0.266, 0.202),
            place(0, 0.279, 0.167),
            place(0, 0.267, 0.128),
            place(0, 0.222, 0.084),
            place(0, 0.137, 0.077),
        ],
        s * 0.018,
        band,
        "Handle",
        8,
    )
    # Cast spout with flared and hollowed lip, from the foot to the mouth.
    line = [
        (-0.116, 0.101, 0.071),
        (-0.183, 0.127, 0.058),
        (-0.232, 0.21, 0.034),
        (-0.271, 0.245, 0.032),
        (-0.296, 0.255, 0.042),
        (-0.296, 0.255, 0.027),
        (-0.265, 0.241, 0.019),
    ]
    pts = [
        place(r * cos(i * pi / 6), v + 0.58 * r * sin(i * pi / 6), w + 0.813 * r * sin(i * pi / 6))
        for v, w, r in line
        for i in range(12)
    ]
    faces = [
        (k + i, k + (i + 1) % 12, k + 12 + (i + 1) % 12, k + i + 12) for k in range(0, 72, 12) for i in range(12)
    ]
    b.mesh(pts, faces, colour, "Pitcher lip", True)
    b.mesh(pts[-12:], [tuple(range(12))], INDIGO, "Spout")
    for i in range(6):
        v = (i - 2.5) * 0.348
        b.disc(
            place(0.171 * cos(v), 0.171 * sin(v), 0.1),
            s * 0.016,
            0.012 * s,
            band,
            8,
            (0, 90, v * 180 / pi),
            "Plum motif",
        )


def pitcher(b, x, y, z, s, col, rim):
    p = [
        (0, 0),
        (0.094, 0),
        (0.096, 0.029),
        (0.153, 0.114),
        (0.169, 0.218),
        (0.15, 0.296),
        (0.068, 0.412),
        (0.063, 0.529),
        (0.088, 0.551),
        (0.085, 0.561),
        (0.078, 0.56),
        (0.054, 0.528),
        (0.059, 0.409),
        (0.097, 0.318),
        (0, 0.298),
    ]
    b.spin((x, y, z), [(a * s, h * s) for a, h in p], col, "Ginger jar", 16)
    for h, r in ((0.03, 0.096), (0.116, 0.158), (0.127, 0.161), (0.256, 0.163), (0.447, 0.068), (0.552, 0.09)):
        b.disc((x, y, z + s * h), s * r, 0.011 * s, rim, 16, name="Blue slip")
    for i in range(8):
        a = i * pi / 4
        b.ball(
            (x + s * 0.164 * cos(a), y + s * 0.164 * sin(a), z + s * 0.211),
            (0.016 * s, 0.016 * s, 0.042 * s),
            rim,
            "Petal",
            6,
            4,
        )


def chawan(b, x, y, z, s, col, band):
    b.spin(
        (x, y, z),
        [
            (s * r, s * w)
            for r, w in [
                (0, 0),
                (0.079, 0),
                (0.079, 0.019),
                (0.13, 0.068),
                (0.149, 0.108),
                (0.161, 0.162),
                (0.151, 0.163),
                (0.14, 0.119),
                (0.1, 0.063),
                (0.079, 0.053),
                (0, 0.044),
            ]
        ],
        col,
        "Tea bowl",
        16,
    )
    b.spin(
        (x, y, z),
        [
            (s * r, s * w)
            for r, w in [
                (0.149, 0.11),
                (0.155, 0.121),
                (0.161, 0.151),
                (0.163, 0.165),
                (0.151, 0.166),
                (0.15, 0.158),
            ]
        ],
        band,
        "Dip",
        16,
    )


def porcelain():
    b = Block("CeladonStall")
    for j, y in enumerate(OFFSETS):
        for row in range(2):
            z = TOP + 0.024 + 0.126 * row
            x = -0.225 - 0.492 * row
            count = (4, 3, 2)[j]
            pins = []
            for i in range(count):
                v = y + (i - (count - 1) / 2) * (0.384, 0.5, 0.685)[j]
                skin = (COBALT, GLAZE, MILK, GINGER)[(i + j * 2 + row) % 4]
                trim = INDIGO if skin in (GLAZE, MILK) else MILK
                if j == 0:
                    chawan(b, x, v, z, 1, skin, trim)
                    if row:
                        chawan(b, x, v, z + 0.072, 1, trim, skin)
                elif j == 1:
                    pitcher(b, x, v, z, (0.71, 1.039, 0.592)[i] + 0.21 * row, skin, trim)
                else:
                    teapot(b, x, v, z, skin, trim)
                pins.append((x, v, 0.092))
            tabletop(b.box((x, y, (TOP + z) / 2), (0.486, 1.548, z - TOP), SABLE, 0.006, "Stand"), 0.093, pins)
        for k in range(3):
            v = y + (k - 1) * 0.54
            pitcher(b, -2.548, v, 0.886, 0.79 + 0.21 * (k % 2), GLAZE if k != 1 else MILK, INDIGO)
    b.save(poses=[placement(5)])


def syrup(b, x, y, z, col):
    b.spin(
        (x, y, z),
        [(0, 0), (0.076, 0), (0.079, 0.26), (0.067, 0.303), (0.031, 0.345), (0.031, 0.407), (0, 0.407)],
        col,
        "Syrup",
        12,
    )
    b.disc((x, y, z + 0.174), 0.08, 0.128, MILK, 12, name="Paper")
    b.disc((x, y, z + 0.425), 0.04, 0.056, BRASS, 12, name="Pump")
    b.tube(
        [(x, y, z + 0.448), (x, y, z + 0.484), (x + 0.102, y, z + 0.484), (x + 0.12, y, z + 0.451)],
        0.012,
        STEEL,
        "Pour",
        6,
    )


def scoop(b, x, y, z, flavour, i, rng):
    b.spin(
        (x, y, z),
        [(0, 0), (0.058, 0), (0.094, 0.135), (0.088, 0.162), (0.052, 0.159), (0, 0.152)],
        GINGER,
        "Wafer cone",
        12,
    )
    for j in range(8):
        a = j * pi / 4
        pts = []
        for u in (-1, 1):
            path = [
                (
                    x + (0.059 + 0.035 * t) * cos(a + u * 0.681 * t),
                    y + (0.059 + 0.035 * t) * sin(a + u * 0.681 * t),
                    z + 0.132 * t,
                )
                for t in (0, 0.333, 0.667, 1)
            ]
            b.tube(path, 0.0028, "f4c065", "Waffle", 4)
    for j in (-1, 1):
        b.ball((x, y + j * 0.049, z + 0.176), (0.071, 0.067, 0.069), flavour, "Scoop", 10, 6)
    b.ball((x, y, z + 0.258), 0.079, MILK, "Cream", 12, 6)
    b.ball((x + 0.004, y - 0.014, z + 0.332), 0.026, "bb2541", "Cherry", 8, 5)
    b.tube(
        [(x, y - 0.014, z + 0.346), (x - 0.012, y - 0.01, z + 0.38), (x - 0.027, y + 0.008, z + 0.391)],
        0.0028,
        "566721",
        "Stalk",
        4,
    )
    b.box((x - 0.043, y + 0.071, z + 0.296), (0.023, 0.067, 0.156), CUT, 0.004, "Biscuit", rot=(-24, 0, 0), segs=1)
    for k in range(7):
        a = 2 * pi * k / 7
        b.ball(
            (x + 0.061 * cos(a), y + 0.058 * sin(a), z + 0.307),
            (0.006, 0.012, 0.007),
            rng.choice(("cf3f57", "389796", "fa9c2f", "673d39")),
            "Hundreds and thousands",
            5,
            3,
        )


def gelato():
    b = Block("Sundae")
    rng = Random(715)
    for i, y in enumerate(OFFSETS):
        col = ("fa7d9f", "ffb82a", "81ceae")[i]
        b.box((-0.439, y, TOP + 0.095), (0.79, 1.568, 0.19), TILES, 0.028, "Ice chest")
        b.box((-0.439, y, TOP + 0.178), (0.806, 1.577, 0.051), MILK, 0.018, "Rim")
        b.box((-0.611, y, TOP + 0.213), (0.392, 1.459, 0.071), STEEL, 0.017, "Gastronorm pan")
        b.box((-0.611, y, TOP + 0.241), (0.362, 1.427, 0.045), col, 0.021, "Frozen custard")
        for k in range(9):
            b.ball((-0.611, y + (k - 4) * 0.144, TOP + 0.266), (0.17, 0.087, 0.036), col, "Ripple", 10, 5)
        b.box((-0.223, y, TOP + 0.222), (0.239, 1.469, 0.038), INDIGO, 0.017, "Slate")
        # Food models in a glass-fronted display. Keep the reveal in front of the tickets.
        for k in range(4):
            v = y + (k - 1.5) * 0.351
            b.disc((-0.231, v, TOP + 0.253), 0.103, 0.024, BRASS, 16, name="Foot")
            scoop(b, -0.231, v, TOP + 0.265, col, i, rng)
        for s in (-1, 1):
            b.rod((-0.08, y + s * 0.739, TOP + 0.198), (-0.08, y + s * 0.739, TOP + 0.672), 0.017, STEEL, "Post")
            b.rod((-0.08, y + s * 0.739, TOP + 0.672), (-0.639, y + s * 0.739, TOP + 0.672), 0.017, STEEL, "Stay")
        b.box((-0.363, y, TOP + 0.69), (0.592, 1.502, 0.016), finish("plain", WHITE, "Pane"), 0.003, "Glass")
        for j in range(5):
            syrup(b, -2.594, y + (j - 2) * 0.242, 0.886, [GINGER, GLAZE, col, INDIGO, col][j])
    b.save(poses=[placement(4)])
