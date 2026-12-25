"""Three flights share landings with the terraced gardens of Lantern Hill."""

from math import pi, sin, cos, hypot, atan2, degrees
from atelier import Block, finish, metal, glow
from tower import DOWN as Z, BRASS, STEEL
from street import fill

C = 13.50
FOOT = 45.6
RUN = 6.144
REST = 1.65
STEP = 2.8
PITCH = RUN + REST
TOP = FOOT + 2 * PITCH + RUN
HIGH = 0.012 + 3 * STEP
EDGE = 82.677
WEST = -6.11
EAST = 26.565
HALF = 3.161
BASE = [(0, 0, Z)]
CARX = 29.791
LOW = 41.62
PEAK = 74.42
DOCK = 1.124
LAND = 27.908
CROWN = finish("limestone", "f9dfaf")
MILK = finish("render", "fff0d0")
JADE = finish("tile", "15776a")
ROCK = finish("render", "9a8675")
SLATE = finish("tile", "25535b")
BROWN = finish("oak", "794229")
POLISH = finish("oak", "b8602a")
TEAK = finish("oak", "de933f")
PEACH = finish("limestone", "c9784c")
TILE = finish("walk", "f4dbbc", "Paved")
PAVING = finish("granite", "ffe2c3")
BRICK = finish("brick", "e28e66")
WALL = finish("limestone", "b99381")
BRONZE = metal("855c36")
PALE = metal("efd598")
RUBY = metal("cc4535")
CAST = metal("174450")
WHITE = "fff8dc"
LAMP = glow("ffe6ad")
RIM = "e7ab53"
MOSS = finish("lawn", "96aa69")


def ground(b, x0, t0, x1, t1, z, mat, step=3.153):
    fill(b, x0, -t1, x1, -t0, z, mat, "Pavers", step)
    b.barrier(((x0 + x1) * 0.5, -(t0 + t1) * 0.5, z - 0.126), (x1 - x0, t1 - t0, 0.252))


def lowertown():
    b = Block("Hillside", "Piazza")
    for x0, x1, t in [(-10.31, WEST, 84), (WEST, EAST, FOOT), (EAST, 34.56, 84)]:
        ground(b, x0, 35.23, x1, t, 0.012, TILE)
    ground(b, WEST, EDGE, EAST, 84, 0.012, TILE)
    for s in (-1, 1):
        for d, m in [(3.085, SLATE), (3.211, PEACH), (0.229, CROWN)]:
            b.box((C + s * d, -40.428, 0.013), (0.119, 10.344, 0.007), m, name="Lane edge")
        if s < 0:
            continue
        for i in range(6):
            for j in (-1, 1):
                b.box(
                    (C + j * 0.092, -36.174 - 1.68 * i, 0.019),
                    (0.07, 0.273, 0.006),
                    BRASS,
                    name="Arrows",
                    rot=(0, 0, 31 * j),
                )
        for x in [WEST + 0.37, EAST + 0.251]:
            b.box((x, -37.272, 0.017), (0.179, 4.072, 0.006), PEACH, name="Border")
    b.save(poses=BASE, ambient=False)


def rail(b, x, t, u, v, h, cap=1.081, hand=POLISH):
    dx = u - x
    dt = v - t
    span = hypot(dx, dt)
    b.barrier(((x + u) * 0.5, -(t + v) * 0.5, h + 1.142), (abs(dx) + 0.168, abs(dt) + 0.168, 2.508))
    b.box(
        ((x + u) * 0.5, -(t + v) * 0.5, h + 0.119),
        (abs(dx) + 0.184, abs(dt) + 0.184, 0.238),
        CROWN,
        0.016,
        "Parapet",
        segs=1,
    )
    for dz, r, m in ((0.29, 0.041, CAST), (0.892, 0.037, CAST), (cap, 0.064, hand)):
        b.rod((x, -t, h + dz), (u, -v, h + dz), r, m, "Hand rail", 7)
    n = max(1, round(span / 1.49))
    for j in range(n + 1):
        p = x + dx * j / n
        q = -t - dt * j / n
        b.box((p, q, h + 0.594), (0.094, 0.094, 0.966), CAST, name="Picket")
        b.box((p, q, h + 1.031), (0.121, 0.121, 0.104), BRASS, name="Ferrule")
        if j < n:
            for f in (0.25, 0.5, 0.75):
                a = p + dx * f / n
                c = q - dt * f / n
                b.disc((a, c, h + 0.568), 0.018, 0.637, BRONZE, 6, name="Grille")


def masonry(b, x0, t0, x1, t1, h):
    mid = ((x0 + x1) * 0.5, -(t0 + t1) * 0.5)
    w, l = x1 - x0, t1 - t0
    b.wall((*mid, h * 0.5 - 0.128), (w, l, h + 0.216), WALL, name="Embankment")
    for x, s in [(x0, -1), (x1, 1)]:
        n = max(1, round(l / 2.172))
        for j in range(n):
            t = t0 + (j + 0.5) * l / n
            b.box((x + s * 0.051, -t, h / 2), (0.118, 0.227, h), PEACH, name="Buttress")
    b.box((*mid, h - 0.192), (w + 0.254, l + 0.112, 0.238), ROCK, name="String")
    b.box((*mid, h - 0.061), (w + 0.208, l + 0.147, 0.093), CROWN, name="Course")


