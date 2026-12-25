"""The little fair. Fluted ticket rotunda, striped concession cart, popcorn, pinwheel sweets."""

from random import Random
from math import sin, cos, pi, radians, degrees
from atelier import Block, finish, metal, glow, tabletop
from tower import DOWN as Z
from halo import PEARL, TANGERINE, PETROL, INK, BRASS, TIMBER, SUN, SILVER, MANGO
from florist import dye
from mathutils import Vector

RUBY = "b2333d"
MILK = "f9edca"
VANILLA = "ffde85"
MINT = "65baa5"
BOTTLE = "197477"
PEWTER = metal("a7aaa0")
MIRROR = metal("295967")
DUSK = finish("oak", "773d2c")
FRESH = finish("oak", "d4a379")
WARM = glow("fff2c0")
TICKET = (113.69, 42.89, Z, 90, 1)
SWEETS = (127.452, 42.89, Z, -90, 1)


def dome(b, base, radius, height, skin, alt):
    # Alternating radial cloth segments held by ribs; shaped braid traces each scallop.
    n = 20
    for i in range(n):
        theta = 2 * pi * i / n
        h = 2 * pi / n
        colour = skin if i % 2 == 0 else alt

        def pt(a, r, v):
            return radius * r * cos(theta + a * h), radius * r * sin(theta + a * h), base + height * v

        coords, faces = [], []
        for j in range(5):
            a = j / 4
            profile = [
                (0.011, 1),
                (0.309, 0.818),
                (0.567, 0.464),
                (0.757, 0.203),
                (1, 0.024),
                (1, -0.033 - 0.112 * sin(a * pi)),
            ]
            coords.extend(pt(a, r, v) for r, v in profile)
            if j:
                for k in range(5):
                    m = 6 * (j - 1) + k
                    faces.append((m, m + 1, m + 7, m + 6))
                    faces.append((m + 6, m + 7, m + 1, m))
        # Reverse side drawn by a lined eave.
        b.mesh(coords, faces, colour, "Radial canopy")
        b.tube([coords[j * 6 + 5] for j in range(5)], 0.017, VANILLA, "Scallop", 6)
        b.tube([pt(0, r, v) for r, v in profile[:5]], 0.019, PEARL, "Piping", 6)
        b.ball(pt(0, 1, -0.033), 0.043, WARM, "Lamp", 7, 5)
    b.disc((0, 0, base + height), 0.109, 0.121, BRASS, 14, name="Crown")
    b.ball((0, 0, base + height + 0.132), (0.107, 0.107, 0.158), BRASS, "Tip")


