"""The Cape Street terrace: bentwood, pressed brass, scalloped umbrellas and the Sun Pier print."""

from math import pi, sin, cos, degrees, radians
from mathutils import Vector
from random import Random
from atelier import Block, finish, metal, tabletop, WHITE, INK
from espresso import CHINA, AQUA, ESTATE, IRON, china
from shopfront import MOOR, COBALT, LINEN, MAPLE
from tower import PEARL, JADE, SABLE, OCHRE, PAPER, BRASS, LAMP, DOWN as Z
from upholstery import cushion
from reception import EBONY, WALNUT, HIDE, PATINA
import lib

COVER = finish("cloth", "1f7274")
PEACH = finish("cloth", "c3663e")
RATTAN = finish("oak", "dba561")
SHORE = finish("cloth", "26728d")
OUTDOOR = [(36.59, 16.776, Z, -90, 1)] + [(x, 20.133, Z, 0, 1) for x in (24.648, 28.364, 32.309)]
LOUNGE = [(-2.156, 2.956, 8), (-5.481, 3.198, -9)]
BANQUETTE = [-4.536, -2.216]


def seat():
    b = Block("Bistro")
    b.barrier((0, 0, 0.248), (0.483, 0.487, 0.491))
    b.barrier((-0.253, 0, 0.752), (0.087, 0.499, 0.524))
    # Steam-bent continuous rear loop and support.
    for s in (-1, 1):
        b.rod((0.228, 0.213 * s, 0.024), (0.138, 0.147 * s, 0.44), 0.027, WALNUT, "Front leg")
        b.disc((0.228, 0.213 * s, 0.021), 0.031, 0.042, BRASS, 12, name="Shoe")
        b.disc((-0.241, 0.231 * s, 0.021), 0.031, 0.042, BRASS, 12, name="Shoe")
        b.tube(
            [
                (-0.241, 0.231 * s, 0.024),
                (-0.177, 0.181 * s, 0.389),
                (-0.19, 0.191 * s, 0.48),
                (-0.254, 0.226 * s, 0.693),
                (-0.278, 0.23 * s, 0.779),
            ],
            0.024,
            WALNUT,
            "Back leg",
        )
        b.tube(
            [
                (0.114, s * 0.151, 0.409),
                (0.185, s * 0.179, 0.461),
                (0.142, 0.231 * s, 0.591),
                (0.085, 0.24 * s, 0.625),
                (-0.094, 0.24 * s, 0.629),
                (-0.252, 0.222 * s, 0.689),
            ],
            0.019,
            RATTAN,
            "Arm",
        )
    b.tube(
        [
            (-0.278 - 0.034 * sin(j * pi / 16), 0.23 * cos(j * pi / 16), 0.779 + 0.212 * sin(j * pi / 16))
            for j in range(17)
        ],
        0.027,
        WALNUT,
        "Crest",
    )
    for j in (-2, -1, 0, 1, 2):
        v = j * 0.073
        b.rod(
            (-0.189, v, 0.471),
            (-0.311 + abs(j) * 0.009, v * 1.079, 0.97 - 0.027 * j * j),
            0.012,
            RATTAN,
            "Spindle",
            7,
        )
    b.spin(
        (0, 0, 0.263), [(0.233, 0), (0.248, 0), (0.248, 0.026), (0.233, 0.026), (0.233, 0)], WALNUT, "Stretcher", 24
    )
    b.disc((0, 0, 0.434), 0.262, 0.064, WALNUT, 24, name="Seat")
    b.disc((0, 0, 0.457), 0.265, 0.009, BRASS, 24, name="Trim")
    b.spin(
        (0, 0, 0.461),
        [(0, 0), (0.239, 0), (0.251, 0.016), (0.243, 0.036), (0.198, 0.052), (0, 0.059)],
        COVER,
        "Pad",
    )
    chairs = []

    def put(x, y, yaw, dist):
        a = radians(yaw)
        chairs.append((x - dist * cos(a), y - dist * sin(a), Z, yaw, 1))

    for x, y, _, yaw, _ in OUTDOOR:
        put(x, y, yaw + 1, 0.84)
        put(x, y, yaw + 170, 0.866)
    for x, y, yaw in LOUNGE:
        put(MOOR[0] + x, MOOR[1] + y, yaw, 0.872)
        put(MOOR[0] + x, MOOR[1] + y, yaw + 172, 0.864)
    for x in BANQUETTE:
        put(MOOR[0] + x, MOOR[1] - 3.61, -87, 0.834)
    put(25.228, 16.842, 187, 0.847)
    b.save(poses=chairs)


