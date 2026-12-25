"""A four-entrance iron and glass conservatory, Palm Hall on Lyre Lane.

Metres, centre of the dome at the origin. Each wing occupies a square side and
the 5.5 m vestibule beyond it. Keep the galleries independent of the glazing.
"""

from math import sin, cos, pi, sqrt, degrees, atan2, hypot
from atelier import Block, finish, metal, glow, CREAM, WHITE
from tower import DOWN as Z, LAMP, BRASS, SABLE
from terminus import PANE
from street import fill
from random import Random

ORIGIN = (120.50, -55.73, Z)
POSES = [(*ORIGIN, k * 90, 1) for k in range(4)]
PATINA = metal("25685f")
VERDE = metal("4f9180")
RIB = metal("183f3e")
CORN = finish("limestone", "f1d2a1")
STONE = finish("limestone", "d59869")
CONCRETE = finish("granite", "84a39b")
COPPER = metal("c2783c")
DEEP = finish("tile", "21584c")
GLAZE = finish("tile", "98c9af")
LACE = metal("e6dba8")
GILT = metal("edb355")
CROWN = 7.94
L = 13.5
EAVE = 5.41
GATE = 1.877


def circle(b, z, r, th, c, n=40):
    b.tube([(r * cos(j * 2 * pi / n), r * sin(j * 2 * pi / n), z) for j in range(n)], th, c, "Ring", 7, True)


def dome():
    b = Block("PalmDome", "Botany")
    m = 32

    def glass(u, v):
        a = u * 2 * pi / m
        t = v * pi / 2
        r = 7.926 * cos(t)
        return (r * cos(a), r * sin(a), CROWN + 6.43 * sin(t))

    b.disc((0, 0, 14.298), 1.501, 0.292, PATINA, 32, name="Lantern plate")
    b.disc((0, 0, 14.499), 1.396, 0.168, GILT, 32, name="Gutter")
    for i in range(m):

        def frame(q):
            return glass(i, q * 0.89 / 9)

        path = [frame(q) for q in range(10)]
        b.tube(path, 0.118 if i % 4 == 0 else 0.042, RIB if i % 4 == 0 else VERDE, "Rib", 7)
        for j in range(9):
            b.mesh(
                [path[j], path[j + 1], glass(i + 1, (j + 1) * 0.89 / 9), glass(i + 1, j * 0.89 / 9)],
                [(0, 1, 2, 3)],
                PANE,
                "Light",
            )
        if i % 2 == 0:
            a = i * 2 * pi / m
            b.rod(
                (1.179 * cos(a), 1.179 * sin(a), 14.49),
                (1.179 * cos(a), 1.179 * sin(a), 15.851),
                0.063,
                RIB,
                "Lantern",
            )
            b.ball((7.878 * cos(a), 7.878 * sin(a), 8.091), (0.145, 0.145, 0.191), GILT, "Stud", 8, 5)
    for i in range(10):
        x, y, z = glass(0, i * 0.89 / 9)
        circle(b, z, x, 0.037 if i % 3 else 0.076, PATINA, m)
    b.disc((0, 0, 15.156), 1.122, 1.215, PANE, 16, name="Clerestory")
    b.spin(
        (0, 0, 15.793),
        [(0, 0), (1.503, 0), (1.513, 0.096), (0.93, 0.277), (0.496, 0.661), (0.128, 1.131), (0.052, 1.72)],
        PATINA,
        "Finial",
        24,
    )
    b.disc((0, 0, 16.948), 0.155, 0.849, GILT, 12, name="Beacon", r2=0.04)
    b.ball((0, 0, 17.52), (0.265, 0.265, 0.265), GILT, "Knob", 12, 7)
    # four triangular hips between the round roof and the square cornice
    for s in (-1, 1):
        for q in (-1, 1):
            for j in range(8):
                t = j * pi / 16
                a = j * pi / 16 + pi / 16
                vertices = [
                    (8.04 * s, 8.04 * q, CROWN),
                    (7.933 * s * cos(t), 7.933 * q * sin(t), CROWN),
                    (7.933 * s * cos(a), 7.933 * q * sin(a), CROWN),
                ]
                b.shape(vertices, (0, 0, -0.18), VERDE, "Hip")
                if j % 2:
                    b.rod(vertices[0], vertices[1], 0.039, RIB)
    # Gilded, suspended floral compass: roof centre is visible from each of four doors.
    for j in range(8):
        a = j * pi / 4
        b.rod((2.82 * cos(a), 2.82 * sin(a), 8.684), (5.632 * cos(a), 5.632 * sin(a), 12.351), 0.02, RIB, "Tie")
        b.ball((2.85 * cos(a), 2.85 * sin(a), 8.382), (0.218, 0.218, 0.338), LAMP, "Opal", 12, 7)
        b.disc((2.85 * cos(a), 2.85 * sin(a), 8.651), 0.244, 0.18, GILT, 10, r2=0.14, name="Cap")
    circle(b, 8.667, 2.858, 0.064, GILT)
    circle(b, 8.68, 2.383, 0.058, GILT)
    for j in range(32):
        a = j * pi / 16
        b.rod(
            (2.858 * cos(a), 2.858 * sin(a), 8.666),
            (2.382 * cos(a + 0.096), 2.382 * sin(a + 0.096), 8.666),
            0.026,
            GILT,
        )
    b.save(poses=[ORIGIN], shadow=True)