def booth():
    b = Block("PassOffice", "Gala")
    # Eight lacquered panels face the compass points.
    b.barrier((0, 0, 1.311), (2.013, 2.717, 2.73))
    b.barrier((0, 0, 1.311), (2.723, 1.955, 2.73))
    b.barrier((0, 0, 1.312), (2.692, 2.692, 2.742), (0, 45, 0))
    for s in (-1, 1):
        b.barrier((0, s * 1.491, 0.523), (1.327, 0.326, 1.078))
    for z, r, h, skin in [
        (0.093, 1.497, 0.189, INK),
        (0.199, 1.516, 0.054, BRASS),
        (0.61, 1.489, 0.779, PETROL),
        (0.96, 1.557, 0.108, FRESH),
        (1.059, 1.468, 0.119, PEARL),
        (2.447, 1.512, 0.19, PETROL),
        (2.61, 1.61, 0.159, BRASS),
    ]:
        b.disc((0, 0, z), r, h, skin, 8, (0, 0, 22.5), "Pedestal")
    for j in range(8):
        a = radians(45 * j)
        n = (sin(a), -cos(a), 0)

        def p(x, d, h):
            return x * cos(a) + d * sin(a), x * sin(a) - d * cos(a), h

        def box(x, d, z, w, t, h, skin, part):
            b.box(p(x, d, z), (w, t, h), skin, 0.009, part, rot=(0, 0, 45 * j), segs=1)

        box(-0.538, 1.32, 1.69, 0.107, 0.123, 1.381, PEARL, "Post")
        box(-0.538, 1.32, 1.117, 0.143, 0.143, 0.15, BRASS, "Cuff")
        box(0, 1.378, 0.545, 0.954, 0.024, 0.493, INK, "Recess")
        box(0, 1.398, 0.545, 0.917, 0.021, 0.451, MINT, "Enamel")
        for i in range(7):
            box((i - 3) * 0.122, 1.418, 0.545, 0.038, 0.038, 0.444, PETROL, "Flute")
        if j % 4:
            box(0, 1.306, 1.72, 1.038, 0.062, 1.282, INK, "Jamb")
            box(0, 1.351, 1.717, 0.953, 0.061, 1.253, PETROL, "Panel")
            if j in (2, 6):
                box(0, 1.396, 1.694, 0.831, 0.057, 1.198, BRASS, "Frame")
                b.label_face("sales", p(0, 1.427, 1.694), n, 0.759, 1.126)
            else:
                b.roundel("sail", p(0, 1.383, 1.687), n, 0.394)
        else:
            box(0, 1.314, 1.103, 1.377, 0.581, 0.068, DUSK, "Cash ledge")
            for i in (-1, 1):
                box(i * 0.414, 1.3, 1.721, 0.108, 0.088, 1.272, MINT, "Sash")
                box(i * 0.388, 1.331, 1.725, 0.017, 0.086, 1.254, BRASS, "Grille")
            box(0, 1.33, 2.221, 0.914, 0.088, 0.233, PEARL, "Toplight")
            b.label_face("booth", p(0, 1.377, 2.221), n, 0.819, 0.199)
            for i in range(3):
                x = -0.378 + i * 0.303
                box(x, 1.439, 1.143, 0.188, 0.092, 0.012, PEARL, "Booklet")
                b.label_face("stub", p(x, 1.439, 1.150), (0, 0, 1), 0.189, 0.083, rotate=-90 - 45 * j)
            box(0.274, 1.246, 1.191, 0.197, 0.142, 0.119, INK, "Stamp stand")
            b.disc(p(0.274, 1.246, 1.311), 0.024, 0.198, BRASS, 10, name="Handle")
            b.ball(p(0.274, 1.246, 1.416), 0.064, RUBY, "Stamp")
    b.disc((0, 0, 1.04), 1.316, 0.136, DUSK, 12, name="Counter")
    for j in range(3):
        b.box((0.866, 0, 1.251 + 0.371 * j), (0.392, 1.259, 0.33), FRESH, 0.047, "Drawer")
        b.box((0.65, 0, 1.251 + 0.371 * j), (0.051, 0.257, 0.051), BRASS, 0.011, "Pull")
    b.box((-0.171, 0.517, 1.268), (0.731, 0.589, 0.351), MIRROR, 0.057, "Till")
    for j in range(5):
        b.box((-0.174, 0.841, 1.157 + 0.049 * j), (0.639, 0.073, 0.029), PEARL, name="Keys")
    b.lamp((0, 0, 1.917), 28, 2.281)
    dome(b, 2.717, 1.913, 1.59, PETROL, MILK)
    b.save(poses=[TICKET])


