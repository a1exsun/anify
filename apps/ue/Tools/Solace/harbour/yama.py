"""Hillside storehouses, side doors to the stair and street-facing shop windows."""

from math import sin, cos, pi
from atelier import Block, finish, glow, metal, tabletop
from hill import Z, CROWN, CAST, PALE, TEAK, BROWN, SLATE, BRASS, POLISH, BRONZE
from lanterns import roof, paper, FIRE, RICE, LACQUER, DARK
from shopfront import glass

WEST = (6.18, -41.031, Z + 0.012)
EAST = (20.737, -41.031, Z + 0.012)
EXT = 3.514
DEPTH = 4.024
DECK = 0.081
JAMB = 1.033
WARM = finish("render", "ffe6bd")
COOL = finish("render", "daece1")
LOQUAT = finish("oak", "e6b472")
ASANOHA = finish("oak", "5b3124")
CEIL = finish("oak", "b67551")
WALNUT = finish("oak", "693529")
PINE = finish("oak", "305155")
ROSE = finish("cloth", "c9504e")
BAMBOO = finish("cloth", "b6a062")
WHITE = "fff7df"
BLUE = "326189"
LAMP = glow("ffdfa7")
TILES = [["66453b", "503939", "805442", "634846"], ["315360", "205260", "4d6771", "245767"]]


