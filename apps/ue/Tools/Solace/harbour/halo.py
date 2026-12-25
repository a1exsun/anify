"""The twelve cars of Halo are freely suspended between two spoked steel rings.

Scenery and boarding platform share an origin at street grade below the axle.
The rotating assembly uses the axle as origin. Each car uses the middle of
its own threshold plane so its horizontal deck can carry a walking visitor.
"""

from math import pi, sin, cos, radians, degrees, atan, hypot
from atelier import Block, finish, metal, glow
from tower import DOWN as Z

SITE = (120.5, 63.4, Z)
R = 13.4
DOCK = 1.25
SHAFT = 2.83
H = R + DOCK + SHAFT
INK = "11384a"
PETROL = "1a6c72"
PEARL = "fff1d1"
TANGERINE = "e45733"
LIME = "8fb955"
MANGO = "efa33c"
SUN = "ffcb6c"
SILVER = "b8c7c7"
TIMBER = finish("oak", "b27642")
JADE = metal("2d6568")
BRASS = metal("eab353")


def rim():
    b = Block("HaloRim", "Halo")

    def point(i, d, r=R):
        a = i * pi / 24
        return (r * sin(a), d, -r * cos(a))

    for i in range(0, 48, 4):
        b.rod(point(i, -1.9), point(i, 1.9), 0.085, INK, "Trunnion", 12)
        for sign in (-1, 1):
            b.rod(point(i, 1.406 * sign), point(i, 1.836 * sign), 0.306, INK, "Knuckle", 14)
            b.rod(point(i, 1.836 * sign), point(i, 1.873 * sign), 0.247, SUN, "Bushing", 14)
    for sign in (-1, 1):
        d = sign * 1.592
        for r, tube, col in [(R, 0.145, PEARL), (R - 1.21, 0.116, TANGERINE), (R * 0.316, 0.075, PEARL)]:
            b.tube([point(i, d, r) for i in range(48)], tube, col, "Rim", 8, True)
        for i in range(48):
            b.rod(
                point(i, d, R if i % 2 else R - 1.21),
                point(i + 1, d, R - 1.21 if i % 2 else R),
                0.051,
                PEARL,
                "Rim brace",
                6,
            )
            if not i % 2:
                b.rod(point(i, d), point(i, d, 1.203), 0.092, PEARL, "Spoke", 8)
                b.rod(point(i + 2, d, R - 1.21), point(i, d, 0.83), 0.043, SUN, "Tie", 6)
                b.rod(point(i - 2, d, R - 1.21), point(i, d, 0.83), 0.043, SUN, "Tie", 6)
            b.ball(point(i, d + sign * 0.126), (0.113, 0.125, 0.113), SUN, "Lamp", 7, 4)
        for r, w, col in [(1.94, 0.24, PETROL), (1.618, 0.33, SUN), (1.47, 0.54, TANGERINE)]:
            b.disc((0, d, 0), r, w, col, 36, (90, 0, 0), "Boss")
    b.save(dynamic=True)


def legs():
    b = Block("HaloSupport", "Halo")
    b.disc((0, 0, H), 0.548, 6.479, JADE, 32, (90, 0, 0), "Centre pin")
    for s in (-1, 1):
        y = 3.024 * s
        for j in (-1, 1):
            x = 8.38 * j
            b.box((x, y, 0.49), (2.544, 1.916, 1.039), finish("limestone", "c8bdaa"), 0.096, "Footing")
            b.box((x, y, 1.094), (2.264, 1.602, 0.221), JADE, 0.047, "Baseplate")
            for k in (-1, 1):
                for m in (-1, 1):
                    b.disc((x + 0.905 * k, y + 0.61 * m, 1.244), 0.095, 0.168, BRASS, 6, name="Stud")
                b.rod((x + k * 0.615, y, 1.192), (k * 0.615, y, H), 0.236, PEARL, "Trestle", 10)
            for k in range(12):
                t, u = k / 12, (k + 1) / 12
                a = (1 if k % 2 else -1) * 0.594
                b.rod(
                    (x * (1 - t) + a, y, 1.2 + (H - 1.2) * t),
                    (x * (1 - u) - a, y, 1.2 + (H - 1.2) * u),
                    0.103,
                    PETROL,
                    "Lace",
                    7,
                )
        # Outboard enamel medallions remain level.
        for offset, r, thick, skin in [
            (0.02, 1.04, 0.96, JADE),
            (0.43, 1.996, 0.325, INK),
            (0.611, 1.949, 0.112, BRASS),
        ]:
            b.disc((0, y + s * offset, H), r, thick, skin, 48, (90, 0, 0), "Badge")
        b.roundel("halo", (0, y + s * 0.669, H), (0, s, 0), 1.895)
    b.save(poses=[SITE])


