"""Whale Hall, a tide archive with a laminated timber roof over two public galleries."""

from math import pi, cos, sin, atan2, degrees, hypot
from atelier import Block, finish, glow, metal
from tower import DOWN as Z, BRASS, STEEL
from street import fill
from shopfront import glass

X = 13.5
Y = 57.5
BASE = [(X, Y, Z)]
W = 11.88
D = 15.0
EAVE = 8.54
RISE = 6.531
LEVEL = 4.62
RUN = 10.56
START = -11.62
END = START + RUN
STAIR = 8.565
DEEP = finish("tile", "17394a")
JADE = finish("tile", "1b656d")
SLATE = finish("terrazzo", "365568")
PLASTER = finish("render", "b5dad5")
CREAM = finish("limestone", "f4e9ce")
RUST = finish("oak", "834524")
HONEY = finish("oak", "dc9249")
ASH = finish("oak", "9f623d")
CORN = finish("limestone", "f5cd8b")
SEA = metal("337987")
GUN = metal("18364b")
MINT = "95dbca"
WHITE = "ffffef"
GLASS = finish("plain", "fffdf7", "Pane")
COPPER = metal("c48f57")
JET = metal("122431")
LIGHT = glow("b9fcff")
SUN = glow("ffe4ae")
SAND = finish("terrazzo", "e3d3aa")
GREY = finish("granite", "8f9795")
WAY = finish("walk", "d0cabf", "Paved")
WALK = finish("tile", "78a09e", "Paved")
LAWN = finish("lawn", "d0cfaa", "Paved")


def paving():
    b = Block("ShoalCourt", "Piazza")

    def deck(a, c, u, v, m, g=3.5):
        fill(b, a, c, u, v, 0.003, m, "Court", g)
        b.barrier(((u + a) * 0.5, (v + c) * 0.5, -0.096), (u - a, v - c, 0.198))

    # Land section x[-10.31..34.56], y[34.77..84].
    for a, u in [(-23.81, -18.614), (-18.614, -2.381), (2.381, 17.43), (17.43, 21.06)]:
        for c, v in [(-22.73, -18.971), (-18.971, -15), (-15, 15), (15, 19.431), (19.431, 26.499)]:
            if a in (-18.614, 2.381) and (c == -15):
                deck(-18.614 if a < 0 else W, c, -W if a < 0 else 17.43, v, WAY)
            else:
                m = WALK if c == -18.971 else WAY
                if c in (-22.73, 19.431) and a not in (-23.81, 17.43):
                    m = LAWN
                deck(a, c, u, v, m)
    deck(-2.381, -22.73, 2.381, -15, WAY)
    deck(-2.381, 15, 2.381, 26.499, WAY)
    for a in (-2.468, 2.468):
        for left, right in [(-22.726, -15.003), (15.002, 26.481)]:
            b.box((a, (left + right) * 0.5, 0.007), (0.149, right - left, 0.013), CREAM, name="Facing")
    b.save(poses=BASE, ambient=False)


def arch(t, y, r=0):
    return ((W + r) * cos(t), y, EAVE + (RISE + r) * sin(t))


def roof():
    b = Block("Carina")
    # The roof is opaque over services, glazed above the spine of the exhibition.
    n = 32
    for i in range(n):
        a, c = i * pi / n, (i + 1) * pi / n
        cap = 11 <= i < 21
        corners = [arch(t, y, 0.261) for t, y in [(a, -15.699), (a, 15.699), (c, 15.699), (c, -15.699)]]
        if cap:
            b.mesh(corners, [(0, 1, 2, 3)], GLASS, "Skylight")
        else:
            b.shape(
                corners, (-0.197 * cos((a + c) / 2), 0, -0.197 * sin((a + c) / 2)), SEA if i % 4 else GUN, "Copper"
            )
        b.rod(arch(a, -15.731, 0.281), arch(a, 15.731, 0.281), 0.057, GUN, "Seam", 6)
        if i % 3 == 1:
            b.rod(arch(a, -15.016, -0.156), arch(a, 15.016, -0.156), 0.118, ASH, "Stringer", 8)
    for k in range(9):
        y = (k - 4) * 3.738
        for i in range(n):
            a, c = i * pi / n, (i + 1) * pi / n
            corners = [arch(t, y - 0.147, r) for t, r in [(a, 0.256), (c, 0.256), (c, -0.397), (a, -0.397)]]
            b.shape(corners, (0, 0.294, 0), HONEY, "Laminate")
        b.tube([arch(i * pi / n, y, -0.451) for i in range(n + 1)], 0.086, RUST, "Intrados", 8)
        if k in (0, 8):
            b.rod((-11.81, y, 8.53), (11.81, y, 8.53), 0.071, GUN, "Tension rod")
            for pos in (9, 23):
                x, _, h = arch(pos * pi / n, y, -0.422)
                b.rod((x, y, h), (x, y, 8.521), 0.041, GUN, "Hanger", 8)
        for s in (-1, 1):
            for r in (2.636, 6.625):
                x = s * r
                b.rod((x, y, 14.881 if r < 3 else 13.868), (x, y, 10.66), 0.032, JET, "Drop", 7)
                b.disc((x, y, 10.54), 0.414, 0.301, GUN, 12, name="Pendant", r2=0.093)
                b.disc((x, y, 10.371), 0.378, 0.066, SUN, 12)
    for s in (-1, 1):
        for delta, m in [(0, SEA), (0.158, BRASS)]:
            b.tube(
                [arch(i * pi / n, s * (15.712 + delta), 0.091) for i in range(n + 1)],
                0.187 - delta * 0.468,
                m,
                "Bargeboard",
                8,
            )
        for y in (-15.013, 15.013):
            b.box((s * 11.742, y, EAVE - 0.08), (0.528, 0.57, 0.984), HONEY, name="End block")
    b.save(poses=BASE, shadow=True)


