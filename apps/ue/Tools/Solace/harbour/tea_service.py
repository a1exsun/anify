"""Furniture, tea service, pastry trays and ink screens in the Still Lotus pavilion."""

from math import pi, sin, cos
from random import Random
import bpy
from mathutils import Matrix
from atelier import Block, finish, metal, tabletop, WHITE, CREAM, INK, GOLD
from jasmine import HOUSE, WALNUT, CHESTNUT, CHERRY, CYPRESS, PARCHMENT, PAPER, LACQUER, IJU
from fair import QUINCE, BLUE, BONE, JADE, COCO, BOARDS
from tower import BRASS, STEEL, SABLE, LAMP
from porcelain import teapot, chawan, pitcher, COBALT, MILK, GLAZE, INDIGO
from tea_garden import STONE
from florist import Bouquet, LILAC, ROSE, PEARL

MARBLE = finish("limestone", "ffebb8")
TINS = ("38654d", "aa4a39", "578778", "284650")
EMBER = "c5582d"
LID = metal("967557")
TEA = "bc6828"
JUNIPER = "41786a"


def tin(b, x, y, z, i, scale=1):
    color = finish("satin", TINS[i])
    w = 0.188 * scale
    b.box((x, y, z + 0.135 * scale), (w, w, 0.27 * scale), color, 0.009, "Caddy", segs=1)
    b.box((x, y, z + 0.258 * scale), (w + 0.009, w + 0.009, 0.046 * scale), BRASS, 0.009, "Lid", segs=1)
    b.label_face("tea" + str(i), (x, y + w / 2 + 0.002, z + 0.12 * scale), (0, 1, 0), w * 0.91, w * 1.16)


def tearoom():
    b = Block("TeaBar", "Jasmine")
    b.wall((0, -9.128, 0.425), (9.877, 0.643, 0.85), CYPRESS, 0.014, "Rear bar")
    b.box((0, -9.104, 0.872), (10.012, 0.721, 0.079), MARBLE, 0.012, "Work surface")
    b.box((0, -8.882, 2.234), (5.484, 0.114, 2.387), WALNUT, 0.029, "Scroll")
    b.box((0, -8.819, 2.234), (5.344, 0.025, 2.304), BRASS, 0.006, "Border")
    b.label_face("scroll", (0, -8.8, 2.234), (0, 1, 0), 5.277, 2.216)
    for s in (-1, 1):
        b.box((s * 1.83, -9.159, 2.249), (0.148, 0.503, 2.165), WALNUT, 0.013, "Backing")
        x = s * 3.883
        b.box((x, -9.435, 2.031), (1.947, 0.073, 2.23), CHESTNUT, name="Back")
        for end in (-1, 1):
            b.box((x + 0.941 * end, -9.213, 2.027), (0.071, 0.475, 2.25), CYPRESS, 0.021, "Side")
        for j in range(5):
            h = 0.948 + j * 0.539
            b.box((x, -9.214, h), (1.841, 0.416, 0.063), BOARDS, 0.009, "Shelf")
            if j == 4:
                continue
            for k in range(4):
                tin(b, x + (k - 1.5) * 0.442, -9.173, h + 0.0315, (j + int(s == 1)) % 4, 1.364)
    b.wall((0, -6.795, 0.474), (8.08, 1.013, 0.948), WALNUT, 0.015, "Tea bar")
    for z in (0.178, 0.812):
        b.box((0, -6.284, z), (8.114, 0.084, 0.073), BRASS, 0.01, "Inlay")
    for j in range(9):
        x = (j - 4) * 0.887
        b.box((x, -6.274, 0.489), (0.837, 0.052, 0.554), CHESTNUT, 0.016, "Panel")
        b.box((x, -6.251, 0.489), (0.728, 0.029, 0.447), LACQUER, 0.024, "Recess")
        for t in (-1, 1):
            b.box((x + t * 0.263, -6.232, 0.49), (0.032, 0.014, 0.371), BRASS, name="Border")
        b.disc((x, -6.232, 0.491), 0.193, 0.029, BRASS, 24, (90, 0, 0), "Medallion")
        b.roundel("seal" + str(j % 2), (x, -6.214, 0.491), (0, 1, 0), 0.182)
    # A pair of illustrated menus, legible from the common approach.
    for s in (-1, 1):
        x = s * 2.071
        b.box((x, -6.531, 1.04), (0.584, 0.283, 0.042), WALNUT, 0.012, "Foot")
        b.box((x, -6.516, 1.397), (0.575, 0.061, 0.721), WALNUT, 0.011, "Menu")
        b.label_face("menu", (x, -6.481, 1.397), (0, 1, 0), 0.521, 0.67)
        for k in (-1, 1):
            b.box((x + k * 0.221, -6.654, 1.25), (0.032, 0.033, 0.488), BRASS, name="Lean", rot=(-31, 0, 0))
        b.lamp((x, -7.77, 2.172), 61, 2.86, (1, 0.754, 0.498))
    b.save(poses=[HOUSE])


