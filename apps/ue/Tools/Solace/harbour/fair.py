"""Tide Market. A six-bay timber arcade with a high lantern, flying mullet and tiled walk."""

from math import sin, cos, pi, degrees, hypot, atan2
from atelier import Block, metal, finish, glow, CREAM, INK, GOLD
from tower import DOWN as Z, BRASS, SABLE, OCHRE, LAMP
from street import fill

BASE = (71.5, -35.23, Z)
CORAL = "df543a"
BLUE = "214d5c"
QUINCE = "ffcb57"
BONE = "fff2cb"
JADE = "54a99a"
IRON = metal("2c5f65")
COCO = finish("oak", "a56841")
BOARDS = finish("oak", "e5ac6e")
TRIM = finish("limestone", "3d7772")
SALT = finish("limestone", "efdeb6")
BAYS = (-6.32, -14.32, -22.32)
RIDGE = 7.13


def floor():
    b = Block("FishWalk", "Piazza")
    b.barrier((0, -14.32, -0.092), (16, 28.64, 0.184))

    def stripe(x, w, color, tile="walk", length=28.64, y=-14.32, level=0):
        fill(
            b,
            x - w / 2,
            y - length / 2,
            x + w / 2,
            y + length / 2,
            level,
            finish(tile, color, "Paved"),
            "Promenade",
            3.5,
        )

    stripe(0, 3.94, "f4e6c5", "quay")
    for s in (-1, 1):
        stripe(s * 2.03, 0.12, "418082", "granite")
        stripe(s * 2.185, 0.19, "ebb95f", "bonds")
        stripe(s * 2.34, 0.12, "418082", "granite")
        stripe(s * 4.56, 4.32, "f1c08b", "bonds")
        stripe(s * 7.36, 1.28, "c4c7c3")
    for y in (-1.18, -10.32, -18.32, -27.46):
        # Compass motifs in the glazed tiles.
        for r, z, col in ((1, 0.0025, BLUE), (0.943, 0.0044, QUINCE), (0.897, 0.0065, BLUE)):
            b.disc((0, y, z - 0.014), r, 0.028, finish("plain", col, "Paved"), 40, name="Compass rose")
        for i in range(8):
            a = i * pi / 4

            def p(x, v):
                return (x * cos(a) - v * sin(a), y + x * sin(a) + v * cos(a), 0.0088)

            tip = 0.828 if i % 2 == 0 else 0.545
            b.mesh(
                [p(0, 0), p(0.214, -0.085), p(tip, 0), p(0.214, 0.085)],
                [(0, 1, 2), (0, 2, 3)],
                finish("plain", BONE if i % 2 == 0 else JADE, "Paved"),
                "Wind",
            )
        b.disc((0, y, 0.006), 0.123, 0.013, finish("plain", CORAL, "Paved"), 20, name="Sun")
    b.save(poses=[BASE], ambient=False)


def beam(b, p, q, width, depth, skin, name):
    x, y, z = p
    dx, _, dz = [v - u for u, v in zip(p, q)]
    b.box(
        (x + dx / 2, y, z + dz / 2),
        (hypot(dx, dz), depth, width),
        skin,
        name=name,
        rot=(0, -degrees(atan2(dz, dx)), 0),
    )


