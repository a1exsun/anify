"""Print master for the municipal reading rooms. Eight spine cuts and a panoramic reading chart."""

from math import cos, sin, pi
from random import Random
from PIL import Image
from paint import Art, Atlas, BONE, BRINE, SUN, FLAME
from botany_art import petal, bloom
from reception_art import fibre

NAVY = "#20354d"
SAGE = "#84b9a4"
PLUM = "#873c47"
MAUVE = "#78517a"
SEA = "#34848b"
SAND = "#d0ab67"
INK = "#1c302c"
CREAM = "#f7e5c0"
GOLD = "#e9b856"
SERIES = [
    ("航海日志", NAVY),
    ("东海鸟类", PLUM),
    ("城与河", SEA),
    ("市井来信", "#94542d"),
    ("花房手记", "#477157"),
    ("铁道志", "#384050"),
    ("云影集", MAUVE),
    ("七月诗", FLAME),
]


def spine(i):
    title, c = SERIES[i]
    a = Art(128, 512, c)
    for y in [23, 39, 384, 392, 472, 483]:
        a.line([(5, y), (125, y)], GOLD, 5)
    for j, k in enumerate(title):
        a.text(64, 212 + 69 * (j - (len(title) - 1) / 2), k, 56, CREAM, "cn")
    a.text(64, 432, f"0{i+1}", 53, GOLD, 4)
    return fibre(a)


def stacks(k):
    rng = Random(581 + k)
    a = Art(1024, 256, "#24191c")
    x = 0
    while x < 1001:
        i = rng.randint(0, 7)
        w = min(rng.randrange(23, 51), 1021 - x)
        h = rng.randrange(166, 254)
        pic = spine(i).image.resize((w, h), Image.Resampling.LANCZOS)
        a.image.paste(pic, (x, 255 - h))
        if rng.randrange(8) == 0:
            a.draw.rectangle((x, 223, x + w, 241), fill=CREAM)
            a.text(x + w / 2, 232, rng.randrange(104, 860), 11, INK, 4)
        x += w + rng.choice([1, 2, 3, 4, 9])
    return a


def panorama():
    a = Art(1024, 512, "#bbd2c1")
    a.disc(718, 227, 158, "#f89b45")
    for j in range(3):
        p = [(x, 278 + 21 * j + 71 * sin(x * 0.013 + j * 1.512) + 16 * cos(x * 0.031)) for x in range(1026)]
        a.draw.polygon(p + [(1024, 511), (0, 511)], ("#90a99d", "#617f7c", "#356464")[j])
    for x, h, w in [(174, 283, 88), (269, 335, 62), (358, 259, 91), (443, 277, 41), (507, 372, 109), (63, 245, 65)]:
        a.draw.rectangle((x, 511 - h, x + w, 511), fill=NAVY)
        for i in range(8):
            for j in range(2):
                a.draw.rectangle(
                    (x + 7 + (w - 9) * j // 2, 528 - h + 24 * i, x - 6 + (w - 7) * (j + 1) // 2, 537 - h + 24 * i),
                    fill=SAND if (j + i + x) % 3 == 0 else "#477379",
                )
    a.draw.rectangle((0, 391, 1023, 511), fill=SEA)
    for i in range(13):
        x = -12 + i * 94
        a.draw.rectangle((x, 350, x + 99, 473), fill=PLUM)
        a.draw.chord((x + 7, 378, x + 86, 512), 180, 360, SEA)
        a.draw.rectangle((x + 7, 442, x + 86, 473), fill=SEA)
    a.line([(0, 349), (1023, 349)], CREAM, 8)
    for i in range(4):
        x = 733 + 60 * i
        a.draw.rectangle((x, 261, x + 55, 334), fill=GOLD)
        a.draw.rectangle((x + 7, 279, x + 49, 308), fill=NAVY)
        a.line([(x, 317), (x + 54, 317)], PLUM, 7)
        for j in [-1, 1]:
            a.disc(x + 28 + j * 16, 335, 7, NAVY)
    for i in range(24):
        x = i * 71 % 1106
        y = 485 + 17 * sin(i * 4.4)
        a.line([(x, y), (x + 65, y)], SAGE, 5)
    for k in range(4):
        x = 580 + 76 * k
        y = 146 - 42 * sin(k * 1.59)
        a.line([(x - 26, y - 17), (x, y), (x + 32, y - 23)], CREAM, 7)
    a.text(17, 21, "PORT MERIDIAN", 55, INK, "book", "lt")
    return fibre(a)


def cover(i):
    t, bg = SERIES[i]
    a = Art(256, 384, bg)
    a.draw.rectangle((8, 8, 247, 375), outline=GOLD, width=3)
    a.text(128, 63, t, 45 if len(t) > 3 else 53, CREAM, "cn")
    if i == 0:
        a.crest(128, 209, 98, GOLD)
        a.line([(127, 112), (127, 214)], CREAM, 4)
        a.draw.polygon([(137, 118), (137, 180), (201, 180)], CREAM)
    elif i == 1:
        a.disc(92, 203, 63, SUN)
        for j in range(3):
            x, y = 96 + j * 40, 241 - 43 * j
            a.draw.polygon([(x - 54, y - 21), (x, y - 4), (x + 46, y - 39), (x + 9, y + 6), (x + 9, y + 23)], CREAM)
    elif i == 2:
        for j in range(5):
            a.draw.rectangle((26 + 41 * j, 113 + (j % 2) * 68, 52 + j * 41, 231), fill=CREAM)
        for j in range(3):
            a.line([(x, 242 + 17 * j + 9 * cos(0.04 * x)) for x in range(27, 223)], GOLD, 6)
    else:
        a.draw.rectangle((34, 123, 222, 259), fill=CREAM)
        a.line([(34, 123), (128, 205), (222, 123)], bg, 6)
        a.disc(128, 205, 22, PLUM)
    a.text(127, 333, "M E R I D I A N", 21, GOLD, 2)
    return fibre(a)


def library():
    s = Atlas("Folio")
    for i in range(8):
        s.place("spine" + str(i), 128 * i, 0, spine(i))
        s.place("shelf" + str(i), 1024 * (i % 2), 512 + 256 * (i // 2), stacks(i))
    s.place("railview", 1024, 0, panorama())
    for i in range(4):
        s.place("cover" + str(i), 256 * i, 1536, cover(i))
    for i, (k, zh, en) in enumerate(
        [
            ("library", "市 立 图 书 馆", "MERIDIAN    PUBLIC    LIBRARY"),
            ("returns", "借 书  /  还 书", "L O A N S     &     R E T U R N S"),
        ]
    ):
        a = Art(1024, 256, NAVY if not i else PLUM)
        a.draw.rectangle((9, 9, 1014, 246), outline=GOLD, width=7)
        a.text(512, 79, zh, 117, CREAM, "cn")
        a.text(512, 195, en, 48, GOLD, 2)
        s.place(k, 1024, 1536 + i * 256, fibre(a))
    a = Art(1024, 128, CREAM)
    a.text(512, 63, "阅 览 室    /    READING   ROOM", 63, BRINE, "cn")
    s.place("study", 0, 1920, a)
    s.save()


if __name__ == "__main__":
    library()
