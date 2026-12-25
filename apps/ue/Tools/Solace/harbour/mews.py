"""Six shop houses on the market lanes, with upper flats, side entrances and service yards.

Local +Y faces the hall; the sign reads left to right along +X. Each address is
an independent visibility unit. Depth and width below are the outer dimensions.
"""

from math import pi, cos, sin
from random import Random
from atelier import Block, finish, glow, metal, WHITE, CREAM, INK, GOLD, TEAL
from tower import DOWN as Z, PEARL, JADE, LAMP, BRASS, OCHRE, SABLE, PAPER, STEEL
from street import fill
from terminus import PANE
from fair import BOARDS, COCO, BONE, BLUE, CORAL

NAMES = ("Sunroom", "Southwind", "LaundryLane", "Grains", "Skyline", "Corner")
PLASTER = ("ecba79", "98b59a", "ecc79c", "d0855b", "97add8", "d7c48d")
TRIM = ("97402c", "295154", "488284", "812930", "2d3f52", "196054")
CORNICE = ("ffe1ab", "d4dcbc", "e4efdd", "ffd398", "f9e5c1", "d9ecb2")
PANELS = ("b3412a", "245253", "459698", "9b1d22", "262e56", "277060")
SAND = finish("limestone", "ffe2af")
WARM = finish("render", "f7e3c1")
GRIT = finish("terrazzo", "827465")
SAGE = metal("8ab8ab")
BLACK = metal("283938")
TOFFEE = finish("oak", "d39756")
WALNUT = finish("oak", "6f3a25")
WIDTH = (9.04, 5.44, 8.92)
CENTERS = (-39.75, -49.55, -59.26)
STONE = finish("limestone", "74675a")
RETAIL = 3.86
ROW = 3.072
ENTRANCE = 1.036


def survey(i):
    return WIDTH[i % 3], (6.39 if i < 3 else 8.13)


def address(i):
    return ((61.72 if i < 3 else 81.31), CENTERS[i % 3], Z, (-90 if i < 3 else 90), 1)


def lane():
    b = Block("Laneways", "Piazza")
    for west, east in ((54.98, 63.5), (79.5, 91.34)):
        b.barrier(((west + east) / 2, -49.55, -0.13), (east - west, 28.64, 0.26))
        if west < 70:
            stripes = (
                (54.98, 61.93, "quay", "dcc3a6"),
                (61.93, 62.11, "bonds", "98745c"),
                (62.11, 63.5, "quay", "efd4b4"),
            )
        else:
            stripes = (
                (79.5, 80.948, "quay", "efd4b4"),
                (80.948, 81.127, "bonds", "98745c"),
                (81.127, 91.34, "quay", "dcc3a6"),
            )
        for x0, x1, key, pigment in stripes:
            fill(b, x0, -63.87, x1, -35.23, 0, finish(key, pigment, "Paved"), "Lane paving", 2.774)
        for y in (-45.553, -53.535):
            for s in (-1, 1):
                b.box(
                    ((west + east) / 2, y + s * 0.74, -0.029),
                    (east - west, 0.112, 0.069),
                    finish("granite", "568984", "Paved"),
                    name="Band",
                )
            b.label_face("iron", ((west + east) / 2, y, 0.006), (0, 0, 1), 0.642, 0.642)
    fill(b, 54.98, -66.164, 55.59, -63.87, 0, finish("quay", "dcc3a6", "Paved"), "Link", 2.7)
    fill(b, 87.41, -66.164, 90.79, -63.87, 0, finish("quay", "dcc3a6", "Paved"), "Link", 2.7)
    b.save(ambient=False, poses=[(0, 0, Z)])


