"""Harbour club house colours, spinnaker mark, racing pennants and regatta notices."""

from math import pi, cos, sin
from paint import Atlas, Art, SUN
from poster_art import NAVY, TEAL, TURQUOISE, MOON, RED

GOLD = "#fca246"
LIGHT = "#99e5cc"
AZURE = "#2880bc"
WHITE = "#fff7e2"
RUST = "#d34428"
CLOUD = "#cde8fd"


def spinnaker(a, x, y, r):
    for points, paint in [
        ([(-0.128, 0.134), (-0.192, -0.991), (-0.808, 0.106)], WHITE),
        ([(-0.079, -0.943), (0.282, -0.692), (0.573, -0.393), (0.768, 0.152), (0.041, 0.152)], GOLD),
        ([(-0.918, 0.24), (0.976, 0.24), (0.64, 0.51), (-0.527, 0.51)], RED),
    ]:
        a.draw.polygon([(x + u * r, y + v * r) for u, v in points], paint)
    for j in range(2):
        a.line(
            [
                (x + (i - 30) * r / 34, y + r * (0.668 + j * 0.139 + 0.051 * sin(i * 0.18 + j * 0.412)))
                for i in range(61)
            ],
            LIGHT,
            max(1, round(0.054 * r)),
        )


def make():
    sheet = Atlas("Keel", 1024)
    a = Art(1024, 256, NAVY)
    a.draw.rounded_rectangle((7, 7, 1017, 249), radius=24, outline=SUN, width=6)
    spinnaker(a, 142, 128, 99)
    a.text(615, 89, "海 岬 帆 船 会", 82, WHITE, "cn")
    a.line([(299, 153), (932, 153)], SUN, 4)
    a.text(612, 198, "CAPE   SAILING   CLUB", 49, LIGHT, 4)
    sheet.place("Cape", 0, 0, a)
    a = Art(512, 512, TEAL)
    a.disc(256, 256, 253, SUN)
    a.disc(256, 256, 237, NAVY)
    spinnaker(a, 256, 252, 168)
    sheet.place("Club", 0, 256, a)
    a = Art(512, 512, WHITE)
    a.draw.rectangle((4, 4, 508, 508), outline=NAVY, width=12)
    a.text(252, 53, "潮  汐  表", 49, NAVY, "cn")
    a.text(252, 105, "T I D E     T A B L E", 31, TEAL, 4)
    for k in range(5):
        a.line([(51, 158 + k * 41), (461, 158 + k * 41)], CLOUD, 3)
        for j in range(7):
            a.line([(51 + j * 68, 148), (51 + j * 68, 326)], CLOUD, 3)
    a.line([(x, 242 + 68 * sin((x - 37) / 214 * 2 * pi)) for x in range(51, 461)], TEAL, 8)
    for j in range(4):
        x = 91 + j * 107
        a.disc(x, 242 + 68 * (1 - j % 2 * 2), 10, RUST)
        a.text(x, 364, ["02:20", "08:36", "14:52", "21:08"][j], 27, NAVY, 4)
    a.text(256, 444, "PORT  MERIDIAN", 42, TEAL, 4)
    sheet.place("Tides", 512, 256, a)
    for i, (x, y) in enumerate([(0, 768), (256, 768), (512, 768), (768, 768)]):
        ink = [NAVY, RED, TEAL, AZURE][i]
        a = Art(256, 256, ink)
        a.text(128, 61, "C A P E", 45, MOON, 4)
        a.text(128, 155, ["06", "39", "12", "57"][i], 124, WHITE, 5)
        a.line([(41, 222), (215, 222)], SUN, 9)
        sheet.place("Sail" + str(i), x, y, a)
    sheet.save()


if __name__ == "__main__":
    make()
