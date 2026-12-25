"""A late closing grocer, six drink varieties and two rows of different provisions."""

from math import pi, sin, cos
from random import Random
from atelier import Block, finish, metal, glow, WHITE, CREAM
from mews import address, WALNUT, TOFFEE, BLACK, SAGE, WARM
from tower import STEEL, BRASS, LAMP, SABLE
from terminus import PANE

FERN = "226655"
MINT = "9bceb9"
LACQUER = metal("256356")
MILK = finish("satin", "f2efd6")
CANS = ["e25a16", "c83646", "1399b5", "217d5b", "75243a", "315486"]
SNACKS = ["ed621c", "267662", "875592", "345586", "b63422", "193842", "405454", "d43647"]


def fridge():
    b = Block("ColdCase", "Pantry")
    y = -7.495
    b.wall((0, y, 0.19), (8.119, 0.802, 0.367), FERN, 0.018, "Plinth")
    b.box((0, y - 0.301, 1.301), (8.119, 0.176, 2.534), BLACK, name="Back")
    b.box((0, y, 2.574), (8.119, 0.815, 0.474), LACQUER, 0.028, "Sign tray")
    for i in range(6):
        x = (i - 2.5) * 1.306
        b.label_face("cold", (x, y + 0.411, 2.574), (0, 1, 0), 0.708, 0.432, kind="Glow")
        b.box((x, y + 0.291, 1.334), (1.27, 0.022, 1.962), PANE, name="Glass")
        b.box((x + 0.49, y + 0.342, 1.328), (0.042, 0.103, 0.63), STEEL, 0.012, "Bar")
        b.box((x, y + 0.204, 2.315), (1.227, 0.049, 0.044), LAMP, name="Light")
    for i in range(7):
        x = (i - 3) * 1.306
        b.box((x, y, 1.331), (0.056, 0.761, 2.046), STEEL, name="Mullion")
        b.box((x, y + 0.199, 1.331), (0.077, 0.024, 1.947), LAMP, name="Strip")
    for k in range(5):
        z = 0.413 + 0.386 * k
        b.box((0, y, z - 0.031), (7.796, 0.524, 0.061), MILK, name="Wire tray")
        b.box((0, y + 0.269, z - 0.042), (7.796, 0.013, 0.022), MINT, name="Price rail")
        for j in range(6):
            n = (j + k // 3) % 6
            for i in range(6):
                if (j * 11 + i * 23 + k * 53) % 17 == 5:
                    continue
                x = (j - 2.5) * 1.306 + 0.182 * (i - 2.5)
                h = 0.245 if k < 2 else 0.297
                c = CANS[n]
                b.disc((x, y + 0.084, z + h / 2), 0.077, h, c, 10, name="Drink")
                b.disc((x, y + 0.084, z + h + 0.011), 0.077, 0.022, STEEL, 10, name="Lid", r2=0.064)
                b.label_face("drink" + str(n), (x, y + 0.163, z + h * 0.52), (0, 1, 0), 0.13, 0.185)
    b.barrier((0, y, 1.39), (8.11, 0.762, 2.766))
    b.lamp((0, -6.331, 1.966), 136, 5.409, (0.731, 0.91, 1))
    b.save(poses=[address(5)])


def aisle():
    b = Block("DryGoods", "Pantry")
    rng = Random(31)
    for row, x in enumerate([-1.79, 1.79]):
        y = -4.116
        b.wall((x, y, 0.669), (0.188, 3.19, 1.311), FERN, name="Back")
        b.barrier((x, y, 0.656), (1.009, 3.196, 1.298))
        for s in (-1, 1):
            b.box((x, y + s * 1.591, 0.685), (0.948, 0.049, 1.344), TOFFEE, 0.012, "End cap")
            b.label_face("seal" + str(row * 2 + (s == 1)), (x, y + s * 1.621, 0.787), (0, s, 0), 0.729, 0.729)
            for k in range(4):
                z = 0.169 + 0.361 * k
                b.box((x + 0.262 * s, y, z - 0.028), (0.512, 3.166, 0.056), MILK, 0.009, "Shelf", segs=1)
                b.box((x + 0.523 * s, y, z - 0.028), (0.011, 3.167, 0.024), FERN, name="Stripe")
                for i in range(12):
                    if rng.randrange(19) == 1:
                        continue
                    n = (k * 3 + row * 4 + s + i // 4) % 8
                    h = rng.uniform(0.257, 0.284)
                    X = x + (0.349 - rng.random() * 0.071) * s
                    Y = y + (i - 5.5) * 0.247
                    color = SNACKS[n]
                    b.box((X, Y, z + h * 0.5), (0.158, 0.219, h), color, 0.015, "Box", segs=1)
                    b.label_face("pack" + str(n), (X + s * 0.082, Y, z + h * 0.5), (s, 0, 0), 0.201, h - 0.016)
    for s in (-1, 1):
        x = s * 4.113
        b.box((x, -4.078, 1.819), (0.178, 7.137, 3.05), finish("tile", "91b894"), name="Tiles")
        for y in [-2.193, -5.883]:
            b.box((x - s * 0.126, y, 1.942), (0.083, 2.788, 0.968), WALNUT, 0.022, "Poster")
            b.label_face("snacks" if s < 0 else "fresh", (x - s * 0.171, y, 1.942), (-s, 0, 0), 2.701, 0.858)
        for y in (-1.259, -4.067, -6.868):
            b.box((x - s * 1.107, y, 3.578), (1.911, 0.416, 0.275), LACQUER, name="Pendant")
            b.box((x - s * 1.107, y, 3.429), (1.833, 0.347, 0.042), LAMP, name="Softbox")
    b.save(poses=[address(5)])


def till():
    b = Block("Till", "Pantry")
    # Service is towards the central aisle (-X).
    x, y = 3.225, -1.672
    b.wall((x, y, 0.492), (0.814, 2.323, 0.961), FERN, 0.024, "Desk")
    b.box((x, y, 0.996), (0.916, 2.35, 0.091), TOFFEE, 0.012, "Counter")
    b.label_face("pay", (x - 0.412, y, 0.586), (-1, 0, 0), 1.997, 0.509)
    b.box((x, y, 1.109), (0.506, 0.641, 0.129), BLACK, 0.034, "Drawer")
    b.box((x, y, 1.364), (0.094, 0.561, 0.393), SABLE, 0.023, "Terminal", (0, -12, 0))
    b.label_face("fresh", (x - 0.096, y, 1.353), (-1, 0, 0), 0.498, 0.16)
    b.box((x, y - 0.612, 1.15), (0.224, 0.182, 0.219), MILK, 0.022, "Scanner")
    b.box((x - 0.113, y - 0.612, 1.174), (0.018, 0.119, 0.088), BLACK, 0.008, "Lens")
    b.box((x - 0.124, y - 0.612, 1.182), (0.005, 0.101, 0.009), glow("ff1724"), name="Laser")
    b.box((x, y, 2.544), (0.144, 1.58, 0.526), LACQUER, 0.008, "Sign")
    for s in [-1, 1]:
        b.rod((x, y + 0.519 * s, 2.801), (x, y + 0.519 * s, 3.71), 0.012, BLACK)
        b.label_face("pay", (x + 0.074 * s, y, 2.544), (s, 0, 0), 1.558, 0.379, kind="Glow")
    for i in range(9):
        z = 0.012 + 0.049 * i
        p = -2.036, -1.132
        b.box((*p, z + 0.046), (0.684, 0.491, 0.088), BLACK, name="Basket")
        for s in (-1, 1):
            b.box((p[0], p[1] + s * 0.253, z + 0.144), (0.758, 0.029, 0.231), LACQUER, name="Basket side")
            b.box((p[0] + s * 0.364, p[1], z + 0.144), (0.029, 0.517, 0.231), LACQUER, name="Basket end")
            b.box((p[0], p[1] + s * 0.271, z + 0.261), (0.779, 0.031, 0.023), MINT, name="Lid")
            b.box((p[0] + s * 0.384, p[1], z + 0.261), (0.019, 0.549, 0.023), MINT, name="Lid")
    b.barrier((*p, 0.346), (0.748, 0.537, 0.669))
    b.save(poses=[address(5)])
