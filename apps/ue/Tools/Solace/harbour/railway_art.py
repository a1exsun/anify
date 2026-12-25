"""Paint for the Clock Loop carriages and genuine passenger hall furnishings."""

from math import sin, cos, pi
from random import Random
import numpy as np
from PIL import Image
from paint import Art, Atlas, BONE, SUN, FLAME, BRINE
from reception_art import fibre
from rail_art import wheels, JUNIPER, BLUE, GOLD, INK, SAGE, PINK, CHALK, PERSIMMON

YELLOW = "#ffcc59"
NIGHT = "#162b37"
SKY = "#458690"
OCEAN = "#66c5c1"
STEEL = "#839296"


def windows(seed):
    rng = Random(seed + 142)
    a = Art(512, 256, SKY)
    d = a.draw
    for j in range(256):
        a.line([(0, j), (511, j)], tuple(int(v * (1 - j / 430)) for v in (99, 165, 184)), 1)
    d.rectangle((0, 165, 512, 256), fill=BLUE)
    for j in range(4):
        x = j * 153 - 34
        d.rounded_rectangle((x - 27, 142, x + 72, 260), radius=22, fill=INK, outline=SKY, width=6)
        d.rounded_rectangle((x - 24, 146, x + 69, 183), radius=14, fill=SAGE)
    for x in (75, 414):
        a.line([(x, 0), (x, 255)], STEEL, 8)
    a.line([(10, 20), (501, 20)], STEEL, 9)
    for x in (141, 229, 311):
        a.line([(x, 18), (x + 1, 55)], NIGHT, 6)
        d.ellipse((x - 14, 51, x + 14, 79), outline=CHALK, width=5)
    from PIL import ImageDraw

    layer = ImageDraw.Draw(a.image, "RGBA")
    layer.rectangle((0, 0, 512, 256), fill=(75, 161, 181, 81))
    for j in range(3):
        x = rng.randrange(62, 674)
        w = rng.randrange(28, 121)
        layer.polygon(
            [(x, 0), (x + w, 0), (x + w - 169, 256), (x - 169, 256)], fill=(218, 247, 253, rng.randrange(24, 75))
        )
    d.line([(256, 0), (256, 255)], fill=INK, width=8)
    d.rounded_rectangle((4, 4, 507, 251), radius=15, outline=NIGHT, width=13)
    return a


def coach():
    a = Art(1024, 256, JUNIPER)
    a.text(167, 123, "04", 153, BONE, 2)
    a.line([(305, 26), (305, 227)], GOLD, 7)
    a.text(654, 79, "钟 楼 环 线", 111, CHALK, "cn")
    a.text(655, 192, "C L O C K    L O O P", 52, GOLD, 2)
    return a


def network():
    a = Art(1024, 1024, CHALK)
    d = a.draw
    a.text(46, 72, "城际线路图", 56, JUNIPER, "cn", "lm")
    a.text(972, 72, "REGIONAL RAIL", 44, BLUE, "book", "rm")
    d.rectangle((0, 133, 1024, 878), fill="#c9e2d3")
    for j in range(24):
        u = -93 + 61 * j
        a.line([(u, 135), (u - 213, 877)], BONE, 12 if j % 3 else 22)
    for j in range(8):
        u = 167 + j * 94
        a.line([(0, u), (1024, u - 12)], BONE, 9)
    d.polygon(
        [
            (0, 131),
            (172, 131),
            (83, 294),
            (171, 481),
            (349, 616),
            (515, 623),
            (570, 761),
            (767, 693),
            (961, 748),
            (1024, 709),
            (1024, 879),
            (0, 879),
        ],
        fill=OCEAN,
    )
    a.line([(42, 622), (465, 828)], BONE, 8)
    a.line([(967, 276), (719, 535), (356, 535), (178, 359)], INK, 34)
    a.line([(967, 276), (719, 535), (356, 535), (178, 359)], YELLOW, 22)
    loop = [
        (303, 303),
        (397, 204),
        (717, 204),
        (856, 342),
        (856, 583),
        (738, 688),
        (461, 688),
        (303, 533),
        (303, 303),
    ]
    a.line(loop, INK, 32)
    a.line(loop, PERSIMMON, 21)
    for j, (x, y, cn, en) in enumerate(
        [
            (303, 331, "钟楼站", "CLOCK STN"),
            (514, 204, "海风集市", "MARKET"),
            (856, 342, "山  城", "HILL"),
            (854, 584, "图书馆", "LIBRARY"),
            (575, 688, "日光栈桥", "SUN PIER"),
            (356, 535, "云帆公园", "PARK"),
            (622, 535, "北  岛", "ISLAND"),
        ]
    ):
        a.disc(x, y, 25, INK)
        a.disc(x, y, 17, BONE)
        if not j:
            a.disc(x, y, 11, PERSIMMON)
        u, h = ((446, 354), (579, 257), (838, 261), (862, 686), (574, 762), (316, 458), (633, 455))[j]
        d.rounded_rectangle((u - 101, h - 46, u + 101, h + 46), radius=12, fill=INK if not j else CHALK)
        a.text(u, h - 17, cn, 32, BONE if not j else INK, "cn")
        a.text(u, h + 22, en, 21, GOLD if not j else BLUE, 2)
    a.line([(60, 943), (142, 943)], PERSIMMON, 19)
    a.line([(554, 943), (636, 943)], YELLOW, 19)
    a.text(189, 944, "钟楼环线", 38, JUNIPER, "cn", "lm")
    a.text(675, 944, "山城支线", 38, JUNIPER, "cn", "lm")
    a.draw.rectangle((7, 7, 1015, 1015), outline=BLUE, width=10)
    return fibre(a, 3)


