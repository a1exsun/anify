"""Twin-ended harbour launch. Two more sliding rail leaves protect each landing."""

from math import cos, sin, pi
from atelier import Block, finish, metal, glow
from tower import DOWN as Z, BRASS, STEEL, LAMP
from terminus import PANE
from cove import SAIL, NAVY, TURQUOISE

IVORY = finish("satin", "fff1cb", "Metal")
SEA = finish("satin", "247e84", "Metal")
HULL = finish("satin", "193f54", "Metal")
KEEL = "a83929"
GUARD = "272d3b"
BILGE = "132431"
MINT = "8bd6c0"
SLIP = finish("oak", "ba7f51")
WOOD = finish("oak", "7c482d")
CEDAR = finish("oak", "bc6d3e")
CYAN = glow("42ddd6")
RUBY = glow("ea4a27")
WHITE = "fff3d5"
FLAG = finish("cloth", "ce3621")
RUN = 74.0
PORT = -37.11
ISLE = PORT - RUN
HEIGHT = Z - 0.696


def hull(b):
    # Sections shrink down to the garboards. The outer red boot stripe intersects the sea.
    def cut(l, w):
        return [
            (l, w * 0.67),
            (l - 0.29, w * 0.9),
            (l - 1.14, w),
            (-l + 1.14, w),
            (-l + 0.29, w * 0.9),
            (-l, w * 0.67),
            (-l, -w * 0.67),
            (-l + 0.29, -w * 0.9),
            (-l + 1.14, -w),
            (l - 1.14, -w),
            (l - 0.29, -w * 0.9),
            (l, -w * 0.67),
        ]

    def ring(l, w, z):
        return [(x, y, z) for x, y in cut(l, w)]

    last = ring(3.96, 1.29, -1.874)
    for l, w, z, c in [
        (4.67, 1.992, -1.077, KEEL),
        (4.726, 2.014, -0.981, SAIL),
        (4.995, 2.212, -0.296, HULL),
        (5.013, 2.225, -0.199, SEA),
        (5.049, 2.234, -0.091, GUARD),
        (5.061, 2.211, -0.047, IVORY),
    ]:
        now = ring(l, w, z)
        b.mesh(last + now, [(j, (j + 1) % 12, (j + 1) % 12 + 12, j + 12) for j in range(12)], c, "Sheer", True)
        last = now
    b.shape(last, (0, 0, 0.048), SLIP, "Teak deck")
    for j in range(19):
        b.box((0, (j - 9) * 0.199, 0.002), (9.116, 0.007, 0.004), WOOD, name="Caulking")
    for s in (-1, 1):
        for x in (-3.421, 3.421):
            b.disc((x, s * 2.248, -0.667), 0.168, 0.846, GUARD, 10, name="Fender")
            for z in (-0.445, -0.917):
                b.disc((x, s * 2.248, z), 0.177, 0.055, SAIL, 10, name="Reflector")
        for k in range(5):
            x = (k - 2) * 1.337
            b.disc((x, s * 2.117, -0.69), 0.231, 0.191, BRASS, 20, (90, 0, 0), "Portlight")
            b.disc((x, s * 2.206, -0.69), 0.186, 0.027, BILGE, 20, (90, 0, 0), "Glass")
        for j in (-1, 1):
            # Fill the clipped deck corners outside the 1.82 m passenger way.
            b.box((4.919 * s, 1.476 * j, 0.495), (0.212, 1.116, 0.984), IVORY, 0.033, "Apron")
            b.box((4.919 * s, 1.476 * j, 1.028), (0.239, 1.147, 0.097), WOOD, 0.026, "Rail")
            b.box((4.926 * s, 1.974 * j, 1.216), (0.192, 0.198, 2.491), SEA, 0.017, "Stanchion")
            b.box((4.926 * s, 0.932 * j, 1.236), (0.196, 0.113, 2.431), HULL, 0.017, "Frame")
            b.rod((4.942 * s, 0.932 * j, 1.871), (4.942 * s, 1.485 * j, 2.46), 0.029, BRASS, "Knee")
            b.box((4.943 * s, 1.419 * j, 1.759), (0.033, 1.018, 1.347), PANE, name="Windshield")
            b.disc((4.579 * s, 1.443 * j, 0.102), 0.069, 0.205, HULL, 10, name="Cleat")
            b.rod((4.439 * s, 1.443 * j, 0.183), (4.725 * s, 1.443 * j, 0.183), 0.038, HULL, "Cleat", 7)
        b.box((4.917 * s, 0, 2.367), (0.18, 4.026, 0.163), SEA, 0.018, "Guide")
        b.box((4.943 * s, 0, 2.153), (0.116, 1.76, 0.259), IVORY, 0.017, "Plate")
        b.label_face("swift", (5.006 * s, 0, 2.15), (s, 0, 0), 0.664, 0.249)
        b.label_face("gap", (4.878 * s, 0, 2.148), (-s, 0, 0), 1.031, 0.257)
        b.box((4.833 * s, 0, 0.007), (0.134, 1.803, 0.011), "e9b450", name="Edge")


