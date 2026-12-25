"""Egret pottery. From thrown clay to three kilnfired porcelain services."""

from math import pi, sin, cos
from random import Random
from atelier import Block, finish, glow, metal, tabletop
from yama import EAST, DECK, PINE, WALNUT, TEAK, LOQUAT, CAST, BRASS, BRONZE, BLUE, LAMP
from shopfront import glass

SLIP = finish("render", "bf734d")
TERRA = finish("render", "dc9268")
MUD = finish("render", "985330")
MARL = finish("render", "e6b984")
ARM = metal("3b5255")
SAGE = finish("tile", "5a9e94")
DENIM = finish("cloth", "345779")
EGGSHELL = "fff6e1"
AZURE = "195c93"
OXIDE = "c13e2f"
POOL = "3d938b"
CROWN = metal("f7c269")
DYE = [AZURE, POOL, OXIDE]
H = 1.047
Y = -2.147

VASE = [
    (0, 0),
    (0.099, 0),
    (0.106, 0.019),
    (0.111, 0.061),
    (0.137, 0.109),
    (0.15, 0.177),
    (0.139, 0.215),
    (0.086, 0.254),
    (0.066, 0.288),
    (0.063, 0.362),
    (0.077, 0.383),
    (0.079, 0.395),
    (0.065, 0.4),
    (0.049, 0.374),
    (0.049, 0.298),
    (0.067, 0.239),
    (0.126, 0.187),
    (0.122, 0.109),
    (0.082, 0.044),
    (0, 0.033),
]
POT = [
    (0, 0),
    (0.058, 0),
    (0.059, 0.012),
    (0.083, 0.028),
    (0.107, 0.06),
    (0.111, 0.114),
    (0.101, 0.137),
    (0.068, 0.151),
    (0.057, 0.16),
    (0.044, 0.16),
    (0.046, 0.143),
    (0.091, 0.119),
    (0.09, 0.062),
    (0.066, 0.036),
    (0, 0.023),
]
BOWL = [
    (0, 0),
    (0.042, 0),
    (0.046, 0.015),
    (0.084, 0.033),
    (0.112, 0.066),
    (0.124, 0.127),
    (0.113, 0.128),
    (0.103, 0.083),
    (0.074, 0.043),
    (0.039, 0.029),
    (0, 0.028),
]
BODY = [
    (0, 0),
    (0.054, 0),
    (0.054, 0.013),
    (0.066, 0.023),
    (0.071, 0.112),
    (0.076, 0.128),
    (0.069, 0.132),
    (0.061, 0.117),
    (0.057, 0.029),
    (0.041, 0.023),
    (0, 0.023),
]


def bands(b, x, y, z, profile, skin, s, coat=None, n=16):
    b.spin((x, y, z), [(r * s, h * s) for r, h in profile], skin, "Throw", n)
    if coat is not None:
        for k in ([2, 5, 8, 11] if profile == VASE else ([4, 5] if profile == BOWL else [3, 4, 5])):
            r, h = profile[k]
            # A painted band follows the outer profile. A capped cylinder seals the vessel.
            edge = [(r - 0.001, h - 0.003), (r + 0.002, h - 0.003), (r + 0.002, h + 0.003), (r - 0.001, h + 0.003)]
            b.spin((x, y, z), [(a * s, c * s) for a, c in edge], coat, "Glaze", n)


def pitcher(b, x, y, z, dye, slip=EGGSHELL):
    bands(b, x, y, z, POT, slip, 1, dye)
    b.disc((x, y, z + 0.16), 0.066, 0.01, slip, 14, r2=0.041)
    b.ball((x, y, z + 0.178), (0.018, 0.018, 0.014), dye, "Bud", 8, 4)
    b.tube(
        [
            (x - 0.077, y, z + 0.035),
            (x - 0.105, y, z + 0.057),
            (x - 0.133, y, z + 0.091),
            (x - 0.157, y, z + 0.152),
            (x - 0.179, y, z + 0.154),
        ],
        0.019,
        slip,
        "Spout",
        8,
    )
    b.disc((x - 0.181, y, z + 0.157), 0.017, 0.014, dye, 10, (0, 85, 0), "Spout")
    b.tube(
        [(x + 0.076 + 0.087 * sin(a * pi / 8), y, z + 0.086 + 0.052 * cos(a * pi / 8)) for a in range(9)],
        0.012,
        dye,
        "Handle",
        7,
    )


def plate(b, x, y, h, r, j):
    # Supported by its footring on an A-frame rack.
    k = r * 1.103
    for t in [-1, 1]:
        b.rod(
            (x + t * r * 0.299, y - r * 0.537, h + 0.012),
            (x + t * r * 0.299, y, h + 1.643 * r),
            0.017,
            TEAK,
            "Easel",
            6,
        )
        b.rod(
            (x + t * r * 0.299, y + 0.118, h + 0.012),
            (x + t * r * 0.299, y - 0.116, h + 0.012),
            0.016,
            TEAK,
            "Easel",
            6,
        )
    b.disc((x, y, h + k), r, 0.062, EGGSHELL, 32, (-90, 0, 0), "Plate", 0.014)
    b.disc((x, y - 0.039, h + k), r * 0.636, 0.023, DYE[j], 24, (-90, 0, 0), "Foot")
    b.roundel("Pattern" + str(j), (x, y + 0.032, h + k), (0, 1, 0), r * 0.997, sides=32)
    for t in [-1, 1]:
        b.disc((x + t * r * 0.26, y + 0.043, h + 0.051), 0.014, 0.094, BRASS, 7)


