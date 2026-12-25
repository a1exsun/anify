"""Ocean-front Deco amusement gallery. Walk in from the wheel or either end of the colonnade."""

from math import sin, cos, pi, degrees, atan2, hypot
from atelier import Block, metal, finish, glow
from street import fill
from terminus import PANE
from tower import DOWN as Z, BRASS, PEARL, STEEL, LAMP
from halo import MANGO, PEARL as CREAM, TANGERINE, PETROL, INK

HALL = (140, 54.15, Z)
BAYS = (-10.4, 0, 10.4)
DECK = 5.1
D = 9.64
A = 15.6
INDIGO = "18365a"
RUBY = "b7343a"
LEMON = "ffcb54"
AQUA = "77d4c7"
PALE = "fff1ce"
SAFFRON = glow("ffce6c")
TEAL = glow("62e7db")
GARNET = glow("ff6159")
WINE = finish("tile", "b03744")
BOTTLE = finish("satin", "204862", "Metal")
ENAMEL = finish("render", "ffedc8")
MARBLE = finish("terrazzo", "edd6b7")
TERRAZZO = finish("terrazzo", "254561")
CHROME = metal("b1c7c9")
SEASIDE = finish("limestone", "ede3d2")
WOOD = finish("oak", "c77d43")


def envelope():
    b = Block("Breakers", "Gala")
    # The underside clears visitors and machines. Keep the last stair flush with the roof.
    for x0, x1, y0, y1 in [(-0.382, 7.243, -A, A), (7.243, D, -A, -6.26), (7.243, D, 5.7, A)]:
        b.wall(((x0 + x1) / 2, (y0 + y1) / 2, DECK - 0.203), (x1 - x0, y1 - y0, 0.406), ENAMEL, name="Roof")
    b.wall((D - 0.099, 0, 2.382), (0.198, 2 * A, 4.82), TERRAZZO, name="Back")
    b.wall((7.302, -0.23, 2.573), (0.142, 11.946, 5.14), INDIGO, name="Spine")
    # First-storey cornice, with upper and lower shadow gaps.
    for z, t, d, skin in [
        (0.132, 0.29, 0.132, BOTTLE),
        (0.27, 0.041, 0.157, BRASS),
        (3.787, 0.371, 0.214, INDIGO),
        (4.717, 0.233, 0.343, SEASIDE),
        (4.977, 0.249, 0.42, PALE),
    ]:
        for s in (-1, 1):
            b.box((4.627, s * (A - 0.102), z), (9.821, d + 0.132, t), skin, name="Frieze")
        if z > 1:
            b.box((-0.143, 0, z), (d + 0.253, A * 2.029, t), skin, name="Cornice")
    for s in (-1, 1):
        y = s * (A - 0.149)
        # Small public entrances at either end; whole 2.8 m arrival fan remains free.
        b.wall((5.408, y, 4.062), (8.301, 0.219, 1.271), SEASIDE, name="Lintel")
        for x0, x1 in [(1.01, 2.969), (5.796, D - 0.1)]:
            b.wall(((x0 + x1) / 2, y, 1.734), (x1 - x0, 0.215, 3.491), SEASIDE, name="Wing")
            b.box(((x0 + x1) / 2, y - s * 0.126, 0.72), (x1 - x0, 0.073, 1.471), WINE, name="Tile")
            b.box(((x0 + x1) / 2, y + s * 0.112, 0.82), (x1 - x0, 0.039, 1.512), WINE, name="Skirt")
            b.box(((x0 + x1) / 2, y + s * 0.123, 1.614), (x1 - x0, 0.044, 0.068), BRASS, name="Stripe")
        for x in [1.214, 2.941, 5.824, 9.185]:
            b.box((x, y, 1.839), (0.286, 0.445, 3.84), INDIGO, 0.02, "Quoin")
            for z in (0.26, 2.98, 3.134):
                b.box((x, y, z), (0.309, 0.494, 0.072), BRASS, name="Collar")
        for t in (-1, 1):
            b.box((4.388, y + t * 0.157, 4.037), (3.542, 0.148, 0.766), BOTTLE, 0.048, "End panel")
            b.label_face("breakers", (4.388, y + t * 0.233, 4.037), (0, t, 0), 3.421, 0.716)
    for y in (-A, -5.2, 5.2, A):
        b.wall((0.056, y, 2.107), (0.729, 0.554, 4.255), INDIGO, 0.074, "Pier")
        for z, width, t, skin in [
            (0.232, 0.87, 0.477, RUBY),
            (0.49, 0.851, 0.087, BRASS),
            (3.246, 0.792, 0.116, BRASS),
            (3.412, 0.851, 0.148, AQUA),
            (3.615, 0.963, 0.217, INDIGO),
        ]:
            b.box((0.056, y, z), (width, width * 0.871, t), skin, 0.017, "Capital", segs=1)
        for v in (-0.167, 0.167):
            b.box((-0.316, y + v, 1.904), (0.061, 0.036, 2.625), BRASS, name="Pinstripe")
        b.box((-0.323, y, 1.928), (0.112, 0.146, 1.633), TEAL, 0.023, "Tube")
    for y in BAYS:
        for s in (-1, 1):
            v = y + 3.306 * s
            b.barrier((0.203, v, 1.843), (0.143, 3.347, 3.796))
            b.box((0.203, v, 0.432), (0.237, 3.283, 0.898), WINE, name="Stall riser")
            b.box((0.168, v, 0.881), (0.391, 3.281, 0.112), SEASIDE, 0.018, "Sill")
            b.box((0.2, v, 2.296), (0.023, 3.262, 2.741), PANE, name="Light")
            for j in range(4):
                b.box((0.19, v + (j - 1.5) * 1.063, 2.261), (0.112, 0.075, 2.815), BOTTLE, name="Mullion")
            b.box((0.19, v, 2.974), (0.117, 3.276, 0.064), BOTTLE, name="Transom")
            b.box((0.18, v, 3.282), (0.056, 3.254, 0.546), AQUA, name="Spandrel")
        for s in (-1, 1):
            b.box((0.109, y + 1.595 * s, 1.821), (0.345, 0.201, 3.712), BOTTLE, 0.025, "Entry")
        b.box((0.197, y, 3.539), (0.24, 3.31, 0.433), PETROL, name="Gantry")
        b.box((-0.642, y, 3.014), (1.89, 4.28, 0.171), INDIGO, 0.054, "Canopy")
        b.box((-0.656, y, 3.107), (1.976, 4.344, 0.081), RUBY, 0.029, "Rim")
        b.box((-0.657, y, 2.907), (1.943, 4.331, 0.069), SAFFRON, 0.022, "Lightbox")
        for j in range(3):
            b.box((-0.867, y + (j - 1) * 1.259, 2.851), (0.871, 0.085, 0.063), TEAL, 0.019, "Strip")
    b.box((0.581, 0, 4.236), (0.142, A * 2, 0.812), ENAMEL, name="Clerestory")
    for y in BAYS:
        b.lamp((3.569, y, 2.903), 124, 6.279, (1, 0.866, 0.798))
        b.lamp((7.076, y, 3.087), 64, 5.51, (0.738, 0.949, 1))
    b.save(poses=[HALL], shadow=True)


