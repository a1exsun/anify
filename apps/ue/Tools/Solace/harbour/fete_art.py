"""Seafoam, vermilion and ochre. Hand-drawn marks for six independent market stalls."""

from math import sin, cos, pi
from random import Random
from paint import Art, Atlas, BRINE, SUN, FLAME, BONE
from reception_art import fibre
from rail_art import JUNIPER, BLUE, GOLD, INK, CHALK, SAGE
from east_art import SKY, REEF, BLUEBIRD, PEONY, JAM, LAGOON, CORN, HIBISCUS, ORANGE, LIME
from PIL import Image

TANGERINE = "#e95b24"
MELON = "#ffc4a3"
PINE = "#286254"
JULEP = "#139786"
BAY = "#316295"
POPPY = "#df4556"
APRICOT = "#fdc85a"
IRIS = "#714c77"
PLUM = "#841c41"
INKY = "#153449"
PAPER = "#fff3db"

COUNTERS = [
    ("青 柚 果 铺", "GREEN POMELO", PINE, APRICOT),
    ("海 棠 花 房", "CAMELLIA", PLUM, MELON),
    ("潮 间 鲜 鱼", "SHOAL FISH", BLUEBIRD, SKY),
    ("青 丘 菜 店", "PEA & POD", JULEP, CORN),
    ("夏 日 雪 屋", "SUNDAE", POPPY, APRICOT),
    ("港 湾 陶 器", "BAY POTTERY", BAY, PAPER),
]
CARDS = [
    ("青柚", "3.60"),
    ("甜橙", "2.80"),
    ("红苹果", "4.50"),
    ("洋桔梗", "12"),
    ("海棠", "18"),
    ("小苍兰", "15"),
    ("红鲷", "18"),
    ("鲭鱼", "12"),
    ("银鱼", "9.50"),
    ("胡萝卜", "2.80"),
    ("茄子", "3.50"),
    ("番茄", "2.60"),
    ("树莓", "5.50"),
    ("芒果", "6.00"),
    ("薄荷", "5.50"),
    ("茶碗", "22"),
    ("花瓶", "45"),
    ("茶壶", "36"),
]


def fish(a, x, y, k, base, body, warm):
    def path(pts, c):
        a.draw.polygon([(x + u * k, y + v * k) for u, v in pts], fill=c)

    path([(-24, -54), (54, -93), (81, -37)], warm)
    path([(-49, 39), (19, 86), (61, 41)], warm)
    path([(85, 0), (161, -71), (149, 0), (161, 71)], warm)
    path([(-159, 0), (-112, -41), (-47, -65), (21, -57), (84, -25), (103, 0), (58, 41), (-14, 61), (-91, 42)], body)
    path([(-159, 0), (-92, 15), (-7, 26), (59, 11), (103, 0), (58, 41), (-14, 61), (-91, 42)], warm)
    a.disc(x - 103 * k, y - 13 * k, 15 * k, base)
    for j in range(3):
        u = x + k * (j * 41 - 85)
        a.draw.arc((u, y - 43 * k, u + 52 * k, y + 41 * k), -60, 75, fill=base, width=max(2, int(7 * k)))


