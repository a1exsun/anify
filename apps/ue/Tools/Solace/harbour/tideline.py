"""Tideline surf club. Butterfly roof over a west veranda and a clear central aisle to the beach."""

from math import pi, cos, sin, atan, degrees
from atelier import Block, finish
from tower import DOWN as Z, BRASS, STEEL, LAMP
from street import fill
from cove import NAVY, TURQUOISE
from mango import VAN, CORN, ENAMEL

SURF = (82.891, 45.912, Z - 0.026)  # Raised boards sit 15 mm below the shared bake plane.
MICA = finish("tile", "1e5a62")
OCHRE = finish("oak", "c98042")
WALNUT = finish("oak", "915133")
PINE = finish("oak", "ffd396")
FIR = finish("oak", "206873")
MILK = "fff3ce"
CITRUS = "ffd55c"
REED = "e95e35"
TEAL = "40b4a5"
INK = "172f4c"
FOAM = "94d9d7"
MELON = "e07f7c"
COBALT = "225292"


def club():
    b = Block("Tideline", "Siesta")
    fill(b, -4.688, -6.222, 4.688, 6.222, 0.039, finish("oak", "cc985f", "Paved"), "Floor", 1.228)
    b.barrier((0, 0, -0.089), (9.376, 12.444, 0.256))
    b.box((0, 0, -0.057), (9.431, 12.468, 0.176), WALNUT, name="Base")
    for s in (-1, 1):
        b.box((s * 4.639, 0, 0.012), (0.129, 12.417, 0.074), CORN, name="Apron")
        b.box((0, s * 6.171, 0.013), (9.397, 0.122, 0.076), CORN, name="Apron")
    for y in (-5.995, -2.08, 2.08, 5.995):
        for s in [-1, 1]:
            x = s * 4.44
            b.wall((x, y, 1.771), (0.234, 0.255, 3.563), VAN, 0.019, "Piling")
            for h, a, d, c in [
                (0.339, 0.327, 0.585, FIR),
                (0.679, 0.348, 0.098, TURQUOISE),
                (3.18, 0.279, 0.135, ENAMEL),
            ]:
                b.box((x, y, h), (a, a, d), c, 0.015, "Cuff")
            b.rod((x, y, 2.729), (x - s * 0.812, y, 3.346), 0.071, OCHRE, "Brace", 7)
        b.box((0, y, 3.385), (9.691, 0.233, 0.241), WALNUT, 0.015, "Truss")
    for s in [-1, 1]:
        x = 2.692 * s
        # Raise the eaves on both sides, collect rain in the valley.
        pitch = -s * degrees(atan(0.167))
        for h, w, d, c in [(3.98, 5.533, 0.184, FIR), (4.134, 5.531, 0.145, MICA)]:
            b.box((x, 0, h), (w, 13.447, d), c, 0.024, "Slope", rot=(0, pitch, 0))
        for i in range(26):
            b.box((x, (i - 12.5) * 0.516, 4.224), (5.42, 0.069, 0.083), TURQUOISE, name="Batten", rot=(0, pitch, 0))
        for k in range(4):
            h = 0.167 * (k + 0.5) * 1.348
            b.box(((k + 0.5) * s * 1.348, 0, 3.411 + h), (0.169, 13.577, 0.226), CORN, name="Rafter")
        b.box((s * 5.393, 0, 4.491), (0.239, 13.619, 0.433), CITRUS, 0.053, "Flash")
        for y in (-6.73, 6.73):
            b.box((x, y, 4.028), (5.506, 0.214, 0.409), FIR, 0.038, "Fascia", rot=(0, pitch, 0))
        b.box((s * 4.423, 0, 3.782), (0.186, 12.68, 0.626), PINE, name="Beam")
        for y in (-4.069, 4.069):
            b.rod((s * 1.975, y, 3.824), (s * 1.975, y, 3.035), 0.013, NAVY, "Pendent")
            b.disc((s * 1.975, y, 2.986), 0.239, 0.183, TURQUOISE, 16, name="Shade", r2=0.109)
            b.ball((s * 1.975, y, 2.87), 0.132, LAMP, "Globe")
        # Rear wall louvres and return screens at the shelving bays
        b.wall((4.411, s * 3.981, 1.736), (0.207, 3.947, 3.459), FIR, 0.017, "Wall")
        b.wall((2.809, s * 5.977, 0.526), (3.27, 0.205, 0.988), FIR, 0.012, "Kicker")
        b.barrier((2.813, s * 5.991, 2.197), (3.256, 0.192, 2.629))
        for j in range(12):
            b.box(
                (2.812, s * 5.985, 1.12 + 0.188 * j), (3.262, 0.083, 0.221), VAN, name="Louvre", rot=(29 * s, 0, 0)
            )
        for x in (1.193, 2.714):
            b.box((x, s * 5.98, 1.751), (0.144, 0.278, 3.436), WALNUT, name="Mullion")
        b.box((-4.483, s * 4.03, 2.862), (0.171, 1.116, 0.748), CORN, 0.041, "Board")
        b.label_face("learn" if s == 1 else "rental", (-4.574, s * 4.03, 2.862), (-1, 0, 0), 0.936, 0.702)
        for k in (-1, 1):
            b.rod(
                (-4.444, s * 4.03 + 0.39 * k, 3.921), (-4.444, s * 4.03 + 0.39 * k, 3.173), 0.011, NAVY, "Hanger", 7
            )
        b.box((0, 6.064 * s, 3.133), (0.846, 0.156, 0.837), TURQUOISE, 0.103, "Surf club")
        b.roundel("wave", (0, 6.064 * s + 0.085 * s, 3.133), (0, s, 0), 0.389)
    b.box((-5.336, 0, 4.148), (0.249, 4.029, 1.121), PINE, 0.079, "Sign")
    b.label_face("tideline", (-5.465, 0, 4.148), (-1, 0, 0), 3.924, 0.981)
    b.wall((4.419, 0, 0.59), (0.178, 4.081, 1.158), VAN, name="Bench wall")
    b.box((4.394, 0, 1.217), (0.388, 4.12, 0.123), WALNUT, 0.012, "Sill")
    for i in range(9):
        b.box((4.421, (i - 4) * 0.458, 2.306), (0.183, 0.053, 2.09), VAN, 0.008, "Bars")
    b.barrier((4.423, 0, 2.24), (0.177, 4.165, 2.39))
    # Tide station stands broadside to the pier approach.
    b.wall((-4.379, -4.02, 1.334), (0.191, 2.487, 2.469), FIR, 0.051, "Report")
    b.box((-4.489, -4.019, 1.432), (0.06, 2.196, 1.934), CORN, 0.035, "Trim")
    b.label_face("report", (-4.525, -4.019, 1.432), (-1, 0, 0), 2.098, 1.836)
    b.lamp((0.347, -0.49, 2.94), 156, 7.12, (1, 0.92, 0.84))
    b.save(poses=[SURF], shadow=True)


