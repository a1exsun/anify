"""Gull Cinema. A marquee, a walk-in vestibule and a dark room with a central aisle."""

from math import pi, sin, cos, atan2, degrees
from atelier import Block, finish, metal, glow, CREAM, INK, WHITE
from quarter import FRONT, PLUM, RUBY, BLOOD, HONEY, BIRCH, GILT, NIGHT, STUCCO, N
from terminus import PANE
from street import fill
from tower import STEEL, LAMP, BRASS, SABLE, PEARL, PAPER
from reception import WALNUT, EBONY, PATINA

RED = finish("cloth", "bc3440")
CLARET = finish("cloth", "721d3b")
VELVET = finish("cloth", "93233e")
DUSK = finish("cloth", "431c2c")
NAVY = finish("cloth", "273451")
FLOOR = finish("terrazzo", "f8ddab")
MERLOT = finish("oak", "73323b")
ROSE = finish("limestone", "e8a798")
ASH = finish("oak", "483434")
BRIGHT = glow("ffdeb0")
PINK = glow("ff7964")
NEON = glow("ffb857")
THEATRE = (FRONT[0], FRONT[1], FRONT[2])


def frame(b, key, p, n, w):
    x, y, z = p
    for h, t, d, c in (
        (0.3, 0.151, 0, EBONY),
        (0.199, 0.034, 0.091, BRASS),
        (0.122, 0.023, 0.123, STUCCO),
        (0.066, 0.021, 0.14, ASH),
    ):
        size = (t, w + h, 2 * w + h) if n[0] else (w + h, t, 2 * w + h)
        b.box((x + n[0] * d, y + n[1] * d, z), size, c, 0.013, "Mount", segs=1)
    b.label_face(key, (x + n[0] * 0.156, y + n[1] * 0.156, z), n, w, 2 * w)


