"""A continuous two-track viaduct, aligned with the clock in Solace's east window."""

from math import pi, sin, cos, degrees, radians
from random import Random
from mathutils import Vector
from atelier import Block, finish, metal, glow, WHITE, INK
from tower import DOWN as Z, PEARL, SABLE, PAPER, STEEL, JADE, LAMP, BRASS
from street import CENTRE as Y
from reception import WALNUT, PATINA, EBONY
import lib

X = 95.6
DEPTH = 8.34
SPRING = 3.823
CROWN = 6.783
PARAPET = 7.82
RAIL = 8.071
TRACK = 2.013
IRON = metal("294749")
CORN = finish("limestone", "e2c39c")
SAND = finish("limestone", "f3dfbd")
MASON = finish("brick", "f2d498")
LIME = finish("limestone", "d5b38c")
STONE = finish("render", "dc9a72")
BAND = finish("limestone", "dcaf7b")
GREEN = metal("37827b")

# Three spans between the carriageways. Wider road arches keep the full nine metres clear.
BASIC = [0] + [s * (37.5 + j * 9) for s in (-1, 1) for j in range(11)]
PIERS = [s * y for s in (-1, 1) for y in ([4.5, 13.5, 21] + [33 + i * 9 for i in range(12)])]


def supports():
    b = Block("Abutment", "Rail")
    b.wall((0, 0, 1.848), (DEPTH, 1.42, 3.99), MASON, name="Load bearing pier")
    for z, w, d, h, skin in (
        (0.132, 0.314, 0.485, 0.393, SAND),
        (0.497, 0.224, 0.382, 0.348, CORN),
        (0.719, 0.308, 0.468, 0.109, PEARL),
        (3.477, 0.274, 0.242, 0.116, CORN),
        (3.611, 0.293, 0.371, 0.16, LIME),
        (3.762, 0.442, 0.536, 0.156, SAND),
    ):
        b.box((0, 0, z), (DEPTH + w, 1.42 + d, h), skin, 0.024, "Pier band", segs=1)
    for s in (-1, 1):
        u = s * (DEPTH / 2 + 0.026)
        for i in range(7):
            h = 0.968 + 0.373 * i
            b.box((u, 0, h), (0.139, 0.977, 0.362), SAND if i % 2 else CORN, 0.011, "Pilaster", segs=1)
        b.box((u + 0.081 * s, 0, 1.711), (0.064, 0.539, 0.844), IRON, 0.029, "Plaque", segs=1)
        b.roundel("wheel", (u + 0.116 * s, 0, 1.72), (s, 0, 0), 0.239, sides=20)
        b.rod((u + s * 0.045, 0, 3.163), (u + s * 0.471, 0, 3.163), 0.048, IRON, "Arm", 8)
        b.disc((u + s * 0.417, 0, 3.079), 0.231, 0.127, GREEN, 12, name="Lamp", r2=0.117)
        b.disc((u + s * 0.417, 0, 2.939), 0.142, 0.172, LAMP, 12, name="Shade", r2=0.186)
        b.disc((u + s * 0.417, 0, 2.841), 0.165, 0.061, IRON, 12, name="Rim")
        b.barrier((u, 0, 0.378), (0.322, 1.71, 0.761))
    b.save(poses=[(X, Y + y, Z) for y in PIERS])