def longboard(b, x, y, height, paint, secondary, index):
    # A domed deck, tight rails, a flat bottom and extra rocker near the nose.
    from atelier import tint

    def center(t):
        return x + t * 0.287 - 0.16 * t**7 - 0.043 * (1 - t) ** 4

    w = 0.286 + 0.025 * cos(index * 3)

    def width(t):
        return w * (sin(pi * (t + 0.089) / 1.089) ** (0.424 + 0.102 * sin(index)))

    def pt(t, theta):
        return (
            center(t) - (0.028 + 0.022 * sin(pi * t)) * cos(theta),
            y + width(t) * sin(theta),
            0.221 + t * height,
        )

    verts, faces, cols = [], [], []
    levels = [
        0,
        0.02,
        0.064,
        0.085,
        0.109,
        0.138,
        0.191,
        0.21,
        0.26,
        0.309,
        0.36,
        0.42,
        0.48,
        0.55,
        0.605,
        0.66,
        0.721,
        0.755,
        0.78,
        0.814,
        0.86,
        0.908,
        0.95,
        0.98,
        0.995,
        0.9997,
    ]
    n = 16
    for i, t in enumerate(levels):
        col = secondary if i in (2, 3, 6, 7) or index % 3 == 0 and 16 <= i < 20 else paint
        for j in range(n):
            angle = j * 2 * pi / n
            a = i * n + j
            v = i * n + (j + 1) % n
            verts.append(pt(t, angle))
            cols.append(tint(CITRUS if index % 2 == 0 and j % 8 == 4 else col))
            if i:
                faces.append((a - n, a, v, v - n))
    faces.extend((tuple(range(n)), tuple(reversed(range(len(verts) - n, len(verts))))))
    b.mesh(verts, faces, "ffffff", "Swallow", True, cols)
    for end in (0, pi):
        b.tube([pt(t, end) for t in levels], 0.007, MILK, "Stringer", 5)
    # Tail fin swept behind the board.
    b.shape(
        [
            (center(t) + dx, y - 0.014, 0.221 + t * height)
            for t, dx in ((0.036, 0.017), (0.018, 0.182), (0.061, 0.147), (0.131, 0.014))
        ],
        (0, 0.029, 0),
        INK,
        "Fin",
    )
    b.roundel("wave", (center(0.617) - 0.053, y, 0.221 + 0.617 * height), (-1, 0, 0.287 / height), 0.106)
    p = pt(0.068, 0)
    b.disc(p, 0.032, 0.022, NAVY, 9, (0, 90, 0), "Leash plug")


