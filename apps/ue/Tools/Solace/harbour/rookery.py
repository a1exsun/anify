"""Small colony on a reed bed. Folded wingtips, recurved necks and tapering bills."""

from math import sin, cos, pi, degrees
from mathutils import Vector
from random import Random
from atelier import Block, finish, metal
from egret import X, FLOOR, BASE, VEIN, ROCK
from molen import BLACK, BRASS, DARK
from florist import Bouquet, dye, SAGE, MYRTLE, BOX
from grove import cloud, avenue
from swift import IVORY, SLIP
import lib

BILL = "eca336"
NECTAR = "eeae3f"
BONE = "fff9e6"
WING = "e4e9eb"
LEG = "413530"
BIRDS = [(X - 9.28, 12.48, FLOOR), (X - 9.28, -12.48, FLOOR, 180, 1)]


def bird(b, p, yaw, scale, down=False):
    c, s = cos(yaw), sin(yaw)

    def P(x, y, z):
        return Vector(p) + Vector((x * c - y * s, x * s + y * c, z)) * scale

    def ball(x, y, z, axes, m, name):
        o = b.ball(P(x, y, z), tuple(i * scale for i in axes), m, name)
        centre = P(x, y, z)
        for v in o.data.vertices:
            dx, dy, dz = v.co - centre
            v.co = centre + Vector((c * dx - s * dy, s * dx + c * dy, dz))

    for i in (-1, 1):
        for m, n in [
            ((-0.1, 0.082 * i, 0), (0.015, 0.085 * i, 0.167)),
            ((0.015, 0.085 * i, 0.167), (-0.026, 0.061 * i, 0.504)),
        ]:
            b.rod(P(*m), P(*n), 0.012 * scale, LEG, "Shin", 7)
        b.ball(P(0.015, 0.085 * i, 0.167), 0.018 * scale, LEG, "Tarsal", 8, 5)
        for j in (-1, 0, 1):
            b.rod(
                P(-0.1, 0.082 * i, 0.02),
                P(0.063 - j * j * 0.047, 0.082 * i + j * 0.08, 0.006),
                0.01 * scale,
                BILL,
                "Foot",
                6,
            )
    ball(0, 0, 0.513, (0.285, 0.133, 0.141), BONE, "Body")
    for side in (-1, 1):
        ball(-0.044, side * 0.083, 0.529, (0.268, 0.059, 0.119), WING, "Wing")
        for i in range(5):
            tip = P(-0.361 - 0.012 * i, 0.026 * side, 0.448 + i * 0.035)
            start = P(0.088, side * 0.144, 0.478 + i * 0.026)
            b.rod(start, tip, (0.021 - 0.001 * i) * scale, BONE, "Pinion", 6)
    pts = (
        [
            (0.132, 0.536, 0.111),
            (0.213, 0.534, 0.091),
            (0.326, 0.556, 0.077),
            (0.439, 0.552, 0.069),
            (0.536, 0.495, 0.061),
            (0.628, 0.35, 0.048),
            (0.678, 0.316, 0.049),
        ]
        if down
        else [
            (0.117, 0.526, 0.116),
            (0.182, 0.585, 0.098),
            (0.207, 0.641, 0.081),
            (0.183, 0.704, 0.064),
            (0.075, 0.792, 0.056),
            (0.056, 0.856, 0.05),
            (0.066, 0.927, 0.046),
            (0.103, 0.978, 0.046),
            (0.177, 0.987, 0.05),
        ]
    )
    verts = []
    faces = []
    for i, (x, z, r) in enumerate(pts):
        prev = pts[max(0, i - 1)]
        nxt = pts[min(len(pts) - 1, i + 1)]
        v = Vector((nxt[1] - prev[1], 0, prev[0] - nxt[0])).normalized()
        for j in range(10):
            a = j * pi / 5
            verts.append(P(x + r * v.x * cos(a), r * sin(a), z + r * v.z * cos(a)))
            k = 10 * i + j
            n = 10 * i + (j + 1) % 10
            if i:
                faces.append((k - 10, n - 10, n, k))
    b.mesh(verts, faces, BONE, "Neck", True)
    x, z, _ = pts[-1]
    ball(x + 0.023, 0, z, (0.105, 0.071, 0.078), BONE, "Head")
    for d in (-1, 1):
        ball(x + 0.069, d * 0.054, z + 0.016, (0.023, 0.011, 0.024), NECTAR, "Eye")
        ball(x + 0.073, d * 0.063, z + 0.017, (0.012, 0.007, 0.013), "1a2020", "Iris")
        b.rod(P(x - 0.011, 0, z + 0.055), P(x - 0.193, d * 0.051, z - 0.006), 0.008 * scale, BONE, "Crest", 6)
    b.shape(
        [
            P(x + 0.086, -0.021, z + 0.017),
            P(x + 0.086, -0.021, z - 0.033),
            P(x + 0.342, -0.021, z - (0.245 if down else 0.042)),
        ],
        (-s * 0.042 * scale, c * 0.042 * scale, 0),
        BILL,
        "Bill",
    )


