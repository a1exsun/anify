"""Ductile iron street furniture and the park's sun-and-wake motif."""

from math import cos, sin, radians, pi
from atelier import Block, finish, glow, metal, TEAL, INK, GOLD, CREAM, BRONZE
from tower import DOWN as Z, BRASS, JADE, PEARL, OCHRE, SABLE, LAMP
from street import CENTRE as Y

IRON = metal("334b4b")
GILT = metal("dba455")


def grates():
    b = Block("TreeWell")
    b.disc((0, 0, 0.006), 0.906, 0.016, finish("render", "615042"), 40, name="Mulch")
    for j in range(26):
        t = j * 2 * pi / 26
        b.box(
            (0.721 * cos(t), 0.721 * sin(t), 0.034),
            (0.367, 0.029, 0.046),
            IRON,
            name="Spoke",
            rot=(0, 0, t * 180 / pi),
        )
    for r in (0.545, 0.612, 0.823, 0.89):
        b.spin(
            (0, 0, 0.029),
            [(r - 0.016, -0.021), (r + 0.019, -0.021), (r + 0.019, 0.023), (r - 0.016, 0.023), (r - 0.016, -0.021)],
            IRON,
            "Ferrule",
            40,
        )
    for j in range(12):
        t = j * 2 * pi / 12
        b.disc((0.845 * cos(t), 0.845 * sin(t), 0.054), 0.022, 0.01, GILT, 6, name="Bolt")
    b.save(
        poses=[(39.193, Y + y, Z) for y in (-9, 15, 8.241, -15.559)]
        + [(53.46, Y + y, Z) for y in (-15.043, 7.621, -7.2, 14.31)]
    )


def bench():
    """Local forward axis +X."""
    b = Block("Settee")
    b.barrier((-0.03, 0, 0.263), (0.623, 1.969, 0.526))
    b.barrier((-0.299, 0, 0.742), (0.149, 1.972, 0.63))
    for y in (-0.841, 0.841):
        for s in (-1, 1):
            x = 0.226 * s
            b.box((x, y, 0.019), (0.156, 0.129, 0.038), IRON, 0.017, "Cast foot", segs=1)
            b.rod((x, y, 0.029), (0.15 * s, y, 0.427), 0.042, IRON, "Leg")
            for t in (-1, 1):
                b.disc((x + 0.051 * t, y, 0.039), 0.015, 0.016, GILT, 6, name="Bolt")
        b.box((0, y, 0.41), (0.612, 0.071, 0.07), IRON, 0.019, "Base")
        b.rod((-0.224, y, 0.339), (-0.343, y, 1.003), 0.035, IRON, "Stanchion")
        b.tube(
            [
                (0.231, y, 0.412),
                (0.211, y, 0.579),
                (0.166, y, 0.672),
                (0.106, y, 0.691),
                (-0.22, y, 0.69),
                (-0.33, y, 0.653),
            ],
            0.03,
            IRON,
            "Arm",
        )
        b.box((-0.021, y, 0.705), (0.387, 0.093, 0.043), SABLE, 0.019, "Rest")
        b.disc((-0.34, y, 1.031), 0.043, 0.035, GILT, 12, name="Crown")
        for j in range(2):
            pts = []
            for k in range(21):
                t = k * pi / 9
                r = 0.109 * (1 - k / 25)
                pts.append(((-1 if j else 1) * (0.096 + r * cos(t)), y, 0.285 + r * sin(t)))
            b.tube(pts, 0.013, IRON, "Scroll", 6)
    b.rod((0.042, -0.866, 0.299), (0.042, 0.866, 0.299), 0.022, IRON, "Brace")
    for j in range(5):
        x = 0.258 - j * 0.115
        z = 0.473 - 0.031 * sin(j * pi / 4)
        b.box((x, 0, z), (0.101, 2, 0.052), OCHRE, 0.014, "Seat slat")
        for s in (-1, 1):
            b.disc((x, s * 0.84, z + 0.026), 0.012, 0.008, GILT, 8, name="Pin")
    for j in range(4):
        x = -0.239 - j * 0.021
        z = 0.579 + j * 0.116
        b.box((x, 0, z), (0.048, 1.997, 0.099), OCHRE, 0.011, "Back slat", rot=(0, -10, 0))
        for s in (-1, 1):
            b.rod((x + 0.018, s * 0.841, z), (x + 0.031, s * 0.841, z + 0.003), 0.012, GILT, "Pin", 8)
    b.box((-0.26, 0, 0.813), (0.026, 0.423, 0.076), GILT, 0.007, "Donor plaque")
    b.save(
        poses=[
            (64.09, Y - 3.814, Z, 90, 1),
            (64.09, Y + 3.814, Z, -90, 1),
            (78.91, Y - 3.84, Z, 90, 1),
            (78.91, Y + 3.84, Z, -90, 1),
            (68.63, Y - 10.89, Z, 0, 1),
            (74.37, Y + 10.89, Z, 180, 1),
            (53.357, Y + 10.945, Z, 0, 1),
            (53.357, Y - 11.082, Z, 0, 1),
        ]
        + [(x, 82.004, Z + 0.003, 90, 1) for x in (-1.212, 6.96, 19.972, 27.671)]
        + [(26.496, y, Z + 0.003, 0, 1) for y in (46.44, 52.075, 62.925, 68.56)]
    )


