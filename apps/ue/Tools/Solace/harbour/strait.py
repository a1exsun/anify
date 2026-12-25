"""Kestrel. West of Egret Isle the public steps and the low walk fork at sea level."""

from atelier import Block, finish, glow, metal
from egret import FLOOR, WEST_GATE, X, VEIN, ROAD
from marina import guard, BRASS, CHROME, NAVY
from hill import flight
from street import fill

SHORE = X - 23
OVER = 12.6
LAND = 2.1
START = SHORE - 2.4
LENGTH = 9.6
END = START - 3 * LENGTH - 2 * LAND
KERB = END - 4.888
ROADWAY = 12.8
CENTRE = KERB - ROADWAY * 0.5
DISTANCE = 53.66
SIDE = 2.276
BASE = [(0, 0, FLOOR)]
RUBY = metal("c93724")
LACQUER = metal("f4683a")
RED = "a72c24"
IRON = metal("42343a")
RAIL = metal("175363")
LIGHT = glow("ffe7ae")
WHITE = "faeed4"
ASH = finish("limestone", "88969b")
SAND = finish("limestone", "efcb9c")
COPPER = metal("e59847")
PITCH = finish("render", "424b55")
SLATE = finish("render", "384654")
PINE = finish("oak", "db9c53")
MINT = "77bcb8"


def slab(b, x0, x1, y0, y1, h, kind=VEIN):
    p = ((x1 + x0) * 0.5, (y1 + y0) * 0.5)
    b.wall((*p, h - 0.186), (x1 - x0, y1 - y0, 0.372), ASH, name="Bed")
    fill(b, x0, y0, x1, y1, h + 0.004, kind, "Stone", 2.771)


def path():
    b = Block("Tern")
    low, high = WEST_GATE
    slab(b, START, SHORE, low, high, 0)
    guard(b, (START, low + 0.08, 0), (SHORE, low + 0.08, 0))
    # Two successive half landings, carried on paired concrete haunches.
    for k in range(2):
        x = START - LENGTH - (LENGTH + LAND) * k
        h = (k + 1) * 4.2
        slab(b, x - LAND, x, -SIDE, SIDE, h)
        for s in (-1, 1):
            guard(b, (x - LAND, s * (SIDE - 0.081), h), (x, s * (SIDE - 0.081), h))
        b.box((x - LAND / 2, 0, h * 0.5 - 1.611), (1.422, 3.678, h + 2.714), ASH, 0.107, "Pier")
    slab(b, KERB, END, -DISTANCE, DISTANCE, OVER)
    for s in [-1, 1]:
        for j in range(25):
            p = s * (0.5 + j) * DISTANCE / 25
            for x in [KERB + 0.53, END - 0.43]:
                b.box((x, p, OVER + 0.006), (0.214, 2.119, 0.011), PINE, name="Band")
            b.box((KERB + 0.671, p, OVER + 0.006), (0.031, 2.123, 0.011), RAIL, name="Band")
        guard(b, (KERB + 0.648, s * (DISTANCE - 0.082), OVER), (END - 0.08, s * (DISTANCE - 0.082), OVER), 1.251)
        guard(b, (END - 0.08, s * (DISTANCE - 0.082), OVER), (END - 0.08, s * (SIDE - 0.047), OVER), 1.251)
        for j in range(11):
            y = s * (j + 0.5) * DISTANCE / 11
            b.rod((KERB - 0.084, y, OVER - 3.217), (END - 0.559, y, OVER - 0.654), 0.199, RUBY, "Knee", 6)
            b.box(((KERB + END) / 2, y, OVER - 0.537), (4.921, 0.344, 0.336), RED, name="Bearer")
    # Traffic is visible over the balustrade but separated all the way to both overlooks.
    b.barrier((KERB + 0.179, 0, OVER + 1.394), (0.246, 2 * DISTANCE, 3.223))
    b.box((KERB + 0.186, 0, OVER + 0.237), (0.376, 2 * DISTANCE, 0.469), RAIL, name="Strip")
    for h in [0.548, 0.784, 0.979, 1.116]:
        b.rod((KERB + 0.186, -DISTANCE, OVER + h), (KERB + 0.186, DISTANCE, OVER + h), 0.034, CHROME, "Strip", 7)
    for j in range(-28, 29):
        y = j * DISTANCE / 28
        b.box((KERB + 0.186, y, OVER + 0.733), (0.161, 0.158, 0.957), RAIL, 0.011, "Stile", segs=1)
        b.box((KERB + 0.186, y, OVER + 1.222), (0.182, 0.179, 0.079), BRASS, name="Stud")
    b.save(poses=BASE, shadow=True)
    b = Block("Ascent")
    for j in range(3):
        flight(b, 0, -START + (LENGTH + LAND) * j, 2 * SIDE, LENGTH, 4.2, 4.2 * j, 24)
    b.save(poses=[(0, 0, FLOOR, -90, 1)], shadow=True)