def skeleton():
    b = Block("FishHall")
    rails = [-2.32 - i * 4 for i in range(7)]
    for s in (-1, 1):
        x = 6.23 * s

        # Sloping gambrel with an open band between the roof and the vent.
        def dz(r):
            return 6.41 - 0.344 * r

        roof = finish("satin", "609285")
        for a, t, w, col, name in (
            (6.89, 0.92, 0.127, BOARDS, "Rafters"),
            (6.96, 0.94, 0.072, roof, "Copper standing seam"),
        ):
            inc = 0.099 if col == roof else 0
            beam(b, (s * t, -14.32, dz(t) + inc), (s * a, -14.32, dz(a) + inc), w, 27.75, col, name)
        for r in (1.13, 3.38, 5.73, 6.85):
            b.box((s * r, -14.32, dz(r) - 0.141), (0.12, 27.75, 0.17), SABLE, name="Purlin")
        b.box((x, -14.32, 4.032), (0.272, 27.78, 0.298), COCO, 0.013, "Top plate")
        b.box((6.87 * s, -14.32, 4.072), (0.228, 27.85, 0.224), IRON, 0.026, "Half round gutter")
        b.box((s * 1.12, -14.32, 5.849), (0.21, 27.75, 0.235), COCO, name="Lantern sill")
        b.box((s * 1.12, -14.32, 6.566), (0.21, 27.75, 0.145), SABLE, name="Lantern lintel")
        beam(b, (0, -14.32, RIDGE), (s * 1.6, -14.32, 6.552), 0.16, 27.91, roof, "Clerestory")
        for j in range(34):
            y = -0.77 - j * 0.82
            b.box((1.12 * s, y, 6.242), (0.073, 0.072, 0.69), JADE, name="Louvre")
            beam(b, (s * 0.94, y, dz(0.94) + 0.148), (s * 6.9, y, dz(6.9) + 0.148), 0.055, 0.066, IRON, "Seam")
        for i, y in enumerate(rails):
            b.wall((x, y, 2.04), (0.29, 0.29, 4.08), COCO, 0.022, "Post")
            b.box((x, y, 0.47), (0.51, 0.51, 0.94), TRIM, 0.032, "Shoe")
            b.barrier((x, y, 0.482), (0.51, 0.51, 0.964))
            for z, w, h, skin in (
                (0.09, 0.62, 0.18, SALT),
                (0.87, 0.548, 0.11, SALT),
                (0.971, 0.34, 0.1, BRASS),
                (3.76, 0.382, 0.12, IRON),
            ):
                b.box((x, y, z), (w, w, h), skin, 0.009, "Cap")
            beam(b, (x, y, 2.756), (s * 4.911, y, 3.967), 0.19, 0.183, BOARDS, "Knee")
            for t in (-1, 1):
                b.box(
                    (x, y + t * 0.607, 3.371), (0.189, 1.75, 0.171), SABLE, name="Sway brace", rot=(t * 44.5, 0, 0)
                )
            beam(b, (x, y, 4.066), (s * 1.08, y, 5.877), 0.191, 0.232, COCO, "Principal")
            b.box((s * 1.12, y, 5.435), (0.18, 0.171, 2.276), COCO, name="King")
            beam(b, (s * 1.12, y, 4.485), (s * 3.39, y, 5.069), 0.11, 0.147, BOARDS, "Strut")
            b.rod((s * 6.25, y, 3.84), (s * 1.128, y, 4.52), 0.038, IRON, "Tie")
            b.box((s * 1.102, y, 4.522), (0.327, 0.301, 0.338), IRON, 0.016, "Boss")
            b.disc((s * 1.102, y + 0.151, 4.522), 0.089, 0.048, BRASS, 16, (90, 0, 0), "Bolt")
            if i % 2 == 0:
                b.disc((s * 6.49, y, 1.977), 0.077, 3.96, IRON, 12, name="Drain")
                b.tube(
                    [(s * 6.49, y, 3.59), (s * 6.51, y, 3.73), (s * 6.82, y, 3.91), (s * 6.85, y, 3.98)],
                    0.081,
                    IRON,
                    "Outlet",
                )
    b.disc((0, -14.32, RIDGE), 0.137, 28.02, IRON, 16, (90, 0, 0), "Ridge")
    for y in rails:
        b.box((0, y, 4.524), (2.229, 0.167, 0.197), COCO, name="Tie beam")
        b.box((0, y, 6.37), (2.221, 0.127, 0.128), SABLE, name="Crosshead")
        b.rod((0, y, 4.495), (0, y, 3.991), 0.023, IRON)
        b.spin(
            (0, y, 3.84),
            [
                (0, 0.197),
                (0.095, 0.197),
                (0.105, 0.139),
                (0.347, 0.056),
                (0.382, 0),
                (0.38, -0.045),
                (0.319, -0.045),
                (0.086, 0.052),
                (0, 0.052),
            ],
            IRON,
            "Saucer",
            20,
        )
        b.ball((0, y, 3.804), (0.201, 0.201, 0.167), LAMP, "Frosted bulb")
        if y in rails[1::2]:
            b.lamp((0, y, 3.5), 105, 5.32, (1, 0.87, 0.69))
    b.save(poses=[BASE], shadow=True)


def flying_fish(b, center, scale, heading, body, fins):
    # A sculpted weather vane with curved tails and inset brass eyes. Front faces into the square.
    def at(x, y, z):
        u, v = x * cos(heading) - z * sin(heading), x * sin(heading) + z * cos(heading)
        return center[0] + scale * u, center[1] + scale * y, center[2] + scale * v

    def fin(pairs):
        b.shape([at(x, -0.034, z) for x, z in pairs], (0, 0.068 * scale, 0), fins, "Fin", 0.018 * scale)

    fin([(-0.41, 0.19), (-0.023, 0.506), (0.356, 0.468), (0.201, 0.187)])
    fin([(-0.13, -0.162), (0.379, -0.397), (0.312, -0.107)])
    fin([(0.47, 0), (1.031, 0.401), (0.938, 0.013), (1.07, -0.421)])
    levels = [
        (-0.81, 0.014, 0.014),
        (-0.687, 0.11, 0.156),
        (-0.482, 0.158, 0.243),
        (-0.27, 0.201, 0.311),
        (-0.015, 0.193, 0.286),
        (0.275, 0.141, 0.211),
        (0.467, 0.085, 0.119),
        (0.6, 0.041, 0.051),
    ]
    n = 16
    pts = [at(x, w * sin(i * 2 * pi / n), h * cos(i * 2 * pi / n)) for x, w, h in levels for i in range(n)]
    sides = [
        (j * n + i, (j + 1) * n + i, (j + 1) * n + (i + 1) % n, j * n + (i + 1) % n)
        for j in range(len(levels) - 1)
        for i in range(n)
    ]
    b.mesh(pts, sides + [tuple(range(n)), tuple(len(pts) - 1 - i for i in range(n))], body, "Flying mullet", True)
    for s in (-1, 1):
        b.ball(at(-0.545, s * 0.142, 0.041), (0.069 * scale, 0.034 * scale, 0.069 * scale), BRASS, "Setting")
        b.ball(at(-0.545, s * 0.164, 0.041), (0.05 * scale, 0.024 * scale, 0.05 * scale), INK, "Jet")
        for x, w, h in levels[3:6]:
            b.tube(
                [
                    at(x + 0.053 * cos(a), s * w * 1.027 * cos(a), h * 0.992 * sin(a))
                    for a in [j * 0.125 for j in range(-9, 10)]
                ],
                0.013 * scale,
                BLUE,
                "Gill",
                6,
            )
    b.rod((center[0], center[1], center[2] - 0.12 * scale), (center[0], center[1], 4.72), 0.033, IRON, "Stem")


