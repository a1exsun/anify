"""The Still Lotus tea garden. A waterside scroll, carved signs, labels and folded menus."""

from math import pi, sin, cos
from random import Random
from paint import Art, Atlas
from reception_art import fibre

PAPER = "#f3e5c4"
DUSK = "#193a3c"
WATER = "#a1c5b2"
LAKE = "#427d73"
SILVER = "#abc7b8"
COPPER = "#973f2f"
RED = "#c6472e"
PINK = "#ea8887"
STRAW = "#e8b962"
PINE = "#306152"
WHITE = "#fff3d6"


def petal(a, x, y, u, v, width, c1, c2):
    for s, colour in ((-1, c1), (1, c2)):
        path = []
        for j in range(25):
            t = j / 24
            bend = width * s * sin(pi * t)
            path.append((x + u * t - bend * v, y + v * t + bend * u))
        a.draw.polygon(path, fill=colour)


def lotus(a, x, y, r):
    for i in (0, 1, -1, 2, -2):
        t = i * 0.481
        petal(a, x, y, r * sin(t), -r * cos(t), 0.22, PINK, WHITE)
    for i in (2, -2, 1, -1):
        t = 0.683 * i
        petal(a, x, y, r * 0.87 * sin(t), -r * 0.633 * cos(t), 0.271, RED, PINK)
    a.draw.ellipse((x - r * 0.19, y - r * 0.132, x + r * 0.19, y + r * 0.017), fill=STRAW)


def still():
    a = Art(1536, 640, PAPER)
    r = Random(222)
    a.disc(917, 165, 98, RED)
    for i, color in enumerate(("#cec7a3", "#a4b596", "#809d8b", LAKE, PINE)):
        z = 197 + i * 48
        samples = [
            (
                x,
                z
                + (89 - i * 11) * sin(0.009 * x + 2.05 * i)
                + 18 * sin(0.028 * x + 0.63 * i)
                + 6 * sin(0.057 * x + 0.92 * i)
                + r.uniform(-3, 3),
            )
            for x in range(0, 1541, 4)
        ]
        a.draw.polygon([(0, 456)] + samples + [(1540, 456)], fill=color)
        for k in range(34):
            x, y = r.choice(samples)
            a.line([(x, y + 5), (x, y - 7), (x + 1, y - 9)], color, 3)
    for x, y, l in ((15, 179, 134), (656, 142, 215), (1024, 60, 188), (840, 196, 277), (1287, 186, 245)):
        for j in range(3):
            a.line([(x + 32 * j, y + j * 9), (x + l - 24 * j, y + j * 9)], WHITE, 4 + (j % 2) * 3)
    for i in range(7):
        x, y = 562 - i * 39, 64 + i * 17 + r.randint(-21, 24)
        a.line([(x - 16, y - 4), (x - 5, y - 2), (x, y + 4), (x + 9, y - 4), (x + 17, y - 5)], DUSK, 4)
    d = a.draw
    d.rectangle((0, 371, 1535, 639), fill=WATER)
    for i in range(100):
        x = r.randrange(1536)
        y = r.randrange(372, 638)
        a.line([(x, y), (x + r.randint(21, 109), y)], r.choice((SILVER, WHITE, LAKE)), r.randint(1, 4))
    for i in range(19):
        w = r.randint(41, 137)
        a.line([(917 - w, 372 + i * 6), (917 + w, 372 + i * 6)], WHITE if i % 2 else STRAW, 4)
    # A roofed skiff and a fisherman, with a bobber drawn above its reflection.
    for x, y, s in ((728, 442, 1), (1075, 403, 0.481)):

        def place(u, v):
            return (x + s * u, y + s * v)

        d.polygon(
            [place(*p) for p in ((-146, -36), (-74, -16), (62, -16), (121, -29), (79, 0), (-75, 0))], fill=DUSK
        )
        d.pieslice((x - 72 * s, y - 57 * s, x + 38 * s, y + 24 * s), 180, 360, fill=COPPER)
        d.pieslice((x - 68 * s, y - 55 * s, x - 32 * s, y + 22 * s), 180, 360, fill=DUSK)
        a.disc(x + 56 * s, y - 44 * s, 9 * s, DUSK)
        a.line([place(54, -44), place(54, -16)], DUSK, round(18 * s))
        d.polygon([place(*p) for p in ((33, -49), (53, -62), (71, -51))], fill=STRAW)
        a.line([place(55, -23), place(114, -79), place(173, -89)], DUSK, 3)
        a.line([place(173, -89), place(173, 0)], DUSK)
        a.disc(x + 173 * s, y, 5 * s, RED)
    for i in range(27):
        x = r.choice((r.randrange(460), r.randrange(1090, 1550)))
        y = r.randint(482, 672)
        w = r.randint(45, 119)
        d.ellipse((x - w, y - w * 0.33, x + w, y + w * 0.33), fill=r.choice((DUSK, PINE, LAKE)))
    for x, y, w in (
        (152, 367, 104),
        (342, 499, 119),
        (519, 616, 86),
        (1362, 421, 117),
        (1169, 541, 72),
        (1516, 551, 94),
    ):
        a.line([(x + 26, 640), (x - 5, y + 98), (x, y)], PINE, 7)
        lotus(a, x, y, w)
    for i, letter in enumerate("荷塘清晓"):
        a.text(1427, 56 + 64 * i, letter, 55, DUSK, "cn")
    d.rounded_rectangle((1349, 193, 1392, 235), 6, fill=RED)
    a.text(1370, 212, "莲", 34, WHITE, "cn")
    return fibre(a, 4.1)


