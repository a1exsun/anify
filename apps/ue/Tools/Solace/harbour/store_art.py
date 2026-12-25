"""Architectural ceramics and the visual identities of the two Cape Street cafés."""

from math import sin, cos, pi
from random import Random
import numpy as np
from PIL import Image, ImageDraw
from paint import Art, Atlas, BONE, BRINE, FLAME, SUN
from pavers import grain, pavement
from reception_art import fibre

RED = "#ac3d26"
PETAL = "#f69d61"
BUFF = "#ffd994"
MINT = "#80cebf"
SEA = "#105069"
NAVY = "#152f40"
PEARL = "#f9f4d7"


def ceramic(w, loggia):
    a = Art(w, w, "#697376" if loggia else "#ad8d76")
    d = a.draw
    rng = Random(70412)
    n = 6 if loggia else 8
    ink = SEA if loggia else RED
    trim = MINT if loggia else PETAL
    deep = (48, 101, 115) if loggia else (139, 71, 46)
    pale = (235, 230, 208) if loggia else (241, 218, 181)
    for i in range(n):
        for j in range(n):
            x, y = (i + 0.5) * w / n, (j + 0.5) * w / n
            r = w / n / 2
            box = (x - r + 1.5, y - r + 1.5, x + r - 1.5, y + r - 1.5)
            shade = rng.uniform(-14, 6)

            def tint(col):
                return tuple(round(v + shade) for v in col)

            d.rounded_rectangle(box, radius=3, fill=tint(pale))
            a.line([(x - r + 2, y + r - 3), (x - r + 2, y - r + 2), (x + r - 3, y - r + 2)], BONE, 2)
            if loggia:
                for s in (-1, 1):
                    for t in (-1, 1):
                        d.polygon(
                            [(x + s * r, y + t * r), (x + s * r, y + t * r * 0.62), (x + s * r * 0.62, y + t * r)],
                            fill=ink,
                        )
                        p = x + r * 0.47 * s
                        q = y + r * 0.47 * t
                        a.disc(p, q, r * 0.18, trim)
                for k in range(4):
                    m = pi * k / 2

                    def pt(u, v):
                        return x + r * (u * cos(m) - v * sin(m)), y + r * (u * sin(m) + v * cos(m))

                    d.polygon([pt(0.11, 0), pt(0.58, 0.25), pt(0.86, 0), pt(0.58, -0.25)], fill=tint(deep))
                a.disc(x, y, r * 0.18, ink)
                a.disc(x, y, r * 0.107, SUN)
            else:
                for s in (-1, 1):
                    for t in (-1, 1):
                        d.polygon(
                            [(x + s * r, y + t * r), (x + s * r, y + t * r * 0.53), (x + s * r * 0.53, y + t * r)],
                            fill=tint(deep),
                        )
    return grain(a.image, (5, 2, 1, 1, 1, 2))


def wall():
    a = Art(512, 512, "#ecddc9")
    r = Random(1712)
    for j in range(16):
        for i in range(-1, 6):
            x = round((i + 0.5 * (j % 2)) * 512 / 6)
            y = j * 32
            v = r.uniform(-12, 10)
            col = tuple(int(v + c + r.gauss(0, 3)) for c in (189, 105, 70))
            a.draw.rounded_rectangle((x + 1, y + 2, x + 84, y + 30), radius=2, fill=col)
            a.line([(x + 3, y + 28), (x + 3, y + 3), (x + 82, y + 3)], "#d69270", 1)
            a.line([(x + 4, y + 30), (x + 84, y + 30)], "#703929", 1)
    return grain(a.image, (9, 5, 4, 3, 2, 1))


