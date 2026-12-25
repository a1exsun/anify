"""The great shell in Sail Park. Actual jets, hammered-metal sails and a tidal mosaic."""

from math import sin, cos, pi, sqrt, atan2, degrees, tan
from random import Random
from mathutils import Vector
from atelier import Block, metal, finish, glow, TEAL, CREAM, WHITE, GOLD, BRONZE, INK
from tower import DOWN as Z, JADE, PEARL, BRASS, STEEL, OCHRE
from street import fill, patch, GRANITE, PAVER, BRICK, TILE, CENTRE
import lib

X, Y = 71.5, CENTRE
OXIDE = finish("limestone", "427a78")
PATINA = metal("77c3b6")
IVORY = finish("render", "fff4da")
LIDO = finish("tile", "418189")


def polar(x, y, z, r, t):
    return x + r * cos(t), y + r * sin(t), z


def annulus(b, x, y, z, r0, r1, skin, name, n=80, warp=0):
    for i in range(n):
        a, c = 2 * pi * i / n, 2 * pi * (i + 1) / n
        corners = [polar(x, y, z, r, u) for r, u in ((r0, a), (r1, a + warp), (r1, c + warp), (r0, c))]
        b.dress(lib.quad(corners, "Blank"), skin, name, True)


def avenues():
    b = Block("Causeway", "Piazza")
    # Approach along the axis of the entrance, a narrower path to the two side streets.
    for x0, x1 in ((56.82, 66.21), (76.79, 105.91)):
        fill(b, x0, Y - 2.69, x1, Y + 2.69, Z, PAVER, "Promenade", 5.38)
        for s in (-1, 1):
            for d, w, stone in ((2.87, 0.36, TILE), (3.13, 0.16, GRANITE)):
                fill(b, x0, Y + s * d - w / 2, x1, Y + s * d + w / 2, Z, stone, "Shoulder", 2.85)
    for y0, y1 in ((-19.23, Y - 5.91), (Y + 5.91, 18.77)):
        fill(b, X - 1.82, y0, X + 1.82, y1, Z, PAVER, "Walk", 4.31)
        for s in (-1, 1):
            for d, w, stone in ((2.01, 0.38, TILE), (2.27, 0.14, GRANITE)):
                fill(b, X + s * d - w / 2, y0, X + s * d + w / 2, y1, Z, stone, "Margin", 2.44)
    # Bench aprons set back from the circular mosaic and joined at the path edge.
    for s in (-1, 1):
        for x in (64.09, 78.91):
            b.box((x, Y + s * 3.819, Z - 0.039), (2.482, 1.218, 0.078), GRANITE, 0.009, "Bench apron", segs=1)
            b.box((x, Y + s * 4.465, Z - 0.031), (2.615, 0.083, 0.087), BRICK, 0.01, "Edge", segs=1)
        b.box((X + s * 2.91, Y + s * 10.89, Z - 0.039), (1.14, 2.52, 0.078), GRANITE, 0.009, "Bench apron", segs=1)
    # Circular plaza ties into all four strips. Keep seams off the pool collision.
    b.disc((X, Y, Z - 0.016), 7.183, 0.041, GRANITE, 96, name="Plaza base")
    for i, (lo, hi, skin, segs) in enumerate(
        (
            (3.78, 4.14, TILE, 64),
            (4.14, 4.46, BRICK, 64),
            (4.46, 4.55, GRANITE, 64),
            (4.55, 5.6, PAVER, 48),
            (5.6, 6.58, PAVER, 48),
            (6.58, 6.84, BRICK, 72),
            (6.84, 7.0, TILE, 72),
            (7.0, 7.128, GRANITE, 72),
        )
    ):
        annulus(b, X, Y, Z + 0.011, lo, hi, skin, "Sunburst", segs, (-1) ** i * 0.047 if i in (1, 5) else 0.0)
    for i in range(32):
        a = i * pi / 16
        for s in (-1, 1):
            v = [
                polar(X, Y, Z + 0.015, r, t)
                for r, t in (
                    (4.47, a),
                    (5.04, a + s * 0.027),
                    (6.601 if i % 2 == 0 else 5.73, a),
                    (5.04, a + s * 0.003),
                )
            ]
            if s == 1:
                v.reverse()
            b.dress(lib.quad(v, "Blank"), finish("granite", "337b79" if s == 1 else "76a8a0"), "Compass", True)
    b.save(ambient=False)


