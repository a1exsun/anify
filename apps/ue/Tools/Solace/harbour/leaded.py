"""The six stained glass lights of the public passage at No. 08. Original artwork."""

from math import sin, cos, pi
from random import Random
from paint import Atlas, Art
from PIL import Image
import numpy as np

LEAD = "#142e37"
GOLD = "#ffbf45"
PALE = "#ffe8b6"
FOAM = "#c1e7ce"
IVORY = "#fff6d7"
FIRE = "#ee6a32"
FLAME = "#c43b26"
EMERALD = "#17887e"
PINE = "#0f564e"
KING = "#22658e"
LAPIS = "#154368"


def pane(k):
    # Each cartoon is drawn inside the spring of an actual round masonry arch.
    x = 168
    rng = Random(667 + k)
    a = Art(336, 512, LEAD)

    def poly(points, c, t=4):
        a.draw.polygon(points, c)
        a.line(points + [points[0]], LEAD, t)

    def disk(u, v, r, c):
        a.disc(u, v, r + 3, LEAD)
        a.disc(u, v, r, c)

    def line(pts, c, t=5):
        a.line(pts, LEAD, t + 5)
        a.line(pts, c, t)

    # sunlit wedges
    cold = [LAPIS, KING, "#187d9d", "#2ba6ab"]
    warm = ["#ea703f", "#ed8d3a", "#f6bd4a", "#f1c775"]
    cycle = [warm, cold, warm, warm, cold, cold]
    for j in range(26):
        t, u = 2 * pi * j / 26, 2 * pi * (j + 1) / 26
        poly(
            [(x, 183), (x + 390 * cos(t), 183 + 390 * sin(t)), (x + 390 * cos(u), 183 + 390 * sin(u))],
            cycle[k][j % 4],
        )
    disk(x, 183, 100, EMERALD if k in (0, 2) else GOLD)
    disk(x, 183, 89, PALE if k % 2 == 0 else IVORY)
    # Two rows of mainland, islands, and an intricate shoreline
    for j, c in enumerate([PINE, LAPIS, EMERALD]):
        poly(
            [(0, 364)]
            + [(u, 243 + 17 * j - 26 * cos(0.026 * u + j + k) - rng.random() * 35) for u in range(-4, 400, 34)]
            + [(339, 364)],
            c,
        )
    for i in range(6):
        c = [KING, EMERALD, LAPIS, "#5bc3c3", PINE, EMERALD][i]
        poly(
            [(0, 514)]
            + [(q, 295 + 38 * i + 8 * sin(0.056 * q + 3 * k + i * 0.7)) for q in range(-5, 344, 7)]
            + [(340, 514)],
            c,
        )
    if k == 0:  # Departure
        poly([(37, 324), (294, 308), (255, 365), (101, 377)], FIRE)
        line([(50, 346), (278, 335)], GOLD, 7)
        line([(152, 113), (152, 321)], LEAD)
        poly([(143, 134), (143, 293), (51, 299)], PALE)
        poly([(167, 129), (288, 284), (167, 292)], IVORY)
        poly([(218, 194), (241, 222), (162, 248), (164, 216)], FIRE)
        poly([(151, 113), (220, 122), (151, 141)], FLAME)
        for u in (113, 162, 216):
            disk(u, 354 - (u - 110) * 0.066, 7, IVORY)
    if k == 1:  # The cyclorama
        for s in (-1, 1):
            line([(x, 221), (x + s * 94, 369)], GOLD, 14)
        for j in range(12):
            p = (x + 116 * cos(j * pi / 6), 221 + 116 * sin(j * pi / 6))
            q = (x + 116 * cos((j + 1) * pi / 6), 221 + 116 * sin((j + 1) * pi / 6))
            line([(x, 221), p], LEAD, 3)
            line([p, q], PALE, 4)
        for j in range(12):
            u, v = x + 116 * cos(j * pi / 6), 221 + 116 * sin(j * pi / 6)
            disk(u, v, 15, FIRE if j % 2 else GOLD)
            line([(u - 9, v - 3), (u + 9, v - 3)], FOAM, 7)
        disk(x, 221, 31, FIRE)
        disk(x, 221, 19, IVORY)
    if k == 2:  # The keeper
        poly([(117, 327), (148, 182), (189, 182), (223, 335)], IVORY)
        for i in range(3):
            v = 196 + i * 47
            poly(
                [(x - 27 - i * 10, v), (x + 26 + 10 * i, v), (x + 33 + i * 10, v + 22), (x - 32 - 10 * i, v + 22)],
                FLAME,
            )
        poly([(133, 192), (133, 135), (203, 135), (203, 192)], LEAD)
        disk(x, 163, 22, GOLD)
        poly([(119, 135), (168, 99), (217, 135)], FLAME)
        for s in [-1, 1]:
            poly([(168 + 36 * s, 152), (168 + 160 * s, 130), (168 + 160 * s, 197), (168 + 36 * s, 168)], PALE)
        poly([(22, 387), (109, 322), (214, 315), (294, 360), (339, 418), (238, 381), (124, 366)], PINE)
    if k == 3:  # Daybreak express
        for u in (-72, 88, 248):
            poly([(u, 378), (u + 32, 216), (u + 54, 216), (u + 77, 378)], PALE)
        poly([(0, 202), (336, 202), (336, 235), (0, 235)], LEAD)
        for i in range(2):
            u = 12 + 161 * i
            poly([(u, 155), (u + 118, 155), (u + 153, 181), (u + 153, 213), (u, 213)], LAPIS)
            for j in range(4):
                q = u + 5 + j * 34
                poly([(q, 167), (q + 26, 167), (q + 26, 186), (q, 186)], FOAM, 3)
            line([(u, 199), (u + 151, 199)], FIRE, 9)
        for j in range(3):
            u = 27 + j * 98
            poly([(u, 396), (u + 63, 311), (u + 64, 396)], IVORY)
    if k == 4:  # Camellia pond
        for u, v, r in [(94, 245, 52), (247, 317, 60), (152, 380, 43)]:
            disk(u, v, r, EMERALD)
            for i in range(6):
                t = i * pi / 3
                disk(u + 0.365 * r * cos(t), v + 0.365 * r * sin(t), r * 0.292, FLAME if i % 2 else FIRE)
            disk(u, v, r * 0.215, PALE)
        for j in range(3):
            u = 115 + 57 * j
            line([(u - 24, 141 + j * 15), (u, 153 + j * 15), (u + 20, 130 + j * 15)], IVORY, 8)
    if k == 5:  # The crescent and the harbour
        disk(184, 166, 73, KING)
        for u, v, h in [(6, 291, 64), (58, 355, 159), (134, 322, 73), (198, 337, 122), (276, 296, 115)]:
            poly([(u, v), (u, v - h), (u + 47, v - h), (u + 47, v)], LAPIS)
            for i in range(2):
                for j in range(int(h / 24)):
                    a.draw.rectangle(
                        (u + 9 + i * 19, v - 20 - j * 23, u + 20 + i * 19, v - 8 - j * 23),
                        PALE if (i + j) % 3 else FIRE,
                    )
        for u, v in [(70, 129), (237, 95), (105, 90), (209, 146)]:
            poly(
                [
                    (
                        u + (16 if j % 2 == 0 else 6) * cos(j * pi / 4),
                        v + (21 if j % 2 == 0 else 6) * sin(j * pi / 4),
                    )
                    for j in range(8)
                ],
                PALE,
                2,
            )
    for j in range(15):
        u, v = rng.randrange(18, 289), rng.randrange(410, 472)
        a.line([(u, v), (u + rng.randint(13, 32), v)], rng.choice([PALE, FOAM, GOLD]), 4)
    for r, c in [(160, LEAD), (154, GOLD), (146, LEAD)]:
        a.line(
            [(168 - r, 499)]
            + [(168 - r * cos(t * pi / 60), 168 - r * sin(t * pi / 60)) for t in range(61)]
            + [(168 + r, 499), (168 - r, 499)],
            c,
            9,
        )
    # Faceting in the colour. Bright seams follow the drawn lead rather than a noise grid.
    yy, xx = np.mgrid[0:512, 0:336]
    rng = np.random.default_rng(389 + k)
    seed = rng.normal(0, 1, (52, 34))
    ripple = np.asarray(Image.fromarray(seed.astype(np.float32)).resize((336, 512), Image.Resampling.BICUBIC))
    gain = 1.0 + 0.054 * np.sin(xx * 0.072 + yy * 0.22 + ripple * 2.4) + 0.042 * ripple
    return Image.fromarray(np.uint8(np.clip(np.asarray(a.image) * gain[..., None], 0, 255)))


if __name__ == "__main__":
    sheet = Atlas("Glasswalk", 1024)
    for k in range(6):
        sheet.place(f"panel{k}", k % 3 * 340, k // 3 * 512, pane(k), 4)
    sheet.save()
