"""Festival prints, wrapping paper and the porcelain patterns at the foot of Lantern Hill."""

from paint import Art, Atlas, BONE, SUN, FLAME
from poster_art import MOON, NAVY
from math import pi, cos, sin
from random import Random

PLUM = "#9f3053"
PINK = "#f4a89b"
TAN = "#f2c884"
TEAL = "#205564"
DEEPLY = "#123752"
JADE = "#3ca597"
GLAZE = "#1661a0"
SKY = "#83b9ca"
CLOUD = "#faf2de"
PALE = "#fae5cd"
INK = "#391821"
TWIG = "#532e27"
LEAF = "#45714e"
IRIS = "#5e5c9e"


def ume(a, x, y, r, c, core=TAN, t=0):
    for i in range(5):
        u = t + i * pi * 0.4
        a.disc(x + r * 0.577 * cos(u), y + r * 0.577 * sin(u), 0.463 * r, c)
    for i in range(10):
        u = t + i * pi * 0.2
        p = x + r * 0.422 * cos(u), y + r * 0.422 * sin(u)
        a.line([(x, y), p], core, max(1, int(r * 0.044)))
        a.disc(*p, r * 0.062, core)
    a.disc(x, y, 0.157 * r, core)


def egret(a, x, y, r, c, beak):
    def p(u, v):
        return (x + u * r, y + v * r)

    a.draw.polygon(
        [
            p(0, 0.124),
            p(-0.505, 0.339),
            p(-0.912, 0.312),
            p(-0.462, 0.15),
            p(-0.914, -0.647),
            p(-0.383, -0.533),
            p(0.155, -0.056),
        ],
        fill=c,
    )
    a.draw.polygon([p(-0.16, 0.073), p(0.603, -0.698), p(0.523, -0.112), p(0.166, 0.23)], fill=c)
    a.draw.polygon([p(-0.4, 0.18), p(0.515, 0.067), p(0.39, 0.344), p(0.083, 0.466), p(-0.5, 0.286)], fill=c)
    a.line([p(0.263, 0.21), p(0.455, 0.248), p(0.519, -0.027), p(0.676, -0.082)], c, max(int(0.11 * r), 1))
    a.disc(*p(0.618, -0.062), 0.086 * r, c)
    a.disc(*p(0.629, -0.076), 0.029 * r, INK)
    a.draw.polygon([p(0.686, -0.096), p(1.18, 0.026), p(0.679, 0.013)], fill=beak)
    for h in [-1, 1]:
        a.line([p(-0.06, 0.366), p(-1.008, 0.482 + h * 0.033)], beak, max(int(0.024 * r), 1))


def art():
    sheet = Atlas("Yama")
    for i, (zh, en, shade, silk) in enumerate(
        [
            ("梅 花 堂", "U M E    •    C O N F E C T I O N S", PLUM, PINK),
            ("白 鹭 窑", "E G R E T    •    P O T T E R Y", TEAL, SKY),
        ]
    ):
        a = Art(1536, 384, shade)
        a.draw.rounded_rectangle((14, 14, 1522, 370), radius=24, outline=TAN, width=6)
        a.disc(202, 192, 142, TAN)
        a.disc(202, 192, 128, shade)
        if i == 0:
            ume(a, 202, 192, 87, MOON, PLUM, -pi / 2)
        else:
            egret(a, 201, 199, 96, MOON, TAN)
        a.text(897, 136, zh, 139, MOON, "cn")
        a.line([(397, 242), (1417, 242)], silk, 4)
        a.text(889, 301, en, 54, TAN, 4)
        sheet.place("Fascia" + str(i), 0, i * 384, a)
        a = Art(512, 384, shade)
        for k in range(4):
            a.line([(k * 136, 26), (k * 136 + 97, 26)], silk, 7)
        if i:
            egret(a, 245, 224, 184, MOON, TAN)
        else:
            ume(a, 256, 198, 126, PINK, CLOUD, -1.6)
        a.line([(0, 342), (512, 342)], TAN, 6)
        sheet.place("Flag" + str(i), 1536, i * 384, a)
    a = Art(512, 512, PALE)
    for i in range(4):
        for j in range(4):
            ume(a, 64 + i * 128, 64 + j * 128, 58, PLUM if (j + i) % 2 else PINK, MOON, -1)
    sheet.place("Wrap", 0, 768, a)
    for j in range(3):
        c = [GLAZE, TEAL, FLAME][j]
        a = Art(512, 512, CLOUD)
        for r, m in [
            (249, c),
            (239, CLOUD),
            (229, c),
            (211, CLOUD),
            (173, c),
            (165, CLOUD),
            (148, c),
            (143, CLOUD),
        ]:
            a.disc(256, 256, r, m)
        for k in range(24):
            t = k * pi / 12
            ume(a, 256 + 191 * cos(t), 256 + 191 * sin(t), 16, c, CLOUD, t)
        if j == 0:
            egret(a, 244, 261, 116, c, FLAME)
        elif j == 1:
            a.disc(294, 195, 51, FLAME)
            for k in range(4):
                a.line([(136 + v * 6, 253 + 14 * k + 12 * sin(v * pi / 11 + k * 0.3)) for v in range(41)], c, 8)
        else:
            ume(a, 256, 249, 112, c, CLOUD, -pi / 2)
        sheet.place("Pattern" + str(j), 512 * (j + 1), 768, a)
    a = Art(768, 768, MOON)
    a.draw.rectangle((17, 17, 751, 751), outline=PLUM, width=5)
    ume(a, 107, 96, 56, PLUM, MOON)
    a.text(399, 91, "季 节 菓 子", 81, PLUM, "cn")
    a.line([(58, 166), (705, 166)], TAN, 6)
    for j, (n, m, price, c) in enumerate(
        [
            ("梅花饼", "PLUM CAKE", "6", PLUM),
            ("三色团子", "DANGO", "8", PINK),
            ("抹茶大福", "MATCHA", "10", LEAF),
            ("红豆羊羹", "YOKAN", "12", TWIG),
        ]
    ):
        y = 247 + j * 123
        a.disc(103, y, 23, c)
        a.text(161, y, n, 51, INK, "light", "lm")
        a.text(471, y, m, 32, c if j != 1 else PLUM, 4, "lm")
        a.text(674, y, price, 44, PLUM, 5)
    sheet.place("Menu", 0, 1280, a)
    a = Art(768, 768, DEEPLY)
    a.disc(419, 284, 198, FLAME)
    for t in range(5):
        a.line([(64 + i * 4, 427 + t * 34 + 14 * sin(i * 0.081 - t * 0.416)) for i in range(161)], SKY, 9)
    egret(a, 369, 326, 254, MOON, TAN)
    a.text(388, 677, "B L U E    /    P O R C E L A I N", 38, MOON, 4)
    sheet.place("Kiln", 768, 1280, a)
    for j, (zh, en, m, c) in enumerate(
        [("梅花堂", "U M E", PLUM, CLOUD), ("白鹭窑", "E G R E T", TEAL, CLOUD), ("陶艺", "STUDIO", CLOUD, TEAL)]
    ):
        a = Art(512, 256, m)
        a.draw.rectangle((7, 7, 505, 249), outline=TAN, width=8)
        a.text(256, 94, zh, 97, c, "cn")
        a.text(256, 196, en, 42, TAN if j < 2 else PLUM, 4)
        sheet.place("Tag" + str(j), 1536, 1280 + j * 256, a)
    sheet.save()


if __name__ == "__main__":
    art()
