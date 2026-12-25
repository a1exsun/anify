"""Rounded sewn panels. A common fabric pattern, a pinched perimeter and a separate cord."""

from math import sin, cos, pi, exp, radians
from mathutils import Vector, Euler
import lib

from atelier import tabletop, finish, Block, metal, WHITE, CREAM, TEAL, BRONZE
from tower import PAPER, DOWN as Z, OCHRE, BRASS, JADE, SABLE, PEARL
from reception import WALNUT, LACQUER, PATINA, EBONY, CLOTH, HIDE

SUEDE = finish("cloth", "3f7872")
LINEN = finish("cloth", "f5d9a2")
PIPING = finish("cloth", "e7a968")


def cushion(b, p, size, skin, rotation=(0, 0, 0), cord=PIPING, soft=0.04, creases=0.0016, n=12):
    # UV0 remains undisturbed across the broad faces; both sides share a pinched hem.
    w, d, h = [v * 0.5 for v in size]
    matrix = Euler(tuple(map(radians, rotation)), "XYZ").to_matrix()

    def vertex(u, v, s=1):
        x, y = 2 * u - 1, 2 * v - 1
        curve = x**6 * y**6
        seam = 1 - max(x**2, y**2)
        falloff = max(0, (1 - x * x) * (1 - y * y))
        swell = falloff**0.292
        wrinkle = creases * (sin(29 * x + 3 * y) * abs(y) ** 7 + cos(21 * y - 5 * x) * abs(x) ** 7)
        point = (
            w * x * (1 - 0.105 * curve - soft * y * y),
            d * y * (1 - 0.105 * curve - soft * x * x),
            s * (h * (0.071 + 0.929 * swell) + wrinkle * (1 - seam)),
        )
        return Vector(p) + matrix @ Vector(point)

    for sign in (-1, 1):
        sheet = lib.surface(lambda u, v: vertex(u, v, sign), n, n, "Blank", uv=True)
        if sign < 0:
            sheet.data.flip_normals()
        b.dress(sheet, skin, "Cushion panel", True)
    loop = []
    for start, end in [((0, 0), (1, 0)), ((1, 0), (1, 1)), ((1, 1), (0, 1)), ((0, 1), (0, 0))]:
        for j in range(n):
            loop.append([a + (c - a) * j / n for a, c in zip(start, end)])
    points = [vertex(*t, s) for s in (-1, 1) for t in loop]
    m = len(loop)
    faces = [(i, (i + 1) % m, (i + 1) % m + m, i + m) for i in range(m)]
    b.mesh(points, faces, skin, "Gusset", True)
    if cord:
        b.tube(
            [(a + c) * 0.5 for a, c in zip(points[:m], points[m:])],
            min(0.009, max(0.005, h * 0.08)),
            cord,
            "Welt",
            6,
            True,
        )


def frame(b, n, color, accent):
    span = n * 0.865
    w = span + 0.273
    b.barrier((0, 0, 0.268), (w, 1, 0.536))
    b.barrier((0, 0.403, 0.779), (w, 0.213, 0.602))
    for s in (-1, 1):
        for t in (-1, 1):
            x, y = (w * 0.5 - 0.123) * s, t * 0.372
            b.disc((x, y, 0.014), 0.052, 0.027, BRASS, 10, name="Ferrule")
            b.disc((x, y, 0.121), 0.043, 0.211, EBONY, 12, name="Taper", r2=0.071)
            b.disc((x, y, 0.194), 0.077, 0.029, BRASS, 10, name="Ring")
        x = (w * 0.5 - 0.066) * s
        b.box((x, 0, 0.447), (0.172, 1.012, 0.497), WALNUT, 0.046, "Arm")
        b.box((x, 0, 0.708), (0.182, 1.018, 0.054), accent, 0.021, "Arm pad")
        b.box((x, 0, 0.627), (0.179, 1.017, 0.016), PATINA, 0.006, "Pinstripe")
        for j in range(9):
            b.box((x + s * 0.085, -0.38 + j * 0.095, 0.425), (0.019, 0.041, 0.28), OCHRE, 0.008, "Reed", segs=1)
    b.box((0, 0.007, 0.241), (w, 0.992, 0.124), EBONY, 0.034, "Frame")
    b.box((0, 0.009, 0.313), (w - 0.132, 0.991, 0.042), OCHRE, 0.014, "Trim")
    b.box((0, 0.009, 0.369), (span, 0.96, 0.121), color, 0.049, "Sling")
    b.box((0, 0.449, 0.709), (w - 0.086, 0.158, 0.839), WALNUT, 0.048, "Seat back", rot=(-8, 0, 0))
    for j in range(n):
        x = 0.865 * (j - (n - 1) / 2)
        cushion(b, (x, -0.093, 0.473), (0.901, 0.865, 0.183), color, n=12)
        cushion(b, (x, 0.299, 0.804), (0.893, 0.772, 0.253), color, (79, 0, 0), n=14)
    if n == 3:
        for s in (-1, 1):
            cushion(
                b,
                (s * 1.041, -0.043, 0.794),
                (0.531, 0.549, 0.202),
                finish("embroidery"),
                (69, 12 * s, 16 * s),
                CLOTH,
                0.084,
                0.006,
                16,
            )
    else:
        cushion(b, (0, 0.039, 0.662), (0.61, 0.254, 0.176), LINEN, (74, -2, 4), CLOTH, 0.054, 0.003, 12)


