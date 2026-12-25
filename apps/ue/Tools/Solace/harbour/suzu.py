"""A hilltop walk between the tram and the belfry, open to the sea breeze."""

from math import cos, sin, pi
from random import Random
from atelier import Block, finish, tint, metal, glow
from lanterns import LACQUER, DARK, CELADON, RICE
from hill import PEAK, HIGH, Z, BRASS, BRONZE, CROWN, TEAK, CAST, ROCK, SLATE, MOSS
from niwaki import tree, SAGE
from grove import cloud
from florist import dye

ORIGIN = [(19.97, -PEAK, Z + HIGH)]
PAPERS = ["ffd670", "f26040", "388b95", "ffefe1", "ebb3d3", "6dd6d4"]
PORCELAIN = ["6aabbb", "f4dcbf", "75e6e3", "9ca2d1", "fac368", "fdb597"]
MULBERRY = ("572332", "874442", "b34355", "e27178", "fc989e", "ffbfbd", "fff1dc")
CATCH = finish("plain", "ffffff", "Breeze")
POST = 1.803
LEAF = "76a671"
CEDAR = finish("oak", "a33b1d")


def arbour():
    b = Block("Arbour", "Mikan")
    for sign in (-1, 1):
        y = sign * POST
        for j in range(4):
            x = (j - 1.5) * 2.564
            b.wall((x, y, 1.842), (0.191, 0.193, 3.684), LACQUER, 0.012, "Column")
            b.box((x, y, 0.204), (0.361, 0.357, 0.405), ROCK, 0.025, "Shoes", segs=1)
            for z, m, s in [
                (0.451, BRASS, 0.236),
                (2.791, DARK, 0.274),
                (2.91, BRONZE, 0.258),
                (3.07, BRASS, 0.306),
            ]:
                b.box((x, y, z), (s, s, 0.093), m, name="Collar")
            b.rod((x, y, 2.512), (x, y - 0.69 * sign, 3.291), 0.061, CEDAR, "Knee", 7)
            for h in [-1, 1]:
                if 0 <= j + h < 4:
                    b.rod((x, y, 2.553), (x + h * 0.622, y, 3.224), 0.073, CEDAR, "Knee", 7)
        b.box((0, y, 3.227), (8.82, 0.197, 0.193), DARK, name="Ridge")
        b.box((0, y, 3.428), (8.934, 0.236, 0.097), BRONZE, name="Cap")
        for k in range(3):
            x = (k - 1) * 2.564
            for h in (0.211, 0.839, 1.001):
                b.box((x, y, h), (2.401, 0.148, 0.081), CEDAR, name="Slat")
            for n in range(-5, 6):
                b.box((x + n * 0.206, y, 0.553), (0.042, 0.064, 0.688), DARK, name="Screen")
            for n in range(6):
                b.box(
                    (x, y - sign * (0.061 + 0.086 * n), 0.487), (2.116, 0.081, 0.072), TEAK, 0.008, "Seat", segs=1
                )
            for u in [-0.823, 0.823]:
                b.box((x + u, y - 0.282 * sign, 0.233), (0.129, 0.434, 0.464), CAST, 0.013, "Bracket", segs=1)
        b.barrier((0, sign * (POST - 0.207), 0.524), (7.738, 0.599, 1.048))
        b.box((0, sign * 1.141, 0.009), (8.925, 0.11, 0.019), SLATE, name="Guide")
        b.box((0, sign * 1.244, 0.01), (8.925, 0.046, 0.021), BRONZE, name="Guide")
        b.box((4.059 * sign, 0, 3.164), (0.114, 2.51, 0.733), CAST, 0.02, "Nameplate")
        b.label_face("Stop2", (sign * 4.122, 0, 3.164), (sign, 0, 0), 2.043, 0.628, color="fae8c3", kind="Glow")
        b.box((sign * 4.055, 0, 3.534), (0.267, 4.765, 0.152), DARK, 0.021, "Tie")
        for t in (-1, 1):
            b.rod((sign * 4.057, t * 1.09, 3.165), (sign * 4.057, t * 1.09, 3.551), 0.053, BRASS, "Anchor")
        for n in range(4):
            b.box((0, sign * (0.238 + n * 0.422), 3.713), (8.522, 0.197, 0.083), CEDAR, 0.009, "Laths", segs=1)
    for k in range(-6, 7):
        b.box((k * 0.603, 0, 3.54), (0.143, 4.51, 0.207), DARK, 0.009, "Tie", segs=1)
        for sign in (-1, 1):
            b.box((k * 0.603, sign * 2.25, 3.54), (0.149, 0.054, 0.225), BRASS, name="Ferrule")
    b.save(poses=ORIGIN, shadow=True)


