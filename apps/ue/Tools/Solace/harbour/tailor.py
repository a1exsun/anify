"""South Wind's dressmaker. Cut, rolled cloth and an iron handwheel sewing machine."""

from math import sin, cos, pi
from random import Random
from atelier import Block, finish, metal, glow, CREAM, WHITE
from mews import address, WALNUT, TOFFEE, BLACK, SAGE, WARM
from tower import BRASS, LAMP, STEEL, SABLE

GILT = metal("d3a456")
COTTON = finish("cloth", "f7e9c4")
SLATE = finish("cloth", "1b353a")
HEM = "e8c277"
COLORS = [
    "54867a",
    "dcb04b",
    "d46045",
    "bdca9c",
    "479fc2",
    "e8c379",
    "283552",
    "bbdac4",
    "de8161",
    "b13142",
    "595a92",
    "e1e496",
]


def cut(b, origin, along, profile, material, name, pleats=0, n=20):
    """Loft from hem to collar. Each pin gives (height, width/2, depth/2, horizontal centre)."""
    vertices = []
    faces = []
    for i, (z, w, d, mid) in enumerate(profile):
        for k in range(n):
            a = 2 * pi * k / n
            wave = pleats * sin(a * 8 + 0.47 * z) + pleats * 0.32 * cos(a * 4 - 0.81 * z)
            u = mid + w * cos(a) * (1 + wave)
            v = d * sin(a) * (1 + wave)
            x, y = (u, v) if not along else (v, -u)
            vertices.append((origin[0] + x, origin[1] + y, origin[2] + z + 0.025 * wave))
            if i:
                l = n * i + k
                r = n * i + (k + 1) % n
                faces.append((l - n, r - n, r, l))
    faces.extend([tuple(reversed(range(n))), tuple(range(len(vertices) - n, len(vertices)))])
    b.mesh(vertices, faces, material, name, smooth=True)


def garment(b, p, i):
    c = finish("cloth", COLORS[i % 12])
    x, y, z = p
    d = 0.48 + 0.138 * (i % 3)
    cut(
        b,
        p,
        False,
        [
            (-d, 0.243, 0.071, 0),
            (-d + 0.044, 0.236, 0.07, 0),
            (-0.21, 0.184, 0.073, 0),
            (0.007, 0.21, 0.068, 0),
            (0.108, 0.209, 0.052, 0),
            (0.191, 0.101, 0.049, 0),
            (0.219, 0.066, 0.046, 0),
        ],
        c,
        "Coat",
        0.057,
        12,
    )
    for s in (-1, 1):
        cut(
            b,
            p,
            False,
            [
                (-0.498, 0.051, 0.059, s * 0.282),
                (-0.411, 0.054, 0.054, s * 0.273),
                (-0.238, 0.066, 0.071, s * 0.242),
                (0.071, 0.071, 0.073, s * 0.189),
                (0.127, 0.044, 0.045, s * 0.172),
            ],
            c,
            "Sleeve",
            0,
            8,
        )
        b.rod((x + s * 0.211, y, z + 0.099), (x, y, z + 0.209), 0.015, TOFFEE, "Yoke", 6)
    b.tube(
        [
            (x, y, z + 0.183),
            (x, y, z + 0.258),
            (x + 0.04, y, z + 0.294),
            (x + 0.031, y, z + 0.338),
            (x - 0.016, y, z + 0.352),
            (x - 0.046, y, z + 0.324),
        ],
        0.006,
        BRASS,
        "Hook",
        5,
    )


