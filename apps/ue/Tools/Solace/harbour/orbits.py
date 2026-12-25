"""A brass armillary in a compass rose, visible through the heart of the eastern viaduct."""

from math import cos, sin, pi, radians, degrees
from mathutils import Vector
from random import Random
from atelier import Block, finish, metal, tint
from street import fill
from tower import DOWN as Z
from crystal import RIB, CORN, STONE, PATINA, VERDE
from grove import cloud
from florist import Bouquet, ROSE, GOLD, LILAC, PEARL, BOX, MYRTLE

BELL = metal("f2bd58")
GILT = metal("f9dc8e")
BRONZE = metal("9d5630")
CENTRE = (106.77, -44.22, Z)
SLATE = finish("limestone", "2c6464")
CERAMIC = finish("tile", "26776a")
PLINTH = finish("limestone", "e8c28c")


def parallax():
    b = Block("Orrery")
    b.spin(
        (0, 0, 0),
        [
            (0, -0.08),
            (1.708, -0.08),
            (1.708, 0.161),
            (1.625, 0.217),
            (1.474, 0.217),
            (1.474, 0.347),
            (1.36, 0.397),
            (1.015, 0.397),
            (0.89, 0.467),
            (0.89, 0.527),
            (0.83, 0.527),
            (0.713, 1.12),
            (0.855, 1.14),
            (0.89, 1.236),
            (0, 1.236),
        ],
        PLINTH,
        "Stepped plinth",
        48,
    )
    for j in range(4):
        b.barrier((0, 0, 0.184), (3.288, 1.316, 0.409), (0, j * 45, 0))
        b.barrier((0, 0, 1.33), (1.646, 0.693, 1.874), (0, j * 45, 0))
    for r, z, h, skin in [
        (1.485, 0.274, 0.063, SLATE),
        (0.92, 0.472, 0.057, BRONZE),
        (0.83, 0.817, 0.493, SLATE),
        (0.864, 0.572, 0.045, BELL),
        (0.864, 1.054, 0.045, BELL),
        (0.878, 1.217, 0.053, BELL),
    ]:
        b.disc((0, 0, z), r, h, skin, 48, name="Collar")
    for j in range(16):
        t = 2 * pi * j / 16
        b.box(
            (0.818 * cos(t), 0.818 * sin(t), 0.813),
            (0.056, 0.093, 0.412),
            GILT,
            0.008,
            "Reed",
            (0, 0, degrees(t)),
            segs=1,
        )
    b.spin(
        (0, 0, 1.222),
        [
            (0, 0),
            (0.592, 0),
            (0.471, 0.092),
            (0.357, 0.147),
            (0.287, 0.238),
            (0.216, 0.326),
            (0.218, 0.544),
            (0.322, 0.597),
            (0.292, 0.714),
            (0, 0.762),
        ],
        PATINA,
        "Bronze pivot",
        32,
    )
    b.disc((0, 0, 1.756), 0.271, 0.114, BELL, 32, name="Neck")
    p = Vector((0, 0, 3.548))

    def band(n, radius, width, depth, skin, name, markers=0):
        n = Vector(n).normalized()
        ex = n.orthogonal().normalized()
        ey = n.cross(ex)
        verts, faces = [], []
        nseg = 72
        for i in range(nseg):
            v = ex * cos(i * pi / 36) + ey * sin(i * pi / 36)
            for u, h in [
                (radius - depth / 2, -1),
                (radius + depth / 2, -1),
                (radius + depth / 2, 1),
                (radius - depth / 2, 1),
            ]:
                verts.append(p + v * u + n * (h * width / 2))
            for k in range(4):
                a, b0 = 4 * i, 4 * ((i + 1) % nseg)
                l = (k + 1) % 4
                faces.append((a + k, b0 + k, b0 + l, a + l))
        b.mesh(verts, faces, skin, name, False)
        for i in range(markers):
            angle = 2 * pi * i / markers
            v = ex * cos(angle) + ey * sin(angle)
            h = 0.128 if i % 3 == 0 else 0.065
            b.rod(
                p + v * (radius + depth * 0.49),
                p + v * (radius + depth * 0.49 + h),
                0.024 if i % 3 == 0 else 0.013,
                GILT,
                "Degree",
                6,
            )
            if i % 6 == 0:
                b.ball(p + v * (radius + depth * 0.49 + h), (0.076,) * 3, BELL, "Marker")

    axis = Vector((-0.43, 0.09, 0.91)).normalized()
    band((0.21, 1, 0), 1.675, 0.125, 0.103, PATINA, "Azimuth", 36)
    band((1, -0.21, 0), 1.628, 0.106, 0.069, BRONZE, "Zenith")
    for h in [-0.121, 0.121]:
        p.z += h
        band((0, 0, 1), 1.641, 0.046, 0.044, BELL, "Horizon")
        p.z -= h
    band((0, 0, 1), 1.637, 0.198, 0.079, RIB, "Horizon", 48)
    b.rod(p - 1.78 * axis, p + 2.164 * axis, 0.067, BELL, "Polar staff", 12)
    for k in [-1, 1]:
        b.ball(p + axis * (1.897 * k), (0.128,) * 3, PATINA, "Pole", 16, 8)
    b.rod(p + axis * 2.127, p + axis * 2.697, 0.032, BELL, "Polar star")
    b.ball(p + axis * 2.485, (0.189,) * 3, GILT, "Star", 16, 10)
    e = axis.cross(Vector((0, 1, 0))).normalized()
    f = axis.cross(e)
    for r, plane in [(1.469, axis), (1.432, e), (1.41, f), (1.374, (0.453, -0.127, 1))]:
        band(plane, r, 0.083, 0.06, BELL, "Ecliptic")
    b.ball(p, (0.65,) * 3, CERAMIC, "Orb", 32, 20)
    for theta in [0, pi / 4, pi / 2, 3 * pi / 4]:
        band(e * cos(theta) + f * sin(theta), 0.658, 0.033, 0.034, BELL, "Longitude")
    for theta in [-0.632, 0, 0.632]:
        p += axis * (0.649 * sin(theta))
        band(axis, 0.664 * cos(theta), 0.032, 0.031, GILT, "Latitude")
        p -= axis * (0.649 * sin(theta))
    b.save(poses=[CENTRE], shadow=True)


