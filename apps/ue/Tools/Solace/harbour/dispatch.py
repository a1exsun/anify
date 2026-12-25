"""The sorting office and the station hotel. One street frontage, two very different counters."""

from random import Random
from mathutils import Vector
from florist import Bouquet, GOLD, ROSE, PEARL as BUD, SAGE as LEAVES, dye
from math import sin, cos, pi
from atelier import Block, metal, finish
from quarter import WEST, Y, Z, N, MODULE, GILT, NIGHT, LAGOON, INKBLUE, CELADON, BIRCH, RUBY
from reception import WALNUT, EBONY
from tower import PAPER, LAMP, BRASS, PEARL, JADE

PAVER = finish("limestone", "bfaf91")

OAK = finish("oak", "b66940")
PARCHMENT = finish("satin", "fff4db")
HIDE = finish("cloth", "954225")
LINEN = finish("cloth", "d6b981")
SAGE = finish("cloth", "298580")
KRAFT = finish("render", "dda05d")
WINE = finish("cloth", "98314a")
SLATE = metal("272839")
CHALK = "fff1da"
WHITE = "fffcf3"
BLACK = "301e27"
RED = "bc2a2a"


def room(b, inn):
    color, wall, wal, thin = (NIGHT, BIRCH, WALNUT, HIDE) if inn else (LAGOON, CELADON, OAK, SAGE)
    b.wall((2.603, 0, -0.122), (5.19, 12.59, 0.258), PAVER)
    b.wall((2.773, 0, 4.037), (5.425, 12.484, 0.267), PAPER)
    b.box((5.103, 0, 2.04), (0.086, 12.27, 4.156), wall, name="Broadcloth")
    b.box((0.367, 0, 3.65), (0.25, 12.25, 0.585), wal, name="Lintel")
    for s in [-1, 1]:
        for z, w, h, m in [
            (0.23, 0.072, 0.431, wal),
            (0.789, 0.041, 0.774, thin),
            (1.188, 0.137, 0.083, GILT),
            (3.707, 0.201, 0.161, wal),
            (3.814, 0.277, 0.093, GILT),
        ]:
            b.box((2.729, s * (6.047 - w * 0.5), z), (4.839, w, h), m, name="Panelling")
        for j in range(3):
            px = 1.745 + 0.961 * j
            b.box((px, s * 5.985, 2.361), (0.896, 0.112, 1.357), wal, 0.012, "Timber")
            b.box((px, s * 5.919, 2.361), (0.854, 0.036, 1.307), GILT, 0.009, "Gilding")
            b.label_face(f"Mini{(j+3*s+int(inn)*2)%8}", (px, s * 5.896, 2.361), (0, -s, 0), 0.797, 1.207)
        for i in range(13):
            b.box((0.565 + i * 0.354, s * 5.991, 0.803), (0.031, 0.047, 0.69), BRASS, name="Rib")
        b.box((0.411, 4.311 * s, 1.974), (0.063, 3.472, 3.962), wal, name="Case")
        for i in range(2):
            b.box((2.656, s * (0.32 + i * 2.455), 3.852), (4.773, 0.183, 0.196), wal, name="Beam")
        for x in [1.872, 3.962]:
            b.box((x, 0, 3.824), (0.135, 12.147, 0.202), color, name="Beam")
            b.box((x, 0, 3.712), (0.084, 11.944, 0.025), GILT, name="Applique")
        for j in range(4):
            y = s * (1.524 + j * 1.219)
            b.box(
                (2.079, y, 0.012),
                (2.939, 1.2, 0.014),
                finish("terrazzo", "f6e3ba" if j % 2 else "d2be91"),
                name="Terrazzo",
            )
        for y in [s * 1.482, s * 4.367]:
            b.box((2.456, y, 0.022), (0.406, 0.406, 0.009), color, name="Compass", rot=(0, 0, 45))
            b.disc((2.456, y, 0.027), 0.129, 0.008, GILT, 16)
            b.rod((2.456, y, 3.84), (2.456, y, 3.173), 0.021, BRASS, "Suspension")
            b.spin(
                (2.456, y, 3.121),
                [
                    (0.041, 0.206),
                    (0.089, 0.184),
                    (0.112, 0.086),
                    (0.304, -0.004),
                    (0.326, -0.059),
                    (0.326, -0.094),
                    (0.311, -0.098),
                    (0.051, 0.073),
                ],
                color,
                "Hat",
                20,
            )
            b.ball((2.456, y, 3.007), (0.156, 0.156, 0.173), LAMP, "Opal", 16)
            b.disc((2.456, y, 3.051), 0.334, 0.023, GILT, 24)
            b.lamp((2.25, y, 2.846), 63, 3.94)
        b.wall((3.58, 4.397 * s, 0.52), (1.897, 2.87, 1.051), wal, 0.038, "Cabinet")
        b.box((3.571, 4.397 * s, 1.056), (1.995, 2.986, 0.112), PEARL, 0.034, "Counter")
        b.box((2.631, 4.397 * s, 0.503), (0.036, 2.726, 0.748), color, 0.017, "Apron")
        for k in range(21):
            b.box((2.613, 4.397 * s + (k - 10) * 0.129, 0.509), (0.029, 0.043, 0.684), thin, name="Flute")
        for z in [0.136, 0.879, 0.957]:
            b.box((2.586, 4.397 * s, z), (0.053, 2.747, 0.036), GILT, name="Trim")
        b.box((2.56, 4.397 * s, 0.571), (0.059, 0.809, 0.44), BRASS, 0.023, "Cartouche")
        b.label_face(str(2 * int(inn) + int(s > 0)), (2.525, 4.397 * s, 0.571), N, 0.772, 0.384)
    b.wall((4.813, 0, 1.534), (0.539, 11.995, 3.068), wal, 0.041, "Register")
    b.box((4.521, 0, 2.391), (0.109, 2.258, 0.912), GILT, 0.061, "Lettering")
    b.label_face("Lobby" if inn else "Mail", (4.463, 0, 2.391), N, 2.16, 0.81)
    # Thin spines and their folded pages are independently editable.
    x, y = 2.986, -3.704
    b.box((x, y, 1.119), (0.415, 0.58, 0.012), color, 0.005, "Cover")
    b.box((x, y, 1.148), (0.407, 0.555, 0.055), PARCHMENT, 0.005, "Paper")
    b.label_face("Book" + str(int(inn)), (x, y, 1.177), (0, 0, 1), 0.289, 0.145)
    b.rod((x - 0.068, y + 0.188, 1.182), (x + 0.117, y + 0.222, 1.182), 0.009, NIGHT, "Pen", 8)
    b.rod((x + 0.071, y + 0.214, 1.182), (x + 0.099, y + 0.219, 1.182), 0.011, BRASS, "Clip", 8)
    b.lamp((3.436, 0, 2.087), 59, 4.461)


