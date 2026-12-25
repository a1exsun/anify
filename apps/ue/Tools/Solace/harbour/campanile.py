"""The Meridian Municipal Clock. Four independent dial planes, copper ogee and sheet seams."""

from math import pi, sin, cos, degrees, radians
from mathutils import Vector
from atelier import Block, finish, metal, glow, INK, WHITE
from tower import DOWN as Z, PEARL, JADE, STEEL, BRASS, LAMP, SABLE
from reception import PATINA
from street import CENTRE as Y
from viaduct import CORN, SAND, STONE, BAND, GREEN, IRON, LIME, MASON
import bpy
import lib

TOWER = (110.76, Y - 11.62, Z)
DIAL = 22.159
FACE = 4.414
RADIUS = 3.037
VERDIGRIS = finish("satin", "38857b", "Metal")
LANTERN = finish("satin", "54b69c", "Metal")
HONEY = finish("render", "efa767")
FAN = finish("vault", "bcccd3")
BLUE = finish("satin", "143a4a", "Metal")


def elevation(b, n):
    f = Vector(n)
    r = Vector((n[1], -n[0], 0))

    def p(u, z, d=0):
        return r * u + f * (FACE + d) + Vector((0, 0, z))

    def box(u, z, d, w, h, t, paint, name, rim=0):
        size = (t, w, h) if f.x else (w, t, h)
        b.box(p(u, z, d), size, paint, rim, name, segs=1)

    # Garden level masonry and a pair of deep round-headed windows.
    for sign in (-1, 1):
        u = 1.561 * sign
        box(u, 2.853, 0.016, 2.441, 4.341, 0.109, SAND, "Stone lintel")
        box(u, 2.926, 0.083, 2.128, 3.942, 0.059, BLUE, "Rebate")
        b.rod(p(u, 4.827, 0.003), p(u, 4.827, 0.088), 1.206, SAND, "Voussoir", 32)
        b.rod(p(u, 4.827, 0.088), p(u, 4.827, 0.112), 1.064, BLUE, "Fanlight", 32)
        b.rod(p(u, 4.827, 0.112), p(u, 4.827, 0.117), 0.952, FAN, "Glazing", 32)
        box(u, 2.925, 0.121, 1.924, 3.814, 0.025, FAN, "Glazing")
        for q in (-1, 1):
            box(u + 0.979 * q, 2.964, 0.152, 0.094, 3.915, 0.071, GREEN, "Casement")
            box(u + 0.336 * q, 2.964, 0.151, 0.043, 3.914, 0.055, IRON, "Mullion")
        for j in range(7):
            box(u, 1.014 + j * 0.635, 0.158, 2.011, 0.056, 0.065, IRON, "Bar")
        for j in range(1, 8):
            a = pi * j / 8
            b.rod(p(u, 4.827, 0.165), p(u + 0.966 * cos(a), 4.827 + 0.966 * sin(a), 0.165), 0.023, IRON, "Fan", 6)
        box(u, 0.967, 0.166, 2.371, 0.136, 0.396, CORN, "Sill", 0.017)
        box(u, 0.817, 0.079, 2.197, 0.138, 0.23, LIME, "Apron", 0.013)
    box(0, 6.766, 0.164, 3.382, 0.826, 0.214, IRON, "Commemoration", 0.026)
    b.label_face("date", p(0, 6.767, 0.276), f, 1.558, 0.747)
    for sign in (-1, 1):
        b.rod(p(1.235 * sign, 6.766, 0.229), p(1.235 * sign, 6.766, 0.291), 0.215, BRASS, "Rivet", 16)
        # Tall corner shafts and Doric capitals.
        u = 3.851 * sign
        box(u, 13.233, 0.097, 0.673, 24.822, 0.334, CORN, "Shaft")
        for v in (-0.2, 0, 0.2):
            box(u + v, 13.331, 0.268, 0.038, 24.511, 0.028, SAND, "Reed")
        for z, w, h, t, skin in (
            (0.373, 1.091, 0.689, 0.704, LIME),
            (0.779, 1.017, 0.136, 0.629, SAND),
            (1.013, 0.762, 0.316, 0.417, BAND),
            (17.734, 0.779, 0.17, 0.531, BRASS),
            (25.116, 0.826, 0.23, 0.466, LIME),
            (25.432, 1.033, 0.412, 0.547, SAND),
            (25.704, 1.235, 0.193, 0.621, PEARL),
        ):
            box(u, z, 0.064, w, h, t, skin, "Capital")
    # Acoustic louvres above the spring course.
    for j in range(4):
        u = (j - 1.5) * 1.53
        box(u, 12.51, 0.016, 1.387, 7.276, 0.088, BAND, "Tall surround")
        box(u, 12.51, 0.081, 1.192, 7.011, 0.081, INK, "Shadow")
        box(u, 12.498, 0.132, 0.999, 6.761, 0.036, FAN, "Skylight")
        for k in range(13):
            box(u, 9.135 + k * 0.559, 0.171, 1.105, 0.064, 0.102, GREEN, "Louvre")
        box(u, 12.544, 0.165, 0.06, 6.757, 0.077, IRON, "Split")
        box(u, 16.059, 0.131, 1.341, 0.254, 0.313, SAND, "Capstone")
    # Cast bronze dial and pale enamel, recessed a little behind its rings.
    for depth, radius, skin in (
        (0.061, 3.464, CORN),
        (0.158, 3.297, GREEN),
        (0.225, 3.176, BRASS),
        (0.264, 3.084, BLUE),
    ):
        b.rod(p(0, DIAL, depth - 0.115), p(0, DIAL, depth), radius, skin, "Clock rim", 64)
    b.roundel("clock", p(0, DIAL, 0.276), f, RADIUS, sides=80)
    for s in (-1, 1):
        for k in (-1, 1):
            u, z = s * 2.941, DIAL + 2.862 * k
            b.rod(p(u, z), p(u, z, 0.118), 0.333, SAND, "Roundel", 16)
            b.rod(p(u, z, 0.114), p(u, z, 0.167), 0.227, BRASS, "Star", 8)