def car(label, paint):
    b = Block(label, "Halo")
    b.box((0, 0, -0.109), (2.98, 2.481, 0.192), paint, 0.086, "Keel", segs=2)
    b.box((0, 0, -0.011), (2.89, 2.388, 0.022), "8b5a3a", name="Boards")
    for j in range(1, 14):
        b.box((0, (j - 7) * 0.176, 0.001), (2.79, 0.009, 0.003), "50382c", name="Seam")
    # Like the side lights, leave the roof lights optically clear. Keep the
    # full collision lid; the moving trunnion stays above the mullions.
    for s in (-1, 1):
        for x, y, w, d in [(0, s * 1.065, 3.02, 0.409), (s * 1.316, 0, 0.387, 1.722)]:
            b.box((x, y, 2.318), (w, d, 0.206), paint, 0.026, "Eaves", segs=1)
            b.box((x, y, 2.199), (w, d, 0.066), PEARL, 0.015, "Soffit", segs=1)
            b.box((x, y, 2.443), (w - 0.016, d - 0.016, 0.063), PEARL, 0.018, "Cap", segs=1)
        b.box((s * 1.114, 0, 2.289), (0.063, 1.786, 0.193), INK, name="Bead")
        b.box((0, s * 0.843, 2.289), (2.273, 0.069, 0.193), INK, name="Bead")
        b.box((s * 0.551, 0, 2.305), (0.052, 1.739, 0.096), PEARL, name="Roof bar")
        b.box((0, s * 1.053, 2.151), (0.844, 0.099, 0.034), SUN, name="Lamp")
    for s in (-1, 1):
        y = s * 1.131
        b.rod((-0.87, y, 2.398), (0, y, SHAFT), 0.059, INK, "Hanger", 8)
        b.rod((0.87, y, 2.398), (0, y, SHAFT), 0.059, INK, "Hanger", 8)
        b.disc((0, y, SHAFT), 0.158, 0.268, paint, 12, (90, 0, 0), "Bearing")
        x = 1.433 * s
        b.box((x, 0, 0.406), (0.106, 2.433, 0.832), paint, name="Apron")
        for z in [0.125, 0.764]:
            b.box((x, 0, z), (0.131, 2.454, 0.049), SUN, name="Pinstripe")
        b.roundel("halo", (1.489 * s, 0, 0.443), (s, 0, 0), 0.256, sides=20)
        for v in (-1, 1):
            b.box((x, 1.174 * v, 1.47), (0.113, 0.113, 1.401), PEARL, name="Sash")
            b.box((x, 1.174 * v, 0.436), (0.126, 0.126, 0.884), INK, name="Corner")
        b.box((x, 0, 0.864), (0.131, 2.455, 0.093), INK, name="Cill")
        b.box((x, 0, 2.086), (0.087, 2.329, 0.047), SUN, name="Trim")
        b.rod((x, 1.174, 1.049), (x, -1.174, 1.049), 0.033, SILVER, "Handrail", 7)
    for x, y, w in [(0, 1.179, 2.848), (-1.171, -1.126, 0.512), (0.85, -1.126, 1.17)]:
        b.box((x, y, 0.411), (w, 0.091, 0.822), paint, name="Skirt")
        b.box((x, y, 0.86), (w, 0.093, 0.086), INK, name="Rail")
        b.box((x, y, 0.134), (w, 0.103, 0.064), SUN, name="Fillet")
    b.label_face("port", (0, 1.226, 0.492), (0, 1, 0), 1.89, 0.4725)
    for x in (-0.951, 0.301):
        b.box((x, -1.126, 1.553), (0.072, 0.09, 1.398), PEARL, name="Jamb")
    b.rod((-1.427, 1.168, 1.047), (1.427, 1.168, 1.047), 0.033, SILVER, "Grab rail", 8)
    b.box((0, 0.952, 0.21), (2.709, 0.364, 0.415), INK, name="Bench")
    b.box((0, 0.923, 0.442), (2.703, 0.432, 0.099), PEARL, 0.033, "Upholstery", segs=1)
    b.box((0, 1.11, 0.665), (2.703, 0.061, 0.361), PEARL, 0.022, "Seat back", segs=1)
    b.label_face("rail", (0, 1.073, 0.675), (0, -1, 0), 0.763, 0.19)
    b.save(dynamic=True)


