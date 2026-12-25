"""Tesserae for Flight Path, a pair of fired clay friezes marking the sailors' steps."""

import numpy as np
from PIL import Image
from math import pi, sin, cos
from random import Random
from paint import Atlas, Art
from poster_art import NAVY, BLUE, TEAL, TURQUOISE, RED, PETAL, AMBER, MOON, whale, egret


def ceramic(a, seed):
    # Vary the glaze of individual tiles, retaining the silhouettes at a distance.
    p = np.asarray(a.image).astype(np.float32)
    y, x = np.mgrid[0 : a.h, 0 : a.w]
    rng = np.random.default_rng(seed)
    value = rng.uniform(0.934, 1.076, (1 + a.h // 12, 1 + a.w // 12))
    p *= value[y // 12, x // 12, None]
    grout = (x % 12 == 0) | (y % 12 == 0)
    p[grout] = 0.784 * p[grout] + 0.216 * np.array([72, 91, 92])
    p[(y % 12) == 1] *= 1.073
    a.image = Image.fromarray(np.clip(p, 0, 255).astype("uint8"))
    return a


def distant(a):
    r = Random(2291)
    a.disc(264, 192, 174, AMBER)
    a.disc(264, 192, 143, RED)
    for j in range(40):
        x = r.randrange(0, 1024)
        y = r.randrange(58, 271)
        a.line([(x, y), (x + r.randrange(30, 133), y)], MOON if j % 2 else PETAL, r.randint(2, 5))
    for i, c in enumerate([PETAL, RED, BLUE]):
        edge = [
            (k * 16, 240 + i * 44 + 28 * sin(k * 0.23 + i * 0.45) + 11 * sin(k * 0.43) + r.randrange(-15, 14))
            for k in range(65)
        ]
        a.draw.polygon(edge + [(1024, 512), (0, 512)], c)
    # Stacked pagoda eaves and finial.
    for k in range(4):
        x = 809
        y = 236 - k * 43
        d = 94 - k * 12
        a.draw.rectangle((x - d * 0.633, y - 12, x + d * 0.633, y + 138 if k == 0 else y + 32), NAVY)
        for j in [-2, -1, 0, 1, 2]:
            u = x + j * d * 0.202
            a.draw.rectangle((u - 4, y + 4, u + 4, y + 24), AMBER)
        a.draw.polygon(
            [
                (x - d, y - 16),
                (x - d * 0.718, y - 12),
                (x, y - 34),
                (x + d * 0.718, y - 12),
                (x + d, y - 16),
                (x + d * 0.797, y),
                (x - d * 0.797, y),
            ],
            NAVY,
        )
        a.line([(x - d * 0.83, y), (x + d * 0.83, y)], AMBER, 4)
    a.line([(809, 37), (809, 83)], NAVY, 6)
    a.disc(809, 42, 7, RED)
    for j in range(7):
        x = j * 188 - 22
        y = 441 + 0.27 * (x - 540) + 0.0006 * (x - 314) ** 2
        a.disc(x, y, 168, TEAL)
        for r in range(174, 19, -21):
            a.draw.arc((x - r, y - r, x + r, y + r), 182, 350, TURQUOISE, 6)
    for i, (x, y, f) in enumerate(
        [(186, 213, 103), (405, 172, 146), (672, 104, 63), (601, 219, 64), (545, 104, 42)]
    ):
        egret(a, x, y, f, NAVY if i > 1 else MOON)
    whale(a, 736, 408, 0.697, MOON)
    for i in range(4):
        a.line([(x, 467 + i * 16 + 11 * sin(0.033 * x + 0.71 * i)) for x in range(1024)], NAVY, 6)


def reach(a):
    a.disc(761, 294, 222, PETAL)
    a.disc(761, 294, 193, RED)
    for i in range(12):
        x = i * 87
        a.draw.arc((x - 81, 260, x + 86, 443), 181, 320, AMBER, 5)
    for i in range(7):
        y = 372 + i * 25
        a.draw.polygon(
            [(x, y + 28 * sin(x * 0.011 + 0.378 * i)) for x in range(1024)] + [(1024, 512), (0, 512)],
            [BLUE, TEAL, TURQUOISE][i % 3],
        )
    whale(a, 477, 233, 1.055, NAVY)
    whale(a, 791, 350, 0.531, BLUE)
    for k in range(4):
        a.draw.arc((59 + 34 * k, 18 + 23 * k, 374 + 12 * k, 533 - 29 * k), 103, 267, TEAL, 8)
    for i in range(3):
        egret(a, 523 + 99 * i, 85 + 19 * i - 8 * i * i, 69 - 13 * i, MOON)
    for i in range(3):
        a.line([(x, 451 + i * 23 + 19 * sin(0.014 * x + 0.41 * i)) for x in range(1024)], MOON, 7)


def main():
    s = Atlas("Flotilla", 1024)
    for j, f in enumerate([distant, reach]):
        a = Art(1024, 512, TURQUOISE if j == 0 else AMBER)
        f(a)
        s.place("Mural" + str(j), 0, 512 * j, ceramic(a, 776 + j))
    s.save()


if __name__ == "__main__":
    main()