def service():
    b = Block("ServiceYama", "Yama")
    b.wall((0, Y, (H + DECK) / 2), (4.037, 1.148, H - DECK), PINE, 0.019, "Bank")
    b.box((0, Y, 0.254), (4.086, 1.186, 0.274), WALNUT, name="Base")
    for s in (-1, 1):
        for k in range(13):
            b.box(((k - 6) * 0.302, Y + s * 0.571, 0.692), (0.197, 0.066, 0.576), TEAK, 0.013, "Slat", segs=1)
        b.box((0, Y + s * 0.567, 0.969), (4.118, 0.131, 0.072), CROWN, name="Gild")
    tabletop(b.box((0, Y, H - 0.045), (4.327, 1.239, 0.09), LOQUAT, 0.021, "Board"), 0.082)
    b.barrier((0, Y, H - 0.032), (4.316, 1.192, 0.071))
    for j, c in enumerate(DYE):
        x = (j - 1) * 1.408
        b.box((x, Y, H + 0.013), (1.249, 1.111, 0.026), DENIM if j == 0 else WALNUT, 0.008, "Oilcloth", segs=1)
        h = H + 0.026
        plate(b, x, Y - 0.311, h, 0.374, j)
        bands(b, x - 0.451, Y - 0.059, h, VASE, EGGSHELL, 1.151, c, 24)
        bands(b, x + 0.444, Y - 0.041, h, VASE, EGGSHELL, 0.881, c, 20)
        pitcher(b, x, Y + 0.112, h, c)
        for q in (-1, 1):
            bands(b, x + q * 0.274, Y + 0.154, h, BOWL, EGGSHELL, 0.716, c)
        for i in range(-2, 3):
            u = x + i * 0.216
            b.disc((u, Y + 0.393, h + 0.011), 0.099, 0.022, EGGSHELL, 20, name="Saucer", bevel=0.005)
            b.roundel("Pattern" + str(j), (u, Y + 0.393, h + 0.023), (0, 0, 1), 0.092, sides=20)
            bands(b, u, Y + 0.393, h + 0.022, BODY, EGGSHELL, 0.918, c)
    b.box((0, -3.854, 1.814), (1.847, 0.142, 1.851), WALNUT, 0.026, "Art")
    b.label_face("Kiln", (0, -3.779, 1.814), (0, 1, 0), 1.721, 1.721)
    for s in (-1, 1):
        x = s * 2.135
        b.wall((x, -3.616, 1.447), (1.838, 0.428, 2.733), WALNUT, 0.021, "Wall unit")
        b.box((x, -3.399, 1.587), (1.674, 0.028, 2.357), PINE, name="Back")
        for k in range(4):
            h = 0.443 + k * 0.553
            b.box((x, -3.171, h - 0.026), (1.753, 0.476, 0.052), LOQUAT, 0.007, "Shelf")
            b.box((x, -2.972, h - 0.057), (1.57, 0.024, 0.018), LAMP, name="Glow")
            if k == 1:
                for a in range(3):
                    plate(b, x + (a - 1) * 0.539, -3.184, h, 0.224, (a + 1) % 3)
            else:
                for i in range(4):
                    u = x + (i - 1.5) * 0.415
                    if k == 2:
                        pitcher(b, u, -3.132, h, DYE[i % 3])
                    else:
                        bands(
                            b,
                            u,
                            -3.132,
                            h,
                            VASE,
                            [EGGSHELL, TERRA, EGGSHELL, SAGE][i],
                            0.807 + 0.097 * ((i + k) % 4),
                            DYE[i % 3],
                            12,
                        )
        b.barrier((x, -3.127, 1.258), (1.73, 0.431, 2.354))
    b.lamp((0, -2.922, 2.619), 89, 4.342, (1, 0.889, 0.792))
    b.save(poses=[EAST])