def flat(b, rng, x, y, z, nx, ny, width, paint, balcony):
    # An offset reveal, a ceramic sill and a painted pair of shade shutters.
    def box(u, v, h, l, d, t, c, name):
        b.box((x + ny * u + nx * v, y - nx * u + ny * v, z + h), (l, d, t) if ny else (d, l, t), c, name=name)

    box(0, 0.048, 0, width + 0.183, 0.144, 1.984, SAND, "Reveal")
    box(0, 0.113, 0, width + 0.006, 0.062, 1.827, paint, "Casement")
    b.label_face(
        "window" + str(rng.randint(0, 7)), (x + 0.147 * nx, y + 0.147 * ny, z), (nx, ny, 0), width - 0.111, 1.717
    )
    box(0, 0.151, 0.344, width - 0.05, 0.052, 0.049, paint, "Transom")
    box(0, 0.155, -0.261, 0.045, 0.051, 1.162, paint, "Sash")
    box(0, 0.094, -1.008, width + 0.34, 0.328, 0.12, paint, "Sill")
    if balcony:
        box(0, 0.342, -1.066, width + 0.67, 0.867, 0.151, SAND, "Balcony")
        box(0, 0.741, -0.174, width + 0.561, 0.059, 0.074, paint, "Rail")
        box(0, 0.741, -0.841, width + 0.561, 0.059, 0.056, paint, "Rail")
        for j in range(11):
            box((width + 0.486) * (j / 10 - 0.5), 0.741, -0.603, 0.033, 0.039, 0.857, paint, "Guard")
        for side in (-1, 1):
            box(side * (width + 0.484) * 0.5, 0.382, -0.174, 0.055, 0.728, 0.064, paint, "Return")
    elif rng.random() < 0.55:
        for side in (-1, 1):
            box(side * (width * 0.5 + 0.218), 0.078, 0, 0.283, 0.086, 1.781, paint, "Shutter")
            for h in (-0.639, 0.619):
                box(side * (width * 0.5 + 0.218), 0.118, h, 0.282, 0.03, 0.072, SAND, "Band")


def house(i):
    b = Block("Loft" + NAMES[i], "Crown")
    rng = Random(867 + i)
    w, d = survey(i)
    wall = finish("render", PLASTER[i])
    trim = finish("satin", TRIM[i])
    edge = finish("limestone", CORNICE[i])
    count = (3, 4, 2, 2, 3, 4)[i]
    h = RETAIL + count * ROW
    b.wall((0, -d / 2, (h + RETAIL) / 2), (w, d, h - RETAIL), wall, name="Upper storeys")
    for z, a, v, col in (
        (3.812, 0.206, 0.21, edge),
        (3.99, 0.151, 0.069, trim),
        (h - 0.172, 0.105, 0.14, trim),
        (h + 0.077, 0.274, 0.325, edge),
        (h + 0.269, 0.179, 0.066, trim),
    ):
        b.box((0, -d / 2, z), (w + 2 * a, d + 2 * a, v), col, name="Cornice")
    # Street and inner lane fronts have distinct proportions.
    for j in range(count):
        z = RETAIL + 0.548 + ROW * j + 0.997
        for s in (-1, 1):
            k = max(2, int(w / 2.367))
            for a in range(k):
                x = (a + 0.5) * w / k - w * 0.5
                flat(b, rng, x, 0 if s > 0 else -d, z, 0, s, 1.369, trim, s > 0 and (j + a + i) % 3 == 1)
            if j < 2 or i % 3 == 0:
                for a in (-1, 1):
                    flat(b, rng, s * w * 0.5, -d * (0.5 + a * 0.236), z, s, 0, 1.209, trim, False)
        if j:
            b.box((0, -d / 2, z - 1.414), (w + 0.156, d + 0.146, 0.095), edge, name="String")
    for s in (-1, 1):
        for v in (-0.106, 0.106 - d):
            b.box((s * (w * 0.5 - 0.082), v, (h + RETAIL) / 2), (0.271, 0.266, h - RETAIL), edge, name="Pilaster")
    b.box((0, -d * 0.5, h + 0.269), (w - 0.347, d - 0.338, 0.081), GRIT, name="Roof")
    b.box((0.774, -d * 0.62, h + 1.266), (w * 0.394, d * 0.418, 2.138), wall, name="Head house")
    b.box((0.774, -d * 0.62, h + 2.387), (w * 0.394 + 0.362, d * 0.418 + 0.243, 0.158), trim, name="Coping")
    if i % 2 == 0:
        b.disc((-w * 0.27, -2.043, h + 0.582), 0.357, 0.689, trim, 12, name="Vent")
        b.disc((-w * 0.27, -2.043, h + 0.994), 0.427, 0.17, edge, 12, name="Cowl")
        b.disc((0.137, -d * 0.547, h + 3.683), 0.039, 2.935, BLACK, 8, name="Aerial")
        for m in range(6):
            b.box(
                (0.137, -d * 0.547, h + 4.993 - 0.193 * m), (1.435 - 0.124 * m, 0.047, 0.036), BLACK, name="Array"
            )
    else:
        b.disc((-w * 0.266, -2.176, h + 1.236), 0.771, 1.976, BLACK, 16, name="Water tank")
        for j in range(5):
            b.disc((-w * 0.266, -2.176, h + 0.456 + j * 0.429), 0.826, 0.106, SAGE, 16, name="Band")
    b.save(poses=[address(i)], shadow=True)


def gables():
    for i in range(6):
        house(i)


