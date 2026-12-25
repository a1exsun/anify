"""Small editions, care labels and an instruction panel for Lyre Lane."""

from math import pi, sin, cos
from random import Random
from paint import Art, Atlas, BRINE, BONE, SUN
from reception_art import fibre

INK = "#192139"
RED = "#f66048"
PETAL = "#ffbfbb"
SKY = "#8bd1db"
TILE = "#0d6669"
GRASS = "#adc35d"

ALBUMS = (
    ("Azure", SKY, INK),
    ("Night Flight", INK, BONE),
    ("Silk", PETAL, INK),
    ("Round", RED, BONE),
    ("Current", TILE, BONE),
    ("Frost", BONE, TILE),
    ("Orbit", "#443b76", BONE),
    ("Slope", GRASS, INK),
)


def jacket(j):
    name, bg, fg = ALBUMS[j]
    q = Art(512, 512, bg)
    rng = Random(100 + j)
    if j == 0:
        q.disc(291, 249, 158, BONE)
        q.draw.polygon(((139, 394), (230, 369), (252, 102), (16, 364)), fg)
        q.draw.polygon(((251, 364), (432, 331), (269, 132)), RED)
        q.draw.polygon(((25, 401), (477, 336), (398, 418), (74, 435)), TILE)
    if j == 1:
        for i in range(61):
            q.disc(rng.randrange(20, 490), rng.randrange(137, 427), rng.choice([1, 2, 4]), BONE)
        q.disc(191, 236, 109, SUN)
        q.disc(152, 207, 98, INK)
        for x, y in ((119, 321), (288, 276), (355, 351)):
            q.draw.polygon(
                (
                    (x - 63, y - 29),
                    (x - 6, y - 4),
                    (x + 62, y - 41),
                    (x + 6, y + 4),
                    (x + 4, y + 21),
                    (x - 9, y + 13),
                ),
                BONE,
            )
    if j == 2:
        for k in range(11):
            q.line(
                [(t + 6, 160 + 23 * k + 55 * sin(t * 0.018 + k * 0.275)) for t in range(500)],
                (RED, BONE, INK)[k % 3],
                9,
            )
    if j == 3:
        for i in range(6):
            for k in range(7):
                q.disc(79 + 58 * k, 138 + i * 53, 21, INK if i + k < 7 else BONE)
                q.disc(84 + 57 * k, 132 + i * 53, 11, bg)
    if j == 4:
        for i in range(7):
            for k in range(6):
                q.draw.arc(
                    (k * 108 - 53, 126 + i * 42, k * 108 + 52, 199 + i * 42), 185, 355, (SKY, BONE, SUN)[i % 3], 12
                )
        q.disc(363, 206, 61, RED)
    if j == 5:
        for i in range(6):
            a = i * pi / 3

            def v(x, y):
                return 256 + x * cos(a) + y * sin(a), 278 - x * sin(a) + y * cos(a)

            q.line((v(0, 0), v(158, 0)), fg, 16)
            for branch in range(2):
                h = 107 - branch * 49
                q.line([v(h + 36, -40), v(h, 0), v(h + 36, 40)], SKY if branch else fg, 14)
        q.disc(256, 278, 34, INK)
    if j == 6:
        q.disc(251, 264, 131, PETAL)
        q.disc(219, 241, 88, SUN)
        for i in range(3):
            q.draw.ellipse((35 + i * 19, 217 + i * 17, 470 - i * 19, 338 + i * 14), outline=BONE, width=6)
        q.disc(390, 173, 38, RED)
    if j == 7:
        for x in [4, 189, 377]:
            q.draw.polygon(((x - 204, 417), (x + 41, 156), (x + 259, 417)), TILE)
            q.draw.polygon(((x + 41, 156), (x + 77, 199), (x - 6, 206)), BONE)
            q.draw.polygon(((x + 41, 156), (x + 259, 417), (x + 52, 417)), INK)
    q.text(28, 13, name, 74, fg, "book", "lt")
    q.text(24, 463, "SKYLINE   /   33  RPM", 27, fg, 2, "lm")
    q.text(486, 463, "LP  0" + str(j + 1), 29, fg, 2, "rm")
    return fibre(q)