def wing():
    b = Block("Gable", "Botany")
    # Low wing with a pitched glass roof. All four portals are walkable.
    for s in [-1, 1]:
        for x, y in [(4.46 * s, L), (4.46 * s, 10.75), (4.46 * s, 8), (6.21 * s, 8)]:
            h = EAVE if y > 8 else CROWN
            b.disc((x, y, h / 2), 0.164, h, PATINA, 12, name="Column")
            for z, r, d, c in [
                (0.19, 0.317, 0.395, CORN),
                (0.572, 0.235, 0.46, DEEP),
                (0.858, 0.297, 0.103, CORN),
                (1.024, 0.19, 0.135, GILT),
                (h - 0.387, 0.208, 0.12, GILT),
                (h - 0.175, 0.268, 0.31, VERDE),
            ]:
                b.disc((x, y, z), r, d, c, 12, name="Ring")
            b.barrier((x, y, 1.92), (0.374, 0.374, 3.88))
        b.wall((4.46 * s, 10.75, 0.42), (0.263, 5.5, 0.886), STONE, name="Base")
        b.box((4.46 * s, 10.75, 0.861), (0.377, 5.52, 0.138), CORN, name="Drip")
        b.mesh(
            [(4.46 * s, 8, 0.82), (4.46 * s, L, 0.82), (4.46 * s, L, EAVE), (4.46 * s, 8, EAVE)],
            [(0, 1, 2, 3)],
            PANE,
            "Glass",
        )
        b.box((4.46 * s, 10.75, EAVE), (0.315, 5.782, 0.26), RIB, name="Plate")
        b.barrier((4.46 * s, 10.75, 2.677), (0.162, 5.5, 5.209))
        for j in range(1, 8):
            b.box((4.46 * s, 8 + 0.6875 * j, 3.114), (0.088, 0.057, 4.514), VERDE, name="Mullion")
        for h in [2.233, 3.703, 4.898]:
            b.box((4.46 * s, 10.75, h), (0.092, 5.57, 0.088), PATINA, name="Transom")
        x = 3.171 * s
        b.wall((x, L, 0.438), (2.578, 0.314, 0.889), STONE, name="Pedestal")
        b.box((x, L, 0.911), (2.613, 0.397, 0.113), CORN, name="Sill")
        b.box((s * GATE, L, 2.676), (0.184, 0.406, 5.409), PATINA, name="Post")
        b.barrier((x, L, 2.701), (2.671, 0.297, 5.422))
        b.box((x, L, 3.159), (2.589, 0.053, 4.394), PANE, name="Glass")
        for j in range(1, 4):
            b.box(((GATE + j * 0.647) * s, L, 3.158), (0.069, 0.127, 4.416), VERDE, name="Bar")
        for h in (1.417, 3.291, 4.659):
            b.box((x, L, h), (2.59, 0.144, 0.093), RIB, name="Transom")
        # From the shoulder of the portico to each corner.
        b.wall((s * 6.23, 8, 0.405), (3.57, 0.338, 0.859), STONE, name="Dado")
        b.box((s * 6.23, 8, 0.867), (3.622, 0.474, 0.143), CORN, name="Sill")
        b.box((s * 6.23, 8, 4.347), (3.48, 0.041, 6.91), PANE, name="Light")
        b.barrier((s * 6.23, 8, 3.942), (3.615, 0.299, 7.907))
        for j in range(1, 6):
            b.box((s * (4.46 + j * 0.59), 8, 4.345), (0.068, 0.111, 6.923), VERDE, name="Bar")
        for h in (2.135, 3.86, 4.257, 6.134):
            b.box((6.23 * s, 8, h), (3.56, 0.173, 0.121), PATINA, name="Transom")
        b.mesh(
            [(0, 8, 7.139), (s * 4.46, 8, EAVE), (s * 4.46, L, EAVE), (0, L, 7.139)], [(0, 1, 2, 3)], PANE, "Vault"
        )
        for j in range(9):
            y = 8 + j * 0.6875
            b.rod((0, y, 7.139), (s * 4.46, y, EAVE), 0.07 if j % 2 == 0 else 0.035, PATINA, "Rafter", 6)
        for j in range(0 if s > 0 else 1, 5):
            t = j / 5
            b.box((s * 4.46 * t, 10.75, 7.139 * (1 - t) + EAVE * t), (0.078, 5.566, 0.088), RIB, name="Batten")
        b.rod((s * 4.731, L + 0.113, EAVE - 0.101), (0, L + 0.113, 7.139), 0.141, RIB, "Gable")
        b.mesh([(0, L, EAVE), (s * 4.46, L, EAVE), (0, L, 7.139)], [(0, 1, 2)], PANE, "Fan")
        for j in range(0 if s > 0 else 1, 6):
            b.rod((0, L, 5.437), (s * (4.46 * j / 6), L, 7.138 - 1.725 * j / 6), 0.035, PATINA, "Sunburst", 6)
    b.disc((0, L, 6.084), 0.794, 0.33, RIB, 32, (90, 0, 0), "Sun")
    for s in [-1, 1]:
        b.roundel("rose", (0, L + s * 0.17, 6.084), (0, s, 0), 0.723)
    b.box((0, L, 4.293), (4.513, 0.386, 1.299), PATINA, 0.041, "Enamel")
    b.box((0, L, 3.653), (4.727, 0.448, 0.14), GILT, name="Drip")
    b.box((0, L, EAVE), (9.532, 0.36, 0.216), PATINA, name="Cornice")
    b.label_face("gate", (0, L + 0.196, 4.292), (0, 1, 0), 4.211, 1.069)
    b.label_face("palm", (0, L - 0.197, 4.292), (0, -1, 0), 2.156, 1.071)
    b.box((0, 8, CROWN - 0.109), (16.133, 0.522, 0.306), RIB, name="Cornice")
    b.box((0, 8, CROWN - 0.359), (16.123, 0.466, 0.105), GILT, name="Stringer")
    # One corner post per instance, shared with the next quadrant.
    b.wall((7.999, 8, CROWN / 2), (0.393, 0.393, CROWN), RIB, name="Corner")
    for h in (0.27, 4, 7.444):
        b.box((8, 8, h), (0.583, 0.583, 0.437), CORN, 0.043, "Boss")
    b.mesh(
        [(-4.46, 8, EAVE), (0, 8, 7.139), (4.46, 8, EAVE), (4.46, 8, 7.652), (-4.46, 8, 7.652)],
        [(0, 1, 2, 3, 4)],
        PANE,
        "Gable",
    )
    b.save(poses=POSES, shadow=True)