def display(b, i, x, y, normal, span):
    dx, dy = normal
    pane = finish("satin", TRIM[i])

    def trim(u, v, z, length, depth, h, col, name, solid=False):
        p = (x + dx * v + dy * u, y + dy * v - dx * u, z)
        size = (length, depth, h) if dy else (depth, length, h)
        func = b.wall if solid else b.box
        func(p, size, col, name=name)

    for s in (-1, 1):
        d = span / 2 - ENTRANCE
        u = (ENTRANCE + 0.5 * d) * s
        trim(u, 0, 0.272, d, 0.238, 0.544, pane, "Apron")
        trim(u, 0, 0.578, d + 0.024, 0.301, 0.096, SAND, "Sill")
        trim(u, 0, 1.617, d, 0.015, 2.067, PANE, "Plate glass")
        b.barrier((x + dy * u, y - dx * u, 1.336), (d, 0.22, 2.672) if dy else (0.22, d, 2.672))
        trim(u, 0, 2.403, d, 0.139, 0.067, pane, "Head")
        trim(s * (ENTRANCE + 0.046), 0, 1.376, 0.112, 0.201, 2.752, pane, "Jamb")
        trim(s * (span / 2 - 0.15), 0, 1.431, 0.255, 0.259, 2.862, pane, "Quoin")
        if d > 2.35:
            trim(u, 0, 1.61, 0.06, 0.084, 1.992, pane, "Mullion")
            trim(u, 0.117, 0.286, d - 0.48, 0.023, 0.34, finish("oak", PLASTER[i]), "Panel")
            # Match the roundels on the two exposures of the corner stores.
            b.disc(
                (x + dx * 0.164 + dy * u, y + dy * 0.164 - dx * u, 0.31),
                0.207,
                0.047,
                BRASS,
                16,
                (90, 0, 0) if dy else (0, 90, 0),
                "Token",
            )
            b.roundel(
                "badge" + str(i), (x + dx * 0.195 + dy * u, y + dy * 0.195 - dx * u, 0.31), (dx, dy, 0), 0.194
            )
    trim(0, 0, 3.263, span, 0.223, 1.223, pane, "Fascia", True)
    trim(0, 0.103, 2.631, span, 0.349, 0.119, WALNUT, "Beam")
    trim(0, 0.506, 2.648, span + 0.065, 1.073, 0.092, pane, "Canopy")
    trim(0, 1.035, 2.604, span + 0.096, 0.078, 0.171, SAND, "Lambrequin")
    trim(0, 1.075, 2.582, span + 0.055, 0.011, 0.046, BRASS, "Reveal")
    trim(0, 0.192, 3.216, 3.698, 0.186, 0.972, BRASS, "Frame")
    b.label_face("awning" + str(i), (x + 0.291 * dx, y + 0.291 * dy, 3.216), (dx, dy, 0), 3.637, 0.917)
    for s in (-1, 1):
        trim(s * 1.366, 0.685, 2.588, 1.479, 0.114, 0.054, LAMP, "Overhead")
    ax = x + dy * (ENTRANCE + 0.311)
    ay = y - dx * (ENTRANCE + 0.311)
    trim(ENTRANCE + 0.311, 0.03, 1.83, 0.412, 0.146, 0.269, pane, "Door plate")
    b.label_face("number" + str(i), (ax + dx * 0.108, ay + dy * 0.108, 1.83), (dx, dy, 0), 0.369, 0.212)
    trim(0, 0, 0.011, 1.948, 0.416, 0.023, BRASS, "Saddle")


def billboard(b, i, x, z=5.471):
    # The projecting box is hung from the masonry, readable along either approach.
    y = 0.976
    for h in (z - 1.108, z + 1.108):
        b.box((x, 0.75, h), (0.089, 1.81, 0.081), BLACK, name="Arm")
        b.box((x, 0.146, h), (0.315, 0.135, 0.221), BLACK, 0.021, "Bracket")
    b.box((x, y, z), (0.233, 1.039, 3.037), SAND, 0.04, "Box")
    for s in (-1, 1):
        b.label_face("blade" + str(i), (x + 0.12 * s, y, z), (s, 0, 0), 0.979, 2.973, kind="Glow")
    b.box((x, y + 0.501, z), (0.148, 0.061, 2.865), PANELS[i], name="Enamel")
    for h in (z - 1, z, z + 1):
        b.disc((x, y + 0.547, h), 0.046, 0.079, LAMP, 8, (90, 0, 0), "Bulb")


