"""Flour-dusted crusts, paper bands and the blackboard at Matin."""

from math import cos, sin, pi
from random import Random
import numpy as np
from PIL import Image
from paint import Art, Atlas, SUN, BRINE, BONE
from pavers import grain, field
from store_art import RED, PETAL, BUFF, PEARL, croissant
from reception_art import fibre

CHALK = "#253b38"
MOSS = "#97c185"
WHEAT = "#edb363"
BERRY = "#c22c3e"
CATEGORIES = (
    ("黄油可颂", "CROISSANT", "4.80"),
    ("草莓塔", "BERRY TART", "6.20"),
    ("乡村面包", "PAIN DE CAMPAGNE", "7.50"),
    ("法棍", "BAGUETTE", "4.00"),
    ("柠檬卷", "LEMON ROLL", "5.40"),
    ("巧克力酥", "PAIN AU CHOCOLAT", "5.20"),
)


def flour(w=512):
    warp = field(w, w, 32)
    grainy = field(w, w, 4)
    broad = field(w, w, 79)
    p = np.clip(0.48 + 0.224 * broad + 0.106 * warp + 0.055 * field(w, w, 13) + 0.053 * grainy, 0, 1)
    v = np.interp(p, [0, 0.255, 0.721, 0.914, 1], [167, 217, 243, 249, 249])
    col = np.stack((v, v * 0.97, v * 0.89), axis=-1)
    crumbs = field(w, w, 2)
    col += np.where(crumbs[..., None] < -1.86, -49.0, 0.0)
    col += field(w, w, 1)[..., None] * 5
    return Image.fromarray(np.uint8(np.clip(col, 0, 255)))


def scored():
    w, h = 512, 512
    u, v = np.meshgrid(np.linspace(-1, 1, w), np.linspace(-1, 1, h))
    warp = field(w, h, 14)
    t = np.sqrt(u**2 + v**2)
    score = abs(np.sin((u + 0.17 * v + v * v * 0.24) * 12.98) - 0.64)
    strength = np.maximum(0, 1 - (v * v + u * u)) ** 0.52
    ridge = np.cos((u + 0.17 * v + v * v * 0.24) * 12.98)
    val = np.maximum(0, strength - 0.082 + 0.081 * warp - score * 1.72)
    val = np.where(ridge > 0.13, val, 0)
    col = np.clip(189 + 17 * warp + 87 * val + 10 * field(w, h, 42) + 4 * field(w, h, 2), 64, 248)
    return Image.fromarray(np.uint8(np.dstack([col * 0.84 + 83, col * 0.818 + 47, col * 0.828 + 31]).clip(0, 255)))


def ear(a, x, y, r, angle, ink=WHEAT):
    c, s = cos(angle), sin(angle)

    def p(u, v):
        return x + r * (u * c - v * s), y + r * (v * c + u * s)

    a.line([p(0, 0), p(0, -1)], ink, 3)
    for i in range(6):
        for side in (-1, 1):
            v = -0.25 - i * 0.123
            a.draw.polygon(
                [p(0, v), p(0.121 * side, v - 0.049), p(0.19 * side, v - 0.20), p(0.052 * side, v - 0.119)],
                fill=ink,
            )


def berry(a, x, y, r):
    d = a.draw
    a.disc(x, y, r, BUFF)
    a.disc(x, y, 0.87 * r, PEARL)
    for i in range(9):
        t = i * 2 * pi / 9
        a.disc(x + cos(t) * r * 0.58, y + sin(t) * r * 0.58, r * 0.198, BERRY)
    for i in range(3):
        t = i * 2 * pi / 3
        a.disc(x + cos(t) * r * 0.179, y + sin(t) * r * 0.177, r * 0.141, RED)


