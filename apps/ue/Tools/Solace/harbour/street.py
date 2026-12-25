"""Public right of way. The park is due east of No. 08; street numbers rise northward."""

from math import pi, cos, sin, radians, degrees, atan2, hypot, ceil
import random
from atelier import Block, finish, glow, metal, CREAM, GOLD, INK, TEAL, WINE, BRONZE, OAK, WHITE
from tower import DOWN as Z, BRASS, STEEL
import lib

ROAD = Z - 0.132
CENTRE = -0.23
CAPE = 46.50
WEST = 41.50
EAST = 51.50
NORTH = -27.23
SOUTH = 26.77
WALKS = (13.5, 71.5, 120.5)
MARINA = -55.51
GANGWAY = 2.62
WHITE_LINE = finish("paint", "f7f8ed")
YELLOW_LINE = finish("paint", "ffd668")
GRANITE = finish("granite")
TAR = finish("asphalt", "cac9cc")
DRAIN = finish("granite", "8b8e91")
BASALT = finish("granite", "6d7474")
PAVER = finish("walk")
BRICK = finish("bonds")
TILE = finish("quay")


def patch(b, x0, y0, x1, y1, z, skin, name, *, slope=(0, 0), flip=False):
    assert x1 > x0 and y1 > y0 and len(skin) == 3
    a, c = slope
    uv = ((0, 0), (1, 0), (1, 1), (0, 1))
    corners = [(x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, z + a * u + c * v) for u, v in uv]
    tex = [(1 - u, 1 - v) for u, v in uv] if flip else uv
    return b.dress(lib.quad(corners, "Blank", tex), skin, name, True)


def fill(b, x0, y0, x1, y1, z, skin, name, scale=6):
    nx = max(1, round((x1 - x0) / scale))
    ny = max(1, round((y1 - y0) / scale))
    w, d = (x1 - x0) / nx, (y1 - y0) / ny
    for i in range(nx):
        for j in range(ny):
            patch(
                b, x0 + i * w, y0 + j * d, x0 + (i + 1) * w, y0 + (j + 1) * d, z, skin, name, flip=(i + j) % 2 == 1
            )


def slab(b, x0, y0, x1, y1, z, skin, name, scale=6):
    b.barrier(((x0 + x1) * 0.5, (y0 + y1) * 0.5, z - 0.16), (x1 - x0, y1 - y0, 0.32))
    b.box(((x0 + x1) * 0.5, (y0 + y1) * 0.5, z - 0.181), (x1 - x0, y1 - y0, 0.34), DRAIN, name="Bedding")
    fill(b, x0, y0, x1, y1, z, skin, name, scale)


def mark(b, x, y, w, d, skin=WHITE_LINE, z=ROAD + 0.004):
    patch(b, x - w / 2, y - d / 2, x + w / 2, y + d / 2, z, skin, "Stripe")


def symbol(b, x, y, direction):
    a = radians(direction)

    def p(u, v):
        return x + u * cos(a) - v * sin(a), y + u * sin(a) + v * cos(a), ROAD + 0.0035

    outline = [
        p(u, v)
        for u, v in (
            (-0.99, -0.104),
            (0.26, -0.104),
            (0.26, -0.429),
            (1.15, 0),
            (0.26, 0.429),
            (0.26, 0.104),
            (-0.99, 0.104),
        )
    ]
    b.shape(outline, (0, 0, 0.003), WHITE_LINE, "Lane arrow")


def zebra(b, y):
    for i in range(-5, 6):
        mark(b, CAPE + i * 0.849, y, 0.427, 3.26)
    for s in (-1, 1):
        mark(b, CAPE + 2.60 * s, y + 2.63 * s, 4.13, 0.285)
        mark(b, CAPE + 2.60 * s, y + 2.63 * s, 4.13, 0.088, YELLOW_LINE, ROAD + 0.006)


