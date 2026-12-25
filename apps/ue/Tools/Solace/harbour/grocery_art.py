"""Chalk specials, illustrated bowl cards, enamel signs, bottle labels and everyday groceries."""

from math import pi, cos, sin
from random import Random
from paint import Art, Atlas
from reception_art import fibre

INK = "#18343f"
WARM = "#fdf1cf"
BEAN = "#ad2e25"
POP = "#f05625"
TEA = "#237361"
SUN = "#ffbf36"
MINT = "#76c394"
COLD = "#289bb8"
MARINE = "#335696"
KELP = "#31494b"
PLUM = "#84304d"
BERRY = "#dc4c5c"
ORCHID = "#825797"

DISHES = [
    ("红烧牛肉面", "BRAISED BEEF", "16"),
    ("葱油拌面", "SCALLION", "10"),
    ("番茄鸡蛋面", "TOMATO & EGG", "12"),
    ("虾仁馄饨", "SHRIMP WONTONS", "14"),
]
DRINKS = [
    ("桔子", "CITRUS", POP),
    ("桃子", "PEACH", BERRY),
    ("苏打", "SODA", COLD),
    ("抹茶", "MATCHA", TEA),
    ("冰茶", "TEA", PLUM),
    ("鲜奶", "MILK", MARINE),
]
PACKS = [
    ("脆薯", "CRISPS", POP),
    ("海苔", "NORI", TEA),
    ("饼干", "COOKIE", ORCHID),
    ("米果", "RICE", MARINE),
    ("杏仁", "NUTS", BEAN),
    ("咖啡", "COFFEE", INK),
    ("吐司", "BREAD", KELP),
    ("橘糖", "DROPS", BERRY),
]