def parcel(b, x, y, z, w, d, h, c):
    b.box((x, y, z + h * 0.5), (w, d, h), c, 0.013, "Packet", segs=1)
    b.box((x, y, z + h * 0.5), (w + 0.009, 0.019, h + 0.011), CHALK, name="Twine")
    b.box((x, y, z + h * 0.5), (0.019, d + 0.009, h + 0.01), CHALK, name="Twine")
    b.box((x - w * 0.5 - 0.003, y + d * 0.212, z + h * 0.591), (0.007, 0.106, 0.064), WHITE, name="Address")
    b.box((x - w * 0.5 - 0.007, y + d * 0.212, z + h * 0.598), (0.004, 0.077, 0.013), BLACK, name="Address")


def post():
    b = Block("PostOffice", "Dispatch")
    rng = Random(6381)
    room(b, False)
    for side in [-1, 1]:
        y = side * 3.941
        b.box((4.521, y, 1.717), (0.13, 3.809, 2.341), EBONY, name="Pigeonholes")
        for j in range(7):
            b.box((4.303, y, 0.599 + j * 0.37), (0.382, 3.86, 0.042), OAK, name="Sort")
        for i in range(9):
            u = y + (i - 4) * 0.463
            b.box((4.306, u, 1.701), (0.386, 0.038, 2.261), OAK, name="Post")
            if i == 8:
                continue
            for j in range(6):
                z = 0.627 + j * 0.37
                if rng.random() < 0.36:
                    continue
                if side < 0:
                    parcel(
                        b,
                        4.274,
                        u + 0.223,
                        z,
                        0.35,
                        0.329,
                        rng.uniform(0.176, 0.302),
                        rng.choice([KRAFT, KRAFT, LINEN]),
                    )
                else:
                    b.box((4.181, u + 0.228, z + 0.11), (0.064, 0.407, 0.29), LAGOON, name="Bucket")
                    b.box((4.146, u + 0.228, z + 0.115), (0.01, 0.183, 0.071), BRASS, name="File")
                    b.box((4.138, u + 0.228, z + 0.115), (0.009, 0.126, 0.036), CHALK, name="Paper")
    for i in range(8):
        y = (i - 3.5) * 0.453
        b.box((4.475, y, 1.478), (0.151, 0.426, 0.616), PAPER, 0.014, "Print")
        b.label_face("Mini" + str(i), (4.396, y, 1.478), N, 0.378, 0.568)
        b.box((4.453, y, 0.87), (0.209, 0.408, 0.525), JADE, 0.008, "Postbox")
        b.box((4.342, y, 0.977), (0.023, 0.334, 0.05), EBONY, 0.007, "Slot")
        b.disc((4.332, y + 0.112, 0.779), 0.037, 0.029, BRASS, 12, (0, 90, 0), "Lock")
    b.wall((4.132, 0, 0.274), (0.832, 4.06, 0.551), LAGOON, 0.024, "Seat")
    b.box((4.117, 0, 0.546), (0.914, 4.168, 0.064), OAK, 0.013, "Ledge")
    for i in range(4):
        for side in [-1, 1]:
            b.box((0.469, side * 4.348 + (i - 1.5) * 0.746, 1.931), (0.099, 0.698, 0.699), BRASS, 0.012, "Stamp")
            b.label_face("Bird" + str(i), (0.521, side * 4.348 + (i - 1.5) * 0.746, 1.931), (1, 0, 0), 0.659, 0.659)
    parcel(b, 3.133, -5.25, 1.112, 0.553, 0.719, 0.432, KRAFT)
    parcel(b, 3.124, -5.188, 1.551, 0.393, 0.487, 0.168, LAGOON)
    parcel(b, 3.219, -4.499, 1.112, 0.482, 0.408, 0.263, LINEN)
    for i in range(3):
        y = 3.446 + i * 0.356
        b.box((2.962, y, 1.153), (0.296, 0.217, 0.081), PARCHMENT, 0.008, "Letter")
        b.label_face("Back", (2.962, y, 1.195), (0, 0, 1), 0.209, 0.107)
        b.spin(
            (3.177, y, 1.113),
            [
                (0.051, 0),
                (0.051, 0.031),
                (0.029, 0.063),
                (0.018, 0.092),
                (0.036, 0.143),
                (0.022, 0.162),
                (0, 0.171),
            ],
            RUBY,
            "Hand stamp",
            12,
        )
    # Mechanical date press with feed tray, red pad, twin guides and lever.
    x, y = 3.08, 4.948
    b.box((x, y, 1.162), (0.626, 0.648, 0.097), NIGHT, 0.027, "Press")
    b.box((x - 0.057, y, 1.23), (0.496, 0.509, 0.041), RUBY, 0.012, "Pad")
    for s in [-1, 1]:
        u = y + s * 0.242
        b.rod((x + 0.103, u, 1.177), (x + 0.103, u, 1.626), 0.028, GILT, "Guide")
        b.box((x + 0.081, u, 1.553), (0.266, 0.077, 0.114), LAGOON, 0.025, "Head")
    b.box((x + 0.065, y, 1.588), (0.24, 0.536, 0.126), LAGOON, 0.017, "Bridge")
    b.disc((x - 0.021, y, 1.432), 0.126, 0.067, SLATE, 24)
    b.disc((x - 0.021, y, 1.544), 0.043, 0.217, GILT, 16)
    b.rod((x + 0.046, y, 1.641), (x - 0.216, y, 1.846), 0.026, GILT, "Lever")
    b.rod((x - 0.216, y - 0.128, 1.846), (x - 0.216, y + 0.128, 1.846), 0.041, EBONY, "Knob")
    b.save(poses=[(WEST, Y - MODULE, Z)])


