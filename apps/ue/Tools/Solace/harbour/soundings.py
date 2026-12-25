"""Two-sided reading desks, rays and planted tropical reefs beneath the oak galleries."""

from random import Random
from math import sin, cos, pi, sqrt
from atelier import Block, finish, metal, glow, tint
from marine import BASE, GUN, COPPER, SLATE, CREAM, SEA, DEEP, HONEY, JADE, MINT, LIGHT, SUN, BRASS

WIDTH = 2.606
LENGTH = 12.893
TANK = 9.563
CENTRE = 6.424


def exhibits():
    b = Block("Soundings", "Sounding")
    for s in (-1, 1):
        # Paint both faces of the round skylight boss.
        b.roundel("Medallion", (0, s * 15.313, 8.587), (0, s, 0), 1.093)
        b.roundel("Medallion", (0, s * 14.737, 8.587), (0, -s, 0), 1.241)
        b.box((0, s * 14.495, 3.766), (2.214, 0.11, 1.038), HONEY, 0.037, "Lintel")
        b.label_face(
            "Heading" + str(3 if s == 1 else 4), (0, s * 14.431, 3.764), (0, -s, 0), 1.973, 0.956, kind="Glow"
        )
        for x in (-8.518, 8.518):
            b.box((x, s * 14.568, 3.6), (2.86, 0.216, 1.452), HONEY, 0.019, "Reader")
            b.label_face("Heading" + ("1" if s < 0 else "2"), (x, s * 14.412, 3.6), (0, -s, 0), 2.713, 1.353)
        # Corridor wayfinding to both stairs. Leave both the central axis and landings open.
        for j in (0, 1):
            x = s * 4.31
            y = -7.723 if j == 0 else 6.382
            b.barrier((x, y, 0.826), (2.304, 0.581, 1.686))
            b.box((x, y, 0.093), (2.297, 0.572, 0.178), DEEP, 0.031, "Foot")
            for p in (-0.832, 0.832):
                b.box((x + p, y, 0.673), (0.151, 0.136, 1.242), SEA, 0.014, "Stand")
                b.box((x + p, y, 0.206), (0.255, 0.264, 0.082), BRASS, 0.011, "Foot")
            b.box((x, y, 1.386), (2.265, 0.173, 1.166), GUN, 0.033, "Mount")
            for k in (-1, 1):
                b.label_face(
                    "Guide" + str(j if k < 0 else j + 2),
                    (x, y + k * 0.093, 1.386),
                    (0, k, 0),
                    2.16,
                    1.08,
                    kind="Glow",
                )
            b.box((x, y, 1.983), (2.234, 0.197, 0.039), HONEY, 0.01, "Lip")
        for j in range(2):
            x = s * 10.677
            y = 3.027 + j * 5.134
            b.barrier((x, y, 5.462), (0.486, 3.011, 1.65))
            for h in (-1.247, 1.247):
                b.box((x, y + h, 5.63), (0.146, 0.119, 2.033), HONEY, 0.017, "Post")
                b.box((x, y + h, 4.709), (0.472, 0.346, 0.166), SEA, 0.008, "Foot")
            b.box((x, y, 6.19), (0.195, 3.161, 1.667), DEEP, 0.023, "Mount")
            b.box((x, y, 7.027), (0.19, 3.239, 0.101), BRASS, 0.012, "Lip")
            b.label_face(
                "Guide" + str(j + (2 if s < 0 else 0)),
                (x - s * 0.114, y, 6.19),
                (-s, 0, 0),
                3.087,
                1.544,
                kind="Glow",
            )
    b.save(poses=BASE)


