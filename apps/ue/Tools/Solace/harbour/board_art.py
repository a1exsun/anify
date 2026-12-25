"""Printed wall boards, candy wrappers, prize stubs and the Breakers arcade lettering."""

from math import sin, cos, pi
from paint import Art, Atlas, BONE, SUN
from reception_art import fibre
from fair_art import motif, BLUE, MINT, CORAL

DARK = "#19294b"
RUBY = "#b5343f"
POOL = "#28a4aa"
VANILLA = "#ffe798"
ROSE = "#fa8e7a"


def sunburst(w, h, rim, fill):
    a = Art(w, h, rim)
    for i in range(26):

        def at(t):
            phi = 2 * pi * (i + t) / 26
            return w * (0.5 + cos(phi)), h * (0.54 + sin(phi))

        a.draw.polygon([(w / 2, h * 0.54), at(0), at(0.5)], fill=fill)
    return a


def strip(w, h, en, cn, col, fill, accent):
    a = Art(w, h, col)
    for t in (11, 20):
        a.draw.rounded_rectangle((t, t, w - t, h - t), radius=26, outline=accent, width=4 if t == 11 else 2)
    a.text(w * 0.5, h * 0.367, en, int(h * 0.415), fill, 2)
    a.text(w * 0.5, h * 0.762, cn, int(h * 0.23), accent, "cn")
    return a


def sales(a, rows):
    for i, (cn, en, num) in enumerate(rows):
        y = 342 + 119 * i
        a.line([(34, y - 60), (478, y - 60)], SUN, 3)
        a.text(45, y - 13, cn, 43, BONE, "cn", "lm")
        a.text(44, y + 29, en, 21, MINT, 2, "lm")
        a.text(463, y, num, 51, SUN, 2, "rm")


def poster():
    a = Art(512, 768, BLUE)
    a.draw.rounded_rectangle((9, 8, 503, 760), 24, outline=SUN, width=6)
    motif(a, 256, 95, 79, (BLUE, SUN, BONE))
    a.text(256, 214, "今 日 场 次", 57, BONE, "cn")
    sales(
        a,
        [
            ("晴空之环", "HALO   •   ONE LAP", "01"),
            ("观海台", "OBSERVATION DECK", "02"),
            ("跳浪游戏厅", "BREAKERS ARCADE", "03"),
        ],
    )
    a.text(256, 688, "D A Y   P A S S", 38, SUN)
    a.text(256, 729, "通 票   /   自 由 入 场", 24, BONE, "cn")
    return fibre(a)


def sugar():
    a = Art(512, 768, RUBY)
    a.draw.rounded_rectangle((9, 8, 503, 760), 24, outline=SUN, width=5)
    a.text(256, 92, "SUGAR", 106, BONE, "book")
    a.text(256, 207, "糖 果 车", 72, SUN, "cn")
    sales(
        a,
        [
            ("枫糖爆米花", "MAPLE POPCORN", "08"),
            ("柑橘汽水", "CITRUS FIZZ", "06"),
            ("旋转棒棒糖", "CANDY PINWHEEL", "05"),
        ],
    )
    a.text(256, 689, "S M A L L    B A T C H", 28, BONE)
    for j in range(10):
        a.disc(76 + 40 * j, 738, 7, SUN)
    return fibre(a)


def sweet():
    a = Art(512, 512, BONE)
    for c in (ROSE, POOL, RUBY, SUN):
        j = (ROSE, POOL, RUBY, SUN).index(c)
        path = []
        for i in range(601):
            f = i / 600
            r = 9 + f * 294
            ang = 2 * pi * 1.46 * f + j * pi / 2
            path.append((256 + r * cos(ang), 256 + r * sin(ang)))
        a.line(path, c, 36)
    a.disc(251, 253, 22, BONE)
    a.disc(251, 253, 12, CORAL)
    return a


