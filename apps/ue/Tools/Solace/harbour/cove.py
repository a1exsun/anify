"""A continuous sandy approach between the harbour walls, the tide and access to Sun Pier."""

from math import sin, cos, pi, atan, atan2, degrees, hypot
from random import Random
from mathutils import Vector
from atelier import Block, finish, metal, glow, tint
from tower import DOWN as Z, BRASS, SABLE, LAMP
from street import fill, patch
import lib

PIER = 71.5
WEST, EAST = 56.82, 90.42
GRADE = 0.095
SHORE = -0.016
SEA = SHORE - 20 * GRADE
NAVY = metal("16354a")
TURQUOISE = metal("1e747a")
RED = "d04c36"
STONE = finish("limestone", "b99a72")
ROCK = finish("render", "5c6663")
CHALK = finish("limestone", "fae7bb")
SAIL = "fff2c8"
TIMBER = finish("oak", "77472d")


def level(y):
    return SHORE - GRADE * (y - 57)


def ocean():
    b = Block("Ocean")
    tide = finish("plain", "469da2", "Tide")
    # Keep the moving band dense only where a breaking wave touches sand.
    for x0, y0, x1, y1 in [
        (-633, -595, 727, 69),
        (-633, 85, 727, 595),
        (-633, 69, 54.5, 85),
        (92.5, 69, 727, 85),
    ]:
        patch(b, x0, y0, x1, y1, SEA, tide, "Offshore")
    b.dress(
        lib.surface(lambda u, v: (54.5 + u * 38, 69 + v * 16, SEA), 94, 68, "Blank", uv=True), tide, "Inshore", True
    )
    b.save(poses=[(0, 0, Z)], ambient=False)


def terrace():
    b = Block("Strand", "Coast")
    # Place a single ramp tangent to the entire beach so no tread touches the moving sea.
    theta = atan(GRADE)
    b.barrier(
        ((WEST + EAST) / 2, 69, level(69) - 0.16 / cos(theta)),
        (24 / cos(theta), EAST - WEST, 0.32),
        (-degrees(theta), 90, 0),
    )
    rng = Random(4020)
    for j in range(8):
        y = 57 + 3 * j
        for i in range(11):
            x = WEST + i * (EAST - WEST) / 11
            # Weakly varying damp edge, painted in vertex multipliers across a common sand texture.
            ob = patch(
                b,
                x,
                y,
                x + (EAST - WEST) / 11,
                y + 3,
                level(y),
                finish("strand", "ffffff", "Paved"),
                "Beach",
                slope=(0, -3 * GRADE),
                flip=rng.random() < 0.5,
            )
            mesh = ob.data
            for loop in mesh.loops:
                p = mesh.vertices[loop.vertex_index].co
                wet = max(0, min(1, (p.y - 71.59 - 0.37 * cos(p.x * 1.444)) / 4.7))
                mesh.color_attributes["Pigment"].data[loop.index].color = (
                    1 - 0.366 * wet,
                    1 - 0.352 * wet,
                    1 - 0.304 * wet,
                    1.0,
                )
    # Stay on the wading side of the line of buoys.
    # The pier deck is walkable between the two skirts, well above sea level.
    for lo, hi in ((WEST, PIER - 2.817), (PIER + 2.817, EAST)):
        b.barrier(((lo + hi) / 2, 79.44, 0.18), (hi - lo, 0.144, 6.119))
    # Revetments keep the public footway and first deck separate from the cove.
    for x, s in [(WEST, -1), (EAST, 1)]:
        b.wall((x + 0.182 * s, 70.49, -1.372), (0.364, 27.019, 2.673), ROCK, name="Embankment")
        for j in range(18):
            y = 57.75 + j * 1.5
            for i in range(6):
                if level(y + 1.5) > -0.365 * i:
                    continue
                b.box(
                    (x + 0.048 * s, y, -0.211 - 0.357 * i),
                    (0.236, 1.49, 0.346),
                    STONE if j % 3 else ROCK,
                    0.009,
                    "Ashlar",
                    segs=1,
                )
            b.box((x + 0.162 * s, y, 0.051), (0.496, 1.495, 0.124), CHALK, 0.019, "Capstone", segs=1)
        b.barrier((x + 0.162 * s, 70.54, 1.476), (0.309, 26.87, 3.118))
        for j in range(13):
            y = 58.48 + j * 2.08
            b.disc((x + 0.144 * s, y, 0.599), 0.065, 1.061, NAVY, 10, name="Standard")
            b.ball((x + 0.144 * s, y, 1.147), 0.09, BRASS, "Head")
        for z in [0.428, 0.752, 1.112]:
            b.rod((x + 0.144 * s, 58.48, z), (x + 0.144 * s, 83.69, z), 0.037 if z > 1 else 0.022, NAVY, "Stay")
    b.save(poses=[(0, 0, Z)], ambient=False)


