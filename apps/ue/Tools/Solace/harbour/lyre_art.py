"""Letterpress for the clock repairer, the luthier and the florist on Lyre Lane."""

from math import pi, cos, sin
from paint import Art, Atlas
from PIL import Image

RED = "#812833"
AMBER = "#f4be6a"
CREAM = "#fff1cf"
BLUE = "#163043"
JADE = "#184f4b"
AQUA = "#a3d7c1"
ROSE = "#ee8874"
RUST = "#cc632f"
DARK = "#351d30"
SIGNS = [
    ("F L E U R", "拾 花   ·   花 坊", JADE, ROSE),
    ("A R C O", "弦 月   ·   提 琴 工 坊", RED, AMBER),
    ("M I N U T E", "分 针   ·   钟 表 行", BLUE, AQUA),
]


def blossoms(a, x, y, r):
    for i in range(8):
        t = i * pi / 4
        a.disc(x + r * 0.539 * cos(t), y + r * 0.539 * sin(t), r * 0.351, ROSE if i % 2 else RUST)
    a.disc(x, y, r * 0.365, AMBER)
    a.disc(x, y, r * 0.204, DARK)


def violin(a, x, y, r):
    def p(u, v):
        return x + u * r, y + v * r

    a.disc(*p(0, 0.533), r * 0.409, AMBER)
    a.disc(*p(0, -0.033), r * 0.318, AMBER)
    a.line([p(-0.18, 0.13), p(-0.165, 0.42)], AMBER, round(r * 0.11))
    a.line([p(0.18, 0.13), p(0.165, 0.42)], AMBER, round(r * 0.11))
    a.line([p(0, -0.85), p(0, 0.151)], DARK, round(r * 0.153))
    a.line([p(0, -0.969), p(0, -0.338)], AMBER, round(r * 0.119))
    a.line([p(-0.159, 0.913), p(0, 0.57), p(0.159, 0.913)], DARK, round(r * 0.051))
    for side in (-1, 1):
        a.line(
            [p(side * 0.13, 0.152), p(side * 0.15, 0.21), p(side * 0.127, 0.437), p(side * 0.17, 0.458)],
            RED,
            max(2, round(r * 0.043)),
        )
        for z in (-0.77, -0.885):
            a.line([p(0, z), p(side * 0.138, z)], CREAM, round(r * 0.035))
            a.disc(*p(side * 0.132, z), r * 0.05, CREAM)


