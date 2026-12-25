"""Block prints for the heritage arcade on Solar Road and both approaches to the pier."""

from math import pi, sin, cos
from random import Random
from paint import Art, Atlas, BONE, BRINE, SUN
from packet_art import egret
from lyre_art import blossoms

NAVY = "#15273f"
BLUE = "#1c5476"
TEAL = "#15818a"
TURQUOISE = "#67caba"
LEAF = "#538869"
RED = "#cd3d26"
PETAL = "#f28175"
PINK = "#f7bda8"
MOON = "#fef0d4"
AMBER = "#ffc044"
PAPER = "#fff4dd"

NAMES = [
    ("白 鹭 岛", "EGRET  ISLE"),
    ("晴 空 之 环", "H A L O"),
    ("鲸 歌 馆", "W H A L E S"),
    ("日 光 栈 桥", "SUN  PIER"),
    ("琴 叶 巷", "LYRE  LANE"),
    ("云 帆 公 园", "SAIL  PARK"),
    ("钟 楼 站", "CLOCK  STATION"),
    ("海 风 集 市", "TIDE  MARKET"),
]


def print_block(i):
    sky, sea, sun, ink = [
        (TEAL, BLUE, AMBER, NAVY),
        (PETAL, RED, MOON, NAVY),
        (BLUE, TEAL, TURQUOISE, NAVY),
        (AMBER, TEAL, MOON, BRINE),
        (PINK, LEAF, MOON, BRINE),
        (TURQUOISE, TEAL, AMBER, BRINE),
        (BLUE, NAVY, PETAL, NAVY),
        (TEAL, BLUE, MOON, BRINE),
    ][i]
    a = Art(512, 768, sky)
    rng = Random(i * 41)
    p = a.draw.polygon
    l = a.line
    r = a.draw.rectangle
    d = a.disc
    d(321 if i % 2 else 188, 227, 154, sun)
    for j in range(4):
        x, y = rng.randint(0, 389), rng.randrange(74, 275)
        l([(x, y), (x + 83, y)], MOON, 7)
        l([(x + 24, y - 9), (x + 70, y - 9)], MOON, 12)
    for j in range(2):
        p(
            [(0, 452 - j * 53)]
            + [(k, 350 - j * 34 + 41 * sin(0.026 * k) + rng.random() * 6) for k in range(0, 528, 16)]
            + [(512, 491), (0, 491)],
            (sea, ink)[j],
        )
    r((0, 386, 512, 565), sea)
    for j in range(41):
        x, y = rng.randrange(0, 513), rng.randrange(400, 538)
        l([(x, y), (x + rng.randint(3, 56), y)], sky, 3)
    if i == 0:
        p([(256, 376), (283, 149), (327, 149), (355, 376)], MOON)
        p([(268, 149), (305, 96), (340, 149)], RED)
        for k in range(4):
            t = 0.462 + pi * k / 2

            def point(u, v):
                return 305 + u * cos(t) + v * sin(t), 154 - u * sin(t) + v * cos(t)

            p([point(38, 1), point(132, 1), point(132, 31), point(38, 31)], ink)
            l([point(0, 0), point(145, 0)], RED, 9)
        r((292, 301, 327, 381), RED)
        egret(a, 130, 267, 92, PAPER)
    elif i == 1:
        for x in (146, 376):
            l([(x, 413), (259, 219)], ink, 14)
        for t in (178, 158, 36):
            a.draw.ellipse((259 - t, 221 - t, 259 + t, 221 + t), outline=ink, width=6)
        for k in range(12):
            t = k * pi / 6
            x, y = 259 + 178 * cos(t), 221 + 178 * sin(t)
            l([(259, 221), (x, y)], ink, 4)
            a.draw.rounded_rectangle((x - 17, y, x + 17, y + 38), radius=7, fill=[BLUE, MOON, TEAL][k % 3])
            r((x - 13, y + 6, x + 13, y + 19), ink)
        d(259, 221, 28, AMBER)
    elif i == 2:
        whale(a, 272, 238, 0.95, ink)
        for k in range(10):
            x, y = rng.randrange(77, 447), rng.randrange(345, 489)
            p([(x - 11, y), (x + 6, y - 4), (x + 16, y), (x + 6, y + 6)], AMBER)
            p([(x + 8, y), (x + 19, y - 8), (x + 19, y + 7)], AMBER)
    elif i == 3:
        for x in range(72, 492, 63):
            r((x, 377, x + 9, 441), ink)
        r((63, 369, 471, 383), ink)
        p([(173, 371), (196, 131), (241, 131), (264, 371)], MOON)
        for z in [149, 219, 289]:
            r((194 - (z - 149) * 0.1, z, 244 + (z - 149) * 0.1, z + 38), RED)
        r((174, 117, 267, 129), NAVY)
        r((196, 76, 242, 119), ink)
        r((204, 83, 234, 113), AMBER)
        p([(183, 76), (219, 46), (252, 76)], RED)
        p([(238, 96), (443, 71), (440, 143)], MOON)
    elif i == 4:
        for j in range(6):
            x = 51 + 84 * j
            l([(x, 485), (x + 32, 121 + 59 * (j % 3))], ink, 13)
            blossoms(a, x + 32, 121 + 59 * (j % 3), 72)
        p([(124, 298), (395, 298), (344, 503), (162, 503)], MOON)
        r((131, 342, 393, 387), RED)
    elif i == 5:
        for j in range(3):
            x = 86 + 146 * j
            l([(x, 423), (x, 217 - j * 39)], ink, 8)
            p([(x + 6, 236 - j * 39), (x + 6, 384), (x + 115, 384)], (RED, MOON, AMBER)[j])
            p([(x - 53, 411), (x + 128, 411), (x + 86, 449), (x - 13, 449)], ink)
    elif i == 6:
        r((175, 163, 334, 453), MOON)
        r((161, 151, 347, 169), RED)
        p([(167, 151), (254, 29), (341, 151)], TEAL)
        d(254, 249, 71, ink)
        d(254, 249, 64, AMBER)
        l([(212, 219), (254, 249), (302, 214)], ink, 9)
        for k in range(6):
            r((190 + k * 24, 333, 201 + k * 24, 435), ink)
        r((0, 415, 512, 476), RED)
        for i0 in range(8):
            r((9 + i0 * 64, 422, 54 + i0 * 64, 452), MOON)
    else:
        r((90, 197, 422, 432), ink)
        for j in range(10):
            x = 55 + j * 40
            p([(x, 145), (x + 40, 145), (x + 40, 216), (x + 20, 239), (x, 216)], MOON if j % 2 else RED)
        for j in range(5):
            for k in range(3):
                d(148 + j * 55, 306 + k * 40, 26, [AMBER, LEAF, PETAL][(j + k) % 3])
        r((66, 387, 446, 461), RED)
    r((0, 547, 512, 768), ink)
    a.text(255, 612, NAMES[i][0], 51, MOON, "cn")
    a.text(255, 689, NAMES[i][1], 34, AMBER, 4)
    a.draw.rectangle((15, 15, 497, 752), width=6, outline=PAPER)
    return a


