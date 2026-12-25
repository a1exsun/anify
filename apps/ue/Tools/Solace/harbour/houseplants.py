"""Palm Hall botanical collection. Folded palm fans, moth orchids and birds of paradise."""

from math import pi, cos, sin, sqrt
from random import Random
from mathutils import Vector
from atelier import Block, finish, tint, metal, WHITE
from tower import DOWN as Z
from florist import Bouquet, dye, PEARL, ROSE, LILAC, GOLD, SAGE, BOX
from grove import branch, cloud
from crystal import ORIGIN, VERDE, GILT, CORN, DEEP, STONE, PATINA, RIB

ZED = Vector((0, 0, 1))
CANE = ("4d3929", "b28b54", "164937", "277148", "62aa48", "9bd053", "e6e382")
INDIGO = ("38217f", "473bc9", "7397ff")
MANGO = ("d44317", "f87712", "ffc34e")
GRASS = ("1b432c", "417741", "b6d374")
DRIP = ("144639", "397a39", "6fae5b")
SUN = ("1f633f", "81ae4a", "dedf7a")
EARTH = finish("terrazzo", "58402d")


def radial(a):
    return Vector((cos(a), sin(a), 0))


def planter(b, r, h, x=0, y=0):
    b.spin(
        (x, y, 0),
        [
            (0.777 * r, 0),
            (0.818 * r, 0.13 * h),
            (0.827 * r, 0.21 * h),
            (0.907 * r, 0.247 * h),
            (0.966 * r, 0.873 * h),
            (r, 0.876 * h),
            (r, 0.943 * h),
            (0.88 * r, 0.943 * h),
            (0.88 * r, 0.684 * h),
        ],
        DEEP,
        "Tub",
        24,
    )
    b.disc((x, y, 0.92 * h), r * 1.045, h * 0.146, CORN, 24, name="Lip")
    b.disc((x, y, h), r * 0.906, 0.023, EARTH, 24, name="Loam")
    for t, w in [(0.288, 0.942), (0.72, 0.989)]:
        b.disc((x, y, t * h), r * w, 0.023, GILT, 24, name="Band")
    b.barrier((x, y, 0.5 * h), (r * 1.754, r * 1.754, h))


def fan(fg, origin, a, incline, size):
    # Pleats follow thirty radial ribs. Separate tapered tips and a droop under gravity.
    rng = fg.rng
    colours = dye(rng.choice((SUN, GRASS, DRIP)))
    u = radial(a) * cos(incline) + ZED * sin(incline)
    v = radial(a + pi * 0.5)
    p = origin + u * (0.621 * size)
    fg.stems(origin, p, 0.02 * size, colours)
    for k in range(15):
        t = (k - 7) * 0.151
        blade = (u * cos(t) + v * sin(t)) * size * rng.uniform(0.84, 1.08)
        across = (v * cos(t) - u * sin(t)) * size
        m = p + blade * 0.687 - ZED * size * 0.079
        tip = p + blade - ZED * size * rng.uniform(0.192, 0.366)
        crease = (v.cross(u)) * 0.043 * size
        fg.points(
            [p, m - across * 0.068, m + crease, m + across * 0.068, tip],
            [colours[0], colours[1], colours[2], colours[1], colours[2]],
            [(0, 1, 2), (0, 2, 3), (1, 4, 2), (2, 4, 3)],
            True,
        )


def palms():
    b = Block("FanPalm")
    rng = Random(91)
    planter(b, 1.216, 0.583)
    stem = []
    for j in range(9):
        t = j / 8
        stem.append(Vector((0.182 * sin(t * 4.1), 0.245 * cos(t * 4.2), 0.58 + t * 5.136)))
    branch(b, rng, dye(CANE), stem, [0.354, 0.269, 0.218, 0.199, 0.176, 0.174, 0.196, 0.233, 0.249], 12)
    for j in range(23):
        t = j * 8 / 23
        n = int(t)
        p = stem[n].lerp(stem[n + 1], t - n)
        r = 0.251 - min(0.045, 0.016 * n) + max(0, n - 5) * 0.022
        b.disc(p, r, 0.104, finish("oak", "8b673e" if j % 2 else "987446"), 10, r2=r + 0.045, name="Leaf scar")
    fg = Bouquet(rng)
    for j in range(27):
        a = j * 2.401
        t = j / 26
        fan(fg, stem[-1] + ZED * (t * 0.383 - 0.296), a, -0.302 + t * 1.701, rng.uniform(0.86, 1.302))
    for j in range(31):
        p = radial(j * 2.41) * rng.uniform(0.43, 0.999) + ZED * 0.599
        fg.tufts(p, rng.uniform(0.238, 0.523), 7)
        if not j % 3:
            fg.plant(p, rng.uniform(0.295, 0.531), GOLD, w=0.112, petals=6)
    fg.send(b, "Palms and ground cover")
    b.save(
        poses=[
            (ORIGIN[0] + x, ORIGIN[1] + y, Z, yaw, scale)
            for x, y, yaw, scale in [
                (3.918, 3.61, 12, 1.122),
                (3.875, -3.784, 198, 0.94),
                (-1.821, -3.767, 292, 0.673),
                (-2.054, 2.328, 48, 0.571),
            ]
        ]
    )