def atrium():
    b = Block("WhaleHall", "Journey")
    b.barrier((0, 0, -0.102), (W * 2, D * 2, 0.221))
    # A dark blue floor frames a continuous sunlit central hall.
    for u, v in [(-W, -6.508), (-6.5, -2.962), (-2.958, 2.958), (2.962, 6.50), (6.508, W)]:
        fill(b, u, -D, v, D, 0.009, SLATE if abs(u + v) > 12 else SAND, "Floor", 3.5)
    for s in (-1, 1):
        for r, w, m in ((6.51, 0.196, CORN), (6.704, 0.061, MINT), (2.96, 0.044, BRASS), (3.094, 0.061, DEEP)):
            b.box((s * r, 0, 0.009), (w, 30, 0.008), m, name="Inlay")
        x = s * 11.726
        b.barrier((x, 0, 4.315), (0.295, 30, 8.646))
        for z, w, h, m in [
            (0.506, 0.292, 1.054, DEEP),
            (1.074, 0.466, 0.132, CREAM),
            (4.613, 0.473, 0.388, HONEY),
            (8.362, 0.606, 0.454, JADE),
        ]:
            b.box((x, 0, z), (w, 30, h), m, name="Fascia")
        for k in range(9):
            y = (k - 4) * 3.738
            b.box((x, y, 4.288), (0.465, 0.482, 8.625), ASH, name="Pier")
            b.box((x + 0.252 * s, y, 4.361), (0.122, 0.238, 8.49), HONEY, name="Facing")
            for z in (1.076, 4.579, 8.177):
                b.box((x, y, z), (0.641, 0.612, 0.249), GUN, name="Collar")
            if k == 8:
                continue
            for z, h in [(2.761, 3.395), (6.506, 3.454)]:
                glass(b, (x, y + 1.869, z), (s, 0, 0), 3.627, h)
                for j in (1, 2):
                    b.box((x, y + 1.246 * j, z), (0.18, 0.078, h), SEA, name="Mullion")
            for z in (3.691, 7.285):
                b.box((x, y + 1.869, z), (0.18, 3.593, 0.102), SEA, name="Bar")
        y = s * 14.884
        for k in (-1, 1):
            b.barrier((k * 6.749, y, 4.228), (9.882, 0.289, 8.587))
            b.box((k * 6.731, y, 0.512), (9.863, 0.383, 1.118), DEEP, name="Plinth")
            b.box((k * 6.731, y, 1.096), (9.863, 0.467, 0.15), HONEY, name="Apron")
            glass(b, (k * 6.743, y, 4.765), (0, s, 0), 9.908, 7.383)
            for j in range(6):
                x = k * (1.851 + 1.931 * j)
                b.box((x, y, 4.317), (0.218, 0.255, 8.717), SEA, name="Upright")
                b.box((x, y + s * 0.274, 4.305), (0.089, 0.313, 8.656), ASH, name="Reed")
            for z in (3.31, 5.648, 7.421):
                b.box((k * 6.744, y, z), (9.913, 0.287, 0.164), GUN, name="Rail")
            b.wall((k * 1.856, y, 2.116), (0.368, 0.636, 4.227), CREAM, 0.044, "Jamb")
            b.box((k * 1.856, y + s * 0.319, 2.306), (0.126, 0.184, 3.527), GUN, name="Stile")
            # A pair of parked double doors and slim bronze pulls.
            b.barrier((k * 1.626, y - s * 0.774, 1.686), (0.214, 1.667, 3.39))
            for f in (0.127, 1.556):
                b.box((k * 1.626, y - s * f, 1.696), (0.137, 0.152, 3.366), GUN, 0.017, "Door stile")
            for z, h in ((0.211, 0.397), (3.238, 0.252), (1.119, 0.146)):
                b.box((k * 1.626, y - s * 0.837, z), (0.144, 1.367, h), GUN, name="Door rail")
            glass(b, (k * 1.631, y - s * 0.83, 1.749), (k, 0, 0), 1.451, 2.735)
            b.rod((k * 1.625, y - 1.366 * s, 1.114), (k * 1.47, y - 1.366 * s, 1.114), 0.036, BRASS, "Plate", 8)
            b.rod((k * 1.47, y - 1.366 * s, 0.756), (k * 1.47, y - 1.366 * s, 1.485), 0.031, BRASS, "Pull", 8)
        b.wall((0, y, 3.712), (3.968, 0.706, 0.618), CREAM, 0.027, "Head")
        glass(b, (0, y, 6.148), (0, s, 0), 3.679, 4.583)
        b.box((0, y, EAVE), (23.868, 0.546, 0.41), JADE, name="Beam")
        for j in range(16):
            t = j * pi / 16
            u = (j + 1) * pi / 16
            pts = [arch(t, y), arch(u, y), (0, y, EAVE)]
            b.mesh(pts, [(0, 1, 2)], GLASS, "Fanlight")
            b.rod((0, y, EAVE), arch(t, y), 0.078, SEA, "Ray", 8)
        b.tube(
            [(7.866 * cos(j * pi / 24), y, 8.54 + 4.26 * sin(j * pi / 24)) for j in range(25)], 0.081, GUN, "Bow", 8
        )
        b.disc((0, y + s * 0.178, 8.587), 1.374, 0.286, COPPER, 36, (90, 0, 0), "Radius")
        b.disc((0, y + s * 0.339, 8.587), 1.147, 0.136, LIGHT, 36, (90, 0, 0), "Centre")
        b.box((0, s * 15.841, 4.32), (12.411, 3.493, 0.384), DEEP, 0.073, "Canopy")
        b.box((0, s * 17.594, 4.318), (12.476, 0.168, 0.141), COPPER, name="Fillet")
        for j in (-1, 1):
            b.wall((5.481 * j, s * 16.995, 2.071), (0.293, 0.393, 4.141), HONEY, 0.021, "Doorpost")
            for x in (5.464, 5.886):
                b.rod((x * j, s * 17.396, 4.375), (x * j, s * 15.119, 7.231), 0.076, GUN, "Stay")
        b.box((0, s * 15.328, 5.852), (10.427, 0.422, 2.137), DEEP, 0.082, "Sign")
        b.typeface(
            "W H A L E   H A L L", (0, s * 15.575, 5.857), (0, s, 0), 9.236, 0.871, BRASS, 0.127, resolution=3
        )
        for x in (-9.585, 9.585):
            b.box((x, y + s * 0.49, 3.998), (3.023, 0.239, 4.332), CREAM, 0.039, "Print")
            b.label_face("Print2", (x, y + s * 0.621, 3.998), (0, s, 0), 2.741, 4.112)
    b.save(poses=BASE, shadow=True)


