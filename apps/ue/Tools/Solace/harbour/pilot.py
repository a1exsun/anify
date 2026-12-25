"""Enamel street plates, park plan and the Sail festival print pair."""

import math
from paint import Art, Atlas, SUN, BONE, BRINE, FLAME

NAVY = "#24354d"
CYAN = "#48b3b1"
TOMATO = "#ec5435"
MAIZE = "#ffcc51"
CELERY = "#cae38a"
PASTEL = "#ffdfcd"


def regatta(left):
    a = Art(512, 1024, BONE)
    d = a.draw
    coral, deep = (TOMATO, NAVY) if left else (CYAN, BRINE)
    d.rectangle((17, 15, 495, 1007), fill=coral)
    a.text(256, 87, "SAIL" if left else "RAIL", 110, BONE, "book")
    a.text(256, 179, "夏 日 帆 船 节" if left else "钟 楼 环 线", 45, BONE, "cn")
    a.line([(68, 231), (444, 231)], BONE, 4)
    a.disc(251, 478, 187, MAIZE if left else PASTEL)
    if left:
        for x, y, r in ((282, 293, 1), (113, 465, 0.49), (394, 481, 0.51)):

            def xy(u, v):
                return x + r * u, y + r * v

            d.polygon([xy(0, 5), xy(-11, 351), xy(-171, 351)], fill=deep)
            d.polygon([xy(14, 97), xy(25, 342), xy(141, 342)], fill=BONE)
            d.polygon([xy(-194, 362), xy(157, 362), xy(115, 418), xy(-158, 418)], fill=BONE)
            a.line([xy(4, 0), xy(4, 378)], deep, 5)
            d.polygon([xy(4, 0), xy(4, 44), xy(-85, 16)], fill=BONE)
    else:
        d.rectangle((185, 410, 322, 711), fill=deep)
        d.rectangle((168, 393, 339, 438), fill=deep)
        d.polygon([(154, 393), (352, 393), (253, 285)], fill=deep)
        a.line([(253, 265), (253, 336)], deep, 6)
        a.disc(253, 263, 12, MAIZE)
        a.disc(254, 500, 54, BONE)
        a.line([(225, 475), (254, 500), (296, 463)], deep, 8)
        for x in (211, 245, 280):
            d.rectangle((x, 578, x + 16, 650), fill=CYAN)
        d.rounded_rectangle((20, 604, 380, 722), radius=35, fill=BONE)
        d.rectangle((20, 677, 380, 704), fill=TOMATO)
        for x in range(36, 364, 69):
            d.rounded_rectangle((x, 615, x + 47, 668), radius=5, fill=deep)
    for k, color in enumerate([deep, BONE, deep, BONE, deep]):
        a.line([(30 + i, 715 + 24 * k + math.sin(i / 36 + 0.61) * 12) for i in range(450)], color, 24)
    a.text(256, 887, "PORT  MERIDIAN", 39, BONE, 2)
    a.text(256, 949, "01  •  SUMMER" if left else "02  •  STATION", 30, BONE, 1)
    return a