def longhouse():
    b = Block("Longboards", "Siesta")
    for side in (-1, 1):
        y = side * 3.997
        b.wall((3.766, y, 0.131), (1.093, 3.651, 0.179), OCHRE, 0.026, "Rack")
        b.barrier((3.78, y, 1.431), (1.03, 3.71, 2.461))
        b.box((4.242, y, 1.47), (0.211, 3.512, 0.214), VAN, 0.019, "Rail")
        for j in range(6):
            t = y + (j - 2.5) * 0.684
            b.rod((4.178, t, 1.46), (3.347, t, 1.46), 0.046, OCHRE, "Peg")
            b.rod((3.861, t, 1.46), (3.396, t, 1.46), 0.054, INK, "Foam")
            b.box((3.712, t, 0.235), (0.998, 0.061, 0.109), WALNUT, 0.009, "Stop")
        colours = (FOAM, REED, TEAL, MELON, CITRUS, COBALT)
        for i in range(5):
            t = y + (i - 2) * 0.684
            longboard(
                b,
                3.541,
                t,
                2.25 + 0.444 * cos(i * 1.52 + side),
                colours[i + int(side > 0)],
                MILK if i % 2 else INK,
                i + side,
            )
    # The street side of the lockers doubles as the junior board rack.
    b.wall((-4.283, 4.036, 0.131), (0.682, 2.788, 0.178), OCHRE, 0.023, "Junior rack")
    b.barrier((-4.286, 4.036, 1.056), (0.589, 2.721, 1.913))
    for j in range(5):
        y = 2.656 + j * 0.687
        b.rod((-3.988, y, 1.116), (-4.548, y, 1.116), 0.044, OCHRE, "Cradle")
        b.rod((-4.169, y, 1.116), (-4.534, y, 1.116), 0.051, NAVY, "Pad")
        if j < 4:
            longboard(b, -4.43, y + 0.344, 1.574 + j * 0.144, (MELON, CITRUS, FOAM, REED)[j], MILK, 6 + j)
    b.save(poses=[SURF])


def rubber(b, p):
    x, y, z = p
    # Life ring in four canvas quadrants with two loops of floating line
    for i in range(8):
        path = [
            (x, y + 0.368 * cos(pi * (i + j * 0.2) / 4), z + 0.368 * sin(pi * (i + j * 0.2) / 4)) for j in range(6)
        ]
        b.tube(path, 0.087, REED if i % 2 else MILK, "Ring", 9)
    b.tube(
        [
            (
                x,
                y + (0.472 + 0.035 * cos(pi * j * 0.25)) * cos(pi * j / 16),
                z + (0.472 + 0.035 * cos(pi * j * 0.25)) * sin(pi * j / 16),
            )
            for j in range(32)
        ],
        0.017,
        PINE,
        "Lifeline",
        6,
        True,
    )
    for s in [-1, 1]:
        b.rod((x + 0.052, y + 0.18 * s, z + 0.38), (x - 0.11, y + 0.18 * s, z + 0.427), 0.021, NAVY, "Clip", 8)


