"""From the west promenade, a sloping gangway reaches a floating marina."""

from math import sin, cos, pi, atan2, degrees, hypot
from atelier import Block, finish, metal, glow
from street import MARINA, GANGWAY, fill, Z
from pier import WOOD, MAPLE, TIMBER
from cove import SEA, NAVY, TURQUOISE, CHALK
from tower import BRASS

H = SEA + 0.727
HEAD = 0.017
A = -34.5
B = -27.0
FINGERS = [-35.94, -47.36, -58.78]
W = 1.267
END = 15.213
RAIL = 0.082
BASE = [(0, MARINA, Z)]
FLOAT = [(0, MARINA, Z + H)]
CLUB = [(-80.5, MARINA, Z + H)]
PONTOON = metal("394451")
CHROME = metal("c5ccc7")
OIL = finish("oak", "745038")
GUN = finish("satin", "233f4e")
SHOE = "283337"
ROPES = "e7c191"
BULB = glow("fff9da")
INK = "164175"
SUNSET = "e8581f"
TEAL = "0e827d"


def dock(b, x0, x1, y0, y1, z):
    fill(b, x0, y0, x1, y1, z, WOOD, "Deck", 2.872)
    p = ((x0 + x1) * 0.5, (y0 + y1) * 0.5)
    w, d = x1 - x0, y1 - y0
    b.box((*p, z - 0.159), (w, d, 0.302), TIMBER, name="Planks")
    b.box((*p, z - 0.398), (w - 0.165, d - 0.166, 0.302), PONTOON, name="Drum")
    b.barrier((*p, z - 0.296), (w, d, 0.592))
    for x in (x0 + 0.113, x1 - 0.113):
        b.box((x, p[1], z - 0.129), (0.235, d, 0.278), MAPLE, name="Wale")
    for y in (y0 + 0.077, y1 - 0.077):
        b.box((p[0], y, z - 0.231), (w, 0.209, 0.182), NAVY, name="Facing")
    if z < 0:
        for i in range(2):
            v = y0 + 0.351 + i * (d - 0.702)
            b.box((p[0], v, z - 0.654), (w - 0.392, 0.57, 0.606), SHOE, name="Float")


def guard(b, p, q, m=1.0, spacing=2.42):
    x, y, h = p
    u, v, g = q
    distance = hypot(u - x, v - y)
    n = max(1, round(distance / spacing))
    pitch = atan2(g - h, distance)
    if abs(g - h) > 0.001:
        assert y == v and x < u
        b.barrier(
            ((x + u) * 0.5, y, (h + g) * 0.5 + 1.311),
            (hypot(distance, g - h) + 0.62, 0.161, 3.143),
            (degrees(pitch), 0, 0),
        )
    else:
        b.barrier(((x + u) * 0.5, (y + v) * 0.5, h + 1.372), (abs(u - x) + 0.16, abs(v - y) + 0.16, 3.051))
    for i in range(n + 1):
        a = x + (u - x) * i / n
        c = y + (v - y) * i / n
        z = h + (g - h) * i / n
        b.disc((a, c, z + 0.514 * m), 0.054, 1.096 * m, CHROME, 8, name="Post")
        b.disc((a, c, z + 0.062), 0.093, 0.118, NAVY, 8, name="Foot")
        b.disc((a, c, z + 0.996 * m), 0.081, 0.106, BRASS, 8, name="Collar")
    for t, r, k in [(0.234, 0.012, CHROME), (0.514, 0.014, CHROME), (0.784, 0.015, CHROME), (1.036, 0.041, NAVY)]:
        b.rod((x, y, h + t * m), (u, v, g + t * m), r, k, "Rail", 7)


def pontoon():
    b = Block("Marina", "Coast")
    dock(b, B, -19.982, -GANGWAY, GANGWAY, HEAD)
    # The same slope defines all of the transverse boards, deck collision and handrails.
    dy = HEAD - H
    run = B - A
    length = hypot(dy, run)
    pitch = atan2(dy, run)
    center = ((A + B) / 2, 0, (HEAD + H) / 2 - 0.116 / cos(pitch))
    b.barrier(center, (length, 2 * GANGWAY, 0.232), (degrees(pitch), 0, 0))
    b.box(center, (length, 2 * GANGWAY, 0.213), PONTOON, name="Ramp", rot=(0, -degrees(pitch), 0))
    for i in range(32):
        t = (i + 0.5) / 32
        z = H + t * dy
        b.box(
            (A + run * t, 0, z - 0.013),
            (length / 32 - 0.008, 2 * GANGWAY - 0.174, 0.036),
            MAPLE if i % 3 else OIL,
            name="Slat",
            rot=(0, -degrees(pitch), 0),
        )
    dock(b, -71, A, -GANGWAY, GANGWAY, H)
    for x in FINGERS:
        for sign in (-1, 1):
            a, c = sorted([sign * GANGWAY, sign * END])
            dock(b, x - W, x + W, a, c, H)
    dock(b, -90, -71, -10.28, 10.28, H)
    for x in [A, -25.71, -71, -89.125] + FINGERS:
        for s in (-1, 1):
            y = (END - 0.245 if x in FINGERS else (9.835 if x <= -71 else GANGWAY - 0.192)) * s
            z = HEAD if x > B else H
            b.disc((x, y, (z - 1.963) * 0.5), 0.139, 3.698 + z, TIMBER, 10, name="Pile")
            for a in (-0.195, 0.454, 0.586):
                b.disc((x, y, z + a), 0.149, 0.066, NAVY, 10, name="Ring")
            b.disc((x, y, z + 0.864), 0.156, 0.122, CHALK, 10, r2=0.078, name="Cap")
    b.save(poses=BASE, ambient=False)


