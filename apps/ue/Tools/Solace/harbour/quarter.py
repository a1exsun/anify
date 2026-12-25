"""The civic block opposite the two east doors of Clock Station."""

from math import sin, cos, pi
from random import Random
from atelier import Block, metal, finish, glow, WHITE, INK
from tower import DOWN as Z, PEARL, PAPER, JADE, BRASS, STEEL, LAMP, SABLE, OCHRE
from street import CENTRE as Y, fill, PAVER, TILE, GRANITE, BRICK
from viaduct import GREEN, IRON, SAND, LIME, CORN, BAND
from terminus import ESPLANADE, RUN, PORTALS, SPAN, BASE, PANE
from reception import WALNUT, PATINA, EBONY

WEST = 144.5
FRONT = (WEST, Y, Z)
MODULE = 38 / 3
PLUM = finish("render", "914253")
RUBY = metal("9c3039")
BLOOD = finish("render", "642734")
HONEY = finish("limestone", "eaae77")
CELADON = finish("render", "a1c5b2")
BIRCH = finish("render", "dfc59c")
GILT = metal("f2bd65")
NIGHT = metal("253951")
LAGOON = metal("18676c")
INKBLUE = finish("render", "324660")
STUCCO = finish("render", "ffe6c5")
N = (-1, 0, 0)


def court():
    b = Block("Boulevard", "Piazza")

    def area(x0, x1, y0, y1, skin, d):
        tile, code, _ = skin
        fill(b, x0, Y + y0, x1, Y + y1, Z, finish(tile, code, "Paved"), "Footpath", d)

    east = ESPLANADE + RUN
    area(ESPLANADE, east, PORTALS[1] + SPAN, 19, TILE, 2.16)
    area(ESPLANADE, east, -19, PORTALS[0] - SPAN, PAVER, 4.141)
    for x0, x1, stone in [
        (east, 135.483, TILE),
        (135.483, 135.775, GRANITE),
        (135.775, 138.721, BRICK),
        (138.721, 138.937, GRANITE),
        (138.937, 142.678, PAVER),
        (142.678, 142.813, GRANITE),
        (142.813, WEST, TILE),
    ]:
        area(x0, x1, -19, 19, stone, 3.126)
    for i in range(-9, 10):
        for x in (135.688, 138.817, 142.731):
            b.disc((x, Y + i * 2, Z + 0.003), 0.046, 0.011, BRASS, 10, name="Stud")
    # Recessed bronze bicycle lane markers.
    for k in (-16, -8, 5, 16):
        for s in [-1, 1]:
            b.box(
                (137.238 + s * 0.209, Y + k, Z + 0.004),
                (0.513, 0.106, 0.007),
                PEARL,
                name="Chevron",
                rot=(0, 0, -s * 31),
            )
    for p in (-8.971, 4.153, 16.681):
        b.label_face("iron", (141.629, Y + p, Z + 0.007), (0, 0, 1), 0.648, 0.648)
    b.save(ambient=False)


def bay(b, rng, x, y, z, w, h, trim, deep):
    b.box((x, y, z), (0.131, w + 0.273, h + 0.277), trim, name="Stone surround")
    b.box((x - 0.081, y, z), (0.074, w + 0.103, h + 0.109), deep, name="Recess")
    b.label_face("window" + str(rng.randrange(8)), (x - 0.124, y, z), N, w, h)
    b.box((x - 0.133, y, z - h / 2 - 0.067), (0.367, w + 0.362, 0.15), LIME, name="Sill")
    b.box((x - 0.111, y, z + h / 2 + 0.106), (0.301, w + 0.447, 0.116), trim, name="Pediment")
    for s in (-1, 1):
        b.box((x - 0.143, y + w * 0.499 * s, z), (0.081, 0.076, h + 0.016), deep, name="Jamb")
    b.box((x - 0.141, y, z + h * 0.242), (0.078, w, 0.07), deep, name="Transom")


def balconies(b, v, z, trim):
    b.box((-0.559, v, z + 0.088), (1.227, 3.857, 0.164), CORN, 0.031, "Balcony", segs=1)
    for j in range(-7, 8):
        b.box((-1.138, v + j * 0.24, z + 0.612), (0.046, 0.046, 0.918), trim, name="Picket")
    for s in (-1, 1):
        b.box((-0.596, v + s * 1.686, z + 0.645), (1.104, 0.046, 0.063), trim, name="Return")
        b.box((-0.596, v + s * 1.686, z + 1.094), (1.121, 0.067, 0.069), trim, name="Handrail")
        b.rod((-0.136, v + s * 1.476, z - 0.441), (-0.866, v + s * 1.476, z + 0.052), 0.084, trim, "Knee", 6)
    for h in (0.338, 0.908, 1.094):
        b.box((-1.138, v, z + h), (0.066, 3.478, 0.062), trim, name="Balustrade")