def reef():
    b = Block("Reef", "Sounding")
    for s in (-1, 1):
        x = s * TANK
        b.barrier((x, CENTRE, 1.864), (WIDTH + 0.151, LENGTH + 0.212, 3.754))
        for z, h, w, depth, m in (
            (0.222, 0.432, 0.13, 0.211, JADE),
            (0.453, 0.073, 0.17, 0.256, COPPER),
            (0.519, 0.077, 0.024, 0.039, SLATE),
            (3.471, 0.061, 0.155, 0.12, glow("2f7d94")),
            (3.594, 0.237, 0.128, 0.199, DEEP),
            (3.75, 0.084, 0.161, 0.238, HONEY),
        ):
            b.box((x, CENTRE, z), (WIDTH + w, LENGTH + depth, h), m, name="Cornice")
        back = x + s * WIDTH * 0.5
        front = x - s * WIDTH * 0.5
        b.box((back, CENTRE, 2.012), (0.114, LENGTH, 3.024), DEEP, name="Lining")
        b.label_face(
            "Deep", (back - s * 0.078, CENTRE, 1.981), (-s, 0, 0), LENGTH, 3.052, color="b5dbe2", kind="Glow"
        )
        for j in (-1, 1):
            y = CENTRE + j * LENGTH * 0.5
            b.box((x, y, 2.011), (WIDTH, 0.134, 3.184), JADE, name="End")
            for p in (front, back):
                b.box((p, y, 1.943), (0.213, 0.244, 3.274), GUN, 0.028, "Trim")
        b.label_face("plain", (front, CENTRE, 2.01), (-s, 0, 0), LENGTH, 3.101, kind="Pane", color="78d9ec")
        for y in (4.055, 8.746):
            b.box((front, y, 1.944), (0.036, 0.019, 3.104), SEA, name="Seal")
    b.save(poses=BASE)


def coral():
    b = Block("Coral")
    rng = Random(37)
    blue = glow("248999")
    for sign in (-1, 1):
        x = sign * TANK
        for j in range(43):
            y = 0.491 + rng.random() * 11.741
            w = rng.uniform(0.177, 0.637)
            h = rng.uniform(0.221, 0.511)
            p = x + rng.uniform(-0.56, 0.551)
            b.ball(
                (p, y, 0.516),
                (w, w * 0.823, h),
                rng.choice([blue, "327386", "a1c5af", "497c77", "518da6"]),
                "Shelf",
                8,
                4,
            )
            if j % 3 == 0:
                for k in range(5):
                    t = 0.411 + k * 0.853
                    r = w * 0.669
                    h1 = rng.uniform(0.108, 0.358) + h * 0.533
                    px = p + r * cos(t)
                    py = y + r * sin(t)
                    b.disc(
                        (px, py, 0.672 + h1 * 0.5),
                        0.086,
                        h1,
                        rng.choice(["f48961", "ec916f", "fbd757", "c683a3"]),
                        9,
                        name="Tube sponge",
                        r2=0.096,
                    )
                    b.disc((px, py, 0.678 + h1), 0.069, 0.015, "883933", 9, name="Lumen")
            if j % 2 == 1:
                c = rng.choice(["dc3e49", "d35d7b", "ffae24"])
                for d in [-1, 0, 1]:
                    r = (p, y, 0.607)
                    a = (p + 0.047 * d, y + 0.242 * d, 0.779 + h * 0.469)
                    b.rod(r, a, 0.039, c, "Sea fan", 6)
                    for side in (-1, 1):
                        f = (a[0] - 0.072 * side, a[1] + 0.104 * side + 0.102 * d, a[2] + rng.uniform(0.10, 0.219))
                        b.rod(a, f, 0.031, c, "Sea fan", 6)
                        for d2 in (-1, 1):
                            tip = (
                                f[0] + rng.uniform(-0.055, 0.055),
                                f[1] + 0.092 * side + 0.084 * d2,
                                f[2] + rng.uniform(0.028, 0.151),
                            )
                            b.rod(f, tip, 0.019, c, "Sea fan", 5)
                            b.ball(
                                tip, (0.03, 0.026, 0.047), rng.choice(["fb9870", "f8afb7", "ffe477"]), "Polyp", 5, 3
                            )
        for j in range(27):
            # Seagrass rooted behind the swimming lanes.
            y = rng.uniform(0.362, LENGTH - 0.441)
            x0 = x + 1.093 * sign
            for i in range(6):
                angle = rng.uniform(-0.215, 0.215)
                h = rng.uniform(0.536, 2.434)
                off = rng.uniform(0, 0.059)
                path = []
                for k in range(7):
                    u = k / 6
                    path.append((x0 - sign * off, y + u * angle + 0.042 * sin(6 * u + angle * 8), 0.512 + h * u))
                b.mesh(
                    [
                        (p[0], p[1] + s * 0.039 * max(0.051, 1 - (k / 6) ** 5), p[2])
                        for k, p in enumerate(path)
                        for s in (-1, 1)
                    ],
                    [(k, k + 1, k + 3, k + 2)[::-sign] for k in range(0, 12, 2)],
                    glow(rng.choice(["147a72", "147178", "175667", "518b65"])),
                    "Grass",
                )
        for y in (2.312, 6.5, 10.688):
            b.lamp((x - sign * 0.667, y, 1.719), 73, 2.512, (0.569, 0.901, 1))
    b.save(poses=BASE, ambient=True)


