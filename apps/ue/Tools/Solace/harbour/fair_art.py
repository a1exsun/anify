"""A single sheet for the enamel cabins, berth notices and roof medallions."""

from math import sin, cos, pi
from paint import Art, Atlas, BONE, SUN

CREAM = "#fff3d2"
BLUE = "#154456"
MINT = "#93d9bd"
CORAL = "#cc5132"


def motif(a, x, y, size, palette):
    dark, light, accent = palette
    a.disc(x, y, size, dark)
    a.disc(x, y, size * 0.95, SUN)
    a.disc(x, y, size * 0.92, dark)
    for j in range(12):
        theta = pi * j / 6

        def point(alpha, r):
            return x + size * cos(theta + alpha) * r, y + size * sin(theta + alpha) * r

        a.draw.polygon(
            [point(0, 0.284), point(-0.129, 0.531), point(0, 0.804), point(0.129, 0.531)],
            fill=accent if j % 2 else light,
        )
        a.disc(*point(pi / 12, 0.717), size * 0.041, SUN)
    a.disc(x, y, 0.3 * size, light)
    a.disc(x, y, 0.256 * size, CORAL)
    a.disc(x, y, 0.167 * size, SUN)


def notice(w, h, color):
    a = Art(w, h, color)
    for i, weight in ((10, 4), (19, 2)):
        a.draw.rounded_rectangle((i, i, w - i, h - i), radius=19, outline=SUN, width=weight)
    return a


def sheet():
    s = Atlas("Halo", 1024)
    a = Art(512, 512, BLUE)
    motif(a, 256, 256, 255, (BLUE, CREAM, MINT))
    s.place("halo", 0, 0, a)
    a = notice(512, 512, BLUE)
    a.text(256, 82, "晴 空 之 环", 71, BONE, "cn")
    a.text(256, 148, "H A L O    /    S E A S I D E", 25, SUN)
    a.line([(33, 183), (479, 183)], MINT, 2)
    for j, (han, eng) in enumerate(
        (
            ("等候开门", "WAIT FOR THE GATE"),
            ("进舱乘坐", "BOARD & PRESS RIDE"),
            ("一圈后下车", "EXIT AFTER ONE TURN"),
        )
    ):
        y = 240 + 96 * j
        a.disc(77, y, 32, MINT)
        a.text(77, y, str(j + 1), 43, BLUE)
        a.text(132, y - 16, han, 44, CREAM, "cn", "lm")
        a.text(132, y + 25, eng, 23, MINT, 2, "lm")
    s.place("steps", 512, 0, a)
    a = notice(1024, 192, BLUE)
    motif(a, 103, 96, 68, (CORAL, CREAM, SUN))
    a.text(398, 96, "晴 空 之 环", 82, BONE, "cn")
    a.text(793, 93, "H A L O", 87, SUN, "book")
    s.place("head", 0, 512, a)
    for j, (cn, en) in enumerate((("候 车 线", "WAIT BEHIND LINE"), ("请 勿 倚 靠", "STAND CLEAR"))):
        a = Art(512, 128, CORAL)
        a.text(256, 47, cn, 64, CREAM, "cn")
        a.text(256, 100, en, 28, CREAM)
        s.place(["wait", "rail"][j], 512 * j, 704, a)
    a = Art(768, 192, CREAM)
    a.crest(91, 98, 69, CORAL)
    a.text(455, 72, "PORT MERIDIAN", 67, BLUE, "book")
    a.text(455, 143, "S O U T H   B O A R D W A L K", 31, CORAL)
    s.place("port", 0, 832, a)
    s.place("plain", 768, 832, Art(256, 192, "#ffffff"))
    s.save()


if __name__ == "__main__":
    sheet()
