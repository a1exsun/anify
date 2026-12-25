"""Three original travel lithographs and a poster for the Paper Boat short."""

from math import pi, cos, sin
from random import Random
from PIL import Image, ImageDraw
from paint import Art, Atlas, BONE, SUN, BRINE, FLAME
from reception_art import fibre
from rail_art import BLUE, INK, JUNIPER, PERSIMMON, CHALK, SAGE
from railway_art import NIGHT, OCEAN, YELLOW

PEONY = "#b33a41"
JAM = "#781c39"
LACQUER = "#461f33"
CORN = "#ffdd99"
LIME = "#c7e3b1"
HIBISCUS = "#fb6a4e"
REEF = "#059797"
LAGOON = "#086578"
BLUEBIRD = "#23405d"
ROSY = "#e58d83"
SKY = "#acd9cf"
ORANGE = "#ff9b57"


def boat(a, x, y, k=1):
    for path, shade in [
        ([(-158, -32), (-67, 6), (0, -108), (61, 6), (166, -39), (97, 45), (-96, 45)], BONE),
        ([(-67, 6), (0, -108), (1, -7)], "#f4c7a2"),
        ([(0, -108), (0, -7), (61, 6)], "#fff1bb"),
        ([(-158, -32), (23, 19), (97, 45), (-96, 45)], "#e6d2bd"),
        ([(166, -39), (-19, 12), (97, 45)], BONE),
        ([(-158, -32), (-67, 6), (-48, -19)], ORANGE),
    ]:
        a.draw.polygon([(x + u * k, y + v * k) for u, v in path], shade)


def gull(a, x, y, r, c):
    a.draw.polygon(
        [
            (x + u * r, y + v * r)
            for u, v in [
                (-1, -0.18),
                (-0.36, -0.2),
                (0, 0.014),
                (0.32, -0.347),
                (1, -0.417),
                (0.33, -0.142),
                (0.039, 0.241),
                (-0.38, 0.017),
            ]
        ],
        c,
    )


def light(a, x, y, k):
    d = a.draw

    def polygon(pts, c):
        d.polygon([(x + u * k, y + v * k) for u, v in pts], c)

    polygon([(-49, 0), (-29, -288), (29, -288), (49, 0)], CHALK)
    for m in range(3):
        h = 294 - 103 * m
        r = 29 + 7 * m
        polygon([(-r, -h), (r, -h), (r + 4, -h + 54), (-r - 4, -h + 54)], PEONY)
    polygon([(-39, -282), (39, -282), (39, -304), (-39, -304)], BLUEBIRD)
    polygon([(-23, -304), (23, -304), (21, -344), (-22, -344)], ORANGE)
    for u in (-25, -5, 19):
        polygon([(u, -304), (u + 6, -304), (u + 6, -344), (u, -344)], LACQUER)
    polygon([(-38, -344), (0, -377), (37, -344)], PEONY)
    a.line([(x, y - 366 * k), (x, y - 402 * k)], LACQUER, max(2, int(5 * k)))
    for i in range(3):
        a.disc(x, y - k * (33 + 102 * i), 8 * k, LACQUER)


def travel(i):
    rng = Random(2411 + i)
    paper = (BONE, CHALK, CORN, CHALK)[i]
    base = (BLUEBIRD, JUNIPER, LACQUER, LAGOON)[i]
    a = Art(512, 1024, base)
    d = a.draw
    d.rectangle((0, 0, 512, 718), fill=[ROSY, SKY, PEONY, OCEAN][i])
    a.disc([312, 125, 277, 163][i], 305, [165, 136, 190, 172][i], (CORN, BONE, YELLOW, CHALK)[i])
    for j in range(7):
        y = rng.randrange(84, 305)
        x = rng.randrange(0, 512)
        a.line([(x - 88, y), (x + rng.randrange(13, 207), y)], paper, rng.randrange(3, 12))
    for j in range(3):
        front = j == 2
        pts = [
            (k * 16, 458 + 45 * j - (41 * sin(k * 0.22 + 2 * i + j) + 19 * cos(k * 0.471 - j)) - (k % 7) * 3)
            for k in range(33)
        ]
        d.polygon(
            pts + [(512, 650), (0, 650)],
            [
                ["#c76159", JAM, BLUEBIRD],
                ["#6baca1", "#327666", JUNIPER],
                [ORANGE, PEONY, JAM],
                [REEF, LAGOON, BLUEBIRD],
            ][i][j],
        )
    if i == 1:
        for k in range(6):
            x = k * 114 - 23
            y = 621
            a.line([(x, 524), (x, y)], INK, 7)
            for h, w in ((589, 69), (545, 44), (499, 31)):
                d.polygon([(x - w, h), (x, h - w * 2.73), (x + w, h)], (JUNIPER if k % 2 else BLUEBIRD))
        for j in range(2):
            u = 114 + j * 212
            v = 278 + 67 * j
            d.ellipse((u - 54, v - 59, u + 54, v + 53), fill=PEONY)
            d.ellipse((u - 27, v - 59, u + 27, v + 53), fill=CHALK)
            d.ellipse((u - 9, v - 59, u + 9, v + 53), fill=HIBISCUS)
            a.line([(u - 30, v + 41), (u - 11, v + 79), (u + 11, v + 79), (u + 30, v + 41)], LACQUER, 4)
            d.rectangle((u - 12, v + 71, u + 12, v + 91), LACQUER)
    else:
        d.rectangle((0, 487, 512, 743), [LAGOON, None, JAM, REEF][i])
        for j in range(65):
            x = rng.randrange(511)
            y = rng.randrange(491, 741)
            a.line([(x, y), (x + rng.randint(20, 96), y)], rng.choice([paper, base, ORANGE]), rng.randrange(1, 6))
    if i == 0:
        light(a, 78, 508, 0.693)
        d.polygon([(0, 528), (0, 445), (87, 489), (237, 532)], BLUEBIRD)
        boat(a, 292, 618, 1.072)
    elif i == 2:
        for j in range(6):
            u = j * 113 - 77
            d.rectangle((u, 388, u + 57, 742), fill=LACQUER)
            d.rectangle((u, 386, u + 118, 427), fill=LACQUER)
            d.ellipse((u + 39, 417, u + 130, 535), fill=LACQUER)
        d.rectangle((38, 343, 511, 393), fill=YELLOW)
        for j in range(9):
            d.rectangle((61 + j * 58, 349, 104 + j * 58, 371), fill=BLUEBIRD)
        d.rectangle((226, 231, 315, 525), fill=LACQUER)
        d.polygon([(214, 235), (271, 139), (327, 235)], LACQUER)
        a.disc(271, 282, 33, BONE)
        a.line([(249, 269), (271, 283), (286, 262)], JAM, 6)
    elif i == 3:
        light(a, 319, 628, 1.321)
        d.polygon([(0, 706), (169, 645), (335, 571), (512, 523), (512, 740), (0, 740)], BLUEBIRD)
        d.polygon([(0, 721), (105, 688), (269, 637), (512, 562), (512, 740)], LAGOON)
    for x, y, r in ((148, 234, 33), (212, 188, 27), (181, 304, 19)):
        gull(a, x, y, r, base)
    d.rectangle((0, 740, 512, 1024), fill=base)
    a.text(256, 815, ["纸 船 去 远 方", "山 城 风 物", "末 班 车", "日 光 栈 桥"][i], 60, paper, "cn")
    a.text(256, 898, ["THE PAPER BOAT", "THE HILL", "LAST EXPRESS", "SUN PIER"][i], 46, SUN, "book")
    a.text(256, 967, "M E R I D I A N     /     " + ["01", "02", "03", "04"][i], 26, paper, 2)
    d.rectangle((8, 8, 503, 1015), outline=paper, width=11)
    return fibre(a, 4)