def balcony():
    b = Block("Baleen")
    alpha = atan2(LEVEL - 0.009, RUN)
    pitch = degrees(alpha)
    angle = (pitch, 90, 0)
    length = hypot(LEVEL - 0.009, RUN)
    mid = (START + END) * 0.5
    width = 2.687
    n = 30
    rise = (LEVEL - 0.009) / n
    tread = RUN / n
    inner = 6.402
    front = 10.938
    back = 13.762

    def walk(x0, y0, x1, y1):
        x = (x0 + x1) * 0.5
        y = (y0 + y1) * 0.5
        w = x1 - x0
        h = y1 - y0
        b.wall((x, y, LEVEL - 0.195), (w, h, 0.39), ASH, 0.024, "Mezzanine")
        count = round(h / 0.315)
        for i in range(count):
            b.box(
                (x, y0 + (i + 0.5) * h / count, LEVEL - 0.032),
                (w - 0.002, h / count - 0.006, 0.071),
                HONEY,
                name="Oak boards",
            )
        for p in (x0 + 0.181, x1 - 0.181):
            b.box((p, y, LEVEL - 0.476), (0.264, h, 0.207), GUN, name="Joist")

    def rail(x1, y1, x2, y2):
        dx, dy = x2 - x1, y2 - y1
        span = hypot(dx, dy)
        b.barrier(((x1 + x2) * 0.5, (y1 + y2) * 0.5, LEVEL + 1.03), (abs(dx) + 0.123, abs(dy) + 0.133, 2.192))
        for z, r, c in ((0.133, 0.04, GUN), (0.474, 0.029, SEA), (0.803, 0.023, STEEL), (1.133, 0.059, HONEY)):
            b.rod((x1, y1, LEVEL + z), (x2, y2, LEVEL + z), r, c, "Balustrade", 8)
        n = round(span / 1.51)
        for j in range(n + 1):
            x, y = x1 + dx * j / n, y1 + dy * j / n
            b.box((x, y, LEVEL + 0.541), (0.087, 0.087, 1.157), GUN, name="Stanchion")
            b.disc((x, y, LEVEL + 0.087), 0.092, 0.184, COPPER, 8)

    walk(-inner, front, inner, back)
    for y in (front + 0.063, back - 0.063):
        rail(-inner, y, inner, y)
    for s in (-1, 1):
        x = s * STAIR
        walk(*([inner, END, 11.498, back] if s > 0 else [-11.498, END, -inner, back]))
        rail(s * inner, END + 0.03, s * inner, front)
        rail(s * inner, back, s * 11.503, back)
        rail(s * 11.426, END, s * 11.426, back)
        b.barrier((s * 10.723, END, LEVEL + 0.932), (1.524, 0.147, 2.022))
        b.box((s * 10.747, END, LEVEL + 0.533), (1.52, 0.107, 1.144), JADE, 0.014, "Apron")
        b.barrier((s * 6.816, END, LEVEL + 0.932), (0.828, 0.159, 2.022))
        b.box((s * 6.816, END, LEVEL + 0.533), (0.826, 0.107, 1.144), SEA, name="Apron")
        b.barrier((x, mid, (LEVEL + 0.009) * 0.5 - 0.133 / cos(alpha)), (length, width, 0.266), angle)
        for j in range(n):
            h = 0.009 + (j + 1) * rise
            y = START + (j + 0.5) * tread
            b.box((x, y, h - 0.028), (width + 0.032, tread + 0.021, 0.056), HONEY, 0.008, "Tread", segs=1)
            b.box((x, y - 0.5 * tread, h - 0.114), (width, 0.049, 0.141), RUST, name="Riser")
            b.box((x, y - 0.5 * tread + 0.015, h + 0.001), (width - 0.012, 0.031, 0.004), BRASS, name="Nose")
        for k in (-1, 1):
            p = x + k * width * 0.5
            b.box(
                (p, mid, LEVEL * 0.5 - 0.182),
                (0.128, length + 0.12, 0.516),
                JADE,
                name="Stringer",
                rot=(pitch, 0, 0),
            )
            b.barrier((p, mid, LEVEL * 0.5 + 0.914), (length, 0.162, 2.364), angle)
            for j in range(11):
                h = 0.01 + (LEVEL - 0.01) * j / 10
                y = START + j * RUN / 10
                b.box((p, y, h + 0.512), (0.098, 0.088, 1.224), GUN, name="Spindle")
                b.box((p, y, h + 0.133), (0.124, 0.127, 0.109), BRASS, name="Stud")
            for h, r, m in ((0.186, 0.033, SEA), (0.516, 0.033, SEA), (0.805, 0.026, GUN), (1.119, 0.062, HONEY)):
                b.rod((p, START, 0.009 + h), (p, END, h + LEVEL), r, m, "Rail")
            # Closed spandrels leave no wedge between an inclined slab and the floor.
            b.shape(
                [(p - 0.036, START, 0), (p - 0.036, END, 0.0), (p - 0.036, END, LEVEL - 0.19)],
                (0.072, 0, 0),
                DEEP,
                "Spandrel",
            )
        for j in range(6):
            y = START + (j + 0.5) * RUN / 6
            h = (LEVEL - 0.228) * j / 6
            if h > 0.01:
                b.barrier((x, y, h / 2), (width, RUN / 6, h))
        b.wall((x, END + 0.041, 2.079), (width + 0.131, 0.119, 4.18), JADE, name="Return")
        for j in range(4):
            y = -0.636 + j * 4.691
            for p in (6.822, 11.108):
                b.wall((s * p, y, 2.138), (0.329, 0.336, 4.269), GUN, 0.014, "Stanchion")
                b.box((s * p, y, 0.229), (0.517, 0.526, 0.472), DEEP, 0.011, "Base")
                b.box((s * p, y, 3.885), (0.451, 0.461, 0.178), HONEY, name="Head")
            b.box((s * 8.964, y, 3.979), (5.043, 0.377, 0.326), ASH, name="Beam")
            b.disc((s * 8.963, y, 3.782), 0.356, 0.073, LIGHT, 18)
        b.lamp((s * 8.913, 4.21, 3.229), 268, 6.708, (0.71, 0.937, 1))
        b.lamp((s * 8.913, 9.62, 3.229), 268, 6.708, (0.71, 0.937, 1))
    b.save(poses=BASE, shadow=True)