def design():
    s = Atlas("Racks")
    for j in range(8):
        s.place("lp" + str(j), j % 4 * 512, j // 4 * 512, jacket(j))
    for i, (key, title, sub, bg, fg) in enumerate(
        [
            ("wax", "天 台 唱 片", "SKYLINE   •   ANALOGUE", INK, PETAL),
            ("booth", "试  听  区", "LISTENING  STATION", PETAL, INK),
            ("seams", "南 风 定 制", "SOUTH   WIND    /    112", TILE, BONE),
            ("whale", "鲸 湾 洗 衣", "WHALE WASH   •   24 H", SKY, INK),
        ]
    ):
        a = Art(1024, 256, bg)
        a.draw.rectangle((11, 10, 1012, 245), outline=fg, width=4)
        a.text(512, 79, title, 126, fg, "cn")
        a.text(512, 196, sub, 51, fg, 2)
        s.place(key, i % 2 * 1024, 1024 + i // 2 * 256, fibre(a))
    a = Art(512, 512, INK)
    for j in range(40):
        a.draw.arc(
            (44 + 3 * j, 44 + 3 * j, 468 - 3 * j, 468 - 3 * j),
            -124,
            160,
            "#39485c" if j % 4 == 1 else "#272f3c",
            width=2,
        )
    a.disc(256, 256, 79, PETAL)
    a.text(256, 224, "SKYLINE", 26, INK, 2)
    a.text(256, 289, "A", 42, INK, "book")
    a.disc(256, 256, 9, INK)
    s.place("vinyl", 0, 1536, a)
    a = Art(512, 512, SKY)
    a.disc(256, 256, 248, BONE)
    a.disc(256, 256, 229, SKY)
    a.draw.chord((75, 103, 377, 395), 0, 180, INK)
    a.draw.ellipse((80, 173, 308, 358), fill=INK)
    a.draw.polygon([(363, 278), (298, 247), (282, 170), (368, 230), (420, 154), (419, 237), (382, 273)], INK)
    a.disc(146, 249, 13, BONE)
    a.draw.arc((90, 224, 187, 312), 34, 124, BONE, 9)
    for x in (-47, 0, 47):
        a.line([(200, 156), (200 + x * 0.52, 124), (200 + x, 102 + x * x * 0.006)], TILE, 12)
    for i in range(6):
        a.draw.arc((84 + i * 56, 354, 143 + i * 56, 403), 194, 346, TILE, 6)
    s.place("whaletail", 512, 1536, a)
    a = Art(512, 512, "#163344")
    a.text(256, 57, "洗 衣 指 南", 48, SKY, "cn")
    for j, (zh, en) in enumerate(
        (("投币", "INSERT  COINS"), ("加洗剂", "ADD  SOAP"), ("关门", "CLOSE  DOOR"), ("按启动", "PRESS  START"))
    ):
        y = j * 95 + 153
        a.disc(51, y, 33, SKY)
        a.text(51, y, j + 1, 39, INK, 2)
        a.text(118, y, zh, 37, BONE, "cn", "lm")
        a.text(493, y, en, 30, BONE, 2, "rm")
    s.place("cycles", 1024, 1536, a)
    for j, (k, v) in enumerate([("cool", "0 : 32"), ("warm", "1 : 08"), ("done", "END")]):
        a = Art(512, 128, INK)
        a.text(256, 64, v, 103, (SKY, SUN, GRASS)[j], 4)
        s.place(k, 1536, 1536 + j * 128, a)
    a = Art(512, 128, SUN)
    for j in range(51):
        x = j * 10 + 6
        a.line([(x, 121), (x, (59, 81)[j % 5 != 0])], INK, 3)
        if j % 5 == 0:
            a.text(x, 24, str(j // 5), 29, INK, 4)
    s.place("tape", 1536, 1920, a)
    s.save()


if __name__ == "__main__":
    design()
