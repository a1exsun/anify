"""Painted glass, floor mosaics, and the herbarium of the meridian gardens."""

from math import cos, sin, pi
from random import Random
from paint import Art, Atlas, BRINE, BONE, SUN
from reception_art import fibre

INK = "#112f31"
VINE = "#206253"
PINK = "#f17460"
MINT = "#84c9ad"
LIME = "#c1d37d"
CREAM = "#fef0ce"
LEAF = "#629945"
SKY = "#4ea3ab"
PAPER = "#f9dfa7"
RUST = "#b4432e"
NAMES = [
    ("棕 榈", "Fan Palm", "Trachycarpus"),
    ("兰 花", "Moth Orchid", "Phalaenopsis"),
    ("香 橙", "Sweet Orange", "Citrus"),
    ("鹤 望 兰", "Bird of Paradise", "Strelitzia"),
]


def petal(a, x, y, t, u, w, bg, vein=None):
    pts = []
    for i in range(64):
        phase = i * pi / 32
        l = u * (1 - cos(phase)) * 0.5
        r = w * sin(phase) * (0.32 + 0.38 * l / u)
        pts.append((x + cos(t) * l - sin(t) * r, y + sin(t) * l + cos(t) * r))
    a.draw.polygon(pts, bg)
    if vein:
        a.line([(x, y), (x + cos(t) * u * 0.82, y + sin(t) * u * 0.82)], vein, 2)


def bloom(a, x, y, u, bg):
    for i in range(5):
        petal(a, x, y, i * pi * 0.4 - 0.32, u, 0.635 * u, bg, CREAM)
    a.disc(x, y, u * 0.259, PINK)
    a.disc(x + 1, y - 3, u * 0.13, SUN)