def leaf():
    # One sliding sash shared by every cabin.
    b = Block("HaloLeaf", "Halo")
    b.box((0, 0, 0.421), (1.196, 0.06, 0.804), INK, name="Sliding door")
    b.box((0, 0, 0.421), (1.095, 0.066, 0.689), PETROL, name="Recess")
    for s in (-1, 1):
        b.box((0.56 * s, 0, 1.483), (0.076, 0.069, 1.403), INK, name="Stile")
        b.label_face("rail", (0, 0.035 * s, 0.534), (0, s, 0), 0.798, 0.1995)
    for z in (0.879, 2.108):
        b.box((0, 0, z), (1.169, 0.066, 0.082), INK, name="Rail")
    b.rod((-0.534, 0, 1.116), (0.534, 0, 1.116), 0.031, SILVER, "Grab", 8)
    b.save(dynamic=True)


def berry():
    car("HaloBerry", TANGERINE)


def lagoon():
    car("HaloLagoon", PETROL)


def gold():
    car("HaloGold", MANGO)


def station():
    b = Block("HaloPier", "Halo")

    def incline(y):
        return (y + 14) * DOCK / 7 if y < -7 else DOCK

    # Flush grain, with an inclined collision slab under all 40 planks.
    pitch = atan(DOCK / 7)
    b.barrier((0, -10.5, DOCK / 2 - 0.09 / cos(pitch)), (hypot(7, DOCK), 4.72, 0.18), (degrees(pitch), 90, 0))
    b.barrier((0, -4.125, DOCK - 0.127), (4.72, 5.75, 0.254))
    for j in range(74):
        a = j < 40
        dy, theta = (7 / 40, pitch) if a else (5.75 / 34, 0)
        y = -14 + (j + 0.5) * dy if a else -7 + (j - 39.5) * dy
        h = incline(y)
        b.box(
            (0, y, h - 0.059 / cos(theta)),
            (4.72, dy / cos(theta) - 0.003, 0.118),
            TIMBER,
            0.003,
            "Plank",
            (degrees(theta), 0, 0),
            1,
        )
        if j % 4 == 0:
            for s in (-1, 1):
                b.disc((s * 1.919, y, h - 0.002), 0.011, 0.009, INK, 6, (degrees(theta), 0, 0), "Plug")
    for s in (-1, 1):
        x = 2.24 * s
        for j in range(11):
            y = -14 + j * 1.4 if j <= 5 else -7 + 1.15 * (j - 5)
            h = incline(y)
            b.box((x, y, h * 0.5 + 0.501), (0.138, 0.136, h + 1.312), JADE, 0.012, "Standard")
            b.box((x, y, h + 0.063), (0.206, 0.216, 0.127), JADE, 0.011, "Shoe")
            b.ball((x, y, h + 1.17), (0.091,) * 3, BRASS, "Ball", 9, 6)
        for start, end, n in [(-14, -7, 30), (-7, -1.25, 25)]:
            b.barrier((x, (start + end) / 2, 0.821), (0.188, end - start, 4.59))
            for j in range(1, n):
                y = start + (end - start) * j / n
                b.box((x, y, incline(y) + 0.56), (0.045, 0.049, 0.925), PEARL, name="Baluster")
            for h, r, skin in [(-0.117, 0.128, JADE), (0.131, 0.041, JADE), (1.06, 0.072, BRASS)]:
                b.rod((x, start, incline(start) + h), (x, end, incline(end) + h), r, skin, "Rail", 9)
        # Solid spandrel against the incline and innermost stage.
        b.shape(
            [(x, -14, -0.09), (x, -7, 1.19), (x, -1.254, 1.19), (x, -1.254, -0.09)],
            (0.08 * s, 0, 0),
            PETROL,
            "Skirt",
        )
        x = 2.018 * s
        y = -6.758
        b.wall((x, y, DOCK + 1.623), (0.191, 0.191, 3.299), PETROL, 0.019, "Welcome")
        for z in (0.14, 2.69, 3.122):
            b.box((x, y, DOCK + z), (0.245, 0.245, 0.117), BRASS, 0.019, "Band")
        b.ball((x, y, DOCK + 3.476), (0.207,) * 3, glow("fff4cf"), "Beacon")
    b.box((0, -6.758, DOCK + 2.964), (3.89, 0.145, 0.76), BRASS, 0.04, "Crown")
    b.label_face("head", (0, -6.832, DOCK + 2.964), (0, -1, 0), 3.795, 0.707)
    b.label_face("head", (0, -6.684, DOCK + 2.964), (0, 1, 0), 3.795, 0.707)
    b.box((0, -2.613, DOCK + 0.004), (4.292, 0.115, 0.008), SUN, name="Boundary")
    b.label_face("wait", (-0.325, -2.904, DOCK + 0.008), (0, 0, 1), 1.51, 0.377, rotate=-90)
    # X interval -0.915 ... 0.265 at the berth, matching the moving leaf.
    for x0, x1 in ((-2.241, -0.915), (0.265, 2.241)):
        x, w = (x0 + x1) * 0.5, x1 - x0
        b.barrier((x, -1.476, DOCK + 0.848), (w, 0.139, 3.459))
        b.box((x, -1.476, DOCK + 0.572), (w, 0.123, 1.173), PETROL, 0.012, "Queue barrier")
        for j in (x0 + 0.064, x1 - 0.064):
            b.box((j, -1.476, DOCK + 0.669), (0.121, 0.174, 1.348), JADE, 0.019, "Upright")
        b.box((x, -1.476, DOCK + 1.154), (w, 0.155, 0.088), BRASS, 0.015, "Parting rail")
    for x in (0.907, 1.527):
        b.box((x, -1.46, DOCK + 1.24), (0.044, 0.065, 0.26), JADE, name="Notice post")
    b.box((1.217, -1.47, DOCK + 1.821), (1.129, 0.099, 1.129), BRASS, 0.024, "Instructions")
    b.label_face("steps", (1.217, -1.521, DOCK + 1.821), (0, -1, 0), 1.062, 1.062)
    # Enclose the operating sweep. The station perimeter meets both runs.
    for start, end in [
        ((-2.321, -5.04), (-16, -5.04)),
        ((16, -5.04), (2.321, -5.04)),
        ((-16, -5.04), (-16, 5.04)),
        ((16, -5.04), (16, 5.04)),
        ((-16, 5.04), (16, 5.04)),
    ]:
        x, y = start
        u, v = end
        length = hypot(u - x, v - y)
        b.barrier(((x + u) * 0.5, (y + v) * 0.5, 0.979), (max(0.14, abs(u - x)), max(0.14, abs(v - y)), 3.19))
        n = round(length / 1.72)
        for j in range(n + 1):
            p = x + (u - x) * j / n
            q = y + (v - y) * j / n
            b.disc((p, q, 0.596), 0.065, 1.272, INK, 8, name="Stanchion")
            b.ball((p, q, 1.251), (0.085,) * 3, SUN, "Finial", 7, 5)
            if j < n:
                for k in range(1, 7):
                    b.disc(
                        (p + (u - x) * k / (7 * n), q + (v - y) * k / (7 * n), 0.589),
                        0.023,
                        0.954,
                        PEARL,
                        5,
                        name="Pale",
                    )
        for z, r in ((0.12, 0.041), (1.061, 0.053)):
            b.rod((x, y, z), (u, v, z), r, INK, "Fence", 8)
    b.save(poses=[SITE])


def ticket_gate():
    b = Block("HaloGate", "Halo")
    b.box((0, 0, 0.544), (1.198, 0.066, 1.08), INK, 0.023, "Stop")
    b.label_face("wait", (0, -0.035, 0.782), (0, -1, 0), 1.107, 0.276)
    b.box((0, 0, 1.075), (1.192, 0.076, 0.053), SUN, 0.014, "Cap")
    b.save(dynamic=True)