def suitcase(b, x, y, z, w, h, leather):
    b.box((x, y, z + h * 0.5), (0.299, w, h), leather, 0.038, "Overnight case", segs=3)
    for i in range(2):
        u = y + w * (i - 0.5) * 0.703
        b.box((x, u, z + h * 0.5), (0.306, 0.055, h + 0.011), WALNUT, 0.014, "Strap")
        b.box((x - 0.159, u, z + h * 0.71), (0.021, 0.087, 0.093), GILT, 0.006, "Buckle")
        b.box((x - 0.177, u, z + h * 0.71), (0.018, 0.041, 0.047), BRASS, 0.006, "Catch")
        b.rod((x, y + (i - 0.5) * 0.189, z + h), (x, y + (i - 0.5) * 0.189, z + h + 0.064), 0.013, BRASS, "Hinge")
    b.rod((x, y - 0.101, z + h + 0.064), (x, y + 0.101, z + h + 0.064), 0.018, EBONY, "Grip")
    b.box(
        (x - 0.156, y + w * 0.086, z + h * 0.42), (0.011, 0.152, 0.088), PAPER, name="Travel label", rot=(17, 0, 0)
    )
    b.disc((x - 0.164, y + w * 0.086, z + h * 0.42), 0.034, 0.009, RUBY, 16, (0, 90, 0), "Station")