def tray(b, x, y, z):
    b.disc((x, y, z + 0.015), 0.312, 0.03, CHESTNUT, 32, name="Tray")
    b.spin(
        (x, y, z),
        [(0.304, 0.012), (0.32, 0.02), (0.326, 0.064), (0.319, 0.064), (0.307, 0.018)],
        BRASS,
        "Handle",
        32,
    )
    b.disc((x, y, z + 0.031), 0.299, 0.012, CYPRESS, 32, name="Bamboo mat")
    return z + 0.037


def sweets(b, x, y, z, rng, lotus):
    k = tray(b, x, y, z)
    for t in range(7):
        a = 2 * pi * t / 6
        r = 0.177 if t < 6 else 0
        u = x + r * cos(a)
        v = y + r * sin(a)
        if lotus:
            b.disc((u, v, k + 0.029), 0.071, 0.058, "d59348", 10, name="Lotus cake", r2=0.066)
            for h in range(6):
                dx, dy = cos(a + h * pi / 3) * 0.044, sin(a + h * pi / 3) * 0.044
                b.ball((u + dx, v + dy, k + 0.052), (0.039, 0.038, 0.031), "ffc166", "Petal", 7, 4)
            b.disc((u, v, k + 0.075), 0.022, 0.014, EMBER, 7, name="Cranberry")
        else:
            b.ball((u, v, k + 0.047), (0.074, 0.074, 0.067), "bc6c35", "Chestnut bite", 10, 6)
            b.disc((u, v, k + 0.014), 0.071, 0.029, "fbb657", 12, name="Shortbread")
            b.ball((u, v, k + 0.111), (0.026, 0.029, 0.012), "ffcc71", "Almond", 8, 4)


def pour(b, x, y, z, col=GLAZE):
    k = tray(b, x, y, z)
    prior = set(bpy.context.scene.objects)
    teapot(b, 0, 0, k, col, INDIGO, 0.804)
    placement = Matrix.Translation((x, y - 0.08, 0)) @ Matrix.Rotation(-pi / 2, 4, "Z")
    for item in set(bpy.context.scene.objects) - prior:
        item.matrix_world = placement @ item.matrix_basis
    for s in (-1, 1):
        u = x + s * 0.114
        chawan(b, u, y + 0.144, k, 0.487, col, INDIGO)
        b.disc((u, y + 0.144, k + 0.065), 0.065, 0.009, TEA, 16, name="Tea")


def interval():
    b = Block("TeaCakes", "Jasmine")
    pins = [(x, -6.587, 0.316) for x in (-1.183, 0, 1.183)]
    tabletop(b.box((0, -6.771, 0.979), (8.256, 1.173, 0.082), MARBLE, 0.018, "Jade"), 0.064, pins)
    rng = Random(581)
    for i in range(4):
        tin(b, -3.741 + i * 0.313, -6.567, 1.02, i, 1.12)
    for i in range(6):
        tin(b, -3.884 + i * 0.317, -6.944, 1.02, i % 4, 1.512)
    for i in range(3):
        for j in range(4):
            b.disc(
                (3.15 + 0.284 * (i - 1), -6.634, 1.041 + j * 0.082),
                0.127,
                0.071,
                "a77846",
                16,
                name="Steam tier",
                r2=0.139,
            )
            b.disc((3.15 + 0.284 * (i - 1), -6.634, 1.079 + j * 0.082), 0.14, 0.016, BOARDS, 16, name="Bamboo lip")
    for x in (-1.183, 1.183):
        sweets(b, x, -6.587, 1.02, rng, x < 0)
    pour(b, 0, -6.587, 1.02)
    b.save(poses=[HOUSE])