def bird(fg, p, h, t):
    rng = fg.rng
    c = dye(DRIP)
    for j in range(11):
        a = j * 2.4 + t
        tip = p + ZED * h * rng.uniform(0.26, 0.481) + radial(a) * 0.158 * h
        fg.stems(p, tip, 0.011 * h, c)
        fg.leaf(
            tip,
            (radial(a) * 0.38 + ZED * rng.uniform(0.153, 0.497)) * h,
            radial(a + pi / 2) * 0.115 * h,
            dye(SUN if j % 4 == 0 else DRIP),
        )
    z = p + ZED * h * 0.862 + radial(t) * h * 0.128
    fg.stems(p, z, 0.016 * h, c)
    fg.leaf(z, (ZED * 0.066 + radial(t) * 0.337) * h, ZED * h * 0.049, c)
    for j in range(4):
        start = z + radial(t) * h * j * 0.048 + ZED * 0.032 * h
        tip = start + (radial(t) * (0.085 * j - 0.08) + ZED * (0.211 - 0.018 * j)) * h
        fg.leaf(start, tip - start, h * (radial(t) + radial(t + 0.72)) * 0.016, dye(INDIGO if j == 3 else MANGO))


def orchid(fg, p, h, t):
    rng = fg.rng
    c = dye(DRIP)
    for j in range(7):
        a = t + j * 2.4
        fg.leaf(p, radial(a) * 0.289 * h + ZED * h * rng.uniform(0.132, 0.336), radial(a + pi / 2) * 0.117 * h, c)
    for i in range(2):
        a = t + (-1 if i == 0 else 1) * 0.95
        q = p
        col = rng.choice([LILAC, ROSE, PEARL])
        for j in range(1, 11):
            f = j / 10
            v = p + radial(a) * f * f * h * 0.383 + ZED * h * (1.718 * f - 0.893 * f * f) * (1 - i * 0.155)
            fg.stems(q, v, 0.007 * h, c)
            if j >= 6:
                n = radial(t + (-0.804 if j % 2 else 0.756)) + ZED * 0.228
                m = v + n * 0.049 * h
                fg.stems(v, m, 0.006 * h, c)
                fg.bloom(m, n, h * (0.099 - 0.006 * (j - 6)), col, 5, 0.184)
            q = v


def bed(b, func, x, y, z=0.753, wide=False):
    rng = Random(int(x * 362 + y * 351))
    planter(b, 0.664, z, x, y)
    fg = Bouquet(rng)
    for j in range(4):
        t = j * pi * 0.5
        p = Vector((x, y, z)) + radial(t) * 0.329
        func(fg, p, rng.uniform(1.191, 1.62) if wide else rng.uniform(0.885, 1.294), t + 0.25)
    for j in range(10):
        fg.tufts(Vector((x, y, z)) + radial(j * 0.62) * 0.526, 0.257, 5)
    fg.send(b, "Flowering border")


def exhibition():
    b = Block("Floriculture", "Botany")
    for side, k in [(-1, 1), (1, 3)]:
        x = side * 3.04
        bed(b, orchid if side < 0 else bird, x, 10.665, wide=side > 0)
        b.box((x, 11.32, 0.512), (0.574, 0.082, 0.874), RIB, 0.016, "Etched card")
        b.label_face("plant" + str(k), (x, 11.365, 0.512), (0, 1, 0), 0.537, 0.811)
        b.barrier((x, 11.322, 0.476), (0.55, 0.092, 0.857))
        b.disc((x, 10.673, 4.589), 0.387, 0.112, VERDE, 20, name="Basket")
        b.disc((x, 10.673, 4.677), 0.479, 0.122, DEEP, 20, name="Collar")
        b.rod((x, 10.673, 4.671), (x, 10.673, 6.041), 0.023, RIB)
        rng = Random(k)
        fg = Bouquet(rng)
        for j in range(13):
            a = j * 2.413
            fg.tufts(Vector((x, 10.673, 4.71)) + radial(a) * 0.367, 0.391, 7)
            q = Vector((x, 10.673, 4.72)) + radial(a) * 0.424
            for i in range(6 + j % 7):
                p = q + radial(a) * rng.uniform(-0.021, 0.046) - ZED * 0.104
                fg.stems(q, p, 0.006, dye(SAGE))
                fg.leaf(p, radial(a + 0.81 * (-1) ** i) * 0.096 - ZED * 0.145, radial(a + 1.571) * 0.058, dye(SUN))
                q = p
        fg.send(b, "Hanging plants")
    b.save(poses=[(*ORIGIN, j * 90, 1) for j in range(4)])
