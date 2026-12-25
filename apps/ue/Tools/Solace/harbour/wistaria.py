"""Sea lavender beds and a pair of timber walks with trailing wisteria."""

from random import Random
from math import pi, sin, cos
from mathutils import Vector
from atelier import Block, finish, metal, glow, tint
from marine import X, Y, Z, GUN, JADE, ASH, HONEY, MINT, COPPER, LIGHT, CREAM, BRASS, SLATE
from grove import branch, cloud, avenue
from florist import Bouquet, PEARL, GOLD, LILAC, dye

TEA = ("402a28", "825439", "124547", "165853", "468961", "73b671", "9fda90")
ELM = ("4b2c25", "714335", "73552b", "cc8023", "efb834", "fbc943", "ffffac")
MAUVE = ("3c2367", "572d98", "7640be", "a766d9", "d398fb", "efcefb", "fde3ff")
CYPRESS = finish("oak", "6b402a")
WATERS = [(-3.683, 46.429 + i * 5.502, Z) for i in range(5)]
STONES = [
    (x, y, Z + 0.006)
    for x, y in (
        (-1.212, 36.56),
        (6.96, 36.58),
        (19.972, 36.58),
        (27.671, 36.6),
        (-1.02, 80.33),
        (6.64, 80.33),
        (20.36, 80.33),
        (27.993, 80.33),
    )
]
LAWN = finish("lawn", "8da070")


def elm():
    avenue(
        "Elm", 7042, ELM, [(x, y, z, 29 + i * 71, 0.829 + 0.026 * (i % 5)) for i, (x, y, z) in enumerate(STONES)]
    )


def ring():
    b = Block("TreeRing", "Piazza")
    for h, r, c, d in [(0.08, 1.42, JADE, 0.149), (0.183, 1.448, CREAM, 0.096), (0.249, 1.312, LAWN, 0.067)]:
        b.disc((0, 0, h), r, d, c, 24, bevel=0.011)
    b.barrier((0, 0, 0.114), (2.458, 2.458, 0.216))
    b.disc((0, 0, 0.285), 0.541, 0.038, CYPRESS, 19)
    b.save(poses=STONES)


def salvia():
    b = Block("Salvia")
    rng = Random(23145)
    g = Bouquet(rng)
    for k in range(56):
        a = k * 2.3999
        r = rng.uniform(0.639, 1.184)
        p = Vector((r * cos(a), r * sin(a), 0.239))
        g.plant(
            p, rng.uniform(0.372, 0.691), PEARL if k % 7 == 0 else LILAC, w=0.074, spread=0.134, leaves=3, petals=5
        )
    g.send(b, "Lavender")
    b.save(poses=STONES, ambient=False)


def trellis():
    b = Block("Cloister")
    for s in (-1, 1):
        x = s * 1.826
        for y in (-2.315, 2.315):
            b.barrier((x, y, 1.932), (0.389, 0.394, 3.889))
            b.box((x, y, 0.296), (0.496, 0.49, 0.581), CREAM, 0.028, "Plinth")
            b.box((x, y, 1.991), (0.291, 0.296, 3.349), ASH, 0.017, "Pier")
            for z, m in ((0.553, GUN), (3.187, GUN), (3.35, HONEY), (3.658, BRASS)):
                b.box((x, y, z), (0.383, 0.392, 0.123), m, 0.022, "Capital", segs=1)
            b.rod((x, y, 2.861), (x - s * 0.728, y, 3.589), 0.1, HONEY, "Knee", 7)
            b.rod((x, y, 2.866), (x, y - 0.755 * (1 if y > 0 else -1), 3.636), 0.081, HONEY, "Knee", 7)
            for z, m in ((1.811, GUN), (2.242, GUN), (2.305, COPPER)):
                b.box((x - s * 0.164, y, z), (0.178, 0.291, 0.061), m, 0.011, "Lamp base", segs=1)
            b.box((x - s * 0.166, y, 2.036), (0.137, 0.227, 0.388), LIGHT, 0.014, "Glass", segs=1)
        b.box((x, 0, 3.513), (0.356, 5.501, 0.284), ASH, name="Top plate")
        b.box((0, 2.315 * s, 3.578), (4.661, 0.219, 0.287), HONEY, name="Beam")
        b.box((x, 0, 0.172), (0.727, 3.576, 0.342), JADE, 0.038, "Seat")
        b.barrier((x, 0, 0.222), (0.78, 3.579, 0.463))
        for k in range(5):
            b.box((x + 0.147 * (k - 2), 0, 0.402), (0.137, 3.623, 0.112), HONEY, 0.014, "Teak", segs=1)
        for y in (-1.488, 1.488):
            b.rod((x + s * 0.312, y, 0.281), (x + s * 0.431, y, 0.951), 0.051, GUN, "Bracket", 7)
        for j in range(3):
            b.box(
                (x + s * (0.344 + 0.023 * j), 0, 0.591 + 0.144 * j),
                (0.083, 3.507, 0.132),
                ASH,
                0.011,
                "Back",
                rot=(0, s * 10, 0),
                segs=1,
            )
    for j in range(9):
        b.box((0, -2.671 + j * 0.667, 3.777), (4.551, 0.131, 0.21), HONEY, 0.012, "Lattice", segs=1)
    b.save(poses=WATERS, shadow=True)


