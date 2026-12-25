"""Port Meridian ferry, Pier 03. Hand-rendered pilot charts and house pennant."""

from math import sin, cos, pi
from paint import Atlas, Art, BRINE, BONE, SUN

NAVY = "#192f46"
INK = "#173941"
DEEP = "#115861"
TIDE = "#18898c"
MINT = "#93d3ca"
CLOUD = "#f5edd5"
WARM = "#fbbc49"
RUST = "#d84a33"
SWEET = "#ee8358"


def egret(a, x, y, d, c):
    # swept wings and trailing legs of the little egret
    def p(points):
        return [(x + u * d, y + v * d) for u, v in points]

    a.draw.polygon(
        p(
            [
                (-0.93, 0.24),
                (-0.59, 0.08),
                (-0.38, 0.05),
                (-0.31, -0.07),
                (-0.83, -0.63),
                (-0.62, -0.57),
                (-0.34, -0.49),
                (0.19, -0.11),
                (0.38, -0.14),
                (0.38, -0.29),
                (0.64, -0.29),
                (0.72, -0.19),
                (0.41, 0.05),
                (0.11, 0.33),
                (-0.16, 0.32),
                (-0.48, 0.21),
            ]
        ),
        c,
    )
    a.draw.polygon(p([(-0.12, -0.286), (0.13, -0.633), (0.592, -0.79), (0.207, -0.202), (0.11, -0.17)]), c)
    a.disc(x + d * 0.536, y - d * 0.235, 0.167 * d, c)
    a.disc(x + d * 0.562, y - d * 0.287, 0.036 * d, INK)
    a.draw.polygon(p([(0.646, -0.31), (0.65, -0.206), (1.14, -0.238)]), WARM)
    for i in range(2):
        a.line(
            p([(-0.12, 0.219), (-0.66, 0.458 + 0.104 * i), (-0.863, 0.47 + 0.162 * i)]), c, max(2, round(d * 0.049))
        )


def chart():
    a = Art(512, 512, DEEP)
    for t in range(0, 512, 48):
        a.line([(t, 0), (t, 512)], "#34747c")
        a.line([(0, t), (512, t)], "#34747c")
    a.draw.polygon(
        [
            (0, 24),
            (106, 25),
            (147, 89),
            (175, 132),
            (182, 167),
            (173, 222),
            (136, 268),
            (96, 283),
            (95, 357),
            (38, 391),
            (0, 394),
        ],
        CLOUD,
    )
    a.draw.polygon(
        [
            (351, 56),
            (512, 56),
            (512, 512),
            (366, 503),
            (390, 392),
            (348, 338),
            (331, 282),
            (357, 277),
            (357, 229),
            (331, 217),
            (336, 135),
        ],
        MINT,
    )
    for i in range(5):
        a.line([(364, 94 + i * 60), (501, 94 + i * 60)], DEEP, 7)
    for i in range(3):
        a.line([(390 + i * 41, 76), (390 + i * 41, 412)], DEEP, 12)
    a.draw.rounded_rectangle((371, 175, 447, 259), radius=10, fill=WARM)
    for j in range(3):
        x = 42 + j * 40
        a.draw.polygon([(x - 26, 155), (x, 88 + j * 6), (x + 31, 155)], TIDE)
    for t in range(10):
        a.line([(147 + 18 * t, 231), (156 + 18 * t, 231)], CLOUD, 5)
    for x in (138, 341):
        a.disc(x, 231, 19, INK)
        a.disc(x, 231, 14, RUST)
        a.disc(x, 231, 8, CLOUD)
    for x, y, label in [(98, 193, "白鹭岛"), (393, 303, "云帆港")]:
        a.draw.rounded_rectangle((x - 72, y - 25, x + 72, y + 25), radius=6, fill=NAVY)
        a.text(x, y, label, 30, CLOUD, "cn")
    egret(a, 226, 133, 36, CLOUD)
    a.text(236, 293, "F 3", 40, WARM, 4)
    for j in range(4):
        a.line([(159 + i, 321 + 15 * j + 4 * sin(i * 0.116)) for i in range(148)], MINT, 4)
    a.draw.rectangle((0, 404, 512, 512), NAVY)
    a.text(256, 436, "摆 渡 航 线", 37, CLOUD, "cn")
    a.text(256, 481, "H A R B O U R   L I N E", 22, WARM, 4)
    return a


def art():
    sheet = Atlas("Swift", 1024)
    for j, (en, zh) in enumerate([("EGRET   ISLE", "白  鹭  岛"), ("PORT   MERIDIAN", "云  帆  港")]):
        a = Art(768, 192, NAVY)
        a.draw.rounded_rectangle((5, 5, 763, 187), radius=19, outline=WARM, width=4)
        a.draw.rounded_rectangle((18, 18, 178, 174), radius=11, fill=RUST)
        a.text(98, 92, "F3", 85, CLOUD, 4)
        a.text(461, 68, zh, 64, CLOUD, "cn")
        a.text(461, 145, en, 37, MINT, 4)
        sheet.place("toIsle" if j == 0 else "toTown", 0, 192 * j, a)
    a = Art(256, 256, NAVY)
    for r, c in [(119, WARM), (114, NAVY), (96, TIDE)]:
        a.disc(128, 128, r, c)
    egret(a, 118, 145, 85, CLOUD)
    sheet.place("egret", 768, 0, a)
    a = Art(256, 128, TIDE)
    a.text(128, 57, "03", 88, CLOUD, 4)
    sheet.place("hull", 768, 256, a)
    sheet.place("map", 0, 384, chart())
    for j, (t, l) in enumerate([("白鹭号", "S W I F T"), ("西渡口", "W E S T     P I E R")]):
        a = Art(512, 192, CLOUD)
        a.text(251, 62, t, 69, NAVY, "cn")
        a.line([(68, 114), (444, 114)], RUST, 5)
        a.text(251, 147, l, 30, DEEP, 4)
        sheet.place("swift" if j == 0 else "pier", 512, 384 + j * 192, a)
    a = Art(512, 128, RUST)
    a.text(256, 66, "小心间隙   MIND   THE   GAP", 30, CLOUD, "cn")
    sheet.place("gap", 512, 768, a)
    for i, (t, word) in enumerate([("登 船", "BOARD"), ("出 口", "EXIT")]):
        a = Art(512, 128, [TIDE, DEEP][i])
        a.arrow(60, 62, 0, WARM, 39)
        a.text(186, 60, t, 51, CLOUD, "cn")
        a.text(376, 60, word, 41, CLOUD, 4)
        sheet.place("embark" if i == 0 else "alight", 512 * i, 896, a)
    sheet.save()


if __name__ == "__main__":
    art()
