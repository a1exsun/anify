"""Clock Station booking office, its wooden counter, brass wickets and the timetable."""

from math import pi, cos, sin
from random import Random

import lib
from atelier import tabletop, Block, metal, finish, glow, WHITE, INK, CREAM
from tower import PEARL, JADE, PAPER, BRASS, STEEL, LAMP, OCHRE, SABLE
from terminus import BASE, CHINA, SEA, BLUE, PANE, GREEN, IRON, SAND, CORN, LIME, BAND, PORTALS, LOFT, MASON
from reception import WALNUT, PATINA, EBONY, service, pen
from lookout import Y as VIEW, TEAL, WOOD
from street import CENTRE

COUNTER = (BASE[0] + 12.941, BASE[1] - 4.249, BASE[2])
OAK = finish("oak", "9e5731")
WOODWORK = finish("oak", "245356")
CEDAR = finish("oak", "e5995c")
HONEY = finish("satin", "eeb569", "Metal")
CATALOGUE = ["d97b4a", "80959b", "452f33", "cfa351", "b5c693", "e8ccac", "cc5960", "486263"]


def cabinet(b, x, y):
    b.box((x, y, 1.33), (1.815, 0.358, 2.61), EBONY, 0.018, "Ticket drawers")
    for j in range(7):
        z = 0.433 + j * 0.303
        for k in (-1, 0, 1):
            u = x + 0.569 * k
            b.box(
                (u, y + 0.184, z), (0.553, 0.061, 0.273), WALNUT if (j + k) % 3 else OAK, 0.012, "Card file", segs=1
            )
            b.box((u, y + 0.222, z + 0.027), (0.201, 0.015, 0.081), PATINA, name="Index")
            b.box((u, y + 0.235, z + 0.027), (0.157, 0.014, 0.056), PAPER, name="Label")
            b.box((u, y + 0.246, z - 0.046), (0.167, 0.075, 0.032), BRASS, name="Pull")
    b.box((x, y, 2.674), (1.892, 0.434, 0.077), WALNUT, 0.016, "Top")
    rng = Random(int((x + 3) * 100))
    for j in range(8):
        u = x + j * 0.079 - 0.724
        h = rng.uniform(0.194, 0.261)
        b.box((u, y, 2.711 + h / 2), (0.066, 0.194, h), rng.choice(CATALOGUE), name="Ledger")
        b.box((u, y + 0.098, 2.76), (0.057, 0.004, 0.012), BRASS, name="Band")


def till(b, x, i):
    # Rolling feed, hopper and one loose ticket face the public side.
    b.box((x, -0.277, 1.112), (0.291, 0.364, 0.159), TEAL, 0.021, "Printer")
    b.box((x, -0.281, 1.236), (0.258, 0.235, 0.254), GREEN, 0.048, "Stamping machine")
    b.box((x, -0.156, 1.152), (0.222, 0.042, 0.046), INK, 0.011, "Slot")
    b.box((x, -0.121, 1.131), (0.225, 0.079, 0.013), STEEL, name="Lip")
    b.disc((x, -0.283, 1.357), 0.066, 0.196, PAPER, 16, (0, 90, 0), "Roll")
    b.rod((x + 0.138, -0.313, 1.135), (x + 0.138, -0.276, 1.408), 0.016, BRASS, "Lever", 8)
    b.ball((x + 0.138, -0.276, 1.423), 0.034, WALNUT, "Knob", 10)
    b.box((x - 0.344, 0.139, 1.042), (0.265, 0.161, 0.018), PAPER, 0.005, "Day passes", rot=(0, 0, 5))
    b.label_face("ticket", (x - 0.344, 0.139, 1.052), (0, 0, 1), 0.257, 0.13, rotate=95)
    for n in range(4):
        b.disc((x - 0.151, 0.151, 1.039 + n * 0.008), 0.021, 0.008, BRASS if n < 2 else STEEL, 12, name="Change")
    if i == 1:
        service(b, x + 0.276, 0.103, 1.033)
    else:
        pen(b, x + 0.316, 0.148, 1.033)


