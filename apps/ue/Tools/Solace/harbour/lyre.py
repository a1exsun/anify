"""North shops below No. 08. The opening pairs face Lyre Lane behind a striped canopy."""

from math import pi, sin, cos
from atelier import Block, finish, metal, glow
from tower import DOWN as Z, LAMP, BRASS, SABLE, PAPER, JADE
from glasswalk import BISQUE, PLINTH, SEAL, IRON, CORNICE, PARCHMENT
from shopfront import doors, glass
from street import fill

WIDTH = 9.01
X = 0.165
FRONT = -16.41
BASE = Z + 0.006
PAINT = ["20645a", "842934", "1a4255"]
GOLD = ["ed9276", "dc9649", "6cc7be"]
OAK = finish("oak", "b16c35")
WALNUT = finish("oak", "643a24")
INK = finish("satin", "1a2834", "Metal")
BONE = "ffefd6"
MINT = "70b391"


def address(i):
    return (X + i * WIDTH, FRONT, BASE, -90, 1)


def shade(b, col):
    for i in range(23):
        y = (i - 11) * 0.351
        m = finish("cloth", col if i % 2 == 0 else "f7ebd4")
        b.box((0.859, y, 3.614), (1.656, 0.351, 0.074), m, name="Woven canvas", rot=(0, 18, 0))
        b.box((1.637, y, 3.29), (0.061, 0.351, 0.121), m, name="Valance")
        path = [(1.609, y + 0.1755 * cos(t * pi / 12), 3.239 - 0.154 * sin(t * pi / 12)) for t in range(13)]
        b.shape(path, (0.059, 0, 0), m, "Scallop")
    for k in (-1, 1):
        b.rod((0.127, k * 3.771, 2.566), (1.646, k * 3.771, 3.276), 0.038, BRASS, "Arm")
        b.rod((0.147, k * 3.771, 3.796), (1.631, k * 3.771, 3.289), 0.046, INK, "Arm")
    b.rod((1.571, -4.017, 3.273), (1.571, 4.017, 3.273), 0.039, INK, "Roller")