def floor():
    a = Art(512, 512, "#583927")
    d = a.draw
    r = Random(2204)
    for j in range(12):
        height = 512 / 12
        for i in range(-1, 2):
            x = 256 * i + (j % 3) * 256 // 3
            y = round(j * height)
            col = r.uniform(-14, 12)
            tint = lambda v: tuple(int(c + v) for c in (182, 129, 79))
            d.rectangle((x + 1, y + 1, x + 255, y + height - 1), fill=tint(col))
            for _ in range(21):
                v = r.uniform(4, 38)
                rstop = r.randrange(79, 252)
                freq = r.uniform(5, 9)
                a.line(
                    [(x + t * 6, y + v + 1.3 * sin(t / freq + v)) for t in range(1, rstop // 6)],
                    tint(col + r.uniform(-15, 17)),
                    1,
                )
    return grain(a.image, (6, 2, 1, 3, 2))


def croissant(a, x, y, r):
    # Hand-drawn crescent. The tips curl in under the five high folds.
    d = a.draw
    d.polygon(
        [
            (x + t * r, y + v * r)
            for t, v in (
                (-0.83, 0.074),
                (-0.615, -0.196),
                (-0.36, -0.373),
                (0, -0.44),
                (0.36, -0.373),
                (0.615, -0.196),
                (0.83, 0.074),
                (0.69, 0.383),
                (0.335, 0.244),
                (0, 0.133),
                (-0.335, 0.244),
                (-0.69, 0.383),
            )
        ],
        fill=PETAL,
    )
    for s in (-1, 1):
        d.polygon(
            [
                (x + s * r * 0.51, y - 0.21 * r),
                (x + s * r * 0.88, y + 0.04 * r),
                (x + s * r * 0.94, y + 0.58 * r),
                (x + s * r * 0.68, y + 0.37 * r),
                (x + s * r * 0.49, y + 0.3 * r),
            ],
            fill=PETAL,
        )
    for i in (-2, 2, -1, 1, 0):
        u = x + 0.239 * i * r
        v = y + r * (0.071 * i * i - 0.127)
        az = 0.422 * i

        def pt(j, k):
            return u + r * (j * cos(az) - k * sin(az)), v + r * (j * sin(az) + k * cos(az))

        d.polygon(
            [pt(-0.224, -0.361), pt(-0.08, -0.42), pt(0.19, -0.371), pt(0.123, 0.276), pt(-0.141, 0.276)],
            fill=BUFF,
            outline=RED,
            width=int(max(2, r / 40)),
        )
        a.line([pt(-0.125, -0.249), pt(0.119, -0.215)], BONE, max(1, int(r / 25)))


def cup(a, x, y, r):
    a.disc(x + r * 0.536, y - r * 0.081, r * 0.343, BONE)
    a.disc(x + r * 0.536, y - r * 0.081, r * 0.212, SEA)
    a.draw.chord((x - 0.69 * r, y - 0.96 * r, x + 0.69 * r, y + 0.536 * r), 0, 180, fill=BONE)
    a.draw.ellipse((x - 0.69 * r, y - 0.372 * r, x + 0.69 * r, y - 0.123 * r), fill=BUFF)
    a.draw.ellipse((x - 0.579 * r, y - 0.323 * r, x + 0.579 * r, y - 0.16 * r), fill=NAVY)
    a.line([(x - 0.84 * r, y + 0.558 * r), (x + 0.872 * r, y + 0.558 * r)], BONE, int(r * 0.093))
    for i in range(-1, 2):
        a.line(
            [(x + i * r * 0.279 + r * 0.054 * sin(0.378 * j), y - r * (0.457 + j * 0.021)) for j in range(19)],
            MINT,
            int(r * 0.046),
        )


def brand(bread):
    a = Art(512, 512, RED if bread else SEA)
    ink = RED if bread else SEA
    for i, color in ((249, BONE), (234, ink), (225, BUFF), (218, ink)):
        a.disc(256, 256, i, color)
    if bread:
        croissant(a, 256, 204, 154)
    else:
        cup(a, 256, 232, 151)
    a.text(256, 353, "MATIN" if bread else "MOOR", 67, BONE, "book")
    a.text(256, 413, "B A K E R Y" if bread else "C O F F E E", 22, BUFF, 2)
    return a


def hanging(bread):
    a = Art(1024, 256, RED if bread else SEA)
    a.draw.rounded_rectangle((11, 11, 1013, 245), radius=34, outline=BUFF, width=5)
    a.text(516, 89, "晨间面包房" if bread else "泊岸咖啡", 106, BONE, "cn")
    a.text(513, 190, "B O U L A N G E R I E" if bread else "C O F F E E    R O A S T E R S", 45, BUFF, 2)
    for x in (117, 907):
        if bread:
            croissant(a, x, 115, 78)
        else:
            cup(a, x, 138, 76)
    return a


def shopfront():
    sheet = Atlas("Maison")
    sheet.place("brick", 0, 0, wall())
    sheet.place("floret", 512, 0, ceramic(512, True))
    sheet.place("octagon", 1024, 0, ceramic(512, False))
    sheet.place("boards", 1536, 0, floor())
    for i in range(2):
        title = "matin" if i == 0 else "moor"
        sheet.place(title, 512 * i, 512, brand(i == 0))
        sheet.place(title + "Name", 1024, 512 + i * 256, hanging(i == 0))
        a = Art(512, 256, RED if i == 0 else SEA)
        a.text(256, 86, "营业中", 111, BONE, "cn")
        a.text(256, 196, "O  P  E  N", 57, BUFF, 2)
        sheet.place(title + "Open", 512 * i, 1024, a)
    a = Art(1024, 256, NAVY)
    for j in range(2):
        for i in range(-1, 16):
            x, y = i * 66 + j * 33, -68 + j * 142
            a.draw.rounded_rectangle((x, y, x + 64, y + 145), radius=24, fill="#417785", outline=MINT, width=3)
    sheet.place("tiles", 1024, 1024, a)
    a = Art(1024, 768, RED)
    a.text(512, 113, "MATIN", 156, BONE, "book")
    croissant(a, 512, 381, 252)
    a.text(512, 627, "现 烤 可 颂", 92, BONE, "cn")
    a.text(512, 717, "F R E S H   B A T C H    •    0 8 : 0 0", 31, BUFF, 2)
    sheet.place("matinBill", 0, 1280, fibre(a))
    a = Art(1024, 768, SEA)
    a.text(512, 103, "MOOR", 142, BONE, "book")
    cup(a, 512, 407, 215)
    a.text(512, 630, "今 日 手 冲", 92, BONE, "cn")
    a.text(512, 717, "S I N G L E    O R I G I N", 39, BUFF, 2)
    sheet.place("moorBill", 1024, 1280, fibre(a))
    sheet.save()


if __name__ == "__main__":
    shopfront()
