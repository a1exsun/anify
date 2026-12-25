"""The north bay of the Solace lobby, including a desk bell and a hand-lettered wall dial."""

from math import cos, sin, pi
from random import Random
from mathutils import Vector
from atelier import tabletop, Block, finish, metal, glow, TEAL, INK, CREAM, WHITE, BRONZE
from tower import DOWN as Z, PEARL, JADE, PAPER, OCHRE, BRASS, LAMP, STEEL, SABLE
from florist import Bouquet, PEARL as DAISY, GOLD, ROSE
import lib

WALNUT = finish("oak", "824835")
EBONY = finish("oak", "513931")
LACQUER = finish("satin", "2c5552")
PATINA = metal("836746")
CLOTH = finish("cloth", "bd553c")
HIDE = finish("cloth", "b37441")
CANTALOUPE = finish("cloth", "ffa458")


def cap(b, x, y, z, halfwidth, depth, height, skin, name):
    path = []
    for s in (-1, 1):
        for j in range(13):
            a = (j / 12 - 0.5) * pi
            path.append((x + s * (halfwidth - depth + depth * cos(a)), y + s * depth * sin(a), z - height / 2))
    part = lib.prism(path, (0, 0, height), "Blank", min(0.012, height * 0.16))
    if name == "Marble":
        tabletop(
            part, 0.078, [(x - 0.65, y + 0.296, 0.078), (x - 0.378, y + 0.138, 0.055), (x + 1.129, y - 0.046, 0.11)]
        )
    b.dress(part, skin, name)


def service(b, x, y, z):
    # Spring-loaded button and the upturned brass shell, on a turned hardwood plinth.
    b.spin(
        (x, y, z),
        [
            (0, 0),
            (0.077, 0),
            (0.081, 0.009),
            (0.08, 0.021),
            (0.072, 0.027),
            (0.06, 0.027),
            (0.06, 0.039),
            (0, 0.039),
        ],
        EBONY,
        "Bell base",
        32,
    )
    b.spin(
        (x, y, z),
        [
            (0.067, 0.036),
            (0.069, 0.042),
            (0.062, 0.061),
            (0.056, 0.074),
            (0.046, 0.086),
            (0.032, 0.094),
            (0.018, 0.098),
            (0.012, 0.098),
            (0.011, 0.089),
            (0.063, 0.035),
            (0.067, 0.036),
        ],
        BRASS,
        "Bell",
        32,
    )
    b.disc((x, y, z + 0.102), 0.009, 0.034, PATINA, 16, name="Stem")
    b.disc((x, y, z + 0.121), 0.021, 0.012, BRASS, 24, bevel=0.002, name="Button")


def flowers(b, x, y, z):
    b.spin(
        (x, y, z),
        [
            (0, 0),
            (0.092, 0),
            (0.114, 0.021),
            (0.139, 0.081),
            (0.134, 0.159),
            (0.104, 0.226),
            (0.068, 0.251),
            (0.072, 0.306),
            (0.084, 0.323),
            (0.085, 0.341),
            (0.075, 0.344),
            (0.056, 0.308),
            (0.06, 0.212),
            (0, 0.106),
        ],
        JADE,
        "Celadon vase",
        32,
    )
    for h, r in ((0.024, 0.117), (0.137, 0.14), (0.319, 0.085)):
        b.disc((x, y, z + h), r, 0.008, BRASS, name="Gilt stripe")
    bunch = Bouquet(Random(761))
    for j in range(13):
        a = j * 2.4
        r = 0.196 * (j / 12) ** 0.55
        h = 0.737 - r * 0.717 + 0.031 * sin(17 * j)
        stem = (r * cos(a), r * sin(a), h - 0.31)
        p = Vector((x, y, z + 0.31))
        tip = p + Vector(stem)
        b.rod(p, tip, 0.005, "658a42", "Stem", 6)
        bunch.bloom(tip, (cos(a) * r, sin(a) * r, 0.163), 0.065 + j * 0.0016, [ROSE, DAISY, GOLD][j % 3], 9, 0.46)
        if j > 2:
            bunch.tufts(p + Vector(stem) * 0.33, 0.172, 5)
    bunch.send(b, "Cut flowers")