def cafe_table(b, x, y, mode):
    b.barrier((x, y, 0.391), (0.784, 0.784, 0.782))
    b.spin(
        (x, y, 0),
        [
            (0, 0),
            (0.343, 0),
            (0.347, 0.042),
            (0.181, 0.076),
            (0.133, 0.119),
            (0.079, 0.175),
            (0.066, 0.635),
            (0.181, 0.703),
            (0.195, 0.739),
            (0, 0.739),
        ],
        IRON,
        "Pedestal",
    )
    for h, r in ((0.054, 0.284), (0.123, 0.135), (0.174, 0.088), (0.628, 0.081), (0.722, 0.206)):
        b.disc((x, y, h), r, 0.015, BRASS, 24, name="Ring")
    b.disc((x, y, 0.733), 0.482, 0.069, BRASS, 40, name="Edge")
    # Densely sample the centre for cup shadows.
    n = 40
    verts = [(x, y, 0.782)]
    faces = []
    for j in range(9):
        r = (j + 1) * 0.052
        head = len(verts)
        for i in range(n):
            a = 2 * pi * i / n
            verts.append((x + r * cos(a), y + r * sin(a), 0.782))
            k = head + i
            u = head + (i + 1) % n
            faces.append((0, k, u) if not j else (k - n, k, u, u - n))
    b.mesh(verts, faces, PEARL, "Travertine")
    b.spin((x, y, 0.766), [(0.47, -0.002), (0.47, 0.013), (0.468, 0.016)], PEARL, "Lip", 40)
    b.spin((x, y, 0.782), [(0.428, 0), (0.428, 0.002), (0.417, 0.002), (0.417, 0)], BRASS, "Inner line", 40)
    china(b, x + 0.232, y + 0.022, 0.783, AQUA, pi * 0.42)
    if mode == 0:
        china(b, x - 0.213, y - 0.119, 0.783, CHINA, -pi * 0.47)
    elif mode == 1:
        b.box((x - 0.151, y - 0.064, 0.793), (0.326, 0.393, 0.019), PAPER, 0.005, "Newsprint")
        b.label_face("gazette", (x - 0.151, y - 0.064, 0.805), (0, 0, 1), 0.316, 0.382, rotate=180)
        for j in range(3):
            b.box((x - 0.151, y - 0.064, 0.787 + j * 0.004), (0.328, 0.394, 0.001), SABLE, name="Leaves")
    else:
        b.spin(
            (x - 0.145, y + 0.028, 0.783),
            [
                (0, 0),
                (0.042, 0),
                (0.067, 0.063),
                (0.031, 0.138),
                (0.031, 0.18),
                (0.036, 0.183),
                (0.036, 0.191),
                (0.026, 0.191),
                (0.026, 0.159),
            ],
            ESTATE,
            "Bud vase",
            16,
        )
        for j in range(3):
            u = x - 0.141 + 0.071 * (j - 1)
            v = y + 0.028 + 0.031 * sin(j * 2)
            h = 1.134 + 0.063 * cos(j * 4)
            b.rod((x - 0.145, y + 0.028, 0.92), (u, v, h), 0.005, JADE, "Stem", 6)
            for k in range(5):
                t = k * 2 * pi / 5
                b.ball((u + 0.024 * cos(t), v + 0.024 * sin(t), h), (0.021, 0.021, 0.034), PEACH, "Poppy", 7, 4)
            b.ball((u, v, h + 0.014), 0.018, BRASS, "Pistil", 7, 4)


