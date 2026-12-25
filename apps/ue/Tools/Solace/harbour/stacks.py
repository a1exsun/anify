"""The municipal library: longitudinal lantern, two public doors and a cartographic mural."""

from math import pi, cos, sin
from random import Random
from atelier import Block, finish, metal, glow, WHITE, CREAM
from tower import DOWN as Z, LAMP, STEEL, BRASS, SABLE
from street import fill
from quarter import PLUM, STUCCO, CELADON, INKBLUE
from terminus import PANE

X, Y = 143.05, -55.73
FRONT = (X, Y, Z)
E = 6.86
D = 14.399
H = 8.411
CORN = finish("limestone", "ebcb94")
CHALK = finish("limestone", "f3dbb3")
STONE = finish("limestone", "b68e69")
GOLD = metal("ddad53")
LAKE = metal("26536a")
BRONZE = metal("513930")
RED = finish("render", "9e3f32")
DARK = finish("oak", "4b2920")
OAK = finish("oak", "ab5b36")
NAVY = "193954"
MINT = "76ba92"
SUN = "edaa4e"


def street():
    b = Block("Forum", "Piazza")
    fill(b, -E, -D, E, D, 0.016, finish("quay", "fbddad", "Paved"), "Pavers", 3.425)
    b.barrier((0, 0, -0.106), (2 * E, 2 * D, 0.238))
    fill(b, -7.562, D, 6.953, 20.5, 0.001, finish("quay", "d0976e", "Paved"), "Porch", 3.08)
    b.barrier((-0.304, 17.449, -0.114), (14.515, 6.111, 0.224))
    for x in (-6.292, 6.292):
        b.box((x, D + 3.03, 0.005), (0.163, 6.023, 0.013), CORN, name="Inlay")
        b.box((x * 0.367, 6.796, 0.018), (0.092, 15.018, 0.013), GOLD, name="Inlay")
    for j in [-1, 1]:
        b.box((-0.346, 1.862 * j, 0.018), (12.544, 0.093, 0.012), GOLD, name="Inlay")
    b.save(poses=[FRONT], ambient=False)


def pillar(b, x, y, h):
    b.disc((x, y, h * 0.5), 0.247, h, CORN, 16, r2=0.205, name="Pier")
    b.barrier((x, y, h * 0.5), (0.489, 0.489, h))
    b.box((x, y, 0.342), (0.872, 0.872, 0.673), STONE, 0.05, "Plinth")
    for z, r, d, skin in [
        (0.714, 0.437, 0.113, CHALK),
        (0.881, 0.343, 0.198, CORN),
        (1.147, 0.281, 0.055, GOLD),
        (h - 0.721, 0.257, 0.062, GOLD),
        (h - 0.405, 0.319, 0.337, CHALK),
        (h - 0.212, 0.443, 0.139, STONE),
    ]:
        b.disc((x, y, z), r, d, skin, 16, name="Collar")
    b.box((x, y, h - 0.092), (0.914, 0.914, 0.184), CHALK, 0.02, "Abacus")