def caperoad():
    b = Block("Cape", "Piazza")
    # 6.94 m apron with a 1.32 m dropped kerb in front of the lift.
    slab(b, WEST, -84, EAST, 84, ROAD, TAR, "Carriageway", 5)
    for y in (NORTH, SOUTH):
        for x0, x1 in ((-20, WEST), (EAST, 150)):
            slab(b, x0, y - 4.5, x1, y + 4.5, ROAD, TAR, "Cross street", 4.6)
            for x in range(ceil(x0) + 2, int(x1) - 2, 4):
                if min(abs(x - c) for c in WALKS) > 3:
                    mark(b, x, y, 2, 0.111)
            for side in (-1, 1):
                left = x0
                for c in WALKS:
                    if x0 < c < x1:
                        for d in (4.03, 4.17):
                            mark(b, (left + c - 1.9) / 2, y + d * side, c - 1.9 - left, 0.064, YELLOW_LINE)
                        mark(b, c + 2.474 * side, y - 2.07 * side, 0.231, 3.672)
                        left = c + 1.9
                for d in (4.03, 4.17):
                    mark(b, (left + x1) / 2, y + d * side, x1 - left, 0.064, YELLOW_LINE)
            for x in range(ceil(x0) + 6, int(x1) - 4, 22):
                b.label_face("iron", (x, y + 1.2, ROAD + 0.003), (0, 0, 1), 0.642, 0.642)
        for x in WALKS:
            for i in range(-4, 5):
                mark(b, x, y + 0.916 * i, 3.287, 0.427)
        for end in (-1, 1):
            for i in range(-4, 5):
                mark(b, CAPE + 7.49 * end, y + i * 0.89, 3.12, 0.41)
            mark(b, CAPE + end * 10.21, y - end * 2.12, 0.263, 3.64)
            symbol(b, CAPE + end * 14.25, y - end * 2.12, 180 if end > 0 else 0)
            zebra(b, y + 7.69 * end)
    zebra(b, CENTRE)
    for y0, y1 in ((-84, -31.73), (-22.73, 22.27), (31.27, 84)):
        for side in (-1, 1):
            x = CAPE + 5 * side
            for dx, w, skin in ((0.138, 0.275, DRAIN), (0.388, 0.063, YELLOW_LINE), (0.524, 0.063, YELLOW_LINE)):
                mark(b, x - side * dx, (y0 + y1) / 2, w, y1 - y0, skin)
            for i in range(ceil(y0) + 2, int(y1) - 1, 11):
                patch(
                    b,
                    x - side * 0.13 - 0.117,
                    i - 0.242,
                    x - side * 0.13 + 0.117,
                    i + 0.242,
                    ROAD + 0.008,
                    BASALT,
                    "Gutter",
                )
                for j in range(9):
                    mark(
                        b,
                        x - side * 0.13,
                        i - 0.20 + 0.05 * j,
                        0.21,
                        0.018,
                        finish("paint", "38373b"),
                        ROAD + 0.009,
                    )
        for i in range(ceil(y0) + 2, int(y1) - 1, 4):
            if min(abs(abs(i - CENTRE) - v) for v in (0, 19.31, 34.69)) > 3:
                mark(b, CAPE, i, 0.105, 1.87)
        for i in range(ceil(y0) + 2, int(y1) - 2, 10):
            if min(abs(abs(i - CENTRE) - v) for v in (0, 19.31, 34.69)) > 3:
                b.label_face("iron", (CAPE + 0.94, i, ROAD + 0.009), (0, 0, 1), 0.697, 0.697)
    for side in (-1, 1):
        for offset in (7.1, 14.46, 42.7, 69):
            symbol(b, CAPE + side * 2.39, CENTRE + side * offset, -side * 90)
    b.save(ambient=False)


def terrace(b, s, y0, y1):
    x = CAPE + 5 * s
    width = 6.94 if s < 0 else 5.32
    inner = x + s * width
    start = x + s * 1.32
    slab(b, min(inner, start), y0, max(inner, start), y1, Z, PAVER, "Sidewalk", 4.72)
    # Include a strip for the stormwater channel and truncate the kerb opposite each zebra.
    crossings = [y for y in (NORTH - 7.69, NORTH + 7.69, CENTRE, SOUTH - 7.69, SOUTH + 7.69) if y0 < y < y1]

    def curb(a, c):
        if c <= a:
            return
        span = c - a
        center = (a + c) * 0.5
        b.barrier((x + s * 0.66, center, Z - 0.12), (1.32, span, 0.24))
        b.box((x + s * 0.66, center, Z - 0.14), (1.32, span, 0.26), DRAIN, name="Foundation")
        n = ceil(span / 1.66)
        for i in range(n):
            y = a + (i + 0.5) * span / n
            b.box((x + s * 0.115, y, Z - 0.082), (0.23, span / n - 0.008, 0.178), GRANITE, 0.011, "Kerb", segs=1)
        fill(b, min(x + s * 0.23, start), a, max(x + s * 0.23, start), c, Z, TILE, "Edge", 2.5)

    last = y0
    for center in crossings:
        curb(last, center - 1.8)
        a, c = min(x, start), max(x, start)
        patch(
            b,
            a,
            center - 1.8,
            c,
            center + 1.8,
            ROAD if s > 0 else Z,
            GRANITE,
            "Pram crossing",
            slope=(0.132 * s, 0),
        )
        b.barrier((x + s * 0.66, center, Z - 0.116), (1.326, 3.60, 0.1), (s * degrees(atan2(0.132, 1.32)), 0, 0))
        for j in range(6):
            y = center - 1.5 + 0.6 * j
            patch(
                b,
                a + 0.39,
                y - 0.30,
                a + 0.975,
                y + 0.30,
                (ROAD if s > 0 else Z) + 0.039 * s + 0.004,
                finish("tactile", "ffcc63"),
                "Warning dots",
                slope=(0.0585 * s, 0),
            )
        last = center + 1.8
    curb(last, y1)
    # Reveal at kerb returns across the two east-west side streets.
    for y in (y0 + 0.112, y1 - 0.112):
        b.box((x + s * width * 0.5, y, Z - 0.076), (width, 0.224, 0.16), GRANITE, 0.006, "Kerb end", segs=1)
    for y in (y0 + 5.88, y1 - 5.88):
        b.label_face("iron", (x + s * 2.163, y, Z + 0.003), (0, 0, 1), 0.521, 0.521)
    for i in range(ceil(y0) + 1, int(y1), 4):
        if min(abs(i - v) for v in crossings) < 2.4:
            continue
        b.box((start, i, Z + 0.001), (0.042, 0.436, 0.003), finish("granite", "e3ba75"), name="Brass stud")