def fascia(key):
    heading, sub, shade = [
        ("海 鸥 影 院", "G U L L     C I N E M A", PEONY),
        ("东 街 邮 局", "E A S T     P O S T", JUNIPER),
        ("白 桦 旅 店", "B I R C H     H O T E L", BLUEBIRD),
        ("纸 船 去 远 方", "T H E    P A P E R    B O A T", JAM),
    ][key]
    a = Art(1024, 256, shade)
    a.draw.rounded_rectangle((13, 13, 1010, 242), radius=28, outline=SUN, width=5)
    a.text(558, 88, heading, 97, BONE, "cn")
    a.text(556, 184, sub, 44, CORN, 2)
    if key == 0:
        gull(a, 126, 131, 83, BONE)
    if key == 1:
        a.draw.rectangle((53, 77, 194, 175), outline=SUN, width=8)
        a.line([(57, 84), (124, 138), (188, 84)], SUN, 8)
    if key == 2:
        for j in range(3):
            x, y = 124 + (j - 1) * 28, 78 + (j % 2) * 39
            a.draw.polygon([(x - 27, y + 46), (x, y - 21), (x + 27, y + 46)], CORN)
            a.line([(x, y + 31), (x, 189)], CORN, 5)
    if key == 3:
        boat(a, 133, 143, 0.477)
    return a


def card():
    a = Art(1024, 512, CHALK)
    a.text(47, 76, "PORT MERIDIAN", 62, BLUEBIRD, "book", "lm")
    a.text(47, 151, "A POSTCARD FROM THE EAST", 32, PEONY, 2, "lm")
    a.line([(41, 213), (481, 213)], REEF, 6)
    boat(a, 257, 382)
    gull(a, 318, 248, 55, BLUEBIRD)
    gull(a, 423, 267, 42, REEF)
    a.line([(517, 71), (517, 463)], PEONY, 3)
    for i in range(3):
        a.line([(572, 296 + i * 62), (948, 296 + i * 62)], BLUEBIRD, 3)
    a.draw.rectangle((816, 39, 964, 201), fill=OCEAN, outline=BLUEBIRD, width=4)
    a.disc(916, 81, 29, CHALK)
    light(a, 877, 197, 0.364)
    a.draw.ellipse((707, 106, 864, 255), outline=BLUEBIRD, width=4)
    a.draw.ellipse((717, 116, 854, 245), outline=BLUEBIRD, width=4)
    a.text(784, 188, "AIR", 40, BLUEBIRD, 2)
    return fibre(a, 6)


def build():
    c = Atlas("Eastside")
    for j in range(4):
        c.place("film" + str(j), j * 512, 0, travel(j))
        c.place(["gull", "post", "birch", "bill"][j], 0, 1024 + j * 256, fascia(j))
    c.place("card", 1024, 1024, card())
    a = Art(512, 512, CHALK)
    a.disc(256, 256, 245, LACQUER)
    a.disc(256, 256, 227, YELLOW)
    a.disc(256, 256, 207, PEONY)
    gull(a, 255, 226, 179, BONE)
    a.text(256, 336, "G U L L", 61, BONE, "book")
    c.place("seagull", 1024, 1536, a)
    for i, (label, en) in enumerate([("放 映 厅", "SCREEN 1"), ("出 口", "EXIT")]):
        a = Art(512, 256, [JAM, JUNIPER][i])
        a.text(256, 88, label, 96, BONE, "cn")
        a.text(256, 188, en, 54, CORN, 2)
        a.draw.rectangle((11, 11, 500, 244), outline=BONE, width=6)
        c.place("wayfilm" + str(i), 1536, 1536 + i * 256, a)
    c.save()


if __name__ == "__main__":
    build()