def wicket(b, x, i):
    for s in (-1, 1):
        # Vertical reeds and a low open tray below a fan grille.
        u = x + s * 0.774
        b.box((u, -0.039, 1.84), (0.177, 0.173, 1.572), OAK, 0.017, "Pilaster")
        for z in (1.127, 2.507):
            b.box((u, -0.038, z), (0.217, 0.213, 0.111), WALNUT, 0.012, "Ovolo")
        b.box((u, 0.051, 1.81), (0.039, 0.021, 1.233), HONEY, name="Reed")
        b.box((x + s * 0.581, 0.016, 1.806), (0.148, 0.042, 1.509), WOODWORK, 0.007, "Stop")
    b.box((x, 0, 2.207), (1.196, 0.043, 0.733), PANE, name="Glass")
    b.box((x, 0, 1.562), (1.079, 0.036, 0.576), PANE, name="Glass")
    for j in range(-5, 6):
        delta = 0.086 * j
        lower = 1.279 if abs(j) > 2 else 1.352 + 0.16 * cos(delta * pi / 0.5)
        b.rod((x + delta, 0.042, lower), (x + delta, 0.042, 1.872), 0.011, BRASS, "Bar", 6)
    contour = [(x + 0.254 * cos(a * pi / 20), 0.045, 1.28 + 0.235 * sin(a * pi / 20)) for a in range(21)]
    b.tube(contour, 0.017, HONEY, "Speaker grille", 8)
    for s in (-1, 1):
        b.rod((x + 0.25 * s, 0.045, 1.288), (x + 0.531 * s, 0.045, 1.288), 0.016, BRASS, "Rail")
    for z in (1.843, 2.478):
        b.box((x, 0.037, z), (1.191, 0.081, 0.066), WALNUT, 0.009, "Transom")
    for j in range(11):
        t = j * pi / 10
        b.rod((x, 0.049, 1.867), (x + 0.507 * cos(t), 0.049, 1.867 + 0.561 * sin(t)), 0.015, HONEY, "Fan", 6)
    b.rod((x, 0.047, 1.956), (x, 0.104, 1.956), 0.144, TEAL, "Ornament", 20)
    b.rod((x, 0.104, 1.956), (x, 0.111, 1.956), 0.099, BRASS, "Cap", 20)
    # Window number, cream tile inlay and lift-up writing ledge.
    b.rod((x, 0.011, 2.974), (x, 0.137, 2.974), 0.34, HONEY, "Number", 24)
    b.rod((x, 0.134, 2.974), (x, 0.149, 2.974), 0.302, TEAL, "Enamel", 24)
    b.typeface(
        str(i + 1), (x, 0.169, 2.972), (0, 1, 0), 0.128 if i == 0 else 0.183, 0.343, CREAM, 0.034, resolution=3
    )
    b.box((x, 0.092, 0.507), (1.754, 0.134, 0.809), OAK, 0.022, "Recess")
    b.box((x, 0.164, 0.527), (1.586, 0.029, 0.696), EBONY, 0.009, "Beading")
    b.box((x, 0.183, 0.527), (1.529, 0.028, 0.641), WOODWORK, 0.009, "Infilling")
    b.label_face(["way9", "way1", "way10"][i], (x, 0.204, 0.523), (0, 1, 0), 0.965, 0.482)
    for s in (-1, 1):
        b.rod((x + 0.636 * s, 0.194, 0.5), (x + 0.636 * s, 0.228, 0.5), 0.055, HONEY, "Stud", 10)
    till(b, x, i)