def cart():
    b = Block("CandyCart", "Gala")
    b.barrier((0, 0, 1.081), (3.795, 1.489, 2.229))
    b.box((0, 0, 0.719), (3.486, 1.192, 0.664), RUBY, 0.036, "Body")
    for x in (-1.298, 1.298):
        b.rod((x, -0.689, 0.347), (x, 0.689, 0.347), 0.074, MIRROR, "Axle")
        b.box((x, 0, 0.387), (0.213, 1.224, 0.151), DUSK, 0.015, "Suspension")
        for s in (-1, 1):
            y = 0.686 * s
            b.disc((x, y, 0.347), 0.089, 0.152, BRASS, 12, (90, 0, 0), "Hub")
            for j in range(12):
                a = j * pi / 6
                b.rod((x, y, 0.347), (x + 0.314 * cos(a), y, 0.347 + 0.314 * sin(a)), 0.014, PEARL, "Spoke", 6)
            for r, w, col in [(0.313, 0.029, INK), (0.287, 0.014, MANGO)]:
                b.tube(
                    [(x + r * sin(j * pi / 16), y, 0.347 + r * cos(j * pi / 16)) for j in range(32)],
                    w,
                    col,
                    "Tyre",
                    7,
                    True,
                )
    for z, skin in [(0.423, BRASS), (0.993, VANILLA)]:
        b.box((0, 0, z), (3.552, 1.253, 0.092), skin, 0.021, "Stripe")
    for s in (-1, 1):
        for i in range(9):
            x = (i - 4) * 0.349
            b.box(
                (x, 0.605 * s, 0.695), (0.323, 0.034, 0.352), VANILLA if i % 2 else PEARL, 0.016, "Stripe", segs=1
            )
        b.disc((0, s * 0.653, 0.702), 0.403, 0.055, RUBY, 36, (90, 0, 0), "Medallion")
        b.roundel("kernel", (0, s * 0.682, 0.702), (0, s, 0), 0.389)
        for t in (-1, 1):
            x = 1.696 * s
            b.disc((x, t * 0.536, 1.689), 0.048, 2.316, PETROL, 10, name="Strut")
            b.disc((x, t * 0.536, 1.119), 0.072, 0.171, BRASS, 10, name="Collar")
        b.box((s * 1.765, 0, 1.821), (0.079, 0.813, 1.226), BRASS, 0.024, "Price board")
        b.label_face("sugar", (s * 1.807, 0, 1.821), (s, 0, 0), 0.766, 1.149)
    b.box((0, 0, 1.057), (3.648, 1.341, 0.081), FRESH, 0.027, "Sill")
    for j in range(16):
        x = (j - 7.5) * 0.233
        mat = RUBY if j % 2 else PEARL
        for s in [-1, 1]:
            b.box((x, s * 0.454, 2.686), (0.233, 0.953, 0.074), mat, name="Awning", rot=(-17.55 * s, 0, 0))
            b.box((x, s * 0.908, 2.473), (0.233, 0.044, 0.197), mat, name="Valance")
            b.disc((x, s * 0.908, 2.384), 0.1165, 0.041, mat, 12, (90, 0, 0), "Scallop")
    for x in (-0.844, 0.844):
        b.disc((x, 0, 3.036), 0.041, 0.522, BRASS, 8, name="Sign support")
    b.box((0, 0, 3.341), (2.357, 0.172, 0.636), VANILLA, 0.053, "Crown")
    for s in (-1, 1):
        b.label_face("pop", (0, s * 0.088, 3.341), (0, s, 0), 2.292, 0.573)
        for j in range(14):
            b.ball(((j - 6.5) * 0.231, s * 0.828, 2.566), 0.042, WARM, "Bulb", 7, 4)
    b.lamp((0.34, -0.558, 1.974), 16, 2.171)
    b.save(poses=[SWEETS])