def flats():
    b = Block("Rookery")
    rng = Random(879)
    for i, (x, y, t, r, d) in enumerate(
        [
            (0.245, 1.118, 0.24, 1.33, False),
            (1.27, -0.543, 0.421, 1.148, True),
            (-1.492, 0.32, -0.637, 1.307, False),
        ]
    ):
        b.disc((x, y, 0.316), 0.71, 0.226, ROCK, 8, (0, 0, 22), "Shoal", 0.045, 0.498)
        bird(b, (x, y, 0.428), t, r, d)
    b.disc((0, 0, 0.144), 3.57, 0.288, DARK, 48, name="Pool")
    b.disc((0, 0, 0.308), 3.57, 0.06, finish("plain", "498e97", "Tide"), 48, name="Tide")
    b.barrier((0, 0, 0.453), (5.356, 5.356, 1))
    fg = Bouquet(rng)
    for j in range(32):
        a = pi * j / 16
        u = Vector((cos(a), sin(a), 0))
        v = Vector((-sin(a), cos(a), 0))

        def P(r, z):
            return u * r + Vector((0, 0, z))

        b.box(P(3.609, 0.23), (0.414, 0.705, 0.468), VEIN, 0.021, "Rim", rot=(0, 0, degrees(a)), segs=1)
        b.barrier(tuple(P(3.549, 0.39)), (0.513, 0.789, 1.082), (0, degrees(a), 0))
        if j % 4 == 1 or 8 < j < 24:
            for i in range(5):
                a0 = P(rng.uniform(2.52, 3.379), 0.321) + v * rng.uniform(-0.347, 0.347)
                fg.tufts(a0, rng.uniform(0.232, 0.682), 6)
                if i % 2:
                    continue
                top = a0 + Vector((rng.uniform(-0.13, 0.13), 0.061, rng.uniform(0.547, 0.975)))
                fg.stems(a0, top, 0.019, dye(SAGE))
                b.rod(top, top + Vector((0, 0, 0.163)), 0.036, "945730", "Cattail", 6)
    fg.send(b, "Reeds")
    b.save(poses=BIRDS)


def alder():
    avenue(
        "Alder",
        77,
        MYRTLE,
        [
            (X + x, y, FLOOR, a, r)
            for x, y, a, r in (
                (-17.6, -8.51, -67, 1.32),
                (-16.59, -13.41, 8, 0.939),
                (-2.37, -17.31, 43, 1),
                (-13.293, 15.955, 133, 0.9),
                (-18.315, 9.287, 161, 1.1),
                (4.31, 17.27, 96, 0.99),
                (11.9, -16.7, 81, 1.103),
                (11.647, 16.599, -75, 0.925),
            )
        ],
    )
