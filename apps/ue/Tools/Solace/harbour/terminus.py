"""Meridian's twin train sheds, ironwork and the through concourse below them."""

from math import pi, sin, cos, atan2, degrees
from atelier import Block, finish, metal, glow, WHITE, INK
from tower import DOWN as Z, PEARL, SABLE, JADE, BRASS, STEEL, LAMP, PAPER
from street import CENTRE as Y, fill
from viaduct import CORN, SAND, LIME, MASON, BAND, IRON, GREEN
from campanile import VERDIGRIS, LANTERN, BLUE, FAN
from reception import PATINA
import lib

ESPLANADE = 106.49
BASE = (ESPLANADE, Y, Z)
PORTALS = (-0.42, 12.18)
SPAN = 6.3
EAVES = 11.18
RISE = 5.17
RUN = 27.84
BAY = RUN / 6
LOFT = 8.52
CHINA = finish("tile", "e0e1bb")
SEA = finish("tile", "48807b")
COPPER = finish("tiles", "e4efe7")
OPAQUE = finish("vault", "c6eaf2", "Glow")
PANE = finish("plain", "ffffff", "Pane")


def circle(x, a, r=0):
    return (x, (SPAN + r) * cos(a), EAVES + (RISE + r) * sin(a))


def barrel(b, x0, x1, inner, outer, skin, name, start=0, end=pi, count=32):
    # Elliptical soffit, extrados and edge. Adjacent segments share positions.
    curve = [start + (end - start) * j / count for j in range(count + 1)]
    rows = [(x0, inner), (x0, outer), (x1, outer), (x1, inner)]
    points = [circle(x, a, r) for a in curve for x, r in rows]
    polys = [(0, 1, 2, 3)]
    for j in range(count):
        for i in range(4):
            k = 4 * j + i
            t = 4 * j + (i + 1) % 4
            polys.append((k, k + 4, t + 4, t))
    polys.append(tuple(4 * count + i for i in reversed(range(4))))
    b.mesh(points, polys, skin, name)


def roof():
    b = Block("Transept", "Rail")
    for i in range(6):
        x = i * BAY
        # Standing-seam copper skirts. Clear clerestory, with trusses visible from the street.
        for q in (0, 1):
            start = q * 13 * pi / 16
            for j in range(3):
                a = start + j * pi / 16
                barrel(b, x, x + BAY, -0.063, 0.065, COPPER, "Battten seam", a, a + pi / 16, 4)
        for j in range(3, 13):
            a, k = j * pi / 16, (j + 1) * pi / 16
            for t in range(2):
                d = x + t * BAY * 0.5
                u = d + BAY * 0.5
                corners = [circle(d, a), circle(u, a), circle(u, k), circle(d, k)]
                b.dress(lib.quad(corners, "Blank"), PANE, "Skylight")
            b.rod(circle(x, a), circle(x + BAY, a), 0.045, GREEN, "Purlin", 6)
        b.rod(circle(x, 13 * pi / 16), circle(x + BAY, 13 * pi / 16), 0.045, GREEN, "Purlin", 6)
        barrel(b, x + BAY / 2 - 0.035, x + BAY / 2 + 0.035, -0.046, 0.053, PATINA, "Sash")
    for i in range(7):
        x = i * BAY
        barrel(b, x - 0.121, x + 0.121, -0.198, 0.152, GREEN, "Rib")
        if i in (0, 6):
            continue
        barrel(b, x - 0.095, x + 0.095, -0.916, -0.782, IRON, "Curved tie")
        for j in range(32):
            a = j * pi / 32
            b.rod(
                circle(x, a, -0.153 if j % 2 else -0.829),
                circle(x, a + pi / 32, -0.829 if j % 2 else -0.153),
                0.041,
                BRASS,
                "Spandrel",
                6,
            )
        b.box((x, 0, EAVES + 0.141), (0.194, SPAN * 2, 0.231), IRON, name="Tie beam")
        for s in (-1, 1):
            b.rod((x, s * 5.914, EAVES - 1.423), (x, s * 4.36, EAVES + 0.14), 0.109, GREEN, "Knee")
            b.rod((x, s * 3.041, EAVES + 0.14), (x, s * 3.041, EAVES + 3.713), 0.037, GREEN, "Hanger", 6)
        for h in (10.965, 11.417):
            b.disc((x, 0, h), 0.265, 0.278, BRASS, 12, name="Ferrule")
        b.disc((x, 0, 13.329), 0.062, 4.122, IRON, 8, name="Drop")
    for s in (-1, 1):
        x = 0 if s == -1 else RUN
        # Glazed end fan; radial spokes pick out the winged wheel in the middle.
        barrel(b, x - 0.197, x + 0.197, -0.424, -0.201, CORN, "Jamb")
        for j in range(24):
            a = j * pi / 24
            c = a + pi / 24
            verts = [(x, 0, EAVES), circle(x, a, -0.329), circle(x, c, -0.329)]
            b.mesh(verts, [(0, 1, 2)], PANE, "Glazed segment")
            if j % 2 == 0:
                b.rod((x, 0, EAVES), circle(x, a, -0.358), 0.078, IRON, "Sunray", 8)
                b.rod(circle(x, a, -0.783), circle(x, c, -0.783), 0.042, BRASS, "Gilding", 6)
        for r in (-0.779, -2.15, -3.984):
            barrel(b, x - 0.08, x + 0.08, r - 0.064, r + 0.064, GREEN, "Concentric")
        b.box((x, 0, EAVES), (0.735, 12.599, 0.403), LIME, 0.041, "Fascia")
        b.box((x, 0, EAVES + 0.166), (0.744, 12.591, 0.122), BRASS, name="Drip")
        for q in [-1, 1]:
            p = (x + 0.284 * q, 0, EAVES + 0.88)
            b.rod((x, 0, p[2]), p, 1.187, BRASS, "Rail medallion", 32)
            b.roundel("wheel", (x + 0.288 * q, 0, p[2]), (q, 0, 0), 1.138, sides=40)
    b.save(poses=[(BASE[0], Y + v, Z) for v in PORTALS], shadow=True)


