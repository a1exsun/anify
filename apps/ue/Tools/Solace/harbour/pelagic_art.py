"""Oceanographic section drawings and illustrated labels for the seafront museum."""

from math import pi, sin, cos, sqrt
from random import Random

import numpy as np
from PIL import Image

from paint import Art, Atlas, BONE, BRINE, SUN
from poster_art import whale, NAVY, TEAL, TURQUOISE, AMBER, MOON, BLUE

MINT = "#a2ecde"
ICE = "#d1fffa"
TIDE = "#216c8c"
CORAL = "#ef7158"


def deep():
    # Refraction streaks as the backdrop of the shallow reef tank.
    w, h = 2048, 512
    rng = Random(55166)
    y, x = np.mgrid[:h, :w]
    x, y = x / h, y / h
    light = np.exp(-y * 3.75)
    v = x + y * 0.39 + 0.034 * np.cos(x * 11) + 0.003 * np.cos(y * 11 + x * 11)
    rays = (0.5 + 0.5 * np.cos(13.8 * v + 0.44 * np.cos(14.4 * v))) ** 4
    shine = 0.3 + 0.06 * np.sin(99 * v) + 0.23 * np.cos(32 * v) + 0.48 * rays
    levels = np.clip(light + shine * 0.57 * (1 - y), 0, 1)
    rgb = np.array([9, 40, 71]) + levels[:, :, None] * np.array([36, 136, 124])
    rgb += np.array([107, 84, 45]) * (np.exp(-y * 16) * shine)[:, :, None]
    a = Art(w, h, BLUE)
    a.image.paste(Image.fromarray(np.uint8(np.clip(rgb, 0, 255))))
    for k in range(4):
        color = ["#0e536f", "#125570", "#0d405c", "#072f49"][k]
        a.draw.polygon(
            [
                (x, 423 + sin((x - k * 216) * 0.022) * 49 + 22 * k + sin(x * 0.069) * 11 + rng.uniform(-8, 6))
                for x in range(0, 2057, 8)
            ]
            + [(2056, h), (0, h)],
            color,
        )
    for k in range(172):
        x, y = rng.randrange(12, w - 12), rng.randrange(3, 435)
        a.disc(x, y, rng.randrange(1, 3), TURQUOISE)
    for k in range(8):
        x, y = rng.randrange(66, w - 140), rng.randrange(85, 385)
        for j in range(13):
            u, v = x + rng.gauss(0, 72), y + rng.gauss(0, 19)
            r = rng.uniform(3, 15)
            a.draw.polygon(
                [
                    (u - r, v),
                    (u + 0.08 * r, v - 0.32 * r),
                    (u + r, v + 0.37 * r),
                    (u + 0.91 * r, v - 0.42 * r),
                    (u, v + 0.31 * r),
                ],
                BLUE,
            )
    return a


def glide(a, x, y, w, c):
    for s in (-1, 1):

        def p(u, v):
            return x + s * w * u, y + w * v

        a.draw.polygon(
            [
                p(u, v)
                for u, v in [
                    (0, -0.332),
                    (0.168, -0.317),
                    (0.371, -0.21),
                    (0.659, -0.169),
                    (0.872, -0.074),
                    (1, 0.126),
                    (0.915, 0.074),
                    (0.723, 0.062),
                    (0.329, 0.224),
                    (0.215, 0.329),
                    (0, 0.416),
                ]
            ],
            c,
        )
        a.line([p(0.155, -0.273), p(0.199, -0.427), p(0.148, -0.59), p(0.178, -0.527)], c, round(0.07 * w))
        a.disc(*p(0.186, -0.287), 0.025 * w, SUN)
        a.line([p(0.247, -0.162), p(0.375, -0.129), p(0.268, -0.041)], MOON, round(0.05 * w))
        for j in range(4):
            a.disc(*p(0.203 + 0.097 * j, 0.126 - j * 0.041), 0.014 * w, TURQUOISE)
    a.line(
        [(x, y + 0.27 * w), (x, y + 0.536 * w), (x - 0.082 * w, y + 0.793 * w), (x - 0.019 * w, y + 0.992 * w)],
        c,
        round(w * 0.025),
    )


