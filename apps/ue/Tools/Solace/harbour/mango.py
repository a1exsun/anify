"""Mango Bay gelateria under the red and cream canvas canopy at the foot of the pier."""

from math import pi, sin, cos
from random import Random
from atelier import Block, finish, glow, metal
from tower import DOWN as Z, BRASS, SABLE, STEEL, LAMP
from street import fill
from terminus import PANE

VAN = finish("oak", "fff2ce")
BEACH = finish("tile", "50b9ab")
CHERRY = finish("satin", "b72943", "Metal")
CREAM = "fff6e2"
NAVY = "224060"
BLUE = "247b76"
SAND = "eda84e"
ROSE = "e97e89"
MARBLE = finish("terrazzo", "ffefdc")
CORN = finish("oak", "c57d3e")
ENAMEL = metal("94bcb3")
ICE = glow("a4f9e2")
HUT = (60.15, 46.02, Z)


def camp(b):
    # Scalloped articulated canopy with stitched contrasting gores
    for i in range(24):
        y = -4.08 + i * 0.34
        skin = finish("cloth", "f14956" if i % 2 else "fff3ce")
        top = [
            (2.034 + 3.01 * sin(0.5 * pi * j / 12), y, 3.411 - 0.774 * (1 - cos(pi * 0.5 * j / 12)))
            for j in range(13)
        ]
        outline = top + [(x, v, z - 0.046) for x, v, z in reversed(top)]
        b.shape(outline, (0, 0.34, 0), skin, "Canvas")
        hem = [(5.056, y, 2.65), (5.056, y + 0.34, 2.65)]
        hem.extend((5.056, y + 0.17 + 0.17 * cos(pi * j / 8), 2.57 - 0.153 * sin(pi * j / 8)) for j in range(9))
        b.shape(hem, (-0.039, 0, 0), skin, "Scallop")
        if i % 6 == 0:
            b.tube([(x, v, z - 0.084) for x, v, z in top], 0.031, BRASS, "Rib", 6)
    b.rod((4.947, -4.119, 2.584), (4.947, 4.119, 2.584), 0.057, CHERRY, "Tube")
    for s in (-1, 1):
        y = s * 3.912
        b.disc((4.847, y, 1.323), 0.084, 2.656, CHERRY, 12, name="Pole")
        b.barrier((4.847, y, 1.326), (0.166, 0.166, 2.65))
        for z, r, h in [(0.157, 0.128, 0.314), (2.475, 0.104, 0.115)]:
            b.disc((4.847, y, z), r, h, BRASS, 12, name="Sleeve")
        b.rod((4.847, y, 2.139), (4.143, y, 3.053), 0.036, BRASS, "Brace")


def kiosk():
    b = Block("MangoBay", "Siesta")
    fill(b, -2.482, -4.387, 5.71, 4.387, 0.025, finish("terrazzo", "ffeecc", "Paved"), "Forecourt", 1.73)
    b.barrier((1.614, 0, -0.106), (8.192, 8.774, 0.262))
    for s in (-1, 1):
        b.box((1.614, s * 4.335, 0.003), (8.24, 0.121, 0.076), BEACH, name="Border")
        b.box((1.614 + s * 4.062, 0, 0.002), (0.109, 8.70, 0.075), BEACH, name="Border")
    b.barrier((0, 0, 1.67), (4.059, 7.763, 3.386))
    b.box((-1.92, 0, 1.696), (0.202, 7.714, 3.413), VAN, name="Back")
    b.box((0, 0, 0.419), (4.065, 7.784, 0.806), BEACH, 0.049, "Glazed wall")
    b.box((0, 0, 0.113), (4.096, 7.815, 0.171), BLUE, 0.037, "Shoe")
    b.box((0, 0, 3.171), (4.071, 7.788, 0.429), VAN, 0.061, "Lintel")
    for s in (-1, 1):
        b.box((0, s * 3.759, 1.887), (4.062, 0.229, 2.141), VAN, name="Gable")
        b.box((0, s * 3.903, 1.843), (1.581, 0.095, 1.197), CHERRY, 0.039, "Badge")
        b.label_face("cherry", (0, s * 3.956, 1.843), (0, s, 0), 1.493, 1.119)
        b.box((1.946, s * 3.449, 1.899), (0.176, 0.612, 2.164), BEACH, name="Jamb")
        for x in (-1.91, 1.91):
            b.box((x, s * 3.778, 1.718), (0.268, 0.249, 3.405), CHERRY, 0.03, "Post")
        for z in (0.977, 2.741):
            b.box((-0.044, s * 3.88, z), (3.657, 0.039, 0.076), BLUE, name="Pinstripe")
        for k in range(12):
            b.box((-2.049, s * (k + 0.5) * 0.316, 1.964), (0.055, 0.024, 2.318), BEACH, name="Weatherboard")
        for x in (-1.212, 0.541):
            b.box((x, s * 3.606, 1.864), (0.122, 0.124, 2.237), CORN, name="Mullion")
        b.box((2.036, s * 3.12, 1.876), (0.127, 0.076, 2.204), CHERRY, 0.019, "Window")
    for j in range(11):
        x = -1.688 + 0.339 * j
        b.box((x, 0, 3.006), (0.312, 7.23, 0.148), VAN, name="Soffit")
    b.box((0, 0, 3.469), (4.42, 8.224, 0.228), CHERRY, 0.094, "Capping")
    b.box((0, 0, 3.628), (4.224, 8.08, 0.104), CREAM, 0.036, "Edge")
    b.box((2.034, 0, 4.101), (0.296, 4.526, 1.174), VAN, 0.116, "Board")
    b.label_face("gelato", (2.188, 0, 4.101), (1, 0, 0), 4.333, 1.084)
    b.label_face("gelato", (1.878, 0, 4.101), (-1, 0, 0), 4.333, 1.084)
    for y in (-1.442, 1.442):
        b.rod((1.871, y, 4.371), (0.923, y, 3.679), 0.031, CHERRY, "Strut")
    for y in (-2.23, 0, 2.23):
        b.rod((1.12, y, 2.943), (1.12, y, 2.655), 0.027, SABLE, "Cord")
        b.disc((1.12, y, 2.564), 0.264, 0.205, CHERRY, 16, name="Shade", r2=0.105)
        b.ball((1.12, y, 2.44), 0.121, LAMP, "Globe")
    camp(b)
    b.lamp((1.64, 0, 2.266), 152, 4.483, (1, 0.872, 0.748))
    b.save(poses=[HUT], shadow=True)