def birch():
    b = Block("BirchLobby", "Dispatch")
    room(b, True)
    # Rounded seat wraps around the tea table, leaving a cross aisle to each entrance.
    for i in range(-4, 5):
        t = i * 17 * pi / 180
        x, y = 2.448 + 1.274 * cos(t), 1.274 * sin(t)
        b.box((x, y, 0.213), (0.842, 0.392, 0.341), WALNUT, 0.049, "Settee", rot=(0, 0, i * 17))
        b.box((x, y, 0.423), (0.784, 0.389, 0.206), WINE, 0.063, "Seat", rot=(0, 0, i * 17))
        b.box(
            (x + 0.324 * cos(t), y + 0.324 * sin(t), 0.768),
            (0.217, 0.479, 0.941),
            WINE,
            0.085,
            "Fan",
            rot=(0, 0, i * 17),
        )
        b.box(
            (x + 0.312 * cos(t), y + 0.312 * sin(t), 1.234),
            (0.224, 0.482, 0.036),
            GILT,
            0.014,
            "Piping",
            rot=(0, 0, i * 17),
        )
        b.ball((x + 0.214 * cos(t), y + 0.214 * sin(t), 0.811), (0.022, 0.022, 0.022), BRASS, "Button", 8, 4)
        b.barrier((x, y, 0.442), (0.847, 0.433, 0.912), (0, i * 17, 0))
    x = 2.56
    b.disc((x, 0, 0.041), 1.268, 0.022, LINEN, 48)
    b.disc((x, 0, 0.054), 1.169, 0.009, WINE, 48)
    b.disc((x, 0, 0.061), 1.126, 0.008, SAGE, 48)
    b.spin(
        (x, 0, 0.064),
        [(0.339, 0), (0.337, 0.042), (0.171, 0.089), (0.062, 0.144), (0.068, 0.372), (0.139, 0.429)],
        GILT,
        "Tea table",
    )
    b.disc((x, 0, 0.52), 0.536, 0.091, WALNUT, 36, bevel=0.014)
    b.disc((x, 0, 0.565), 0.509, 0.012, PEARL, 36)
    b.barrier((x, 0, 0.311), (0.94, 0.94, 0.642))
    for i in [-1, 1]:
        b.disc((x, i * 0.249, 0.589), 0.131, 0.032, PAPER, 24)
        b.disc((x, i * 0.249, 0.623), 0.066, 0.093, PARCHMENT, 24, r2=0.083)
        b.disc((x, i * 0.249, 0.672), 0.074, 0.006, HIDE, 20)
        b.rod((x + 0.058, i * 0.249, 0.657), (x + 0.113, i * 0.249, 0.653), 0.009, GILT, "Ear")
        b.rod((x + 0.113, i * 0.249, 0.653), (x + 0.053, i * 0.249, 0.607), 0.011, GILT, "Ear")
    b.spin(
        (x + 0.174, 0, 0.57),
        [(0.062, 0), (0.109, 0.098), (0.107, 0.144), (0.044, 0.224), (0.056, 0.257)],
        JADE,
        "Bud vase",
    )
    bunch = Bouquet(Random(8655))
    base = Vector((x + 0.174, 0, 0.818))
    b.disc((x + 0.174, 0, 0.824), 0.048, 0.012, EBONY, 20)
    for i in range(7):
        t = i * pi * 2 / 7
        tip = (x + 0.174 + 0.123 * cos(t), 0.123 * sin(t), 0.987 + 0.054 * sin(2 * t))
        axis = Vector(tip) - base
        bunch.stems(base, Vector(tip), 0.004, dye(LEAVES))
        bunch.leaf(
            base + axis * 0.44,
            Vector((0.139 * cos(t + 0.7), 0.139 * sin(t + 0.7), 0.039)),
            Vector((-0.031 * sin(t + 0.7), 0.031 * cos(t + 0.7), 0.009)),
            dye(LEAVES),
        )
        bunch.bloom(Vector(tip), Vector((cos(t), sin(t), 0.863)), 0.063, [BUD, ROSE, GOLD][i % 3], 9)
    for i in range(5):
        bunch.plant(base, 0.24 + 0.026 * sin(i * 2.43), BUD if i % 2 else GOLD, 0.042, 0.083, 3)
    bunch.send(b, "Anemones")
    for side in [-1, 1]:
        for i in range(3):
            b.box((0.474, side * 4.285 + (i - 1) * 0.934, 1.98), (0.125, 0.876, 1.331), GILT, 0.016, "Frame")
            b.label_face(
                f"Mini{(i+side*2)%8}", (0.539, side * 4.285 + (i - 1) * 0.934, 1.98), (1, 0, 0), 0.806, 1.207
            )
        y = side * 3.982
        b.box((4.449, y, 1.868), (0.214, 3.637, 2.181), INKBLUE, 0.048, "Key board")
        for j in range(4):
            z = 1.371 + 0.384 * j
            b.box((4.329, y, z - 0.124), (0.167, 3.227, 0.038), BRASS, name="Rail")
            for k in range(9):
                v = y + (k - 4) * 0.364
                b.rod((4.346, v, z + 0.169), (4.229, v, z + 0.169), 0.014, GILT, "Hook", 8)
                b.ball((4.231, v, z + 0.18), (0.024, 0.027, 0.034), GILT, "Hook", 8, 4)
                if (j * 3 + k + side) % 5 == 0:
                    continue
                b.rod((4.254, v, z + 0.181), (4.254, v, z + 0.04), 0.011, LINEN, "Thong", 6)
                b.disc((4.246, v, z + 0.027), 0.078, 0.032, GILT, 12, (0, 90, 0), "Fob")
                b.disc(
                    (4.227, v, z + 0.027), 0.062, 0.006, [JADE, WINE, HIDE, INKBLUE][j], 12, (0, 90, 0), "Enamel"
                )
                b.disc((4.220, v, z + 0.024), 0.034, 0.009, GILT, 4, (0, 90, 0), "Lozenge")
                b.rod((4.239, v + 0.081, z + 0.12), (4.239, v + 0.081, z - 0.046), 0.012, BRASS, "Key", 7)
                b.box((4.239, v + 0.106, z - 0.033), (0.025, 0.057, 0.022), BRASS, name="Bit")
        b.box((4.306, y, 2.86), (0.116, 3.182, 0.121), GILT, 0.014, "Frieze")
    for i, c in enumerate([HIDE, SAGE, WINE]):
        suitcase(b, 3.377, 3.572 + 0.789 * i, 1.118, 0.594 + 0.067 * i, 0.38 + 0.055 * i, c)
    suitcase(b, 2.92, 4.01, 1.118, 0.754, 0.436, KRAFT)
    b.spin(
        (3.031, -4.503, 1.113),
        [
            (0.15, 0),
            (0.153, 0.031),
            (0.119, 0.041),
            (0.129, 0.069),
            (0.132, 0.112),
            (0.102, 0.166),
            (0.059, 0.191),
            (0.019, 0.2),
            (0.019, 0.229),
            (0.048, 0.232),
            (0.046, 0.249),
            (0, 0.251),
        ],
        GILT,
        "Bell",
        32,
    )
    b.disc((3.031, -4.503, 1.171), 0.141, 0.023, EBONY, 24)
    for i in range(4):
        y = -5.312 + i * 0.179
        b.rod((3.167, y, 1.114), (3.167, y, 1.471), 0.012, GILT, "Holder")
        b.disc((3.167, y, 1.392), 0.086, 0.042, GILT, 20, (0, 90, 0), "Room")
        b.roundel("Key" + str(i), (3.141, y, 1.392), N, 0.077)
    b.box((3.162, -5.042, 1.161), (0.267, 0.819, 0.093), WALNUT, 0.018, "Rack")
    b.save(poses=[(WEST, Y + MODULE, Z)])