def fountain():
    b = Block("Spinnaker")
    b.spin(
        (X, Y, Z),
        [(0, 0.006), (4.03, 0.006), (4.03, 0.079), (3.98, 0.104), (3.85, 0.115), (3.85, 0.164), (0, 0.164)],
        JADE,
        "Base",
        96,
    )
    b.spin(
        (X, Y, Z),
        [
            (3.411, 0.161),
            (3.913, 0.162),
            (3.901, 0.202),
            (3.793, 0.247),
            (3.772, 0.395),
            (3.843, 0.453),
            (3.837, 0.493),
            (3.469, 0.493),
            (3.443, 0.41),
            (3.411, 0.161),
        ],
        PEARL,
        "Wall",
        96,
    )
    b.spin(
        (X, Y, Z), [(3.757, 0.325), (3.793, 0.325), (3.793, 0.37), (3.757, 0.37), (3.757, 0.325)], BRASS, "Gold", 96
    )
    b.disc((X, Y, Z + 0.177), 3.452, 0.026, LIDO, 80, name="Basin")
    b.barrier((X, Y, Z + 0.083), (5.481, 5.481, 0.188))
    b.barrier((X, Y, Z + 0.083), (5.481, 5.481, 0.188), (0, 45, 0))
    for j in range(32):
        a = j * pi / 16

        def lip(t, r):
            return polar(X, Y, Z + 0.487, r, a + t * pi / 16)

        corners = [lip(t, r) for r, t in ((3.356, -0.49), (3.936, -0.49), (3.936, 0.49), (3.356, 0.49))]
        b.shape(corners, (0, 0, 0.106), PEARL if j % 4 != 0 else JADE, "Wedge", 0.012)
        b.barrier(polar(X, Y, Z + 0.327, 3.64, a), (0.57, 0.731, 0.54), (0, degrees(a), 0))
        b.disc(polar(X, Y, Z + 0.595, 3.651, a), 0.053, 0.008, BRASS, 16, name="Pin")
    b.barrier((X, Y, Z + 1.841), (1.609, 1.609, 3.71))
    for z, r, h, skin, r2 in (
        (0.29, 1.193, 0.358, JADE, None),
        (0.49, 1.222, 0.069, BRASS, None),
        (0.717, 1.09, 0.429, PEARL, 0.77),
        (0.981, 0.794, 0.121, OXIDE, None),
        (1.112, 0.688, 0.214, PATINA, 0.45),
        (1.249, 0.618, 0.119, BRASS, 0.65),
    ):
        b.disc((X, Y, Z + z), r, h, skin, 48, name="Stem", bevel=0.011, r2=r2)
    for j in range(16):
        a = j * pi / 8
        b.ball(polar(X, Y, Z + 0.622, 0.996, a), 0.054, BRASS, name="Rivet")
    # A loose spiral of tacking sails. The polished bolt ropes touch the cloth.
    for j, (height, reach, skin) in enumerate(
        ((5.629, 2.016, IVORY), (4.476, 1.978, BRASS), (3.62, 1.822, PATINA))
    ):
        a = 2 * pi * j / 3 + 0.723

        def fabric(u, v):
            theta = a + v * 1.46 + u * 0.692
            r = 0.403 + reach * (1 - v) ** 0.71 * (0.927 * u + 0.266 * sin(pi * u)) * (0.517 + 0.565 * sin(pi * v))
            h = 1.283 + v * height + (0.487 + 0.324 * sin(u * pi)) * u * (1 - v)
            return polar(X, Y, Z + h, r, theta)

        for back in (0, 1):

            def face(u, v):
                px, py, pz = fabric(1 - u if back else u, v)
                return px, py, pz - 0.025 * back

            b.dress(lib.surface(face, 12, 22, "Blank", uv=True), skin, "Spinnaker", True)
        for u in (0, 1):
            b.tube([fabric(u, t / 32) for t in range(33)], 0.032, BRASS if j != 1 else PATINA, "Leech")
        b.tube([fabric(t / 14, 0) for t in range(15)], 0.031, PATINA, "Foot")
        for v in (0.117, 0.226, 0.598):
            b.tube([fabric(t / 16, v) for t in range(17)], 0.021, BRASS, "Batten", 8)
        b.ball(fabric(0, 1), 0.093, BRASS, "Finial")
    # Curved keel and mast.
    b.disc((X, Y, Z + 3.811), 0.139, 5.18, OXIDE, 24, name="Mast", r2=0.063)
    for z in (1.604, 2.42, 3.207, 4.941, 6.368):
        b.disc((X, Y, Z + z), 0.144, 0.085, BRASS, 24, name="Grommet")
    for i in range(12):
        a = 2 * pi * i / 12
        b.disc(polar(X, Y, Z + 0.386, 2.997, a), 0.115, 0.18, OXIDE, 16, name="Nozzle mount")
        b.rod(polar(X, Y, Z + 0.413, 3.013, a), polar(X, Y, Z + 0.553, 2.971, a), 0.062, BRASS, "Spout")
    b.save()