def guide(number, cn, en, body):
    a = Art(1024, 512, NAVY)
    for j in range(10):
        a.line([(x, 296 + 18 * j - 12 * sin(0.016 * x + j * 0.42)) for x in range(0, 1027, 7)], BLUE, 2)
    a.text(47, 52, "W H A L E    H A L L     /    0" + str(number), 26, SUN, 4, "lm")
    a.line([(44, 91), (477, 91)], SUN, 3)
    a.text(45, 182, cn, 67, MOON, "cn", "lm")
    a.text(43, 258, en, 37, TURQUOISE, "book", "lm")
    a.draw.rectangle((30, 311, 485, 471), NAVY)
    for j, line in enumerate(body):
        a.text(44, 345 + 51 * j, line, 31, ICE, "light", "lm")
    a.disc(755, 255, 211, TEAL)
    a.disc(755, 255, 206, MINT)
    if number == 1:
        whale(a, 750, 265, 1.016, NAVY)
    if number == 2:
        glide(a, 755, 219, 229, NAVY)
    if number == 3:
        for i in range(8):
            a.disc(662 + i * 17, 406 - i * 27, 19 - i, SUN)
        for j in range(5):
            a.line(
                [(x, 268 + j * 22 + 22 * sin(0.014 * x) + sin(0.05 * x) * 18) for x in range(510, 1013)], TIDE, 8
            )
        for s in (-1, 1):
            a.draw.polygon(
                [
                    (755 + s * x, 246 - z)
                    for x, z in [(0, -51), (37, -47), (68, 2), (182, 23), (211, 45), (153, 67), (48, 51), (0, 20)]
                ],
                NAVY,
            )
    if number == 4:
        for j in range(6):
            a.line(
                [
                    (x, 238 + j * 21 + sin(x * 0.121) * sin(x * 0.038) * 66 + 16 * cos(0.055 * x))
                    for x in range(568, 943)
                ],
                TIDE,
                3,
            )
        for j in range(4):
            a.draw.arc((645 - 43 * j, 115 - 43 * j, 860 + 43 * j, 358 + 43 * j), 213, 305, NAVY, 8)
    return a


def main():
    sheet = Atlas("Sounding")
    sheet.place("Deep", 0, 0, deep())
    for k, words in enumerate(
        [
            ("座头鲸", "Humpback whale", ["抬头看向长长的胸鳍", "骨节像不像一只展开的手？"]),
            ("蝠鲼", "Manta ray", ["头部的一对瓣状鳍", "引导海水和食物进入口中"]),
            ("尾鳍", "The flukes", ["水平展开的尾鳍", "随着脊椎上下摆动"]),
            ("鲸歌", "Beneath the waves", ["节奏，停顿，反复的旋律", "歌声在海水中传向远方"]),
        ]
    ):
        sheet.place("Guide" + str(k), k % 2 * 1024, 512 + k // 2 * 512, guide(k + 1, *words))
    a = Art(512, 512, TEAL)
    a.disc(256, 256, 240, NAVY)
    a.disc(256, 256, 230, AMBER)
    a.disc(256, 256, 219, TEAL)
    glide(a, 256, 219, 196, ICE)
    sheet.place("Medallion", 0, 1536, a)
    for j, (cn, en) in enumerate(
        [
            ("主展厅", "WHALE HALL"),
            ("连桥", "GALLERY"),
            ("海洋生物", "REEF LIFE"),
            ("海边步道", "SEAFRONT"),
            ("日光路", "SOLAR RD"),
            ("鲸歌馆", "MUSEUM"),
        ]
    ):
        a = Art(512, 256, NAVY)
        a.text(256, 91, cn, 72, MOON, "cn")
        a.text(256, 189, en, 39, SUN, 4)
        sheet.place("Heading" + str(j), 512 + (j % 3) * 512, 1536 + j // 3 * 256, a)
    sheet.save()


if __name__ == "__main__":
    main()