def house(j):
    b = Block("Ume" if not j else "Egret", "Yama")
    frame = PINE if j else WALNUT
    mortar = COOL if j else WARM
    access = 1 if j == 0 else -1
    b.wall((0, 0, 0.028), (7.064, 8.092, 0.106), frame, 0.023, "Sill")
    for i in range(24):
        x = (i - 11.5) * 0.29
        b.box((x, 0, 0.065), (0.286, 8.023, 0.038), LOQUAT if i % 3 else TEAK, name="Floor")
    b.wall((0, -DEPTH, 1.855), (7.141, 0.174, 3.692), mortar, name="Back")
    b.wall((-access * EXT, 0, 1.855), (0.184, 8.067, 3.692), mortar, name="Outer")
    b.box((0, 0, 3.621), (7.125, 8.173, 0.192), CEIL, name="Lath")
    for i in range(-3, 4):
        b.box((0, 1.124 * i, 3.486), (7.028, 0.109, 0.167), frame, name="Joist")
        b.box((-access * 3.394, 1.124 * i, 1.743), (0.128, 0.116, 3.412), frame, name="Joist")
    for s in [-1, 1]:
        b.box((s * 2.153, 0, 3.385), (0.202, 8.104, 0.208), frame, name="Tie")
        b.box((s * EXT, 0, 3.471), (0.28, 8.091, 0.192), frame, name="Eave")
        b.box((0, s * DEPTH, 3.483), (7.197, 0.33, 0.231), frame, name="Eave")
        if s != access:
            b.box((3.421 * s, 0, 0.191), (0.228, 8.134, 0.277), frame, name="Skirt")
        b.box((s * 2.255, -3.937, 1.851), (0.161, 0.152, 3.638), frame, name="Stud")

    # The two entrances face different footpaths. All floor edges are step height.
    def cut(n, d, t0, t1):
        u, v = n

        def point(t, z, f=0):
            return (u * (d + f) + v * t, v * (d + f) - u * t, z)

        def size(w, dep, h):
            return (w, dep, h) if v else (dep, w, h)

        mid = (t0 + t1) / 2
        width = t1 - t0
        b.wall(point(mid, 0.401), size(width, 0.151, 0.782), frame, name="Knee")
        b.barrier(point(mid, 1.882), size(width, 0.109, 2.183))
        b.box(point(mid, 0.454, 0.081), size(width - 0.136, 0.024, 0.47), mortar, 0.012, "Panel")
        b.box(point(mid, 0.792), size(width, 0.293, 0.084), CEIL, 0.01, "Sill")
        glass(b, point(mid, 1.783), (*n, 0), width, 1.927)
        b.box(point(mid, 2.885), size(width, 0.156, 0.341), WARM, name="Header")
        b.box(point(mid, 3.205), size(width, 0.147, 0.397), LAMP, name="Transom")
        for h in [0.841, 2.759, 3.022, 3.388]:
            b.box(point(mid, h), size(width, 0.197, 0.069), frame, name="Trim")
        for k in range(7):
            t = t0 + (k + 0.5) * width / 7
            b.box(point(t, 3.197, 0.091), size(0.042, 0.049, 0.309), frame, name="Fanlight")
            if k < 2 or k >= 5 or k == 3:
                b.box(point(t, 1.801), size(0.05, 0.13, 1.937), frame, name="Light")
        for t in (t0, t1):
            b.box(point(t, 1.708), size(0.137, 0.261, 3.369), frame, name="Column")
            b.box(point(t, 0.297), size(0.208, 0.308, 0.529), BRONZE, 0.019, "Shoe", segs=1)
            b.box(point(t, 0.597), size(0.204, 0.29, 0.055), PALE, name="Shoe")

    for s in (-1, 1):
        cut((0, 1), DEPTH, *sorted([s * JAMB, s * EXT]))
        cut((access, 0), EXT, *sorted([s * JAMB, s * DEPTH]))
    for d, n in [(DEPTH, (0, 1)), (EXT, (access, 0))]:
        u, v = n

        def sign(t, z, f=0):
            return (u * (d + f) + v * t, v * (d + f) - u * t, z)

        b.rod(sign(-1.263, 3.057, 0.171), sign(1.263, 3.057, 0.171), 0.041, BRASS, "Rod")
        for t in (-1, 0, 1):
            p = sign(0.669 * t, 2.757, 0.193)
            b.box(p, (0.652, 0.012, 0.561) if v else (0.012, 0.652, 0.561), frame, name="Noren")
            for f in (-1, 1):
                b.label_face(
                    "Flag" + str(j),
                    sign(t * 0.669, 2.757, 0.204 if f > 0 else 0.181),
                    (u * f, v * f, 0),
                    0.652,
                    0.561,
                )
            b.tube([sign(0.669 * t + q, 3.019, 0.19) for q in [-0.26, 0.26]], 0.023, frame, "Loop", 6)
        for t in (-1, 1):
            p = sign(t * 1.269, 2.652, 0.411)
            b.rod(sign(t * 1.269, 2.719, 0.411), sign(t * 1.269, 3.553, 0.411), 0.017, BRONZE, "Hanger")
            paper(b, *p, 0.721, RICE if j == 0 else glow("dcfee3"))
        b.box(sign(0, 4.179, 0.121), (4.408, 0.197, 1.153) if v else (0.197, 4.408, 1.153), frame, 0.037, "Plaque")
        b.label_face("Fascia" + str(j), sign(0, 4.179, 0.228), (*n, 0), 4.213, 1.055)
    b.box((0, 0, 4.968), (2 * EXT, 2 * DEPTH, 2.628), mortar, name="Loft")
    for s in (-1, 1):
        x = s * EXT
        y = s * DEPTH
        for t in (-1, 1):
            b.box((x, t * DEPTH, 4.886), (0.196, 0.197, 2.719), frame, name="Post")
            for p, w in [
                ((x, 2.035 * t, 5.511), (0.127, 3.699, 1.137)),
                ((1.701 * t, y, 5.499), (3.109, 0.179, 1.131)),
            ]:
                b.box(p, w, frame, 0.023, "Grille")
            for k in range(9):
                b.box(
                    (x + s * 0.063, 2.035 * t + (k - 4) * 0.385, 5.523),
                    (0.051, 0.292, 0.929),
                    TEAK if j else LOQUAT,
                    name="Fin",
                )
                b.box(
                    (1.701 * t + (k - 4) * 0.321, y + s * 0.096, 5.523),
                    (0.218, 0.056, 0.926),
                    TEAK if j else LOQUAT,
                    name="Fin",
                )
        b.box((x, 0, 6.196), (0.295, 8.316, 0.202), frame, name="Plate")
        b.box((0, y, 6.196), (7.396, 0.296, 0.202), frame, name="Plate")
        b.box((0, s * 4.358, 3.45), (7.962, 0.833, 0.129), frame, name="Awning")
        b.box((s * 3.736, 0, 3.45), (0.539, 8.019, 0.123), frame, name="Awning")
        for k in range(22):
            b.box(((k - 10.5) * 0.349, s * 4.335, 3.529), (0.333, 0.83, 0.079), TILES[j][k % 4], name="Tile")
        for k in range(24):
            b.box((s * 3.76, 0.335 * (k - 11.5), 3.527), (0.53, 0.324, 0.078), TILES[j][k % 4], name="Tile")
    for x in (-1.532, 1.532):
        for y in (-1.677, 1.677):
            b.disc((x, y, 3.174), 0.267, 0.304, LAMP, 16)
            b.disc((x, y, 2.998), 0.278, 0.048, BRASS, 16)
            b.disc((x, y, 3.369), 0.046, 0.191, CAST, 12)
    b.lamp((-0.48, -0.58, 2.802), 142, 5.16, (1, 0.802, 0.614))
    b.save(poses=[(WEST, EAST)[j]], shadow=True)


def tops():
    b = Block("YamaRoof")
    roof(b, (0, 0, 6.418), 4.071, 4.452, 1.626, tile=0.389)
    b.save(poses=[WEST, EAST], shadow=True)


def confectioner():
    house(0)


def pottery():
    house(1)