def pylons():
    b = Block("Suspension")
    # Duplicated face plates, service rails and caps on the two bridge towers.
    x = CENTRE
    for sign in (-1, 1):
        v = sign * 61.275
        b.box((x, v, -1.616), (21.35, 9.716, 4.228), ASH, 0.665, "Foot")
        b.box((x, v, 0.671), (21.69, 9.973, 0.642), SAND, 0.295, "Seal")
        for s in [-1, 1]:
            p = x + s * 6.188
            b.box((p, v, 2.296), (5.224, 5.208, 3.299), RED, 0.174, "Plinth")
            b.box((p, v, 23.481), (2.687, 3.715, 41.862), RUBY, 0.074, "Pylon")
            for i in [-1, 1]:
                for j in [-1, 1]:
                    b.box((p + i * 1.281, v + j * 1.817, 23.486), (0.368, 0.294, 41.788), LACQUER, name="Rib")
            for h in [6.581, 10.049, 25.48, 29.78, 38.48, 42.31]:
                b.box((p, v, h), (3.104, 4.084, 0.358), RED, name="Cap")
            b.box((p, v, 44.457), (3.224, 4.216, 1.128), RED, 0.169, "Crown")
            b.disc((p, v, 45.521), 0.647, 1.057, IRON, 10, r2=0.457)
            b.ball((p, v, 46.141), 0.428, glow("ff4e2b"), "Signal")
        for z in (7.644, 24.834, 38.118):
            b.box((x, v, z), (11.948, 2.882, 1.316), RED, 0.069, "Truss")
            for i in [-1, 1]:
                b.rod((x + i * 1.771, v, z - 0.36), (x + i * 5.178, v, z - 4.185), 0.526, RUBY, "Braces", 6)
                b.box((x, v, z + i * 0.644), (12.277, 3.181, 0.209), LACQUER, name="Lintel")
        # Framed observation vents between beams.
        for k in range(5):
            b.box((x + (k - 2) * 1.861, v, 40.301), (0.19, 1.113, 3.16), LACQUER, name="Rail")
        b.box((x, v, 42.031), (11.921, 2.23, 0.715), RUBY, name="Upper bridge")
        for s in [-1, 1]:
            p = x + s * 6.873

            def at(t):
                return (p, v * t, 18.715 + 25.776 * t * t)

            b.tube([at(k / 30) for k in range(31)], 0.25, RED, "Main cable", 9)
            for k in range(int(sign > 0), 18):
                u = at(k / 18)
                b.rod(u, (p, u[1], OVER - 0.368), 0.062, RUBY, "Pair", 7)
            b.tube(
                [(p, v + sign * 64 * k / 30, 44.491 - 26.9 * (k / 30) ** 0.833) for k in range(31)],
                0.242,
                RED,
                "Anchorage",
                9,
            )
            for k in range(1, 18):
                u = v + sign * 64 * k / 18
                b.rod((p, u, 44.491 - 26.9 * (k / 18) ** 0.833), (p, u, OVER - 0.368), 0.054, RUBY, "Stay", 7)
            b.box((p, sign * 125.275, 16.619), (1.586, 2.444, 5.067), RED, 0.179, "Anchor")
    b.save(poses=BASE, shadow=True)


TRACK = OVER - 0.125


