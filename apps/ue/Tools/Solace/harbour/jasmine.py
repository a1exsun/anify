"""Still Lotus — a six-column tea pavilion with rising hips over the canal."""

from math import pi, sin, cos, degrees, atan2, hypot
from random import Random
from atelier import Block, finish, metal, glow, INK, WHITE, CREAM, GOLD
from fair import BASE, BONE, BLUE, BOARDS, COCO, IRON, CORAL, QUINCE
from tea_garden import STONE, MOSS, CHERRY, IJU, LAKE
from tower import BRASS, STEEL, LAMP, SABLE, PEARL, JADE
from street import fill
import lib

HOUSE = (BASE[0], -73.953, BASE[2])
WIDTH = 19.68
DEPTH = 9.729
CHESTNUT = finish("oak", "72332c")
WALNUT = finish("oak", "522e27")
CYPRESS = finish("oak", "b47947")
PARCHMENT = finish("render", "fce0a5")
TERRACOTTA = finish("tile", "e07f58")
GLAZE = finish("satin", "35635c")
LACQUER = finish("satin", "255452")
PUMPKIN = glow("f77e34")
PAPER = glow("ffe3ad")
H = 4.27
GAP = 2.146
SCREEN = (3.25, 5.18, 7.11, 9.04)
POSTS = (-9.497, -6.114, -GAP, GAP, 6.114, 9.497)


def hip(b, xspan, yspan, ridge, y0, z0, height, corner, steps=18):
    # The curved eave is an interpolated boundary of the roof, not a straight fascia.
    def surface(s, side):
        def position(u, v):
            k = 2 * u - 1
            x = (ridge + (xspan - ridge) * v) * (1 if side else k)
            y = v * yspan * (k if side else 1)
            h = z0 + height * ((1 - v) ** 1.69) + corner * (abs(k) ** 4.5) * v**2.5
            return (x * s if side else x, y0 + (y if side else y * s), h)

        return position

    for s in (-1, 1):
        for side in (False, True):
            p = surface(s, side)

            # Shift the side ridge by 2 mm to prevent collapsed triangles.
            def uv(u, v):
                return p(u, 0.00047 + v * 0.99953)

            count = steps if side else steps * 2
            face = lib.surface(uv, count, 8, "Blank", uv=True)
            if (side and s > 0) or (not side and s < 0):
                face.data.flip_normals()
            b.dress(face, finish("wave", "90c7c1"), "Celadon pan tiles", True)
            inside = lib.surface(lambda u, v: (lambda x, y, z: (x, y, z - 0.126))(*uv(u, v)), count, 8, "Blank")
            if (side and s < 0) or (not side and s > 0):
                inside.data.flip_normals()
            b.dress(inside, CHESTNUT, "Soffit")
            for i in range(1, count):
                x, y, z = p(i / count, 1)
                b.tube([p(i / count, j / 8) for j in range(9)], 0.045, GLAZE, "Cover tile", 6)
                if not side:
                    b.disc((x, y, z - 0.046), 0.087, 0.137, LACQUER, 10, (90, 0, 0), "Round cap")
                    b.disc((x, y + s * 0.068, z - 0.046), 0.041, 0.042, BRASS, 8, (90, 0, 0), "Stud")
            for z, r, c in ((-0.07, 0.123, CHESTNUT), (-0.19, 0.061, BRASS)):
                b.tube(
                    [(x, y, h + z) for j in range(count + 1) for x, y, h in [p(j / count, 1)]],
                    r,
                    c,
                    "Sweeping eave",
                    8,
                )
            if not side:
                for u in (0, 1):
                    crest = [p(u, j / 10) for j in range(11)]
                    x, y, z = crest[-1]
                    crest.extend(
                        [
                            (x + (0.118 if u else -0.118), y + s * 0.151, z + 0.203),
                            (x + (0.12 if u else -0.12), y + s * 0.193, z + 0.431),
                        ]
                    )
                    b.tube(crest, 0.15, LACQUER, "Hip", 10)
                    b.ball(crest[-1], 0.164, BRASS, "Lotus bud", 10, 6)
    b.box((0, y0, z0 + height + 0.061), (ridge * 2 + 0.31, 0.225, 0.33), LACQUER, 0.024, "Ridge")
    for s in (-1, 1):
        b.tube(
            [
                (ridge * s - 0.394 * s, y0, z0 + height + 0.21),
                (ridge * s, y0, z0 + height + 0.28),
                ((ridge + 0.19) * s, y0, z0 + height + 0.57),
                ((ridge + 0.164) * s, y0, z0 + height + 0.841),
            ],
            0.126,
            GLAZE,
            "Ridge end",
            10,
        )
        b.ball(((ridge + 0.164) * s, y0, z0 + height + 0.841), 0.141, BRASS, "Crest", 10, 6)


