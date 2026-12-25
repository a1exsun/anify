"""Eight moored cabin sloops. Lofted sheer, a lowered cockpit and a fully furled main."""

from math import sin, cos, pi
from atelier import Block, finish, metal, glow
from marina import MARINA, SEA, Z, CHROME, BULB, ROPES, INK, TEAL, SHOE, BRASS, W, H
from pier import MAPLE, TIMBER

IVORY = "fff4d5"
HULL = ["22578a", "cf3921", "078378", "329dc4"]
COVER = ["0d344e", "911d2a", "175967", "204476"]
WINDSCREEN = metal("234657")
FIBRE = finish("satin", "fffbe8")
OAK = finish("oak", "be783f")

# Stations from transom to stem. Half beams are given at the gunwale.
OFFSETS = [
    (-4.05, 0.992, 1.074),
    (-3.763, 1.157, 1.013),
    (-3.012, 1.287, 0.906),
    (-2.41, 1.381, 0.873),
    (-1.512, 1.432, 0.838),
    (-0.656, 1.462, 0.814),
    (0.266, 1.407, 0.841),
    (1.65, 1.128, 0.996),
    (2.529, 0.828, 1.106),
    (3.428, 0.471, 1.261),
    (4.454, 0.047, 1.449),
]


def hull(b, k):
    for s in (-1, 1):
        rows = []
        for i, (y, w, z) in enumerate(OFFSETS):
            rows.append(
                [
                    (s * w * a, y * (1 - 0.043 * (1 - v)), z * v)
                    for a, v in [
                        (0.361, -0.892),
                        (0.891, -0.053),
                        (0.931, 0.128),
                        (0.991, 0.761),
                        (0.995, 0.837),
                        (1, 1),
                    ]
                ]
            )

        def face(q, color):
            pts = [p for row in rows for p in row[q : q + 2]]
            quads = [(j, j + 2, j + 3, j + 1)[::s] for j in range(0, len(pts) - 2, 2)]
            b.mesh(pts, quads, color, "Hull", True)

        for q, m in enumerate([SHOE, IVORY, HULL[k], IVORY, HULL[k]]):
            face(q, m)
        b.tube([row[-1] for row in rows], 0.043, FIBRE, "Gunwale", 6)
        for h in (0.286, 0.559):
            b.tube([(s * (w - 0.018), y, z + h) for y, w, z in OFFSETS], 0.012, CHROME, "Lifeline", 5)
        for y, w, z in OFFSETS[::2]:
            b.rod((s * (w - 0.018), y, z), (s * (w - 0.018), y, z + 0.576), 0.023, CHROME, "Stanchion", 6)
        # The central cockpit well sits below the side decks.
        for i, ((y, w, z), (v, t, h)) in enumerate(zip(OFFSETS, OFFSETS[1:])):
            r = 0.771 if i < 4 else 0.0
            b.mesh(
                [(s * w, y, z), (s * t, v, h), (s * r, v, h), (s * r, y, z)],
                [(0, 1, 2, 3)[::s]],
                FIBRE,
                "Side deck",
            )
    for ix in (0, -1):
        y, w, z = OFFSETS[ix]
        b.box(
            (0, y - 0.015 * ix, 0.272),
            (2 * w, 0.111, 1.626 if ix == 0 else 2.347),
            HULL[k],
            0.027,
            "Transom",
            segs=1,
        )
    for s in (-1, 1):
        for v in [-2.41, -0.65]:
            b.disc(
                (s * 1.528, v, 0.571), 0.107, 0.547, IVORY if v < -1 else HULL[k], 10, bevel=0.067, name="Fender"
            )
            b.rod((s * 1.508, v, 0.801), (s * 1.387, v, 1.439), 0.014, ROPES, "Cord", 6)
        for v in [-2.002, 1.582]:
            b.disc((s * 1.013, v, 0.981), 0.081, 0.302, WINDSCREEN, 10, name="Winch")
            b.disc((s * 1.013, v, 1.202), 0.093, 0.043, CHROME, 10, name="Winch")
    for v in [-0.662, 0.181, 1.013]:
        for s in (-1, 1):
            b.disc((s * 0.963, v, 1.267), 0.149, 0.04, CHROME, 16, (0, 90, 0), "Port")
            b.disc((s * 0.991, v, 1.267), 0.118, 0.021, WINDSCREEN, 16, (0, 90, 0), "Port")
    b.box((0, 0.063, 1.118), (1.935, 3.434, 0.944), FIBRE, 0.153, "Cabin")
    b.box((0, 0.062, 1.594), (2.064, 3.438, 0.153), HULL[k], 0.074, "Coachroof")
    b.box((0, 0.891, 1.691), (1.106, 0.796, 0.118), CHROME, 0.052, "Hatch")
    b.box((0, 0.891, 1.734), (0.994, 0.681, 0.071), WINDSCREEN, 0.034, "Skylight")
    b.box((0, -1.657, 1.137), (0.887, 0.061, 0.821), OAK, 0.022, "Companionway")
    b.box((0, -1.709, 1.27), (0.681, 0.051, 0.436), WINDSCREEN, 0.033, "Glass")
    b.box((0, -2.769, 0.474), (1.611, 2.606, 0.094), OAK, name="Sole")
    for s in (-1, 1):
        b.box((s * 0.736, -2.769, 0.581), (0.271, 2.633, 0.586), FIBRE, 0.043, "Coaming")
        b.box((s * 0.781, -2.766, 0.896), (0.419, 2.306, 0.095), MAPLE, 0.027, "Seat", segs=1)
        b.box((s * 0.721, -2.661, 0.979), (0.41, 1.525, 0.103), HULL[k], 0.037, "Pad", segs=1)
    b.disc((0, -3.307, 0.928), 0.081, 0.896, CHROME, 10)
    for i in range(5):
        a = 2 * pi * i / 5
        b.rod((0, -3.391, 1.363), (0.416 * cos(a), -3.391, 1.363 + 0.416 * sin(a)), 0.014, CHROME, "Spoke", 6)
    b.tube(
        [(0.417 * cos(i * pi / 16), -3.391, 1.363 + 0.417 * sin(i * pi / 16)) for i in range(32)],
        0.023,
        MAPLE,
        "Helm",
        6,
        True,
    )
    b.disc((0, -3.353, 1.363), 0.079, 0.148, BRASS, 12, (90, 0, 0))
    b.box((0, -4.128, 0.614), (0.632, 0.042, 0.628), HULL[k], name="Plate")
    b.label_face("Sail" + str(k), (0, -4.152, 0.614), (0, -1, 0), 0.599, 0.599, color="f8f8ec")