def dial(a, x, y, r, c=BLUE, m=AMBER, hands=True, numbers=True):
    for f, t in [(1, m), (0.97, c), (0.927, CREAM), (0.913, c), (0.888, CREAM)]:
        a.disc(x, y, r * f, t)

    def p(i, z):
        return x + r * z * sin(pi * i / 30), y - r * z * cos(pi * i / 30)

    for i in range(60):
        a.line(
            [p(i, 0.75 if i % 5 == 0 else 0.836), p(i, 0.871)],
            c,
            max(1, round(r * (0.026 if i % 5 == 0 else 0.011))),
        )
        if numbers and i % 5 == 0:
            a.text(*p(i, 0.625), str(i // 5 or 12), int(r * 0.169), c, 4)
    if hands:
        for k, z, w in [(50, 0.531, 0.047), (9, 0.789, 0.039), (31, 0.71, 0.012)]:
            a.line([p(k, -0.101), p(k, z)], c if k != 31 else RUST, round(r * w))
        a.disc(x, y, r * 0.071, c)
        a.disc(x, y, r * 0.04, m)


def make():
    a = Atlas("Lyre", 2048)
    for i, (name, zh, d, m) in enumerate(SIGNS):
        s = Art(1280, 256, d)
        s.draw.rounded_rectangle((8, 8, 1272, 248), radius=11, outline=m, width=5)
        s.draw.rounded_rectangle((23, 23, 1257, 233), radius=3, outline=CREAM, width=2)
        s.text(640, 91, name, 111, CREAM, "book")
        s.text(640, 191, zh, 40, m, "cn")
        for side in (-1, 1):
            s.line([(640 + side * 274, 188), (640 + side * 512, 188)], m, 3)
            for j in range(3):
                s.disc(640 + side * (545 + j * 18), 188, 10 - 2 * j, CREAM)
            s.crest(640 + side * 493, 98, 49, m)
        a.place("Sign" + str(i), 0, i * 256, s)
        s = Art(256, 256, d)
        s.disc(128, 128, 122, m)
        s.disc(128, 128, 116, d)
        if i == 0:
            blossoms(s, 128, 128, 103)
        elif i == 1:
            violin(s, 128, 128, 103)
        else:
            dial(s, 128, 128, 102, numbers=False)
        a.place("Symbol" + str(i), 1280, i * 256, s)
        s = Art(384, 640, CREAM)
        s.draw.rectangle((14, 14, 370, 626), outline=m, width=5)
        s.draw.rectangle((30, 30, 354, 403), fill=d)
        s.disc(188, 204, 132, m)
        if i == 0:
            for k in range(5):
                s.line([(192, 383), (109 + 42 * k, 154 + 37 * (k % 2))], JADE, 7)
                blossoms(s, 109 + 42 * k, 154 + 37 * (k % 2), 54)
            s.draw.polygon([(123, 254), (261, 254), (224, 388), (160, 388)], CREAM)
        elif i == 1:
            s.disc(188, 204, 116, RED)
            violin(s, 190, 211, 156)
        else:
            dial(s, 192, 222, 140)
        s.text(192, 460, ["春 日 花 事", "月 夜 弦 乐", "钟 表 修 理"][i], 46, d, "cn")
        s.text(192, 527, ["In Bloom", "Nocturne", "Repairs"][i], 45, d, "book")
        s.text(192, 589, "L Y R E    /    0" + str(i + 1), 24, d, 4)
        a.place("Exhibit" + str(i), i * 384, 768, s)
    for i in range(4):
        s = Art(512, 512, BLUE)
        dial(s, 256, 256, 244, [BLUE, RED, JADE, DARK][i], AMBER, i != 0)
        a.place("Time" + str(i), 512 * i, 1536, s)
    s = Art(512, 768, DARK)
    s.text(256, 74, "M O O N L I T", 58, AMBER, "book")
    s.text(256, 146, "室 内 乐   •   弦 乐 四 重 奏", 33, CREAM, "cn")
    for i in range(4):
        s.line([(51 + 136 * i, 184), (51 + 136 * i, 636)], RED, 13)
    s.disc(256, 398, 181, RED)
    s.disc(265, 368, 142, ROSE)
    violin(s, 259, 402, 204)
    s.text(256, 681, "19   30", 51, CREAM, 4)
    s.text(256, 737, "A R C O     /     S A L O N", 22, AMBER, 4)
    a.place("Quartet", 1536, 0, s)
    for i in range(2):
        s = Art(384, 512, CREAM)
        for k in range(7):
            y = 64 + 62 * k
            for j in range(5):
                s.line([(32, y + 6 * j), (352, y + 6 * j)], BLUE, 2)
            for j in range(11):
                n = 1 + int(4 * (1 + sin(j * 0.811 + i * 17 + k * 0.928)))
                x = 45 + 27 * j
                s.draw.ellipse((x - 5, y + 3 * n - 3, x + 5, y + 3 * n + 3), BLUE)
                s.line([(x + 4, y + 3 * n), (x + 4, y + 3 * n - 19)], DARK, 2)
        s.text(187, 26, "Etude   •   " + str(i + 1), 27, DARK, "book")
        a.place("Page" + str(i), 1152 + 384 * i, 768, s)
    s = Art(896, 256, BLUE)
    s.text(450, 74, "琴 叶 巷", 75, CREAM, "cn")
    s.text(450, 183, "LYRE    LANE", 68, AQUA, 4)
    s.arrow(100, 134, 180, AMBER, 48)
    s.arrow(795, 134, 0, AMBER, 48)
    a.place("Lane", 1152, 1280, s)
    a.save()


if __name__ == "__main__":
    make()
