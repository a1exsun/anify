"""Whale Wash. Matching rows of large drums, a folding station and a denim bench."""

from math import sin, cos, pi
from random import Random
from atelier import Block, finish, metal, glow, CREAM, WHITE
from mews import address, WALNUT, TOFFEE, BLACK, SAGE, WARM
from tower import BRASS, LAMP, STEEL, SABLE

ICE = finish("satin", "a6dde1")
SNOW = finish("satin", "f4f0dc")
BLUE = finish("satin", "297792")
DENIM = finish("cloth", "30627e")
SHOAL = finish("tile", "67aaa8")
OCEAN = metal("25415c")
WINDOW = metal("132a36")
TOWELS = ["d57750", "fff1ba", "21646c", "a2dec0", "d94339", "6baec1", "eead37", "fbcebc", "ffedc8"]


def washer(b, x, y, z, j):
    casing = SNOW if j % 2 else ICE
    b.box((x, y - 0.402, z + 0.627), (1.167, 0.871, 1.242), casing, 0.041, "Enamel", segs=2)
    b.box((x, y + 0.033, z + 1.079), (1.111, 0.03, 0.208), BLUE, 0.014, "Control rail")
    b.box((x - 0.337, y + 0.057, z + 1.085), (0.386, 0.025, 0.163), SNOW, 0.008, "Drawer")
    b.box((x - 0.336, y + 0.078, z + 1.126), (0.329, 0.035, 0.039), STEEL, 0.005, "Pull")
    for i, (r, d, skin) in enumerate([(0.097, 0.056, OCEAN), (0.075, 0.086, STEEL)]):
        b.disc((x - 0.012, y + 0.051, z + 1.083), r, d, skin, 18, (90, 0, 0), "Selector")
    b.box((x - 0.024, y + 0.098, z + 1.119), (0.009, 0.011, 0.05), SABLE, name="Index", rot=(0, -19, 0))
    b.label_face(
        ("warm", "cool", "done")[j % 3], (x + 0.336, y + 0.054, z + 1.081), (0, 1, 0), 0.399, 0.099, kind="Glow"
    )
    for r, v, d, c in [
        (0.432, 0.044, 0.071, OCEAN),
        (0.393, 0.093, 0.071, STEEL),
        (0.362, 0.127, 0.034, BLACK),
        (0.313, 0.143, 0.032, WINDOW),
    ]:
        b.disc((x, y + v, z + 0.512), r, d, c, 32, (90, 0, 0), "Porthole")
    b.box((x + 0.386, y + 0.141, z + 0.522), (0.078, 0.05, 0.251), ICE, 0.017, "Release")
    b.tube(
        [(x + 0.26 * cos(a * 0.126), y + 0.165, z + 0.512 + 0.26 * sin(a * 0.126)) for a in range(9, 23)],
        0.01,
        ICE,
        "Rim light",
        6,
    )
    b.disc((x + 0.426, y + 0.049, z + 0.121), 0.066, 0.016, STEEL, 14, (90, 0, 0), "Trap")
    for k in range(4):
        b.box((x - 0.399, y + 0.043, z + 0.081 + 0.021 * k), (0.24, 0.02, 0.009), OCEAN, name="Grille")


def bank():
    b = Block("WashHouse", "Racks")
    b.box((0, -6.081, 1.856), (8.541, 0.118, 3.671), SHOAL, name="Mosaic")
    for s in (-1, 1):
        for i in range(3):
            x = (1.218 + i * 1.191) * s
            for j in range(2):
                washer(b, x, -5.171, 0.11 + 1.261 * j, i + 3 * s + j + 4)
        b.box((2.41 * s, -5.533, 0.068), (3.612, 1.054, 0.121), OCEAN, name="Foot")
        b.barrier((2.41 * s, -5.487, 1.359), (3.61, 1.018, 2.717))
        b.box((s * 2.411, -5.492, 2.687), (3.638, 1.136, 0.127), OCEAN, 0.021, "Cap")
        b.box((s * 2.411, -5.013, 2.61), (3.512, 0.124, 0.046), LAMP, name="Light")
    b.wall((0, -5.559, 1.411), (1.158, 0.837, 2.694), SNOW, 0.023, "Pier")
    b.label_face("cycles", (0, -5.138, 1.427), (0, 1, 0), 1.053, 1.053)
    b.roundel("whaletail", (0, -5.137, 2.35), (0, 1, 0), 0.347)
    b.box((0, -5.43, 3.12), (8.37, 1.184, 0.734), BLUE, name="Strip")
    b.label_face("whale", (0, -4.835, 3.129), (0, 1, 0), 2.891, 0.666, kind="Glow")
    for x in (-3.53, -2.43, 2.43, 3.53):
        b.roundel("whaletail", (x, -4.835, 3.114), (0, 1, 0), 0.295)
    b.save(poses=[address(2)])


def linen():
    b = Block("Folding", "Racks")
    for x in (-2.317, 2.317):
        b.wall((x, -2.571, 0.864), (2.41, 1.076, 0.087), TOFFEE, 0.019, "Bench")
        for s in (-1, 1):
            b.wall((x + 0.997 * s, -2.571, 0.434), (0.068, 0.966, 0.84), OCEAN, name="Rail")
        b.box((x, -2.571, 0.176), (2.11, 1.039, 0.087), SNOW, name="Shelf")
        b.rod((x, -2.684, 3.713), (x, -2.684, 3.014), 0.015, OCEAN)
        b.box((x, -2.684, 2.978), (2.072, 0.37, 0.245), OCEAN, 0.054, "Softbox")
        b.box((x, -2.684, 2.849), (1.921, 0.298, 0.02), LAMP, name="Diffuser")
        for j in range(4):
            X = x + (j - 1.5) * 0.562
            for k in range(j + 1):
                z = 0.908 + 0.084 * k
                color = finish("cloth", TOWELS[(j + k + (4 if x < 0 else 0)) % 9])
                b.box(
                    (X, -2.572, z + 0.042), (0.442, 0.656, 0.085), color, 0.033, "Fold", rot=(0, 0, sin(j + k) * 4)
                )
                b.box((X, -2.573, z + 0.059), (0.406, 0.666, 0.02), color, 0.008, "Hem", rot=(0, 0, sin(j + k) * 4))
        for h in (0.249, 0.664, 1.179):
            b.box((x * 1.76, -2.771, h), (0.43, 3.903, 0.042), SNOW, name="Shelf")
        for j in range(12):
            X = x * 1.76
            Y = -1.116 - j * 0.305
            C = finish("satin", TOWELS[j % 9])
            b.spin((X, Y, 1.2), [(0, 0), (0.109, 0), (0.11, 0.278), (0.076, 0.319), (0.061, 0.354)], C, "Soap", 9)
            b.disc((X, Y, 1.572), 0.069, 0.047, OCEAN, 9, name="Cap")
            b.roundel(
                "whaletail",
                (X - 0.111 * (1 if x > 0 else -1), Y, 1.353),
                (-1 if x > 0 else 1, 0, 0),
                0.085,
                sides=12,
            )
        b.barrier((x * 1.76, -2.771, 0.78), (0.466, 3.921, 1.551))
        b.wall((x, -0.432, 0.422), (2.493, 0.616, 0.176), DENIM, 0.069, "Seat")
        for j in range(3):
            b.box((x + (j - 1) * 0.834, -0.255, 0.68), (0.816, 0.159, 0.416), DENIM, 0.052, "Back")
        for s in (-1, 1):
            b.box((x + s * 0.979, -0.422, 0.178), (0.147, 0.418, 0.351), STEEL, name="Support")
    b.save(poses=[address(2)])