def shop(b, i):
    col = finish("oak", PAINT[i])
    highlight = finish("satin", GOLD[i], "Metal")
    b.wall((-6.16, 0, 2.096), (0.216, 8.833, 4.342), PARCHMENT, name="Plaster")
    b.wall((-3.128, 0, 4.031), (6.287, 8.874, 0.184), PAPER, name="Soffit")
    b.wall((-3.112, 0, 4.542), (6.319, 8.958, 1.018), col, name="Parapet")
    b.box((-3.095, 0, 5.077), (6.618, 8.993, 0.169), BISQUE, 0.033, "Coping")
    b.box((-0.014, 0, 4.403), (0.346, 7.994, 0.972), col, 0.051, "Fascia")
    b.label_face("Sign" + str(i), (0.171, 0, 4.416), (1, 0, 0), 4.538, 0.907)
    for h, d, w, m in ((4.958, 0.119, 0.453, BRASS), (3.929, 0.143, 0.418, highlight), (3.819, 0.117, 0.241, INK)):
        b.box((0.122, 0, h), (w, 8.606, d), m, 0.014, "Fillet", segs=1)
    for j in range(8):
        y = (j - 3.5) * 1.069
        b.box(
            (-3.082, y, 0.013),
            (6.193, 1.065, 0.023),
            finish(("terrazzo", "oak", "tile")[i], ("d9bf93", "be8542", "d7d2bd")[i]),
            name="Floor",
        )
    b.barrier((-3.082, 0, 0.011), (6.193, 8.524, 0.027))
    doors(b, col)
    shade(b, PAINT[i])
    for side in (-1, 1):
        y = 4.385 * side
        b.wall((-3.086, y, 1.98), (6.218, 0.229, 4.096), PAPER, name="Return")
        b.box((-3.118, y - side * 0.131, 0.686), (6.018, 0.087, 1.374), col, name="Wainscot")
        for t in range(6):
            b.box((-0.566 - t * 0.981, y - side * 0.197, 0.689), (0.109, 0.091, 1.339), col, name="Stiles")
        for z in (0.139, 1.394):
            b.box((-3.119, side * 4.218, z), (6.061, 0.191, 0.125), WALNUT, 0.018, "Dado", segs=1)
        y = 4.182 * side
        b.wall((-0.018, y, 2.511), (0.532, 0.568, 5.079), BISQUE, 0.025, "Pier")
        for h, d, w, m in (
            (0.272, 0.554, 0.628, col),
            (0.59, 0.137, 0.666, highlight),
            (4.915, 0.207, 0.666, WALNUT),
        ):
            b.box((0.016, y, h), (w, w, d), m, 0.019, "Socket", segs=1)
        for j in (-1, 0, 1):
            b.box((0.263, y + j * 0.115, 2.789), (0.046, 0.057, 3.994), CORNICE, name="Reed")
        # Opaque apron, slender top light, open visual into the shop.
        y = 2.585 * side
        b.wall((0, y, 0.314), (0.268, 2.693, 0.639), col, 0.021, "Apron")
        b.barrier((0, y, 2.19), (0.131, 2.713, 3.163))
        glass(b, (0, y, 2.184), (1, 0, 0), 2.691, 3.146)
        b.box((0.032, y, 0.673), (0.45, 2.763, 0.109), WALNUT, 0.015, "Sill")
        b.box((0.024, y, 2.926), (0.213, 2.761, 0.13), col, 0.012, "Transom", segs=1)
        for j in range(6):
            b.box((0.048, y + (j - 2.5) * 0.466, 3.397), (0.072, 0.033, 0.828), BRASS, name="Fanlight bar")
        for j in (-1, 1):
            b.box((0.141, y + j * 0.623, 0.343), (0.066, 1.164, 0.398), highlight, 0.021, "Frame")
            b.box((0.186, y + j * 0.623, 0.343), (0.028, 1.082, 0.328), col, name="Inset")
            b.box((0.022, y + j * 0.726, 1.79), (0.123, 0.078, 2.214), col, 0.01, "Mullion")
        b.roundel("Symbol" + str(i), (0.17, side * 3.139, 4.433), (1, 0, 0), 0.365)
        for z in (3.984, 4.722):
            b.rod((0.19, side * 3.739, z), (1.104, side * 3.739, z), 0.039, BRASS, "Blade arm", 8)
        y = side * 3.739
        b.disc((0.869, y, 4.348), 0.417, 0.143, INK, 40, (90, 0, 0), "Sign")
        for s in (-1, 1):
            b.roundel("Symbol" + str(i), (0.869, y + s * 0.084, 4.348), (0, s, 0), 0.383)
        for x in (-0.522, -3.758):
            y = side * 2.191
            b.rod((x, y, 3.957), (x, y, 3.191), 0.014, IRON, "Wire")
            b.disc((x, y, 3.151), 0.272, 0.193, col, 20, name="Shade", r2=0.091)
            b.disc((x, y, 3.047), 0.266, 0.035, LAMP, 20, name="Light")
            b.disc((x, y, 3.281), 0.077, 0.066, BRASS, 12)
    for z in (0.138, 1.392, 3.861):
        b.box((-6.001, 0, z), (0.128, 8.554, 0.134), WALNUT, name="Band")
    b.box((-6.031, 0, 0.703), (0.073, 8.514, 1.376), col, name="Dado")
    b.lamp((-3.604, 0, 2.991), 233, 6.103, (1, 0.74, 0.537))
    b.lamp((-1.188, 0, 2.24), 171, 5.224, (1, 0.859, 0.716))
    b.save(poses=[address(i)], shadow=True)


def row(i):
    shop(Block(["BloomHouse", "FiddleHouse", "ClockHouse"][i], "Lyre"), i)