def wheel():
    b = Block("PottersWheel", "Yama")
    # Pounding bench. Damp clay, ribs, brushes and bowls waiting for firing.
    x = 2.838
    b.wall((x, -0.558, 0.514), (0.837, 4.917, 0.867), PINE, 0.018, "Bench")
    tabletop(b.box((x, -0.558, 0.949), (0.949, 4.96, 0.072), TEAK, 0.016, "Board"), 0.068)
    for i in range(6):
        p = x - 0.132
        y = -2.656 + 0.512 * i
        bands(b, p, y, 0.985, [BOWL, BODY, POT, VASE][i % 4], [SLIP, TERRA, MARL][i % 3], 1.12)
        bands(b, x + 0.219, y, 0.985, POT if i % 2 else BODY, SLIP, 1)
    for u, v in [(x - 0.178, 0.58), (x + 0.169, 0.816)]:
        b.disc((u, v, 1.123), 0.112, 0.276, MUD, 18, bevel=0.013, name="Cup")
        b.disc((u, v, 1.257), 0.094, 0.018, "4d2418", 18, name="Inner")
        for i in range(7):
            a = i * pi * 2 / 7
            p = (u + 0.156 * cos(a), v + 0.156 * sin(a), 1.49 + (0.106 if i % 2 else 0.028))
            b.rod((u + 0.049 * cos(a), v + 0.049 * sin(a), 1.249), p, 0.011, TEAK, "Brush", 7)
            b.disc(p, 0.016, 0.055, CROWN, 8, name="Socket")
            b.disc((p[0], p[1], p[2] + 0.051), 0.015, 0.062, "2d2535", 8, r2=0.004, name="Hair")
    for i in range(4):
        b.ball(
            (x - 0.174 + 0.113 * i, 1.395, 1.003),
            (0.048, 0.116, 0.021),
            [TEAK, PINE, MARL, WALNUT][i],
            "Rib",
            12,
            5,
        )
    b.box((3.295, -0.341, 2.059), (0.169, 2.392, 1.138), WALNUT, 0.021, "Studio")
    b.label_face("Tag2", (3.203, -0.341, 2.059), (-1, 0, 0), 2.231, 1.026)
    u, v = 1.657, 0.576
    b.barrier((u, v, 0.464), (0.974, 0.948, 0.793))
    b.disc((u, v, 0.237), 0.302, 0.312, ARM, 16, r2=0.26, bevel=0.029, name="Motor")
    b.disc((u, v, 0.55), 0.074, 0.387, BRASS, 16, name="Shaft")
    for z, r, d, m in [
        (0.393, 0.414, 0.054, SLIP),
        (0.434, 0.423, 0.083, ARM),
        (0.602, 0.456, 0.117, SAGE),
        (0.699, 0.283, 0.066, ARM),
        (0.744, 0.306, 0.024, MARL),
    ]:
        b.disc((u, v, z), r, d, m, 32, bevel=0.008, name="Disc")
    b.spin(
        (u, v, 0.637),
        [(0.361, 0), (0.481, 0.056), (0.483, 0.121), (0.472, 0.128), (0.46, 0.121), (0.453, 0.07), (0.361, 0.026)],
        SAGE,
        "Splash pan",
        36,
    )
    for i in range(6):
        radius = 0.279 - 0.022 * i
        b.tube(
            [(u + radius * cos(a * pi / 16), v + radius * sin(a * pi / 16), 0.756) for a in range(32)],
            0.002,
            SLIP,
            "Incision",
            5,
            True,
        )
    bands(b, u, v, 0.756, VASE, TERRA, 1.107, n=36)
    for k in range(7):
        b.disc((u, v, 1.096 + 0.009 * k), 0.074, 0.003, SLIP, 24, name="Ridge")
    b.box((u - 0.109, v + 0.397, 0.174), (0.224, 0.308, 0.097), ARM, 0.017, "Pedal", rot=(12, 0, 0))
    b.disc((u, v + 0.793, 0.52), 0.301, 0.127, DENIM, 18, bevel=0.041, name="Stool")
    b.barrier((u, v + 0.793, 0.343), (0.531, 0.546, 0.531))
    for k in range(4):
        a = 0.5 * pi * k + 0.755
        b.rod(
            (u + 0.181 * cos(a), v + 0.181 * sin(a), 0.492),
            (u + 0.308 * cos(a), v + 0.308 * sin(a), 0.078),
            0.037,
            TEAK,
            "Leg",
        )
    for s in (-1, 1):
        x = s * 2.221
        b.wall((x, 2.944, 0.521), (1.578, 0.862, 0.876), PINE, 0.024, "Cabinet")
        b.box((x, 2.944, 0.946), (1.677, 0.946, 0.111), TEAK, 0.011, "Board")
        glass(b, (x, 2.508, 1.334), (0, -1, 0), 1.579, 0.674)
        glass(b, (x, 3.385, 1.334), (0, 1, 0), 1.579, 0.674)
        glass(b, (x, 2.944, 1.667), (0, 0, 1), 1.579, 0.877)
        for k in (-1, 1):
            for m in (-1, 1):
                b.disc((x + 0.782 * k, 2.944 + 0.439 * m, 1.332), 0.024, 0.689, BRASS, 10, name="Corner")
        b.barrier((x, 2.944, 1.356), (1.579, 0.877, 0.711))
        for i in range(3):
            bands(b, x + (i - 1) * 0.498, 3.039, 1.002, VASE, EGGSHELL, 1.121 + 0.299 * ((i + 1) % 2), DYE[i], 24)
            bands(b, x + (i - 1) * 0.498, 2.711, 1.002, BOWL, DYE[i], 1.167, EGGSHELL)
    b.save(poses=[EAST])