def sign(cn, en, bg):
    a = Art(512, 256, bg)
    a.text(256, 86, cn, 86, BONE, "cn")
    a.text(256, 191, en, 42, GOLD, 2)
    a.draw.rounded_rectangle((9, 9, 501, 245), radius=23, outline=CHALK, width=5)
    return a


def board():
    a = Art(1024, 512, NIGHT)
    d = a.draw
    d.rectangle((0, 0, 1023, 82), fill=JUNIPER)
    a.text(37, 42, "行车信息", 48, BONE, "cn", "lm")
    a.text(981, 42, "SERVICE BOARD", 46, GOLD, 2, "rm")
    for j, (code, dest, en, n) in enumerate(
        [
            ("04", "日光栈桥", "SUN PIER", "1"),
            ("04", "海风集市", "TIDE MARKET", "2"),
            ("06", "山城", "THE HILL", "3"),
            ("06", "北岛", "NORTH ISLE", "4"),
        ]
    ):
        y = 140 + 103 * j
        d.rounded_rectangle((29, y - 37, 143, y + 37), radius=19, fill=PERSIMMON if j < 2 else BLUE)
        a.text(87, y, code, 53, BONE, 2)
        a.text(183, y, dest, 51, BONE, "cn", "lm")
        a.text(462, y, en, 43, GOLD, 2, "lm")
        a.text(945, y, n, 54, OCEAN, 2)
        a.line([(22, y + 48), (1001, y + 48)], STEEL, 3)
    a.line([(881, 104), (881, 493)], STEEL, 4)
    return a


def ticket():
    a = Art(512, 256, BONE)
    a.draw.rectangle((0, 0, 512, 54), fill=JUNIPER)
    a.text(256, 28, "MERIDIAN   /   DAY PASS", 31, CHALK, 2)
    a.text(190, 102, "全日票", 67, NIGHT, "cn")
    a.text(190, 174, "CLOCK STATION", 29, BLUE, 2)
    a.text(190, 220, "Nº    0146   1280", 26, PERSIMMON, 2)
    for j in range(10):
        a.line([(357, j * 24 + 12), (357, j * 24 + 24)], INK, 2)
    rng = Random(294)
    for j in range(34):
        y = 77 + j * 4
        a.line([(382, y), (479, y)], NIGHT, rng.choice([1, 2, 4]))
    return fibre(a)


def draw():
    sheet = Atlas("Express")
    sheet.place("route", 0, 0, network())
    sheet.place("board", 1024, 0, board())
    sheet.place("line", 1024, 512, coach())
    for j in range(4):
        sheet.place("railGlass" + str(j), 512 * j, 1024, windows(j))
    for j, (cn, en, c) in enumerate(
        [
            ("出 站", "WAY OUT", JUNIPER),
            ("售 票", "TICKETS", BLUE),
            ("等 候", "WAITING", BLUE),
            ("观景廊", "GALLERY", JUNIPER),
            ("日光栈桥", "SUN PIER", BLUE),
            ("海风集市", "MARKET", BLUE),
            ("北 岛", "NORTH ISLE", BLUE),
            ("山 城", "HILL", BLUE),
            ("钟 楼", "CLOCK", BLUE),
            ("问 讯", "ENQUIRIES", JUNIPER),
            ("行 李", "LUGGAGE", JUNIPER),
            ("站 长 室", "OFFICE", BLUE),
        ]
    ):
        sheet.place("way" + str(j), 512 * (j % 4), 1280 + j // 4 * 256, sign(cn, en, c))
    sheet.place("ticket", 1024, 768, ticket())
    a = Art(512, 256, JUNIPER)
    wheels(a, 256, 128, 169, GOLD)
    sheet.place("service", 1536, 768, a)
    sheet.save()


if __name__ == "__main__":
    draw()