def plate(j):
    a = Art(512, 768, CREAM)
    a.draw.rectangle((12, 12, 499, 755), outline=INK, width=6)
    a.draw.rectangle((21, 21, 490, 746), outline=VINE, width=2)
    a.text(256, 66, "M E R I D I A N    /    F L O R A     •     0" + str(j + 1), 21, VINE, 2)
    a.disc(256, 314, 195, (MINT, "#76a69c", "#d9ca83", "#9dc1cc")[j])
    rng = Random(58 + j)
    if j == 0:
        for x, y, r, h in [(231, 312, 171, -1.891), (322, 373, 131, -0.93), (160, 402, 108, -2.408)]:
            a.line([(247, 533), (x, y)], VINE, 11)
            for k in range(-10, 11):
                petal(
                    a,
                    x,
                    y,
                    h + k * 0.212,
                    r * rng.uniform(0.858, 1.13),
                    r * 0.182,
                    rng.choice([VINE, INK, LEAF]),
                    LIME,
                )
    if j == 1:
        for k in range(9):
            petal(a, 273, 519, -1.47 + (k - 4) * 0.328, rng.randint(113, 198), 68, VINE if k % 2 else INK, LEAF)
        for d in [0, 79]:
            pts = [(275 + 0.381 * y - 0.00213 * y * y + d, 520 - y) for y in range(362 - d)]
            a.line(pts, VINE, 10)
            for i in range(3):
                x, y = pts[142 + i * 69 - d // 2]
                bloom(a, x + (-1 if i % 2 else 1) * 53, y + 8, 57, CREAM if d else "#f4bcc1")
            for x, y in pts[-60::24]:
                a.disc(x, y, 14, LIME)
    if j == 2:
        a.line([(111, 513), (204, 372), (206, 263), (359, 181)], VINE, 12)
        for x, y, t in [
            (209, 398, -2.44),
            (183, 438, -0.12),
            (212, 332, -1.909),
            (232, 268, -0.014),
            (321, 214, -1.86),
            (208, 276, -2.679),
        ]:
            petal(a, x, y, t, 129, 72, INK if x % 2 else VINE, LEAF)
        for x, y in [(152, 357), (302, 397), (359, 238)]:
            a.disc(x, y, 71, "#ed841d")
            a.draw.arc((x - 57, y - 62, x + 57, y + 52), 207, 285, SUN, 10)
            for i in range(76):
                t = i * 0.972
                l = rng.uniform(9, 61)
                a.disc(x + l * cos(t), y + l * sin(t), 2, rng.choice([RUST, SUN]))
            petal(a, x, y - 66, -0.824, 61, 29, VINE, MINT)
    if j == 3:
        for j0 in range(6):
            petal(a, 227, 531, -2.589 + 0.421 * j0, rng.randrange(171, 280), 74, INK if j0 % 2 else VINE, MINT)
        for x, y in ((187, 275), (293, 355)):
            a.line([(x - 44, 522), (x, y)], VINE, 13)
            for i in range(3):
                petal(a, x + 23, y, -2.16 + 0.398 * i, 139 - 13 * i, 36, "#f57c21" if i % 2 else SUN)
            petal(a, x + 19, y, -0.714, 94, 34, "#5767ae")
            petal(a, x - 6, y, -0.138, 160, 51, INK, PINK)
    zh, en, latin = NAMES[j]
    a.text(256, 582, zh, 54, INK, "cn")
    a.text(256, 651, en, 47, VINE, "book")
    a.text(256, 708, latin.upper(), 23, RUST, 4)
    return fibre(a)


def mosaic():
    a = Art(1024, 1024, INK)
    for r, col in [(510, SUN), (502, VINE), (464, INK), (451, PAPER), (432, VINE), (403, INK)]:
        a.disc(512, 512, r, col)
    for i in range(12):
        t = i * pi / 6
        petal(a, 512, 512, t + 0.262, 389, 103, MINT)
        petal(a, 512, 512, t, 415, 137, SUN, INK)
        petal(a, 512 + 129 * cos(t), 512 + 129 * sin(t), t, 237, 81, CREAM)
        for j in range(4):
            u = t + j * pi / 24
            a.disc(512 + 484 * cos(u), 512 + 484 * sin(u), 11, PAPER)
    for r, col in [(196, VINE), (177, SUN), (161, INK), (148, VINE)]:
        a.disc(512, 512, r, col)
    bloom(a, 512, 512, 137, CREAM)
    return fibre(a)


def garden():
    s = Atlas("Botany")
    for i in range(4):
        s.place("plant" + str(i), 512 * i, 0, plate(i))
    s.place("rose", 0, 768, mosaic())
    for i, (key, line, eng) in enumerate(
        [
            ("gate", "琉 璃 花 房", "THE   GLASS   GARDEN"),
            ("library", "市 立 图 书 馆", "MERIDIAN    LIBRARY"),
            ("lane", "海 风 集 市", "TIDE   MARKET"),
            ("rail", "钟 楼 站", "CLOCK   STATION"),
        ]
    ):
        a = Art(1024, 256, INK)
        a.draw.rectangle((10, 10, 1013, 245), outline=SUN, width=6)
        a.text(512, 86, line, 113, CREAM, "cn")
        a.text(512, 194, eng, 56, MINT, 2)
        s.place(key, 1024, 768 + i * 256, fibre(a))
    for i, (key, line, eng) in enumerate(
        [
            ("orchard", "柑 橘 园", "ORCHARD"),
            ("palm", "棕 榈 厅", "PALM   HALL"),
            ("entry", "自 由 参 观", "FREE   ENTRY"),
            ("steps", "空 中 步 道", "SKY   WALK"),
        ]
    ):
        a = Art(512, 256, PAPER)
        a.draw.rectangle((9, 9, 502, 246), outline=VINE, width=8)
        a.text(256, 83, line, 90, INK, "cn")
        a.text(256, 190, eng, 44, VINE, 2)
        s.place(key, 512 * i, 1792, a)
    s.save()


if __name__ == "__main__":
    garden()
