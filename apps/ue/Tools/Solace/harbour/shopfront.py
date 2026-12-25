"""Cape Street shop houses. One open passage and two display bays on each shopfront."""

from math import sin, cos, pi, atan2, degrees
from random import Random
from atelier import Block, finish, glow, metal, WHITE, TEAL, CREAM, GOLD, INK
from street import fill, CENTRE as Y
from tower import DOWN as Z, PEARL, JADE, PAPER, OCHRE, BRASS, STEEL, SABLE, LAMP
from reception import PATINA, EBONY, WALNUT
from parkside import IRON
import lib

MATIN = (34.56, Y - 13.5, Z)
MOOR = (34.56, Y + 13.5, Z)
RUSSET = finish("render", "a4402b")
COBALT = finish("render", "215568")
LINEN = finish("cloth", "fff2ca")
MAPLE = finish("oak", "c59063")
PLASTER = finish("render", "efdbab")
SHELL = finish("limestone", "eee4cd")
DUCK = metal("37686c")
GLASS = finish("plain", WHITE, "Pane")


def glass(b, p, n, w, h):
    b.label_face("plain", p, n, w, h, kind="Pane")


def doors(b, skin):
    # Each leaf is parked at a right angle inside the shop.
    for s in (-1, 1):
        y = s * 1.071
        b.barrier((-0.626, y, 1.33), (1.156, 0.134, 2.66))
        for x in (-1.165, -0.133):
            b.box((x, y, 1.313), (0.114, 0.139, 2.58), skin, 0.009, "Stile")
        for z, h in ((0.227, 0.413), (2.497, 0.209), (1.048, 0.073)):
            b.box((-0.648, y, z), (0.936, 0.122, h), skin, 0.009, "Rail")
        for side in (-1, 1):
            v = y + side * 0.071
            b.box((-0.648, v, 0.219), (0.946, 0.019, 0.176), BRASS, 0.006, "Kick plate")
            for h in (0.898, 1.273):
                b.rod((-1.077, v, h), (-1.077, v + side * 0.078, h), 0.019, PATINA, "Handle foot")
            b.rod((-1.077, v + side * 0.077, 0.82), (-1.077, v + side * 0.077, 1.369), 0.023, BRASS, "Handle")
        glass(b, (-0.648, y, 1.411), (0, s, 0), 0.941, 2.031)
        for z in (0.307, 1.342, 2.246):
            b.disc((-0.156, y + s * 0.081, z), 0.025, 0.117, BRASS, 12, name="Hinge")
    b.barrier((-0.046, 0, 3.491), (0.192, 2.278, 1.784))
    b.box((-0.023, 0, 2.688), (0.249, 2.443, 0.143), skin, 0.017, "Lintel")
    b.box((0.061, 0, 2.756), (0.118, 2.319, 0.042), BRASS, 0.008, "Fillet")
    for s in (-1, 1):
        b.box((-0.018, s * 1.167, 1.837), (0.283, 0.188, 3.674), skin, 0.016, "Frame")
        b.box((0.116, s * 1.167, 1.85), (0.055, 0.068, 3.697), BRASS, 0.011, "Facing")
    glass(b, (-0.057, 0, 3.209), (1, 0, 0), 2.167, 0.974)
    for r in (0.446, 0.908):
        b.tube(
            [(0.016, r * cos(k * pi / 24), 2.733 + r * sin(k * pi / 24)) for k in range(25)],
            0.026,
            BRASS,
            "Fanlight",
            8,
        )
    for k in range(1, 8):
        t = pi * k / 8
        b.rod((0.016, 0, 2.733), (0.016, 0.908 * cos(t), 2.733 + 0.908 * sin(t)), 0.018, BRASS, "Sunbeam", 6)
    b.rod((-0.023, 0, 2.737), (0.076, 0, 2.737), 0.153, PATINA, "Sun", 24)
    b.box((-0.036, 0, 0.006), (0.381, 2.246, 0.012), SABLE, name="Threshold")
    for x in (-0.148, 0.071):
        b.box((x, 0, 0.014), (0.029, 2.222, 0.005), BRASS, name="Sill")