def frontage():
    b = Block("LibraryPorch", "Folio")
    b.wall((0, D, 6.341), (2 * E, 0.442, 4.116), RED, name="Attic")
    b.box((0, D + 0.251, 7.146), (2 * E + 0.57, 0.321, 0.215), CHALK, name="Belt")
    for s in (-1, 1):
        for x in (2.239 * s, 5.802 * s):
            pillar(b, x, D + 2.281, 5.585)
        b.wall((s * 1.853, D, 2.178), (0.491, 0.609, 4.324), CHALK, name="Reveal")
        b.wall((s * 6.221, D, 2.181), (1.243, 0.44, 4.351), RED, name="Quoin")
        b.wall((s * 3.793, D, 0.504), (3.59, 0.489, 0.97), CORN, name="Brickwork")
        b.barrier((s * 3.797, D, 2.556), (3.659, 0.213, 3.218))
        b.box((s * 3.815, D, 2.633), (3.611, 0.032, 3.324), PANE, name="Window")
        for i in range(6):
            x = s * (2.022 + i * 0.726)
            b.box((x, D, 2.571), (0.097, 0.243, 3.521), BRONZE, name="Mullion")
        for z in (1.016, 3.194, 4.244):
            b.box((s * 3.824, D, z), (3.694, 0.248, 0.095), BRONZE, name="Rail")
        b.box((s * 1.591, D - 0.275, 2.142), (0.11, 0.217, 4.268), GOLD, name="Portal")
        b.box((s * 3.65, D + 0.242, 6.521), (6.022, 0.112, 0.891), CORN, name="Frieze")
        for j in range(13):
            b.box((s * (0.901 + 0.43 * j), D + 0.308, 6.52), (0.191, 0.027, 0.607), RED, name="Indent")
    b.box((0, D + 1.317, 5.766), (13.847, 3.122, 0.423), CORN, 0.059, "Porch")
    b.box((0, D + 1.316, 6.033), (14.147, 3.231, 0.163), CHALK, 0.038, "Drip")
    b.box((0, D + 2.787, 4.936), (4.95, 0.27, 1.296), GOLD, 0.036, "Sign")
    b.label_face("library", (0, D + 2.926, 4.936), (0, 1, 0), 4.823, 1.202)
    b.box((0, D - 0.251, 4.652), (5.461, 0.133, 0.798), DARK, 0.022, "Reading room")
    b.label_face("study", (0, D - 0.322, 4.652), (0, -1, 0), 5.305, 0.666)
    for x in (-4.184, 0, 4.184):
        b.disc((x, D + 1.023, 5.478), 0.445, 0.197, LAKE, 20, name="Cap")
        b.disc((x, D + 1.023, 5.353), 0.353, 0.097, LAMP, 20, name="Milk glass")
    for z, l, w, h, c in [
        (7.612, 13.887, 0.598, 0.234, CORN),
        (7.936, 14.343, 0.761, 0.429, RED),
        (8.21, 14.447, 0.914, 0.223, CHALK),
    ]:
        b.box((0, D, z), (l, w, h), c, name="Parapet")
    b.shape(
        [(-7.409, D - 0.316, 8.306), (0, D - 0.316, 10.488), (7.409, D - 0.316, 8.306)],
        (0, 0.827, 0),
        CORN,
        "Pediment",
    )
    b.shape(
        [(-5.874, D + 0.511, 8.553), (0, D + 0.511, 10.199), (5.874, D + 0.511, 8.553)],
        (0, 0.078, 0),
        NAVY,
        "Field",
    )
    # Emblem of an open book with a pair of gulls.
    for s in (-1, 1):
        b.shape(
            [
                (0, D + 0.621, 8.749),
                (s * 1.294, D + 0.621, 9.016),
                (s * 1.294, D + 0.621, 9.586),
                (0, D + 0.621, 9.263),
            ],
            (0, 0.045, 0),
            GOLD,
            "Book",
        )
        b.tube(
            [(0, D + 0.606, 8.621), (s * 1.533, D + 0.606, 8.947), (s * 1.533, D + 0.606, 9.382)],
            0.045,
            CHALK,
            "Binding",
            7,
        )
        for j in range(3):
            x = s * (2.033 + j * 0.68)
            b.tube(
                [
                    (x - 0.237, D + 0.613, 9.202 - j * 0.153),
                    (x, D + 0.613, 9.069 - j * 0.153),
                    (x + 0.23, D + 0.613, 9.232 - j * 0.153),
                ],
                0.04,
                CHALK,
                "Gull",
                6,
            )
    b.save(poses=[FRONT], shadow=True)