def pen(b, x, y, z):
    b.disc((x, y, z + 0.01), 0.056, 0.02, PATINA, 24, name="Inkstand", bevel=0.003)
    b.ball((x, y, z + 0.034), 0.028, BRASS, "Swivel")
    for lo, hi, r, skin in (
        (0, 0.049, 0.015, BRASS),
        (0.041, 0.156, 0.01, TEAL),
        (0.156, 0.167, 0.012, BRASS),
        (0.167, 0.19, 0.009, TEAL),
    ):
        b.rod((x - lo * 0.56, y, z + 0.029 + lo), (x - hi * 0.56, y, z + 0.029 + hi), r, skin, "Pen")


def counter():
    b = Block("Concierge", "Clef")
    x, y = 26.255, -4.037
    b.barrier((x, y, Z + 0.567), (3.16, 1.033, 1.134))
    for z, w, d, h, skin, name in [
        (0.054, 1.484, 0.444, 0.108, EBONY, "Toe kick"),
        (0.117, 1.501, 0.45, 0.031, BRASS, "Line"),
        (0.591, 1.532, 0.472, 0.933, WALNUT, "Tambour"),
        (0.214, 1.546, 0.482, 0.054, PATINA, "Line"),
        (0.975, 1.557, 0.491, 0.063, BRASS, "Frieze"),
        (1.026, 1.583, 0.522, 0.063, EBONY, "Edge"),
        (1.093, 1.605, 0.541, 0.081, PEARL, "Marble"),
        (1.051, 1.592, 0.536, 0.012, BRASS, "Reveal"),
    ]:
        cap(b, x, y, Z + z, w, d, h, skin, name)
    for i in range(27):
        b.box((x + (i - 13) * 0.079, y + 0.476, Z + 0.592), (0.032, 0.051, 0.706), OCHRE, 0.006, "Reed", segs=1)
    for s in (-1, 1):
        for i in range(20):
            a = (i + 0.5) * pi / 20
            b.disc(
                (x + s * (1.06 + 0.471 * sin(a)), y + 0.471 * cos(a), Z + 0.596), 0.016, 0.71, OCHRE, 8, name="Reed"
            )
    b.box((x, y + 0.516, Z + 0.624), (1.072, 0.052, 0.357), BRASS, 0.024, "Bezel")
    b.label_face("desk0", (x, y + 0.544, Z + 0.624), (0, 1, 0), 1.031, 0.32)
    service(b, x - 0.65, y + 0.296, Z + 1.134)
    flowers(b, x + 1.129, y - 0.046, Z + 1.134)
    b.box((x + 0.115, y + 0.058, Z + 1.144), (0.619, 0.456, 0.019), finish("cloth", "295957"), 0.009, "Blotter")
    b.box((x + 0.076, y + 0.074, Z + 1.168), (0.349, 0.253, 0.03), CLOTH, 0.005, "Folio")
    b.box((x + 0.076, y + 0.074, Z + 1.186), (0.331, 0.245, 0.021), PAPER, 0.004, "Pages")
    b.box((x + 0.076, y + 0.074, Z + 1.201), (0.349, 0.251, 0.01), CLOTH, 0.003, "Cover")
    for dx in (-0.096, 0.249):
        b.box((x + dx, y + 0.074, Z + 1.179), (0.009, 0.201, 0.047), BRASS, 0.003, "Binder")
    # Laid flat to read when approaching from the main entrance aisle (+Y).
    b.label_face("logbook", (x + 0.076, y + 0.074, Z + 1.207), (0, 0, 1), 0.287, 0.11, rotate=90)
    pen(b, x - 0.378, y + 0.138, Z + 1.134)
    for j in range(2):
        b.box((x - 0.982, y - 0.166 + j * 0.021, Z + 1.24), (0.286, 0.019, 0.21), SABLE, 0.007, "Stationery")
        b.label_face("folio" + str(j), (x - 0.982, y - 0.155 + j * 0.021, Z + 1.24), (0, 1, 0), 0.263, 0.188)
    b.box((x - 0.982, y - 0.136, Z + 1.171), (0.338, 0.183, 0.074), JADE, 0.008, "Paper tray")
    # The picture shares its centreline with the desk and the gap between the middle columns.
    for yy, w, h, skin in (
        (-7.95, 5.859, 3.027, WALNUT),
        (-7.906, 5.741, 2.936, BRASS),
        (-7.849, 5.634, 2.849, EBONY),
    ):
        b.box((x, yy, Z + 2.65), (w, 0.08, h), skin, 0.018, "Gallery frame")
    b.label_face("sunset", (x, -7.805, Z + 2.65), (0, 1, 0), 5.566, 2.783)
    for dx in (-1.364, 1.364):
        for s in (-1, 1):
            b.rod(
                (x + dx + s * 0.811, -7.98, Z + 4.362), (x + dx + s * 0.811, -7.559, Z + 4.285), 0.022, BRASS, "Arm"
            )
        b.box((x + dx, -7.556, Z + 4.279), (1.863, 0.174, 0.107), BRASS, 0.019, "Picture light")
        b.box((x + dx, -7.559, Z + 4.224), (1.789, 0.143, 0.02), LAMP, 0.004, "Diffuser")
        b.lamp((x + dx, -6.174, Z + 3.41), 78, 3.626, (1, 0.876, 0.76))
    b.save()