def rear(b, i, w, d):
    wall = finish("render", PLASTER[i])
    paint = finish("satin", TRIM[i])
    b.wall((0, -d + 0.108, 1.92), (w, 0.216, 3.88), wall, name="Rear")
    b.box((0, -d + 0.223, 1.903), (w - 0.262, 0.037, 3.811), WARM, name="Lining")
    b.box((0, -d - 0.019, 0.141), (w + 0.024, 0.097, 0.298), STONE, name="Kerb")
    b.box((0, -d - 0.029, 1.253), (1.665, 0.191, 2.532), paint, name="Back door")
    b.box((0, -d - 0.139, 1.161), (1.29, 0.086, 2.288), WALNUT, name="Stiles")
    for z, h in ((0.618, 0.814), (1.773, 0.723)):
        b.box((0, -d - 0.182, z), (1.12, 0.047, h), COCO, name="Panel")
    b.box((0, -d - 0.204, 1.612), (0.412, 0.038, 0.256), BRASS, 0.01, "Number")
    b.label_face("number" + str(i), (0, -d - 0.227, 1.612), (0, -1, 0), 0.381, 0.226)
    b.disc((-0.506, -d - 0.237, 1.127), 0.109, 0.083, BRASS, 16, (90, 0, 0), "Latch")
    b.box((0, -d - 0.357, 2.589), (2.013, 0.884, 0.143), paint, name="Ledge")
    b.box((0, -d - 0.39, 2.487), (0.662, 0.16, 0.061), LAMP, name="Strip")
    for s in (-1, 1):
        x = w * 0.318 * s
        b.box((x, -d - 0.037, 2.07), (1.131, 0.166, 1.168), paint, name="Frame")
        b.box((x, -d - 0.121, 2.07), (0.973, 0.016, 1.028), BLUE, name="Pane")
        for j in range(5):
            b.box((x + 0.19 * (j - 2), -d - 0.156, 2.067), (0.044, 0.047, 1.011), SAND, name="Bars")
        b.disc((s * (w * 0.5 - 0.241), -d - 0.094, 1.952), 0.083, 3.954, BLACK, 10, name="Drainpipe")


def shop(i):
    w, d = survey(i)
    b = Block("Shop" + NAMES[i], "Mews")
    wall = finish("tile", PLASTER[i])
    b.box((0, -d / 2, 0.001), (w, d, 0.021), finish("terrazzo", CORNICE[i], "Paved"), name="Terrazzo")
    b.box((0, -d / 2, 3.785), (w, d, 0.149), WARM, name="Plaster")
    display(b, i, 0, -0.021, (0, 1), w)
    rear(b, i, w, d)
    billboard(b, i, w * 0.395 * (-1 if i < 3 else 1))
    for s in (-1, 1):
        x = s * (w - 0.219) / 2
        if (i == 0 and s < 0) or (i == 3 and s > 0):
            display(b, i, x, -d / 2, (s, 0), d)
        else:
            b.wall((x, -d / 2, 1.917), (0.221, d, 3.874), wall, name="Tile")
            b.box((x - s * 0.115, -d / 2, 1.929), (0.033, d - 0.229, 3.756), WARM, name="Lining")
            for z, h, c in ((0.22, 0.44, GRIT), (0.52, 0.12, WALNUT), (2.91, 0.143, COCO)):
                b.box((x + s * 0.041, -d / 2, z), (0.241, d - 0.112, h), c, name="Belt")
            # Glazed clerestory over an inset street sign.
            for k in (-1, 0, 1):
                v = -d / 2 + k * (d - 1.156) * 0.334
                b.box((x + 0.123 * s, v, 2.163), (0.082, d * 0.245, 0.956), WALNUT, name="Frame")
                b.box((x + 0.172 * s, v, 2.163), (0.038, d * 0.226, 0.776), TEAL, name="Glass")
                for j in range(3):
                    b.box((x + 0.183 * s, v + j * 0.267 - 0.267, 2.166), (0.049, 0.032, 0.777), SAND, name="Bars")
            b.label_face("awning" + str(i), (x + 0.176 * s, -d / 2, 1.136), (s, 0, 0), 2.762, 0.682)
    for k in (-1, 1):
        b.box((0, -d * 0.524 - k * 1.329, 3.616), (w - 0.411, 0.147, 0.194), COCO, name="Beam")
        for t in (-1, 1):
            x = t * w * 0.236
            b.disc((x, -d * 0.524 - k * 1.329, 3.477), 0.236, 0.142, BRASS, 16, name="Cap")
            b.disc((x, -d * 0.524 - k * 1.329, 3.381), 0.202, 0.079, LAMP, 16, name="Light")
    b.lamp((0, -d * 0.47, 2.62), 182, 5.778, (1, 0.856, 0.712))
    b.save(poses=[address(i)], shadow=True)


def frontages():
    for i in range(6):
        shop(i)