def seats():
    b = Block("Divan", "Clef")
    frame(b, 3, SUEDE, HIDE)
    b.save(poses=[(28.36, 6.836, Z)])
    b = Block("Club")
    frame(b, 1, CLOTH, HIDE)
    b.save(poses=[(25.951, 5.612, Z, 76, 1), (30.762, 5.591, Z, -76, 1)])


def drink(b, p):
    x, y, z = p
    b.spin(
        p,
        [(0, 0.001), (0.049, 0.001), (0.087, 0.009), (0.093, 0.017), (0.091, 0.02), (0.048, 0.009), (0, 0.009)],
        PEARL,
        "Saucer",
        20,
    )
    b.spin(
        (x, y, z + 0.009),
        [
            (0, 0),
            (0.031, 0),
            (0.042, 0.017),
            (0.051, 0.068),
            (0.047, 0.072),
            (0.043, 0.067),
            (0.033, 0.014),
            (0, 0.014),
        ],
        PEARL,
        "Cup",
        24,
    )
    b.disc((x, y, z + 0.069), 0.044, 0.005, "6d351d", 24, name="Tea")
    b.spin(
        (x, y, z + 0.075),
        [(0.048, 0), (0.052, 0), (0.052, 0.003), (0.048, 0.003), (0.048, 0)],
        BRASS,
        "Gold rim",
        24,
    )
    b.tube(
        [(x + 0.043 + 0.027 * sin(pi * k / 10), y, z + 0.049 + 0.021 * cos(pi * k / 10)) for k in range(11)],
        0.005,
        PEARL,
        "Handle",
        6,
    )


def table():
    b = Block("Salon", "Clef")
    x, y = 28.36, 5.089
    b.box((x, 5.759, Z + 0.012), (4.412, 2.461, 0.023), finish("cloth", "174747"), 0.009, "Bound carpet")
    b.label_face("runner", (x, 5.759, Z + 0.024), (0, 0, 1), 4.388, 2.438, rotate=-90, kind="Paved")
    b.barrier((x, y, Z + 0.23), (1.676, 0.742, 0.462))
    for s in (-1, 1):
        xx = x + s * 0.571
        for z, h, r, skin, r2 in [
            (0.044, 0.041, 0.294, JADE, 0.265),
            (0.081, 0.034, 0.212, BRASS, 0.192),
            (0.235, 0.286, 0.13, WALNUT, 0.08),
            (0.387, 0.04, 0.085, BRASS, 0.127),
            (0.399, 0.035, 0.175, EBONY, 0.19),
        ]:
            b.disc((xx, y, Z + z), r, h, skin, 24, r2=r2, name="Foot")
    b.box((x, y, Z + 0.432), (1.735, 0.861, 0.045), PATINA, 0.02, "Edge")
    b.dress(
        tabletop(
            lib.box((x, y, Z + 0.466), (1.748, 0.866, 0.032), "Blank", 0.014),
            0.052,
            [(x + 0.476, y + 0.135, 0.08), (x - 0.633, y - 0.256, 0.08)],
        ),
        PEARL,
        "Stone",
    )
    for i, (u, v, z, a) in enumerate(
        [(-0.439, 0.062, 0.494, -14), (-0.39, 0.074, 0.518, -3), (0.089, -0.157, 0.494, 15)]
    ):
        b.box((x + u, y + v, Z + z), (0.214, 0.321, 0.023), PAPER, 0.004, "Pages", rot=(0, 0, a))
        b.label_face("issue", (x + u, y + v, Z + z + 0.0123), (0, 0, 1), 0.215, 0.321, rotate=90 - a)
    drink(b, (x + 0.476, y + 0.135, Z + 0.483))
    drink(b, (x - 0.633, y - 0.256, Z + 0.483))
    b.save()
