"""The flour that travels to Matin. Mill bag stamps and two working diagrams."""

from math import pi, sin, cos, radians
from paint import Atlas, Art
from packet_art import egret, CLOUD, NAVY, WARM, RUST, DEEP, TIDE, MINT
from PIL import Image

WHEAT = "#c98a37"


def wheat(a, x, y, size, lean, c):
    u = radians(lean)

    def p(w, h):
        return x + (w * cos(u) + h * sin(u)) * size, y + (w * sin(u) - h * cos(u)) * size

    a.line([p(0, 0), p(0, 0.91)], c, round(size * 0.035))
    for i in range(6):
        for d in (-1, 1):
            z = 0.23 + i * 0.118
            a.draw.polygon([p(0, z), p(0.101 * d, z + 0.051), p(0.166 * d, z + 0.19), p(0.047 * d, z + 0.13)], c)
    a.draw.polygon([p(0, 0.833), p(0.055, 0.94), p(0, 1.06), p(-0.055, 0.94)], c)


def flour():
    sheet = Atlas("Miller", 1024)
    for i, (c, n, d) in enumerate([(RUST, "WHEAT", "T 65"), (DEEP, "RYE", "T 130")]):
        a = Art(384, 512, "#edcd9e")
        a.draw.rounded_rectangle((4, 5, 380, 505), radius=26, width=6, outline=c)
        a.text(192, 54, "E G R E T", 52, c, 4)
        a.text(192, 104, "I S L A N D   M I L L", 24, c, 4)
        a.line([(25, 133), (359, 133)], c, 3)
        a.disc(192, 245, 101, c)
        for t in (-24, 0, 24):
            wheat(a, 192, 318, 145 if t == 0 else 127, t, CLOUD)
        a.text(192, 392, n, 54, c, "book")
        a.text(192, 459, d + "    •    25 kg", 26, c, 4)
        sheet.place(n, 384 * i, 0, a)
    a = Art(256, 256, DEEP)
    for d, c in [(121, CLOUD), (113, DEEP), (96, MINT), (91, TIDE)]:
        a.disc(128, 128, d, c)
    egret(a, 105, 136, 84, CLOUD)
    sheet.place("Seal", 768, 0, a)
    a = Art(256, 256, WARM)
    a.draw.rectangle((6, 6, 250, 250), width=6, outline=NAVY)
    a.text(128, 88, "01", 113, NAVY, 4)
    a.text(128, 187, "MATIN", 47, NAVY, 4)
    sheet.place("Matin", 768, 256, a)
    a = Art(768, 512, CLOUD)
    a.text(382, 56, "白 鹭 风 磨", 55, DEEP, "cn")
    a.line([(46, 104), (716, 104)], WHEAT, 4)
    a.disc(216, 234, 102, WARM)
    for x in (130, 312):
        a.draw.polygon([(219, 232), (x, 374), (219, 392)], CLOUD)
    a.draw.polygon([(137, 418), (195, 204), (240, 204), (282, 418)], TIDE)
    a.draw.polygon([(191, 204), (245, 204), (218, 172)], RUST)
    a.line([(146, 352), (284, 352)], DEEP, 10)
    for t in range(4):
        z = pi * t / 2 + 0.39

        def p(w, h):
            return 218 + cos(z) * w + sin(z) * h, 224 + sin(z) * w - cos(z) * h

        a.draw.polygon([p(0, 31), p(0, 107), p(28, 107), p(28, 31)], RUST)
        a.line([p(0, 0), p(0, 113)], NAVY, 8)
    a.disc(218, 223, 12, NAVY)
    for x in [65, 99, 144, 291, 331, 368]:
        wheat(a, x, 418, 68, -12, WHEAT)
    for j, (z, n) in enumerate([("风 帆", "S A I L S"), ("立 轴", "S H A F T"), ("石 磨", "M I L L S T O N E")]):
        y = 164 + j * 101
        a.disc(462, y + 6, 28, DEEP)
        a.text(462, y + 6, j + 1, 33, CLOUD, 4)
        a.text(605, y - 8, z, 33, NAVY, "cn")
        a.text(605, y + 26, n, 20, RUST, 4)
    a.draw.rectangle((0, 439, 768, 512), DEEP)
    a.text(384, 477, "FROM  SAIL  TO  STONE", 35, CLOUD, 4)
    sheet.place("Chart", 0, 512, a)
    a = Art(256, 512, CLOUD)
    a.draw.rounded_rectangle((3, 3, 253, 509), radius=12, outline=RUST, width=5)
    a.disc(127, 147, 80, WARM)
    egret(a, 116, 145, 89, DEEP)
    a.text(127, 275, "白鹭岛", 46, DEEP, "cn")
    a.text(127, 345, "EGRET", 52, RUST, 4)
    a.text(127, 403, "I S L E", 38, DEEP, 4)
    a.line([(37, 462), (220, 462)], WARM, 9)
    sheet.place("Entry", 768, 512, a)
    sheet.save()


if __name__ == "__main__":
    flour()
