"""Sun umbrellas, sagging canvas chairs and a beach picnic. All feet meet the measured strand."""

from math import pi, sin, cos
from mathutils import Vector
from atelier import Block, finish, metal
from tower import DOWN as Z
from cove import level, NAVY, TURQUOISE, SAIL, GRADE
from pier import BELL, HONEY, MAPLE, TIMBER
import lib

CORAL = "ee5745"
SEA = "168fa1"
BUTTER = "ffbd45"
CREAM = "fff5dc"
PAINT = metal("e9d7b7")
CANE = finish("oak", "c08647")
RIM = finish("cloth", "ffefcb")
CALICO = finish("cloth", "f6e1bd")
PLACES = [
    [(58.96, 70.27), (78.89, 62.37), (86.94, 70.76)],
    [(65.942, 68.056), (81.491, 69.923), (86.712, 61.661)],
    [(78.076, 72.917), (65.554, 61.836)],
]


def umbrellas(k):
    b = Block(["Papaya", "LagoonBlue", "Pineapple"][k])
    accent = finish("cloth", [CORAL, SEA, BUTTER][k])
    b.disc((0, 0, 1.371), 0.034, 2.923, MAPLE, 10, name="Mast")
    b.disc((0, 0, 1.871), 0.074, 0.161, BELL, 10, name="Runner")
    b.disc((0, 0, 2.719), 0.066, 0.124, TIMBER, 10, name="Hub")
    b.ball((0, 0, 2.836), 0.097, accent, "Cap", 12, 8)
    b.barrier((0, 0, 1.073), (0.082, 0.082, 2.211))
    for i in range(12):
        cloth = accent if i % 2 else RIM

        def p(u, v):
            t = pi * (i + u) / 6
            wave = sin(u * pi)
            radius = 0.024 + v * 1.548 - 0.047 * wave * v
            z = 2.753 - 0.535 * v**1.24 + 0.042 * wave * v - 0.075 * sin(pi * v)
            return Vector((cos(t) * radius, sin(t) * radius, z))

        verts = [p(u / 4, v / 4) for v in range(5) for u in range(5)]
        faces = [(j, j + 5, j + 6, j + 1) for j in range(20) if j % 5 != 4]
        b.mesh(verts, faces, cloth, "Panel")
        b.mesh([v - Vector((0, 0, 0.011)) for v in verts], [tuple(reversed(f)) for f in faces], cloth, "Liner")
        for j in range(4):
            v = p(j / 4, 1)
            w = p((j + 1) / 4, 1)
            d = lambda u: Vector((0, 0, 0.127 + 0.12 * sin(u * pi)))
            b.mesh([v, w, w - d((j + 1) / 4), v - d(j / 4)], [(0, 3, 2, 1), (0, 1, 2, 3)], cloth, "Skirt")
        b.tube([p(0, j / 4) - Vector((0, 0, 0.012)) for j in range(5)], 0.014, PAINT, "Rib", 5)
        b.rod((0, 0, 1.864), p(0, 0.603), 0.016, PAINT, "Spoke", 6)
    b.save(poses=[(x, y, Z + level(y)) for x, y in PLACES[k]])


def chair():
    b = Block("Lounger")
    for s in [-1, 1]:
        x = 0.336 * s
        for y0, y1, z1 in [(-0.677, 0.469, 0.521), (0.536, -0.559, 1.016)]:
            x0 = x + (0.018 if y0 < 0 else -0.018) * s
            b.rod((x0, y0, -GRADE * y0 - 0.036), (x0, y1, z1), 0.042, MAPLE, "Brace", 8)
            b.box((x0, y0, -GRADE * y0 + 0.016), (0.109, 0.141, 0.066), TIMBER, 0.012, "Shoe", segs=1)
        b.rod((x, 0.254, 0.615), (x, -0.408, 0.697), 0.036, CANE, "Rest", 8)
        b.rod((x, 0.227, 0.256), (x, 0.239, 0.618), 0.026, TIMBER, "Rest", 8)
        b.disc((x, -0.01, 0.348), 0.047, 0.156, BELL, 10, (0, 90, 0), "Pin")
    for y, z in [(-0.559, 1.016), (0.469, 0.521), (-0.526, 0.124)]:
        b.rod((-0.379, y, z), (0.379, y, z), 0.038, CANE, "Stretcher", 8)
    for i in range(11):

        def membrane(u, v):
            x = ((u + i) / 11 - 0.5) * 0.57
            y = -0.559 + 1.028 * v
            z = 1.046 - 0.499 * v - 0.421 * sin(v * pi) ** 1.099 - 0.081 * cos(x * pi / 0.579) * sin(pi * v)
            return x, y, z

        cloth = CALICO if i % 2 else finish("cloth", "287184")
        b.dress(lib.surface(membrane, 2, 10, "Blank", True), cloth, "Sling")
        b.dress(
            lib.surface(lambda u, v: Vector(membrane(1 - u, v)) - Vector((0, 0, 0.009)), 2, 10, "Blank", True),
            cloth,
            "Lining",
        )
    b.box((0, -0.486, 0.955), (0.538, 0.136, 0.166), CALICO, 0.059, "Bolster", (33, 0, 0))
    b.barrier((0, -0.211, 0.386), (0.731, 0.782, 0.767))
    b.barrier((0, 0.346, 0.197), (0.683, 0.469, 0.393))
    b.save(
        poses=[
            (x + s * 0.791, y + 0.238, Z + level(y + 0.238), s * 6, 1)
            for group in PLACES
            for x, y in group
            for s in (-1, 1)
        ]
    )