def shoal():
    b = Block("Gliders")
    for j in range(4):
        # Bind pose spans the whole of the tank, including both extremes of the orbit.
        x0 = 0.51 * cos(pi * j * 0.5)
        y0 = 5.534 * sin(pi * j * 0.5)
        scale = (1.09, 0.877, 1, 0.812)[j]
        pts = []
        cols = []
        faces = []

        def v(x, y, z, c):
            pts.append((x * scale, y * scale, z * scale))
            cols.append(tint(c))

        dorsal = ["245779", "21416a", "305789", "456a86"][j]
        belly = "cdf4ee"
        for side in (-1, 1):
            first = len(pts)
            for i in range(-12, 13):
                f = abs(i) / 12
                root = 1 - f
                bow = 0.296 * sqrt(root) - 0.186 * f**3
                rear = -0.344 + 0.216 * sin(f * pi * 0.754) + 0.026 * f
                for k in range(9):
                    t = k / 8
                    x = bow * (1 - t) + rear * t
                    h = sqrt(max(0, 1 - (f * 2.864) ** 2))
                    z = side * (0.051 + 0.064 * h) * sqrt(max(0, 1 - (2 * t - 1) ** 2)) * (1 - f) ** 2
                    c = dorsal if side == 1 else belly
                    if side == 1 and (k == 1 and 2 <= abs(i) <= 6 or k == 3 and abs(i) == 2):
                        c = "c8ebdc"
                    if side < 0 and (abs(i) == 1 and k in (2, 4, 6)):
                        c = "639aaf"
                    v(x, 0.564 * i / 12, z, c)
                    if k and i > -12:
                        p = len(pts) - 1
                        faces.append((p - 10, p - 9, p, p - 1)[::-side])
        for sign in (-1, 1):
            for i in range(5):
                a = pi * 0.654 * i / 4
                for q in (-1, 1):
                    v(
                        0.217 + 0.202 * sin(a * 0.761),
                        sign * (0.119 + 0.042 * sin(a) + q * (0.033 - 0.004 * i)),
                        0.041 * cos(a) + 0.023 * q,
                        belly if q < 0 else dorsal,
                    )
                p = len(pts) - 1
                if i:
                    faces.append((p - 3, p - 2, p, p - 1))
            for r, h, c in ((0.034, 0.072, "ffbf69"), (0.018, 0.077, "0a2037")):
                for k in range(8):
                    a = k * pi / 4
                    v(0.211 + r * cos(a), sign * (0.106 + r * sin(a)), h, c)
                faces.append(tuple(range(len(pts) - 8, len(pts))))
        for i in range(7):
            for k in (-1, 1):
                v(-0.311 - 0.069 * i, k * (0.016 - 0.0018 * i), -0.011 * i, "245369")
            if i:
                p = len(pts) - 1
                faces.append((p - 3, p - 2, p, p - 1))
        ob = b.mesh(
            [(x + x0, y + y0, z + 2.188) for x, y, z in pts],
            faces,
            finish("plain", "ffffff", "Ray"),
            "Glider",
            True,
            cols,
        )
        for loop in ob.data.loops:
            x, y, _ = pts[loop.vertex_index]
            ob.data.uv_layers.active.data[loop.index].uv = (j * 2 + 1 + x, -y)
    b.save(poses=[(BASE[0][0] + s * TANK, BASE[0][1] + CENTRE, BASE[0][2]) for s in (-1, 1)], ambient=False)