def cabin(b):
    for s in (-1, 1):
        y = s * 2.018
        b.box((0, y, 0.421), (9.865, 0.136, 0.847), IVORY, 0.023, "Bulwark")
        b.box((0, y, 0.774), (9.826, 0.169, 0.143), SEA, 0.017, "Stripe")
        b.box((0, y, 0.916), (9.847, 0.209, 0.085), WOOD, 0.019, "Rail")
        for j in range(5):
            x = (j - 2) * 1.61
            b.box((x, y, 1.715), (0.105, 0.158, 1.541), HULL, 0.014, "Window")
            b.box((x, y, 2.316), (0.164, 0.192, 0.227), IVORY, 0.022, "Capital")
        for j in (-1, 1):
            x = j * 4.087
            b.box((x, y, 1.687), (1.607, 0.041, 1.503), PANE, name="Windbreak")
            b.box((x, y, 0.427), (1.348, 0.152, 0.442), SEA, 0.042, "Fleet")
            b.label_face("hull", (x, y + 0.08 * s, 0.42), (0, s, 0), 0.779, 0.389)
        b.rod((-4.881, y, 1.088), (4.881, y, 1.088), 0.027, BRASS, "Handrail", 8)
        b.box((0, y, 2.295), (9.871, 0.163, 0.278), SEA, 0.021, "Eaves")
        b.box((0, y, 0.418), (3.286, 0.193, 0.694), HULL, 0.035, "Nameboard")
        b.label_face("swift", (0, s * 2.119, 0.418), (0, s, 0), 1.566, 0.588)
        for t in (-1, 1):
            b.roundel("egret", (1.207 * t, s * 2.119, 0.418), (0, s, 0), 0.27)
        b.box((0, s * 1.656, 0.196), (5.099, 0.532, 0.388), HULL, 0.046, "Chest")
        for j in range(4):
            b.box((0, s * (1.442 + j * 0.146), 0.416), (5.135, 0.129, 0.072), CEDAR, 0.019, "Bench")
        for j in range(4):
            b.box((0, s * (1.837 + j * 0.018), 0.551 + j * 0.152), (5.162, 0.057, 0.123), SLIP, 0.014, "Backrest")
        for j in (-1, 0, 1):
            b.box((j * 2.457, s * 1.804, 0.67), (0.051, 0.162, 0.492), HULL, name="Bracket")
        for x in (-2.558, 0, 2.558):
            b.rod((x, y, 1.943), (x, s * 1.318, 2.474), 0.031, BRASS, "Brace")
        for i in range(12):
            x = (i - 5.5) * 0.825
            b.box((x, s * 1.1, 2.447), (0.811, 2.173, 0.101), IVORY, 0.013, "Headlining", segs=1)
    b.box((0, 0, 2.573), (10.186, 4.554, 0.204), SEA, 0.077, "Canopy")
    b.box((0, 0, 2.723), (9.939, 4.443, 0.144), IVORY, 0.071, "Crown")
    for x in (-3.112, 0, 3.112):
        b.box((x, 0, 2.383), (1.138, 0.413, 0.088), BRASS, 0.036, "Frame")
        b.box((x, 0, 2.344), (1.037, 0.34, 0.069), LAMP, 0.024, "Light")
    b.box((0, 0, 3.186), (2.429, 2.481, 0.936), IVORY, 0.17, "Pilot house")
    b.box((0, 0, 3.863), (2.351, 2.424, 0.672), BILGE, 0.12, "Pilot windows")
    for t in (-1, 1):
        for j in range(5):
            x = (j - 2) * 0.536
            b.box((x, 1.197 * t, 3.88), (0.048, 0.064, 0.648), IVORY, name="Post")
            b.box((1.169 * t, x, 3.88), (0.067, 0.051, 0.658), IVORY, name="Post")
        b.ball((0, t * 1.312, 4.26), 0.109, CYAN if t < 0 else RUBY, "Navigation")
        for x in (-3.177, -2.433, 2.433, 3.177):
            b.disc((x, t * 1.293, 3.131), 0.324, 1.142, WHITE, 12, (90, 0, 0), "Raft")
            for d in (-0.307, 0.307):
                b.disc((x, t * (1.293 + d), 3.131), 0.331, 0.069, KEEL, 12, (90, 0, 0), "Band")
    b.box((0, 0, 4.283), (2.769, 2.885, 0.241), HULL, 0.077, "Pilot canopy")
    b.disc((0, 0, 5.202), 0.068, 1.697, IVORY, 12, name="Mast")
    b.disc((0, 0, 5.165), 0.384, 0.226, WHITE, 20, name="Radar")
    b.ball((0, 0, 6.054), 0.098, LAMP, "Beacon")


def ferry():
    b = Block("Swift", "Swift")
    hull(b)
    cabin(b)
    b.save(dynamic=True)


def gate(quay):
    b = Block("LandLeaf" if quay else "SwiftLeaf")
    for s in (-1, 1):
        b.box((0, s * 0.423, 0.562), (0.051, 0.056, 1.131), TURQUOISE, 0.011, "Stile")
    for z in (0.134, 0.89, 1.103):
        b.box((0, 0, z), (0.061, 0.896, 0.06), BRASS if quay else NAVY, 0.009, "Guard")
    for i in range(5):
        b.disc((0, (i - 2) * 0.141, 0.512), 0.016, 0.713, STEEL, 7, name="Picket")
    b.save(dynamic=True)
