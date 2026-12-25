"""Seven Grains. A passing kitchen, a street entrance and a counter with hand-pulled noodles."""

from math import pi, sin, cos
from random import Random
from atelier import Block, finish, metal, glow, WHITE, CREAM
from mews import address, WALNUT, TOFFEE, BLACK, SAGE, WARM
from tower import STEEL, BRASS, LAMP, SABLE

TILE = finish("tile", "c5dad4")
CERAMIC = finish("satin", "ffefd4")
ENAMEL = metal("9c2421")
RED = "ae291e"
BLUE = "144856"
COAL = "1d2830"
MAPLE = finish("oak", "ffc170")
T = 1.06


def wok():
    b = Block("Wok", "Pantry")
    b.box((0, -7.857, 1.828), (8.51, 0.1, 3.64), TILE, name="Washable wall")
    b.wall((0, -7.409, 0.446), (8.332, 0.775, 0.868), STEEL, 0.013, "Range")
    b.box((0, -7.4, 0.888), (8.412, 0.816, 0.066), metal("cccfc3"), 0.011, "Rim")
    for i in range(9):
        x = (i - 4) * 0.912
        b.box((x, -7.018, 0.41), (0.88, 0.028, 0.644), SAGE, 0.01, "Door")
        b.box((x, -6.984, 0.644), (0.34, 0.059, 0.036), STEEL, name="Pull")
        for s in [-1, 1]:
            b.disc((x + s * 0.122, -6.985, 0.797), 0.043, 0.083, COAL, 12, (90, 0, 0), "Knob")
    for i, x in enumerate([-2.92, -1.94, -0.96, 0.02, 1, 1.98, 2.96]):
        pos = x, -7.41, 0.924
        b.disc(pos, 0.332, 0.053, COAL, 16, name="Hob")
        if i % 3:
            b.spin(
                pos,
                [
                    (0.135, 0.024),
                    (0.22, 0.052),
                    (0.31, 0.206),
                    (0.312, 0.23),
                    (0.291, 0.224),
                    (0.205, 0.072),
                    (0.112, 0.052),
                ],
                metal("243643"),
                "Wok",
                20,
            )
            b.rod((x, -7.694, 1.145), (x + 0.285, -7.77, 1.273), 0.023, WALNUT, "Grip")
            b.rod((x, -7.125, 1.145), (x - 0.282, -6.86, 1.273), 0.023, WALNUT, "Grip")
            b.disc((x, -7.41, 1.056), 0.246, 0.032, "cd8738", 20, name="Broth")
        else:
            b.disc((x, -7.41, 1.18), 0.246, 0.454, STEEL, 20, name="Soup kettle")
            b.disc((x, -7.41, 1.45), 0.265, 0.101, CERAMIC, 20, r2=0.159, name="Lid")
            b.disc((x, -7.41, 1.53), 0.056, 0.074, COAL, 12, name="Pull")
            for s in [-1, 1]:
                b.box((x + s * 0.284, -7.41, 1.32), (0.114, 0.128, 0.036), COAL, 0.009, "Tab")
    b.shape(
        [(-4, -7.79, 1.976), (-4, -6.848, 1.976), (-4, -6.848, 2.209), (-4, -7.352, 2.806), (-4, -7.79, 2.806)],
        (8, 0, 0),
        STEEL,
        "Canopy",
        0.016,
    )
    for x in [-2.894, 2.894]:
        b.box((x, -7.562, 3.217), (0.83, 0.398, 0.853), STEEL, 0.023, "Vent")
    for x in [-3, -1, 1, 3]:
        b.box((x, -6.846, 2.052), (1.972, 0.026, 0.088), LAMP, name="Lintel")
    # Hang the menu over the open work aisle.
    for x in (-3.34, -1.52, 1.52, 3.34):
        b.rod((x, -5.961, 2.829), (x, -5.961, 3.725), 0.022, BLACK, "Brace")
    b.box((0, -5.95, 2.547), (7.642, 0.129, 1.111), WALNUT, 0.026, "Menu rail")
    for j in range(4):
        b.label_face(
            "dish" + str(j), ((j - 1.5) * 1.14, -5.882, 2.547), (0, 1, 0), 1, 1, kind="Glow", color="eadfce"
        )
    for x, item in ((-3, "daily"), (3, "extra")):
        b.label_face(item, (x, -5.88, 2.554), (0, 1, 0), 1.37, 0.355 if x < 0 else 0.573)
    b.wall((0, -5.605, 0.502), (7.174, 0.754, 0.982), BLUE, 0.02, "Pass")
    b.box((0, -5.59, T - 0.04), (7.324, 0.944, 0.08), MAPLE, 0.014, "Pass top")
    for x in [-3.45 + 0.23 * i for i in range(31)]:
        b.box((x, -5.212, 0.49), (0.034, 0.036, 0.896), TOFFEE, name="Lath")
    b.rod((-3.54, -5.034, 0.158), (3.54, -5.034, 0.158), 0.033, BRASS, "Foot rest")
    for x in (-3.412, 0, 3.412):
        b.rod((x, -5.034, 0.158), (x, -5.239, 0.158), 0.025, BRASS)
    b.lamp((0, -6.07, 1.762), 89, 4, (1, 0.82, 0.65))
    b.save(poses=[address(3)])


