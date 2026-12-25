"""Forty-eight terrazzo steps and a suspended gallery above the east forecourt."""

from math import atan2, degrees, hypot
from mathutils import Vector
from atelier import Block, finish, metal, glow, WHITE
from tower import PEARL, JADE, PAPER, BRASS, STEEL, LAMP, OCHRE, SABLE
from terminus import BASE, CHINA, SEA, BLUE, PANE, GREEN, IRON, SAND, CORN, LIME, BAND, PORTALS, LOFT, MASON
from reception import PATINA

Y = PORTALS[1]
DECK = 3.14
FLIGHT = 3.804
REST = 1.312
STEP = FLIGHT / 12
DROP = LOFT / 4
RISER = DROP / 12
ANGLE = degrees(atan2(DROP, FLIGHT))
TREAD = finish("terrazzo", "deceb0")
WOOD = finish("oak", "9a5336")
TEAL = metal("204444")
PIANO = "fff4d6"


def rail(b, start, end, n):
    origin = Vector(start)
    step = (Vector(end) - origin) / n

    def pt(i, h):
        return origin + i * step + Vector((0, 0, h))

    for i in range(n):
        for j in (0.25, 0.5, 0.75):
            b.rod(pt(i + j, 0.106), pt(i + j, 0.923), 0.017, GREEN, "Baluster", 6)
        b.rod(pt(i + 0.065, 0.249), pt(i + 0.48, 0.763), 0.014, BRASS, "Lattice", 6)
        b.rod(pt(i + 0.935, 0.249), pt(i + 0.52, 0.763), 0.014, BRASS, "Lattice", 6)
    for i in range(n):
        b.rod(pt(i, -0.088), pt(i, 1.079), 0.044, TEAL, "Newel", 8)
        b.disc(pt(i, 0.119), 0.089, 0.257, GREEN, 8, name="Foot")
        b.disc(pt(i, 0.928), 0.074, 0.08, BRASS, 8, name="Cap")
        b.ball(pt(i, 1.079), 0.077, BRASS, "Ball", 10, 5)
    for z, r, swatch in [(0.121, 0.041, TEAL), (0.89, 0.027, BRASS), (1.054, 0.059, WOOD)]:
        b.rod(pt(0, z), pt(n, z), r, swatch, "Handrail", 8)


def stairs():
    b = Block("Belvedere", "Rail")
    diag = hypot(FLIGHT, DROP)
    width = 3.484
    for i in range(4):
        x = DECK + i * (FLIGHT + REST)
        z = LOFT - i * DROP
        # Ramp collision keeps the camera gliding across each riser.
        b.barrier((x + FLIGHT * 0.5 - 0.019, Y, z - DROP * 0.5 - 0.083), (diag, width, 0.115), (-ANGLE, 0, 0))
        b.box(
            (x + FLIGHT * 0.5, Y, z - DROP * 0.5 - 0.283),
            (diag + 0.052, width, 0.285),
            CORN,
            name="Flight",
            rot=(0, ANGLE, 0),
        )
        for j in range(12):
            u = x + (j + 0.5) * STEP
            h = z - RISER * (j + 1)
            b.box((u, Y, h - 0.122), (STEP + 0.004, width, 0.241), SEA, name="Glazed riser")
            b.box((u + 0.015, Y, h - 0.025), (STEP + 0.034, width + 0.062, 0.05), TREAD, 0.006, "Tread", segs=1)
            b.box((u + STEP * 0.415, Y, h + 0.002), (0.035, width, 0.004), BRASS, name="Safety strip")
        for s in (-1, 1):
            y = Y + s * width * 0.5
            b.box(
                (x + FLIGHT * 0.5, y, z - DROP * 0.5 - 0.109),
                (diag + 0.061, 0.129, 0.365),
                GREEN,
                name="Stringer",
                rot=(0, ANGLE, 0),
            )
            b.barrier((x + FLIGHT * 0.5, y, z - DROP * 0.5 + 0.649), (diag + 0.123, 0.117, 1.664), (-ANGLE, 0, 0))
            rail(b, (x, y, z), (x + FLIGHT, y, z - DROP), 4)
            if i < 3:
                mid = x + FLIGHT + REST * 0.5
                b.barrier((mid, y, z - DROP + 0.781), (REST + 0.073, 0.123, 1.751))
                rail(b, (x + FLIGHT, y, z - DROP), (x + FLIGHT + REST, y, z - DROP), 1)
                b.box((mid, y, z - DROP - 0.102), (REST + 0.037, 0.145, 0.324), GREEN, name="Apron")
            else:
                b.disc((x + FLIGHT, y, 0.53), 0.091, 1.068, GREEN, 12, name="Post")
                b.disc((x + FLIGHT, y, 0.131), 0.174, 0.262, TEAL, 12, name="Base")
                b.ball((x + FLIGHT, y, 1.096), 0.136, BRASS, "Newel")
        if i < 3:
            u = x + FLIGHT + REST * 0.5
            top = z - DROP
            b.wall((u, Y, top - 0.145), (REST, width, 0.29), TREAD)
            for s in (-1, 1):
                y = Y + s * 1.474
                b.disc((u, y, top * 0.5 - 0.089), 0.184, top - 0.168, GREEN, 12, name="Column")
                b.barrier((u, y, top * 0.5), (0.412, 0.412, top))
                for h in (0.151, top - 0.441):
                    b.box((u, y, h), (0.523, 0.523, 0.311), LIME, 0.022, "Pad")
                    b.disc((u, y, h + 0.162), 0.254, 0.052, BRASS, 12, name="Cap")
                if i < 2:
                    b.rod((u, y, top - 1.489), (u - 1.121, y, top - 0.036), 0.081, TEAL, "Brace")
                    b.rod((u, y, top - 1.489), (u + 1.211, y, top - 0.588), 0.081, TEAL, "Brace")
        else:
            # Close off the very low space below the last flight.
            b.wall((x - 0.656, Y, 0.904), (REST, 3.294, 1.808), CHINA)
            b.shape(
                [(x, Y - 1.634, 0), (x, Y - 1.634, 1.816), (x + 3.287, Y - 1.634, 0)],
                (0, 3.268, 0),
                CHINA,
                "Spandrel",
            )
            for j in range(6):
                h = 1.816 - (j + 1) * 0.548 * DROP / FLIGHT
                if h > 0.01:
                    b.barrier((x + (j + 0.5) * 0.548, Y, h * 0.5), (0.548, 3.24, h))
            for s in (-1, 1):
                for j in range(5):
                    u = x + 0.338 + j * 0.403
                    h = 1.336 - j * 0.221
                    b.box((u, Y + s * 1.648, h * 0.5 + 0.042), (0.061, 0.035, h), GREEN, name="Bead")
    b.save(poses=[BASE], shadow=True)