def mail():
    b = Block("Letters", "Clef")
    x, y = 30.893, -7.79
    b.wall((x, y, Z + 1.084), (2.773, 0.462, 2.168), WALNUT, 0.031, "Mailroom cabinet")
    for h, w, d, t, skin in (
        (0.087, 2.89, 0.55, 0.174, JADE),
        (0.544, 2.846, 0.51, 0.043, BRASS),
        (2.122, 2.831, 0.523, 0.045, BRASS),
        (2.212, 2.937, 0.579, 0.132, PEARL),
    ):
        b.box((x, y, Z + h), (w, d, t), skin, 0.011, "Cap")
    for q in (-1, 1):
        b.box((x + 1.309 * q, y + 0.233, Z + 1.339), (0.076, 0.074, 1.488), OCHRE, 0.008, "Flute")
    for i in range(12):
        u = x + (i % 3 - 1) * 0.839
        h = Z + 0.782 + i // 3 * 0.371
        b.box((u, y + 0.232, h), (0.827, 0.054, 0.352), LACQUER, 0.009, "Letter box")
        b.box((u, y + 0.268, h + 0.078), (0.622, 0.024, 0.078), BRASS, 0.005, "Slot surround")
        b.box((u, y + 0.281, h + 0.078), (0.571, 0.006, 0.047), INK, 0.002, "Slot", segs=1)
        b.box((u, y + 0.305, h + 0.112), (0.64, 0.063, 0.013), PATINA, 0.003, "Hood")
        b.box((u, y + 0.267, h - 0.063), (0.248, 0.021, 0.1), BRASS, 0.006, "Floor label")
        b.label_face("level" + str(i + 1), (u, y + 0.279, h - 0.063), (0, 1, 0), 0.224, 0.085)
        b.rod((u + 0.318, y + 0.257, h - 0.071), (u + 0.318, y + 0.29, h - 0.071), 0.035, BRASS, "Lock", 12)
        b.box((u + 0.318, y + 0.291, h - 0.071), (0.008, 0.006, 0.043), EBONY, name="Barrel")
        if i in (2, 7, 11):
            b.box((u - 0.089, y + 0.324, h + 0.077), (0.246, 0.168, 0.017), PAPER, 0.003, "Envelope", rot=(0, 0, 7))
            b.box((u - 0.024, y + 0.357, h + 0.087), (0.042, 0.036, 0.003), CLOTH, name="Stamp", rot=(0, 0, 7))
    b.box((x, y + 0.237, Z + 0.332), (0.836, 0.041, 0.279), PATINA, 0.017, "Bezel")
    b.label_face("desk1", (x, y + 0.261, Z + 0.332), (0, 1, 0), 0.795, 0.231)
    # 4:42 on a navigational clock with an enamel dial.
    h = Z + 3.618
    b.rod((x, -8.049, h), (x, -7.823, h), 0.936, WALNUT, "Case", 48)
    b.rod((x, -7.834, h), (x, -7.79, h), 0.878, BRASS, "Chapter ring", 48)
    b.roundel("clockDial", (x, -7.773, h), (0, 1, 0), 0.834, sides=64)
    for frac, l, d, r, ink in (
        (4.7 / 12, 0.324, 0.056, 0.139, TEAL),
        (0.7, 0.561, 0.074, 0.146, TEAL),
        (0.224, 0.59, 0.098, 0.167, "e3613a"),
    ):
        a = frac * 2 * pi
        w = 0.017 if d > 0.09 else 0.043
        p = [
            (x + sin(a) * along + cos(a) * side, -7.781 + d, h + cos(a) * along - sin(a) * side)
            for along, side in ((-r, -w * 0.5), (l * 0.58, -w), (l, 0), (l * 0.58, w), (-r, w * 0.5))
        ]
        b.shape(p, (0, 0.014, 0), ink, "Hand", 0.002)
    b.rod((x, -7.797, h), (x, -7.641, h), 0.054, BRASS, "Arbor", 16)
    b.lamp((x, -6.399, Z + 2.172), 57, 3.099)
    b.save()