def hall():
    b = Block("Speckle", "Gala")
    for s in (-1, 1):
        b.box((4.52, s * 14.946, 3.584), (9.424, 0.116, 0.079), BOTTLE, name="End sound bar")
    for j in range(15):
        y = (j - 7) * 2.026
        for x in [1.851, 5.572]:
            b.box((x, y, 4.594), (3.23, 0.242, 0.182), INDIGO, 0.039, "Tray")
            b.box((x, y, 4.491), (3.142, 0.158, 0.079), TEAL if j % 2 else SAFFRON, 0.013, "Bar")
        for x in [0.703, 3.772, 6.74]:
            b.disc((x, y, 4.606), 0.116, 0.308, BOTTLE, 12, name="Pot")
            b.disc((x, y, 4.439), 0.102, 0.026, LAMP, 12, name="Downlight")
    for x0, x1, tile in [
        (0.092, 2.512, TERRAZZO),
        (2.512, 2.667, WINE),
        (2.667, 5.846, MARBLE),
        (5.846, 6.001, WINE),
        (6.001, D - 0.119, TERRAZZO),
    ]:
        fill(b, x0, -A, x1, A, 0.023, tile, "Floor", 2.31)
    # The centre aisle links both end doors. Ceramic diamonds identify the three entrances.
    for y in BAYS:
        for j in range(5):
            s = 0.1341 if j % 2 == 0 else 0.309
            b.box(
                (4.268, y + (j - 2) * 0.719, 0.028),
                (s, s, 0.006),
                RUBY if j % 2 == 0 else PETROL,
                name="Diamond",
                rot=(0, 0, 45),
            )
        for i in [-1, 1]:
            b.box((4.268, y + i * 4.771, 0.026), (3.153, 0.071, 0.005), PETROL, name="Inlay")
    b.barrier((D * 0.5, 0, -0.067), (D, 31.197, 0.18))
    for j in (-1, 1):
        b.box((-0.421, 9.561 * j, 4.203), (0.211, 9.776, 1.398), INDIGO, 0.093, "Fascia")
        for i in [-1, 1]:
            b.box((-0.546, 9.561 * j, i * 0.526 + 4.203), (0.061, 9.627, 0.095), GARNET, name="Tube")
        for i in range(14):
            b.ball((-0.603, j * 9.561 + (i - 6.5) * 0.682, 4.203), 0.089, SAFFRON, "Lamp", 8, 5)
    b.box((-0.512, 0, 4.34), (0.717, 9.602, 2.277), WINE, 0.113, "Enamel")
    b.box((-0.894, 0, 4.34), (0.159, 9.414, 2.119), BRASS, 0.074, "Frame")
    b.label_face("breakers", (-0.977, 0, 4.34), (-1, 0, 0), 9.286, 2.023)
    for y in (-13.43, 13.43):
        b.rod((0, y, 4.289), (-2.731, y, 4.289), 0.09, BOTTLE, "Projector")
        b.rod((0, y, 3.648), (-2.38, y, 4.279), 0.091, BRASS, "Brace")
        b.disc((-2.063, y, 4.255), 1.061, 0.232, BOTTLE, 40, (90, 0, 0), "Blade")
        for s in (-1, 1):
            b.roundel("sail", (-2.063, y + 0.119 * s, 4.255), (0, s, 0), 1.048)
    b.save(poses=[HALL])