def vines():
    b = Block("Racemes")
    rng = Random(12611)
    green = dye(TEA)
    lilac = dye(MAUVE)
    g = Bouquet(rng)
    for s in (-1, 1):
        for j in (-1, 1):
            pts = []
            for i in range(18):
                a = i * 0.47 + s + j * 2.01
                pts.append((s * 1.826 + 0.267 * cos(a), j * 2.315 + 0.262 * sin(a), 0.018 + i * 0.231))
            branch(b, rng, green, pts, [0.112 - 0.057 * i / 17 for i in range(18)], 8)
            branch(
                b,
                rng,
                green,
                [
                    pts[-1],
                    (s * 1.53, j * 1.961, 3.915),
                    (s * 0.681, j * 1.782, 3.95),
                    (s * 0.763, j * 0.934, 3.853),
                ],
                [0.064, 0.068, 0.052, 0.039],
            )
        for k in range(8):
            y = -2.299 + 0.639 * k
            w = rng.uniform(0.935, 1.917)
            cloud(b, rng, (s * w, y, 3.938), (0.809, 0.761, 0.303), green, 1, 7)
            if k % 3:
                cloud(b, rng, (s * 0.413, y, 3.948), (0.73, 0.608, 0.251), green, 1, 5)
    # Tapered cones carry florets in offset whorls.
    for j in range(108):
        x = rng.uniform(-2.229, 2.251)
        y = rng.uniform(-2.61, 2.64)
        h = rng.uniform(0.34, 0.853) if abs(x) < 1.43 else rng.uniform(0.628, 1.299)
        root = Vector((x, y, 3.914))
        tip = root + Vector((0.082 * cos(j), 0.136 * sin(j), -h))
        g.stems(root, tip, 0.011, (green[1], green[2], green[4]))
        for k in range(11):
            t = k / 11
            a = k * 2.399 + j * 2.346
            n = Vector((cos(a), sin(a), 0))
            d = Vector((-n.y, n.x, 0))
            p = root.lerp(tip, t)
            r = 0.029 + 0.104 * (1 - t * t)
            c = p + n * r - Vector((0, 0, 0.043))
            idx = rng.choice([1, 2, 2, 3])
            g.points(
                [p, c + d * r * 0.606, c - Vector((0, 0, 0.077)), c - d * r * 0.606],
                [lilac[q] for q in [idx, idx + 1, idx + 3, idx + 2]],
                [(0, 1, 2), (2, 3, 0)],
                True,
            )
    g.send(b, "Raceme")
    b.save(poses=WATERS, ambient=False)


