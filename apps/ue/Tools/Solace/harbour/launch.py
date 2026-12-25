"""Mirrored West Pier and Egret landing. Permanent apron aligned to the launch at both ends."""

from math import atan2, cos, sin, pi, degrees, hypot
from atelier import Block, finish, glow, metal
from swift import PORT, ISLE, HEIGHT, HULL, SEA, WHITE, GUARD, SLIP, WOOD, IVORY, MINT, KEEL
from tower import BRASS, LAMP, PEARL, STEEL
from cove import CHALK
from street import fill

# +X away from the water at each landing. Coordinates in the vessel's height datum.
LANDINGS = [(PORT + 5.17, 0, HEIGHT), (ISLE - 5.17, 0, HEIGHT, 180, 1)]
PIER = 4.81
TOP = 0.702
BEND = 5.71
END = 11.94
LENGTH = END - BEND
GRADE = atan2(TOP, LENGTH)
GOLD = finish("satin", "efad48", "Metal")


def bridge():
    b = Block("LandingStage", "Swift")
    b.box((2.822, 0, -0.132), (5.776, 9.62, 0.253), HULL, 0.027, "Apron")
    b.barrier((2.822, 0, -0.127), (5.776, 9.62, 0.254))
    for i in range(20):
        b.box((0.086 + 0.288 * i, 0, -0.033), (0.283, 9.572, 0.066), SLIP, 0.004, "Deck board", segs=1)
    b.barrier(
        (0.5 * (END + BEND), 0, TOP * 0.5 - 0.154 / cos(GRADE)),
        (hypot(LENGTH, TOP), 9.62, 0.308),
        (degrees(GRADE), 0, 0),
    )
    b.box(
        (0.5 * (END + BEND), 0, TOP * 0.5 - 0.20 / cos(GRADE)),
        (hypot(LENGTH, TOP), 9.612, 0.28),
        HULL,
        name="Girder",
        rot=(0, -degrees(GRADE), 0),
    )
    for i in range(23):
        x = BEND + (i + 0.5) * LENGTH / 23
        z = (x - BEND) * TOP / LENGTH
        b.box(
            (x, 0, z - 0.039 / cos(GRADE)),
            (hypot(LENGTH, TOP) / 23 - 0.004, 9.572, 0.078),
            SLIP,
            0.005,
            "Shoe",
            rot=(0, -degrees(GRADE), 0),
            segs=1,
        )
    b.box((0.061, 0, 0.004), (0.211, 1.839, 0.013), "ffbc47", name="Caution")
    b.label_face("gap", (0.38, 0, 0.011), (0, 0, 1), 1.338, 0.334, rotate=180)
    for side in (-1, 1):
        y = side * 4.707
        b.barrier((2.811, y, 1.324), (5.712, 0.156, 2.76))
        b.barrier(((END + BEND) * 0.5, y, 1.48), (6.347, 0.159, 3.457))
        b.barrier((0.073, side * 2.807, 1.298), (0.164, 3.768, 2.73))
        for i in range(7):
            x = 0.097 + (BEND - 0.097) * i / 3 if i <= 3 else BEND + (LENGTH - 0.052) * (i - 3) / 3
            z = max(0, (x - BEND) * TOP / LENGTH)
            b.disc((x, y, z * 0.5 - 0.287), 0.137, 3.102 + z, WOOD, 10, name="Post")
            b.disc((x, y, z + 1.229), 0.165, 0.128, GOLD, 10, name="Boss")
            if i in (0, 3, 6):
                b.disc((x, y, z + 1.529), 0.096, 0.606, HULL, 8, name="Mount")
                b.ball((x, y, z + 1.967), 0.214, LAMP, "Beacon")
            if i in (0, 3) and side == 1:
                b.rod((x, -4.71, -0.443), (x, 4.71, -0.443), 0.184, HULL, "Bearer", 8)
        b.disc((0.094, side * 2.48, -0.29), 0.13, 3.042, WOOD, 10, name="Post")
        for h in (0.191, 0.571, 1.057):
            b.rod((0.09, y, h), (BEND, y, h), 0.049, SEA, "Fence", 8)
            b.rod((BEND, y, h), (END, y, h + TOP), 0.049, SEA, "Fence", 8)
            b.rod((0.09, side * 2.065, h), (0.091, y, h), 0.049, SEA, "Head", 8)
        # Parallel threshold protects access when the vessel is at the opposite station.
        for j in (0.974, 2.061):
            b.box((0.089, side * j, 1.308), (0.184, 0.114, 2.713), IVORY, 0.017, "Guide")
            b.box((0.089, side * j, 0.451), (0.229, 0.149, 0.835), SEA, 0.021, "Socket")
        b.box((0.08, side * 1.522, 1.171), (0.239, 1.192, 0.072), HULL, 0.021, "Cap rail")
        b.box((0.167, side * 1.533, 0.571), (0.05, 1.112, 0.993), SEA, 0.014, "Panel")
        b.roundel("egret", (0.199, 1.523 * side, 0.63), (1, 0, 0), 0.386)
        # Herringbone direction bands and the covered waiting area.
        for i in range(5):
            x = 6.28 + i * 1.217
            z = TOP * (x - BEND) / LENGTH + 0.009
            b.box((x, side * 2.41, z), (0.464, 0.114, 0.017), GOLD, name="Mark", rot=(0, -degrees(GRADE), 0))
        for x in (1.038, 5.163):
            b.wall((x, 3.883 * side, 1.512), (0.218, 0.211, 3.304), HULL, 0.023, "Column")
            b.box((x, 3.883 * side, 0.238), (0.311, 0.309, 0.458), GOLD, 0.015, "Shoe")
            b.rod((x, side * 3.89, 2.281), (x, side * 3.119, 3.017), 0.066, SEA, "Knee")
        b.wall((3.171, side * 3.479, 0.224), (2.921, 0.582, 0.449), HULL, 0.032, "Waiting")
        for i in range(5):
            b.box((3.171, side * (3.16 + 0.14 * i), 0.47), (3.029, 0.124, 0.08), SLIP, 0.019, "Seat")
        for j in (-1, 1):
            b.box((3.171 + j * 1.278, side * 3.799, 0.69), (0.061, 0.095, 0.735), SEA, name="Support")
        for i in range(3):
            b.box((3.171, side * 3.713, 0.624 + i * 0.171), (2.889, 0.094, 0.141), SLIP, 0.019, "Back")
        b.barrier((3.171, side * 3.721, 0.718), (2.91, 0.182, 0.716))
        b.rod((2.997, 1.884 * side, 3.022), (2.997, 1.884 * side, 2.754), 0.021, HULL, "Wire", 7)
        b.disc((2.997, 1.884 * side, 2.685), 0.245, 0.192, LAMP, 12, name="Pendant", r2=0.082)
    b.box((0.083, 0, 2.642), (0.241, 4.283, 0.386), HULL, 0.036, "Head")
    b.label_face("embark", (0.215, 0, 2.638), (1, 0, 0), 1.41, 0.347)
    b.label_face("alight", (-0.046, 0, 2.638), (-1, 0, 0), 1.41, 0.347)
    b.box((2.932, 0, 3.036), (5.447, 8.733, 0.193), WHITE, 0.063, "Roof")
    for side in (-1, 1):
        b.box((2.931, 2.152 * side, 3.481), (5.748, 4.579, 0.189), SEA, 0.063, "Tile", rot=(-10 * side, 0, 0))
        for k in range(12):
            b.box(
                (0.258 + k * 0.487, 2.165 * side, 3.591),
                (0.041, 4.527, 0.041),
                MINT,
                name="Batten",
                rot=(-10 * side, 0, 0),
            )
        for x in (0.176, 5.667):
            b.box((x, side * 2.178, 3.462), (0.243, 4.625, 0.228), HULL, name="Trim", rot=(-10 * side, 0, 0))
    b.box((2.927, 0, 3.906), (5.937, 0.167, 0.211), HULL, 0.024, "Ridge")
    b.wall((5.214, -2.443, 1.239), (0.279, 1.725, 2.44), SEA, 0.038, "Information")
    b.label_face("map", (5.363, -2.443, 1.475), (1, 0, 0), 1.613, 1.613)
    b.label_face("map", (5.069, -2.443, 1.475), (-1, 0, 0), 1.613, 1.613)
    b.lamp((3.14, 0, 2.56), 81, 5.11, (1, 0.871, 0.643))
    b.save(poses=LANDINGS, shadow=True)


def flags():
    b = Block("FerrySign", "Swift")
    # Different directions on each of the two identical stations.
    for k, x in enumerate((PORT + 5.17, ISLE - 5.17)):
        s = 1 - 2 * k
        b.box((x + s * 5.186, 0, 2.784), (0.184, 3.333, 0.888), GOLD, 0.066, "Sign")
        b.label_face("toTown" if k else "toIsle", (x + s * 5.288, 0, 2.784), (s, 0, 0), 3.169, 0.792)
        b.label_face("toIsle" if k else "toTown", (x + s * 5.083, 0, 2.783), (-s, 0, 0), 3.169, 0.792)
    b.save(poses=[(0, 0, HEIGHT)])