def gull():
    b = Block("Marquee", "Eastside")
    # Wings wrapped in cherry enamel, leaving a broad unobstructed entrance.
    for s in (-1, 1):
        u = s * 4.197
        b.wall((0.121, u, 1.931), (0.49, 4.218, 3.924), MERLOT)
        b.box((-0.136, u, 1.848), (0.152, 3.976, 3.581), BLOOD, name="Maroon tile")
        for i in (-1, 1):
            y = u + 0.865 * i
            frame(b, "film" + str((0 if s < 0 else 2) + (i + 1) // 2), (-0.241, y, 1.88), N, 1.252)
            b.box((-0.456, y, 3.369), (0.461, 1.43, 0.137), GILT, 0.028, "Fluorescent")
            b.box((-0.568, y, 3.284), (0.099, 1.218, 0.051), BRIGHT, name="Lamp")
        for y in [2.213, 6.018]:
            q = y * s
            b.box((-0.196, q, 1.956), (0.526, 0.416, 3.896), ROSE, 0.026, "Jamb", segs=1)
            for j in range(3):
                b.box((-0.459, q + 0.109 * (j - 1), 1.887), (0.039, 0.065, 3.472), GILT, 0.009, "Reed", segs=1)
        for z in [0.17, 3.748]:
            b.box((-0.25, u, z), (0.386, 4.18, 0.277), STUCCO, 0.046, "Coping", segs=1)
        # Cherry pickets carry a floating blade sign.
        for j in range(6):
            q = (3.676 + j * 0.403) * s
            b.box((-0.281, q, 5.487), (0.341, 0.161, 3.133), GILT if j in (0, 5) else ROSE, name="Fluting")
    b.wall((0.122, 0, 5.451), (0.473, 12.648, 3.584), PLUM)
    b.box((-0.036, 0, 5.444), (0.341, 6.861, 3.324), RUBY, name="Upper panel")
    for q in (-1, 1):
        for j in range(3):
            w = 1.662 + j * 0.823
            b.box((-0.33, q * (1.523 + w / 2), 5.66 - j * 0.221), (0.221, w, 0.118), GILT, 0.026, "Wing")
    b.rod((-0.208, 0, 5.728), (-0.564, 0, 5.728), 1.439, GILT, "Medallion", 48)
    b.roundel("seagull", (-0.569, 0, 5.728), N, 1.414)
    # Projecting stepped marquee fascia and individual globe bulbs.
    for z, w, d, h, c in (
        (3.434, 8.881, 2.737, 0.163, GILT),
        (3.563, 8.734, 2.68, 0.129, BLOOD),
        (4.107, 8.627, 2.621, 1.012, MERLOT),
        (4.646, 8.771, 2.724, 0.103, GILT),
        (4.768, 8.918, 2.855, 0.172, RUBY),
    ):
        b.box((-d / 2 - 0.091, 0, z), (d, w, h), c, 0.044, "Marquee")
    b.box((-2.73, 0, 4.116), (0.137, 8.203, 0.768), "fce6b7", 0.056, "Letterboard")
    b.typeface("G U L L    C I N E M A", (-2.854, 0, 4.142), N, 7.326, 0.509, RUBY, 0.113, resolution=4)
    for s in (-1, 1):
        b.label_face("gull", (-1.611, 4.32 * s, 4.121), (0, s, 0), 2.117, 0.547, kind="Glow")
        for j in range(28):
            b.disc(
                (-2.831, (j - 13.5) * 0.304, 4.118 + 0.463 * s),
                0.052,
                0.072,
                BRIGHT if j % 4 else PINK,
                8,
                (0, 90, 0),
                "Bulb",
            )
        for i in [-1, 0, 1]:
            b.box((-1.49, s * (2.248 + i * 0.62), 3.33), (1.89, 0.131, 0.055), BRIGHT, name="Strip")
        for z in (6.81, 7.054):
            b.rod((-1.849, 3.59 * s, 4.791), (-0.146, 3.59 * s, z), 0.046, GILT, "Stay", 8)
    b.label_face("bill", (-0.098, 0, 3.926), N, 2.765, 0.699)
    b.lamp((-1.233, 0, 2.876), 123, 4.925)
    b.save(poses=[THEATRE], shadow=True)


def vestibule():
    b = Block("LobbyGull", "Eastside")
    b.wall((2.556, 0, -0.097), (5.136, 12.59, 0.209), FLOOR)
    b.wall((2.627, 0, 4.041), (4.899, 12.584, 0.219), STUCCO)
    for i in [-1, 1]:
        v = i * 6.182
        b.wall((2.663, v, 1.997), (5.441, 0.222, 4.008), ROSE)
        b.box((2.668, v - i * 0.121, 0.578), (5.15, 0.126, 1.155), EBONY, name="Wainscot")
        for z in [0.188, 0.993, 3.45, 3.622]:
            b.box((2.681, v - i * 0.211, z), (5.133, 0.092, 0.085), GILT, name="Bead")
        b.box((2.683, v - i * 0.152, 2.232), (4.43, 0.136, 1.748), MERLOT, 0.016, "Poster frame")
        b.label_face("bill", (2.67, v - i * 0.231, 2.25), (0, -i, 0), 4.273, 1.094)
        # Inlaid passage stripes lead round the light trap, clear of the tables.
        for j in [-1, 1]:
            b.box((2.649, i * 4.91 + j * 0.743, 0.013), (4.79, 0.099, 0.008), BLOOD, name="Stripe")
        for x in (1.683, 3.593):
            b.disc((x, 3.003 * i, 3.844), 0.303, 0.202, BRASS, 24, name="Button")
            b.disc((x, 3.003 * i, 3.723), 0.267, 0.061, BRIGHT, 24, name="Opal")
        b.box((5.192, 4.961 * i, 3.324), (0.432, 2.45, 1.286), BLOOD, name="Crosshead")
        b.label_face("wayfilm0", (4.962, 4.947 * i, 3.26), N, 1.643, 0.798, kind="Glow")
        b.label_face("wayfilm1", (5.417, 4.947 * i, 3.213), (1, 0, 0), 1.224, 0.621, kind="Glow")
        b.lamp((2.381, 3.127 * i, 2.914), 108, 4.339)
    for i in range(3):
        b.disc(
            (2.569, 0, 0.015 + i * 0.006),
            1.57 - i * 0.16,
            0.009,
            [RUBY, GILT, PLUM][i],
            64,
            name="Terrazzo medallion",
        )
    b.roundel("seagull", (2.569, 0, 0.037), (0, 0, 1), 1.196, sides=56)
    b.wall((5.243, 0, 3.547), (0.446, 7.721, 7.102), BLOOD)
    for i in range(3):
        y = (i - 1) * 2.433
        frame(b, "film" + str(i), (4.972, y, 1.866), N, 1.287)
        b.box((4.767, y, 3.448), (0.306, 1.502, 0.122), BRASS, 0.016, "Gallery light")
        b.box((4.707, y, 3.364), (0.069, 1.358, 0.047), LAMP, name="Strip")
    b.box((4.952, 0, 0.144), (0.232, 7.718, 0.274), EBONY, name="Skirting")
    b.lamp((3.447, 0, 2.522), 111, 4.231)
    b.save(poses=[THEATRE], shadow=True)


def salon():
    b = Block("Auditorium")
    b.wall((11.649, 0, -0.109), (13.09, 12.626, 0.232), NAVY)
    b.wall((11.513, 0, 6.974), (13.169, 12.609, 0.451), DUSK)
    b.wall((17.974, 0, 3.443), (0.344, 12.641, 7.127), DUSK)
    # Sweep the top remnant of the lobby up into the projection booth.
    b.box((2.593, 0, 5.58), (4.851, 12.569, 3.223), PLUM, name="Booth")
    b.box((5.373, 0, 5.462), (0.281, 12.478, 3.091), DUSK, name="Rear wall")
    b.box((5.548, 0, 4.779), (0.139, 2.669, 1.032), WALNUT, 0.028, "Projector")
    b.box((5.623, 0, 4.761), (0.042, 2.557, 0.852), INK, name="Darkened glass")
    for s in (-1, 1):
        b.box((5.656, s * 0.715, 4.771), (0.032, 0.064, 0.871), GILT, name="Sliding light")
        b.box((5.61, s * 2.634, 2.669), (0.249, 1.343, 4.461), NAVY, 0.124, "Pad")
    for x, r, c in [(5.67, 0.338, NIGHT), (5.792, 0.204, GILT), (5.872, 0.193, INK), (5.899, 0.128, BRIGHT)]:
        b.rod((5.499, 0, 4.792), (x, 0, 4.792), r, c, "Lens", 24)
    b.lamp((6.613, 0, 3.572), 92, 4.471, (1, 0.471, 0.34))
    # Film screen on a low timber stage.
    b.wall((16.316, 0, 0.293), (2.988, 11.556, 0.572), EBONY, 0.024)
    b.box((14.834, 0, 0.517), (0.075, 11.343, 0.039), BRASS, name="Lip")
    b.box((14.827, 0, 0.096), (0.061, 11.182, 0.048), NEON, name="Footlights")
    b.box((16.091, 0, 3.213), (0.266, 9.46, 4.973), INK, name="Proscenium")
    b.box((15.936, 0, 3.213), (0.083, 9.13, 4.712), NAVY, name="Matte")
    b.box((15.889, 0, 3.213), (0.031, 8.889, 4.491), BLOOD, name="Matte")
    for s in (-1, 1):
        y = s * 6.196
        b.wall((11.41, y, 3.576), (13.18, 0.229, 7.166), DUSK)
        b.box((11.519, s * 6.019, 1.007), (12.952, 0.177, 1.971), MERLOT, name="Wainscot")
        for h in (0.197, 1.851, 4.811, 6.285):
            b.box((11.581, 5.911 * s, h), (12.954, 0.138, 0.103), PATINA, name="Rail")
        for i in range(6):
            x = 5.91 + 1.776 * i
            b.box((x, s * 5.917, 3.266), (0.179, 0.332, 6.716), WALNUT, 0.036, "Fluted pilaster", segs=1)
            b.box((x, s * 5.743, 3.363), (0.036, 0.029, 5.99), GILT, name="Reed")
            for u in range(5):
                b.box(
                    (x + u * 0.302 + 0.288, 5.995 * s, 3.291),
                    (0.276, 0.263, 2.644),
                    CLARET,
                    0.123,
                    "Acoustic panels",
                    segs=2,
                )
            b.box((x, 5.744 * s, 2.969), (0.44, 0.194, 0.913), BRASS, 0.026, "Light", segs=1)
            for t in (-1, 0, 1):
                b.box(
                    (x + t * 0.124, 5.615 * s, 3.014),
                    (0.087, 0.092, 0.696 - 0.261 * abs(t)),
                    NEON,
                    0.029,
                    "Amber tube",
                    segs=1,
                )
        for j in range(14):
            x = 15.403 + 0.111 * cos(pi * j)
            b.disc(
                (x, s * (4.377 + j * 0.119), 3.517),
                0.153,
                5.923,
                RED if j % 2 else CLARET,
                10,
                name="Velvet fold",
                r2=0.179,
            )
        b.disc((15.504, s * 4.272, 3.524), 0.137, 5.933, GILT, 12, name="Braided edge")
        for i in range(8):
            b.box((6.302 + i * 1.099, s * 4.911, 0.018), (0.199, 0.036, 0.017), NEON, name="Aisle light")
        for y in (0.707, 4.327, 5.366):
            b.box((10.326, s * y, 0.017), (8.829, 0.047, 0.013), GILT, name="Runner")
        for x in (6.728, 11.182, 14.319):
            b.lamp((x, 4.566 * s, 2.619), 58, 3.659, (1, 0.417, 0.216))
    b.lamp((14.263, 0, 3.509), 214, 6.75, (0.385, 0.687, 1))
    for i in range(29):
        b.disc((15.602, (i - 14) * 0.309, 6.09), 0.29, 1.199, CLARET if i % 2 else VELVET, 12, name="Pelmet")
    for j in range(5):
        x = 6.971 + j * 1.827
        for y in (-3.173, 0, 3.173):
            b.box((x, y, 6.665), (1.468, 2.897, 0.206), NAVY, 0.089, "Ceiling panel", segs=1)
        b.box((x - 0.829, 0, 6.58), (0.054, 11.713, 0.101), GILT, name="Brass rib")
    b.save(poses=[THEATRE], shadow=True)


def seats():
    # One four-seat bank. Articulated profile and common arms allow a clear central aisle.
    b = Block("Stalls")
    b.barrier((-0.013, 0, 0.549), (0.689, 3.221, 1.101))
    for i in range(4):
        u = (i - 1.5) * 0.812
        b.box((-0.272, u, 0.72), (0.137, 0.723, 0.921), MERLOT, 0.061, "Seat back", rot=(0, -9, 0))
        b.box((-0.182, u, 0.779), (0.172, 0.686, 0.824), VELVET, 0.079, "Upholstery", rot=(0, -9, 0), segs=3)
        b.box((-0.156, u, 1.069), (0.177, 0.624, 0.218), RED, 0.068, "Head roll", rot=(0, -9, 0), segs=4)
        for side in (-1, 1):
            b.disc((-0.109, u + side * 0.142, 0.817), 0.026, 0.024, CLARET, 10, (0, 81, 0), "Button")
            b.disc((-0.096, u + side * 0.142, 0.815), 0.011, 0.011, GILT, 8, (0, 81, 0), "Tack")
            b.rod((-0.402, u + side * 0.078, 0.954), (-0.402, u + side * 0.149, 0.954), 0.0033, GILT, "Bead", 5)
        b.typeface(str(i + 1), (-0.412, u, 0.954), N, 0.018 if not i else 0.032, 0.042, BRASS, 0.008, resolution=2)
        b.box((0.09, u, 0.413), (0.499, 0.682, 0.189), RED, 0.078, "Seat", rot=(0, -6, 0), segs=3)
        b.box((0.098, u, 0.328), (0.531, 0.635, 0.088), WALNUT, 0.042, "Timber", rot=(0, -6, 0))
        b.box((-0.361, u, 0.948), (0.077, 0.392, 0.081), PATINA, 0.023, "Clasp", rot=(0, -9, 0), segs=1)
        b.box((-0.399, u, 0.953), (0.011, 0.353, 0.051), BLOOD, name="Number", rot=(0, -9, 0))
        b.box((0.01, u, 0.133), (0.419, 0.509, 0.274), DUSK, 0.066, "Shadow plinth")
    for i in range(5):
        u = (i - 2) * 0.812
        b.box((0, u, 0.031), (0.472, 0.124, 0.061), NIGHT, 0.017, "Shoe", segs=1)
        b.box((-0.012, u, 0.342), (0.218, 0.084, 0.666), WALNUT, 0.028, "Arm", segs=1)
        b.box((0.018, u, 0.662), (0.562, 0.11, 0.069), EBONY, 0.027, "Armrest")
        b.disc((0.211, u, 0.701), 0.046, 0.021, GILT, 12, name="Recess")
        b.disc((0.211, u, 0.713), 0.037, 0.01, INK, 12, name="Cup holder")
        b.rod((-0.173, u, 0.404), (0.246, u, 0.037), 0.029, PATINA, "Brace", 6)
    b.save(
        poses=[
            (THEATRE[0] + 7.22 + i * 1.357, THEATRE[1] + s * 2.519, THEATRE[2] + 0.008)
            for i in range(5)
            for s in (-1, 1)
        ]
    )


def projection():
    b = Block("Picture", "Paper")
    b.label_face("paper", (15.861, 0, 3.213), N, 8.712, 4.356, kind="Picture")
    b.save(poses=[THEATRE], ambient=False)