def arch(label, span, poses):
    b = Block(label, "Rail")
    a = span * 0.5
    radius = a - 0.711
    rise = CROWN - SPRING

    def pt(x, t, trim=0):
        return (x, (radius + trim) * cos(t), SPRING + (rise + trim) * sin(t))

    west = -DEPTH * 0.5
    outline = [pt(west, i * pi / 30) for i in range(31)]
    outline += [(west, -a, SPRING), (west, -a, PARAPET - 0.236), (west, a, PARAPET - 0.236), (west, a, SPRING)]
    b.shape(outline, (DEPTH, 0, 0), MASON, "Vault")
    for s in (-1, 1):
        x = s * (DEPTH * 0.5 + 0.006)
        # Separate dressed wedges cut to the elliptical intrados.
        for i in range(25):
            t0 = (i + 0.029) * pi / 25
            t1 = (i + 0.971) * pi / 25
            inner, outer = (-0.093, 0.535) if i == 12 else (-0.026, 0.388)
            b.shape(
                [pt(x, t0, inner), pt(x, t1, inner), pt(x, t1, outer), pt(x, t0, outer)],
                (0.139 * s if i != 12 else 0.213 * s, 0, 0),
                SAND if i % 2 == 0 else CORN,
                "Voussoir",
            )
        b.tube([pt(x + 0.039 * s, i * pi / 32, 0.442) for i in range(33)], 0.038, BAND, "Dripstone", 6)
        # Stone medallions sit in the spandrels.
        for q in (-1, 1):
            y = q * (a - 0.711)
            b.rod((x, y, 6.41), (x + s * 0.109, y, 6.41), 0.344, CORN, "Inset", 16)
            b.rod((x + s * 0.104, y, 6.41), (x + s * 0.142, y, 6.41), 0.246, JADE, "Relief", 12)
            b.rod((x + s * 0.14, y, 6.41), (x + s * 0.2, y, 6.41), 0.122, BRASS, "Boss", 8)
        b.box((x, 0, 7.328), (0.236, span, 0.105), SAND, name="Spring course")
        b.box((x, 0, 7.598), (0.473, span, 0.309), LIME, name="Cornice")
        b.box((x, 0, 7.471), (0.584, span, 0.087), CORN, name="Rebate")
        b.box((x, 0, 7.765), (0.748, span, 0.133), PEARL, name="Cap")
        # Open steel balustrade, view through to the wheels above.
        for z in (7.956, 8.451, 8.806):
            b.box((x, 0, z), (0.076, span, 0.064), IRON, name="Rail")
        for j in range(12):
            y = (j / 12 - 0.5) * span
            b.box((x, y, 8.301), (0.069, 0.054, 0.994), IRON, name="Picket")
            if j % 3 == 0:
                b.disc((x, y, 8.315), 0.081, 1.081, GREEN, 8, name="Newel")
                b.ball((x, y, 8.885), 0.087, BRASS, "Finial", 8, 4)
        for j in range(4):
            u = (j / 4 - 0.496) * span
            v = u + 0.238 * span
            b.rod((x, u, 8.014), (x, v, 8.424), 0.024, GREEN, "Diagonal", 6)
            b.rod((x, v, 8.014), (x, u, 8.424), 0.024, GREEN, "Diagonal", 6)
    for x in (-3.523, -1.187, 1.187, 3.523):
        # Continuous intrados ribs, the lower faces are visible from the promenade.
        b.tube([pt(x, i * pi / 30, -0.028) for i in range(31)], 0.097, CORN, "Rib", 7)
    b.box((0, 0, 7.594), (DEPTH, span, 0.424), CORN, name="Deck")
    b.box((0, 0, 7.806), (DEPTH - 0.144, span, 0.059), finish("grit"), name="Ballast")
    for x0 in (-TRACK, TRACK):
        for j in range(round(span / 0.628)):
            v = span * ((j + 0.5) / round(span / 0.628) - 0.5)
            b.box((x0, v, 7.873), (2.672, 0.194, 0.108), SABLE, name="Sleeper")
        for s in (-1, 1):
            for w, d, z in ((0.158, 0.041, 7.927), (0.066, 0.098, 7.982), (0.107, 0.051, RAIL - 0.0255)):
                b.box((x0 + s * 0.724, 0, z), (w, span, d), STEEL, name="Track")
    for x in (-2.398, 2.398):
        b.rod((x, 0, CROWN), (x, 0, CROWN - 0.449), 0.063, IRON, "Underpass lamp", 8)
        b.disc((x, 0, CROWN - 0.488), 0.371, 0.251, GREEN, 18, name="Canopy", r2=0.186)
        b.disc((x, 0, CROWN - 0.612), 0.33, 0.015, LAMP, 18, name="Light")
    b.save(poses=[(X, Y + y, Z) for y in poses])