def beacon():
    b = Block("ArcLight")
    b.barrier((0, 0, 1.889), (0.371, 0.372, 3.828))
    for z, r, h, skin, r2 in (
        (0.039, 0.237, 0.078, IRON, None),
        (0.096, 0.213, 0.041, GILT, None),
        (0.202, 0.206, 0.181, IRON, 0.159),
        (0.439, 0.14, 0.328, IRON, 0.126),
        (0.619, 0.149, 0.041, GILT, None),
        (0.688, 0.135, 0.114, IRON, 0.083),
        (2.17, 0.079, 2.887, IRON, 0.061),
        (3.402, 0.094, 0.081, GILT, None),
        (3.583, 0.113, 0.103, IRON, None),
        (3.815, 0.081, 0.324, IRON, 0.036),
    ):
        b.disc((0, 0, z), r, h, skin, 16, r2=r2, name="Lamp standard")
    b.ball((0, 0, 3.989), 0.06, GILT, "Top")
    for i in range(8):
        a = 2 * pi * i / 8
        b.rod(
            (0.132 * cos(a), 0.132 * sin(a), 0.251), (0.116 * cos(a), 0.116 * sin(a), 0.593), 0.017, GILT, "Reed", 6
        )
    for s in (-1, 1):
        b.tube(
            [(s * (0.677 - 0.673 * cos(t * pi / 16)), 0, 3.019 + 0.60 * sin(t * pi / 16)) for t in range(9)]
            + [(s * 0.746, 0, 3.619), (s * 0.813, 0, 3.585), (s * 0.84, 0, 3.515)],
            0.037,
            IRON,
            "Bow",
        )
        b.rod((0, 0, 3.612), (0.708 * s, 0, 3.612), 0.036, IRON, "Boom", 8)
        x = s * 0.84
        b.disc((x, 0, 3.459), 0.127, 0.103, IRON, 12, name="Socket")
        b.disc((x, 0, 3.381), 0.243, 0.105, IRON, 16, r2=0.114, name="Shade cap")
        b.disc((x, 0, 3.322), 0.251, 0.036, GILT, 20, name="Rim")
        b.disc((x, 0, 3.126), 0.127, 0.359, glow("ffedcf"), 12, r2=0.192, name="Milk glass")
        b.disc((x, 0, 2.94), 0.144, 0.035, GILT, 16, name="Rim")
        b.disc((x, 0, 2.867), 0.04, 0.112, IRON, 12, r2=0.147, name="Finial")
        for j in range(4):
            a = j * pi / 2
            b.rod(
                (x + 0.135 * cos(a), 0.135 * sin(a), 2.941),
                (x + 0.201 * cos(a), 0.201 * sin(a), 3.327),
                0.017,
                IRON,
                "Guard",
                6,
            )
    b.save(
        poses=[(x, Y + y, Z, 90, 1.231) for x in (40.88, 52.11) for y in (-17.01, -4.02, 4.02, 17.01)]
        + [(x, Y + y, Z, 0, 0.934) for x in (61.76, 81.28) for y in (-3.56, 3.56)]
        + [(X, Y + y, Z, 90, 0.934) for X in (68.659, 74.348) for y in (-14.88, 14.88)]
        + [(x, y, Z + 0.003, 0, 0.97) for x in (10.321, 16.679) for y in (35.809, 81.958)]
        + [(33.721, y, Z + 0.003, 90, 1) for y in (43.163, 57.50, 71.837)]
    )