def porpoise():
    from cetacea import sweep
    from sail import annulus
    from mathutils import Vector
    import lib

    b = Block("Delphis")
    slate = finish("terrazzo", "24485b")
    patina = metal("43a99d")
    bronze = metal("bf763d")
    jet = finish("plain", "b5dbe7", "Jet")
    radius = 1.942
    for x in (-1, 1):
        b.barrier((x * 0.747, 0, 0.239), (1.343, 3.066, 0.471))
        b.barrier((0, x * 0.747, 0.239), (3.064, 1.344, 0.471))
    b.barrier((0, 0, 1.123), (1.231, 1.873, 2.234))
    b.disc((0, 0, 0.066), 2.097, 0.127, slate, 56)
    b.disc((0, 0, 0.097), 1.969, 0.178, JADE, 56)
    for z, m, r in [(0.396, HONEY, 1.992), (0.449, CREAM, 2.024), (0.493, SLATE, 1.972)]:
        annulus(b, 0, 0, z, radius - 0.321, r, m, "Stone lip", 56)
    for j in range(56):
        t = j * pi / 28
        b.box(
            (1.822 * cos(t), 1.822 * sin(t), 0.298),
            (0.319, 0.198, 0.379),
            CREAM if j % 2 else JADE,
            0.012,
            "Tile",
            (0, 0, j * 360 / 56),
            1,
        )
    b.disc((0, 0, 0.374), 1.695, 0.022, finish("plain", "a6ffff", "Pool"), 56, name="Basin")
    for j in range(2):

        def pp(x, y, z):
            return (x - 0.293, y, z) if j == 0 else (0.419 - x * 0.726, 0.247 - y * 0.72, 0.14 + z * 0.737)

        def cast(name, stations, c):
            sweep(
                b,
                name,
                [(*pp(x, y, z), r * (0.713 if j else 1), d * (0.713 if j else 1)) for x, y, z, r, d in stations],
                c,
                16,
            )

        m = patina if j else bronze
        cast(
            "Cast",
            [
                (0, -0.16, 0.248, 0.349, 0.34),
                (0, -0.382, 0.629, 0.225, 0.213),
                (0, -0.628, 0.915, 0.126, 0.144),
                (0, -0.766, 1.32, 0.176, 0.256),
                (0, -0.732, 1.73, 0.25, 0.311),
                (0, -0.534, 2.144, 0.313, 0.349),
                (0, -0.167, 2.471, 0.369, 0.422),
                (0, 0.324, 2.578, 0.336, 0.397),
                (0, 0.608, 2.561, 0.287, 0.312),
                (0, 0.793, 2.503, 0.161, 0.181),
                (0, 0.831, 2.449, 0.093, 0.138),
            ],
            m,
        )
        cast(
            "Beak",
            [
                (0, 0.649, 2.461, 0.171, 0.101),
                (0, 0.959, 2.421, 0.098, 0.092),
                (0, 1.154, 2.437, 0.078, 0.069),
                (0, 1.173, 2.45, 0.037, 0.042),
            ],
            m,
        )
        cast(
            "Dorsal",
            [
                (0, -0.716, 2.179, 0.097, 0.324),
                (0, -0.866, 2.478, 0.082, 0.213),
                (0, -1.079, 2.669, 0.061, 0.104),
                (0, -1.256, 2.726, 0.021, 0.022),
            ],
            m,
        )
        for s in (-1, 1):
            b.ball(pp(0.279 * s, 0.531, 2.552), 0.054 if j == 0 else 0.038, GUN, "Eye", 12, 6)
            b.ball(pp(0.292 * s, 0.547, 2.571), 0.036 if j == 0 else 0.025, BRASS, "Eye ring", 12, 6)
            cast(
                "Pectoral",
                [
                    (0.248 * s, 0.197, 2.437, 0.142, 0.251),
                    (0.519 * s, 0.133, 2.293, 0.122, 0.172),
                    (0.622 * s, -0.176, 2.146, 0.089, 0.123),
                    (0.661 * s, -0.371, 2.101, 0.021, 0.021),
                ],
                m,
            )
            cast(
                "Fluke",
                [
                    (0, -0.553, 0.936, 0.078, 0.158),
                    (0.359 * s, -0.438, 0.813, 0.066, 0.233),
                    (0.597 * s, -0.465, 0.766, 0.051, 0.184),
                    (0.814 * s, -0.611, 0.735, 0.035, 0.04),
                ],
                m,
            )
    for k in range(6):
        t = k * pi / 3
        x, y = cos(t), sin(t)
        b.disc((x * 1.48, y * 1.48, 0.38), 0.074, 0.109, BRASS, 10)

        def p(u, v):
            a = 2 * pi * u
            r = 1.48 - v * 0.74 + 0.026 * cos(a)
            return (x * r - y * 0.026 * sin(a), y * r + x * 0.026 * sin(a), 0.424 + 3.624 * v * (1 - v) - v * 0.093)

        b.dress(lib.surface(p, 6, 20, "Blank", uv=True, closed_u=True), jet, "Jet", True)
    b.save(poses=[(30.841, Y, Z)])