def whale(a, x, y, s, c):
    # Streamlined profile and a split fluke in silhouette.
    def coords(points):
        return [(x + u * s, y + v * s) for u, v in points]

    a.draw.polygon(
        coords(
            [
                (-237, -37),
                (-213, -78),
                (-146, -94),
                (-32, -79),
                (108, -36),
                (153, -68),
                (153, -99),
                (105, -122),
                (134, -146),
                (180, -134),
                (195, -152),
                (236, -162),
                (229, -113),
                (196, -91),
                (194, -19),
                (145, 17),
                (40, 75),
                (-83, 94),
                (-163, 81),
                (-221, 35),
            ]
        ),
        c,
    )
    a.draw.polygon(coords([(-95, 32), (55, 73), (79, 123), (18, 118)]), c)
    a.line(coords([(-232, -14), (-182, 8), (-91, 19)]), TURQUOISE, max(3, round(s * 6)))
    a.disc(x - 86 * s, y - 7 * s, 6 * s, AMBER)


def art():
    sheet = Atlas("Journey", 2048)
    for i in range(8):
        sheet.place("Print" + str(i), (i % 4) * 512, (i // 4) * 768, print_block(i))
    for i, (title, en) in enumerate(
        [
            ("西渡口  ·  白鹭岛", "WEST  PIER"),
            ("公园  ·  钟楼站", "SAIL  PARK"),
            ("鲸歌馆", "WHALE  HALL"),
            ("花鸟温室", "PALM  HALL"),
        ]
    ):
        for j in range(2):
            a = Art(512, 192, NAVY)
            a.draw.rounded_rectangle((4, 4, 508, 188), radius=12, outline=AMBER, width=5)
            a.arrow(427 if j else 85, 94, (0 if j else 180), AMBER, 49)
            a.text(198 if j else 319, 60, title, 38, MOON, "cn")
            a.text(198 if j else 319, 134, en, 31, TURQUOISE, 4)
            sheet.place("Way" + str(i) + str(j), i * 512, 1536 + j * 192, a)
    for j, (a0, b0) in enumerate([("日  光  路", "SOLAR    ROAD"), ("琴  叶  巷", "LYRE    LANE")]):
        a = Art(1024, 128, TEAL)
        a.text(260, 61, a0, 66, MOON, "cn")
        a.text(712, 60, b0, 52, MOON, 4)
        sheet.place("Street" + str(j), j * 1024, 1920, a)
    sheet.save()


if __name__ == "__main__":
    art()
