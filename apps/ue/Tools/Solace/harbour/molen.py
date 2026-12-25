"""South Holland style smock mill and public grinding room at the end of the island walk."""

from math import sin, cos, tan, pi, hypot, atan2, degrees
from atelier import Block, finish, metal, glow
from tower import DOWN as Z, LAMP, BRASS
from swift import SEA, SLIP, WHITE, WOOD, HULL, IVORY, MINT, CEDAR
from egret import X, FLOOR, ROCK, VEIN

MILL = [(X - 9, 0, FLOOR)]
STOCK = 6.71
AXIS = 14.705
BLACK = finish("oak", "34232a")
DARK = finish("oak", "245052")
STRUT = finish("oak", "743a28")
RED = finish("oak", "c0311f")
COTTON = finish("cloth", "fff2c9")
STRIPE = finish("cloth", "ff7235")
PAINT = finish("render", "fff6da")
GABLE = finish("render", "f1c38e")
THATCH = finish("oak", "b0723d")
TILE = finish("render", "375566")
IRON = metal("364451")
SHUTTER = finish("oak", "438782")
OIL = finish("satin", "ac7928", "Metal")


def sails():
    b = Block("WindSails")
    # Rotate about local X, the longitudinal axis of the main stock.
    for i in range(4):
        a = (i + 0.133) * pi / 2

        def pt(w, r, f=0):
            return (f, w * cos(a) - r * sin(a), w * sin(a) + r * cos(a))

        def beam(w, r, f, l, h, d, m, name):
            b.box(pt(w, r, f), (d, l, h), m, name=name, rot=(degrees(a), 0, 0))

        beam(0, 5.571, 0, 0.209, 10.942, 0.229, STRUT, "Stock")
        beam(-0.015, 6.841, 0.122, 0.153, 8.502, 0.061, RED, "Wind board")
        for j in range(6):
            w = 0.078 + 0.296 * j
            beam(w, 6.561, -0.101 - w * 0.133, 0.047, 8.65, 0.071, BLACK, "Sail bar")
        for j in range(19):
            r = 2.515 + j * 0.45
            b.rod(pt(-0.19, r, -0.063), pt(1.65, r, -0.333), 0.035, THATCH, "Lath", 6)
        beam(0, 10.964, 0.02, 0.267, 0.183, 0.242, WHITE, "Tip")
        # Tensioned canvas bulges behind the bars. A figured coral hem turns with the sail.
        vertices = []
        cells = []
        for j in range(33):
            t = j / 32
            r = 3.38 + 7.23 * t
            for k in range(6):
                u = k / 5
                w = 0.144 + u * 1.357
                vertices.append(pt(w, r, -0.172 - 0.126 * w - 0.19 * sin(pi * u) * (0.6 + 0.4 * sin(pi * t))))
                if j and k:
                    idx = len(vertices) - 1
                    cells.append((idx - 7, idx - 6, idx, idx - 1))
        for hem in (False, True):
            faces = [face for k, face in enumerate(cells) if (k // 5 in (0, 1, 24, 27, 28, 29, 30, 31)) == hem]
            b.mesh(vertices, faces, STRIPE if hem else COTTON, "Sail cloth", smooth=True)
        b.rod(pt(0.01, 1.588, -0.046), pt(1.523, 2.555, -0.265), 0.062, STRUT, "Heel", 8)
        b.rod(pt(0, 9.631, 0.157), (0.88, 0, 0), 0.023, IRON, "Guy", 6)
        beam(0.001, 1, 0.03, 0.274, 0.189, 0.296, BRASS, "Collar")
    for f, r, d, m in (
        (-0.229, 0.656, 0.822, BLACK),
        (0.207, 0.748, 0.191, SEA),
        (0.413, 0.561, 0.269, RED),
        (0.672, 0.277, 0.487, BRASS),
        (0.907, 0.094, 0.151, IRON),
    ):
        b.disc((f, 0, 0), r, d, m, 16, (0, 90, 0), "Wind shaft", 0.024)
    b.save(poses=[(X - 9 + STOCK, 0, FLOOR + AXIS)], shadow=True)


def mill():
    b = Block("SmockMill")

    # Eight bays surround the public threshing floor, with an opening due east.
    def radial(a, r, w, z):
        return (r * cos(a) - w * sin(a), r * sin(a) + w * cos(a), z)

    def octagon(z, h, r, m, name, top=None):
        b.disc((0, 0, z), r / cos(pi / 8), h, m, 8, (0, 0, 22.5), name, r2=top / cos(pi / 8) if top else None)

    octagon(-0.063, 0.185, 5.01, THATCH, "Stone floor")
    b.barrier((0, 0, -0.042), (9.33, 9.33, 0.143))
    octagon(4.27, 0.31, 5.49, BLACK, "Loft")
    b.barrier((0, 0, 4.27), (9.95, 9.95, 0.31))
    octagon(4.451, 0.104, 5.65, IVORY, "Moulding")
    octagon(9.194, 9.404, 4.162, PAINT, "Smock", 2.659)
    for j in range(10):
        h = 4.7 + j * 0.987
        r = 4.183 - (h - 4.49) * 0.16
        octagon(h, 0.086, r, VEIN, "Joint")
    octagon(13.91, 0.321, 2.94, DARK, "Curb")
    b.spin(
        (0, 0, 0),
        [
            (0, 14.017),
            (3.478, 14.017),
            (3.519, 14.224),
            (3.245, 14.381),
            (3.019, 15.406),
            (2.78, 15.915),
            (2.146, 16.492),
            (0.864, 16.827),
            (0.198, 17.492),
            (0.001, 17.691),
        ],
        TILE,
        "Cap",
        24,
    )
    for k in range(24):
        a = k * pi / 12
        b.tube(
            [
                radial(a, r, 0, h)
                for r, h in (
                    (3.543, 14.218),
                    (3.281, 14.383),
                    (3.045, 15.431),
                    (2.813, 15.936),
                    (2.159, 16.523),
                    (0.901, 16.864),
                    (0.179, 17.583),
                )
            ],
            0.053,
            DARK,
            "Rib",
            6,
        )
    b.disc((0, 0, 17.816), 0.069, 1.391, BRASS, 10)
    b.ball((0, 0, 18.38), 0.213, OIL)
    b.box((3.27, 0, 14.732), (1.46, 2.419, 1.46), RED, 0.072, "Breast")
    b.box((3.534, 0, 15.523), (1.181, 2.662, 0.129), STRUT, name="Hood")
    b.disc((4.687, 0, AXIS), 0.339, 3.625, STRUT, 16, (0, 90, 0), "Axle")
    for r in (4.0, 4.27, 5.84):
        b.disc((r, 0, AXIS), 0.458, 0.131, BRASS, 16, (0, 90, 0), "Journal")
    for i in range(8):
        a = i * pi / 4

        def pt(r, w, z):
            return radial(a, r, w, z)

        def timber(r, w, z, d, l, h, c, name, rim=0):
            b.box(pt(r, w, z), (d, l, h), c, rim, name, rot=(0, 0, i * 45), segs=1)

        def solid(w, z, l, h, c):
            b.barrier(pt(4.783, w, z), (0.386, l, h), (0, i * 45, 0))
            timber(4.783, w, z, 0.386, l, h, c, "Masonry")

        for s in (-1, 1):
            l = 0.928 if i == 0 else 1.196
            u = 2.012 - l / 2
            solid(s * u, 2.059, l, 4.118, PAINT)
            timber(4.955, s * u, 0.47, 0.138, l, 0.94, DARK, "Dado")
            timber(4.941, s * u, 0.993, 0.187, l, 0.142, THATCH, "Apron")
            timber(4.568, s * u, 0.408, 0.108, l, 0.816, GABLE, "Dado")
            timber(4.78, s * (1.963 - l), 1.978, 0.58, 0.135, 3.956, RED, "Stile", 0.013)
            timber(4.812, s * 1.958, 2.083, 0.462, 0.211, 4.213, STRUT, "Post")
            b.rod(pt(4.994, s * 1.498, 2.951), pt(5.421, s * 1.498, 4.171), 0.118, STRUT, "Bracket", 8)
            if i == 0:
                timber(5.08, s * 1.588, 1.596, 0.139, 0.734, 3.171, SHUTTER, "Door", 0.035)
                for z in (0.454, 2.664):
                    timber(5.168, s * 1.602, z, 0.041, 0.685, 0.136, BLACK, "Strap")
                b.rod(pt(5.191, s * 1.328, 0.554), pt(5.191, s * 1.851, 2.606), 0.056, BLACK, "Crossbar")
        if i:
            solid(0, 0.551, 1.669, 1.102, PAINT)
            solid(0, 3.672, 1.669, 0.892, PAINT)
            b.barrier(pt(4.782, 0, 2.161), (0.149, 1.689, 2.142), (0, i * 45, 0))
            for z in (1.155, 2.561, 3.151):
                timber(4.758, 0, z, 0.355, 1.762, 0.092, SHUTTER, "Sash")
            timber(4.758, 0, 2.155, 0.345, 0.077, 2.024, SHUTTER, "Mullion")
            timber(4.847, 0, 1.044, 0.791, 2.043, 0.134, STRUT, "Sill", 0.021)
            timber(4.985, 0, 3.315, 0.304, 1.929, 0.164, RED, "Cap", 0.016)
        else:
            solid(0, 3.706, 2.243, 0.824, DARK)
            timber(4.917, 0, 3.295, 0.413, 2.516, 0.118, THATCH, "Lintel", 0.017)
            b.typeface("EGRET", pt(4.981, 0, 3.676), (1, 0, 0), 1.808, 0.344, IVORY, 0.033)
        # Outward gallery with a swept railing, support braces and tie rings.
        b.rod(pt(4.633, -1.85, 4.045), pt(0.29, 0, 4.043), 0.122, BLACK, "Rafter", 8)
        b.rod(pt(4.683, -1.881, 3.035), pt(3.255, -1.323, 4.132), 0.096, STRUT, "Brace", 8)
        for j in range(5):
            timber(5.393, (j - 2.5) * 0.894, 5.101, 0.121, 0.117, 1.352, IVORY, "Paling")
        for z in (4.831, 5.706):
            timber(5.393, 0, z, 0.171, 4.573, 0.122, RED, "Gallery")
        b.rod(pt(4.171, 4.171 * tan(pi / 8), 4.42), pt(2.66, 2.66 * tan(pi / 8), 13.798), 0.148, STRUT, "Cant", 8)
        # Two tiers of projecting clerestories emerge through the narrowing body.
        if i % 2 == 0:
            for z, r in [(7.2, 3.826), (11.58, 3.086)]:
                timber(r - 0.042, 0, z, 0.422, 1.394, 2.116, DARK, "Case")
                timber(r + 0.19, 0, z, 0.066, 1.145, 1.811, LAMP, "Upper light")
                for offset in (-0.582, 0, 0.582):
                    timber(r + 0.269, offset, z, 0.152, 0.091, 1.892, RED, "Muntin")
                for dz in (-0.922, 0, 0.922):
                    timber(r + 0.274, 0, z + dz, 0.182, 1.252, 0.104, RED, "Muntin")
                timber(r + 0.049, 0, z + 1.119, 0.838, 1.561, 0.163, TILE, "Flashing")
    b.lamp((2.52, 0, 3.21), 118, 6.45)
    b.lamp((-2.58, 0, 3.21), 118, 6.45)
    b.save(poses=MILL, shadow=True)


def stone():
    b = Block("RunnerStone")
    b.disc((0, 0, 1.279), 0.943, 0.267, VEIN, 48, name="Burr", bevel=0.021)
    b.disc((0, 0, 1.268), 0.948, 0.091, IRON, 48, name="Tyre")
    b.disc((0, 0, 1.423), 0.258, 0.023, BLACK, 32, name="Eye")
    b.disc((0, 0, 2.791), 0.133, 2.856, STRUT, 12, name="Spindle")
    for i in range(20):
        a = i * 2 * pi / 20
        b.disc((0.949 * cos(a), 0.949 * sin(a), 1.268), 0.019, 0.018, BRASS, 8, (0, 90, degrees(a)), "Rivet")
        b.box(
            (0.59 * cos(a), 0.59 * sin(a), 1.413),
            (0.573, 0.027, 0.009),
            ROCK,
            name="Furrow",
            rot=(0, 0, degrees(a) + 19),
        )
        b.box(
            (0.874 * cos(a), 0.874 * sin(a), 3.531),
            (0.212, 0.105, 0.213),
            THATCH,
            name="Tooth",
            rot=(0, 0, degrees(a)),
        )
    for r, z, h, m in (
        (0.326, 1.521, 0.174, IRON),
        (0.212, 2.916, 0.21, BRASS),
        (0.807, 3.518, 0.217, STRUT),
        (0.342, 3.29, 0.358, RED),
    ):
        b.disc((0, 0, z), r, h, m, 36, name="Drive", bevel=0.014)
    for i in range(4):
        a = i * pi / 2
        b.box(
            (0.436 * cos(a), 0.436 * sin(a), 3.352), (0.666, 0.132, 0.103), THATCH, name="Arm", rot=(0, 0, 90 * i)
        )
        b.disc((0.632 * cos(a), 0.632 * sin(a), 3.279), 0.039, 0.081, BRASS, 6)
    b.save(poses=MILL)


FLOUR = finish("cloth", "eac096")


def bag(b, x, y, z, kind="WHEAT", s=1.0, yaw=0):
    # Crease a polar grid at the cord and press the sack flat at the base.
    profile = [
        (-0.002, 0.16, 0.183),
        (0.041, 0.227, 0.249),
        (0.127, 0.244, 0.265),
        (0.373, 0.236, 0.234),
        (0.512, 0.187, 0.205),
        (0.616, 0.093, 0.096),
        (0.666, 0.053, 0.057),
        (0.739, 0.147, 0.102),
        (0.723, 0.074, 0.041),
        (0.687, 0.009, 0.009),
    ]
    points = []
    quads = []

    def p(u, v, w):
        return (x + s * (u * cos(yaw) - v * sin(yaw)), y + s * (u * sin(yaw) + v * cos(yaw)), z + s * w)

    for j, (h, r, d) in enumerate(profile):
        n = 20
        for i in range(n):
            a = 2 * i * pi / n
            w = (0.012 + 0.006 * sin(h * 23)) * sin(8 * a + h * 4)
            if j == 7:
                h = 0.739 + 0.028 * sin(5 * a)
            points.append(p((r + w) * cos(a), (d + w) * sin(a), h))
            k = j * n + i
            u = j * n + (i + 1) % n
            if j:
                quads.append((k - n, u - n, u, k))
    b.mesh(points, quads, FLOUR, "Sacking", smooth=True)
    b.disc(p(0, 0, 0.67), 0.072 * s, 0.053 * s, RED, 12, name="Knot")
    b.rod(p(0.047, 0, 0.677), p(0.174, 0.044, 0.539), 0.011, RED, "String", 7)
    b.label_face(kind, p(0.258, 0, 0.327), (cos(yaw), sin(yaw), 0), 0.242 * s, 0.323 * s)


def grist():
    b = Block("Grist", "Miller")
    # Mill bed and shoe. The visitor can walk around all sides of the dresser.
    b.barrier((0, 0, 1.814), (2.34, 2.34, 3.683))
    for i in (-1, 1):
        for j in (-1, 1):
            b.box((0.844 * i, 0.844 * j, 0.419), (0.267, 0.267, 0.789), STRUT, 0.018, "Trestle")
            b.box((0.844 * i, 0.844 * j, 0.13), (0.294, 0.294, 0.199), IRON, 0.011, "Foot")
            b.box((0.844 * i, 0.844 * j, 0.648), (0.279, 0.279, 0.085), BRASS, name="Shoe")
        b.box((0, 0.857 * i, 0.687), (2.127, 0.219, 0.221), RED, 0.01, "Ledger")
        b.box((0.861 * i, 0, 0.319), (0.191, 2.157, 0.142), THATCH, 0.01, "Tie")
        b.box((-0.892, i * 0.842, 2.365), (0.166, 0.166, 3.477), STRUT, 0.018, "Frame")
        b.box((-0.892, i * 0.842, 2.215), (0.189, 0.189, 0.164), BRASS, name="Collar")
    b.box((0, 0, 0.851), (2.286, 2.286, 0.18), DARK, 0.035, "Table")
    b.disc((0, 0, 1.039), 1.011, 0.206, ROCK, 48, name="Bedstone", bevel=0.026)
    b.disc((0, 0, 0.981), 1.016, 0.045, IRON, 48, name="Band")
    for i in range(3):
        b.box((-0.784, 0, 1.715 + i * 0.319), (0.21, 1.781, 0.096), BLACK, 0.012, "Crossbar")
    b.disc((-0.668, 0, 2.213), 0.175, 0.602, THATCH, 4, (0, 0, 45), "Hopper", r2=0.678)
    b.disc((-0.668, 0, 2.495), 0.614, 0.065, "e5b862", 4, (0, 0, 45), "Grist")
    b.rod((-0.66, 0, 1.936), (-0.208, 0, 1.703), 0.082, THATCH, "Shoe")
    b.box((1.198, 0.0, 0.898), (0.316, 0.342, 0.144), THATCH, 0.016, "Chute", rot=(0, 29, 0))
    b.spin(
        (1.451, 0, 0),
        [(0, 0.031), (0.251, 0.031), (0.311, 0.66), (0.281, 0.66), (0.253, 0.491), (0, 0.491)],
        SLIP,
        "Pail",
        24,
    )
    b.disc((1.451, 0, 0.507), 0.271, 0.042, "fff3d1", 24, name="Flour")
    for z in (0.161, 0.529):
        r = 0.257 + 0.095 * z
        b.spin((1.451, 0, z), [(r - 0.008, -0.02), (r, -0.02), (r, 0.02), (r - 0.008, 0.02)], IRON, "Hoop", 24)
    b.barrier((1.462, 0, 0.327), (0.531, 0.531, 0.666))
    for j in (-1, 1):
        for i in range(-1, 2):
            b.wall((0.911 * i, 3.82 * j, 0.294), (0.832, 0.74, 0.538), SLIP, 0.024, "Grain bin")
            for k in (-1, 1):
                b.box((0.911 * i + 0.337 * k, 3.82 * j, 0.314), (0.084, 0.773, 0.576), BLACK, name="Bat")
            b.box((0.911 * i, 3.82 * j, 0.589), (0.874, 0.768, 0.065), THATCH, 0.021, "Top")
            if i == 0:
                bag(b, 0.911 * i, 3.82 * j, 0.62, "RYE", 0.989, -j * pi / 2)
            else:
                for k in (-1, 1):
                    bag(b, 0.911 * i + 0.207 * k, 3.82 * j, 0.62, "WHEAT", 0.768, -j * pi / 2 + 0.12 * k)
            b.label_face("Matin", (0.911 * i, 3.82 * j - 0.38 * j, 0.316), (0, -j, 0), 0.325, 0.325)
        b.rod((1.753, j * 2.19, 3.987), (1.753, j * 2.19, 2.974), 0.028, IRON, "Drop")
        b.disc((1.753, j * 2.19, 2.903), 0.312, 0.199, RED, 20, name="Shade", r2=0.096)
        b.disc((1.753, j * 2.19, 2.787), 0.298, 0.064, LAMP, 24)
    b.wall((-3.783, 0, 1.293), (0.183, 2.456, 2.544), DARK, 0.043, "Exhibit")
    b.label_face("Chart", (-3.677, 0, 1.638), (1, 0, 0), 2.319, 1.546)
    b.roundel("Seal", (-3.677, 0, 0.566), (1, 0, 0), 0.242)
    b.save(poses=MILL)
