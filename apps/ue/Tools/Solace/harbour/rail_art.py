"""Railway graphics drawn for the moving Tide Line. Ivory numerals on a marine enamel dial."""

from math import sin, cos, pi
from random import Random
from PIL import Image, ImageDraw
import numpy as np
from paint import Art, Atlas, BONE, SUN, FLAME
from reception_art import fibre
from store_art import wall
from pavers import grain

JUNIPER = "#16544f"
BLUE = "#194963"
GOLD = "#f6ca72"
INK = "#193539"
SAGE = "#79b6a3"
PINK = "#df674e"
CHALK = "#ffeac5"
PERSIMMON = "#c9432e"


def wheels(a, x, y, r, color):
    # Winged wheel, with the short spokes repeating the Meridian wake.
    a.disc(x, y, r * 0.576, color)
    a.disc(x, y, r * 0.469, JUNIPER)
    a.disc(x, y, r * 0.192, color)
    for j in range(8):
        c = cos(pi * j / 4)
        s = sin(pi * j / 4)
        a.line(
            [(x + r * c * 0.125, y + r * s * 0.125), (x + r * c * 0.49, y + r * s * 0.49)],
            color,
            max(2, int(r * 0.044)),
        )
    for q in (-1, 1):
        for k in range(3):
            left = x + r * q * 0.46
            tip = x + r * q * (1.31 - 0.181 * k)
            top = y + r * (k * 0.168 - 0.226)
            a.draw.polygon(
                [
                    (left, top),
                    (tip, top - 0.041 * r),
                    (tip - q * 0.1 * r, top + 0.092 * r),
                    (left, top + 0.128 * r),
                ],
                fill=color,
            )


def hours():
    a = Art(1024, 1024, JUNIPER)
    for r, c in [
        (507, GOLD),
        (497, INK),
        (478, CHALK),
        (469, JUNIPER),
        (463, BONE),
        (421, GOLD),
        (413, BONE),
        (310, GOLD),
        (306, BONE),
    ]:
        a.disc(512, 512, r, c)

    def pt(t, r):
        return 512 + r * sin(t), 512 - r * cos(t)

    for j in range(60):
        t = j * pi / 30
        wide = j % 5 == 0
        a.line([pt(t, 457), pt(t, 421 if wide else 434)], INK, 12 if wide else 5)
        if wide:
            x, y = pt(t, 364)
            a.text(x, y, str((j // 5) or 12), 89, INK, "book")
            a.disc(*pt(t, 308), 9, JUNIPER)
    a.text(512, 306, "MERIDIAN", 63, INK, "book")
    a.text(512, 366, "M U N I C I P A L", 25, JUNIPER, 2)
    a.disc(512, 661, 68, JUNIPER)
    wheels(a, 512, 661, 70, SUN)
    a.text(512, 759, "1 9 2 8", 33, INK, 2)
    return fibre(a)


def line(cn, en, w, colour=JUNIPER, arrow=None):
    a = Art(w, 256, colour)
    a.draw.rounded_rectangle((9, 9, w - 10, 246), radius=25, outline=CHALK, width=5)
    if arrow is not None:
        a.arrow(w - 107, 125, arrow, GOLD, 56)
    else:
        for x in (45, w - 45):
            for y in (42, 214):
                a.disc(x, y, 7, GOLD)
    x = w / 2 - (63 if arrow is not None else 0)
    a.text(x, 89, cn, 96 if w >= 768 else 75, BONE, "cn")
    a.text(x, 187, en, 43 if w >= 768 else 33, GOLD, 2)
    return fibre(a)


def ballast():
    rng = Random(227)
    a = Art(512, 512, "#463b3a")
    for i in range(4800):
        x, y = rng.randint(-4, 516), rng.randint(-4, 516)
        r = rng.uniform(2.1, 12.4)
        c = rng.randint(72, 138)
        a.draw.polygon(
            [(x + r * sin(t * pi / 2.5), y + r * 0.7 * cos(t * pi / 2.5)) for t in range(5)],
            fill=(c + 14, c + 4, c),
            outline=(53, 44, 39),
        )
    return grain(a.image, (13, 5, 4, 3, 2, 1))


def roof():
    a = Art(512, 512, JUNIPER)
    rng = Random(3304)
    for j in range(8):
        x = j * 64
        a.draw.rectangle(
            (x, 0, x + 62, 512), fill=(rng.randint(44, 77), rng.randint(127, 153), rng.randint(117, 135))
        )
        a.line([(x + 3, 0), (x + 3, 512)], "#9ec99c", 4)
        a.line([(x + 59, 0), (x + 59, 512)], "#346457", 5)
        for y in (16, 262, 496):
            a.disc(x + 8, y, 4, "#214949")
            a.disc(x + 8, y - 1, 3, GOLD)
    return grain(a.image, (3, 5, 4, 3, 5, 7))


def express():
    a = Art(1024, 512, JUNIPER)
    wheels(a, 184, 248, 116, GOLD)
    a.line([(346, 86), (346, 426)], SAGE, 5)
    a.text(674, 193, "钟 楼 站", 128, CHALK, "cn")
    a.text(675, 337, "CLOCK STATION", 65, GOLD, 2)
    a.draw.rounded_rectangle((14, 14, 1009, 496), radius=34, outline=CHALK, width=8)
    return a


def glass():
    # Paint an upward-looking reflection on the barrel vaults.
    a = Art(512, 512, "#71b4be")
    for j in range(512):
        k = j / 511
        a.line([(0, j), (511, j)], (round(64 + 89 * k), round(117 + 104 * k), round(134 + 95 * k)), 1)
    for i in (50, 100, 674, 760, 784):
        a.line([(i - 213, 511), (i + 190, 0)], "#b3dce4", 12)
    a.draw.rectangle((1, 1, 510, 510), outline="#446065", width=5)
    a.draw.rectangle((6, 6, 504, 504), outline="#9ad0d0", width=4)
    return fibre(a, 3)


def rail():
    sheet = Atlas("Rail")
    sheet.place("clock", 0, 0, hours())
    sheet.place("tiles", 1024, 0, roof())
    sheet.place("brick", 1536, 0, wall())
    sheet.place("grit", 1024, 512, ballast())
    sheet.place("vault", 1536, 512, glass())
    sheet.place("station", 0, 1024, express())
    a = Art(512, 512, JUNIPER)
    a.disc(256, 256, 247, CHALK)
    a.disc(256, 256, 231, JUNIPER)
    wheels(a, 256, 251, 165, GOLD)
    a.text(256, 409, "1   9   2   8", 43, CHALK, 2)
    sheet.place("wheel", 1024, 1024, a)
    a = Art(512, 512, BLUE)
    a.disc(256, 256, 245, BONE)
    a.disc(256, 256, 218, BLUE)
    a.text(256, 255, "4.8", 179, BONE, 2)
    sheet.place("height", 1536, 1024, a)
    sheet.place("east", 0, 1536, line("钟楼站", "CLOCK STATION", 1024))
    sheet.place("west", 1024, 1536, line("云帆公园", "SAIL PARK", 1024))
    sheet.place("solar", 0, 1792, line("日 光 路", "SOLAR ROAD", 512, BLUE))
    sheet.place("lyre", 512, 1792, line("琴 叶 巷", "LYRE LANE", 512, BLUE))
    sheet.place("loop", 1024, 1792, line("钟楼环线", "CLOCK LOOP", 512))
    sheet.place("date", 1536, 1792, line("东 高 架", "EAST VIADUCT", 512))
    sheet.save()


if __name__ == "__main__":
    rail()