def viaduct():
    arch("Arcade", 9, BASIC + [s * 9 for s in (-1, 1)])
    arch("Raccord", 7.5, [-17.25, 17.25])
    arch("Overpass", 12, [-27, 27])


def streets():
    b = Block("Headroom", "Rail")
    for v, key in ((-27, "lyre"), (27, "solar")):
        for s in (-1, 1):
            x = s * (DEPTH / 2 + 0.521)
            # The road name and the marked vertical clearance each have their own frame.
            b.box((x, v, 7.751), (0.132, 3.514, 0.926), IRON, 0.053, "Gantry plate")
            b.box((x + 0.08 * s, v, 7.751), (0.046, 3.451, 0.872), BRASS, 0.019, "Rim")
            b.label_face(key, (x + 0.107 * s, v, 7.751), (s, 0, 0), 1.628, 0.827)
            for q in (-1, 1):
                yy = v + 1.289 * q
                b.rod((x + 0.072 * s, yy, 7.75), (x + s * 0.139, yy, 7.75), 0.361, PEARL, "Rim", 24)
                b.roundel("height", (x + 0.142 * s, yy, 7.75), (s, 0, 0), 0.338, sides=24)
                b.box((x - 0.289 * s, yy, 7.654), (0.603, 0.071, 0.076), IRON, name="Mount")
            for q in (-1, 1):
                u = v + q * 5.187
                b.box((s * (DEPTH / 2 + 0.17), u, 1.974), (0.167, 0.337, 2.213), IRON, 0.023, "Guard")
                for j in range(5):
                    b.box(
                        (s * (DEPTH / 2 + 0.26), u, 1.288 + j * 0.319),
                        (0.017, 0.327, 0.141),
                        glow("ffca5b"),
                        name="Mark",
                        rot=(q * 29, 0, 0),
                    )
    for s in (-1, 1):
        key = "west" if s > 0 else "east"
        x = (DEPTH / 2 + 0.521) * s
        b.box((x, 0, 7.811), (0.138, 4.721, 1.202), BRASS, 0.052, "Enamel plate")
        b.label_face(key, (x + 0.074 * s, 0, 7.811), (s, 0, 0), 4.652, 1.139)
        for q in (-1, 1):
            b.box((x - 0.286 * s, q * 1.963, 7.706), (0.525, 0.093, 0.156), IRON, name="Clamp")
        # Lacquered ironwork on the springers and two suspended wayfinding panels.
        x = 2.399 * s
        b.box((x, 0, 4.037), (0.168, 3.851, 0.791), IRON, 0.029, "Board")
        b.box((x, 0, 3.623), (0.181, 3.887, 0.051), BRASS, 0.011, "Edge")
        for q in (-1, 1):
            u = 1.511 * q
            b.rod((x, u, 4.211), (x, u, 6.561), 0.034, IRON, "Rod")
            b.ball((x, u, 4.451), 0.096, BRASS, "Knuckle")
            b.label_face("west" if q > 0 else "east", (x + 0.087 * q, 0, 4.037), (q, 0, 0), 2.99, 0.729)
            for t in (-1, 1):
                a = t * 1.695
                for k in (-1, 1):
                    b.rod(
                        (x + 0.095 * q, a - 0.107 * k, 4.021 - 0.134),
                        (x + 0.095 * q, a, 4.021),
                        0.024,
                        LAMP,
                        "Arrow",
                        6,
                    )
        b.lamp((x, 0, 3.177), 162, 5.102, (1, 0.752, 0.496))
    b.save(poses=[(X, Y, Z)])