def corn():
    b = Block("Pinwheel", "Gala")
    rng = Random(543)
    z = 1.0975
    # Miniature kettle and the lined warming case.
    x = 0.836
    b.box((x, 0, z + 0.074), (1.027, 0.746, 0.148), RUBY, 0.028, "Boiler base")
    b.box((x, 0, z + 0.202), (1.01, 0.721, 0.162), PEWTER, 0.021, "Tray")
    b.box((x, 0, z + 0.291), (0.937, 0.652, 0.039), VANILLA, 0.018, "Batch")
    for s in (-1, 1):
        for t in (-1, 1):
            b.box((x + s * 0.484, 0.332 * t, z + 0.537), (0.047, 0.047, 0.86), RUBY, 0.012, "Case", segs=1)
        b.disc((x + 0.187 * s, 0, z + 0.779), 0.018, 0.308, PEWTER, 8, name="Yoke")
        b.rod((x + 0.238 * s, 0, z + 0.673), (x + 0.369 * s, 0, z + 0.673), 0.029, INK, "Handle", 9)
    b.spin(
        (x, 0, z),
        [(0, 0.531), (0.129, 0.531), (0.199, 0.582), (0.234, 0.708), (0.243, 0.73), (0.192, 0.759), (0, 0.764)],
        PEWTER,
        "Kettle",
    )
    b.disc((x, 0, z + 0.773), 0.046, 0.054, INK, name="Pull")
    b.box((x, 0, z + 0.948), (1.073, 0.816, 0.194), RUBY, 0.036, "Cornice")
    b.label_face("pop", (x, -0.412, z + 0.948), (0, -1, 0), 0.673, 0.169)
    for j in range(3):
        b.disc(
            (x - 0.274 * j + 0.27, -0.379, z + 0.087),
            0.037,
            0.044,
            (BOTTLE, VANILLA, INK)[j],
            10,
            (90, 0, 0),
            "Switch",
        )

    def kernel(u, v, h):
        r = rng.uniform(0.019, 0.033)
        b.ball(
            (u, v, h), (r, r * 0.88, r * 1.17), rng.choice(["fff3b6", "f8cf74", "fff7ca", "e7b56a"]), "Pop", 5, 3
        )

    for i in range(19):
        for j in range(13):
            kernel(x + (i - 9) * 0.047 + rng.uniform(-0.014, 0.014), (j - 6) * 0.05, z + rng.uniform(0.302, 0.339))
    for i in range(3):
        x = -0.76 + 0.269 * i
        y = -0.438 - (i % 2) * 0.079
        b.disc((x, y, z + 0.127), 0.084, 0.254, PEARL, 12, name="Tub", r2=0.112)
        for j in range(6):
            a = j * pi / 3
            b.box(
                (x + 0.096 * cos(a), y + 0.096 * sin(a), z + 0.126),
                (0.008, 0.047, 0.249),
                RUBY,
                name="Red band",
                rot=(0, 6.4, j * 60),
            )
        b.disc((x, y, z + 0.251), 0.116, 0.016, VANILLA, 12, name="Rim")
        b.roundel("kernel", (x, y - 0.113, z + 0.126), (0, -1, 0), 0.073, sides=20)
        for j in range(19):
            r = 0.0199 * j**0.5
            kernel(x + r * cos(j * 2.4), y + r * sin(j * 2.4), z + 0.297 - 0.036 * j / 19)
    for j in range(6):
        x = -0.826 + 0.167 * j
        b.spin(
            (x, 0.281, z),
            [(0, 0), (0.067, 0.003), (0.073, 0.089), (0.072, 0.267), (0.026, 0.352), (0.026, 0.408), (0, 0.408)],
            [TANGERINE, MANGO, MINT][j % 3],
            "Fizz",
            10,
        )
        b.disc((x, 0.281, z + 0.205), 0.074, 0.075, PEARL, 12, name="Label")
        b.disc((x, 0.281, z + 0.411), 0.034, 0.022, BRASS, 10, name="Cap")
    for i in range(2):
        x = -1.264
        y = -0.254 + i * 0.531
        b.disc((x, y, z + 0.151), 0.148, 0.302, PETROL, 14, name="Cup", r2=0.183)
        b.disc((x, y, z + 0.302), 0.191, 0.024, BRASS, 14, name="Lip")
        for j in range(5):
            top = (
                x + (j - 2) * 0.197,
                y + 0.169 * (j % 2) - 0.083,
                z + 0.741 + 0.264 * (j % 2) - abs(j - 2) * 0.069,
            )
            b.rod((x + 0.046 * (j - 2), y, z + 0.276), top, 0.012, PEARL, "Stick", 7)
            b.disc(top, 0.136, 0.05, RUBY, 20, (90, 0, 0), "Sweet", 0.009)
            for s in (-1, 1):
                b.roundel("candy", (top[0], top[1] + s * 0.026, top[2]), (0, s, 0), 0.132, sides=20)
    b.save(poses=[SWEETS])