def towers():
    b = Block("EastBlock", "Crown")
    rng = Random(7165)
    for i, (n, skin, trim, shade, level) in enumerate(
        [(5, CELADON, STUCCO, LAGOON, 4.97), (3, PLUM, SAND, NIGHT, 7.27), (8, BIRCH, PEARL, NIGHT, 4.97)]
    ):
        y = (i - 1) * MODULE
        rise = 3.314
        depth = [16.773, 18.145, 16.833][i]
        roof = level + rise * n
        b.box((depth / 2, y, level + rise * n / 2), (depth, MODULE - 0.002, rise * n), skin, name="Tenement")
        b.box((depth / 2, y, roof + 0.337), (depth + 0.08, MODULE, 0.636), trim, name="Coping")
        b.box((depth / 2, y, roof + 0.707), (depth + 0.642, MODULE - 0.008, 0.147), shade, name="Drip")
        for dz, d, h, fabric in [
            (0, 0.557, 0.315, trim),
            (0.316, 0.244, 0.121, shade),
            (-0.285, 0.329, 0.217, trim),
        ]:
            b.box((-0.123, y, level + dz), (d, MODULE, h), fabric, name="Belt course")
        for k in range(n):
            z = level + k * rise
            for j in range(4):
                v = y + (j - 1.5) * 2.937
                if i == 1:
                    bay(b, rng, 0, v, z + 1.74, 1.661, 2.125, trim, shade)
                    b.box((-0.142, v, z + 0.377), (0.215, 1.577, 0.346), HONEY, name="Spandrel")
                    if j < 3:
                        b.box((-0.164, v + 1.469, z + rise * 0.5), (0.409, 0.29, rise), SAND, name="Fin")
                elif (k + j) % 2 == i // 2 and k < 6:
                    bay(b, rng, 0, v, z + 1.447, 1.953, 2.408, trim, shade)
                    balconies(b, v, z + 0.031, shade)
                else:
                    bay(b, rng, 0, v, z + 1.773, 1.917, 1.733, trim, shade)
            if i != 1:
                s = i - 1
                for j in range(5):
                    u = 1.973 + j * 3.175
                    b.box((u, y + s * MODULE * 0.5, z + 1.751), (2.114, 0.171, 2.122), trim, name="Stone surround")
                    b.label_face(
                        "window" + str(rng.randrange(8)),
                        (u, y + s * (MODULE * 0.5 + 0.09), z + 1.751),
                        (0, s, 0),
                        1.907,
                        1.911,
                    )
                    b.box((u, y + s * (MODULE * 0.5 + 0.089), z + 0.751), (2.127, 0.308, 0.153), LIME, name="Sill")
        for q in [-1, 1]:
            u = y + q * 5.86
            b.box((-0.093, u, (level + roof) / 2), (0.427, 0.482, roof - level + 0.35), trim, name="Corner strip")
            b.disc((-0.339, u + q * 0.251, (level + roof) / 2), 0.076, roof - level, BAND, 8, name="Downpipe")
        b.box((4.96, y, roof + 1.754), (5.818, 6.58, 2.14), skin, name="Head house")
        b.box((4.96, y, roof + 2.871), (6.161, 6.919, 0.223), trim, name="Cap")
        for j in range(3):
            b.box((1.98, y + 1.311 * (j - 1), roof + 1.737), (0.25, 0.935, 1.196), shade, name="Louvre")
        b.disc((4.16, y + 0.911, roof + 4.632), 0.064, 4.611, IRON, 8, name="Aerial")
        for j in range(4):
            b.rod(
                (4.16, y - 0.463, roof + 6.583 - j * 0.136),
                (4.16, y + 2.242, roof + 6.583 - j * 0.136),
                0.028,
                IRON,
                "Aerial",
                6,
            )
    b.save(poses=[FRONT], shadow=True)