def bay(b, skin, p, n, width):
    # Standard bay, with an enclosed lower panel and a row of small transom lights.
    x, y = p
    dx, dy = n

    def pos(u, v, z):
        return x + v * dx + u * dy, y + v * dy - u * dx, z

    def size(w, d, h):
        return (d, w, h) if dx else (w, d, h)

    b.barrier(pos(0, 0, 1.901), size(width, 0.148, 3.802))
    for z, d, h, t, tag in [
        (0.251, 0.253, 0.502, skin, "Stall riser"),
        (0.084, 0.298, 0.168, EBONY, "Plinth"),
        (0.49, 0.3, 0.037, BRASS, "Detail"),
        (0.551, 0.361, 0.094, PEARL, "Sill"),
        (2.636, 0.197, 0.143, skin, "Transom"),
        (2.711, 0.227, 0.047, BRASS, "Cap"),
        (3.699, 0.196, 0.119, skin, "Rail"),
    ]:
        b.box(pos(0, 0, z), size(width, d, h), t, 0.008, tag, segs=1)
    glass(b, pos(0, 0, 2.128), (dx, dy, 0), width - 0.039, 3.078)
    count = round(width / 1.31)
    for k in range(count * 2 + 1):
        u = width * (k / (count * 2) - 0.5)
        if not k % 2:
            b.box(pos(u, 0, 2.124), size(0.092, 0.151, 3.169), skin, 0.007, "Mullion")
            b.box(pos(u, 0.076, 2.104), size(0.023, 0.039, 3.1), BRASS, name="Trim")
        else:
            b.box(pos(u, 0, 3.188), size(0.055, 0.123, 0.964), skin, 0.006, "Glazing bar")
            b.box(pos(u, 0.127, 0.327), size(width / count - 0.12, 0.03, 0.182), PATINA, 0.009, "Panel")
            b.box(pos(u, 0.149, 0.327), size(width / count - 0.17, 0.018, 0.132), skin, 0.004, "Recess", segs=1)
    for u in (-width * 0.5, width * 0.5):
        b.box(pos(u, 0, 1.913), size(0.16, 0.238, 3.826), skin, 0.012, "End stile")


def awning(b, y, w, colour):
    count = 13
    for k in range(count):
        delta = w / count
        c = y + delta * (k / count - 0.5) * count
        skin = colour if k % 2 == 0 else LINEN

        # Curved canvas stripes and a separate scalloped skirt.
        def vault(u, v):
            t = v * pi * 0.5
            return 0.095 + 1.616 * sin(t), c + delta * u, 2.787 + 0.884 * cos(t)

        for v in range(8):
            boundary = [vault(0, v / 8), vault(1, v / 8), vault(1, (v + 1) / 8), vault(0, (v + 1) / 8)]
            b.shape(boundary, (-0.005, 0, -0.014), skin, "Canvas")
        skirt = [(1.718, c, 2.801), (1.718, c + delta, 2.801)]
        skirt.extend(
            [
                (1.718, c + delta * (0.5 + 0.5 * cos(t * pi / 10)), 2.656 - 0.109 * sin(t * pi / 10))
                for t in range(11)
            ]
        )
        b.shape(skirt, (-0.026, 0, 0), skin, "Scallop")
    for s in (-1, 1):
        v = y + s * (w * 0.5 - 0.036)
        b.rod((0.025, v, 2.278), (1.69, v, 2.732), 0.021, PATINA, "Stay")
        b.rod((0.077, v, 3.614), (0.925, v, 2.51), 0.018, PATINA, "Stay")
        b.ball((0.074, v, 2.287), 0.054, BRASS, "Socket")
    b.rod((1.655, y - w * 0.519, 2.797), (1.655, y + w * 0.519, 2.797), 0.047, EBONY, "Roller", 12)