def stair():
    b = Block("SurfSteps", "Gala")
    n = 30
    span = 11.4
    rise = DECK - 0.023
    step = rise / n
    going = span / n
    angle = atan2(rise, span)
    x = 8.416
    h = DECK - rise * 0.5
    # Contact plane tangent to successive nosings. Exactly meets the roof at y=5.70.
    b.barrier((x, 0, h - 0.106 / cos(angle)), (hypot(span, rise), 2.07, 0.212), (degrees(angle), 90, 0))
    for i in range(n):
        y = going * (i + 0.5) - 5.7
        z = 0.023 + step * (i + 1)
        b.box((x, y, z - 0.076), (2.101, going + 0.012, 0.152), WOOD, 0.009, "Going", segs=1)
        b.box((x, y - going * 0.5, z - 0.069), (2.1, 0.043, 0.143), INDIGO, 0.006, "Riser", segs=1)
        b.box((x, y - going * 0.5, z - 0.014), (2.106, 0.055, 0.031), LEMON, 0.005, "Noseline", segs=1)
        for s in (-1, 1):
            b.box(
                (x + 0.934 * s, y - going * 0.5 - 0.024, z - 0.084),
                (0.082, 0.013, 0.043),
                SAFFRON,
                name="Step light",
            )
    for s in (-1, 1):
        x0 = x + s * 0.869
        b.box(
            (x + s * 0.988, 0, h - 0.141),
            (0.102, hypot(span, rise), 0.269),
            BOTTLE,
            name="Stringer",
            rot=(degrees(angle), 0, 0),
        )
        for i in range(11):
            y = -5.7 + span * i / 10
            z = 0.023 + rise * i / 10
            b.disc((x0, y, z + 0.43), 0.032, 1.052, INDIGO, 9, name="Support")
        b.rod((x0, -5.7, 0.988), (x0, 5.7, 6.065), 0.041, BRASS, "Rail")
    # Stone cap across the blind end, egress at the high end.
    for x1, x2, y1, y2 in [(7.33, 9.433, -6.313, -6.313), (7.178, 7.178, -6.313, 5.921)]:
        length = hypot(x2 - x1, y2 - y1)
        count = round(length / 0.894)
        b.barrier(
            ((x1 + x2) * 0.5, (y1 + y2) * 0.5, DECK + 0.481), (0.158 + abs(x2 - x1), 0.158 + abs(y2 - y1), 2.27)
        )
        for i in range(count + 1):
            b.disc(
                (x1 + (x2 - x1) * i / count, y1 + (y2 - y1) * i / count, DECK + 0.56),
                0.042,
                1.12,
                BOTTLE,
                8,
                name="Post",
            )
        for z in (0.153, 0.411, 0.688, 1.094):
            b.rod((x1, y1, DECK + z), (x2, y2, DECK + z), 0.039 if z > 1 else 0.024, BRASS, "Bar", 8)
    for z in (1.03, 3.16):
        b.box((7.213, 0, z), (0.069, 11.963, 0.121), WINE, name="Frieze")
    for j in range(3):
        y = (j - 1) * 3.17
        # Printed wall panels within the upper gallery, outside the stair exclusion zone.
        b.disc((7.111, y, 2.033), 0.879, 0.183, INDIGO, 32, (0, 90, 0), "Plate")
        b.roundel("sail", (7.017, y, 2.033), (-1, 0, 0), 0.826)
    b.lamp((x, 0.32, 4.753), 69, 4.34, (0.83, 0.961, 1))
    b.save(poses=[HALL])