def tenancies():
    b = Block("Birch", "Eastside")
    for s, heading, bright, deep, paint, detail in [
        (-1, "post", CELADON, LAGOON, CELADON, JADE),
        (1, "birch", HONEY, NIGHT, BIRCH, RUBY),
    ]:
        v = MODULE * s
        # Two entrances in the central bays. Keep the original outer poster cases.
        b.wall((10.821, v, 2.441), (11.402, MODULE - 0.005, 4.909), paint)
        b.wall((0.043, v, 1.728), (0.739, 0.608, 3.478), bright)
        for side in [-1, 1]:
            b.wall((0.06, v + side * 4.481, 1.728), (0.76, 3.7, 3.476), bright)
            b.wall((2.731, v + side * 6.127, 2.415), (4.891, 0.193, 4.868), paint)
            for delta in [0.35, 2.59]:
                b.box((-0.178, v + side * delta, 1.626), (0.371, 0.121, 3.252), deep, name="Jamb")
            b.box((-0.193, v + side * 1.481, 3.283), (0.367, 2.311, 0.337), deep, name="Header")
            b.box((-0.382, v + side * 1.481, 3.312), (0.03, 1.982, 0.081), GILT, name="Band")
            b.box((0.04, v + side * 1.481, 0.012), (0.641, 2.318, 0.027), BRASS, name="Sill")
        for z, h, t, c in [
            (0.113, 0.229, 0.657, BAND),
            (0.331, 0.206, 0.596, LIME),
            (3.559, 0.225, 0.681, deep),
            (3.913, 0.696, 0.655, bright),
            (4.291, 0.115, 0.784, BRASS),
            (4.459, 0.219, 0.751, deep),
            (4.582, 0.137, 0.832, CORN),
        ]:
            if z < 1:
                for side in [-1, 1]:
                    b.box((0.031, v + side * 4.479, z), (t, 3.687, h), c, name="Plinth")
            else:
                b.box((0.031, v, z), (t, MODULE - 0.004, h), c, name="Spandrel")
        for j in range(-2, 3):
            u = v + 2.986 * j
            b.box((-0.146, u, 1.938), (0.441, 0.468, 3.324), CORN, 0.023, "Pilaster", segs=1)
            for h in (3.241, 0.465):
                b.box((-0.169, u, h), (0.549, 0.621, 0.302), SAND, 0.017, "Capital", segs=1)
            for i in (-1, 0, 1):
                b.box((-0.378, u + 0.114 * i, 1.93), (0.047, 0.053, 2.74), BAND, name="Reeding")
        for q in (-1, 1):
            u = v + q * 4.454
            b.box((-0.162, u, 1.943), (0.173, 2.457, 2.763), deep, 0.061, "Reveal")
            b.box((-0.26, u, 1.943), (0.062, 2.296, 2.614), LIME, name="Mat")
            b.label_face(
                "card" if s < 0 else ("film1" if q < 0 else "film3"),
                (-0.296, u, 1.942),
                N,
                2.177 if s < 0 else 1.227,
                1.1 if s < 0 else 2.432,
            )
            if s < 0:
                for h in (1.024, 2.863):
                    b.box((-0.321, u, h), (0.079, 2.222, 0.086), deep, name="Trim")
            else:
                for t in [-1, 1]:
                    b.box((-0.302, u + t * 0.948, 1.939), (0.079, 0.088, 2.532), detail, name="Trim")
            # small awnings, with rounded valances
            for j in range(9):
                a = u + (j - 4) * 0.283
                c = detail if j % 2 == 0 else PAPER
                b.box((-0.571, a, 3.248), (1.19, 0.281, 0.054), c, name="Canvas", rot=(0, -21, 0))
                b.disc((-1.114, a, 3.011), 0.14, 0.057, c, 12, (0, 90, 0), "Scallop")
                b.box((-1.111, a, 3.035), (0.051, 0.276, 0.112), c, name="Valance")
            for z in (1.264, 3.182):
                b.box((-0.382, v + q * 2.496, z), (0.176, 0.431, 0.238), BRASS, 0.014, "Letter box")
                b.box((-0.473, v + q * 2.496, z), (0.031, 0.344, 0.069), INK, name="Slot")
        b.barrier((-0.042, v, 3.966), (0.738, MODULE, 1.747))
        b.box((-0.412, v, 3.968), (0.159, 4.581, 1.195), BRASS, 0.074, "Shop sign")
        b.label_face(heading, (-0.498, v, 3.968), N, 4.483, 1.096)
        # Profile sign, visible from the side streets.
        a = v + s * 2.84
        b.box((-1.143, a, 3.885), (2.087, 0.143, 0.624), deep, 0.042, "Blade")
        for q in [-1, 1]:
            b.label_face(heading, (-1.143, a + 0.079 * q, 3.885), (0, q, 0), 1.998, 0.493)
            b.rod((-0.159, a + 0.104 * q, 4.498), (-1.839, a + 0.064 * q, 4.196), 0.037, BRASS, "Stay")
        # Continue the rusticated base course round the corner.
        r = v + MODULE * s / 2
        for j in range(6):
            x = 1.588 + j * 2.612
            b.box((x, r, 1.943), (2.345, 0.237, 3.964), CORN, name="Rustication")
            b.box((x, r + 0.127 * s, 2.014), (2.116, 0.132, 3.556), bright, name="Tablet")
            b.box((x, r + 0.219 * s, 2.122), (1.519, 0.085, 2.594), deep, name="Frame")
            b.label_face("film" + str((j + 1 + s) % 4), (x, r + 0.269 * s, 2.122), (0, s, 0), 1.216, 2.444)
        b.box((8.25, r, 4.256), (16.488, 0.56, 0.451), SAND, name="Cornice")
    b.save(poses=[FRONT], shadow=True)