def seating():
    b = Block("TeaTable")
    # Matched pairs of recessed seats. Keep a clear 2.3 m aisle to both side gardens.
    b.spin(
        (0, 0, 0),
        [
            (0, 0),
            (0.409, 0),
            (0.457, 0.048),
            (0.45, 0.095),
            (0.24, 0.168),
            (0.123, 0.297),
            (0.122, 0.493),
            (0.15, 0.561),
            (0.315, 0.659),
            (0, 0.659),
        ],
        WALNUT,
        "Drum",
        20,
    )
    b.disc((0, 0, 0.642), 0.474, 0.071, BRASS, 24, name="Ring")
    b.disc((0, 0, 0.676), 0.719, 0.086, CYPRESS, 40, name="Table", bevel=0.011)
    b.disc((0, 0, 0.726), 0.634, 0.021, MARBLE, 40, name="Inlay", bevel=0.006)
    tabletop(b.disc((0, 0, 0.738), 0.522, 0.018, finish("cloth", "4a8077"), 32, name="Doily"), 0.12, [(0, 0, 0.29)])
    b.barrier((0, 0, 0.366), (1.234, 1.234, 0.732))
    pour(b, 0, 0, 0.747)
    for s in (-1, 1):
        x = s * 0.985
        b.barrier((x, 0, 0.48), (0.603, 0.659, 0.96))
        for side in (-1, 1):
            y = 0.249 * side
            b.box((x - 0.217 * s, y, 0.212), (0.053, 0.064, 0.424), WALNUT, 0.006, "Leg")
            b.box((x + 0.229 * s, y, 0.442), (0.051, 0.064, 0.89), WALNUT, 0.007, "Stile")
            b.box((x, y, 0.199), (0.49, 0.041, 0.039), CHERRY, name="Stretcher")
            b.box((x + 0.03 * s, y, 0.574), (0.468, 0.056, 0.066), CHESTNUT, 0.021, "Arm")
            b.box((x - 0.146 * s, y, 0.464), (0.041, 0.044, 0.197), CHESTNUT, 0.013, "Support")
        b.box((x, 0, 0.378), (0.56, 0.587, 0.085), CHESTNUT, 0.024, "Seat")
        b.box((x, 0, 0.418), (0.482, 0.437, 0.078), finish("cloth", "c58447"), 0.035, "Cushion", segs=3)
        b.box((x + 0.225 * s, 0, 0.693), (0.058, 0.118, 0.416), CYPRESS, 0.009, "Back")
        b.box((x + 0.225 * s, 0, 0.89), (0.059, 0.323, 0.143), CYPRESS, 0.009, "Head")
        b.disc((x + 0.225 * s, 0, 0.87), 0.054, 0.078, BRASS, 20, (0, 90, 0), "Floret")
        b.tube(
            [(x + s * (0.318 - 0.229 * (j / 6) ** 2), j * 0.061, 0.982 - j * j * 0.0024) for j in range(-6, 7)],
            0.037,
            CHERRY,
            "Yoke",
        )
    b.save(
        poses=[
            (HOUSE[0] + s * x, HOUSE[1] + y, HOUSE[2]) for s in (-1, 1) for x, y in ((4.69, -1.677), (6.692, -6.59))
        ]
    )


def shutters():
    b = Block("TeaScreen", "Jasmine")
    for j in range(3):
        x = (j - 1) * 0.778
        for h in (0.137, 1.281):
            b.box((x, 0, h), (0.799, 0.084, 0.061), CHESTNUT, 0.007, "Rail")
        b.wall((x, 0, 0.723), (0.748, 0.039, 1.12), PARCHMENT, name="Leaf")
        b.box((x, 0, 1.417), (0.776, 0.049, 0.045), WALNUT, name="Rail")
        for s in (-1, 1):
            b.label_face("reed" + str(j), (x, 0.023 * s, 0.702), (0, s, 0), 0.742, 1.101)
        for k in range(-3, 4):
            b.box((x + 0.096 * k, 0, 1.354), (0.026, 0.034, 0.118), CHERRY, name="Carving")
    for x in (-1.167, -0.389, 0.389, 1.167):
        b.box((x, 0, 0.717), (0.063, 0.091, 1.486), CHESTNUT, 0.008, "Mount")
        b.box((x, 0, 0.054), (0.091, 0.392, 0.108), WALNUT, 0.01, "Foot")
        b.box((x, 0, 1.46), (0.072, 0.094, 0.059), BRASS, 0.009, "End cap")
    b.save(poses=[(HOUSE[0] + s * 7.106, HOUSE[1] - 4.733, HOUSE[2]) for s in (-1, 1)])