def deck():
    b = Block("SkyClub", "Gala")
    for x0, x1, y0, y1 in [(-0.29, 7.251, -A, A), (7.251, D, -A, -6.277), (7.251, D, 5.714, A)]:
        fill(b, x0, y0, x1, y1, DECK + 0.007, finish("tile", "e9cca5"), "Roof paving", 1.76)
    for x, y, u, v in [(-0.231, -A, -0.231, A), (9.49, -A, 9.49, A), (-0.231, -A, 9.49, -A), (-0.231, A, 9.49, A)]:
        length = hypot(u - x, v - y)
        count = round(length / 1.446)
        b.barrier(((x + u) * 0.5, (y + v) * 0.5, DECK + 1.19), (abs(u - x) + 0.156, abs(v - y) + 0.156, 2.47))
        b.box(
            ((x + u) * 0.5, (y + v) * 0.5, DECK + 0.119),
            (abs(u - x) + 0.178, abs(v - y) + 0.178, 0.236),
            BOTTLE,
            name="Curb",
        )
        for j in range(count):
            a = x + (u - x) * j / count
            c = y + (v - y) * j / count
            b.disc((a, c, DECK + 0.698), 0.067, 1.047, PETROL, 10, name="Post")
            b.disc((a, c, DECK + 1.219), 0.105, 0.073, BRASS, 10, name="Boss")
            for i in range(1, 6):
                b.disc(
                    (a + (u - x) * i / (6 * count), c + (v - y) * i / (6 * count), DECK + 0.717),
                    0.022,
                    0.988,
                    CREAM,
                    6,
                    name="Picket",
                )
        for z in (0.245, 1.191):
            b.rod((x, y, DECK + z), (u, v, DECK + z), 0.068, BRASS if z > 1 else BOTTLE, "Handrail", 10)
    # Windbreak with open pergolas at either end, framing the view of the island.
    for s in (-1, 1):
        y = s * 11.79
        for i in [-1, 1]:
            for j in [-1, 1]:
                x = 4.64 + 3.835 * i
                v = y + 2.69 * j
                b.wall((x, v, DECK + 1.422), (0.17, 0.17, 2.906), BOTTLE, 0.023, "Column")
                for z in [0.18, 2.586]:
                    b.box((x, v, DECK + z), (0.212, 0.212, 0.184), BRASS, 0.017, "Shoe")
            b.box((4.64, y + 2.69 * i, DECK + 2.876), (8.221, 0.209, 0.21), WOOD, name="Beam")
        for i in range(23):
            b.box(
                (4.64 + 0.376 * (i - 11), y, DECK + 3.04),
                (0.084, 6.502, 0.228),
                WOOD,
                0.009,
                "Blade",
                rot=(0, -15, 0),
                segs=1,
            )
        for i in range(2):
            x = 4.64 + (-1 if i else 1) * 2.193
            b.box(
                (x, y, DECK + 3.181),
                (4.127, 5.797, 0.032),
                finish("cloth", "f7db94" if i == 0 else "f1aa7b"),
                name="Sunsail",
            )
            for t in [-1, 1]:
                b.rod((x, y + 1.31 * t, DECK + 3.117), (x, y + 1.31 * t, DECK + 2.58), 0.017, INK, "Pendant", 7)
                b.disc((x, y + 1.31 * t, DECK + 2.521), 0.208, 0.14, PETROL, 16, name="Shade", r2=0.085)
                b.ball((x, y + 1.31 * t, DECK + 2.461), 0.106, LAMP, "Bulb", 9, 6)
    b.save(poses=[HALL], shadow=True)