def roof():
    b = Block("CeladonRoof", "Jasmine")
    hip(b, 11.336, 6.364, 4.934, -DEPTH / 2, H, 3.34, 1.234, 22)
    b.save(poses=[HOUSE], shadow=True)


def pavilion():
    b = Block("LotusHouse", "Jasmine")
    b.barrier((0, -DEPTH / 2, -0.075), (WIDTH, DEPTH, 0.15))
    for j in range(27):
        y = -DEPTH * (j + 0.5) / 27
        for x, w in ((-6.7, 6.28), (0, 7.12), (6.7, 6.28)):
            b.box(
                (x, y, -0.074),
                (w, DEPTH / 27 - 0.001, 0.148),
                finish("oak", ("b98555", "c69466", "b57749", "c79063")[(j + int(abs(x))) % 4], "Paved"),
                0.002,
                "Board",
                segs=1,
            )
    b.wall((0, 0.119 - DEPTH, 2.128), (WIDTH, 0.23, 4.47), PARCHMENT, name="Plaster")
    b.box((0, -DEPTH / 2, 4.034), (WIDTH, DEPTH, 0.184), CYPRESS, name="Lining")
    for x in POSTS:
        b.box((x, -DEPTH / 2, 3.742), (0.236, DEPTH + 0.49, 0.315), CHESTNUT, name="Crossbeam")
        for y in (-0.295, -DEPTH + 0.38):
            b.disc((x, y, 1.941), 0.179, 3.882, CHERRY, 16, name="Vermilion pillar")
            b.barrier((x, y, 1.94), (0.359, 0.359, 3.88))
            b.spin(
                (x, y, 0),
                [
                    (0, 0),
                    (0.256, 0),
                    (0.256, 0.137),
                    (0.192, 0.171),
                    (0.196, 0.208),
                    (0.224, 0.238),
                    (0.207, 0.273),
                    (0.18, 0.294),
                ],
                STONE,
                "Pedestal",
                16,
            )
            for h, side, height, skin in (
                (0.325, 0.205, 0.071, BRASS),
                (3.211, 0.236, 0.063, BRASS),
                (3.29, 0.355, 0.137, COCO),
                (3.436, 0.679, 0.149, CHERRY),
                (3.566, 0.871, 0.111, BRASS),
                (3.77, 0.432, 0.341, CHESTNUT),
            ):
                b.box((x, y, h), (side, side, height), skin, 0.014, "Bracket")
    for j in range(15):
        b.box((0, -0.36 - 0.647 * j, 3.929), (WIDTH, 0.087, 0.099), WALNUT, name="Joist")
    for y in (-0.263, -4.7, -DEPTH + 0.31):
        b.box((0, y, 3.748), (20.625, 0.32, 0.457), CHESTNUT, 0.023, "Lintel")
        b.box((0, y + 0.152, 3.583), (20.367, 0.047, 0.03), BRASS, name="Gilt")
    for s in (-1, 1):
        y = -4.86
        # Doors to the bamboo walk flank the tea counter.
        for yy, d in ((-0.959, 1.923), (-6.965, 5.47)):
            b.wall((s * 9.734, yy, 1.973), (0.212, d, 4.04), PARCHMENT, name="Side")
            for z in (0.13, 0.695, 2.923, 3.561):
                b.box((s * 9.741, yy, z), (0.282, d, 0.171), CHESTNUT, name="Rail")
        for v in (-1.916, -4.233):
            b.box((9.734 * s, v, 1.972), (0.269, 0.176, 3.944), CHERRY, 0.017, "Jamb")
        b.box((9.734 * s, -3.076, 3.436), (0.24, 2.248, 1.048), CHESTNUT, name="Head")
        b.barrier((9.734 * s, -3.076, 3.436), (0.24, 2.248, 1.048))
        b.box((5.902 * s, -0.179, 0.385), (7.067, 0.18, 0.77), PARCHMENT, name="Window seat")
        b.barrier((5.902 * s, -0.179, 1.75), (7.067, 0.184, 3.5))
        for z in (0.146, 0.767, 2.793, 3.286):
            b.box((s * 5.898, -0.19, z), (7.139, 0.243, 0.131), CHESTNUT, 0.011, "Balcony")
        for k in range(24):
            b.box((s * (2.456 + k * 0.3), -0.223, 3.062), (0.045, 0.074, 0.466), CHERRY, name="Clerestory")
        for j in range(2):
            x = s * (3.16 + 5.367 * j)
            b.box((x, -0.218, 1.78), (1.484, 0.059, 1.91), PARCHMENT, name="Silk")
            for n in (-1, 1):
                b.label_face("reed" + str(j + (s == 1) * 2), (x, -0.218 + n * 0.032, 1.78), (0, n, 0), 1.451, 1.894)
                b.box((x + n * 0.739, -0.2, 1.781), (0.075, 0.135, 1.983), CHESTNUT, name="Edge")
        for k in range(6):
            b.box((s * (4.135 + 0.7 * k), -0.223, 1.791), (0.052, 0.082, 1.941), CHERRY, name="Bar")
        for z in (1.118, 2.446):
            b.box((s * 5.885, -0.223, z), (3.554, 0.076, 0.043), CHERRY, name="Bar")
        b.box((s * 5.805, -0.221, 1.786), (3.79, 0.016, 1.927), finish("plain", WHITE, "Pane"), name="Glass")
        for x in (3.901, 7.812):
            b.lamp((s * x, -4.64, 2.441), 124, 4.011)
    b.lamp((0, -6.94, 2.643), 192, 4.94)
    b.save(poses=[HOUSE], shadow=True)


