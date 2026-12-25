"""Backlit roller score cells, a dancing crab, drum cabinet and a roof gallery placard."""

from math import cos, sin, pi
from paint import Art, Atlas, BONE, SUN
from board_art import DARK, POOL, ROSE, VANILLA, RUBY, BLUE, MINT, CORAL, gull, strip, sunburst


def crab(a, x, y, r):
    for t in (-1, 1):
        for i in range(3):
            u = x + t * r * (0.47 + 0.19 * i)
            a.line(
                [(x + t * 0.18 * r, y), (u, y + r * 0.13 * i), (u + t * r * 0.15, y + r * (0.33 + 0.13 * i))],
                ROSE,
                int(r * 0.107),
            )
        a.line([(x + t * 0.331 * r, y - 0.31 * r), (x + t * 0.22 * r, y - 0.583 * r)], RUBY, int(r * 0.133))
        a.disc(x + t * 0.22 * r, y - 0.593 * r, 0.171 * r, BONE)
        a.disc(x + t * 0.2 * r, y - 0.56 * r, 0.087 * r, DARK)
        a.line([(x + t * 0.397 * r, y), (x + t * 0.778 * r, y - 0.317 * r)], RUBY, int(r * 0.126))
        u = x + t * 0.85 * r
        a.disc(u, y - 0.417 * r, 0.251 * r, CORAL)
        a.draw.polygon(
            [(u, y - 0.416 * r), (u - 0.111 * r, y - 0.677 * r), (u + 0.157 * r, y - 0.706 * r)], fill=VANILLA
        )
    a.draw.ellipse((x - r * 0.64, y - r * 0.395, x + r * 0.64, y + r * 0.367), fill=CORAL)
    a.draw.arc((x - r * 0.261, y - r * 0.23, x + r * 0.261, y + r * 0.17), 3, 177, BONE, int(r * 0.053))


def sheet():
    a = Atlas("Surf", 1024)
    for i, n in enumerate(("--", "10", "50", "100")):
        p = Art(256, 144, DARK)
        p.draw.rounded_rectangle((6, 6, 250, 138), 21, fill="#131d2a", outline="#63bda6", width=6)
        p.text(128, 66, n, 103, VANILLA if i == 3 else MINT, 2)
        a.place("pts" + str(i), 256 * i, 0, p)
    p = sunburst(1024, 232, DARK, BLUE)
    crab(p, 136, 117, 94)
    p.text(648, 69, "ROLLING TIDE", 79, VANILLA, 2)
    p.text(642, 167, "追 潮 滚 球", 75, BONE, "cn")
    a.place("rolling", 0, 144, p)
    p = Art(1024, 136, DARK)
    for j, n in enumerate([10, 50, 100, 50, 10]):
        x = (j + 0.5) * 1024 / 5
        p.draw.rounded_rectangle(
            (x - 94, 8, x + 94, 128), 27, outline=VANILLA, fill=[BLUE, POOL, RUBY, POOL, BLUE][j], width=7
        )
        p.text(x, 68, n, 77, BONE, 2)
    a.place("pockets", 0, 376, p)
    p = sunburst(512, 352, DARK, "#26395f")
    for j in range(3):
        for i in range(2):
            y = 56 + 118 * j
            x = 63 + i * 386
            p.disc(x, y, 45, POOL if i else RUBY)
            p.disc(x, y, 26, BONE)
    crab(p, 256, 142, 96)
    p.text(256, 266, "C O M B O", 37, VANILLA)
    p.text(256, 311, "0 2 4", 37, BONE)
    a.place("beat", 0, 512, p)
    p = Art(512, 352, BLUE)
    gull(p, 256, 118, 99)
    p.text(256, 258, "屋 顶 观 海 台", 53, BONE, "cn")
    p.text(256, 320, "U P S T A I R S", 31, SUN)
    a.place("roof", 512, 512, p)
    p = Art(1024, 160, DARK)
    p.text(512, 47, "对准中央红格时放球", 57, BONE, "cn")
    p.text(512, 115, "RELEASE ON RED   •   100 POINTS", 35, VANILLA)
    a.place("play", 0, 864, p)
    a.save()


if __name__ == "__main__":
    sheet()