def chandelier():
    b = Block("Cascade")
    # The tubes clear the first-person camera even at the top of a jump.
    for h, r, d, skin in (
        (5.919, 0.604, 0.151, JADE),
        (5.831, 0.519, 0.054, BRASS),
        (5.735, 0.201, 0.191, PATINA),
        (4.851, 0.036, 1.872, BRASS),
        (4.108, 0.131, 0.335, JADE),
        (3.922, 0.176, 0.065, BRASS),
        (3.687, 0.069, 0.447, PATINA),
    ):
        b.disc((0, 0, h), r, d, skin, 20, name="Boss")
    for j, (height, radius, count, drop) in enumerate(
        ((4.714, 1.29, 25, 0.51), (4.115, 0.824, 16, 0.45), (3.666, 0.423, 9, 0.343))
    ):
        r = radius
        b.spin(
            (0, 0, height),
            [(r - 0.062, -0.055), (r + 0.046, -0.055), (r + 0.046, 0.051), (r - 0.062, 0.051), (r - 0.062, -0.055)],
            BRASS,
            "Hoop",
            48,
        )
        for k in range(5):
            a = k * pi * 0.4
            b.rod((0, 0, height), (r * cos(a), r * sin(a), height), 0.024, BRASS, "Spoke", 8)
            b.rod(
                (r * cos(a), r * sin(a), height),
                (0.169 * cos(a), 0.169 * sin(a), 5.801),
                0.009,
                PATINA,
                "Hanger",
                5,
            )
        for k in range(count):
            a = 2 * pi * k / count
            x, y = r * cos(a), r * sin(a)
            h = drop * (1 + 0.285 * cos(a * 5))
            b.disc((x, y, height - h * 0.5 - 0.048), 0.076, h, LAMP, 10, name="Opal reed")
            b.disc((x, y, height - h - 0.067), 0.084, 0.039, PATINA, 10, name="Socket")
            b.disc((x, y, height - h - 0.101), 0.023, 0.036, BRASS, 8, name="Drop")
    b.ball((0, 0, 3.417), 0.14, LAMP, "Pearl", 16, 9)
    b.lamp((0, 0, 3.768), 157, 5.83, (1, 0.83, 0.59))
    b.save(poses=[(28.36, -0.23, Z)])