def logo(i):
    _, _, base, c = COUNTERS[i]
    a = Art(256, 256, base)
    d = a.draw
    a.disc(128, 128, 123, c)
    a.disc(128, 128, 114, base)
    if i == 0:
        a.disc(128, 142, 69, APRICOT)
        a.disc(127, 143, 52, ORANGE)
        a.disc(128, 143, 43, TANGERINE)
        for n in range(8):
            a.line([(128, 143), (128 + 44 * cos(n * pi / 4), 143 + 44 * sin(n * pi / 4))], CORN, 5)
        a.line([(116, 39), (125, 69), (157, 57)], LIME, 12)
    elif i == 1:
        for j in range(9):
            a.disc(128 + 49 * cos(2 * pi * j / 9), 128 + 49 * sin(2 * pi * j / 9), 32, POPPY)
        for j in range(6):
            a.disc(128 + 31 * cos(pi * j / 3), 128 + 31 * sin(pi * j / 3), 23, MELON)
        a.disc(128, 128, 19, APRICOT)
    elif i == 2:
        fish(a, 128, 133, 0.57, base, c, PAPER)
    elif i == 3:
        d.polygon([(77, 194), (49, 147), (50, 81), (113, 92), (139, 164)], fill=LIME)
        d.polygon([(94, 190), (95, 111), (155, 52), (203, 41), (209, 97), (161, 183)], fill=CORN)
        a.line([(108, 211), (135, 126), (176, 72)], base, 9)
    elif i == 4:
        d.polygon([(81, 125), (178, 125), (126, 217)], APRICOT)
        a.disc(128, 97, 45, CORN)
        for j in range(3):
            a.disc(89 + 39 * j, 121, 22, MELON)
        a.disc(128, 48, 17, PLUM)
    else:
        d.polygon(
            [(104, 55), (149, 55), (142, 101), (186, 131), (172, 201), (84, 201), (69, 131), (109, 101)], fill=c
        )
        for j in range(3):
            a.line([(92, 150 + 17 * j), (124, 137 + 17 * j), (161, 150 + 17 * j)], BAY, 8)
    return a


def booth(i):
    cn, en, base, accent = COUNTERS[i]
    a = Art(1024, 256, base)
    a.draw.rounded_rectangle((14, 13, 1009, 242), radius=26, outline=accent, width=7)
    a.image.paste(logo(i).image.resize((194, 194), Image.Resampling.LANCZOS), (47, 31))
    a.text(586, 87, cn, 93, PAPER, "cn")
    a.text(586, 182, en, 57, accent, 2)
    for j in (0, 1, 2):
        a.disc(947, 99 + j * 29, 5, accent)
    return a


def entrance():
    a = Art(1536, 384, BRINE)
    for i in range(-1, 15):
        x = i * 127 - 18
        for j in range(2):
            y = 364 - j * 34
            for r in (44, 52, 60):
                a.draw.arc((x - r, y - r, x + r, y + r), 180, 360, fill=JULEP, width=4)
    fish(a, 231, 192, 1.089, BRINE, SKY, GOLD)
    a.line([(450, 51), (450, 298)], GOLD, 7)
    a.text(909, 117, "海 风 集 市", 148, PAPER, "cn")
    a.text(909, 253, "T I D E   M A R K E T", 72, GOLD, "book")
    a.draw.rounded_rectangle((9, 9, 1526, 374), radius=57, outline=CORN, width=10)
    return fibre(a, 3)


def signs():
    c = Atlas("Fete")
    c.place("market", 0, 0, entrance())
    a = Art(512, 384, BLUE)
    fish(a, 256, 140, 1.29, BLUE, MELON, POPPY)
    a.text(256, 313, "1 9 0 8", 59, BONE, "book")
    c.place("catch", 1536, 0, a)
    for i in range(6):
        c.place("stall" + str(i), 1024 * (i % 2), 384 + 256 * (i // 2), booth(i))
        c.place("mark" + str(i), 256 * i, 1152, logo(i))
    a = Art(512, 256, BLUE)
    a.text(256, 78, "营 业 中", 92, BONE, "cn")
    a.text(256, 185, "O P E N", 61, APRICOT, 2)
    a.draw.rectangle((11, 11, 500, 244), outline=BONE, width=7)
    c.place("open", 1536, 1152, a)
    for j, (text, cost) in enumerate(CARDS):
        _, _, base, accent = COUNTERS[j // 3]
        a = Art(256, 192, PAPER)
        a.text(128, 54, text, 57, base, "cn")
        a.text(128, 132, "$ " + cost, 54, base, 2)
        a.draw.rectangle((6, 6, 249, 185), outline=base, width=7)
        c.place("price" + str(j), 256 * (j % 8), 1408 + j // 8 * 192, a)
    for j in range(3):
        a = Art(512, 256, [BAY, JUNIPER, PEONY][j])
        a.text(255, 79, ["市 集", "茶 室", "水 果"][j], 96, BONE, "cn")
        a.text(255, 187, ["MARKET", "TEA ROOM", "FRUIT"][j], 53, SUN, 2)
        c.place("awning" + str(j), 512 * (1 + j), 1792, a)
    c.save()


if __name__ == "__main__":
    signs()