def gallery():
    b = Block("Lookout", "Rail")
    x0 = -4.84
    depth = DECK - x0
    w = 11.664
    mid = (x0 + DECK) * 0.5
    b.wall((mid, Y, LOFT - 0.225), (depth, w, 0.45), TREAD)
    for s in (-1, 1):
        y = Y + s * (w * 0.5 - 0.121)
        b.box((mid, y, LOFT - 0.348), (depth + 0.266, 0.328, 0.623), GREEN, 0.029, "Apron")
        # The balcony rail turns the corner along the upper landing.
        rail(b, (DECK, y, LOFT), (DECK, Y + s * 1.742, LOFT), 4)
        b.barrier((DECK, Y + s * 3.729, LOFT + 0.757), (0.147, 3.979, 1.817))
        rail(b, (x0, y, LOFT), (DECK, y, LOFT), 7)
        b.barrier((mid, y, LOFT + 0.784), (depth, 0.154, 1.883))
        for x in (-3.742, 2.017):
            b.barrier((x, y, 4.044), (0.658, 0.62, 8.07))
            b.disc((x, y, 4.102), 0.223, 8.174, GREEN, 16, name="Column")
            for z, r, h, k in (
                (0.291, 0.425, 0.582, LIME),
                (0.681, 0.345, 0.224, SAND),
                (0.846, 0.297, 0.124, BRASS),
                (7.651, 0.29, 0.124, BRASS),
                (7.885, 0.432, 0.346, TEAL),
            ):
                b.disc((x, y, z), r, h, k, 12, name="Capital")
            b.rod((x, y, 6.292), (x, y - 1.884 * s, 7.895), 0.114, IRON, "Knee")
            b.rod((x, y, 6.81), (x + 1.211 * (1 if x < 0 else -1), y, 7.913), 0.095, IRON, "Support")
        for x in (-3.739, -1.213, 1.212):
            b.box((x, y, 9.994), (0.147, 0.166, 3.08), TEAL, name="Canopy uprights")
            b.box((x, y, 8.711), (0.334, 0.338, 0.372), BRASS, 0.021, "Cuff")
            b.rod((x, y, 10.515), (x, y - 1.114 * s, 11.533), 0.071, TEAL, "Brace")
    rail(b, (x0, Y - w / 2 + 0.119, LOFT), (x0, Y + w / 2 - 0.119, LOFT), 11)
    b.barrier((x0, Y, LOFT + 1.374), (0.163, w, 2.74))
    for x in (DECK, x0):
        for z, h, skin in ((8.18, 0.476, GREEN), (8.397, 0.084, BRASS), (8.032, 0.203, TEAL)):
            b.box((x, Y, z), (0.152, w + 0.06, h), skin, name="Apron")
    for i in range(7):
        x = x0 + i * depth / 6
        b.box((x, Y, 7.965), (0.123, w - 0.184, 0.271), TEAL, name="Cross beam")
        if x < 0:
            b.box((x, Y, 11.494), (0.161, w + 0.187, 0.241), GREEN, name="Purlin")
    for i in range(11):
        y = Y + (i - 5) * w / 11
        b.box((x0 / 2, y, 11.572), (-x0, w / 11 - 0.017, 0.048), PANE, name="Canopy")
        b.box((x0 / 2, y - w / 22, 11.565), (-x0, 0.063, 0.109), IRON, name="Fillet")
    b.box((x0, Y, 11.494), (0.18, w + 0.214, 0.439), GREEN, name="Eaves")
    b.box((x0 - 0.104, Y, 11.373), (0.055, w + 0.227, 0.087), BRASS, name="Drip rail")
    for j in (-1, 0, 1):
        b.disc((x0 + 0.694, Y + 3.435 * j, 11.157), 0.071, 0.649, IRON, 10, name="Drop")
        b.disc((x0 + 0.694, Y + 3.435 * j, 10.886), 0.314, 0.152, GREEN, 20, r2=0.101, name="Hood")
        b.disc((x0 + 0.694, Y + 3.435 * j, 10.789), 0.219, 0.065, LAMP, 16, name="Bulb")
    # A line of contrasting stone marks the overlook, not a platform for boarding.
    for j in range(16):
        b.box((x0 + 0.459, Y + (j - 7.5) * 0.698, LOFT + 0.002), (0.153, 0.67, 0.005), JADE, name="Edge")
    b.lamp((x0 + 0.44, Y, 10.662), 226, 6.141)
    b.save(poses=[BASE], shadow=True)
