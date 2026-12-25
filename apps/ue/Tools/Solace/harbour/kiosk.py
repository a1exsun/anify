"""Market furniture. In shop space +X is towards the customer and +Y is to their left."""

from math import sin, cos, pi, hypot, degrees, atan2
from atelier import Block, metal, finish, glow, CREAM, INK, GOLD, tabletop
from tower import BRASS, LAMP, STEEL, SABLE
from fair import BASE, BAYS, BONE, BLUE, BOARDS, COCO, IRON, CORAL, QUINCE

SWATCH = ["286254", "841c41", "254460", "139786", "df4556", "316295"]
BORDER = ["fdc85a", "ffc4a3", "bbe1db", "ffeaa1", "ffcd6a", "fff0dc"]
RUN = 5.52
OFFSETS = (1.68, 0, -1.68)
LEFT = 2.68
JOIST = 3.24
TOP = 0.87
CUT = finish("oak", "ffcc8a")
PLUM = finish("oak", "75373c")


def placement(i):
    side = -1 if i % 2 else 1
    return (BASE[0] - side * LEFT, BASE[1] + BAYS[i // 2], BASE[2], 0 if side == 1 else 180, 1)


def canopy(b, pattern, trimmings):
    # A gusset down each side and a curved, individually cut valance on the front.
    for j in range(17):
        mid = (j - 8) * 0.34
        fabric = finish("cloth", pattern if j % 2 == 0 else BONE)
        b.box((-1.47, mid, 2.992), (3.73, 0.34, 0.047), fabric, name="Shade", rot=(0, 10.5, 0))

        def hem(a):
            return (0.328, mid + 0.17 * cos(a), 2.535 - 0.115 * sin(a))

        b.shape(
            [(0.328, mid + 0.17, 2.679)] + [hem(a * pi / 8) for a in range(9)] + [(0.328, mid - 0.17, 2.679)],
            (0.033, 0, 0),
            fabric,
            "Valance",
        )
    for s in (-1, 1):
        b.shape(
            [(-3.3, 2.852 * s, 3.325), (0.306, 2.852 * s, 2.656), (-3.3, 2.852 * s, 2.656)],
            (0, 0.041 * s, 0),
            pattern,
            "Gore",
        )
        b.box((-1.48, 2.884 * s, 2.659), (3.63, 0.079, 0.071), trimmings, 0.011, "Piping")
        b.box((-1.48, 2.884 * s, 2.982), (3.735, 0.054, 0.058), trimmings, 0.011, "Stay", rot=(0, 10.5, 0))


def stall(i):
    color = SWATCH[i]
    trim = BORDER[i]
    b = Block("Canvas" + str(i), "Fete")
    canopy(b, color, trim)
    b.box((-2.927, 0, 1.251), (0.185, 5.387, 2.502), finish("tile", color), 0.019, "Splashback")
    b.barrier((-2.92, 0, 1.306), (0.242, 5.42, 2.612))
    for z in (0.18, 0.924, 1.85, 2.175, 2.461):
        b.box((-2.812, 0, z), (0.079, 5.365, 0.051), trim, 0.008, "Tile border")
    b.wall((-2.535, 0, 0.421), (0.63, 5.33, 0.842), COCO, 0.027, "Server")
    b.box((-2.52, 0, 0.856), (0.739, 5.368, 0.061), CUT, 0.013, "Rear table")
    for k in range(9):
        y = (k - 4) * 0.58
        b.box((-2.21, y, 0.462), (0.037, 0.561, 0.671), BOARDS, 0.012, "Oak door")
        b.box((-2.205, y, 0.445), (0.048, 0.446, 0.561), COCO, 0.012, "Field")
        b.rod((-2.179, y + 0.198, 0.74), (-2.133, y + 0.198, 0.74), 0.03, BRASS, "Pull")
    for s in (-1, 1):
        for x in (-2.935, -0.161):
            b.wall((x, s * 2.57, 1.318), (0.141, 0.141, 2.636), COCO, 0.016, "Pole")
            for z in (0.142, 1.06, 2.292, 2.505):
                b.box((x, s * 2.57, z), (0.169, 0.169, 0.089), BRASS, 0.009, "Collar")
        b.box((-1.57, s * 2.57, 2.45), (2.78, 0.152, 0.191), BOARDS, name="Transom")
        b.box((-1.41, s * 2.57, 1.32), (2.45, 0.061, 0.082), BOARDS, name="Rail")
        # A double-faced, round aisle sign visible from either end.
        x = 0.496
        b.rod((-0.15, s * 2.57, 2.713), (0.917, s * 2.57, 2.713), 0.027, IRON, "Bracket")
        for k in (-1, 1):
            b.rod((x + k * 0.127, s * 2.57, 2.713), (x + k * 0.127, s * 2.57, 2.459), 0.012, BRASS, "Hanger")
        b.disc((x, s * 2.57, 2.161), 0.351, 0.071, BRASS, 32, (90, 0, 0), "Badge", 0.009)
        for k in (-1, 1):
            b.roundel("mark" + str(i), (x, s * 2.57 + k * 0.039, 2.161), (0, k, 0), 0.34)
        for k in (-1, 1):
            b.rod(
                (-0.126, s * 1.541 + k * 0.242, JOIST - 0.503), (-0.126, s * 1.541 + k * 0.242, 2.48), 0.021, IRON
            )
        b.box((-1.381, s * 1.39, 2.551), (0.153, 1.87, 0.05), LAMP, 0.019, "Strip")
        for y in (0.74, 2.019):
            b.rod((-1.381, s * y, 2.551), (-1.381, s * y, 2.996), 0.023, INK)
    b.box((-0.125, 0, 2.55), (0.16, 5.411, 0.172), SABLE, 0.009, "Bar")
    b.box((-0.11, 0, 2.131), (0.134, 3.926, 0.926), color, 0.034, "Fascia")
    b.label_face("stall" + str(i), (-0.039, 0, 2.131), (1, 0, 0), 3.846, 0.916)
    # Low display table. The coloured skirt and brass numbers read even from the crossing.
    b.wall((-0.483, 0, 0.409), (0.925, 5.183, 0.818), BOARDS, 0.017, "Counter")
    b.box((-0.019, 0, 0.453), (0.049, 5.097, 0.529), finish("cloth", color), 0.016, "Apron")
    b.box((-0.063, 0, 0.119), (0.13, 5.245, 0.132), SABLE, 0.014, "Toe")
    for k in range(-11, 12):
        b.box((0.006, 0.21 * k, 0.454), (0.014, 0.024, 0.529), color, name="Pleat")
    for z in (0.211, 0.694):
        b.box((0.014, 0, z), (0.017, 5.05, 0.023), trim, name="Braid")
    b.box((-0.453, 0, TOP - 0.03), (1.066, 5.478, 0.06), CUT, 0.016, "Plank")
    for y in OFFSETS:
        b.disc((0.022, y, 0.459), 0.216, 0.042, BRASS, 24, (0, 90, 0), "Emblem")
        b.roundel("mark" + str(i), (0.046, y, 0.459), (1, 0, 0), 0.204)
    for j, y in enumerate(OFFSETS):
        # Brass clips — never lay a label flat on top of the produce.
        b.box((0.029, y, 0.888), (0.075, 0.346, 0.036), IRON, 0.007, "Base")
        b.disc((0.032, y, 0.942), 0.017, 0.084, BRASS, 10, name="Stem")
        b.box((0.032, y, 1.091), (0.017, 0.324, 0.254), SABLE, 0.007, "Tag")
        b.label_face("price" + str(i * 3 + j), (0.044, y, 1.091), (1, 0, 0), 0.319, 0.242)
    b.save(poses=[placement(i)])


def stands():
    for i in range(6):
        stall(i)