def shell():
    b = Block("BookHall", "Folio")
    b.wall((0, -D, H / 2), (2 * E, 0.478, H), RED, name="Archive wall")
    b.box((0, -D + 0.297, H / 2), (2 * E, 0.158, H), STUCCO, name="Plaster")
    b.box((0, -D + 0.426, 5.727), (7.882, 0.217, 4.102), BRONZE, 0.059, "Mural")
    b.label_face("railview", (0, -D + 0.54, 5.727), (0, 1, 0), 7.646, 3.828)
    for s in [-1, 1]:
        x = (E - 0.228) * s
        b.wall((x, 0, H - 0.39), (0.456, 2 * D, 0.78), RED, name="Frieze")
        b.box((x, 0, H - 0.092), (0.77, 2 * D + 0.416, 0.245), CHALK, name="Drip")
        b.box((x, 0, 7.681), (0.72, 2 * D, 0.169), CORN, name="Beam")
        for j in range(-4, 5):
            y = j * 3.16
            # The cross passage faces the conservatory's eastern portal.
            door = not j and s < 0
            if door:
                b.wall((x, 0, 4.181), (0.46, 3.17, 1.332), RED, name="Door")
                b.box((x - 0.316, 0, 3.895), (0.274, 4, 0.999), GOLD, name="Side entrance")
                b.label_face("library", (x - 0.456, 0, 3.895), (-1, 0, 0), 3.851, 0.973)
                for d in (-1, 1):
                    b.box((x, d * 1.417, 1.796), (0.826, 0.169, 3.601), GOLD, name="Stile")
            else:
                b.wall((x, y, 2.394), (0.459, 3.163, 4.787), RED, name="Wall")
                b.box((x - 0.261 * s, y, 2.385), (0.077, 3.161, 4.77), STUCCO, name="Interior")
                b.box((x + 0.278 * s, y, 0.604), (0.206, 3.17, 1.207), STONE, name="Water table")
                b.box((x + 0.279 * s, y, 2.891), (0.147, 2.332, 2.956), CORN, name="Recess")
                b.box((x + 0.36 * s, y, 2.891), (0.044, 2.146, 2.765), PLUM, name="Panel")
                if s < 0:
                    b.box((x - 0.407, y, 2.881), (0.089, 1.796, 2.169), NAVY, name="Artwork")
                    b.label_face(
                        "cover" + str((j - 1 if j > 0 else j) % 4), (x - 0.456, y, 2.882), (-1, 0, 0), 1.317, 2.016
                    )
            b.box((x, y, 4.839), (0.694, 3.221, 0.273), CHALK, name="Sill")
            b.box((x, y, 6.247), (0.039, 3.161, 2.713), PANE, name="High window")
            b.barrier((x, y, 6.256), (0.401, 3.16, 2.711))
            for k in range(3):
                b.box((x, y + 0.722 * (k - 1), 6.244), (0.196, 0.086, 2.711), LAKE, name="Mullion")
            b.box((x, y, 6.889), (0.161, 3.161, 0.109), LAKE, name="Transom")
        for j in range(10):
            y = (j - 4.5) * 3.16
            b.wall((x, y, H / 2), (0.72, 0.364, H), CORN, name="Engaged column")
            for z in (0.42, 4.724, 7.5):
                b.box((x, y, z), (0.817, 0.481, 0.402), STONE, 0.012, "Base", segs=1)
            b.box((x - 0.36 * s, y, 5.291), (0.301, 0.483, 0.311), DARK, name="Bracket")
            b.disc((x - 0.498 * s, y, 5.582), 0.132, 0.372, LAMP, 10, name="Lantern")
            b.disc((x - 0.498 * s, y, 5.812), 0.24, 0.128, GOLD, 10, name="Shade", r2=0.114)
        # Hipped side ceilings leave a long clear strip down the middle.
        b.box((s * 4.635, 0, 8.293), (4.225, 28.57, 0.227), STUCCO, name="Plaster")
        b.mesh(
            [(s * 2.57, -D, 8.422), (s * 2.57, D, 8.422), (0, D, 9.913), (0, -D, 9.913)],
            [(0, 1, 2, 3)],
            PANE,
            "Skylight",
        )
        for j in range(3):
            b.box((s * (2.57 - j * 0.854), 0, 8.422 + j * 0.497), (0.122, 2 * D, 0.147), LAKE, name="Glazing bar")
    for j in range(19):
        y = (j - 9) * 1.58
        if j % 2 == 0:
            b.box((0, y, 8.112), (13.026, 0.231, 0.312), DARK, name="Tie")
            for s in [-1, 1]:
                b.rod((s * 6.339, y, 6.742), (s * 4.998, y, 8.107), 0.121, OAK, "Corbel", 8)
                b.rod((0, y, 9.901), (s * 2.571, y, 8.179), 0.072, BRONZE, "Brace", 6)
        for s in (-1, 1):
            b.rod((s * 2.581, y, 8.394), (0, y, 9.961), 0.074, LAKE, "Rafter", 7)
    b.box((0, 0, 9.939), (0.174, 28.854, 0.195), LAKE, name="Ridge")
    for y in (-D, D):
        b.mesh([(-2.641, y, 8.374), (2.641, y, 8.374), (0, y, 9.916)], [(0, 1, 2)], PANE, "End")
    for j in [-3, -1, 1, 3]:
        y = 3.16 * j
        b.rod((0, y, 7.971), (0, y, 5.752), 0.046, GOLD)
        b.spin(
            (0, y, 5.542),
            [(0.814, 0.06), (0.831, 0.127), (0.32, 0.349), (0.13, 0.436), (0.061, 0.652)],
            LAKE,
            "Pendant",
            24,
        )
        b.disc((0, y, 5.607), 0.811, 0.086, GOLD, 24, name="Rim")
        b.disc((0, y, 5.559), 0.709, 0.031, LAMP, 24, name="Milk glass")
        for s in [-1, 1]:
            b.rod((s * 2.555, y, 7.991), (0, y, 6.602), 0.023, GOLD, name="Cable")
    b.lamp((0, 7.32, 3.247), 653, 9.183)
    b.lamp((0, -6.461, 3.22), 512, 9.018)
    b.save(poses=[FRONT], shadow=True)