def menu():
    a = Art(1024, 1024, CHALK)
    d = a.draw
    for j in (14, 29):
        d.rounded_rectangle((j, j, 1024 - j, 1024 - j), radius=21, outline=BUFF, width=3)
    a.text(512, 109, "M A T I N", 105, BONE, "book")
    a.text(512, 201, "晨 间 面 包 房", 44, WHEAT, "cn")
    ear(a, 109, 196, 109, 0.47)
    ear(a, 919, 196, 109, -0.47)
    a.line([(79, 262), (945, 262)], BUFF, 3)
    for i, (name, sub, price) in enumerate(CATEGORIES):
        y = 336 + i * 86
        a.text(82, y, name, 41, BONE, "cn", "lm")
        a.text(384, y, sub, 29, BONE, 2, "lm")
        a.text(938, y, price, 49, BUFF, 2, "rm")
        for j in range(5):
            a.disc(763 + j * 13, y + 8, 2, WHEAT)
    a.line([(79, 828), (945, 828)], BUFF, 3)
    croissant(a, 178, 903, 84)
    berry(a, 858, 906, 63)
    a.text(512, 890, "每日新鲜出炉", 45, BONE, "cn")
    a.text(512, 958, "0 8 : 0 0    •    1 1 : 3 0    •    1 6 : 0 0", 25, WHEAT)
    return fibre(a, 7)


def bag(i):
    a = Art(512, 512, [BUFF, RED, CHALK][i])
    ink = RED if not i else PEARL
    a.draw.rectangle((17, 17, 495, 495), outline=ink, width=4)
    a.text(256, 91, "MATIN", 90, ink, "book")
    for k in (-1, 0, 1):
        ear(a, 256, 335, 164, k * 0.47, ink)
    a.text(256, 422, ["小麦粉", "裸麦粉", "燕麦片"][i], 65, ink, "cn")
    return fibre(a, 5)


def design():
    s = Atlas("Knead")
    s.place("menu", 0, 0, menu())
    s.place("crust", 1024, 0, flour())
    s.place("scored", 1536, 0, scored())
    for i in range(3):
        s.place("flour" + str(i), 512 * i, 1024, bag(i))
    for i, (name, sub, price) in enumerate(CATEGORIES):
        a = Art(512, 160, PEARL)
        d = a.draw
        d.rounded_rectangle((7, 7, 505, 153), radius=14, outline=RED, width=4)
        a.text(31, 56, name, 48, CHALK, "cn", "lm")
        a.text(34, 117, sub, 23, RED, 2, "lm")
        a.text(473, 76, price, 62, RED, 2, "rm")
        s.place("breadTag" + str(i), 512 * (i % 2) + 1024, 512 + 160 * (i // 2), a)
    a = Art(512, 512, PEARL)
    a.text(256, 77, "BONJOUR", 66, RED, "book")
    croissant(a, 256, 253, 179)
    a.text(256, 419, "M A T I N", 47, RED, 2)
    s.place("bonjour", 1536, 1024, a)
    a = Art(1024, 512, RED)
    for j in range(4):
        for k in range(9):
            ear(a, 51 + k * 112, 123 + j * 124, 92, 0.3 if k % 2 else -0.3, PEARL)
    s.place("rye", 0, 1536, fibre(a))
    a = Art(512, 256, "#193239")
    a.text(32, 48, "MATIN    /    01", 34, BUFF, 2, "lm")
    a.text(465, 144, "4.80", 132, BONE, 2, "rm")
    s.place("register", 1024, 1536, a)
    a = Art(512, 256, "#232023")
    a.text(256, 126, "208 °C", 115, "#ffbd62", 2)
    s.place("heat", 1536, 1536, a)
    a = Art(1024, 256, PEARL)
    for j in range(7):
        x = j * 147 + 72
        a.draw.rectangle((x - 67, 14, x + 67, 243), outline=CHALK, width=4)
        ear(a, x, 134, 103, -0.23, RED)
        a.text(x, 200, "MATIN", 34, CHALK, "book")
    s.place("spice", 1024, 1792, a)
    s.save()


if __name__ == "__main__":
    design()