def floats():
    b = Block("Floats", "Coast")
    for x0, x1, n in [(57.218, 68.353, 10), (74.647, 90.04, 14)]:
        for j in range(n + 1):
            x = x0 + (x1 - x0) * j / n
            y = 79.072
            b.disc((x, y, SEA + 0.049), 0.105, 0.258, SAIL, 10, (0, 90, 0), "Buoy")
            for s in (-1, 1):
                b.disc((x + 0.084 * s, y, SEA + 0.049), 0.108, 0.061, RED, 10, (0, 90, 0), "Stripe")
            if j % 5 == 0 or j == n:
                b.disc((x, y, -1.747), 0.054, 1.117, NAVY, 10, name="Post")
                b.disc((x, y, -1.247), 0.056, 0.089, SAIL, 10, name="Sleeve")
                b.ball((x, y, -1.154), 0.087, RED, "Marker")
        b.rod((x0, 79.072, SEA + 0.049), (x1, 79.072, SEA + 0.049), 0.029, SAIL, "Lifeline", 6)
        left = 0.21 * x0 + 0.79 * x1
        b.disc((left, 79.072, -1.54), 0.049, 1.291, NAVY, 10, name="Pole")
        b.box((left, 79.072, -0.85), (1.111, 0.073, 0.59), SAIL, 0.031, "Warning")
        b.label_face("guard", (left, 79.034, -0.85), (0, -1, 0), 1.067, 0.534)
    b.save(poses=[(0, 0, Z)])


def seawall():
    b = Block("Breakwater")
    # Hold up the ends of the three roads. Only the middle of the south edge admits water.
    for x0, x1 in [(-20, WEST + 0.05), (EAST - 0.05, 150)]:
        b.box(((x0 + x1) / 2, 83.832, -1.816), (x1 - x0, 0.447, 3.268), ROCK, name="Cutwater")
        for j in range(3):
            b.box(((x0 + x1) / 2, 84.076, -0.554 - j * 0.603), (x1 - x0, 0.094, 0.052), STONE, name="Joint")
        n = round((x1 - x0) / 3.29)
        for j in range(n):
            x = x0 + (j + 0.5) * (x1 - x0) / n
            b.box((x, 83.918, -0.02), ((x1 - x0) / n - 0.009, 0.591, 0.458), STONE, 0.023, "Stone", segs=1)
            b.box((x, 83.918, 0.25), ((x1 - x0) / n - 0.004, 0.659, 0.13), CHALK, 0.023, "Coping", segs=1)
            b.box((x, 83.917, 0.678), (0.224, 0.263, 0.891), NAVY, 0.02, "Iron", segs=1)
            b.box((x, 83.917, 1.112), (0.276, 0.292, 0.121), TURQUOISE, 0.017, "Cast cap", segs=1)
        for z in (0.484, 0.73, 1.02):
            b.rod((x0, 83.918, z), (x1, 83.918, z), 0.038, NAVY, "Rail")
    for x in (-20, 150):
        b.box((x, 0, -1.714), (0.361, 168, 3.116), ROCK, name="Course")
    b.box((65, -84, -1.714), (170, 0.361, 3.116), ROCK, name="Course")
    b.save(poses=[(0, 0, Z)], ambient=False)
