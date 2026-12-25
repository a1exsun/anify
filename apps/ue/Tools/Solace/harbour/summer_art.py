"""Illustrated signs and menus on either side of the palm walk."""

from math import sin
from paint import Art, Atlas, BRINE, SUN, BONE

CANDY = "#be3b49"
TANG = "#ed7642"
MINT = "#8bd8cb"
BLUE = "#11365b"
AQUA = "#118f9e"
VAN = "#fff1d2"
CONE = "#eb9d44"
ROSE = "#ff9b9e"
BERRY = "#66343b"
SUNNY = "#ffc747"


def waffle(a, x, y, s):
    def pts(stroke):
        return [(x + u * s, y + v * s) for u, v in stroke]

    a.draw.polygon(pts([(-0.7, 0.03), (0.7, 0.03), (0, 1.39)]), CONE)
    for i in range(4):
        t = 0.1 + i * 0.215
        for k in (-1, 1):
            a.line(pts([((t - 0.7) * k, 0.04), (0.5 * t * k, 1.317 - t)]), VAN, max(2, int(s * 0.041)))
    for u, v, r, c in [(-0.38, -0.017, 0.479, MINT), (0.37, -0.017, 0.496, ROSE), (0, -0.547, 0.538, VAN)]:
        a.disc(x + u * s, y + v * s, s * r, c)
    a.disc(x + 0.024 * s, y - 1.111 * s, 0.176 * s, TANG)
    a.line(pts([(0.03, -1.12), (0.057, -1.333), (0.258, -1.478)]), VAN, max(2, int(s * 0.058)))
    for u in (-1, 1):
        a.disc(x + 0.174 * u * s, y - 0.657 * s, 0.044 * s, BRINE)
    a.line(pts([(-0.097, -0.571), (0, -0.479), (0.097, -0.571)]), BRINE, max(1, int(s * 0.05)))


def board():
    sheet = Atlas("Siesta", 1024)
    for i in range(2):
        bg = AQUA if i else CANDY
        a = Art(768, 192, bg)
        for j in range(2):
            t = 7 + 4 * j
            a.draw.rounded_rectangle((t, t, a.w - t, a.h - t), radius=21, outline=VAN, width=2)
        if i:
            a.crest(104, 100, 67, SUNNY)
        else:
            waffle(a, 102, 97, 47)
        a.text(452, 66, "TIDELINE" if i else "MANGO   BAY", 78, VAN, 4)
        a.text(449, 143, "岸  线    ·    冲  浪  俱  乐  部" if i else "芒  夏    ·    冰  淇  淋", 39, VAN, "cn")
        sheet.place(("gelato", "tideline")[i], 0, i * 192, a)
    for i in range(2):
        a = Art(256, 192, CANDY if not i else BLUE)
        a.disc(128, 96, 79, VAN)
        a.disc(128, 96, 74, AQUA if i else CANDY)
        if i:
            a.crest(128, 106, 63, VAN)
        else:
            waffle(a, 127, 95, 46)
        sheet.place(("cherry", "wave")[i], 768, i * 192, a)
    a = Art(512, 448, VAN)
    a.draw.rounded_rectangle((7, 7, 505, 441), 18, outline=CANDY, width=8)
    a.text(256, 43, "F R E S H    T O D A Y", 31, CANDY, 4)
    a.line([(28, 73), (484, 73)], CANDY, 3)
    for i, (label, name, c) in enumerate(
        [
            ("海盐薄荷", "SEA MINT", MINT),
            ("夏日芒果", "MANGO", SUNNY),
            ("双层巧克力", "COCOA", BERRY),
            ("蜜桃乌龙", "PEACH", ROSE),
            ("牛乳香草", "VANILLA", "#efc690"),
            ("西柚雪葩", "SORBET", TANG),
        ]
    ):
        y = 109 + i * 49
        a.disc(49, y, 16, c)
        a.text(81, y, label, 26, BRINE, "cn", "lm")
        a.text(226, y, name, 24, BRINE, 2, "lm")
        a.text(447, y, "0" + str(4 + (i % 3)), 25, CANDY, 4)
    a.line([(28, 380), (484, 380)], CANDY, 3)
    a.text(256, 409, "C O N E     /     C U P", 21, CANDY, 4)
    sheet.place("scoops", 0, 384, a)
    a = Art(512, 448, BLUE)
    a.draw.rectangle((8, 8, 504, 440), outline=MINT, width=6)
    a.crest(59, 48, 32, SUNNY)
    a.text(282, 51, "SURF   REPORT", 42, VAN, 4)
    for j, txt in enumerate(["海况   /   WAVES", "风速   /   WIND", "水温   /   WATER"]):
        y = 115 + 60 * j
        a.text(29, y, txt, 26, MINT, "cn", "lm")
        a.text(472, y, ["1.2   m", "08   kt", "24  °C"][j], 32, VAN, 2, "rm")
    for j in range(3):
        a.line([(29 + t * 3, 310 + 23 * j + 26 * sin(0.097 * t)) for t in range(152)], (SUNNY, VAN, AQUA)[j], 6)
    a.text(256, 404, "T I D E L I N E      /      0 8 : 0 0", 21, MINT, 4)
    sheet.place("report", 512, 384, a)
    for i, (title, word) in enumerate(
        [("今日限定", "DAILY"), ("取单处", "PICK UP"), ("器材租借", "RENTAL"), ("初学班", "SURF   01")]
    ):
        a = Art(256, 192, CANDY if i < 2 else BLUE)
        a.text(128, 69, title, 49, VAN, "cn")
        a.line([(24, 113), (232, 113)], SUNNY, 5)
        a.text(128, 148, word, 31, VAN, 4)
        sheet.place(("special", "pickup", "rental", "learn")[i], 256 * i, 832, a)
    sheet.save()


if __name__ == "__main__":
    board()