def walks():
    b = Block("Pavement", "Piazza")
    for s in (-1, 1):
        for y0, y1 in ((-84, -31.73), (-22.73, 22.27), (31.27, 84)):
            terrace(b, s, y0, y1)
    for y in (NORTH, SOUTH):
        for side in (-1, 1):
            edge = y + side * 4.5
            upper = edge + side * 1.32
            outer = edge + side * 3.5
            for a, c in ((-20, 34.56), (56.82, 150)):
                slab(b, a, min(upper, outer), c, max(upper, outer), Z, TILE, "Paving", 2.7)
                left = a
                for x in (*[p for p in WALKS if a < p < c], c + 1.8):
                    right = x - 1.8
                    slab(b, left, min(edge, upper), right, max(edge, upper), Z, TILE, "Frontage", 2.7)
                    b.box(
                        ((left + right) * 0.5, edge + 0.118 * side, Z - 0.082),
                        (right - left, 0.23, 0.177),
                        GRANITE,
                        name="Kerb",
                    )
                    if x > c:
                        break
                    lo, hi = sorted((edge, upper))
                    patch(
                        b,
                        x - 1.8,
                        lo,
                        x + 1.8,
                        hi,
                        ROAD if side > 0 else Z,
                        GRANITE,
                        "Dropped kerb",
                        slope=(0, 0.132 * side),
                    )
                    b.barrier(
                        (x, (lo + hi) / 2, Z - 0.116),
                        (1.326, 3.6, 0.1),
                        (degrees(atan2(0.132, 1.32)), side * 90, 0),
                    )
                    for j in range(6):
                        u = x - 1.8 + j * 0.6
                        patch(
                            b,
                            u,
                            lo + 0.39,
                            u + 0.6,
                            lo + 0.975,
                            (ROAD if side > 0 else Z) + 0.039 * side + 0.004,
                            finish("tactile", "ffcc63"),
                            "Tactile tile",
                            slope=(0, 0.0585 * side),
                        )
                    for end in (-1, 1):
                        cut = x + end * 1.8
                        b.shape(
                            [(cut, edge, ROAD - 0.012), (cut, edge, Z), (cut, upper, Z)],
                            (end * 0.008, 0, 0),
                            GRANITE,
                            "Return",
                        )
                    left = x + 1.8
    b.save(ambient=False)


def land():
    b = Block("Green", "Piazza")
    # Raised ground behind the public pavements. Central park and its eastern plaza.
    for y0, y1 in ((-84, -35.23), (-19.23, 18.77), (34.77, 84)):
        grass = finish("lawn", "d9e0cb")
        if y0 > 0:
            slab(b, 56.82, y0, 150, 57, Z - 0.016, grass, "Meadow", 4.79)
            slab(b, 90.42, 57, 150, y1, Z - 0.016, grass, "Meadow", 4.79)
        else:
            slab(b, 56.82, y0, 150, y1, Z - 0.016, grass, "Meadow", 4.79)
        if y0 < 0 < y1:
            slab(b, -20, y0, 15, y1, Z - 0.046, GRANITE, "West lot")
            slab(b, 15, y0, 34.56, -8.03, Z - 0.046, GRANITE, "North lot")
            slab(b, 15, 7.57, 34.56, y1, Z - 0.046, GRANITE, "South lot")
        else:
            slab(b, -20, y0, 34.56, y1, Z - 0.046, GRANITE, "House lots")
    b.barrier((65, -84, Z + 2.3), (171, 0.29, 5.3))
    for left, right in [(-20, 56.82), (90.42, 150)]:
        b.barrier(((left + right) / 2, 84, Z + 2.3), (right - left, 0.29, 5.3))
    for lo, hi in ((-84, MARINA - GANGWAY), (MARINA + GANGWAY, -4.81), (4.81, 84)):
        b.barrier((-20, (hi + lo) * 0.5, Z + 2.3), (0.28, hi - lo, 5.3))
    # The middle of the east block is occupied by the cinema beyond the lawn.
    for a, c in ((-84, CENTRE - 6.3), (CENTRE + 6.3, 84)):
        b.barrier((150, (a + c) / 2, Z + 2.3), (0.28, c - a, 5.3))
    b.save(ambient=False)