def gate():
    b = Block("FishGate", "Fete")
    for rear in (False, True):
        y = -27.471 if rear else -1.169
        side = -1 if rear else 1
        b.box((0, y, 4.135), (12.56, 0.293, 0.369), IRON, 0.024, "Lintel")
        for s in (-1, 1):
            x = s * 5.861
            b.wall((x, y, 2.015), (0.325, 0.365, 4.03), TRIM, 0.028, "Pier")
            b.box((x, y, 0.469), (0.67, 0.694, 0.938), SALT, 0.041, "Quoin")
            b.barrier((x, y, 0.469), (0.67, 0.69, 0.937))
            b.box((x, y, 3.863), (0.768, 0.696, 0.346), IRON, 0.041, "Collar")
            b.box((x, y, 0.908), (0.703, 0.741, 0.08), IRON, 0.016, "Rail")
            b.box((x, y, 1.078), (0.421, 0.423, 0.25), BRASS, 0.02, "Inset")
            b.disc((x, y, 4.423), 0.168, 0.237, BRASS, name="Post")
            b.ball((x, y, 4.769), 0.283, LAMP, "Oyster", 16)
            beam(b, (s * 5.832, y, 2.55), (s * 4.342, y, 4.046), 0.131, 0.224, IRON, "Corbel")
            b.disc((s * 5.378, y, 3.648), 0.206, 0.286, BRASS, 20, (90, 0, 0), "Carving")
        b.box((0, y, 4.371), (7.641, 0.413, 2.112), BRASS, 0.111, "Proscenium", segs=3)
        for s in (-1, 1):
            b.label_face("market", (0, y + s * 0.212, 4.371), (0, s, 0), 7.49, 1.96)
        for x in (-3.62, 3.62):
            b.box((x, y, 5.5), (0.163, 0.236, 0.326), IRON, 0.014, "Socket")
            b.ball((x, y, 5.7), 0.119, BRASS)
        if not rear:
            # Project the vanes clear of the eaves even when seen from underneath.
            for x in (-0.194, 2.402, -2.615):
                b.rod((x, y, 5.198), (x, -0.15, 5.198), 0.055, IRON, "Outrigger")
                b.rod((x, y + 0.21, 4.872), (x, -0.15, 5.183), 0.031, BRASS, "Strut")
                b.ball((x, -0.15, 4.725), 0.081, BRASS)
            y = -0.15
            flying_fish(b, (-0.194, y, 6.582), 2.43, -0.124, "8ad3bc", CORAL)
            flying_fish(b, (2.402, y, 5.919), 0.93, 0.213, QUINCE, "de6642")
            flying_fish(b, (-2.615, y, 6.124), 0.844, -0.31, "ffaa82", QUINCE)
    b.save(poses=[BASE], shadow=True)


def fiesta():
    b = Block("Bunting")
    for k, y in enumerate((-3.79, -8.86, -12.36, -16.28, -20.5, -24.87)):

        def cord(x):
            return (x, y, 3.27 + 0.0195 * x * x)

        b.tube([cord(-6.23 + j * 12.46 / 30) for j in range(31)], 0.013, INK, "Halyard", 6)
        for j in range(-10, 11):
            x = j * 0.516
            _, _, z = cord(x)
            if (j + k) % 4:
                cloth = finish("cloth", [CORAL, QUINCE, JADE, BONE, BLUE][(3 * j + k) % 5])
                b.shape(
                    [cord(x - 0.198), cord(x + 0.198), (x + 0.042, y + 0.047, z - 0.459)],
                    (0, 0.016, 0),
                    cloth,
                    "Pennant",
                )
            else:
                b.disc((x, y, z - 0.094), 0.067, 0.187, IRON, 10, name="Cap")
                b.ball((x, y, z - 0.278), (0.136, 0.136, 0.194), glow("ffb465"), "Lantern", 10, 6)
                b.disc((x, y, z - 0.462), 0.069, 0.064, IRON, 10, name="Knop")
                b.tube(
                    [(x + 0.134 * cos(j * pi / 8), y + 0.134 * sin(j * pi / 8), z - 0.279) for j in range(16)],
                    0.009,
                    CORAL,
                    "Band",
                    5,
                    closed=True,
                )
    b.save(poses=[BASE], ambient=False)