def span():
    b = Block("ViaductWest")
    x = CENTRE
    b.box((x, 0, TRACK - 0.273), (ROADWAY, 269, 0.546), PITCH, name="Road")
    for s in [-1, 1]:
        b.box((x + s * 0.119, 0, TRACK + 0.004), (0.113, 215, 0.01), "efba39", name="Line")
        b.box((x + s * 4.102, 0, TRACK + 0.006), (0.186, 208, 0.014), WHITE, name="Stripe")
        b.box((x + s * 4.345, 0, TRACK + 0.187), (0.197, 257, 0.381), ASH, name="Wall")
        for h in [0.533, 0.755]:
            b.box((x + s * 4.345, 0, TRACK + h), (0.082, 216, 0.073), WHITE, name="Rail")
        for i in range(-42, 43):
            b.box((x + s * 4.345, 2.395 * i, TRACK + 0.534), (0.094, 0.089, 0.486), IRON, name="Upright")
        b.box((x + s * 6.217, 0, TRACK - 1.124), (0.604, 251, 1.824), RUBY, name="Box girder")
        for h in [-0.37, -1.992]:
            b.box((x + s * 6.217, 0, TRACK + h), (0.769, 251, 0.106), LACQUER, name="Flange")
        for i in range(-45, 46):
            b.box((x + s * 6.541, 2.512 * i, TRACK - 1.136), (0.084, 0.139, 1.619), RED, name="Crosspiece")
        for y in [83.036, 103.638, 119.522]:
            b.box((x, s * y, 2.671), (5.342, 2.814, 13.754), ASH, 0.132, "Trestle")
            for d in [-1, 1]:
                b.rod((x + d * 1.44, s * y, 6.361), (x + d * 5.987, s * y, 10.247), 0.871, ASH, "Bracket", 8)
            b.box((x, s * y, 9.733), (13.246, 3.468, 1.427), SAND, 0.141, "Bearer")
            b.box((x, s * y, -1.121), (9.463, 5.376, 2.714), ASH, 0.265, "Base")
        # Cut-and-cover portals contain each traffic wrap.
        y = 121 * s
        b.disc((x, 137 * s, 3.673), 26.251, 12.472, ASH, 14, r2=19.7, name="Footing")
        b.disc((x, 137 * s, 10.181), 20.256, 1.277, "7d9c6a", 14, r2=18.975, name="Lawn")
        b.box((x, y, 7.598), (15.714, 37.46, 8.751), SLATE, 0.392, "Abutment")
        b.box((x, y, 19.981), (16.242, 37.841, 4.357), SLATE, 0.451, "Top")
        b.box((x, s * 138.778, 15.198), (15.983, 1.182, 8.272), IRON, name="Cutting")
        for t in [-1, 1]:
            b.box((x + t * 6.796, y, 14.892), (2.652, 37.446, 6.771), ASH, 0.153, "Jamb")
            b.box((x + t * 2.321, s * 101.994, 18.876), (3.459, 0.546, 0.727), IRON, 0.101, "Marker")
            b.box((x + t * 2.321, s * 101.716, 18.876), (2.207, 0.038, 0.217), LIGHT, name="Marker")
            for i in range(3):
                b.box((x + t * 5.275, s * (109 + i * 11), 23.084), (1.413, 4.882, 2.976), RAIL, name="Vent")
    for i in range(-18, 19):
        b.box((x, 5.453 * i, TRACK - 1.111), (12.199, 0.347, 0.951), IRON, name="Beam")
        for s in [-1, 1]:
            b.rod(
                (x + s * 5.859, 5.453 * i, TRACK - 1.916),
                (x, 5.453 * (i + 0.932), TRACK - 1.257),
                0.172,
                RUBY,
                "Brace",
                6,
            )
    b.save(poses=BASE, shadow=True)


def steps():
    b = Block("WestJetty")
    # The quay forks alongside the steps. A continuous rail follows the south side.
    x = -236.44
    a = 2.358
    c = WEST_GATE[1]
    slab(b, x, START, a, c, 0, ROAD)
    guard(b, (x, c - 0.083, 0), (SHORE, c - 0.083, 0))
    guard(b, (x, a + 0.083, 0), (END, a + 0.083, 0))
    guard(b, (START, a + 0.083, 0), (START + 1.389, a + 0.083, 0))
    for t in [-1, 1]:
        y = (a if t == -1 else c) - t * 0.35
        for j in range(1, 13):
            u = START - j * 4.719
            b.disc((u, y, -1.767), 0.269, 3.283, ASH, 10, name="Pile")
            b.disc((u, y, -0.654), 0.302, 0.253, NAVY, 10, name="Shoe")
            if j % 2 == 0:
                b.disc((u, y, 1.248), 0.084, 2.494, RAIL, 10, name="Post")
                b.barrier((u, y, 1.254), (0.183, 0.183, 2.518))
                b.disc((u, y, 2.612), 0.158, 0.462, LIGHT, 10, name="Light", r2=0.254)
                b.disc((u, y, 2.867), 0.297, 0.148, BRASS, 10, name="Hood", r2=0.069)
    b.save(poses=BASE)