def models(b, x, y, k):
    p = x, y, 1.38
    b.disc((x, y, 0.044), 0.268, 0.065, WALNUT, 18, name="Foot")
    b.disc((x, y, 0.612), 0.031, 1.118, GILT, 10, name="Stem")
    cut(
        b,
        p,
        False,
        [
            (-0.397, 0.172, 0.103, 0),
            (-0.231, 0.155, 0.094, 0),
            (-0.087, 0.11, 0.077, 0),
            (0.082, 0.133, 0.09, 0),
            (0.153, 0.17, 0.078, 0),
            (0.189, 0.183, 0.081, 0),
            (0.249, 0.071, 0.074, 0),
            (0.327, 0.065, 0.073, 0),
        ],
        COTTON,
        "Form",
    )
    b.disc((x, y, 1.722), 0.08, 0.044, WALNUT, 20, name="Cap")
    b.ball((x, y, 1.774), (0.04, 0.04, 0.052), GILT, "Knob")
    skin = finish("cloth", COLORS[k])
    cut(
        b,
        p,
        False,
        [
            (-0.991, 0.379, 0.298, 0),
            (-0.948, 0.374, 0.287, 0),
            (-0.685, 0.279, 0.219, 0),
            (-0.353, 0.218, 0.164, 0),
            (-0.26, 0.211, 0.154, 0),
            (-0.098, 0.148, 0.113, 0),
            (0.008, 0.158, 0.117, 0),
            (0.094, 0.185, 0.126, 0),
            (0.168, 0.232, 0.109, 0),
            (0.183, 0.226, 0.102, 0),
        ],
        skin,
        "Skirt",
        0.061,
        32,
    )
    cut(
        b,
        p,
        False,
        [(-0.136, 0.167, 0.128, 0), (-0.098, 0.162, 0.127, 0), (-0.079, 0.159, 0.126, 0)],
        SLATE,
        "Belt",
        0,
        24,
    )
    b.box((x, y + 0.13, 1.273), (0.069, 0.012, 0.053), GILT, 0.004, "Buckle")
    for s in (-1, 1):
        b.shape(
            [(x, y + 0.129, 1.422), (x + 0.127 * s, y + 0.092, 1.526), (x + 0.065 * s, y + 0.082, 1.609)],
            (0, 0.008, 0.004),
            COTTON,
            "Collar",
        )
        cut(
            b,
            p,
            False,
            [
                (-0.254, 0.073, 0.073, 0.244 * s),
                (-0.102, 0.082, 0.097, 0.232 * s),
                (0.11, 0.074, 0.104, 0.201 * s),
                (0.181, 0.053, 0.067, 0.167 * s),
            ],
            skin,
            "Sleeve",
            0.025,
            14,
        )
        b.disc((x + s * 0.245, y, 1.148), 0.08, 0.036, COTTON, 14, name="Cuff")
    for z in (1.354, 1.382, 1.41):
        b.disc((x, y + 0.128, z), 0.009, 0.012, GILT, 9, (90, 0, 0), "Button")
    b.barrier((x, y, 0.892), (0.591, 0.532, 1.758))