LOFT = 4.20
GALLERY = 5.92
STRING = -4.1
RUN = 9.6


def balcony():
    from lookout import rail

    b = Block("SkyWalk", "Botany")

    # Independent rail and deck collisions let the ground floor stay open.
    def guard(x, y, l, w, n):
        rail(b, (x - l / 2, y - w / 2, LOFT), (x + l / 2, y + w / 2, LOFT), n)
        b.barrier((x, y, LOFT + 0.744), (l + 0.097, w + 0.097, 1.542))

    for s in [-1, 1]:
        b.wall((0, s * 6.946, LOFT - 0.137), (15.95, 2.052, 0.274), CORN, name="Cross gallery")
        b.wall((s * 6.946, 0, LOFT - 0.137), (2.052, 11.84, 0.274), CORN, name="Side gallery")
        for d in (0, 1):
            b.box(
                (s * GALLERY * d, s * GALLERY * (1 - d), LOFT - 0.235),
                (11.94 if not d else 0.123, 11.94 if d else 0.123, 0.253),
                PATINA,
                name="Apron",
            )
        guard(s * GALLERY, 0, 0, 11.84, 8)
        guard(s * 7.836, 0, 0, 8.869, 6)
        guard(0, s * 7.836, 8.869, 0, 6)
        if s > 0:
            guard(0, GALLERY, 11.84, 0, 8)
        else:
            guard((-GALLERY + STRING - 1) / 2, -GALLERY, STRING - 1 + GALLERY, 0, 1)
            guard((GALLERY + STRING + 1) / 2, -GALLERY, GALLERY - STRING - 1, 0, 6)
        for t in [-1, 1]:
            x, y = s * GALLERY, t * GALLERY
            b.disc((x, y, 1.966), 0.117, 3.929, PATINA, 12, name="Balcony pier")
            b.disc((x, y, 0.28), 0.216, 0.591, RIB, 12, name="Foot")
            b.disc((x, y, 3.679), 0.169, 0.538, VERDE, 12, name="Capital", r2=0.359)
            b.barrier((x, y, 1.967), (0.284, 0.284, 3.926))
    # Rise along -Y. Height of the deck is exact at its join to the northern gallery.
    length = hypot(RUN, LOFT)
    angle = degrees(atan2(LOFT, RUN))
    mid = -GALLERY + RUN / 2
    b.barrier((STRING, mid - 0.018, LOFT / 2 - 0.081), (length, 2, 0.113), (-angle, 90, 0))
    b.box((STRING, mid, LOFT / 2 - 0.271), (1.946, length, 0.177), RIB, name="Soffit", rot=(-angle, 0, 0))
    for j in range(25):
        y = -GALLERY + RUN * (j + 0.5) / 25
        z = LOFT - LOFT * (j + 1) / 25
        b.box((STRING, y, z - 0.110), (1.961, RUN / 25 + 0.011, 0.212), VERDE, name="Riser")
        b.box((STRING, y + 0.011, z - 0.025), (1.988, RUN / 25 + 0.028, 0.054), CORN, 0.006, "Tread", segs=1)
        b.box((STRING, y + 0.16, z + 0.005), (1.922, 0.022, 0.008), GILT, name="Nose")
    for s in (-1, 1):
        x = STRING + s
        b.box((x, mid, LOFT / 2 - 0.141), (0.122, length + 0.063, 0.388), RIB, name="Stringer", rot=(-angle, 0, 0))
        b.barrier((x, mid, LOFT / 2 + 0.662), (length + 0.152, 0.114, 1.639), (-angle, 90, 0))
        rail(b, (x, -GALLERY, LOFT), (x, -GALLERY + RUN, 0), 7)
        b.disc((x, -GALLERY + RUN, 0.583), 0.074, 1.175, PATINA, 10, name="Post")
        b.ball((x, -GALLERY + RUN, 1.207), (0.123, 0.123, 0.127), GILT, "Newel", 10, 6)
    # Cut the spandrel to the pitch of the stair. The floor blockers must
    # remain below the lower end of each interval, clear of the walkable ramp.
    foot = RUN - GALLERY
    x = STRING - 0.985
    b.shape(
        [(x, -2.02, -0.032), (x, foot - 0.47, -0.032), (x, -2.02, (foot + 2.02) * LOFT / RUN - 0.238)],
        (1.97, 0, 0),
        DEEP,
        "Spandrel",
    )
    for j in range(6):
        end = -2.02 + (j + 1) * 0.853
        h = (foot - end) * LOFT / RUN - 0.246
        b.barrier((STRING, end - 0.4265, h / 2), (1.982, 0.853, h))
    b.box((STRING - 1.047, 3.643, 1.694), (1.054, 0.128, 0.577), RIB, 0.034, "Plinth sign")
    b.rod((STRING - 1, 3.664, 0.05), (STRING - 1, 3.664, 1.563), 0.043, BRASS)
    b.label_face("steps", (STRING - 1.046, 3.711, 1.694), (0, 1, 0), 1, 0.501)
    b.save(poses=[ORIGIN], shadow=True)