def stubs():
    a = Art(768, 320, BONE)
    for i in (10, 19):
        a.draw.rectangle((i, i, 768 - i, 320 - i), outline=BLUE, width=4 if i == 10 else 1)
    a.draw.rectangle((32, 32, 552, 85), fill=BLUE)
    a.text(289, 61, "S O U T H   B O A R D W A L K", 24, BONE)
    motif(a, 111, 184, 71, (BLUE, ROSE, BONE))
    a.text(379, 152, "HALO", 84, BLUE, "book")
    a.text(369, 229, "晴空之环  •  通票", 34, CORAL, "cn")
    a.text(277, 278, "ADMIT ONE   /   ENTRY NO. 0718", 21, BLUE)
    a.text(663, 104, "01", 91, CORAL)
    a.text(658, 203, "RIDE", 44, BLUE)
    a.text(658, 264, "0718", 27, BLUE)
    for i in range(13):
        a.line([(577, 17 + i * 23), (577, 27 + i * 23)], BLUE, 4)
    return fibre(a)


def gull(a, x, y, size):
    a.disc(x, y, size, POOL)
    for j in range(3):
        pts = [
            (x + size * (i - 34) / 43, y + size * (0.083 * cos((i + j * 8) * 0.174) + 0.192 * j + 0.132))
            for i in range(69)
        ]
        a.line(pts, BONE, max(3, int(size * 0.057)))
    a.disc(x + 0.312 * size, y - 0.467 * size, 0.245 * size, VANILLA)
    a.draw.polygon(
        [
            (x - 0.571 * size, y - 0.064 * size),
            (x - 0.212 * size, y - 0.715 * size),
            (x - 0.282 * size, y - 0.052 * size),
        ],
        fill=BONE,
    )
    a.draw.polygon(
        [
            (x - 0.247 * size, y - 0.052 * size),
            (x - 0.167 * size, y - 0.671 * size),
            (x + 0.172 * size, y - 0.078 * size),
        ],
        fill=ROSE,
    )


def arcade():
    a = sunburst(2048, 448, DARK, "#263763")
    for i in (12, 24):
        a.draw.rounded_rectangle((i, i, 2048 - i, 448 - i), 54, outline=SUN, width=6 if i == 12 else 2)
    gull(a, 221, 224, 162)
    for i in [0, 1]:
        a.text(1204, 176 - i * 11, "BREAKERS", 218, RUBY if not i else VANILLA, 2)
    a.text(1204, 339, "跳 浪   •   游 戏 厅", 93, BONE, "cn")
    return a


def coat():
    s = Atlas("Gala")
    s.place("sales", 0, 0, poster())
    s.place("sugar", 512, 0, sugar())
    s.place("booth", 1024, 0, strip(1024, 256, "DAY PASS", "海 滨 乐 园   •   票 亭", BLUE, BONE, SUN))
    s.place("pop", 1024, 256, strip(1024, 256, "POP CORN", "枫 糖 爆 米 花", RUBY, BONE, VANILLA))
    s.place("token", 1024, 512, strip(1024, 256, "TOKENS", "游 戏 代 币", DARK, BONE, ROSE))
    s.place("breakers", 0, 768, arcade())
    s.place("stub", 0, 1216, stubs())
    s.place("drum", 768, 1216, strip(640, 320, "BEAT", "节 奏 海 岸", RUBY, VANILLA, BONE))
    s.place("catch", 1408, 1216, strip(640, 320, "PLUSH", "抱 抱 屋", BLUE, MINT, BONE))
    s.place("candy", 0, 1536, sweet())
    a = Art(512, 512, DARK)
    gull(a, 256, 256, 252)
    s.place("sail", 512, 1536, a)
    a = sunburst(512, 512, RUBY, "#e85a3e")
    a.disc(256, 256, 213, BLUE)
    a.disc(256, 256, 202, VANILLA)
    a.text(256, 226, "POP", 151, RUBY, 2)
    a.text(256, 345, "MAPLE", 67, BLUE, 2)
    s.place("kernel", 1024, 1536, a)
    a = Art(512, 512, BLUE)
    a.disc(256, 256, 254, SUN)
    a.disc(256, 256, 238, BLUE)
    a.disc(256, 256, 224, SUN)
    a.disc(256, 256, 198, BLUE)
    a.text(256, 245, "1", 328, SUN)
    a.text(256, 397, "TOKEN", 43, SUN)
    s.place("coin", 1536, 1536, a)
    s.save()


if __name__ == "__main__":
    coat()