def booth():
    b = Block("Booking", "Express")
    b.wall((0, -0.863, 0.479), (6.295, 2.033, 0.953), WOODWORK)
    b.barrier((0, -0.95, 2.441), (6.288, 2.184, 2.922))
    b.box((0, -1.883, 2.131), (6.298, 0.084, 2.731), CHINA, name="Back")
    for s in (-1, 1):
        b.box((3.062 * s, -0.906, 2.154), (0.157, 2.021, 2.524), WOODWORK, 0.016, "Cheek")
        b.box((3.139 * s, -0.906, 2.017), (0.056, 1.731, 2.006), WALNUT, 0.019, "Frame")
        b.label_face("route", (3.174 * s, -0.906, 2.087), (s, 0, 0), 1.633, 1.633)
        for j in range(2):
            b.box((s * (2.905 - 0.235 * j), 0.004, 1.722), (0.207, 0.237, 3.218), WALNUT, 0.014, "Endpost")
    for z, w, u, d, h, skin in [
        (0.091, 6.476, -0.868, 2.263, 0.182, WALNUT),
        (0.251, 6.418, 0.158, 0.099, 0.053, HONEY),
        (0.961, 6.481, -0.66, 1.876, 0.073, WALNUT),
        (1.013, 6.517, -0.658, 1.914, 0.04, PEARL),
        (2.617, 6.411, 0.016, 0.431, 0.203, OAK),
        (2.972, 6.386, 0, 0.171, 0.692, WOODWORK),
        (3.346, 6.492, -0.796, 2.262, 0.185, WALNUT),
        (3.491, 6.686, -0.801, 2.312, 0.142, HONEY),
        (3.598, 6.779, -0.795, 2.433, 0.091, JADE),
    ]:
        if skin == PEARL:
            pins = []
            for x in (-1.817, 0, 1.817):
                pins.extend(
                    [
                        (
                            x + 0.276 if x == 0 else x + 0.316,
                            0.103 if x == 0 else 0.148,
                            0.081 if x == 0 else 0.056,
                        ),
                        (x, -0.277, 0.171),
                        (x - 0.344, 0.139, 0.09),
                        (x - 0.151, 0.151, 0.021),
                    ]
                )
            b.dress(tabletop(lib.box((0, u, z), (w, d, h), "Blank", 0.015, 1), 0.098, pins), skin, "Countertop")
        else:
            b.box((0, u, z), (w, d, h), skin, 0.015, "Cornice", segs=1)
    for i in range(3):
        x = (i - 1) * 1.817
        cabinet(b, x, -1.637)
        wicket(b, x, i)
        for s in (-1, 1):
            b.box((x + s * 0.619, 0.143, 2.982), (0.259, 0.021, 0.259), HONEY, name="Diamond", rot=(0, 45, 0))
        b.disc((x, -0.699, 3.227), 0.277, 0.082, LAMP, 16, name="Downlight")
        b.lamp((x, -0.379, 2.823), 116, 2.198)
    b.box((0, -0.81, 3.829), (5.566, 0.37, 0.687), TEAL, 0.047, "Fascia")
    b.typeface("T I C K E T S", (0, -0.596, 3.844), (0, 1, 0), 4.061, 0.452, BRASS, 0.088, resolution=4)
    b.save(poses=[COUNTER], shadow=True)