def paving():
    b = Block("RoseWalk", "Piazza")

    # Travel across the railway at the centre of a free span, with a level landing at the four doors.
    def floor(x, y, w, d, c="dec69d"):
        fill(b, x - w / 2, y - d / 2, x + w / 2, y + d / 2, 0, finish("quay", c, "Paved"), "Course", 3.23)
        b.barrier((x, y, -0.138), (w, d, 0.276))

    floor(0, 0, 16, 16)
    for s in [-1, 1]:
        floor(0, 10.75 * s, 8.91, 5.5)
        floor(10.75 * s, 0, 5.5, 8.91)
        floor(0, 13.99 * s, 10.29, 0.98, "b27958")
        floor(13.99 * s, 0, 0.98, 10.29, "b27958")
        for t in (-1, 1):
            b.box(
                (s * 3.596, t * 3.596, 0.009),
                (0.132, 9.432, 0.018),
                CONCRETE,
                name="Inlay",
                rot=(0, 0, -45 * s * t),
            )
        b.box((s * 1.363, 0, 0.003), (0.142, 26.99, 0.01), finish("tile", "689983", "Paved"), name="Runner")
        b.box((0, s * 1.364, 0.005), (26.99, 0.134, 0.009), finish("tile", "689983", "Paved"), name="Runner")
    floor(0, 17.49, 9.657, 6.02)
    floor(-21.8, 0, 14.64, 4.436)
    floor(15.083, 0, 1.206, 5.238)
    floor(0, -17.323, 4.276, 5.686)
    for s in [-1, 1]:
        for j in range(3):
            x = s * 3.682
            y = 15.204 + j * 2.106
            b.label_face("iron", (x, y, 0.005), (0, 0, 1), 0.525, 0.525)
    b.save(poses=[ORIGIN], ambient=False)


def rosette():
    b = Block("Flora", "Botany")
    b.disc((0, 0, 0.024), 2.697, 0.048, GILT, 64, name="Border")
    b.roundel("rose", (0, 0, 0.05), (0, 0, 1), 2.65, sides=64)
    b.barrier((0, 0, 0.013), (3.885, 3.885, 0.073))
    for s in (-1, 1):
        for j in range(2):
            x, y = s * 3.682, 16.58 - j * 2.395
            b.wall((x, y, 0.226), (1.721, 0.862, 0.454), CORN, 0.057, "Base")
            b.box((x, y, 1.528), (1.566, 0.284, 2.386), PATINA, 0.042, "Interpretation")
            b.box((x, y, 2.73), (1.652, 0.444, 0.102), GILT, 0.022, "Cap")
            b.label_face("plant" + str(j + (2 if s > 0 else 0)), (x, y + 0.146, 1.537), (0, 1, 0), 1.464, 2.199)
            b.label_face("plant" + str(j + (2 if s < 0 else 0)), (x, y - 0.146, 1.537), (0, -1, 0), 1.464, 2.199)
            b.barrier((x, y, 1.551), (1.566, 0.286, 2.346))
    b.save(poses=[ORIGIN])