def globe(b, x, y, h, col=PUMPKIN, r=0.269):
    b.disc((x, y, (h + 3.881) / 2), 0.016, 3.881 - h, BRASS, 8, name="Hook")
    b.ball((x, y, h), (r, r, r * 1.3), col, "Paper lantern", 16, 9)
    for s in (-1, 1):
        b.disc((x, y, h + 1.179 * r * s), r * 0.557, 0.083, CHESTNUT, 16, name="End cap")
        b.disc((x, y, h + 1.26 * r * s), r * 0.392, 0.073, BRASS, 16, name="Collar")
    b.disc((x, y, h - r * 1.814), 0.051, r * 0.928, CHERRY, 12, name="Tassel", r2=0.031)
    for t in (-0.483, 0, 0.483):
        b.tube(
            [
                (x + r * cos(t) * cos(a * pi / 8), y + r * cos(t) * sin(a * pi / 8), h + 1.29 * r * sin(t))
                for a in range(16)
            ],
            0.008,
            WALNUT,
            "Hoop",
            5,
            closed=True,
        )


def hanging():
    b = Block("LotusSigns", "Jasmine")
    b.box((0, 0.096, 3.137), (4.087, 0.213, 1.047), WALNUT, 0.058, "Lotus sign")
    b.label_face("lotus", (0, 0.208, 3.137), (0, 1, 0), 4.041, 1.004)
    b.label_face("lotus", (0, -0.015, 3.137), (0, -1, 0), 4.041, 1.004)
    for s in (-1, 1):
        x = s * 1.847
        b.box((x, -0.014, 3.605), (0.104, 0.223, 0.367), BRASS, 0.014, "Hanger")
        x = s * 2.739
        for z in (3.589, 3.872):
            b.box((x, 0.498, z), (0.084, 1.441, 0.077), CHESTNUT, name="Spar")
        b.disc((x, 1.154, 2.952), 0.444, 0.074, BRASS, 36, (90, 0, 0), "Seal")
        b.roundel("seal" + str(int(s == 1)), (x, 1.194, 2.952), (0, 1, 0), 0.439)
        b.rod((x, 1.154, 3.618), (x, 1.154, 3.37), 0.045, BRASS, "Tie")
        for x in (4.939, 7.645):
            b.box((s * x, 0.522, 3.886), (0.082, 1.398, 0.103), CHERRY, name="Lantern beam")
            globe(b, s * x, 1.03, 2.881, r=0.348)
        for y in (-2.506, -5.671, -8.02):
            for x in (2.446, 7.554):
                globe(b, s * x, y, 2.891, PAPER, 0.211)
    b.save(poses=[HOUSE])