def court():
    b = Block("Equinox", "Piazza")

    # Tie into the existing rose walk at its western tip.
    def pad(x, y, a, d):
        fill(
            b,
            x - a * 0.5,
            y - d * 0.5,
            x + a * 0.5,
            y + d * 0.5,
            0,
            finish("quay", "d3bb9c", "Paved"),
            "Forecourt",
            3,
        )
        b.barrier((x, y, -0.139), (a, d, 0.278))

    pad(0, 0, 11.436, 11.684)
    pad(0, 7.416, 3.65, 3.148)
    pad(0, -7.567, 3.65, 3.45)
    pad(7.3095, 0, 3.183, 3.686)
    # Ring inlays sit flush in the white granite.
    for r, w, c in [(1.772, 0.073, BRONZE), (1.893, 0.051, BELL), (3.729, 0.08, PATINA), (3.804, 0.022, BRONZE)]:
        b.spin((0, 0, 0.005), [(r + w, 0), (r, 0)], c, "Band", 96)
    for i in range(32):
        a = pi * i / 16
        v = Vector((cos(a), sin(a), 0))
        t = Vector((-sin(a), cos(a), 0))
        l = 3.62 if not i % 4 else 3.067 if i % 2 == 0 else 2.632
        w = 0.148 if i % 4 == 0 else 0.109
        p = Vector((0, 0, 0.008))
        root, tip = p + v * 2.024, p + v * l
        for side, colour in [(1, PATINA), (-1, BRONZE)]:
            b.shape([root, tip, root + v * 0.187 + t * w * side], (0, 0, -0.022), colour, "Wind")
        b.disc(p + 3.937 * v, 0.102 if i % 8 == 0 else 0.063, 0.009, GILT, 10, name="Gilt point")
    b.save(poses=[CENTRE], ambient=False)


def parterre():
    b = Block("Parterre")
    rng = Random(1870)
    garden = Bouquet(rng)

    def pos(a, r, z):
        return r * cos(a), r * sin(a), z

    def stroke(r0, r1, z0, z1, c, name):
        for j in range(10):
            a0 = pi / 12 + j * pi / 30 + 0.002
            a1 = a0 + pi / 30 - 0.004
            b.shape(
                [pos(a0, r0, z0), pos(a0, r1, z0), pos(a1, r1, z0), pos(a1, r0, z0)],
                (0, 0, z1 - z0),
                c,
                name,
                0.007,
            )

    stroke(4.278, 5.587, -0.087, 0.332, STONE, "Drum")
    for r in (4.298, 5.562):
        stroke(r - 0.105, r + 0.105, 0.321, 0.424, CORN, "Coping")
    stroke(4.36, 5.495, 0.311, 0.379, finish("render", "725237"), "Compost")
    for i in range(5):
        a = pi / 12 + (i + 0.5) * pi / 15
        b.barrier(pos(a, 4.95, 0.182), (1.421, 1.051, 0.48), (0, degrees(a), 0))
        cloud(b, rng, pos(a, 4.954, 0.496), (0.65, 0.638, 0.437), [Vector(tint(s)) for s in BOX], 2, 3)
    for i in range(31):
        a = pi / 12 + (i + 0.71) * pi / 93
        r = 4.922 + 0.348 * sin(i * 2.399)
        garden.plant(
            pos(a, r, 0.397), rng.uniform(0.404, 0.674), [GOLD, PEARL, ROSE, ROSE, LILAC][i % 5], 0.141, 0.083, 3, 6
        )
    garden.send(b, "Bells")
    b.save(poses=[(*CENTRE, k * 90, 1) for k in range(4)])


def cypress():
    b = Block("Cypress")
    rng = Random(1212)
    jade = [Vector(tint(c)) for c in MYRTLE]
    b.disc((0, 0, 1.332), 0.168, 2.767, finish("oak", "654131"), 10, name="Trunk", r2=0.069)
    b.barrier((0, 0, 0.98), (0.767, 0.767, 2.061))
    for j in range(6):
        x = 0.072 * cos(4 * j)
        y = 0.074 * sin(4 * j)
        r = 0.749 - 0.094 * j
        cloud(b, rng, (x, y, 1.27 + j * 0.683), (r, r, 0.981), jade, 2, 6)
    b.save(
        poses=[
            (x, y, Z - 0.016, j * 29, 1 + 0.086 * cos(j * 4.31))
            for j, (x, y) in enumerate(
                [
                    (101.04, -37.32),
                    (112.91, -37.32),
                    (101.018, -50.95),
                    (113.882, -46.876),
                    (114.019, -39.999),
                    (126.994, -40.037),
                    (133.019, -38.4),
                    (133.119, -47.777),
                    (113.427, -66.501),
                    (127.55, -66.46),
                    (101.213, -63.842),
                    (101.213, -71.213),
                    (131.796, -65.966),
                    (132.208, -71.502),
                    (139.808, -73.74),
                    (147.608, -74.307),
                ]
            )
        ]
    )