def columns():
    b = Block("Pavilion", "Rail")
    # Open colonnade dividing the two halls, masonry on the north and south perimeters.
    for i in range(7):
        x = i * BAY
        for v in [PORTALS[0] - SPAN, PORTALS[0] + SPAN, PORTALS[1] + SPAN]:
            inner = abs(v - 5.88) < 0.01
            width = 0.691 if inner else 0.643
            if inner and 0 < i < 6:
                b.disc((x, v, 5.585), 0.343, 10.915, GREEN, 12, name="Cast iron column")
                for q in range(8):
                    angle = q * pi / 4
                    b.disc(
                        (x + 0.325 * cos(angle), v + 0.325 * sin(angle), 5.345),
                        0.042,
                        9.055,
                        BRASS,
                        6,
                        name="Flute",
                    )
            else:
                b.box((x, v, 5.48), (width, width, 11.004), CORN, 0.044, "Pilaster", segs=1)
            b.barrier((x, v, 5.418), (0.852, 0.852, 10.829))
            for z, w, h, skin in (
                (0.275, 0.934, 0.55, LIME),
                (0.659, 0.844, 0.224, SAND),
                (0.825, 0.724, 0.101, BRASS),
                (4.166, 0.724, 0.129, PATINA),
                (9.897, 0.741, 0.164, BRASS),
                (10.242, 0.882, 0.519, GREEN),
                (10.639, 1.123, 0.279, SAND),
                (10.84, 1.221, 0.147, BRASS),
            ):
                b.box((x, v, z), (w, w, h), skin, 0.019, "Collar", segs=1)
            for q in [-1, 1]:
                if i + q < 0 or i + q > 6:
                    continue
                b.rod((x + q * 0.25, v, 9.405), (x + q * 1.623, v, 10.988), 0.11, GREEN, "Y brace", 8)
                b.rod((x + q * 0.35, v, 10.466), (x + q * 0.921, v, 10.466), 0.044, BRASS, "Gusset")
    for v in [PORTALS[0] - SPAN, PORTALS[0] + SPAN, PORTALS[1] + SPAN]:
        b.box((RUN / 2, v, 11.093), (RUN, 0.551, 0.358), GREEN, name="Valley beam")
        if abs(v - 5.88) < 0.01:
            continue
        for j in range(6):
            x = (j + 0.5) * BAY
            for z, w, d, h, skin in (
                (1.312, 4.216, 0.294, 2.709, MASON),
                (0.298, 4.158, 0.42, 0.603, LIME),
                (0.725, 4.191, 0.455, 0.244, CORN),
                (2.561, 4.321, 0.422, 0.371, SAND),
                (2.793, 4.217, 0.593, 0.135, GREEN),
                (10.011, 4.177, 0.324, 1.946, MASON),
                (8.957, 4.171, 0.453, 0.224, LIME),
                (9.191, 4.142, 0.532, 0.115, BRASS),
            ):
                b.box((x, v, z), (w, d, h), skin, name="Cavity wall")
            hidden = v < 0 and j < 2
            b.box((x, v, 5.844), (4.088, 0.059, 6.071), FAN if hidden else PANE, name="Clerestory")
            for k in range(-3, 4):
                b.box((x + 0.641 * k, v, 5.877), (0.061, 0.143, 6.046), IRON, name="Stile")
            for k in range(-3, 4):
                b.box((x, v, 5.878 + k * 0.923), (4.141, 0.155, 0.076), GREEN, name="Window rail")
            for q in (-1, 1):
                b.box((x, v + q * 0.179, 1.647), (3.752, 0.078, 1.332), BAND, name="Tablet")
                b.box((x, v + q * 0.223, 1.647), (3.422, 0.038, 1.036), CORN, name="Panel")
        b.barrier((RUN / 2, v, 5.52), (RUN, 0.477, 11.24))
    b.save(poses=[BASE], shadow=True)