TEA = [
    ("桂花乌龙", "OSMANTHUS", "8"),
    ("茉莉银针", "JASMINE", "9"),
    ("云雾绿茶", "GREEN TEA", "7"),
    ("陈年普洱", "PU'ER", "12"),
    ("莲蓉酥", "LOTUS CAKE", "6"),
    ("栗子糕", "CHESTNUT", "5"),
]


def printwork():
    c = Atlas("Jasmine")
    c.place("scroll", 0, 0, still())
    a = Art(512, 640, PAPER)
    a.draw.rectangle((9, 9, 502, 630), outline=PINE, width=8)
    a.text(254, 59, "茶    单", 57, COPPER, "cn")
    a.line([(42, 104), (469, 104)], PINE, 4)
    for i, (name, en, price) in enumerate(TEA):
        y = 149 + i * 80
        a.text(52, y, name, 39, DUSK, "cn", "lm")
        a.text(54, y + 33, en, 24, LAKE, 4, "lm")
        a.text(449, y + 6, "$ " + price, 39, COPPER, 4, "rm")
    c.place("menu", 1536, 0, fibre(a))
    a = Art(1280, 320, DUSK)
    for d, col, w in ((3, STRAW, 16), (26, STRAW, 4)):
        a.draw.rounded_rectangle((d, d, 1280 - d, 320 - d), radius=24, outline=col, width=w)
    a.text(640, 133, "清   莲   茶   寮", 157, WHITE, "cn")
    a.text(640, 251, "S T I L L    L O T U S      •      T E A    H O U S E", 41, STRAW, "book")
    lotus(a, 136, 212, 111)
    lotus(a, 1144, 212, 111)
    c.place("lotus", 0, 640, fibre(a))
    for k, word in enumerate("茶点"):
        a = Art(320, 320, COPPER)
        for d, col in ((12, STRAW), (18, COPPER), (26, STRAW), (29, COPPER)):
            a.disc(160, 160, 160 - d, col)
        a.text(160, 153, word, 202, WHITE, "cn")
        c.place("seal" + str(k), 1280 + 320 * k, 640, a)
    for i, (name, en, col) in enumerate(
        zip(
            ("茉莉", "桂花", "云雾", "普洱"), ("JASMINE", "OSMANTHUS", "GREEN", "PU'ER"), (PINE, COPPER, LAKE, DUSK)
        )
    ):
        a = Art(256, 320, col)
        a.draw.rectangle((12, 13, 243, 306), outline=STRAW, width=5)
        a.disc(128, 88, 52, PAPER)
        petal(a, 101, 115, 41, -71, 0.188, PINE, LAKE)
        petal(a, 101, 115, 66, -34, 0.172, DUSK, PINE)
        a.text(128, 192, name, 83, WHITE, "cn")
        a.text(128, 268, en, 29, STRAW, 4)
        c.place("tea" + str(i), i * 256, 960, fibre(a))
    a = Art(1024, 320, LAKE)
    for i in range(11):
        for j in range(5):
            x = 100 * i + (j % 2) * 50
            y = 77 * j
            a.draw.arc((x - 50, y - 65, x + 50, y + 65), 7, 173, fill=DUSK, width=12)
            a.draw.arc((x - 50, y - 60, x + 50, y + 59), 7, 173, fill=SILVER, width=5)
    c.place("wave", 1024, 960, a)
    for i in range(4):
        a = Art(512, 768, PAPER)
        r = Random(i * 133)
        for j in range(6):
            x = r.randint(-20, 512)
            dx = r.randint(-37, 94)
            colour = SILVER if j < 2 else WATER if j < 4 else PINE
            for k in range(5):
                y = 732 - k * 162 + r.randint(-21, 21)
                x += dx
                a.line([(x, y - 163), (x - dx, y + 14)], colour, 14 + j)
                a.line([(x - dx - 10, y + 1), (x - dx + 10, y - 2)], DUSK, 4)
                if k % 2:
                    s = r.choice((-1, 1))
                    a.line([(x - dx, y), (x + 114 * s, y - 93)], colour, 5)
                    for h in range(6):
                        petal(
                            a,
                            x + 18 * s * h,
                            y - 16 * h,
                            s * r.uniform(35, 134),
                            r.uniform(-110, 121),
                            0.101,
                            colour,
                            LAKE,
                        )
        c.place("reed" + str(i), i * 512, 1280, fibre(a, 4))
    c.save()


if __name__ == "__main__":
    printwork()