def rig(b, k):
    b.disc((0, 0.071, 6.291), 0.083, 9.33, CHROME, 12, r2=0.058, name="Spar")
    b.disc((0, 0.071, 11.021), 0.081, 0.179, BULB, 8, name="Masthead")
    b.rod((0, 0.071, 2.625), (0, -3.667, 2.625), 0.065, CHROME, "Boom", 8)
    b.rod((0, 0.041, 2.829), (0, -3.581, 2.829), 0.154, finish("cloth", COVER[k]), "Bag", 9)
    for k2 in range(6):
        v = -0.136 - k2 * 0.637
        b.disc((0, v, 2.82), 0.163, 0.047, FIBRE, 10, (90, 0, 0), "Reefing")
    for z, r in [(5.98, 1.287), (8.489, 0.95)]:
        b.rod((-r, 0.071, z), (r, 0.071, z), 0.028, CHROME, "Spreader", 6)
        for s in [-1, 1]:
            b.rod((s * r, 0.071, z), (0, 0.071, z + 2.479), 0.013, CHROME, "Stay", 6)
    for s in [-1, 1]:
        b.rod((s * 1.314, -0.784, 0.906), (s * 1.287, 0.071, 5.98), 0.017, CHROME, "Shroud", 7)
        b.rod((s * 1.287, 0.071, 5.98), (s * 0.95, 0.071, 8.489), 0.017, CHROME, "Shroud", 7)
        b.rod((0, 0.071, 10.842), (s * 0.714, -4.05, 1.081), 0.014, CHROME, "Backstay", 6)
    b.rod((0, 0.071, 10.872), (0, 4.445, 1.471), 0.014, CHROME, "Forestay", 6)
    b.rod((0, 4.336, 1.433), (0, 0.47, 9.86), 0.035, FIBRE, "Jib", 7)
    for v in [-2.364, -3.554]:
        b.rod((0, v, 2.621), (0, -3.791, 1.082), 0.017, ROPES, "Sheet", 6)
    for s in (-1, 1):
        p = [(0.052 * s, 0.073, 10.28), (0.052 * s, 0.073, 10.842), (0.152 * s, -0.832, 10.511)]
        b.mesh(p, [(0, 1, 2), (2, 1, 0)], HULL[k], "Pennant")


BERTHS = [-39.405, -43.893, -50.825, -55.313]


def lines():
    from marina import FINGERS, RAIL, FLOAT

    b = Block("Warp")
    for x in BERTHS:
        parent = min(FINGERS, key=lambda v: abs(x - v))
        k = 1 if parent < x else -1
        u = parent + k * (W - RAIL - 0.168)
        for s in [-1, 1]:
            for i, v, w, z, t in [
                (0, 3.881, 0.951, 1.076, 0.178),
                (1, 8.197, 1.407, 0.84, 0.103),
                (2, 12.361, 0.061, 1.431, 0.229),
            ]:
                a = s * (4.381 + i * 3.972)
                path = []
                for j in range(10):
                    f = j / 9
                    path.append(
                        (
                            u + (x - w * k - u) * f,
                            a + (s * v - a) * f,
                            0.135 + f * (z - (H - SEA) - 0.135) - sin(pi * f) * t,
                        )
                    )
                b.tube(path, 0.022, ROPES, "Mooring", 6)
                b.tube(
                    [
                        (u + 0.075 * cos(p * pi / 5), a + 0.107 * sin(p * pi / 5), 0.094 + 0.008 * p)
                        for p in range(11)
                    ],
                    0.016,
                    ROPES,
                    "Turn",
                    5,
                )
    b.save(poses=FLOAT, ambient=False)


def fleet():
    for i, boat in enumerate(["SloopAzure", "SloopRowan", "SloopJade", "SloopCove"]):
        b = Block(boat, "Keel")
        hull(b, i)
        rig(b, i)
        positions = []
        for s in [-1, 1]:
            slot = i if s > 0 else 3 - i
            x = BERTHS[slot]
            y = MARINA + s * 7.931
            positions.append((x, y, Z + SEA, 0 if s > 0 else 180, 1))
        b.save(poses=positions)