def umbrella():
    b = Block("Solarium", "Brew")
    cafe_table(b, 0, 0, 0)
    b.disc((0, 0, 1.861), 0.031, 2.184, SABLE, 12, name="Mast")
    for h, r, d in ((0.812, 0.065, 0.064), (2.007, 0.073, 0.199), (2.834, 0.089, 0.105)):
        b.disc((0, 0, h), r, d, BRASS, 16, name="Joint")
    b.ball((0, 0, 2.962), (0.06, 0.06, 0.094), BRASS, "Tip", 16)
    n = 12
    for i in range(n):
        dye = SHORE if i % 2 else LINEN

        def pos(u, v):
            t = (i + u) * 2 * pi / n
            r = 0.041 + 1.287 * v
            w = sin(pi * u)
            return (r * cos(t), r * sin(t), 2.866 - 0.442 * v - 0.082 * sin(v * pi) + 0.039 * w * v)

        canopy = lib.surface(lambda u, v: pos(1 - u, v), 5, 6, "Blank", True)
        b.dress(canopy, dye, "Canopy")
        # Thin underliner doubles the fabric and keeps the fold visible below.
        underside = lib.surface(lambda u, v: Vector(pos(u, v)) - Vector((0, 0, 0.009)), 5, 6, "Blank", True)
        b.dress(underside, dye, "Liner")

        def valance(u, v):
            return Vector(pos(u, 1)) - Vector((0, 0, v * (0.139 + 0.129 * sin(u * pi))))

        cloth = lib.surface(lambda u, v: valance(1 - u, v), 8, 1, "Blank", True)
        b.dress(cloth, dye, "Valance")
        b.dress(lib.surface(lambda u, v: Vector(valance(u, v)) * 0.9989, 8, 1, "Blank", True), dye, "Facing")
        b.tube([Vector(pos(0, j / 6)) - Vector((0, 0, 0.012)) for j in range(7)], 0.013, RATTAN, "Rib", 6)
        b.tube([valance(j / 8, 1) for j in range(9)], 0.009, LINEN, "Braid", 5)
        b.rod((0, 0, 2.086), pos(0, 0.623), 0.014, BRASS, "Strut", 6)
        b.ball(pos(0, 1), 0.026, BRASS, "Cap", 8, 4)
    b.save(poses=OUTDOOR)


def poster(b, x, y, z, n, w, h):
    along = Vector((n[1], -n[0], 0))
    centre = Vector((x, y, z))

    def frame(u, v, d, m, title):
        size = (d, u, v) if n[0] else (u, d, v)
        b.box(centre - Vector(n) * d / 2, size, m, 0.009, title)

    frame(w + 0.183, h + 0.183, 0.126, WALNUT, "Picture")
    centre += Vector(n) * 0.016
    frame(w + 0.098, h + 0.098, 0.139, BRASS, "Gilt")
    b.label_face("coast", centre + Vector(n) * 0.004, n, w, h)
    for q in (-1, 1):
        base = centre + along * ((w + 0.153) * q * 0.5)
        b.rod(base - Vector((0, 0, h * 0.53)), base + Vector((0, 0, h * 0.53)), 0.017, RATTAN, "Bead", 8)