def stool(b, x, y, height):
    b.disc((x, y, height - 0.052), 0.218, 0.104, ENAMEL, 18, name="Seat", bevel=0.016)
    b.disc((x, y, height - 0.118), 0.179, 0.062, TOFFEE, 16, name="Under seat")
    for ix in (-1, 1):
        for iy in (-1, 1):
            b.rod(
                (x + 0.157 * ix, y + 0.157 * iy, 0.012),
                (x + 0.098 * ix, y + 0.098 * iy, height - 0.132),
                0.023,
                BLACK,
                "Leg",
                7,
            )
            b.rod(
                (x + 0.145 * ix, y + 0.145 * iy, 0.171),
                (x + 0.145 * iy, y - 0.145 * ix, 0.171),
                0.013,
                BLACK,
                "Rung",
                6,
            )
    b.barrier((x, y, 0.012 + height / 2), (0.394, 0.394, height))


def tables():
    b = Block("Chow", "Pantry")
    for i in range(7):
        stool(b, (i - 3) * 1.022, -4.756, 0.736)
    for side in [-1, 1]:
        x = side * 2.839
        b.wall((x, -0.411, 0.871), (2.644, 0.511, 0.066), MAPLE, 0.016, "Window bar")
        for dx in (-1.143, 1.143):
            b.box((x + dx, -0.396, 0.435), (0.06, 0.397, 0.848), WALNUT, name="End")
        for dx in (-0.794, 0, 0.794):
            stool(b, x + dx, -1.05, 0.609)
        for u in range(3):
            X = x + (0.881 * u - 0.881)
            b.rod((X, -0.643, 3.737), (X, -0.643, 2.432), 0.011, BLACK)
            b.spin(
                (X, -0.643, 2.17), [(0.204, 0), (0.228, 0.045), (0.158, 0.212), (0.059, 0.287)], RED, "Pendant", 16
            )
            b.disc((X, -0.643, 2.177), 0.195, 0.011, LAMP, 16, name="Diffuser")
    for x in (-2.843, 2.843):
        y = -2.736
        b.wall((x, y, 0.77), (2.047, 0.898, 0.084), TOFFEE, 0.024, "Communal table")
        for dx in (-0.758, 0.758):
            b.box((x + dx, y, 0.388), (0.101, 0.647, 0.741), WALNUT, name="End")
        for s in (-1, 1):
            Y = y + 0.698 * s
            b.wall((x, Y, 0.459), (2.047, 0.365, 0.081), ENAMEL, 0.021, "Bench")
            for dx in (-0.749, 0.749):
                b.box((x + dx, Y, 0.232), (0.092, 0.257, 0.437), WALNUT, name="End")
    for j in range(4):
        y = -1.154 - 1.421 * j
        b.disc((-4.258, y, 1.94), 0.606, 0.069, BRASS, 36, (0, 90, 0), "Seal")
        b.roundel("seal" + str(j), (-4.219, y, 1.94), (1, 0, 0), 0.577)
    b.save(poses=[address(3)])