def portal(b, x, v, loft):
    # Lower rectangle with a fixed surround. Only the gallery on the west is open at the second level.
    sign = 1 if x else -1
    for side in [-1, 1]:
        c = v + side * 4.723
        for z, t, w, h, skin in (
            (3.428, 0.494, 2.658, 6.922, MASON),
            (0.392, 0.584, 2.884, 0.763, SAND),
            (0.851, 0.676, 2.812, 0.182, BAND),
            (5.127, 0.63, 2.688, 0.339, CORN),
            (6.32, 0.562, 2.681, 1.029, LIME),
        ):
            b.box((x, c, z), (t, w, h), skin, name="Pier")
        b.barrier((x, c, 3.592), (0.583, 2.757, 7.323))
        b.wall((x, v + side * 3.141, 3.465), (0.633, 0.49, 6.948), SAND)
        for z in (0.441, 2.067, 4.023, 4.531, 5.288):
            b.box((x, v + side * 3.141, z), (0.769, 0.594, 0.16), BAND, name="Impost")
        # Two panels facing the concourse and street, with glazed surrounds.
        for q in [-1, 1]:
            b.box((x + q * 0.279, c, 2.9), (0.117, 1.878, 3.494), CORN, 0.038, "Surround")
            b.box((x + q * 0.348, c, 2.9), (0.055, 1.711, 3.305), GREEN, 0.024, "Frame")
            b.box((x + q * 0.395, c, 2.9), (0.043, 1.519, 3.081), FAN, name="Window")
            for j in (-1, 1):
                b.box((x + q * 0.43, c + j * 0.229, 2.903), (0.064, 0.049, 3.18), IRON, name="Muntin")
            for j in range(-2, 3):
                b.box((x + q * 0.433, c, 2.903 + j * 0.532), (0.062, 1.633, 0.056), IRON, name="Sash")
            b.rod((x + q * 0.181, c, 5.568), (x + q * 0.339, c, 5.568), 0.339, GREEN, "Washer", 20)
            b.rod((x + q * 0.332, c, 5.568), (x + q * 0.366, c, 5.568), 0.227, LAMP, "Lamp", 20)
    b.box((x, v, 5.641), (0.556, 5.889, 2.545), LIME, name="Frieze")
    b.barrier((x, v, 5.663), (0.561, 6.233, 2.506))
    for z, h, skin in ((4.358, 0.238, BRASS), (4.526, 0.142, GREEN), (6.772, 0.292, CORN)):
        b.box((x, v, z), (0.688, 6.235, h), skin, name="Head")
    for q in (-1, 1):
        b.box((x + q * 0.316, v, 5.686), (0.129, 4.208, 2.074), BRASS, 0.027, "Enamel plaque")
        b.label_face(
            "station" if q == sign else ("west" if x == 0 else "solar"),
            (x + q * 0.385, v, 5.686),
            (q, 0, 0),
            4.056,
            1.981 if q == sign else 1.03,
        )
    if loft:
        b.wall((x, v, 7.606), (0.502, 11.969, 1.383), CORN)
    else:
        b.barrier((x, v, 8.974), (0.395, 12.014, 4.266))
        b.box((x, v, 8.974), (0.062, 12.049, 4.167), PANE, name="Upper transom")
        for j in range(-8, 9):
            b.box((x, v + j * 0.703, 8.987), (0.149, 0.064, 4.228), IRON, name="Sash")
        for j in range(-2, 3):
            b.box((x, v, 8.964 + j * 0.703), (0.16, 12.11, 0.067), GREEN, name="Muntin")


def entrances():
    b = Block("Concourse", "Rail")
    for x in (0, RUN):
        for i, v in enumerate(PORTALS):
            portal(b, x, v, x == 0 and i == 1)
    b.save(poses=[BASE], shadow=True)


def floor():
    b = Block("Mosaic", "Piazza")
    from street import PAVER, TILE, GRANITE

    # Continuous mosaic aligned to the through-doors, bounded in contrasting stone.
    for v in PORTALS:
        for side in (-1, 1):
            for a, c, skin in [
                (0, 1.561, TILE),
                (1.561, 1.787, GRANITE),
                (1.787, 1.899, TILE),
                (1.899, 2.403, GRANITE),
                (2.403, 6.3, PAVER),
            ]:
                lo, hi = sorted([v + side * a, v + side * c])
                tile, code, _ = skin
                fill(b, 0, lo, RUN, hi, 0, finish(tile, code, "Paved"), "Paving", 3.36)
            for k in range(36):
                x = (k + 0.5) * RUN / 36
                b.box((x, v + side * 2.147, 0.002), (0.275, 0.275, 0.008), JADE, name="Diamond", rot=(0, 0, 45))
                b.box((x, v + side * 2.147, 0.007), (0.116, 0.116, 0.008), BRASS, name="Inlay", rot=(0, 0, 45))
    b.save(poses=[BASE], ambient=False)
