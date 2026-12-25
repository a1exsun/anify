"""Open stacks, new editions, returns counter and illuminated reading stands."""

from math import sin, cos, pi
from random import Random
from atelier import Block, finish, metal, glow, WHITE, CREAM
from tower import BRASS, LAMP, STEEL, SABLE
from stacks import FRONT, E, D, H, GOLD, DARK, OAK, BRONZE, LAKE, SUN
from florist import Bouquet, ROSE, PEARL

CLOTH = ("20354d", "873c47", "34848b", "94542d", "477157", "384050", "78517a", "c85036")
HIDE = finish("cloth", "823b29")
MOSS = finish("cloth", "375343")
ENAMEL = metal("197552")
IVORY = finish("limestone", "faf0d8")
LACQUER = metal("312e29")
FACING = (0, 1, 0)


def book(b, p, i, face=1):
    x, y, z = p
    h = 0.356
    w = 0.24
    c = finish("cloth", CLOTH[i])
    b.box((x, y, z + h / 2), (w - 0.013, 0.041, h - 0.014), IVORY, name="Pages")
    b.box((x - 0.115 * face, y, z + h / 2), (0.026, 0.064, h), c, 0.004, "Spine", segs=1)
    for s in (-1, 1):
        b.box((x, y + 0.024 * s, z + 0.178), (0.239, 0.006, 0.356), c, name="Endpaper")
    b.label_face("cover" + str(i), (x, y + 0.028 * face, z + 0.178), (0, face, 0), w - 0.006, h - 0.004)
    b.label_face("spine" + str(i), (x - 0.129 * face, y, z + 0.178), (-face, 0, 0), 0.062, 0.354)


def stack(b, x, y, z, i, n=5):
    for k in range(n):
        c = CLOTH[(i + k) % 8]
        h = z + 0.043 * k
        b.box((x, y, h + 0.021), (0.241, 0.335, 0.041), IVORY, name="Pages")
        b.box((x, y + 0.167, h + 0.021), (0.253, 0.018, 0.046), c, name="Spine")
        for t in (0, 0.043):
            b.box((x, y, h + t), (0.253, 0.337, 0.004), c, name="Boards")
    b.label_face("cover" + str((i + n - 1) % 4), (x, y, h + 0.048), (0, 0, 1), 0.238, 0.334, rotate=90)


def shelves():
    b = Block("FolioStack", "Folio")
    rng = Random(2237)
    for side in [-1, 1]:
        x = side * 5.991
        for l in range(-4, 5):
            if not l:
                continue
            y = 3.16 * l
            b.wall((x, y, 2.021), (0.39, 2.851, 4.046), DARK, name="Backing")
            for n in (-1, 1):
                b.box((x - 0.12 * side, y + 1.403 * n, 2.061), (0.616, 0.112, 4.069), OAK, name="Stile")
            b.box((x - 0.146 * side, y, 4.091), (0.641, 2.951, 0.132), OAK, 0.023, "Cornice")
            b.box((x - 0.192 * side, y, 3.968), (0.542, 2.772, 0.069), GOLD, name="Lintel")
            for j in range(9):
                z = 0.234 + 0.419 * j
                b.box((x - 0.118 * side, y, z - 0.031), (0.602, 2.787, 0.062), OAK, name="Shelf")
                for m in (-1, 1):
                    Y = y + 0.668 * m
                    if j not in (2, 3) or abs(l) not in (1, 2):
                        b.label_face(
                            "shelf" + str((j + m * 2 + l * 3 + side) % 8),
                            (x - 0.316 * side, Y, z + 0.177),
                            (-side, 0, 0),
                            1.337,
                            0.359,
                        )
                    else:
                        # The waist-high titles in the aisle use independent boards and spines.
                        for n in range(17):
                            k = rng.randrange(8)
                            v = Y + 0.076 * (n - 8)
                            h = rng.uniform(0.275, 0.363)
                            u = x - 0.289 * side + rng.random() * 0.061 * side
                            b.box((u, v, z + 0.5 * h), (0.193, 0.071, h), CLOTH[k], name="Binding")
                            b.label_face(
                                "spine" + str(k), (u - 0.098 * side, v, z + 0.5 * h), (-side, 0, 0), 0.071, h
                            )
            b.box((x - 0.206 * side, y, 1.985), (0.433, 0.055, 3.839), OAK, name="Divider")
            if l % 2:
                b.box((x - 0.513 * side, y, 4.077), (0.211, 1.218, 0.106), BRONZE, name="Hood")
                b.box((x - 0.583 * side, y, 4.013), (0.168, 1.082, 0.023), LAMP, name="Under light")
        x = side * 1.541
        y = 8.932
        b.wall((x, y, 0.456), (1.819, 0.864, 0.904), DARK, 0.034, "New releases")
        b.box((x, y, 0.896), (1.967, 1.027, 0.081), OAK, 0.012, "Top")
        for j in range(4):
            X = x + 0.424 * (j - 1.5)
            for s in [-1, 1]:
                book(b, (X, y + 0.238 * s, 0.937), j if side > 0 else 3 - j, s)
            b.box((X, y, 0.967), (0.253, 0.441, 0.043), BRONZE, 0.012, "Cradle")
            b.box((X, y, 1.077), (0.162, 0.404, 0.242), GOLD, 0.019, "Prop")
    b.save(poses=[FRONT])