def clubroom():
    b = Block("Rental", "Siesta")
    # West end rentals. Keep a 2.5 m wide longitudinal route for people carrying boards.
    b.wall((-2.66, -3.619, 0.491), (2.766, 1.138, 0.913), FIR, 0.037, "Counter")
    b.box((-2.66, -3.619, 0.979), (2.908, 1.261, 0.122), PINE, 0.025, "Worktop")
    for j in range(16):
        x = -3.94 + j * 0.17
        b.box((x, -3.044, 0.494), (0.039, 0.037, 0.751), OCHRE, name="Batten")
    b.box((-2.66, -2.992, 0.514), (0.879, 0.089, 0.657), VAN, 0.021, "Badge")
    b.label_face("rental", (-2.66, -2.942, 0.514), (0, 1, 0), 0.793, 0.595)
    b.box((-3.51, -3.62, 1.152), (0.646, 0.439, 0.21), NAVY, 0.035, "Till")
    b.box((-3.51, -3.697, 1.372), (0.496, 0.152, 0.369), VAN, 0.027, "Screen", rot=(9, 0, 0))
    b.box((-3.507, -3.604, 1.371), (0.412, 0.037, 0.267), INK, 0.015, "Black glass", rot=(9, 0, 0))
    for j in range(4):
        b.box((-3.47, -3.579 + j * 0.007, 1.44 - j * 0.046), (0.275, 0.011, 0.012), FOAM, name="Figures")
    for k in range(5):
        b.box(
            (-1.692, -3.49, 1.067 + k * 0.029),
            (0.448, 0.333, 0.029),
            INK if k % 2 else MILK,
            0.007,
            "Ledger",
            rot=(0, 0, k * 3 - 6),
            segs=1,
        )
    b.label_face("wave", (-1.692, -3.49, 1.201), (0, 0, 1), 0.38, 0.285, rotate=96)
    b.disc((-2.511, -3.358, 1.061), 0.129, 0.044, WALNUT, 18, name="Pad")
    b.ball((-2.511, -3.358, 1.108), (0.097, 0.097, 0.085), BRASS, "Bell")
    b.disc((-2.511, -3.358, 1.206), 0.035, 0.032, NAVY, 12, name="Bell button")
    for i in range(4):
        y = -1.556 + i * 0.281
        b.disc((-3.819, y - 3.73, 0.478), 0.126, 0.876, ENAMEL, 12, name="Dive cylinder")
        b.ball((-3.819, y - 3.73, 0.893), (0.126, 0.126, 0.12), ENAMEL, "Dome")
        b.disc((-3.819, y - 3.73, 0.55), 0.13, 0.126, CITRUS, 12, name="Mark")
        b.rod((-3.819, y - 3.73, 1.0), (-3.819, y - 3.73, 1.066), 0.036, STEEL, "Valve")
        b.disc((-3.819, y - 3.73, 1.089), 0.082, 0.036, INK, 8, name="Grip")
    b.barrier((-3.82, -4.848, 0.564), (0.259, 1.128, 1.116))
    # Secure changing lockers and slatted bench with heaps of dry bath towels.
    b.wall((-3.673, 3.991, 1.156), (0.756, 3.269, 2.236), FIR, 0.027, "Lockers")
    for i in range(6):
        y = 2.655 + i * 0.534
        for j in range(2):
            z = 0.658 + 1.048 * j
            skin = (TEAL, FOAM, "f49064", CITRUS)[(i + 2 * j) % 4]
            b.box((-3.287, y, z), (0.07, 0.504, 1.026), skin, 0.016, "Locker")
            b.box((-3.226, y + 0.16, z), (0.086, 0.045, 0.133), NAVY, 0.012, "Latch")
            b.disc((-3.172, y + 0.16, z), 0.019, 0.028, BRASS, 8, (0, 90, 0), "Keyhole")
            for k in range(3):
                b.box((-3.243, y, z + 0.272 + 0.059 * k), (0.024, 0.272, 0.016), INK, 0.006, "Vent", segs=1)
    for i in (-1, 1):
        b.box((-1.756, 4.217 + i * 0.926, 0.237), (0.491, 0.137, 0.4), FIR, 0.012, "Foot")
    for x in range(4):
        b.box((-1.967 + x * 0.141, 4.217, 0.467), (0.129, 2.677, 0.068), CORN, 0.013, "Seat")
    b.barrier((-1.754, 4.217, 0.27), (0.532, 2.609, 0.461))
    for i, c in enumerate([MILK, REED, TEAL]):
        b.box(
            (-1.755, 5.011, 0.568 + 0.123 * i),
            (0.479, 0.709, 0.128),
            finish("cloth", c),
            0.049,
            "Linen",
            rot=(0, 0, i * 4 - 2),
            segs=3,
        )
        for k in range(2):
            a = (i * 4 - 2) * pi / 180
            d = 0.095 + k * 0.121
            b.box(
                (-1.755 - d * sin(a), 5.011 + d * cos(a), 0.578 + 0.123 * i),
                (0.484, 0.052, 0.115),
                finish("cloth", INK),
                0.025,
                "Tape",
                rot=(0, 0, i * 4 - 2),
            )
    rubber(b, (-4.177, -4.035, 1.764))
    b.box((4.49, 0.121, 1.852), (0.18, 1.12, 0.132), WALNUT, 0.018, "Bracket")
    rubber(b, (4.68, 0.121, 1.428))
    b.save(poses=[SURF])