def streamers():
    b = Block("WindStrips")
    rng = Random(271)
    for i in range(11):
        x = (i - 5) * 0.603
        for row in range(5):
            y = (row - 2) * 0.541
            offset = rng.uniform(0.155, 0.461)
            if row in (0, 4):
                offset += 0.247
            j = row * 11 + i
            pts, faces, cols = [], [], []

            def v(a, d, h, m):
                pts.append((x + a, y + d, 3.479 - h))
                cols.append(tint(m))

            def ring(r, h, c):
                k = len(pts)
                for l in range(10):
                    a = l * pi * 0.2
                    v(r * cos(a), r * sin(a), h, c)
                    if k > 0:
                        p = k + l
                        q = k + (l + 1) % 10
                        faces.append((p - 10, p, q, q - 10))

            m = rng.choice(PORCELAIN)
            for r, h, c in [
                (0.007, 0, "70443d"),
                (0.007, offset, "5c4631"),
                (0.03, offset, "dd8826"),
                (0.082, offset + 0.042, "fff5d8"),
                (0.11, offset + 0.098, m),
                (0.102, offset + 0.148, m),
                (0.088, offset + 0.178, "fff9de"),
                (0.08, offset + 0.173, "cc592f"),
                (0.079, offset + 0.088, "79363a"),
                (0.007, offset + 0.097, "aa661c"),
                (0.007, offset + 0.216, "e2bd77"),
                (0.025, offset + 0.232, "e3aa31"),
                (0.007, offset + 0.268, "555155"),
            ]:
                ring(r, h, c)
            color = rng.choice(PAPERS)
            tilt = rng.uniform(-1.09, 1.09)
            for k in range(10):
                a = tilt + k * 0.053
                c = "fff9e1" if k in [0, 1, 6, 7] else color
                for s in (-1, 1):
                    v(0.054 * s * sin(a), 0.054 * s * cos(a), offset + 0.264 + k * 0.031, c)
                if k:
                    p = len(pts) - 1
                    faces.append((p - 3, p - 2, p, p - 1))
            ob = b.mesh(pts, faces, CATCH, "Wind bell", True, cols)
            for loop in ob.data.loops:
                h = 3.479 - pts[loop.vertex_index][2]
                ob.data.uv_layers.active.data[loop.index].uv = (j, 1.0 - h)
    b.save(poses=ORIGIN, ambient=False)