def food(a, x, y, r, j):
    a.disc(x + 4, y + 11, r + 6, INK)
    for m, c in ((1.02, WARM), (0.963, BEAN), (0.904, WARM), (0.812, "#d68636" if j != 0 else "#9c472b")):
        a.disc(x, y, r * m, c)
    if j != 3:
        for n in range(8):
            a.draw.arc(
                (x - r * (0.72 - 0.068 * n), y - r * 0.62, x + r * (0.54 + 0.02 * n), y + r * 0.69),
                55 + n * 23,
                287 + n * 19,
                fill=WARM,
                width=6,
            )
        for k in range(3):
            X, Y = x + r * 0.46 * cos(k + 0.5), y + r * 0.46 * sin(k + 0.5)
            color = (BEAN, TEA, POP)[j]
            a.disc(X, Y, r * 0.28, color)
            a.line([(X - r * 0.2, Y - r * 0.08), (X, Y + r * 0.07), (X + r * 0.18, Y - r * 0.01)], SUN, 6)
        a.disc(x - r * 0.27, y - r * 0.267, 0.296 * r, WARM)
        a.disc(x - r * 0.27, y - r * 0.267, 0.181 * r, SUN)
    else:
        for k in range(5):
            X = x + r * 0.453 * cos(k * 2 * pi / 5)
            Y = y + r * 0.453 * sin(k * 2 * pi / 5)
            a.disc(X, Y, r * 0.23, WARM)
            a.draw.polygon(
                [(X - r * 0.21, Y - r * 0.09), (X + r * 0.27, Y - r * 0.23), (X + r * 0.14, Y + r * 0.19)],
                fill=WARM,
            )
            a.disc(X - r * 0.041, Y + r * 0.036, r * 0.136, "#f0b684")
    for k in range(7):
        X = x + r * 0.224 + (k % 3) * r * 0.18
        Y = y + 0.158 * r * (k // 3) - r * 0.468
        a.disc(X, Y, r * 0.09, TEA)
        a.disc(X, Y, r * 0.045, MINT)


def grocery(a, j, name, en, bg):
    a.draw.rectangle((5, 11, 250, 308), outline=SUN, width=4)
    a.text(128, 56, name, 66, WARM, "cn")
    a.text(128, 265, en, 39, WARM, 4)
    a.disc(128, 159, 68, SUN)
    for k in range(3):
        x = 106 + 23 * k
        y = 132 + 25 * k
        a.draw.ellipse((x - 42, y - 18, x + 42, y + 18), fill=INK if j in (1, 5) else WARM, outline=bg, width=5)
        a.line([(x - 22, y + 4), (x, y - 6), (x + 22, y + 4)], bg, 4)


def design():
    c = Atlas("Pantry")
    for i, (zh, en, amount) in enumerate(DISHES):
        a = Art(512, 512, BEAN if i % 2 == 0 else INK)
        a.draw.rounded_rectangle((8, 8, 503, 503), 20, outline=SUN, width=6)
        food(a, 218, 186, 148, i)
        a.disc(408, 121, 66, SUN)
        a.text(408, 116, "$" + amount, 47, INK, 4)
        a.text(256, 387, zh, 68, WARM, "cn")
        a.text(256, 461, en, 34, SUN, 4)
        c.place("dish" + str(i), i * 512, 0, fibre(a))
    a = Art(1280, 320, BEAN)
    for k in range(7):
        a.draw.ellipse((80 + 158 * k, 226, 142 + 158 * k, 254), fill=SUN)
    a.text(636, 126, "每    日    手    擀", 147, WARM, "cn")
    a.draw.rectangle((14, 15, 1265, 305), outline=SUN, width=6)
    c.place("daily", 0, 512, fibre(a))
    a = Art(768, 320, INK)
    for x, y, zh, amount in (
        (10, 80, "笋尖", "4"),
        (389, 80, "溏心蛋", "2"),
        (10, 239, "牛肉", "6"),
        (389, 239, "冰茶", "3"),
    ):
        a.text(x + 23, y, zh, 56, WARM, "cn", "lm")
        a.text(x + 332, y - 2, "$" + amount, 54, SUN, 4, "rm")
    a.line([(20, 160), (748, 160)], SUN, 4)
    c.place("extra", 1280, 512, fibre(a))
    for i, (zh, en, bg) in enumerate(DRINKS):
        a = Art(256, 320, bg)
        for j in range(4):
            a.draw.ellipse((21 + j * 33, 34 + 14 * j, 34 + j * 33, 47 + 14 * j), fill=SUN)
        a.text(126, 105, zh, 69, WARM, "cn")
        a.text(126, 181, en, 44, WARM, 4)
        for j in range(3):
            a.line(
                [(x, 253 + 18 * j + 16 * sin(x * pi / 131 + j * 0.2)) for x in range(255)],
                MINT if j == 1 else WARM,
                11,
            )
        c.place("drink" + str(i), i * 256, 832, a)
    a = Art(512, 320, MINT)
    a.text(256, 101, "冰    柜", 117, INK, "cn")
    a.text(256, 236, "C O L D", 77, INK, 4)
    c.place("cold", 1536, 832, a)
    for j, (name, en, col) in enumerate(PACKS):
        a = Art(256, 320, col)
        grocery(a, j, name, en, col)
        c.place("pack" + str(j), j * 256, 1152, fibre(a))
    a = Art(1024, 256, TEA)
    a.text(512, 85, "收    银    台", 127, WARM, "cn")
    a.text(512, 199, "C H E C K O U T", 59, SUN, 4)
    c.place("pay", 0, 1472, a)
    for j, bg in enumerate((INK, BEAN, TEA, MARINE)):
        a = Art(256, 256, bg)
        a.disc(128, 128, 113, WARM)
        a.disc(128, 128, 104, bg)
        a.text(128, 116, ("面", "汤", "茶", "冰")[j], 135, WARM, "cn")
        c.place("seal" + str(j), 1024 + 256 * j, 1472, a)
    a = Art(1024, 320, WARM)
    a.text(512, 87, "街   角   鲜   味", 129, TEA, "cn")
    a.text(512, 234, "DAILY     •     7 AM   TO   10 PM", 56, BEAN, 4)
    c.place("fresh", 0, 1728, fibre(a))
    a = Art(1024, 320, INK)
    a.text(512, 86, "茶   饮   ·   零   食", 119, WARM, "cn")
    a.text(512, 232, "S N A C K S      &      D R I N K S", 55, SUN, 4)
    c.place("snacks", 1024, 1728, a)
    c.save()


if __name__ == "__main__":
    design()