def contact_line():
    # Grooved insulators and side-slung contact wires.
    b = Block("Catenary")
    for s in (-1, 1):
        x = 3.841 * s
        b.box((x, 0, 7.989), (0.431, 0.426, 0.393), GREEN, 0.024, "Foot", segs=1)
        b.box((x, 0, 10.844), (0.159, 0.132, 5.921), IRON, name="Post")
        b.box((x, 0, 13.883), (0.213, 0.21, 0.193), GREEN, name="Cap")
        b.rod((s * 2.966, 0, 13.383), (x, 0, 12.241), 0.047, GREEN, "Knee", 6)
        b.rod((s * 2.966, 0, 13.383), (s * 2.064, 0, 12.831), 0.047, GREEN, "Arm", 6)
        b.disc((s * TRACK, 0, 12.932), 0.054, 0.866, IRON, 8, name="Drop")
        for j in range(4):
            b.disc((s * TRACK, 0, 13.171 - 0.085 * j), 0.115, 0.057, PEARL, 8, name="Insulator")
        b.rod((s * TRACK, -9, 12.522), (s * TRACK, 9, 12.522), 0.026, PATINA, "Contact", 6)
        for q in (-1, 1):
            b.rod((s * TRACK, 0, 13.658), (s * TRACK, q * 9, 13.014), 0.018, IRON, "Messenger", 6)
            for v in (2, 6):
                b.rod(
                    (s * TRACK, q * v, 13.658 - v * 0.0716), (s * TRACK, q * v, 12.523), 0.011, IRON, "Drop wire", 5
                )
    b.box((0, 0, 13.583), (8.144, 0.174, 0.211), IRON, name="Gantry")
    b.box((0, 0, 13.933), (8.113, 0.153, 0.078), GREEN, name="Upper")
    for j in range(12):
        b.rod((-3.855 + j * 0.64, 0, 13.627), (-3.214 + j * 0.64, 0, 13.929), 0.037, GREEN, "Brace", 6)
    b.save(poses=[(X, Y + 4.5 + i * 18, Z) for i in range(-7, 8)])


def square():
    from street import fill, PAVER, TILE, BRICK, GRANITE

    b = Block("Forecourt", "Piazza")

    def strip(x0, x1, y0, y1, skin, scale=3.83):
        kind, code, _ = skin
        fill(b, x0, Y + y0, x1, Y + y1, Z, finish(kind, code, "Paved"), "Station apron", scale)

    strip(105.91, 106.49, -3.21, 3.21, TILE)
    for sign in (-1, 1):
        for x0, x1, skin in (
            (85.35, 85.76, GRANITE),
            (85.76, 89.06, TILE),
            (89.06, 89.47, BRICK),
            (89.47, 101.77, PAVER),
            (101.77, 102.311, BRICK),
            (102.311, 106.49, TILE),
        ):
            strip(x0, x1, *sorted([sign * 3.21, sign * 19]), skin)
        for j in (9, 17.25):
            v = Y + sign * j
            for s in (-1, 1):
                u = X + s * 5.788
                b.box((u, v, Z - 0.013), (0.232, 3.345, 0.038), GRANITE, name="Channel")
                for k in range(26):
                    b.box((u, v + 0.127 * (k - 12.5), Z + 0.01), (0.169, 0.049, 0.009), IRON, name="Grate")
    b.save(ambient=False)