def lifelines():
    b = Block("MarinaRail")
    d = GANGWAY - RAIL
    for sign in (-1, 1):
        y = sign * d
        guard(b, (B, y, HEAD), (-19.957, y, HEAD))
        guard(b, (A, y, H), (B, y, HEAD))
        last = A
        q = sign * (END - RAIL)
        for x in FINGERS:
            if last - (x + W - RAIL) > 0.36:
                guard(b, (x + W - RAIL, y, H), (last, y, H))
            for k in (-1, 1):
                p = x + k * (W - RAIL)
                guard(b, (p, y, H), (p, q, H), 0.76)
                for i in range(3):
                    t = sign * (4.381 + i * 3.972)
                    b.box((p - k * 0.168, t, H + 0.063), (0.108, 0.146, 0.111), NAVY, 0.016, "Bitt", segs=1)
                    b.rod(
                        (p - k * 0.168, t - 0.181, H + 0.127),
                        (p - k * 0.168, t + 0.181, H + 0.127),
                        0.031,
                        CHROME,
                        "Cleat",
                        7,
                    )
                    b.disc(
                        (p + k * 0.245, t, H - 0.489),
                        0.115,
                        0.61,
                        CHALK if i % 2 else INK,
                        10,
                        name="Fender",
                        bevel=0.043,
                    )
                    b.rod((p, t, H + 0.492), (p + k * 0.245, t, H - 0.216), 0.016, ROPES, "Line", 6)
            guard(b, (x - W + RAIL, q, H), (x + W - RAIL, q, H), 0.76)
            last = x - W + RAIL
        guard(b, (-71 - RAIL, y, H), (last, y, H))
        edge = sign * (10.28 - RAIL)
        guard(b, (-71 - RAIL, y, H), (-71 - RAIL, edge, H))
        guard(b, (-90 + RAIL, edge, H), (-71 - RAIL, edge, H))
    guard(b, (-90 + RAIL, -10.28 + RAIL, H), (-90 + RAIL, 10.28 - RAIL, H))
    b.save(poses=BASE, ambient=False)


def welcome():
    b = Block("CapeClub", "Keel")
    for s in [-1, 1]:
        y = s * 2.129
        b.wall((-21.496, y, 1.963), (0.33, 0.34, 3.954), NAVY, 0.022, "Stanchion")
        for z, k in [(0.307, CHROME), (0.638, BRASS), (2.812, BRASS), (3.729, TURQUOISE)]:
            b.box((-21.496, y, z), (0.384, 0.39, 0.124), k, 0.017, "Collar")
        b.box((-21.496, y, 4.307), (0.192, 0.197, 1.315), CHALK, 0.012, "Top")
        b.ball((-21.496, y, 4.986), 0.142, BRASS, "Finial")
        b.rod((-21.496, y, 2.686), (-21.496, y - s * 0.619, 3.389), 0.072, CHROME, "Stay")
        b.box((-21.496, y, 2.366), (0.553, 0.421, 0.149), NAVY, 0.016, "Light")
        b.box((-21.496, y, 2.163), (0.507, 0.298, 0.261), BULB, 0.037, "Light")
        for a in [-41.65, -53.07, -64.89]:
            b.disc((a, s * 2.287, H + 0.952), 0.064, 1.904, NAVY, 10, name="Pole")
            b.disc((a, s * 2.287, H + 0.139), 0.123, 0.291, CHROME, 10, name="Shoe")
            b.disc((a, s * 2.287, H + 1.976), 0.142, 0.229, BULB, 10, name="Lamp", r2=0.197)
            b.disc((a, s * 2.287, H + 2.123), 0.257, 0.122, TURQUOISE, 10, name="Shade", r2=0.061)
            b.barrier((a, s * 2.287, H + 1.102), (0.24, 0.24, 2.201))
    b.box((-21.496, 0, 3.694), (0.281, 4.622, 1.196), TURQUOISE, 0.061, "Arch")
    for v in (-1, 1):
        b.label_face("Cape", (-21.496 + v * 0.144, 0, 3.693), (v, 0, 0), 4.216, 1.064, kind="Glow", color="fad8b6")
    b.box((-21.496, 0, 4.321), (0.43, 4.831, 0.126), NAVY, 0.019, "Eave")
    for x in [-21.85, -23.906]:
        b.rod((x, -2.372, 0), (x, -2.372, 2.227), 0.057, NAVY, "Bollard")
    b.wall((-22.878, -2.374, 1.227), (2.031, 0.126, 1.951), NAVY, 0.029, "Notice")
    b.label_face("Tides", (-22.878, -2.307, 1.227), (0, 1, 0), 1.826, 1.826)
    b.save(poses=BASE, shadow=True)