def shell(name, base, side, title, skin):
    b = Block(name, "Maison")
    doors(b, skin)
    b.barrier((-5.735, 0, -0.137), (11.47, 11, 0.274))
    b.box((-5.735, 0, -0.159), (11.47, 11, 0.304), EBONY, name="Subfloor")
    fill(
        b,
        -11.47,
        -5.5,
        0,
        5.5,
        0,
        finish("octagon" if side < 0 else "boards", WHITE, "Paved"),
        "Bakery tiles" if side < 0 else "Oak floor",
        2.77,
    )
    b.wall((-5.735, 0, 4.353), (11.47, 11, 0.293), PEARL, name="Slab")
    b.wall((-11.364, 0, 2.122), (0.209, 10.996, 4.285), PLASTER)
    b.wall((-5.735, -5.397 * side, 2.122), (11.47, 0.2, 4.285), PAPER)
    b.wall((-8.547, 5.397 * side, 2.122), (5.844, 0.2, 4.285), PLASTER)
    b.wall((-0.224, 5.248 * side, 2.111), (0.447, 0.504, 4.222), skin, 0.012, "Corner")
    b.box((0.002, 5.248 * side, 2.111), (0.038, 0.079, 4.222), BRASS, 0.006, "Corner trim")
    b.wall((-0.226, -5.289 * side, 2.111), (0.452, 0.407, 4.223), skin, 0.011, "Inner jamb")
    # Two broad bays and a wraparound window onto the side street.
    for s in (-1, 1):
        bay(b, skin, (-0.105, s * 3.156), (1, 0), 3.891)
        awning(b, s * 3.17, 3.817, finish("cloth", "bc4328" if side < 0 else "286680"))
    bay(b, skin, (-3.04, side * 5.386), (0, side), 5.231)
    b.box((-3.039, side * 5.386, 3.962), (5.255, 0.216, 0.497), skin, name="Fascia")
    b.box((-0.071, 0, 3.979), (0.226, 10.9, 0.522), skin, name="Lintel")
    b.box((0.114, 0, 3.882), (0.162, 10.962, 0.123), BRASS, 0.011, "Line")
    b.box((0.118, 0, 4.183), (0.186, 11, 0.33), skin, 0.011, "Frieze")
    # Interior wainscot, ceiling grid and decorative tile.
    for dx, dy, w, d in (
        (-11.203, 0, 0.119, 10.704),
        (-5.739, -5.24 * side, 11.186, 0.128),
        (-8.495, side * 5.237, 5.641, 0.131),
    ):
        for h, dz, m in ((0.587, 1.169, skin), (0.102, 0.206, EBONY), (1.174, 0.079, MAPLE), (1.236, 0.039, BRASS)):
            b.box((dx, dy, h), (w + 0.021 * (h > 1), d + 0.021 * (h > 1), dz), m, 0.007, "Panelling", segs=1)
    for i in range(4):
        x = -1.223 - 2.949 * i
        b.box((x, 0, 4.102), (0.231, 10.805, 0.213), WALNUT, 0.013, "Beam")
        b.box((x, 0, 3.98), (0.173, 10.805, 0.041), MAPLE, 0.006, "Edge")
        for y in (-3.586, 0, 3.586):
            b.disc((x, y, 3.933), 0.14, 0.068, PATINA, 16, name="Recess")
            b.disc((x, y, 3.898), 0.115, 0.009, LAMP, 16, name="Diffuser")
    for y in (-2.738, 2.738):
        b.box((-5.7, y, 4.112), (11.25, 0.139, 0.166), OCHRE, 0.009, "Rail")
    # Pavement sign on the side nearest to the apartment.
    y = -side * 2.72
    x = 2.276
    b.barrier((x, y, 0.592), (0.602, 0.937, 1.18))
    for s in (-1, 1):
        b.box((x + s * 0.169, y, 0.628), (0.038, 1.02, 1.152), SABLE, 0.008, "Sign frame", rot=(0, -s * 15, 0))
        centre = (x + s * 0.159, y, 0.747)
        b.label_face(title + "Bill", centre, (s * cos(pi / 12), 0, sin(pi / 12)), 0.927, 0.688)
        for t in (-1, 1):
            b.rod((x + s * 0.334, y + t * 0.463, 0.022), (x + s * 0.02, y + t * 0.463, 1.19), 0.039, MAPLE, "Leg")
            b.ball((x + s * 0.334, y + t * 0.463, 0.029), 0.036, EBONY, "Foot", 8, 5)
    b.rod((x, y - 0.54, 1.186), (x, y + 0.54, 1.186), 0.047, BRASS, "Hinge", 12)
    # Mounted bilingual enamel in the arch, round projecting sign perpendicular to the frontage.
    b.box((0.258, 0, 3.947), (0.16, 2.924, 0.729), PATINA, 0.031, "Nameplate")
    b.label_face(title + "Name", (0.341, 0, 3.947), (1, 0, 0), 2.826, 0.687)
    for s in (-1, 1):
        b.box((0.227, s * 3.48, 4.079), (0.107, 3.412, 0.032), BRASS, 0.005, "Inlay", segs=1)
    y = 5.218 * side
    b.box((0.147, y, 3.696), (0.258, 0.175, 1.354), EBONY, 0.009, "Bracket")
    b.rod((0.16, y, 4.241), (1.649, y, 4.241), 0.048, BRASS, "Boom")
    b.rod((0.16, y, 3.539), (0.779, y, 4.232), 0.037, PATINA, "Brace")
    b.ball((1.656, y, 4.241), 0.081, BRASS, "Knop")
    for dx in (-0.289, 0.289):
        b.rod((1.106 + dx, y, 3.888), (1.106 + dx, y, 4.24), 0.018, PATINA, "Hanger")
    b.rod((1.106, y - 0.114, 3.449), (1.106, y + 0.114, 3.449), 0.577, BRASS, "Trade sign", 40)
    for s in (-1, 1):
        b.roundel(title, (1.106, y + 0.119 * s, 3.449), (0, s, 0), 0.559)
    y = 1.752 * side
    b.box((0.036, y, 1.697), (0.064, 0.709, 0.367), PATINA, 0.018, "Hours")
    b.label_face(title + "Open", (0.071, y, 1.697), (1, 0, 0), 0.677, 0.336)
    for dy in (-0.245, 0.245):
        b.rod((0.017, y + dy, 1.851), (0.017, y, 2.293), 0.008, EBONY, "String", 6)
    for x in (-2.939, -8.117):
        for y in (-2.284, 2.284):
            b.lamp((x, y, 2.649), 197, 5.123, (1, 0.833, 0.624) if side < 0 else (1, 0.938, 0.798))
    b.save(poses=[base], shadow=True)