def crown(b):
    # The dome flares into a copper skirt around the square cornice.
    profile = [
        (4.214, 26.422),
        (4.323, 26.679),
        (4.116, 26.971),
        (3.787, 27.741),
        (3.526, 28.463),
        (3.044, 29.161),
        (2.443, 29.891),
        (1.467, 30.486),
        (0.916, 30.771),
        (0.696, 31.221),
    ]
    for j in range(16):
        a = j * pi / 8

        def pt(k, t):
            radius, z = profile[k]
            return radius * cos(a + t * pi / 8), radius * sin(a + t * pi / 8), z

        b.dress(
            lib.surface(lambda u, v: pt(round(v * (len(profile) - 1)), u), 3, len(profile) - 1, "Blank", True),
            finish("tiles", WHITE, "Metal"),
            "Copper panel",
            True,
        )
        b.tube([pt(k, 0) for k in range(len(profile))], 0.048, VERDIGRIS, "Seam", 7)
    b.spin(
        (0, 0, 0),
        [
            (0, 30.982),
            (0.788, 30.982),
            (0.764, 31.325),
            (0.842, 31.446),
            (0.772, 31.499),
            (0.76, 31.693),
            (0, 31.693),
        ],
        BRASS,
        "Collar",
        24,
    )
    b.disc((0, 0, 32.137), 0.498, 1.053, LAMP, 12, name="Glass")
    for i in range(8):
        t = i * pi / 4
        b.disc((0.519 * cos(t), 0.519 * sin(t), 32.137), 0.051, 1.095, BLUE, 8, name="Ironwork")
    b.spin(
        (0, 0, 32.612),
        [(0, 0), (0.869, 0), (0.882, 0.108), (0.63, 0.21), (0.423, 0.431), (0.12, 0.684), (0, 0.817)],
        VERDIGRIS,
        "Cap",
    )
    b.disc((0, 0, 33.981), 0.062, 1.553, BLUE, 12, name="Spire")
    b.ball((0, 0, 33.47), 0.266, BRASS, "Orb")
    b.ball((0, 0, 34.766), 0.139, BRASS, "Tip")
    b.shape(
        [
            (-0.057, v, z)
            for v, z in ((0, 34.633), (-1.807, 34.488), (-1.342, 34.237), (-1.917, 33.971), (0, 33.852))
        ],
        (0.114, 0, 0),
        finish("cloth", "d43327"),
        "Pennant",
    )