def outing():
    b = Block("Picnic")
    # A hemmed cotton throw follows the grade in world Y.
    for i in range(19):

        def cloth(u, v):
            x = ((i + u) / 19 - 0.5) * 1.553
            y = (v - 0.5) * 2.209
            z = 0.016 - y * GRADE + 0.012 * cos(x * 44 + y * 4) * cos(y * 10)
            return x, y, z

        fabric = finish("cloth", "e17551") if i % 3 else CALICO
        b.dress(lib.surface(cloth, 2, 8, "Blank", True), fabric, "Throw")
    for s in (-1, 1):
        for j in range(33):
            x = (j - 16) * 0.046
            y = 1.106 * s
            b.rod(
                (x, y, 0.019 - y * GRADE),
                (x + 0.011, y + 0.094 * s, 0.012 - (y + 0.094 * s) * GRADE),
                0.008,
                CREAM,
                "Fringe",
                4,
            )
    # Willow basket weave and flap.
    x, y = 0.245, -0.433
    b.box((x, y, 0.226), (0.641, 0.49, 0.321), CANE, 0.049, "Hamper")
    for j in range(9):
        b.box((x, y, 0.089 + 0.034 * j), (0.657, 0.504, 0.022), HONEY, 0.014, "Wicker", segs=1)
    for s in (-1, 1):
        for j in range(10):
            b.box((x + 0.063 * (j - 4.5), y + 0.244 * s, 0.236), (0.029, 0.018, 0.321), MAPLE, name="Withe")
        b.box((x, y + 0.121 * s, 0.421), (0.688, 0.238, 0.058), MAPLE, 0.021, "Lid")
        b.box((x + s * 0.194, y, 0.231), (0.061, 0.533, 0.329), TIMBER, 0.014, "Strap")
        b.box((x + s * 0.194, y + 0.27, 0.284), (0.071, 0.036, 0.087), BELL, 0.008, "Clasp")
    b.tube(
        [(x + 0.223 * cos(i * pi / 14), y, 0.383 + 0.346 * sin(i * pi / 14)) for i in range(15)],
        0.028,
        CANE,
        "Bail",
        7,
    )
    for a in range(2):
        u, v = -0.391 + a * 0.268, 0.119 + a * 0.069
        h = 0.02 - v * GRADE
        b.disc((u, v, h + 0.115), 0.079, 0.236, TURQUOISE if a else CORAL, 20, name="Cup", r2=0.097)
        b.disc((u, v, h + 0.236), 0.103, 0.021, CREAM, 20, name="Lid")
        b.rod((u, v, h + 0.23), (u + 0.038, v + 0.043, h + 0.451), 0.011, CREAM, "Straw", 8)
    b.disc((0.225, 0.549, 0.031), 0.221, 0.027, RIM, 24, name="Plate")
    for i in range(3):
        b.ball((0.224 + 0.098 * cos(i * 2.094), 0.549 + 0.098 * sin(i * 2.094), 0.109), 0.081, BUTTER, "Mandarin")
    b.barrier((x, y, 0.237), (0.679, 0.557, 0.374))
    b.save(poses=[(x, y, Z + level(y)) for x, y in [(65.778, 73.69), (83.941, 64.587)]])


def orange():
    umbrellas(0)


def blue():
    umbrellas(1)


def yellow():
    umbrellas(2)