def citadel():
    b = Block("Citadel", "Piazza")
    for j in range(3):
        y = FOOT + j * PITCH
        z = 0.012 + (j + 1) * STEP
        for left, right in [(WEST, C - HALF), (C + HALF, EAST)]:
            masonry(b, left, y, right, y + RUN, z)
            # Raised beds behind a tiled coping reserve the path around the head of each flight.
            ground(b, left, y, right, y + RUN, z, PAVING)
            for a, c in [(left + 0.4, right - 0.4)]:
                u = (a + c) * 0.5
                v = y + 2.61
                b.wall((u, -v, z + 0.273), (c - a, 4.62, 0.546), JADE, 0.036, "Planter")
                b.box((u, -v, z + 0.529), (c - a + 0.106, 4.718, 0.126), CROWN, 0.017, "Lip")
                b.box((u, -v, z + 0.594), (c - a - 0.24, 4.377, 0.041), MOSS, name="Grass")
            rail(b, left + 0.123, y + 0.094, right - 0.123, y + 0.094, z)
        if j < 2:
            ground(b, WEST, y + RUN, EAST, y + PITCH, z, PAVING)
            b.box(
                ((WEST + EAST) * 0.5, -y - RUN - REST * 0.5, z - 0.094),
                (EAST - WEST, REST, 0.171),
                ROCK,
                name="Landing",
            )
            masonry(b, WEST, y + RUN, EAST, y + PITCH, z - 0.125)
    # A level belvedere connects the public stair to the upper platform.
    masonry(b, WEST, TOP, EAST, EDGE, HIGH)
    ground(b, WEST, TOP, EAST, EDGE, HIGH, PAVING)
    for x in (WEST + 0.088, EAST - 0.088):
        a = FOOT + RUN
        for j in range(2):
            rail(b, x, a + j * PITCH, x, a + j * PITCH + REST, 0.012 + (j + 1) * STEP)
        if x < 0:
            rail(b, x, TOP, x, EDGE - 0.124, HIGH)
        else:
            rail(b, x, TOP, x, PEAK - 3.362, HIGH)
            rail(b, x, PEAK + 3.362, x, EDGE - 0.124, HIGH)
    rail(b, WEST + 0.088, EDGE - 0.124, EAST - 0.088, EDGE - 0.124, HIGH)
    for j in range(3):
        z = 0.012 + (j + 1) * STEP
        t = FOOT + RUN + j * PITCH
        for s in (-1, 1):
            x0, x1 = (WEST + 0.092, C - HALF - 0.113) if s < 0 else (C + HALF + 0.113, EAST - 0.092)
            # Protect the edge of each terrace where it is accessible from the next flight.
            rail(b, x0, t - 1.149, x1, t - 1.149, z)
            b.box(((x0 + x1) * 0.5, -t - 0.716, z + 0.002), (x1 - x0, 0.092, 0.009), JADE, name="Stripe")
    b.save(poses=BASE, shadow=True)


def flight(b, x, t, w, run, rise, z, n):
    pitch = atan2(rise, run)
    length = hypot(rise, run)
    yaw = -90
    center = t + run * 0.5
    mid = z + rise * 0.5
    b.barrier((x, -center, mid - 0.145 / cos(pitch)), (length, w, 0.29), (degrees(pitch), yaw, 0))
    for j in range(n):
        h = z + rise * (j + 1) / n
        y = -t - run * j / n
        b.box((x, y - run * 0.5 / n, h - 0.041), (w, run / n + 0.005, 0.082), CROWN, 0.008, "Tread", segs=1)
        b.box((x, y - 0.039, h - 0.122), (w, 0.083, 0.123), PEACH, name="Riser")
        for d in (0.053, 0.076):
            b.box((x, y - d, h + 0.001), (w - 0.18, 0.012, 0.003), ROCK, name="Stop")
    for side in (-1, 1):
        p = x + side * (w / 2 - 0.056)
        b.barrier((p, -center, mid + 0.654), (length + 0.061, 0.185, 3.114), (degrees(pitch), yaw, 0))
        b.box(
            (p, -center, mid - 0.125), (0.254, length + 0.1, 0.576), SLATE, name="Edge", rot=(-degrees(pitch), 0, 0)
        )
        for h, r, m in ((0.283, 0.036, CAST), (0.753, 0.031, CAST), (1.063, 0.063, TEAK)):
            b.rod((p, -t, z + h), (p, -t - run, z + h + rise), r, m, "Rail")
        posts = round(run / 1.048)
        for i in range(posts + 1):
            y = -t - run * i / posts
            h = z + rise * i / posts
            b.box((p, y, h + 0.551), (0.121, 0.121, 1.129), CAST, name="Column")
            b.box((p, y, h + 0.944), (0.146, 0.146, 0.125), BRASS, name="Collar")
            b.disc((p, y, h + 0.164), 0.106, 0.167, BRONZE, 8)
    for j in range(n):
        h = z + rise * j / n
        if h > 0.1:
            b.box(
                (x, -t - run * (j + 0.5) / n, h * 0.5 - 0.054), (w - 0.117, run / n, h + 0.11), SLATE, name="Core"
            )


def stairway():
    b = Block("LanternStair")
    for j in range(3):
        flight(b, C, FOOT + PITCH * j, 2 * HALF, RUN, STEP, 0.012 + j * STEP, 16)
    b.save(poses=BASE, shadow=True)
