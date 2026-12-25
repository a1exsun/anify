"""Lantern Hill cable tram livery, hilltop directories and old quarter tiles."""

from math import cos, sin, pi
from random import Random
from paint import Atlas, Art, BONE, SUN
from poster_art import MOON, RED, NAVY, TURQUOISE, TEAL, AMBER, LEAF

ORANGE = "#ed6731"
TOMATO = "#b22f19"
TEA = "#123c38"
MINT = "#85d3a0"
DARK = "#192b38"


def orange(a, x, y, r):
    a.disc(x, y, r, ORANGE)
    a.disc(x, y, 0.85 * r, SUN)
    for j in range(8):
        a.draw.pieslice(
            (x - 0.76 * r, y - 0.76 * r, x + 0.76 * r, y + 0.76 * r), j * 45 + 4, j * 45 + 41, fill=ORANGE
        )
    a.draw.polygon(
        [(x, y - r), (x + 0.31 * r, y - 1.38 * r), (x + 0.89 * r, y - 1.42 * r), (x + 0.62 * r, y - 1.09 * r)], MINT
    )
    a.line([(x, y - 0.86 * r), (x - 0.21 * r, y - 1.272 * r)], BONE, max(2, round(r * 0.09)))


def main():
    sheet = Atlas("Mikan")
    a = Art(512, 512, TEA)
    a.disc(256, 256, 238, SUN)
    a.disc(256, 256, 228, TEA)
    a.disc(256, 256, 204, TOMATO)
    a.disc(256, 256, 196, NAVY)
    orange(a, 256, 257, 127)
    a.text(256, 416, "P I P P I N", 35, MOON, 4)
    sheet.place("Seal", 0, 0, a)
    a = Art(1536, 512, TEA)
    a.draw.rounded_rectangle((10, 10, 1526, 502), radius=39, outline=SUN, width=11)
    a.draw.rounded_rectangle((26, 26, 1510, 486), radius=34, outline=TURQUOISE, width=3)
    orange(a, 219, 265, 118)
    a.text(932, 184, "灯  笼  山  缆  车", 143, MOON, "cn")
    a.text(936, 367, "LANTERN   HILL    •    01", 81, SUN, 4)
    sheet.place("Route", 512, 0, a)
    for j, (zh, en) in enumerate(
        [
            ("琴叶巷", "LYRE  LANE"),
            ("灯笼山", "LANTERN  HILL"),
            ("观景露台", "LOOKOUT"),
            ("上山石阶", "HILL  STEPS"),
        ]
    ):
        a = Art(768, 256, NAVY)
        a.draw.rounded_rectangle((7, 7, 761, 249), radius=24, outline=SUN, width=7)
        a.text(373, 77, zh, 77, MOON, "cn")
        a.text(378, 182, en, 54, SUN, 4)
        sheet.place("Stop" + str(j), j % 2 * 768, 512 + j // 2 * 256, a)
    for j, (n, c) in enumerate((("01", TEA), ("02", TOMATO))):
        a = Art(512, 256, c)
        a.text(256, 128, n, 199, MOON, 4)
        sheet.place("No" + str(j), 1536, 512 + j * 256, a)
    a = Art(1024, 512, NAVY)
    a.text(512, 74, "琴叶巷   ·   灯笼山", 64, BONE, "cn")
    a.line([(36, 151), (988, 151)], SUN, 5)
    for k in range(7):
        x = 199 + k * 101
        h = 72 + 21 * k
        a.draw.rectangle((x, 485 - h, x + 64, 485), TEAL)
        a.draw.polygon([(x - 7, 485 - h), (x + 32, 485 - h - 37), (x + 71, 485 - h)], SUN)
    line = [(97, 361), (248, 361), (713, 219), (918, 219)]
    a.line(line, ORANGE, 24)
    for i in range(2):
        x, y = line[-1 if i else 0]
        a.disc(x, y, 44, ORANGE)
        a.disc(x, y, 21, MOON)
    a.text(702, 427, "LANTERN HILL", 44, MOON, 4)
    a.text(255, 229, "LYRE LANE", 44, MOON, 4)
    sheet.place("Map", 0, 1024, a)
    a = Art(1024, 512, MOON)
    a.draw.rounded_rectangle((11, 11, 1013, 501), radius=32, outline=TOMATO, width=8)
    a.text(512, 99, "一 辆 小 橘 子", 71, TOMATO, "cn")
    a.text(512, 193, "P I P P I N     /     0 1", 54, TEA, 4)
    for j, line in enumerate(["进入车厢后选择目的地", "到站后从原门下车", "往返琴叶巷与山顶露台"]):
        a.text(512, 285 + j * 73, line, 46, NAVY, "light")
    sheet.place("Notice", 1024, 1024, a)
    for j, (zh, en) in enumerate([("小 橘 号", "P I P P I N"), ("灯 笼 山", "LANTERN   HILL")]):
        a = Art(1024, 256, TOMATO)
        orange(a, 128, 132, 75)
        a.text(610, 70, zh, 72, MOON, "cn")
        a.text(611, 177, en, 49, SUN, 4)
        sheet.place("Train" + str(j), 0, 1536 + j * 256, a)
    a = Art(1024, 512, TEA)
    for y in range(-64, 640, 64):
        for x in range(-128, 1200, 256):
            x += 128 if y % 128 else 0
            for k in range(7):
                r = 128 - k * 18
                a.draw.pieslice((x - r, y - r, x + r, y + r), 180, 360, fill=TEA, outline=MINT, width=5)
    sheet.place("Scales", 1024, 1536, a)
    sheet.save()


if __name__ == "__main__":
    main()
