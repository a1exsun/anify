"""Fleur. Cut flowers in enamel buckets, a wrapping bench and hanging macramé bowls."""

from math import sin, cos, pi
from random import Random
from mathutils import Vector
from atelier import Block, finish, metal
from lyre import address, OAK, WALNUT, INK, MINT, BRASS, BONE
from tower import PEARL, JADE, PAPER, LAMP
from florist import Bouquet, dye, LILAC, GOLD, PEARL as CREAM, ROSE, SAGE
from houseplants import planter, orchid, radial
from glasswalk import TERRACOTTA
from shopfront import glass

PORCELAIN = finish("satin", "f6d4a7", "Metal")
EUCALYPTUS = finish("satin", "357f72", "Metal")
COPPER = metal("bc5341")
RED = finish("cloth", "c93440")
PINK = finish("cloth", "e8ad9f")
TWINE = finish("cloth", "cc9661")


def bunch(b, fg, p, hue, k):
    x, y, z = p
    skin = (PORCELAIN, EUCALYPTUS, COPPER)[k % 3]
    b.spin(
        p,
        [
            (0, 0.0),
            (0.122, 0.0),
            (0.159, 0.041),
            (0.196, 0.354),
            (0.203, 0.37),
            (0.177, 0.387),
            (0.171, 0.374),
            (0.143, 0.164),
        ],
        skin,
        "Enamel",
        20,
    )
    b.disc((x, y, z + 0.334), 0.168, 0.02, "254d4c", 16, name="Water")
    b.disc((x, y, z + 0.161), 0.176, 0.019, BRASS, 20, name="Band")
    for j in range(8):
        a = j * pi * 0.25
        fg.plant(
            (x + 0.107 * cos(a), y + 0.107 * sin(a), z + 0.329),
            fg.rng.uniform(0.279, 0.526),
            hue,
            0.105,
            0.109,
            3,
            7,
        )
    fg.plant((x, y, z + 0.329), 0.531, hue, 0.125, 0.037, 3, 8)


def table(b):
    b.wall((-3.621, 2.632, 0.461), (1.055, 2.793, 0.876), JADE, 0.016, "Counter")
    b.box((-3.621, 2.632, 0.913), (1.18, 2.908, 0.119), OAK, 0.029, "Apron")
    for i in range(15):
        b.box((-3.057, 1.374 + i * 0.178, 0.459), (0.082, 0.124, 0.813), EUCALYPTUS, 0.013, "Flute", segs=1)
    b.disc((-3.011, 2.638, 0.489), 0.324, 0.063, GOLDEN, 32, (0, 90, 0), "Crest")
    b.roundel("Symbol0", (-2.974, 2.638, 0.489), (1, 0, 0), 0.303)
    for i, m in enumerate((PAPER, PINK, MINT)):
        b.rod((-4.063 + i * 0.132, 1.435, 0.999), (-4.063 + i * 0.132, 2.33, 0.999), 0.052, m, "Wrap", 12)
    for i, m in enumerate((MINT, RED, TWINE)):
        x = -3.431 + i * 0.189
        b.disc((x, 1.579, 1.054), 0.071, 0.161, m, 16, name="Ribbon")
        for z in (0.986, 1.133):
            b.disc((x, 1.579, z), 0.086, 0.011, PEARL, 16)
        b.disc((x, 1.579, 1.139), 0.034, 0.018, INK, 12)
    b.box((-3.494, 2.867, 0.978), (0.688, 0.838, 0.01), PINK, name="Paper")
    for d in (-1, 1):
        y = 2.767 + d * 0.077
        b.tube(
            [(-3.365 + 0.082 * cos(t * pi / 8), y + 0.044 * sin(t * pi / 8), 0.997) for t in range(16)],
            0.011,
            RED,
            "Grip",
            6,
            True,
        )
        b.rod((-3.394, y + 0.041 * d, 0.998), (-3.688, 2.767 - 0.054 * d, 0.994), 0.012, BRASS, "Scissors", 6)
    b.disc((-3.596, 2.772, 1.007), 0.024, 0.017, INK, 10)


GOLDEN = metal("c87f39")


def store():
    b = Block("Fleur", "Lyre")
    fg = Bouquet(Random(68))
    hues = (ROSE, LILAC, GOLD, CREAM)
    for k, s in enumerate((-1, 1)):
        b.wall((-0.592, s * 2.638, 0.449), (0.808, 2.201, 0.857), JADE, 0.011, "Base")
        b.box((-0.592, s * 2.638, 0.89), (0.886, 2.286, 0.121), OAK, 0.02, "Seat")
        for j in range(4):
            y = s * (1.814 + 0.541 * j)
            bunch(b, fg, (-0.56, y, 0.953), hues[(k * 2 + j // 2) % 4], j)
        # Hanging ropes all terminate on a ceiling hook.
        for x in (-1.531, -4.541):
            y = s * 2.978
            b.disc((x, y, 2.716), 0.271, 0.269, TERRACOTTA, 20, name="Pot", r2=0.351)
            b.disc((x, y, 2.855), 0.349, 0.049, BRASS, 20, name="Edge")
            for j in range(3):
                a = j * pi * 2 / 3
                b.rod((x + 0.359 * cos(a), y + 0.359 * sin(a), 2.846), (x, y, 3.956), 0.014, TWINE, "Twine", 7)
            for j in range(11):
                axis = radial(j * 2 * pi / 11)
                origin = Vector((x, y, 2.883)) + axis * 0.244
                p = origin + axis * 0.141
                fg.stems(origin, p, 0.012, dye(SAGE))
                for t in range(fg.rng.randrange(3, 9)):
                    n = p + axis * 0.011 - Vector((0, 0, 0.093))
                    fg.stems(p, n, 0.012, dye(SAGE))
                    fg.leaf(
                        p,
                        0.128 * radial(t * 3.852) + Vector((0, 0, -0.107)),
                        0.049 * radial(t * 3.852 + 0.5 * pi),
                        dye(SAGE),
                    )
                    p = n
        b.box((-5.962, s * 2.359, 2.379), (0.154, 1.451, 2.414), EUCALYPTUS, 0.027, "Poster")
        b.label_face("Exhibit0", (-5.876, s * 2.359, 2.379), (1, 0, 0), 1.37, 2.282)
    for j in range(4):
        x = -1.946 - j * 0.877
        for k in range(2):
            y = -3.651 + k * 0.696
            z = 1.081 - 0.457 * k
            b.wall((x, y, z / 2), (0.827, 0.628, z), OAK, 0.019, "Plinth")
            b.box((x, y, z), (0.864, 0.673, 0.076), EUCALYPTUS, 0.021, "Lip")
            bunch(b, fg, (x, y, z + 0.039), hues[(j + k) % 4], j + k)
    b.typeface("FLEUR", (-5.935, 0, 2.491), (1, 0, 0), 2.173, 0.432, BRASS, 0.053)
    planter(b, 0.451, 0.822, -5.38, -0.092)
    for j in range(3):
        orchid(fg, Vector((-5.38, -0.092, 0.827)), 1.212, j * 2.091)
    fg.send(b, "Fresh")
    table(b)
    b.save(poses=[address(0)])