def library(b, x, y):
    # Neighbourhood book exchange, three bays around the traveller print.
    b.barrier((x, y, 1.816), (0.582, 3.589, 3.632))
    b.box((x - 0.208, y, 1.791), (0.142, 3.583, 3.582), WALNUT, 0.019, "Bookshelf")
    b.box((x, y, 3.597), (0.604, 3.652, 0.107), OCHRE, 0.023, "Crown")
    b.box((x, y, 0.423), (0.599, 3.563, 0.846), WALNUT, 0.023, "Cupboard")
    for q in (-1, 1):
        b.box((x + 0.29, y + 0.85 * q, 0.47), (0.071, 1.632, 0.721), COBALT, 0.011, "Lacquer")
        b.rod((x + 0.298, y + 0.181 * q, 0.489), (x + 0.379, y + 0.181 * q, 0.489), 0.041, BRASS, "Handle")
        b.box((x - 0.138, y + q * 0.306, 2.225), (0.057, 0.533, 2.582), JADE, 0.021, "Cloth")
    for v in (-1.763, -0.849, 0.849, 1.763):
        b.box((x, y + v, 2.152), (0.544, 0.061, 2.798), MAPLE, 0.009, "Divider")
    poster(b, x + 0.039, y, 2.238, (1, 0, 0), 1.368, 1.813)
    rng = Random(487)
    colours = ["c77535", "d1b188", "ead495", "538190", "7ca897", "ae4e39", "e18a59", "363b52", "f3ddd7"]
    for q in (-1, 1):
        for row in range(5):
            v = y + 1.304 * q
            z = 0.915 + row * 0.542
            b.box((x, v, z - 0.043), (0.568, 0.887, 0.086), MAPLE, 0.016, "Board")
            start = -0.412
            for k in range(rng.randrange(6, 10)):
                w = rng.uniform(0.051, 0.117)
                if start + w > 0.411:
                    break
                h = rng.uniform(0.277, 0.438)
                u = v + start + w / 2
                paint = rng.choice(colours)
                b.box((x + 0.043, u, z + h / 2), (0.29, w - 0.005, h), paint, 0.006, "Spine", segs=1)
                b.box((x + 0.191, u, z + h * 0.684), (0.008, w * 0.656, h * 0.16), BRASS, name="Label")
                b.box((x + 0.191, u, z + 0.073), (0.008, w * 0.931, 0.014), PAPER, name="Headband")
                start += w
    b.lamp((x + 1.418, y, 2.436), 58, 3.175, (1, 0.896, 0.713))


def banquette(b):
    centre = sum(BANQUETTE) / 2
    b.wall((centre, -4.731, 0.204), (4.474, 0.842, 0.397), WALNUT, 0.02, "Plinth")
    b.wall((centre, -5.064, 0.989), (4.437, 0.186, 1.253), PEACH, 0.049, "Back")
    b.box((centre, -5.096, 1.593), (4.539, 0.207, 0.099), BRASS, 0.017, "Crown")
    for k in range(6):
        x = centre + 0.733 * (k - 2.5)
        cushion(b, (x, -4.654, 0.432), (0.772, 0.835, 0.198), PEACH, n=8)
        cushion(b, (x, -4.925, 1.025), (0.787, 1.131, 0.261), HIDE, (81, 0, 0), n=8)
        for z in (0.852, 1.216):
            b.rod((x, -4.884, z), (x, -4.769 + (z - 0.96) * -0.143, z), 0.026, PEACH, "Button", 8)
    for s in (-1, 1):
        x = centre + s * 2.242
        b.box((x, -4.714, 0.44), (0.109, 0.89, 0.88), WALNUT, 0.038, "End")
        b.box((x, -4.714, 0.893), (0.124, 0.937, 0.056), BRASS, 0.019, "Armrest")
    poster(b, centre, -5.131, 2.828, (0, 1, 0), 1.274, 1.693)
    for s in (-1, 1):
        x = centre + s * 1.639
        b.rod((x, -5.302, 2.336), (x, -5.007, 2.336), 0.103, BRASS, "Mount", 20)
        b.rod((x, -5.023, 2.299), (x, -5.023, 2.771), 0.039, ESTATE, "Stem")
        b.disc((x, -5.024, 2.853), 0.214, 0.269, COBALT, 24, name="Wall lamp", r2=0.121)
        b.disc((x, -5.024, 2.717), 0.205, 0.017, LAMP, 24, name="Silk")
        b.lamp((x, -4.84, 2.531), 22, 1.688, (1, 0.674, 0.358))


def salon():
    b = Block("BookCafe", "Brew")
    library(b, -10.818, 3.273)
    banquette(b)
    for s, x in enumerate(BANQUETTE):
        cafe_table(b, x, -3.61, s + 1)
    for i, (x, y, _) in enumerate(LOUNGE):
        cafe_table(b, x, y, 2 - i)
    cafe_table(b, -9.332, 3.572, 1)
    b.save(poses=[MOOR])
