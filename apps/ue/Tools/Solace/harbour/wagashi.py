"""Small confections, tea caddies, window seats and gift wrapping at Ume."""

from math import cos, sin, pi
from atelier import Block, finish, metal, glow, tabletop
from yama import WEST, DECK, WALNUT, TEAK, LOQUAT, PINE, BAMBOO, ROSE, LAMP, WHITE, CROWN, BRASS, BRONZE, CAST
from shopfront import glass

RUBY = finish("oak", "a02e23")
LACQUER = finish("satin", "581628")
HONEY = finish("oak", "ffbf65")
MILK = finish("cloth", "ffead1")
LIME = finish("cloth", "bdcf76")
DARK = finish("cloth", "6a1a24")
CARAMEL = "e07223"
SAKURA = "ff9caa"
BISCUIT = "eda84c"
PLUM = "972448"
SAGE = "88bc55"
RICE = "fff1d9"
NEW = finish("tile", "1b5351")
MINT = "9ed989"
TOP = 0.99
Y = -1.832
SERVE = 1.071


def stamp(b, x, y, z, r, c):
    for i in range(5):
        a = i * pi * 0.4
        b.disc((x + r * 0.56 * cos(a), y + r * 0.56 * sin(a), z), 0.432 * r, 0.002, c, 8, name="Blossom")
    b.disc((x, y, z + 0.0015), 0.199 * r, 0.002, WHITE, 8, name="Pollen")


def plum(b, x, y, z):
    # Fluted flower mould and toasted crown. The rim lifts away from the rice paper.
    pts = []
    faces = []
    for q, (r, h) in enumerate(
        [(0.054, 0), (0.065, 0.006), (0.069, 0.029), (0.064, 0.034), (0.048, 0.041), (0.003, 0.042)]
    ):
        for k in range(30):
            a = k * pi / 15
            d = r * (1 + 0.093 * sin(5 * a))
            pts.append((x + cos(a) * d, y + sin(a) * d, z + h))
            if q:
                i = q * 30 + k
                j = q * 30 + (k + 1) % 30
                faces.append((i - 30, j - 30, j, i))
    faces.append(tuple(reversed(range(30))))
    faces.append(tuple(range(150, 180)))
    b.mesh(pts, faces, BISCUIT, "Plum cake", True)
    stamp(b, x, y, z + 0.043, 0.033, PLUM)


def parcel(b, x, y, z, j):
    b.box((x, y, z + 0.062), (0.292, 0.226, 0.124), LACQUER, 0.009, "Carton", segs=1)
    b.box((x, y, z + 0.119), (0.304, 0.236, 0.064), [ROSE, MILK, LIME][j % 3], 0.009, "Cover", segs=1)
    b.label_face("Wrap", (x, y, z + 0.152), (0, 0, 1), 0.232, 0.295, rotate=-90)
    b.box((x, y, z + 0.077), (0.041, 0.242, 0.155), MILK, name="Wrapper")
    b.box((x, y, z + 0.076), (0.309, 0.029, 0.159), RUBY, name="Tie")
    b.disc((x, y, z + 0.158), 0.034, 0.009, BRASS, 12, name="Seal")


def display():
    b = Block("Wagashi", "Yama")
    b.wall((0, Y, (TOP + DECK) / 2), (4.672, 0.845, TOP - DECK), WALNUT, 0.036, "Base")
    for s in (-1, 1):
        b.box((0, Y + s * 0.423, 0.588), (4.508, 0.033, 0.558), RUBY, name="Front")
        for x in (-1.76, -1.173, -0.587, 0, 0.587, 1.173, 1.76):
            b.box((x, Y + s * 0.454, 0.59), (0.069, 0.042, 0.661), BRASS, name="Band")
    tabletop(b.box((0, Y, TOP - 0.044), (4.777, 0.984, 0.088), CROWN, 0.018, "Counter"), 0.087)
    for s in (-1, 1):
        for t in (-1, 1):
            b.rod((2.285 * s, Y + 0.403 * t, TOP), (2.285 * s, Y + 0.403 * t, 1.507), 0.027, BRASS, "Post")
        b.box((0, Y + s * 0.408, 1.503), (4.615, 0.016, 0.017), BRASS, name="Crown")
        if s < 0:
            b.box((0, Y + s * 0.405, 1.481), (4.523, 0.011, 0.013), LAMP, name="Strip")
        glass(b, (s * 2.285, Y, 1.243), (s, 0, 0), 0.806, 0.49)
    glass(b, (0, Y + 0.403, 1.243), (0, 1, 0), 4.566, 0.49)
    glass(b, (0, Y, 1.502), (0, 0, 1), 4.603, 0.827)
    b.barrier((0, Y, 1.238), (4.621, 0.85, 0.487))
    for j in range(4):
        x = (j - 1.5) * 1.106
        b.box((x, Y, 1.028), (0.991, 0.686, 0.076), PINE if j % 2 else LACQUER, 0.021, "Tray")
        for s in (-1, 1):
            b.box((x, Y + s * 0.333, 1.074), (0.986, 0.019, 0.043), BRASS, name="Brim")
            b.box((x + s * 0.485, Y, 1.074), (0.019, 0.671, 0.043), BRASS, name="Brim")
        pad = b.box((x, Y, 1.068), (0.93, 0.611, 0.006), MILK if j != 2 else DARK, name="Paper")
        if j == 0:
            sites = [(x + (k - 1.5) * 0.206, Y + (i - 1) * 0.175, 0.058) for i in range(3) for k in range(4)]
            tabletop(pad, 0.066, sites)
            for u, v, _ in sites:
                plum(b, u, v, SERVE)
        if j == 1:
            tabletop(pad, 0.046)
            for k in range(6):
                u = x + (k - 2.5) * 0.139
                b.rod((u, Y - 0.194, 1.128), (u, Y + 0.262, 1.128), 0.006, TEAK, "Pick", 6)
                for i, c in enumerate([SAGE, RICE, SAKURA]):
                    b.ball((u, Y - 0.162 + i * 0.116, 1.129), (0.062, 0.06, 0.058), c, "Dango", 12, 7)
        if j == 2:
            sites = [(x + (k - 1.5) * 0.209, Y + (i - 1) * 0.179, 0.061) for i in range(3) for k in range(4)]
            tabletop(pad, 0.051, sites)
            for u, v, _ in sites:
                b.disc((u, v, 1.081), 0.084, 0.017, "325234", 8, name="Leaf")
                b.spin(
                    (u, v, 1.089),
                    [
                        (0, 0),
                        (0.048, 0),
                        (0.072, 0.018),
                        (0.073, 0.043),
                        (0.068, 0.077),
                        (0.054, 0.095),
                        (0.034, 0.104),
                        (0, 0.107),
                    ],
                    LIME,
                    "Daifuku",
                    12,
                )
                b.ball((u + 0.009, v, 1.196), (0.013, 0.01, 0.004), WHITE, "Sugar", 6, 4)
        if j == 3:
            tabletop(pad, 0.046)
            for k in range(5):
                for l in range(3):
                    u = x + (k - 2) * 0.17
                    v = Y + (l - 1) * 0.187
                    b.box((u, v, 1.123), (0.126, 0.145, 0.104), DARK, 0.007, "Yokan", segs=1)
                    b.box((u, v, 1.168), (0.127, 0.146, 0.022), PLUM, 0.006, "Syrup", segs=1)
                    stamp(b, u, v, 1.18, 0.021, CARAMEL)
                    b.box((u - 0.031, v, 1.128), (0.018, 0.151, 0.112), MILK, name="Band")
    b.box((0, Y + 0.464, 0.613), (1.132, 0.068, 0.513), WALNUT, 0.035, "Badge")
    b.label_face("Tag0", (0, Y + 0.501, 0.614), (0, 1, 0), 1.049, 0.471)
    b.save(poses=[WEST])


