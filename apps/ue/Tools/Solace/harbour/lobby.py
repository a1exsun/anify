"""Solace street hall. Ground datum shared by the street and retail arcades."""

from math import pi, cos, sin
from atelier import Block, finish, metal, glow, TEAL, CREAM, GOLD, INK, OAK, BRONZE, WINE, WHITE
from tower import DOWN, PEARL, PAPER, OCHRE, SABLE, JADE, FLOOR, LAMP, BRASS, STEEL


def shell():
    b = Block("Atrium")
    z = DOWN
    # The foyer, through-car sill and street align, avoiding a step on either side.
    b.barrier((28.36, -0.23, z - 0.14), (12.4, 15.6, 0.28))
    b.box((28.36, -0.23, z - 0.151), (12.40, 15.60, 0.28), JADE, name="Bedding")
    for i in range(10):
        for j in range(12):
            x, y = 22.78 + i * 1.24, -7.38 + j * 1.3
            color = ("f9edda", "ede6d6", "f7e9d6", "f3e9d2")[(i * 5 + j * 13 + i * j) % 4]
            b.box(
                (x, y, z - 0.016),
                (1.236, 1.296, 0.032),
                finish("limestone", color, "Paved"),
                0.002,
                "Paving",
                segs=1,
            )
    for side in (-1, 1):
        for d, w, skin in ((2, 0.103, JADE), (2.072, 0.016, BRASS), (2.121, 0.012, JADE)):
            b.box((28.36, -0.23 + side * d, z + 0.001), (12.397, w, 0.002), skin, name="Runway")
    b.wall((28.36, -0.23, z + 6.11), (12.4, 15.6, 0.22), PAPER, name="Roof")
    for side in (-1, 1):
        b.wall((28.36, -0.23 + side * 7.90, z + 3), (12.8, 0.2, 6), PAPER)
    # Return edges around the mouth of the stair and express hall.
    for y, d in ((-4.985, 6.09), (6.535, 2.07)):
        b.wall((22.06, y, z + 3), (0.2, d, 6), PEARL)
    b.wall((22.202, 1.78, z + 4.52), (0.082, 7.44, 2.96), PAPER)
    b.wall((22.16, -0.23, z + 2.995), (0.1, 3.42, 0.09), OCHRE)
    # The doors open onto a recessed portico. Glazing and side lights are separate.
    for side in (-1, 1):
        y = -0.23 + side * 4.72
        b.barrier((34.6, y, z + 3), (0.08, 6.16, 6))
        for i in range(5):
            yy = -0.23 + side * (1.64 + 1.53 * i)
            b.box((34.56, yy, z + 2.997), (0.184, 0.09, 5.994), TEAL, 0.008, "Mullion")
            b.box((34.457, yy, z + 2.997), (0.03, 0.031, 5.994), BRASS, name="Inlay")
        b.box((34.56, y, z + 0.172), (0.30, 6.16, 0.344), JADE, 0.012, "Plinth")
        b.box((34.56, y, z + 0.349), (0.34, 6.17, 0.042), BRASS, 0.008, "Drip")
        for h in (1.12, 1.2):
            b.box((34.57, y, z + h), (0.13, 6.16, 0.017), BRASS, name="Safety band")
        b.label_face("plain", (34.563, y, z + 1.737), (1, 0, 0), 6.144, 2.75, kind="Pane")
    b.label_face("plain", (34.563, -0.23, z + 4.531), (1, 0, 0), 15.54, 2.82, kind="Pane")
    for h in (3.13, 4.81, 5.936):
        b.box((34.56, -0.23, z + h), (0.194, 15.59, 0.126), TEAL, 0.006, "Transom")
    for side in (-1, 1):
        for i in range(3):
            y = -0.23 + side * (1.65 + i * 2.45)
            b.box((28.36, y, z + 5.90), (12.39, 0.265, 0.2), OCHRE, 0.012, "Ceiling beam")
            b.box((28.36, y, z + 5.79), (12.39, 0.18, 0.023), BRASS, 0.004, "Gilding")
    for x in (24.15, 28.36, 32.57):
        for side in (-1, 1):
            y = -0.23 + 3.87 * side
            b.barrier((x, y, z + 3), (0.654, 0.654, 6))
            b.disc((x, y, z + 3), 0.278, 6, PEARL, 32, name="Column")
            for h, r, d, skin in (
                (0.072, 0.446, 0.144, JADE),
                (0.18, 0.39, 0.072, BRASS),
                (0.608, 0.339, 0.79, JADE),
                (1.031, 0.343, 0.056, BRASS),
                (1.108, 0.31, 0.047, BRASS),
                (5.487, 0.321, 0.049, BRASS),
                (5.62, 0.366, 0.213, OCHRE),
                (5.75, 0.424, 0.048, LAMP),
                (5.91, 0.475, 0.198, BRASS),
            ):
                b.disc((x, y, z + h), r, d, skin, 24, name="Capital" if h > 3 else "Base", bevel=0.008)
            b.lamp((x, y - side * 1.4, z + 2.894), 163, 5.26)
    for side in (-1, 1):
        b.box((34.716, -0.23 + side * 1.65, z + 1.53), (0.086, 0.098, 3.06), TEAL, 0.014, "Guide")
    b.box((34.707, -0.23, z + 3.171), (0.237, 6.6, 0.243), TEAL, 0.015, "Operator")
    b.box((34.83, -0.23, z + 3.16), (0.014, 6.59, 0.021), BRASS, name="Cap")
    for x in (24.15, 32.57):
        b.lamp((x, -0.23, z + 2.26), 138, 5.08, (0.89, 0.968, 1))
    b.save(shadow=True)


def street_leaf():
    b = Block("StreetLeaf")
    for side in (-1, 1):
        b.box((0, 0.792 * side, 1.529), (0.078, 0.052, 3.038), TEAL, 0.004, "Stile")
        b.box((0, 0.762 * side, 1.529), (0.052, 0.012, 3.035), BRASS, 0.002, "Bead")
        b.label_face("plain", (0, side * 0.384, 1.552), (1, 0, 0), 0.773, 2.89, kind="Pane")
        b.label_face("solace", (side * 0.025, 0, 1.47), (side, 0, 0), 0.725, 0.241)
        b.box((side * 0.025, 0, 1.334), (0.004, 0.718, 0.012), BRASS, 0.001, "Leaf")
        for h in (1.12, 1.2):
            b.box((side * 0.021, 0, h), (0.004, 1.54, 0.017), BRASS, name="Band")
    for h in (0.089, 2.989):
        b.box((0, 0, h), (0.067, 1.552, 0.123), TEAL, 0.004, "Rail")
    b.box((0, 0, 0.16), (0.061, 1.518, 0.028), BRASS, 0.003, "Shoe")
    b.save(dynamic=True, ambient=False)