def courtyard():
    b = Block("WindGarden", "Piazza")
    rng = Random(9914)

    def garden(x, y, w, d):
        b.wall((x, y, 0.173), (w, d, 0.366), SLATE, 0.042, "Box")
        b.box((x, y, 0.343), (w + 0.136, d + 0.137, 0.141), CROWN, 0.041, "Lip")
        b.box((x, y, 0.406), (w - 0.271, d - 0.271, 0.087), MOSS, name="Ground")
        for j in range(int(w * 3.1)):
            u = x + rng.uniform(-w * 0.5 + 0.292, w * 0.5 - 0.292)
            v = y + rng.uniform(-d * 0.5 + 0.325, d * 0.5 - 0.325)
            r = rng.uniform(0.182, 0.496)
            if j % 7 == 0:
                b.ball(
                    (u, v, 0.483), (r, 0.7 * r, r * 1.588), rng.choice(["575447", "9d8676", "927e72"]), "Rock", 8, 5
                )
            else:
                cloud(b, rng, (u, v, 0.504 + r * 0.519), (r * 1.19, r, r * 1.054), dye(SAGE), 1, 5)

    for s in [-1, 1]:
        garden(20.239, -PEAK + s * 4.861, 9.422, 1.961)
        for t in (-1, 1):
            x = 19.932 + 4.145 * s
            y = -PEAK + t * 2.934
            b.disc((x, y, 0.158), 0.453, 0.326, ROCK, 8, r2=0.354, name="Stone base")
            b.disc((x, y, 0.779), 0.166, 1.076, ROCK, 8, r2=0.125)
            b.disc((x, y, 1.301), 0.319, 0.282, CROWN, 8, r2=0.504)
            b.box((x, y, 1.701), (0.554, 0.554, 0.517), glow("ffbc69"), 0.018, "Light")
            for u in (-0.292, 0.292):
                for v in (-0.292, 0.292):
                    b.box((x + u, y + v, 1.689), (0.09, 0.083, 0.561), ROCK, name="Lattice")
            b.disc((x, y, 2.056), 0.684, 0.294, CAST, 8, r2=0.174)
            b.disc((x, y, 2.215), 0.161, 0.317, BRASS, 10, r2=0.055)
            b.ball((x, y, 2.355), 0.083, BRASS)
            b.barrier((x, y, 1.16), (0.647, 0.643, 2.311))
        # The outer strips run flush with the approach instead of cutting across the street.
        b.box((13.5 + 1.564 * s, -75.065, 0.002), (0.094, 13.654, 0.009), SLATE, name="Stripe")
        b.box((13.5 + 1.632 * s, -75.065, 0.002), (0.018, 13.654, 0.012), BRASS, name="Fillet")
        b.box((18.093, -PEAK + 1.69 * s, 0.006), (16.347, 0.128, 0.014), SLATE, name="Stripe")
        for h in range(4):
            x = 12.4 + h * 0.732
            for k in range(4):
                y = -PEAK + 2.574 * s + s * 0.762 * k
                b.disc(
                    (x, y, 0.003), 0.243, 0.016, TEAK if (k + h) % 2 else CROWN, 4, rot=(0, 0, 45), name="Paving"
                )
    for k in range(3):
        y = -74.77 + 4.662 * (k - 1)
        garden(-4.214, y, 1.866, 3.629)
    x, y = 13.5, -PEAK
    for i in range(16):
        a = i * pi * 0.125
        b.box(
            (x + 1.173 * cos(a), y + 1.173 * sin(a), 0.005),
            (0.437, 0.083, 0.015),
            BRONZE,
            rot=(0, 0, i * 22.5 + 90),
            name="Roundel",
        )
        b.disc(
            (x + 0.821 * cos(a), y + 0.821 * sin(a), 0.007),
            0.146,
            0.016,
            CEDAR if i % 2 else SLATE,
            6,
            name="Crest",
        )
    b.disc((x, y, 0.006), 0.542, 0.019, CAST, 32, name="Centre")
    b.disc((x, y, 0.016), 0.472, 0.007, CROWN, 32, name="Centre")
    for k in range(8):
        a = pi * 0.25 * k
        b.disc((x + 0.278 * cos(a), y + 0.278 * sin(a), 0.021), 0.094, 0.008, LACQUER, 12, name="Petal")
    b.disc((x, y, 0.021), 0.144, 0.008, BRASS, 16, name="Centre")
    b.save(poses=[(0, 0, Z + HIGH)], shadow=True)


def blossom():
    b = Block("BlossomHill")
    tree(b, Random(172), dye(MULBERRY))
    b.save(
        poses=[
            (17.322, -PEAK - 4.826, Z + HIGH + 0.431, 63, 0.911),
            (22.719, -PEAK - 4.886, Z + HIGH + 0.431, 196, 0.73),
            (19.188, -PEAK + 4.756, Z + HIGH + 0.431, 112, 0.82),
        ]
        + [(-4.214, -74.779 + (i - 1) * 4.662, Z + HIGH + 0.429, 130 * i, 0.682 + i * 0.157) for i in range(3)]
    )