def sales():
    b = Block("UmeHouse", "Yama")
    for s in (-1, 1):
        x = s * 2.224
        b.wall((x, -3.594, 0.521), (1.778, 0.593, 0.873), RUBY, 0.018, "Drawer")
        b.box((x, -3.584, 0.98), (1.797, 0.651, 0.068), HONEY, 0.014, "Board")
        b.box((x, -3.86, 1.797), (1.774, 0.125, 1.717), WALNUT, name="Back")
        for k in range(3):
            z = 1.014 + k * 0.537
            b.box((x, -3.64, z + 0.519), (1.831, 0.482, 0.042), TEAK, 0.009, "Rack")
            b.box((x, -3.421, z + 0.488), (1.696, 0.016, 0.026), LAMP, name="Glow")
            for t in (-1, 1):
                b.box((x + t * 0.861, -3.658, z + 0.259), (0.064, 0.461, 0.504), TEAK, name="Side")
            for i in range(4):
                u = x + (i - 1.5) * 0.378
                v = -3.584
                if k == 1:
                    b.disc(
                        (u, v, z + 0.173),
                        0.142,
                        0.347,
                        [LACQUER, BRONZE, LACQUER, PINE][i],
                        16,
                        bevel=0.009,
                        name="Caddy",
                    )
                    b.disc((u, v, z + 0.337), 0.147, 0.042, BRASS, 16, name="Lid")
                    b.label_face("Tag0", (u, v + 0.144, z + 0.171), (0, 1, 0), 0.164, 0.081)
                else:
                    for j in range(1 + (i + k) % 3):
                        parcel(b, u, v, z + j * 0.161, j + k)
        # Storefront benches flank the central passage.
        b.wall((x, 3.311, 0.261), (2.102, 0.756, 0.361), WALNUT, 0.029, "Chest")
        for i, c in enumerate([ROSE, MILK, ROSE]):
            b.box((x + (i - 1) * 0.678, 3.322, 0.496), (0.635, 0.703, 0.115), c, 0.045, "Cushion")
        b.wall((x, 2.083, 0.367), (0.681, 0.47, 0.521), WALNUT, 0.014, "Table")
        tabletop(b.box((x, 2.083, 0.649), (1.688, 0.688, 0.062), HONEY, 0.021, "Top"), 0.069)
        b.barrier((x, 2.083, 0.622), (1.633, 0.641, 0.066))
        for j in range(2):
            parcel(b, x - 0.522, 2.083, 0.68 + 0.161 * j, 1)
        for t in (-0.048, 0.427):
            b.spin(
                (x + t, 2.083, 0.68),
                [
                    (0, 0),
                    (0.046, 0),
                    (0.071, 0.012),
                    (0.102, 0.024),
                    (0.107, 0.034),
                    (0.099, 0.035),
                    (0.062, 0.022),
                    (0, 0.019),
                ],
                CAST,
                "Saucer",
                16,
            )
            plum(b, x + t, 2.083, 0.701)
            b.disc((x + t, 2.272, 0.765), 0.069, 0.17, MILK, 16, bevel=0.012, name="Tea cup")
            b.disc((x + t, 2.272, 0.85), 0.059, 0.003, "a96c22", 16, name="Tea")
    b.box((0, -3.846, 2.269), (1.946, 0.122, 1.945), WALNUT, 0.037, "Frame")
    b.label_face("Menu", (0, -3.781, 2.269), (0, 1, 0), 1.829, 1.829)
    b.lamp((0, -2.718, 2.133), 32, 2.896, (1, 0.812, 0.591))
    b.save(poses=[WEST])