def spray():
    """Put streams on ballistic arcs. Store elapsed flight as V for the moving sheen."""
    b = Block("Basin")
    rng = Random(372)
    b.disc((X, Y, Z + 0.368), 3.434, 0.021, finish("plain", "63b5b2", "Pool"), 96, name="Water")
    for j in range(12):
        angle = j * 2 * pi / 12
        apex = 1.26 + 0.536 * (j % 2)
        z0 = 0.565
        # For a constant radial velocity choose the positive ballistic
        # root so the column meets the visible water just past the bowl.
        vz = sqrt(2 * 9.81 * apex)
        flight = (vz + sqrt(vz * vz + 2 * 9.81 * (z0 - 0.364))) / 9.81
        speed = (2.965 - 1.332) / flight

        def pos(t):
            return Vector(polar(X, Y, Z + z0 + vz * t - 9.81 * t * t * 0.5, 2.965 - speed * t, angle))

        def jet(u, v):
            t = flight * v
            along = (pos(t + 0.001) - pos(t - 0.001)).normalized()
            tangent = Vector((-sin(angle), cos(angle), 0))
            scale = 0.029 * sqrt(vz / sqrt(speed**2 + (vz - 9.81 * t) ** 2))
            cross = tangent * cos(2 * pi * u) + along.cross(tangent) * sin(2 * pi * u)
            return pos(t) + cross * scale

        b.dress(
            lib.surface(jet, 7, 24, "Blank", uv=True, closed_u=True), finish("plain", "e3ffff", "Jet"), "Jet", True
        )
        for k in range(9):
            d = pos(flight)
            d.x += rng.normalvariate(0, 0.104)
            d.y += rng.normalvariate(0, 0.104)
            d.z = Z + 0.369 + rng.random() ** 4 * 0.111
            r = rng.uniform(0.015, 0.043)
            b.ball(d, (r, r, 1.21 * r), finish("plain", "efffff", "Jet"), "Droplet", 6, 4)
        for r in (0.128, 0.212):
            p = pos(flight)
            b.tube(
                [polar(p.x, p.y, Z + 0.382, r, i * pi / 10) for i in range(20)],
                0.008,
                finish("plain", "e7f6ed", "Jet"),
                "Wake",
                4,
                True,
            )
    b.save(ambient=False)