def counter():
    b = Block("Returns", "Folio")
    x = 3.782
    b.wall((x, 0.091, 0.512), (1.289, 5.804, 1.012), DARK, 0.031, "Desk")
    b.box((x, 0.091, 1.028), (1.406, 5.971, 0.121), IVORY, 0.024, "Limestone")
    for j in range(9):
        y = 0.091 + (j - 4) * 0.624
        b.box((x - 0.668, y, 0.541), (0.091, 0.541, 0.771), OAK, 0.023, "Drawer")
        b.box((x - 0.718, y, 0.541), (0.021, 0.472, 0.689), DARK, 0.012, "Field")
        b.disc((x - 0.741, y, 0.793), 0.035, 0.043, GOLD, 10, (0, 90, 0), "Handle")
    b.box((x - 0.532, 0.008, 2.728), (0.141, 2.9, 0.828), GOLD, 0.031, "Sign frame")
    b.label_face("returns", (x - 0.606, 0.008, 2.728), (-1, 0, 0), 2.785, 0.721)
    for y in (-1.067, 1.067):
        b.rod((x - 0.532, y, 3.111), (x - 0.532, y, 8.182), 0.025, BRONZE)
    for j in range(4):
        stack(b, x - 0.21, -2.118 + 0.439 * j, 1.091, j, 2 + j)
    # The card catalogue behind the counter.
    b.wall((5.932, 0.009, 1.22), (0.524, 2.866, 2.421), DARK, name="Catalogue")
    for k in range(9):
        for j in range(6):
            y = (j - 2.5) * 0.442
            z = 0.229 + 0.242 * k
            b.box((5.65, y, z), (0.054, 0.428, 0.23), OAK, 0.005, "Drawer", segs=1)
            b.box((5.607, y, z + 0.042), (0.054, 0.187, 0.079), GOLD, name="Trim")
            b.box((5.576, y, z + 0.042), (0.012, 0.147, 0.049), CREAM, name="Card")
            b.box((5.589, y, z - 0.044), (0.057, 0.131, 0.041), BRONZE, name="Pull")
    for i in range(3):
        b.box((x + 0.247, 2.076 - 0.422 * i, 1.432), (0.423, 0.051, 0.686), BRONZE, 0.014, "Divider")
    b.box((x - 0.077, 2.371, 1.163), (0.44, 0.234, 0.15), LAKE, 0.018, "Tray")
    for j in range(9):
        b.box((x - 0.202 + 0.035 * j, 2.371, 1.227), (0.011, 0.17, 0.221), CREAM, name="Card")
    b.disc((x - 0.317, 0.287, 1.112), 0.159, 0.049, BRONZE, 24, name="Foot")
    b.ball((x - 0.317, 0.287, 1.135), (0.141, 0.141, 0.103), GOLD, "Bell", 20, 8)
    b.disc((x - 0.317, 0.287, 1.257), 0.018, 0.064, SABLE, 10, name="Plunger")
    b.disc((x - 0.317, 0.287, 1.294), 0.033, 0.015, BRASS, 14, name="Button")
    b.save(poses=[FRONT])


def seat(b, x, y, s):
    for a in (-1, 1):
        for d in (-1, 1):
            b.rod(
                (x + 0.229 * a, y + 0.216 * d, 0.013), (x + 0.196 * a, y + 0.188 * d, 0.453), 0.022, DARK, "Leg", 7
            )
        b.rod((x + 0.206 * a, y + s * 0.211, 0.429), (x + 0.208 * a, y + s * 0.267, 0.953), 0.023, DARK, "Back", 7)
    b.box((x, y, 0.456), (0.532, 0.509, 0.093), MOSS, 0.031, "Seat")
    b.box((x, y + s * 0.247, 0.821), (0.477, 0.091, 0.237), MOSS, 0.037, "Back", rot=(-s * 6, 0, 0))
    b.barrier((x, y, 0.381), (0.511, 0.482, 0.727))


