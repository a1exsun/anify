"""Painted enamel and blade signs in the two narrow streets around the fish hall."""

from math import sin, cos, pi
from paint import Art, Atlas
from reception_art import fibre

CREAM = "#fff0c9"
SUN = "#ffd35d"
MARINE = "#214e67"
CRIMSON = "#ac3936"
INK = "#192944"

SIGNS = [
    ("日光照相馆", "SUNROOM  •  PHOTO LAB", "#b3412a", CREAM, "110"),
    ("南风裁缝", "SOUTH  WIND", "#245253", "#a5e2d6", "112"),
    ("鲸湾洗衣", "WHALE  WASH", "#459698", CREAM, "114"),
    ("七粒面馆", "SEVEN  GRAINS", "#9b1d22", SUN, "109"),
    ("天台唱片", "SKYLINE  RECORDS", "#262e56", "#ffa392", "111"),
    ("邮差便利", "THE  CORNER  STORE", "#277060", "#ffdf69", "113"),
    ("花园旅舍", "ARBOR  HOUSE", "#32677d", "#ffcb84", "26"),
    ("蓝帆书店", "BLUE  SAIL  BOOKS", "#303250", "#7fe0cd", "28"),
]


def symbol(a, j):
    _, _, bg, col, _ = SIGNS[j]
    w = a.w / 256
    assert w == 1
    a.disc(128, 128, 124, col)
    a.disc(128, 128, 118, bg)
    d = a.draw
    if j == 0:
        d.rounded_rectangle((43, 83, 213, 185), 16, fill=col)
        d.rounded_rectangle((76, 69, 113, 103), 9, fill=col)
        a.disc(140, 131, 49, bg)
        a.disc(140, 131, 39, INK)
        a.disc(140, 131, 26, "#71a5af")
        a.disc(130, 120, 11, CREAM)
        a.disc(71, 106, 8, SUN)
    elif j == 1:
        for s in (-1, 1):
            p = 128 + 29 * s
            a.disc(p, 174, 29, col)
            a.disc(p, 174, 18, bg)
            a.line([(p, 151), (128, 126), (128 - 56 * s, 56)], col, 11)
        a.disc(128, 126, 9, SUN)
    elif j == 2:
        d.rounded_rectangle((61, 49, 195, 207), 12, fill=col)
        a.line([(68, 84), (192, 84)], bg, 8)
        a.disc(128, 144, 53, bg)
        a.disc(128, 144, 44, MARINE)
        d.chord((102, 118, 154, 170), 0, 180, fill=CREAM)
        a.disc(166, 67, 8, CRIMSON)
    elif j == 3:
        d.chord((47, 61, 209, 196), 0, 180, fill=col)
        d.rectangle((95, 189, 161, 201), fill=CREAM)
        for x in (98, 120, 142):
            a.line([(x + 8 * sin(v * 0.107), v) for v in range(46, 123)], CREAM, 7)
        for y in (58, 89):
            a.line([(145, y + 31), (205, y + 16)], SUN, 9)
    elif j == 4:
        a.disc(128, 128, 95, INK)
        for r in (56, 74, 92):
            for deg in (0, 180):
                d.arc((128 - r, 128 - r, 128 + r, 128 + r), deg + 8, deg + 48, fill=col, width=5)
        a.disc(128, 128, 42, col)
        a.disc(128, 128, 11, bg)
    elif j == 5:
        d.polygon([(46, 97), (210, 97), (186, 184), (70, 184)], fill=col)
        for s in (-1, 1):
            a.line([(128, 48), (128 + s * 56, 108)], CREAM, 12)
        for k in range(4):
            a.line([(92 + k * 24, 121), (92 + k * 24, 163)], bg, 7)
    elif j == 6:
        for k in range(5):
            u = 2 * k * pi / 5
            a.disc(128 + sin(u) * 58, 128 - cos(u) * 58, 34, col)
        a.disc(128, 128, 31, CRIMSON)
    else:
        for s in (-1, 1):
            d.polygon([(128, 96), (128 + s * 81, 61), (128 + s * 81, 167), (128, 193)], fill=col)
        a.line([(128, 89), (128, 203)], bg, 8)
        a.line([(138, 109), (166, 98), (166, 144), (153, 135), (138, 152)], SUN, 10)


def enamel():
    c = Atlas("Mews")
    for j, (name, en, bg, col, n) in enumerate(SIGNS):
        a = Art(896, 224, bg)
        a.draw.rounded_rectangle((9, 8, 886, 215), 14, outline=col, width=6)
        a.text(448, 83, "  ".join(name), 93, CREAM, "cn")
        a.text(448, 169, en, 45, col, 4)
        for x in (44, 849):
            a.disc(x, 116, 9, col)
        c.place("awning" + str(j), j % 2 * 896, j // 2 * 224, fibre(a, 4))
        a = Art(256, 768, bg)
        a.draw.rectangle((12, 12, 243, 755), outline=col, width=7)
        for i, ch in enumerate(name):
            a.text(128, 52 + (i + 0.5) * 656 / len(name), ch, 119 if len(name) > 4 else 139, CREAM, "cn")
        for y in (48, 721):
            a.line([(72, y), (184, y)], col, 9)
        c.place("blade" + str(j), j * 256, 896, a)
        a = Art(256, 256, bg)
        symbol(a, j)
        c.place("badge" + str(j), j * 256, 1664, a)
        a = Art(256, 128, MARINE)
        a.draw.rectangle((8, 8, 247, 119), outline=CREAM, width=6)
        a.text(128, 60, n, 83, CREAM, 4)
        c.place("number" + str(j), j * 256, 1920, a)
    for j, words in enumerate(("冲印", "营业", "面食")):
        a = Art(256, 288, (CRIMSON, MARINE, INK)[j])
        for k, ch in enumerate(words):
            a.text(128, 77 + 129 * k, ch, 113, SUN, "cn")
        c.place("lamp" + str(j), 1792, j * 288, a)
    c.save()


if __name__ == "__main__":
    enamel()