def seats():
    b = Block("Waiting")
    # Steam-bent double-curvature slats, bronze supports and brass mounting shoes.
    for j in range(12):
        a = pi * 0.5 * j / 11
        if j < 6:
            y = -0.216 + 0.081 * j
            z = 0.457 - 0.043 * sin(pi * j / 5)
            tilt = -11 * cos(pi * j / 5)
        else:
            a = (j - 6) / 5
            y = 0.233 + 0.049 * a + 0.059 * a**2
            z = 0.524 + 0.081 * (j - 6)
            tilt = 83 - 16 * a
        b.box((0, y, z), (3.364, 0.075, 0.029), OAK if j % 3 else CEDAR, 0.006, "Slat", rot=(tilt, 0, 0), segs=1)
    for q in [-1.513, -0.503, 0.503, 1.513]:
        b.barrier((q, 0.02, 0.439), (0.994, 0.62, 0.868))
        for sign in [-1, 1]:
            b.box((q, 0.199 * sign, 0.026), (0.115, 0.165, 0.051), IRON, 0.009, "Shoe")
            b.rod((q, 0.211 * sign, 0.039), (q, 0.118 * sign, 0.378), 0.044, TEAL, "Leg", 8)
            b.disc((q, 0.199 * sign, 0.081), 0.058, 0.033, BRASS, 10, name="Band")
        b.box((q, -0.014, 0.374), (0.077, 0.413, 0.065), GREEN, 0.012, "Cross bar")
        seat = [
            (q, y, z)
            for y, z in (
                (-0.247, 0.457),
                (-0.172, 0.404),
                (-0.016, 0.382),
                (0.145, 0.401),
                (0.224, 0.475),
                (0.269, 0.568),
                (0.314, 0.851),
                (0.36, 0.938),
            )
        ]
        b.tube(seat, 0.038, TEAL, "Scroll", 8)
        arm = [
            (q, y, z)
            for y, z in (
                (-0.147, 0.431),
                (-0.187, 0.505),
                (-0.188, 0.61),
                (-0.131, 0.669),
                (0.119, 0.66),
                (0.263, 0.601),
            )
        ]
        b.tube(arm, 0.022, PATINA, "Arm", 8)
        b.box((q, -0.007, 0.678), (0.083, 0.326, 0.06), WALNUT, 0.021, "Arm rest")
        b.ball((q, 0.358, 0.94), 0.052, BRASS, "Ball", 8, 5)
    b.save(poses=[(BASE[0] + x, BASE[1] + v, BASE[2]) for x in [6.96, 11.6, 16.24, 20.88] for v in [4.31, 17.643]])


def cases():
    from porter import case, FLAX, HULL, PLUM

    b = Block("LeftLuggage", "Express")
    for x, y, z, w, d, h, skin in [
        (-0.474, 0, 0.006, 0.749, 0.447, 0.317, HULL),
        (-0.531, 0, 0.334, 0.504, 0.364, 0.27, FLAX),
        (0.56, -0.014, 0.006, 0.632, 0.42, 0.33, PLUM),
    ]:
        case(b, (x, y, z), w, d, h, skin)
    # String tied parcel stamped with a day ticket.
    b.box((0.516, -0.043, 0.468), (0.451, 0.271, 0.249), "d4985e", 0.015, "Parcel")
    for d, c in [(0.067, -0.117), (0.004, 0.084)]:
        b.box((0.517 + c, -0.043, 0.469), (0.012, 0.277, 0.255), CREAM, name="Cord")
    b.box((0.516, -0.091, 0.468), (0.457, 0.012, 0.255), CREAM, name="Twine")
    b.label_face("ticket", (0.503, -0.023, 0.596), (0, 0, 1), 0.143, 0.072, rotate=-99)
    for x in (-0.465, 0.541):
        b.barrier((x, 0, 0.292), (0.797, 0.527, 0.623))
    b.save(
        poses=[
            (BASE[0] + x, BASE[1] + y, BASE[2], tilt, 1)
            for x, y, tilt in [(11.541, 3.53, -7), (20.687, 16.852, 12)]
        ]
    )