def foundations():
    """Masonry caissons below mean tide, then a headland concealing each blind end."""
    b = Block("Caissons", "Rail")
    for t in (93, 102, 111, 120, 129):
        b.box((0, t, -1.412), (8.66, 1.946, 2.753), finish("brick", "76604e"), name="Footing")
        for s in [-1, 1]:
            b.disc((4.297 * s, t, -1.398), 0.968, 2.749, finish("brick", "76604e"), 12, name="Cutwater")
            b.disc((4.297 * s, t, -0.068), 1.071, 0.146, BAND, 12, name="Coping")
            b.disc((4.297 * s, t, -1.747), 1.168, 0.786, IRON, 12, name="Intertidal")
        b.box((0, t, -0.081), (8.724, 2.144, 0.172), BAND, name="Collar")
        b.box((0, t, -1.751), (8.722, 2.34, 0.811), IRON, name="High water")
    rng = Random(4667)
    b.box((0, 140, -0.46), (11.269, 12.131, 15.794), STONE, name="Mole")
    from grove import cloud, PLANE
    from florist import dye

    rock = dye(("504f51", "82726a", "938077", "9b8882", "baa18a", "ddbe9c", "ead2b1"))
    crowns = [dye(PLANE), dye(("543931", "704c33", "214349", "275349", "5b8063", "89af73", "bad57c"))]

    def crag(x, y, a, c, h, forest):
        # Shared cracks across beds. Abrasion at sea level and softer caps of windblown vegetation.
        layers = [
            (-5, 1.17),
            (-1.51, 1.06),
            (-0.88, 0.96),
            (0.12 * h, 0.88),
            (0.29 * h, 0.87),
            (0.31 * h, 0.9),
            (0.68 * h, 0.79),
            (0.76 * h, 0.754),
            (0.82 * h, 0.597),
            (0.98 * h, 0.508),
            (h, 0.326),
        ]
        n = 13
        verts, faces, tints = [], [], []
        cuts = [
            (2 * pi * i / n + rng.uniform(-0.119, 0.119), rng.uniform(0.79, 1.251), rng.uniform(-0.041, 0.065))
            for i in range(n)
        ]
        lean = rng.uniform(-0.23, 0.21)
        for i, (z, w) in enumerate(layers):
            for j, (phi, depth, tilt) in enumerate(cuts):
                k = len(verts)
                radius = w * depth * rng.uniform(0.923, 1.067)
                verts.append((x + a * (radius * cos(phi) + lean * z / h), y + c * radius * sin(phi), z + tilt * h))
                tints.append(rng.choice(crowns[1][3:6] if i >= 9 else rock[max(0, min(4, i - 3)) : min(7, i + 3)]))
                if i:
                    m = k + 1 if j < n - 1 else k - n + 1
                    faces.append((k - n, m - n, m, k))
        verts.append((x + a * lean, y, h * 1.019))
        tints.append(crowns[0][4])
        for j in range(n):
            k = len(verts) - 1 - n + j
            faces.append((k, k + 1 if j < n - 1 else k + 1 - n, len(verts) - 1))
        b.mesh(verts, faces, WHITE, "Strata", False, tints)
        for j in range(forest):
            phi = 2 * pi * j / forest
            u = x + a * (0.319 * cos(phi) + lean)
            v = y + c * 0.319 * sin(phi)
            tall = rng.uniform(1.3, 3.2)
            b.rod((u, v, 0.72 * h), (u, v, h + tall), 0.168, "453e35", "Cedar", 5)
            cloud(
                b, rng, (u, v, h + tall), (a * 0.254, c * 0.298, rng.uniform(1.941, 3.43)), rng.choice(crowns), 2, 3
            )

    for j in range(29):
        phi = j * 2.399
        r = 32.0 * (j / 29) ** 0.61
        x, y = r * cos(phi), 166 + r * sin(phi)
        h = rng.uniform(16.0, 23.0) * (1.45 - 1.14 * r / 32)
        if abs(x) < 8 and y < 149:
            continue
        crag(x, y, rng.uniform(8.21, 14.312), rng.uniform(7.63, 13.45), h, rng.randrange(4, 9))
    for s in (-1, 1):
        crag(s * 12.29, 143.45, 8.61, 8.51, 16.74, 7)
        for j in range(15):
            phi = 1.574 * j / 14
            crag(
                s * (6 + rng.random() * 5 + 32 * sin(phi)),
                169 - 36 * cos(phi),
                rng.uniform(2.33, 6.07),
                rng.uniform(2.05, 6.59),
                rng.uniform(1.14, 5.45),
                0,
            )
    crag(-1.72, 155, 15.67, 9.99, 21.57, 9)
    for k in range(3):
        x = 7.911 + 5 * k
        h = 20.933 + k * 1.81
        b.box((x, 150, h), (4.979, 5.466, 5.44), SAND, name="Lookout")
        b.disc((x, 150, h + 3.756), 4.379, 2.786, "b0513b", 4, (0, 0, 45), name="Pinnacle", r2=0.226)
        for i in (-1, 1):
            b.box((x + i, 147.241, h + 1.394), (0.856, 0.125, 1.429), IRON, name="Sash")
        b.box((x, 150, h * 0.5 - 1.264), (5.008, 5.568, h - 2.417), STONE, name="Buttress")
    b.save(poses=[(X, Y, Z), (X, Y, Z, 180, 1)], ambient=False)