def lantern(b, x, y, z):
    b.disc((x, y, z + 0.031), 0.149, 0.056, BRONZE, 16, name="Base")
    b.disc((x, y, z + 0.074), 0.106, 0.054, GOLD, 16, r2=0.066, name="Collar")
    b.disc((x, y, z + 0.287), 0.021, 0.432, BRASS, 10, name="Stem")
    for s in (-1, 1):
        b.rod((x, y, z + 0.232), (x + 0.213 * s, y, z + 0.391), 0.013, GOLD, "Arm", 7)
    b.rod((x - 0.223, y, z + 0.391), (x + 0.223, y, z + 0.391), 0.014, GOLD, "Pivot", 8)
    b.box((x, y, z + 0.414), (0.401, 0.251, 0.151), ENAMEL, 0.061, "Shade", segs=3)
    b.box((x, y, z + 0.339), (0.397, 0.246, 0.03), GOLD, 0.011, "Band")
    b.box((x, y, z + 0.317), (0.344, 0.212, 0.024), LAMP, 0.011, "Light")


def reading():
    b = Block("StudyHall", "Folio")
    for s in [-1, 1]:
        x = s * 2.694
        for y in [-8.974, -4.904, 5.561]:
            if s < 0 and y > 0:
                continue
            b.wall((x, y, 0.791), (3.109, 1.432, 0.089), OAK, 0.024, "Writing table")
            b.box((x, y, 0.837), (2.998, 1.282, 0.013), MOSS, 0.006, "Inlay", segs=1)
            for j in (-1, 1):
                b.box((x + 1.284 * j, y, 0.415), (0.103, 1.127, 0.796), DARK, 0.016, "End")
                b.box((x + 1.284 * j, y, 0.088), (0.225, 1.237, 0.151), OAK, 0.025, "Foot")
                b.barrier((x + 1.284 * j, y, 0.415), (0.109, 1.127, 0.796))
                u = x + 0.749 * j
                lantern(b, u, y, 0.845)
                for q in (-1, 1):
                    seat(b, u, y + 0.961 * q, q)
                stack(b, u, y + 0.421 * j, 0.846, (j + s * 2) % 4, 1 if j < 0 else 2)
            b.box((x, y, 0.324), (2.469, 0.121, 0.141), DARK, name="Tie")
    for y in (-9.052, -5.029, 5.498):
        b.box((0, y, 0.022), (9.854, 3.491, 0.009), finish("cloth", "7a3432"), name="Carpet")
        b.box((0, y, 0.028), (9.689, 3.261, 0.007), finish("cloth", "a9633a"), name="Border")
        b.box((0, y, 0.033), (9.592, 3.171, 0.007), finish("cloth", "833433"), name="Field")
    b.save(poses=[FRONT])


def lounge():
    b = Block("Periodicals", "Folio")
    b.wall((0, -12.558, 0.331), (7.667, 1.043, 0.659), HIDE, 0.073, "Settee")
    b.box((0, -12.945, 0.809), (7.628, 0.337, 0.947), HIDE, 0.093, "Back")
    for j in range(8):
        u = (j - 3.5) * 0.929
        b.box((u, -12.448, 0.614), (0.915, 0.834, 0.163), HIDE, 0.062, "Cushion")
        b.box((u, -12.794, 1.067), (0.92, 0.257, 0.746), HIDE, 0.061, "Pad", rot=(-12, 0, 0))
    for s in (-1, 1):
        x = s * 4.397
        b.disc((x, -12.582, 0.379), 0.168, 0.749, BRONZE, 18, name="Stem")
        b.disc((x, -12.582, 0.761), 0.491, 0.076, OAK, 24, name="Top", bevel=0.018)
        b.barrier((x, -12.582, 0.398), (0.733, 0.733, 0.764))
        lantern(b, x, -12.582, 0.806)
    for j in range(8):
        x = (j - 3.5) * 1.274
        b.box((x, -13.815, 2.49), (1.221, 0.197, 1.815), DARK, 0.016, "Print")
        b.label_face("cover" + str((3 - j) % 4), (x, -13.712, 2.49), FACING, 1.116, 1.692)
    x, y = -2.64, 5.562
    b.wall((x, y, 0.602), (2.695, 1.235, 1.141), DARK, 0.018, "Map case")
    b.box((x, y, 1.19), (2.873, 1.372, 0.102), OAK, 0.018, "Chart table")
    b.label_face("railview", (x, y, 1.244), (0, 0, 1), 2.552, 1.269, rotate=90)
    for j in (-1, 1):
        b.box((x + j * 1.348, y, 1.264), (0.118, 1.431, 0.071), BRASS, 0.011, "Band")
        for i in range(6):
            b.box((x, y + 0.636 * j, 0.133 + 0.184 * i), (2.413, 0.044, 0.136), OAK, 0.012, "Drawer")
    b.save(poses=[FRONT])