def map_art():
    a = Art(1024, 1024, "#fff4d9")
    d = a.draw
    a.text(50, 68, "云帆公园", 76, BRINE, "cn", "lm")
    a.text(987, 72, "SAIL   PARK", 74, BRINE, "book", "rm")
    a.line([(40, 144), (981, 144)], BRINE, 6)
    # The graphic is read facing east at the park gate. South appears to the right.
    d.rounded_rectangle((40, 174, 982, 827), radius=16, fill="#eddfbe")
    for x in (133, 881):
        a.line([(x, 174), (x, 826)], BONE, 62)
    a.line([(40, 729), (981, 729)], BONE, 62)
    d.rounded_rectangle((193, 275, 823, 677), radius=32, fill="#a2c788")
    a.line([(508, 175), (508, 690)], BONE, 57)
    a.line([(187, 478), (824, 478)], BONE, 36)
    for i in (265, 335, 407, 613, 683, 751):
        for j in (320, 402, 552, 632):
            a.disc(i, j, 24, "#578d63")
            a.disc(i - 5, j - 7, 18, "#78ad6a")
    a.disc(508, 478, 111, BONE)
    a.disc(508, 478, 79, CYAN)
    a.line([(512, 425), (512, 528)], BRINE, 6)
    d.polygon([(501, 429), (452, 505), (501, 505)], fill=BONE)
    d.polygon([(521, 450), (552, 499), (521, 499)], fill=MAIZE)
    d.rounded_rectangle((313, 772, 703, 825), radius=9, fill=BRINE)
    a.text(508, 799, "08    •    SOLACE", 27, BONE)
    a.line([(42, 228), (982, 228)], NAVY, 17)
    for x in range(72, 980, 23):
        a.line([(x, 213), (x, 242)], NAVY, 3)
    d.rounded_rectangle((428, 196, 588, 255), radius=9, fill=NAVY)
    for x, y, name in ((508, 226, "钟楼站"), (311, 479, "海风集市"), (712, 479, "栈桥"), (311, 730, "岬岸街")):
        a.text(x, y, name, 35, BRINE if y > 230 else BONE, "cn")
    a.disc(461, 663, 27, BONE)
    a.disc(461, 663, 19, TOMATO)
    a.line([(461, 657), (417, 599), (355, 599)], TOMATO, 5)
    d.rounded_rectangle((237, 565, 424, 616), radius=11, fill=TOMATO)
    a.text(330, 590, "你在这里", 31, BONE, "cn")
    a.arrow(100, 902, 180, BRINE, 38)
    a.text(192, 902, "北", 38, BRINE, "cn")
    a.text(966, 901, "P O R T    M E R I D I A N", 41, BRINE, 2, "rm")
    a.line([(40, 963), (981, 963)], BRINE, 3)
    return a


def plate(han, en, shade):
    a = Art(512, 192, shade)
    a.draw.rounded_rectangle((9, 9, 503, 183), radius=12, outline=BONE, width=4)
    a.text(255, 64, han, 76, BONE, "cn")
    a.text(255, 145, en, 39, BONE, 2)
    return a


def pedestrian():
    a = Art(256, 256, "#162328")
    mint = "#48ffb7"
    a.disc(143, 45, 22, mint)
    for uv, w in [
        ([(130, 80), (102, 150)], 32),
        ([(123, 92), (168, 122), (204, 122)], 15),
        ([(134, 87), (77, 90), (50, 124)], 16),
        ([(118, 135), (151, 166), (161, 226)], 21),
        ([(111, 134), (88, 187), (38, 220)], 20),
    ]:
        a.line(uv, mint, w)
    return a


def signs():
    sheet = Atlas("Pilot")
    for i in range(2):
        sheet.place("rail" if i else "regatta", 512 * i, 0, regatta(i == 0))
    sheet.place("plan", 1024, 0, map_art())
    for i, values in enumerate(
        [
            ("岬岸街", "CAPE ST", BRINE),
            ("琴叶巷", "LYRE LN", BRINE),
            ("日光路", "SOLAR RD", BRINE),
            ("云帆公园", "SAIL PARK", "#24614c"),
            ("钟楼站", "CLOCK STATION", NAVY),
            ("海风集市", "TIDE MARKET", "#b04a33"),
            ("栈桥", "SUN PIER", "#076277"),
            ("公寓", "SOLACE", "#7e532e"),
            ("海棠街", "CORAL ST", BRINE),
            ("花间道", "FLORA WAY", BRINE),
            ("观景台", "LOOKOUT", "#236781"),
            ("面包房", "BAKERY", "#ad572d"),
        ]
    ):
        sheet.place("plate" + str(i), 512 * (i % 4), 1024 + (i // 4) * 192, plate(*values))
    sheet.place("walkman", 0, 1600, pedestrian())
    sheet.save()


if __name__ == "__main__":
    signs()