def workroom():
    b = Block("SouthWind", "Racks")
    b.wall((0, -5.731, 1.593), (4.918, 0.794, 3.167), WALNUT, name="Case")
    for i in range(6):
        x = (i - 2.5) * 0.779
        for j in range(3):
            z = 0.613 + 0.744 * j
            b.box((x, -5.327, z), (0.73, 0.037, 0.68), SABLE, name="Cubby")
            for k in range(4):
                dx = (k % 2) * 0.331 - 0.1655
                dz = (k // 2) * 0.316 - 0.158
                c = finish("cloth", COLORS[(i * 4 + j + k) % 12])
                b.disc((x + dx, -5.172, z + dz), 0.149, 0.324, c, 14, (90, 0, 0), "Bolt")
                b.disc((x + dx, -5.003, z + dz), 0.061, 0.022, TOFFEE, 12, (90, 0, 0), "Roll")
                b.disc((x + dx, -4.986, z + dz), 0.039, 0.016, BLACK, 12, (90, 0, 0), "Core")
    b.label_face("seams", (0, -5.329, 2.846), (0, 1, 0), 2.728, 0.676, kind="Glow")
    for s in [-1, 1]:
        x = 2.061 * s
        y = -2.59
        b.wall((x, y, 0.218), (0.775, 2.679, 0.414), WALNUT, 0.027, "Base")
        b.box((x, y, 2.236), (0.765, 2.679, 0.118), TOFFEE, 0.024, "Crown")
        for dy in [-1.276, 1.276]:
            b.box((x, y + dy, 1.328), (0.786, 0.109, 1.886), WALNUT, 0.012, "End")
        b.rod((x, y - 1.266, 1.918), (x, y + 1.266, 1.918), 0.023, GILT)
        b.barrier((x, y, 1.103), (0.766, 2.715, 2.174))
        for i in range(11):
            garment(b, (x, y - 1.083 + 0.2166 * i, 1.593), i + 4 * s)
        models(b, 1.839 * s, -0.689, 2 if s < 0 else 0)
    b.save(poses=[address(1)])


def machine():
    b = Block("Treadle", "Racks")
    y = -3.648
    z = 0.928
    b.wall((0, y, z - 0.058), (2.286, 0.86, 0.116), TOFFEE, 0.018, "Table")
    for x in [-0.953, 0.953]:
        b.box((x, y, 0.436), (0.115, 0.773, 0.853), WALNUT, name="Trestle")
        b.barrier((x, y, 0.436), (0.115, 0.773, 0.853))
    b.label_face("tape", (0, y + 0.435, z - 0.058), (0, 1, 0), 1.002, 0.083)
    b.box((0, y, z + 0.034), (0.796, 0.435, 0.068), SLATE, 0.019, "Bed")
    b.box((0, y, z + 0.076), (0.754, 0.389, 0.019), GILT, 0.009, "Inlay")
    b.box((0, y, z + 0.085), (0.734, 0.369, 0.012), BLACK, 0.006, "Plate")
    b.box((0.204, y, z + 0.277), (0.158, 0.201, 0.398), BLACK, 0.051, "Post")
    b.box((-0.011, y, z + 0.437), (0.561, 0.149, 0.124), BLACK, 0.047, "Arm")
    b.box((-0.245, y, z + 0.364), (0.112, 0.142, 0.252), BLACK, 0.028, "Head")
    b.disc((-0.247, y, z + 0.164), 0.012, 0.157, STEEL, 8, name="Needle")
    b.box((-0.257, y, z + 0.103), (0.047, 0.043, 0.021), GILT, name="Foot")
    b.rod((0.266, y, z + 0.426), (0.367, y, z + 0.426), 0.029, BRASS)
    b.tube(
        [(0.34, y + 0.125 * cos(t * pi / 12), z + 0.426 + 0.125 * sin(t * pi / 12)) for t in range(24)],
        0.015,
        BLACK,
        "Hand wheel",
        8,
        True,
    )
    for j in range(6):
        a = j * pi / 3
        b.rod((0.34, y, z + 0.426), (0.34, y + 0.125 * cos(a), z + 0.426 + 0.125 * sin(a)), 0.008, GILT, "Spoke", 6)
    b.disc((0.172, y, z + 0.554), 0.026, 0.116, BRASS, 10, name="Axle")
    for j in range(7):
        X, Y, Z = (0.172, y, z + 0.504) if j == 0 else (0.49 + 0.138 * ((j - 1) % 3), y + 0.156 * ((j - 1) // 3), z)
        b.disc((X, Y, Z + 0.049), 0.041, 0.094, finish("cloth", COLORS[(j + 2) % 12]), 14, name="Thread")
        for h in [0.007, 0.094]:
            b.disc((X, Y, Z + h), 0.05, 0.013, WALNUT, 14, name="Reel")
    for j in range(4):
        b.box(
            (-0.741, y, z + 0.028 + j * 0.056),
            (0.527, 0.489, 0.057),
            finish("cloth", COLORS[j]),
            0.018,
            "Cut cloth",
            rot=(0, 0, 4 * j - 6),
        )
    for s in [-1, 1]:
        b.rod((0.193 * s, y + 0.349, z + 0.011), (-0.116 * s, y + 0.237, z + 0.011), 0.009, STEEL, "Blade", 6)
        b.tube(
            [
                (0.198 * s + 0.03 * cos(t * pi / 6), y + 0.354 + 0.031 * sin(t * pi / 6), z + 0.011)
                for t in range(12)
            ],
            0.007,
            GILT,
            "Ring",
            6,
            True,
        )
    b.disc((0, -4.581, 0.261), 0.116, 0.498, WALNUT, 14, name="Stem")
    b.disc((0, -4.581, 0.52), 0.274, 0.109, SLATE, 20, bevel=0.021, name="Seat")
    b.barrier((0, -4.581, 0.271), (0.449, 0.449, 0.54))
    b.lamp((0, -3.734, 2.013), 53, 3)
    b.save(poses=[address(1)])