def matin():
    shell("Matin", MATIN, -1, "matin", RUSSET)


def moor():
    shell("Moor", MOOR, 1, "moor", COBALT)


def lintels(name, base, side, ink, levels, style):
    b = Block(name, "Maison")
    wall = PLASTER if side < 0 else finish("render", "ebd9bc")
    high = 4.49 + levels * 3.439
    for i in range(levels):
        h = 4.49 + i * 3.439
        b.box((-5.766, 0, h + 1.72), (11.334, 10.836, 3.44), wall, name="Upper wing")
        for j in range(4):
            w = 2.749
            along = (j - 1.5) * w
            t = along
            # Fluted stone fins separate the brick or glazed tile panels.
            b.label_face(
                "brick" if side < 0 else "floret",
                (-0.075, t, h + 1.732),
                (1, 0, 0),
                w,
                3.311,
                color="fffbea" if side < 0 else "dbcdbf",
            )
            b.label_face(
                "brick" if side < 0 else "floret", (-5.748 + t, 5.433 * side, h + 1.732), (0, side, 0), w, 3.311
            )
            for k in range(2):
                if k == 0:
                    n = (1, 0, 0)

                    def pt(d, y, z):
                        return d, t + y, h + z

                    def size(d, w, z):
                        return d, w, z

                else:
                    n = (0, side, 0)

                    def pt(d, y, z):
                        return -5.748 + t + y, side * (5.5 + d), h + z

                    def size(d, w, z):
                        return w, d, z

                b.box(pt(-0.019, 0, 1.639), size(0.208, 1.945, 2.453), SHELL, 0.018, "Reveal", segs=1)
                b.box(pt(0.087, 0, 1.634), size(0.11, 1.69, 2.226), ink, 0.012, "Frame", segs=1)
                b.chart = "Crown"
                b.label_face(
                    "window" + str((j + 2 * i + 2 * k + (0 if side < 0 else 3)) % 8),
                    pt(0.146, 0, 1.641),
                    n,
                    1.541,
                    2.089,
                )
                b.chart = "Maison"
                for u in (-0.251, 0.251):
                    b.box(pt(0.164, u, 1.64), size(0.047, 0.04, 2.153), ink, name="Sash")
                b.box(pt(0.141, 0, 0.521), size(0.428, 2.022, 0.139), PEARL, 0.018, "Sill", segs=1)
                b.box(pt(0.095, 0, 2.922), size(0.357, 2.147, 0.14), PEARL, 0.019, "Hood", segs=1)
                if side < 0:
                    b.box(pt(0.089, 0, 2.856), size(0.304, 0.196, 0.341), SHELL, name="Keystone")
                    for u in (-0.77, 0.77):
                        b.box(pt(0.097, u, 0.299), size(0.224, 0.149, 0.316), PEARL, name="Corbel")
                else:
                    b.box(pt(0.359, 0, 0.508), size(0.747, 2.297, 0.153), SHELL, 0.013, "Balcony", segs=1)
                    b.rod(pt(0.713, -1.094, 1.389), pt(0.713, 1.094, 1.389), 0.045, DUCK, "Balustrade", 8)
                    for u in (-1.094, 1.094):
                        b.rod(pt(0.713, u, 1.389), pt(-0.113, u, 1.389), 0.041, DUCK, "Return", 8)
                        for v in (0.08, 0.276, 0.474):
                            b.rod(pt(v, u, 0.576), pt(v, u, 1.389), 0.021, DUCK, "Baluster", 6)
                    for j2 in range(12):
                        u = (j2 - 5.5) * 0.199
                        b.rod(pt(0.713, u, 0.578), pt(0.713, u, 1.389), 0.02, DUCK, "Baluster", 6)
        for j in range(5):
            d = (j - 2) * 2.705
            b.box((0.087, d, h + 1.717), (0.368, 0.251, 3.435), PEARL, 0.017, "Pilaster", segs=1)
            b.box((-5.747 + d, 5.542 * side, h + 1.717), (0.25, 0.348, 3.435), PEARL, 0.017, "Pilaster", segs=1)
        for z, t, lip, skin in (
            (0.016, 0.18, 0.374, ink),
            (0.113, 0.061, 0.416, BRASS),
            (3.342, 0.146, 0.33, PEARL),
        ):
            b.box((-5.545, 0, h + z), (11.527 + lip, 11.137 + lip, t), skin, 0.014, "String course", segs=1)
    for h, t, w, skin in (
        (high, 0.187, 0.11, ink),
        (high + 0.127, 0.086, 0.29, SHELL),
        (high + 0.288, 0.299, 0.396, wall),
        (high + 0.453, 0.09, 0.523, ink),
        (high + 0.616, 0.237, 0.557, SHELL),
    ):
        b.box((-5.487, 0, h), (11.15 + w, 11.07 + w, t), skin, 0.022, "Cornice", segs=1)
    for i in range(22):
        b.box((0.319, 0.504 * (i - 10.5), high + 0.279), (0.283, 0.182, 0.215), PEARL, 0.012, "Dentil", segs=1)
    # The large letters sit on a projecting fascia, independent of the lower bilingual plates.
    b.box((0.192, 0, 4.681), (0.308, 8.853, 0.852), ink, 0.043, "Attic sign")
    b.typeface(style, (0.376, 0, 4.663), (1, 0, 0), 3.673, 0.514, BRASS, 0.057, resolution=4)
    for s in (-1, 1):
        for k in range(2):
            b.box(
                (0.358, s * 3.061, 4.679 + k * 0.123 - 0.062),
                (0.037, 1.43 + k * 0.276, 0.037),
                BRASS,
                0.007,
                "Rule",
                segs=1,
            )
    b.save(poses=[base], shadow=True)


def skyline():
    lintels("MatinRoof", MATIN, -1, RUSSET, 2, "M A T I N")
    lintels("MoorRoof", MOOR, 1, COBALT, 1, "M O O R")