def clock():
    b = Block("Campanile", "Rail")
    b.wall((0, 0, 13.111), (2 * FACE, 2 * FACE, 26.298), HONEY, name="Masonry")
    for n in ((-1, 0, 0), (1, 0, 0), (0, -1, 0), (0, 1, 0)):
        elevation(b, n)
    for z, w, h, m in (
        (0.198, 9.568, 0.424, LIME),
        (0.479, 9.346, 0.151, CORN),
        (7.472, 9.404, 0.356, SAND),
        (7.783, 9.611, 0.283, CORN),
        (8.111, 9.237, 0.39, BAND),
        (16.883, 9.305, 0.391, LIME),
        (17.17, 9.672, 0.156, SAND),
        (17.453, 9.233, 0.46, PEARL),
        (18.477, 9.375, 0.198, CORN),
        (25.944, 9.468, 0.297, SAND),
        (26.273, 9.788, 0.377, VERDIGRIS),
        (26.509, 10.042, 0.128, GREEN),
        (26.615, 9.42, 0.185, BRASS),
    ):
        b.box((0, 0, z), (w, w, h), m, 0.026, "Course", segs=1)
    for s in (-1, 1):
        for t in (-1, 1):
            p = (s * 4.004, t * 4.004, 26.671)
            b.disc(p, 0.354, 0.282, GREEN, 16, name="Socket")
            b.ball((p[0], p[1], 27.062), 0.331, BRASS, "Ball", 14)
    crown(b)
    b.save(poses=[TOWER])


def hand(hour):
    from minute import regulator

    length = 1.702 if hour else 2.447
    width = 0.104 if hour else 0.079
    back = -0.449 if hour else -0.71
    x = -0.061 if hour else -0.161
    b = Block("ShortHand" if hour else "LongHand")
    # The axis is local X, the neutral position points to 12 o'clock.
    tip = [
        (0, back),
        (0.129, back * 0.851),
        (width * 0.62, 0),
        (width, 0.441 * length),
        (width * 1.53, 0.689 * length),
        (0, length),
    ]
    b.shape([(x, u, z) for u, z in tip + [(-u, z) for u, z in tip[-2:0:-1]]], (-0.054, 0, 0), INK, "Pointer")
    b.rod((x, 0, 0), (x - 0.067, 0, 0), 0.237 if hour else 0.184, BLUE, "Pivot", 24)
    if not hour:
        b.rod((x - 0.062, 0, 0), (x - 0.138, 0, 0), 0.116, BRASS, "Pin", 16)
    b.rod((x - 0.076, 0, 0.692 * length), (x - 0.052, 0, 0.692 * length), 0.061, BRASS, "Dot", 16)
    b.rod((x - 0.035, 0, 0.297), (x - 0.035, 0, 0.537 * length), 0.028, BRASS, "Inlay", 6)
    # Set 10:08 in the editable scene as well as at the start of a visit.
    lib.move(list(bpy.context.scene.objects), rot=(56 if hour else -48, 0, 0))
    ax, ay, az = TOWER
    b.save(
        poses=[
            (ax - (FACE + 0.276) * cos(t * pi / 2), ay - (FACE + 0.276) * sin(t * pi / 2), az + DIAL, t * 90, 1)
            for t in range(4)
        ]
        + [regulator()],
        ambient=False,
    )


def hands():
    hand(True)
    hand(False)