def timetable():
    b = Block("Arrivals", "Express")

    def hang(x, v, z, w, h, key, ceiling):
        b.box((x, v, z), (0.173, w, h), TEAL, 0.04, "Indicator")
        for s in [-1, 1]:
            for u in [-1, 1]:
                b.box((x + 0.094 * u, v + s * (w * 0.5 - 0.043), z), (0.036, 0.041, h - 0.019), HONEY, name="Bead")
            b.box((x, v, z + s * (h * 0.5 - 0.048)), (0.21, w - 0.061, 0.045), HONEY, name="Edge")
            b.label_face(key, (x + s * 0.089, v, z), (s, 0, 0), w - 0.151, h - 0.152, kind="Glow")
            y = v + s * 0.359 * w
            neck = z + h * 0.5
            b.rod((x, y, neck - 0.021), (x, y, ceiling), 0.039, IRON, "Hanger")
            b.disc((x, y, neck + 0.034), 0.088, 0.119, HONEY, 12, name="Socket")
            b.disc((x, y, ceiling - 0.149), 0.167, 0.088, GREEN, 12, name="Plate")
        b.box((x, v, z - h / 2 - 0.018), (0.072, w * 0.761, 0.039), LAMP, name="Light")

    hang(4.64, -0.42, 4.593, 5.62, 2.892, "board", 11.27)
    hang(23.2, -0.42, 4.593, 5.62, 2.892, "board", 11.27)
    hang(23.2, VIEW, 4.531, 3.72, 1.964, "way3", 11.28)
    # Enamel wall charts and frame lights mounted flush to the sandstone inset.
    for y, q in [(-6.411, 1), (18.182, -1)]:
        for x in (6.96, 20.88):
            b.box((x, y, 1.68), (2.061, 0.217, 2.086), WALNUT, 0.026, "Chart frame")
            b.box((x, y + q * 0.107, 1.68), (1.971, 0.056, 1.972), BRASS, 0.021, "Key")
            b.label_face("route", (x, y + q * 0.138, 1.68), (0, q, 0), 1.892, 1.892)
            b.box((x, y + 0.164 * q, 2.807), (2.212, 0.364, 0.094), GREEN, 0.019, "Lamp")
            b.box((x, y + 0.291 * q, 2.752), (1.916, 0.043, 0.029), LAMP, name="Strip")
            b.barrier((x, y + 0.011 * q, 1.34), (2.119, 0.312, 2.68))
    # Type on the column facing the central concourse.
    for i, key in [(1, "way0"), (2, "way9"), (3, "way1"), (4, "way10"), (5, "way3")]:
        x = i * 4.64
        for q in [-1, 1]:
            y = 5.88 + q * 0.417
            b.box((x, y, 2.89), (1.383, 0.134, 0.761), BRASS, 0.036, "Plate")
            b.label_face(key, (x, y + 0.072 * q, 2.89), (0, q, 0), 1.337, 0.677)
    for x in (6.96, 19.87):
        b.lamp((x, 0.188, 5.122), 391, 8.47, (1, 0.902, 0.746))
    for x, z in [(6.77, 8.123), (15.492, 5.324), (23.437, 4.886)]:
        b.lamp((x, VIEW, z), 235, 6.118, (1, 0.875, 0.657))
    b.save(poses=[BASE])


def globes():
    b = Block("Pendulum")
    # Hanging opaline lights, referenced to the tie beams clear of the stair headroom.
    b.disc((0, 0, 9.178), 0.046, 3.911, IRON, 10, name="Pendant")
    for h, r, skin in [(7.301, 0.171, BRASS), (7.486, 0.128, GREEN), (10.711, 0.261, TEAL), (10.886, 0.303, HONEY)]:
        b.disc((0, 0, h), r, 0.172, skin, 12, name="Knuckle")
    b.spin(
        (0, 0, 7.18),
        [
            (0, 0.13),
            (0.199, 0.112),
            (0.373, 0.004),
            (0.535, -0.071),
            (0.619, -0.117),
            (0.626, -0.159),
            (0.543, -0.162),
            (0, -0.051),
        ],
        GREEN,
        "Hood",
        24,
    )
    b.disc((0, 0, 7.017), 0.619, 0.073, BRASS, 24, name="Lip")
    b.ball((0, 0, 7.038), (0.467, 0.467, 0.322), LAMP, "Milk glass", 20, 10)
    b.save(
        poses=[
            (BASE[0] + i * 4.64, BASE[1] + v, BASE[2])
            for i, vs in [(2, [-0.42, 8.568, 15.791]), (3, [-0.42, 8.568, 15.791]), (4, [-0.42, VIEW])]
            for v in vs
        ]
        + [(BASE[0] + 4.64 * j, BASE[1] + VIEW, BASE[2] + 3.584, 0, 0.68) for j in (2, 3)]
    )