def meal(b, x, y, z, kind):
    p = x, y, z
    b.spin(
        p,
        [
            (0, 0),
            (0.071, 0),
            (0.071, 0.013),
            (0.114, 0.037),
            (0.166, 0.112),
            (0.167, 0.129),
            (0.159, 0.129),
            (0.151, 0.105),
            (0.065, 0.022),
            (0, 0.02),
        ],
        CERAMIC,
        "Soup bowl",
    )
    b.disc((x, y, z + 0.088), 0.146, 0.033, ["aa4916", "c68733", "ef6923", "e1bb6a"][kind], 24, name="Stock")
    b.disc((x, y, z + 0.116), 0.164, 0.008, BLUE, 24, name="Slip")
    b.disc((x, y, z + 0.114), 0.154, 0.016, ["a23913", "c68121", "e4531a", "cb9642"][kind], 24, name="Broth")
    for n in range(4):
        points = []
        for j in range(18):
            a = j * pi / 9
            r = 0.085 + n * 0.011 + 0.009 * cos(6 * a + n)
            points.append((x + r * cos(a), y + r * sin(a), z + 0.121 + 0.005 * sin(4 * a - 0.86 * n)))
        b.tube(points, 0.0042, "ffdf95", "Noodles", 5, True)
    for j in range(3):
        a = 0.22 + j * 1.04
        if kind == 3:
            b.ball(
                (x + 0.078 * cos(a), y + 0.078 * sin(a), z + 0.136), (0.041, 0.041, 0.03), "f2dcb9", "Wonton", 8, 5
            )
        else:
            b.box(
                (x + 0.082 * cos(a), y + 0.082 * sin(a), z + 0.136),
                (0.069, 0.061, 0.039),
                ["792913", "4c7a21", "f5491c"][kind],
                0.011,
                "Topping",
                (3, 10, 34 * j),
                1,
            )
    b.ball((x - 0.074, y - 0.026, z + 0.134), (0.049, 0.059, 0.025), CREAM, "Soft boiled egg", 12, 6)
    b.ball((x - 0.074, y - 0.026, z + 0.151), (0.027, 0.029, 0.011), "ff9326", "Yolk", 10, 5)
    for i in range(11):
        u, v = 0.025 + 0.036 * sin(i * 3.8), -0.054 + 0.031 * cos(i * 2.15)
        b.disc((x + u, y + v, z + 0.135 + i * 0.001), 0.013, 0.011, ("429737", "78b847")[i % 2], 8, name="Scallion")
    for j in range(2):
        b.rod(
            (x + 0.181 + 0.014 * j, y - 0.123, z + 0.01),
            (x + 0.239 + 0.023 * j, y + 0.123, z + 0.01),
            0.0056,
            WALNUT,
            "Chopsticks",
            7,
        )


def service():
    b = Block("Service", "Pantry")
    for j in range(4):
        meal(b, (j - 1.5) * 1.022, -5.382, T, j)
    for j in range(2):
        meal(b, 2.31 + j * 1.036, -2.736, 0.812, j + 1)
    for i, (x, y, z) in enumerate(
        [
            (-2.826, -2.736, 0.812),
            (-2.404, -5.43, T),
            (2.364, -5.43, T),
            (2.88, -0.44, 0.904),
            (-2.88, -0.44, 0.904),
        ]
    ):
        b.box((x, y, z + 0.022), (0.466, 0.227, 0.044), WALNUT, 0.011, "Tray")
        z += 0.044
        b.spin(
            (x + 0.123, y, z),
            [(0, 0), (0.064, 0), (0.077, 0.196), (0.067, 0.196), (0.055, 0.04), (0, 0.04)],
            BLUE,
            "Canister",
            14,
        )
        for j in range(10):
            a = j * 2.265
            b.rod(
                (x + 0.118, y, z + 0.044),
                (x + 0.118 + 0.071 * cos(a), y + 0.082 * sin(a), z + 0.313 + 0.04 * cos(5 * a)),
                0.0064,
                MAPLE,
                "Chopsticks",
                6,
            )
        for j in range(2):
            u = x - 0.151 + 0.137 * j
            b.spin(
                (u, y, z),
                [(0, 0), (0.051, 0), (0.053, 0.118), (0.041, 0.128), (0.023, 0.164), (0.023, 0.177)],
                COAL if j else RED,
                "Sauce",
                12,
            )
            b.disc((u, y, z + 0.181), 0.031, 0.018, CERAMIC, 12, name="Cap")
            b.disc((u, y, z + 0.074), 0.054, 0.056, CREAM, 12, name="Label")
    b.save(poses=[address(3)])