FLAVOURS = ("84d9c0", "ffb334", "764436", "f59483", "f9eebb", "fa6846")


def garnish(b, x, y, h, c):
    b.disc((x, y, h + 0.061), 0.061, 0.117, CHERRY, 13, name="Paper cup", r2=0.083)
    b.disc((x, y, h + 0.108), 0.085, 0.026, CREAM, 13, name="Band")
    for j in range(3):
        b.ball(
            (x + (0.034 if j == 0 else -0.034) if j < 2 else x, y, h + 0.139 + 0.059 * (j == 2)),
            (0.052, 0.056, 0.051),
            c if j == 1 else CREAM,
            "Scoop",
        )
    b.ball((x, y, h + 0.253), 0.021, "d20e28", "Cherry", 8, 5)
    b.rod((x, y, h + 0.261), (x + 0.013, y + 0.029, h + 0.298), 0.004, "513622", "Stem", 5)
    b.disc((x - 0.058, y, h + 0.219), 0.053, 0.009, SAND, 10, (0, 71, 9), "Wafer")
    b.rod((x, y + 0.057, h + 0.138), (x, y + 0.095, h + 0.299), 0.009, BLUE, "Spoon", 6)


def freezer():
    import lib

    b = Block("Creamery", "Siesta")
    y = 0.937
    b.barrier((2.252, y, 0.607), (1.115, 2.859, 1.197))
    b.box((2.215, y, 0.462), (1.154, 2.874, 0.856), CHERRY, 0.057, "Chiller")
    b.box((2.221, y, 0.862), (1.161, 2.917, 0.131), STEEL, 0.024, "Gasket")
    b.box((2.234, y, 0.942), (1.064, 2.832, 0.065), NAVY, 0.021, "Liner")
    b.box((2.753, y, 1.129), (0.021, 2.806, 0.335), PANE, name="Curved glass")
    b.box((2.554, y, 1.304), (0.422, 2.824, 0.029), PANE, name="Overhang")
    for side in [-1, 1]:
        t = y + 1.419 * side
        b.box((2.199, t, 1.071), (1.153, 0.067, 0.389), CHERRY, 0.014, "Shoulder")
        b.box((2.688, t, 1.233), (0.182, 0.085, 0.28), STEEL, 0.019, "Cap")
        b.box((2.758, y + 1.214 * side, 0.433), (0.143, 0.299, 0.531), VAN, 0.019, "Louvers")
        for j in range(6):
            b.box((2.834, y + 1.214 * side, 0.231 + j * 0.076), (0.032, 0.228, 0.031), BLUE, 0.007, "Vent")
    b.box((2.757, y, 1.314), (0.046, 2.899, 0.068), STEEL, 0.012, "Rail")
    b.box((2.335, y, 1.296), (0.048, 2.864, 0.049), ICE, 0.014, "Light")
    b.box((2.812, y, 0.507), (0.057, 1.918, 0.519), CREAM, 0.046, "Plaque")
    b.label_face("gelato", (2.844, y, 0.507), (1, 0, 0), 1.839, 0.46)
    rng = Random(58)
    for i, c in enumerate(FLAVOURS):
        cy = y + (i - 2.5) * 0.452
        b.box((2.234, cy, 0.988), (0.886, 0.428, 0.119), STEEL, 0.046, "Pan")
        b.box((2.234, cy, 1.019), (0.828, 0.389, 0.083), c, 0.023, "Base")

        def peak(u, v):
            return 1.06 + 0.104 * (sin(pi * u) * sin(pi * v)) ** 0.42 * (
                0.804 + 0.233 * sin(11 * u + v * 14 + i) + 0.157 * cos(u * 20 + 5 * v + i)
            )

        b.dress(
            lib.surface(
                lambda u, v: (1.829 + u * 0.811, cy + (v - 0.5) * 0.372, peak(u, v)), 25, 12, "Blank", True
            ),
            c,
            "Ripple",
            True,
        )
        for j in range(14):
            u, v = rng.uniform(0.162, 0.827), rng.uniform(0.169, 0.83)
            b.ball(
                (1.829 + u * 0.811, cy + (v - 0.5) * 0.372, peak(u, v)),
                (0.018, 0.011, 0.013),
                CREAM if i % 2 else "713c27",
                "Crumbs",
                6,
                4,
            )
        b.box((2.777, cy, 0.962), (0.035, 0.318, 0.061), VAN, 0.009, "Badge")
        b.box((2.799, cy, 0.962), (0.013, 0.284, 0.034), c, name="Tint")
    b.box((1.009, -1.875, 0.901), (2.502, 2.437, 0.186), MARBLE, 0.027, "Sill")
    b.box((2.138, -1.875, 0.804), (0.244, 2.443, 0.353), CORN, 0.041, "Apron")
    b.barrier((2.129, -1.875, 0.509), (0.275, 2.452, 0.949))
    for j, c in enumerate(FLAVOURS[:3]):
        garnish(b, 2.026, -1.611 + j * 0.226, 0.994, c)
    for j in range(5):
        b.disc((1.991, -2.985 + j * 0.182, 1.021), 0.073, 0.054, STEEL, 12, name="Foot")
        b.disc((1.991, -2.985 + j * 0.182, 1.151), 0.013, 0.293, SAND, 12, name="Cone", r2=0.084)
        for t in range(5):
            b.disc((1.991, -2.985 + j * 0.182, 1.284 + t * 0.038), 0.084, 0.048, SAND, 12, name="Stack", r2=0.091)
            b.disc((1.991, -2.985 + j * 0.182, 1.301 + t * 0.038), 0.092, 0.009, "c97626", 12, name="Crust")
    for y in (-1.769, 0.937):
        for j in (-1, 1):
            b.rod((1.921, y + 0.339 * j, 2.977), (1.921, y + 0.339 * j, 2.599), 0.011, BRASS, "Chain", 6)
        b.box((1.921, y, 2.419), (0.081, 0.899, 0.637), CORN, 0.023, "Hanging menu")
        b.label_face("pickup" if y < 0 else "special", (1.966, y, 2.419), (1, 0, 0), 0.786, 0.589)
    b.box((-1.633, 0, 1.99), (0.419, 2.131, 1.756), CORN, 0.048, "Board")
    b.label_face("scoops", (-1.416, 0, 1.99), (1, 0, 0), 1.904, 1.666, kind="Glow")
    # Bench, blender bases, jars and syrup bottles
    b.box((-1.432, 0, 0.96), (0.891, 7.252, 0.191), MARBLE, 0.028, "Bench")
    for s in [-1, 1]:
        y = s * 1.79
        b.box((-1.37, y, 1.168), (0.468, 0.585, 0.218), BEACH, 0.044, "Mixer", segs=3)
        b.disc((-1.371, y, 1.511), 0.13, 0.471, CREAM, 12, name="Jug", r2=0.197)
        b.disc((-1.371, y, 1.782), 0.213, 0.072, CHERRY, 12, name="Lid")
        b.disc((-1.127, y, 1.181), 0.067, 0.054, CHERRY, 12, (0, 90, 0), "Dial")
        for j, c in enumerate(FLAVOURS):
            p = (-1.366, s * (2.317 + j * 0.211), 1.057)
            b.spin(
                p,
                [(0, 0), (0.081, 0.01), (0.081, 0.254), (0.04, 0.324), (0.031, 0.385), (0, 0.388)],
                c,
                "Syrup",
                10,
            )
            b.disc((p[0], p[1], 1.218), 0.085, 0.099, CREAM, 10, name="Label")
            b.disc((p[0], p[1], 1.452), 0.043, 0.053, CHERRY, 10, name="Cap")
    b.save(poses=[HUT])