def rose():
    """Compass rose with bookmatched rays and bronze beads behind the settee."""
    b = Block("Rose", "Clef")
    x, z = 28.36, Z + 2.927
    for i in range(9):
        xx = x + (i - 4) * 1.343
        b.box((xx, 7.548, Z + 0.641), (1.339, 0.061, 1.273), WALNUT, 0.01, "Dado")
        b.box((xx, 7.51, Z + 0.644), (1.208, 0.039, 1.027), PATINA, 0.013, "Margin")
        b.box((xx, 7.489, Z + 0.644), (1.149, 0.012, 0.966), JADE, 0.005, "Recess")
    for z0, h, s in [(0.069, 0.138, EBONY), (1.286, 0.061, BRASS), (1.349, 0.065, OCHRE)]:
        b.box((28.36, 7.509, Z + z0), (12.273, 0.129, h), s, 0.012, "Trim")
    for k in range(7):
        xx = x + (k - 3) * 1.028
        b.box((xx, 7.523, z), (1.026, 0.091, 2.91), WALNUT, 0.021, "Panels")
        b.box((xx, 7.46, z), (0.962, 0.054, 2.845), JADE, 0.011, "Panel inlay")
        for s in (-1, 1):
            b.box((xx + s * 0.494, 7.44, z), (0.018, 0.027, 2.845), PATINA, 0.004, "Rib")
    for ch in (-1, 1):
        for i in range(3):
            b.rod(
                (x + ch * (1.332 + i * 0.136), 7.37, z + i * 0.078 - 0.078),
                (x + ch * (3.105 - i * 0.347), 7.37, z + i * 0.078 - 0.078),
                0.018,
                BRASS,
                "Wing",
                8,
            )
        xx = x + ch * 4.113
        b.box((xx, 7.492, z), (0.278, 0.177, 1.326), SABLE, 0.035, "Wall plate")
        b.disc((xx, 7.286, z), 0.139, 0.981, LAMP, 16, name="Alabaster")
        for t in (-1, 1):
            b.disc((xx, 7.286, z + t * 0.532), 0.154, 0.107, BRASS, 16, name="Bracket")
            b.rod((xx, 7.289, z + t * 0.532), (xx, 7.53, z + t * 0.532), 0.063, BRASS, "Stay")
        b.lamp((xx, 6.949, z), 43, 2.447)
    for r, thickness in ((1.014, 0.017), (1.132, 0.028), (1.167, 0.01)):
        b.tube(
            [(x + r * cos(j * pi / 32), 7.389, z + r * sin(j * pi / 32)) for j in range(64)],
            thickness,
            BRASS,
            "Rim",
            6,
            True,
        )
    for k in range(16):
        a = k * pi / 8

        def pt(u, v, t):
            return x + u * sin(a) + v * cos(a), 7.363 - t, z + u * cos(a) - v * sin(a)

        r = 1.331 if k % 4 == 0 else 0.987 if k % 2 == 0 else 0.635
        for side in (-1, 1):
            b.shape(
                [pt(0.105, 0, 0.126), pt(0.339, 0.144 * side, 0.002), pt(r, 0, 0)],
                (0, 0.043, 0),
                BRASS if side == 1 else OCHRE,
                "Ray",
            )
        if k % 4:
            b.ball(pt(1.071, 0, 0), 0.032, BRASS, "Bead", 8, 6)
    b.rod((x, 7.478, z), (x, 7.184, z), 0.18, PATINA, "Boss", 28)
    b.ball((x, 7.242, z), 0.164, BRASS, "Sun", 20, 12)
    b.save()
