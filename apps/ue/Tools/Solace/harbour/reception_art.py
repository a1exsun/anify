"""Colour separations for the No.08 concierge and reading room."""

from random import Random
from math import sin, cos, pi
import numpy as np
from PIL import Image, ImageFilter
from paint import Art, Atlas, SUN, BONE, BRINE, FLAME

DUSK = "#1f5058"
SKY = "#4a9092"
PINE = "#113e45"
CLOUD = "#f9e6b5"
TIDE = "#d85d37"
GOLD = "#edb05a"


def fibre(a, scale=2.1):
    rng = np.random.default_rng(3213)
    lum = np.asarray(a.image, np.float32)
    h, w = lum.shape[:2]

    def octave(mul):
        return np.asarray(
            Image.fromarray(rng.normal(size=(h // mul, w // mul)).astype("f")).resize(
                (w, h), Image.Resampling.BICUBIC
            )
        )

    delta = (0.72 * octave(1) + 0.33 * octave(4) + 0.51 * octave(27)) * scale
    a.image = Image.fromarray(np.clip(lum + delta[..., None], 0, 255).astype("uint8"))
    return a


def horizon():
    a = Art(1536, 768, "#f7dbac")
    r = Random(21203)
    d = a.draw
    a.disc(926, 230, 171, TIDE)
    for x, y, l in ((150, 169, 264), (1121, 254, 309), (485, 63, 165), (762, 338, 230), (1262, 113, 357)):
        for j in range(3):
            w = l * r.uniform(0.32, 1.3)
            c = x + r.uniform(-79, 90)
            d.rounded_rectangle((c - w * 0.49, y, c + w * 0.51, y + 11), radius=6, fill=CLOUD)
            y += 14
    for i, col in enumerate(("#d3c19b", "#8fada3", "#538989", "#2c696e")):
        pts = [(-1, 529)]
        for j in range(31):
            u = j / 30
            h = min(1, abs(u - 0.60) * 2.18) * (125 + 60 * cos(u * 8.7 + i) + r.uniform(3, 103))
            pts.append((1536 * u, 380 + i * 33 - h))
        d.polygon(pts + [(1538, 529)], fill=col)
    d.rectangle((0, 445, 1536, 768), fill=SKY)
    for j in range(460):
        t = r.random()
        x = r.uniform(0, 1536)
        l = r.uniform(3, 50) * (t + 0.3)
        y = 448 + t * 315
        color = r.choice([DUSK, "#81aaaa", "#a5bbac", "#b4d7bd"])
        if abs(x - 926) < 120 + 110 * t:
            color = r.choice([GOLD, CLOUD, "#fcb86d"])
        a.line([(x - l, y), (x + l, y)], color, int(1 + 4 * t))
    # Signal house on the sea stack. A tiny gallery is cut into the crown.
    x, y = 477, 433
    for j in range(7):
        w = 24 + j * 1.94
        d.polygon(
            [
                (x - w, y - 238 + j * 34),
                (x + w, y - 238 + j * 34),
                (x + w + 2, y - 204 + j * 34),
                (x - w - 2, y - 204 + j * 34),
            ],
            fill=CLOUD if j % 2 == 0 else TIDE,
        )
        if not j % 2:
            d.rectangle((x - 6, y - 231 + j * 34, x + 6, y - 211 + j * 34), fill=DUSK)
    d.rectangle((432, 188, 522, 202), fill=PINE)
    d.rectangle((450, 140, 504, 189), fill=GOLD)
    a.disc(477, 159, 13, BONE)
    for u in range(3):
        a.line([(450 + 27 * u, 139), (450 + 27 * u, 190)], PINE, 5)
    for u in range(9):
        a.line([(435 + u * 10, 172), (435 + u * 10, 190)], PINE, 2)
    a.line([(435, 172), (515, 172)], PINE, 3)
    d.polygon([(437, 141), (477, 105), (517, 141)], fill=PINE)
    a.line([(477, 72), (477, 112)], PINE, 5)
    a.disc(477, 72, 8, PINE)
    for j in range(3):
        x = 249 + j * 51
        h = 366 - j * 17
        d.rectangle((x, h, x + 90, 439), fill=CLOUD)
        d.polygon([(x - 9, h), (x + 35, h - 40), (x + 86, h - 40), (x + 98, h)], fill=TIDE)
        for i in range(3):
            d.rectangle((x + 9 + i * 24, h + 8, x + 19 + i * 24, h + 31), fill=PINE)
    d.polygon(
        [
            (0, 332),
            (147, 379),
            (198, 407),
            (317, 380),
            (546, 417),
            (596, 446),
            (685, 463),
            (628, 484),
            (385, 493),
            (299, 515),
            (137, 509),
            (0, 550),
        ],
        fill=DUSK,
    )
    for x, y, s in [(741, 538, 0.63), (1022, 621, 1.18), (1244, 510, 0.54)]:

        def pt(u, v):
            return x + s * u, y + s * v

        d.polygon([pt(-110, -4), pt(92, -4), pt(68, 18), pt(-80, 21)], fill=PINE)
        a.line([pt(0, -177), pt(0, 0)], DUSK, 4)
        d.polygon([pt(-5, -170), pt(-87, -19), pt(-5, -19)], fill=CLOUD)
        d.polygon([pt(7, -141), pt(76, -23), pt(7, -23)], fill=GOLD)
        d.polygon([pt(0, -172), pt(0, -147), pt(-45, -161)], fill=TIDE)
    for x, y, radius in [(706, 181, 39), (624, 225, 30), (1092, 89, 32), (1177, 131, 19), (1356, 191, 42)]:
        for s in (-1, 1):
            a.line(
                [(x, y), (x + s * radius * 0.54, y - radius * 0.42), (x + s * radius, y - radius * 0.334)], PINE, 5
            )
    for s in (-1, 1):
        for i in range(8):
            x = 768 + s * (795 - 66 * i)
            y = 499 + i * 35 + r.uniform(-45, 51)
            a.disc(x, y, 128 - i * 6, PINE)
            for j in range(10):
                d1 = r.uniform(-pi, 0)
                a.disc(x + 99 * cos(d1), y + 88 * sin(d1), 30 - i, r.choice([DUSK, PINE]))
        for i in range(12):
            x = 768 + s * r.uniform(263, 841)
            y = 768
            length = r.uniform(109, 247)
            angle = r.uniform(0.085, 0.83)

            def pt(u, v):
                return x + s * (u * cos(angle) - v * sin(angle)), y - v * cos(angle) - u * sin(angle)

            a.line([pt(0, 0), pt(0, length)], GOLD, 4)
            for j in range(5):
                for k in (-1, 1):
                    q = j * length * 0.155
                    d.polygon([pt(0, q), pt(k * 18, q + 17), pt(k * 32, q + 61), pt(k * 8, q + 41)], fill=GOLD)
            a.disc(*pt(0, length), r.uniform(6, 14), TIDE)
    return fibre(a, 3.4)


def clock():
    a = Art(512, 512, BONE)
    for r, ink in ((244, PINE), (238, CLOUD), (225, PINE), (221, BONE), (135, GOLD), (130, BONE)):
        a.disc(256, 256, r, ink)
    for i in range(60):
        t = i * pi / 30

        def p(r):
            return 256 + sin(t) * r, 256 - cos(t) * r

        index = i % 5 == 0
        a.line([p(184 if index else 202), p(214)], PINE, 7 if index else 2)
        if index:
            a.text(*p(161), i // 5 or 12, 35, PINE, "book")
    a.text(256, 310, "SOLACE", 24, BRINE, "book")
    a.text(256, 342, "PORT MERIDIAN", 14, DUSK, 2)
    a.crest(256, 189, 44, TIDE)
    return a


def runner():
    a = Art(1024, 512, PINE)
    d = a.draw
    for k, c in ((9, GOLD), (16, TIDE), (24, BONE), (32, SKY), (59, BONE), (66, PINE), (77, DUSK)):
        d.rectangle((k, k, 1023 - k, 511 - k), fill=c)
    for i in range(16):
        for y in (45, 467):
            a.disc(93 + i * 56, y, 7, CLOUD)
    for j in range(7):
        for x in (45, 979):
            a.disc(x, 85 + j * 57, 7, CLOUD)
    for j in range(8):
        for i in range(16):
            x = 119 + i * 52
            y = 93 + j * 44
            d.arc((x - 31, y - 22, x + 31, y + 34), 183, 357, fill=SKY, width=3)
    for cx, r in [(246, 98), (778, 98), (512, 161)]:
        for dy in (-1, 1):
            for dx in (-1, 1):
                for f in range(3):
                    x, y = cx + dx * 0.85 * r, 256 + dy * 0.85 * r
                    c, l = cos(f * pi / 8), sin(f * pi / 8)

                    def pt(u, v):
                        return x + dx * (u * c - v * l) * r, y + dy * (v * c + u * l) * r

                    d.polygon([pt(0, 0), pt(0.26, -0.08), pt(0.57, 0), pt(0.33, 0.07)], fill=[SUN, TIDE, CLOUD][f])
        for f, c in [(1, GOLD), (0.97, PINE), (0.92, BONE), (0.89, TIDE), (0.71, CLOUD), (0.69, PINE)]:
            h = r * f
            d.polygon([(cx - h, 256), (cx, 256 - h), (cx + h, 256), (cx, 256 + h)], fill=c)
        a.crest(cx, 256, r * 0.445, GOLD)
    return fibre(a, 8)


def leaflet():
    a = Art(512, 768, "#e5b26e")
    d = a.draw
    d.rectangle((13, 13, 499, 755), outline=PINE, width=4)
    a.text(256, 90, "Meridian", 96, PINE, "book")
    a.text(256, 191, "海 风 简 报", 53, PINE, "cn")
    d.rectangle((44, 258, 468, 562), fill=PINE)
    a.crest(256, 401, 154, CLOUD)
    a.text(256, 631, "THE    SUN    ISSUE", 37, PINE, 2)
    a.text(256, 698, "07   /   VOL.  18", 28, PINE, 2)
    return fibre(a)


def design():
    sheet = Atlas("Clef")
    sheet.place("sunset", 0, 0, horizon())
    sheet.place("issue", 1536, 0, leaflet())
    sheet.place("clockDial", 0, 768, clock())
    sheet.place("runner", 512, 768, runner())
    source = Art(512, 512, BONE)
    for i in range(4):
        for j in range(4):
            source.crest(64 + i * 128, 64 + j * 128, 51, DUSK if (i + j) % 2 else TIDE)
    sheet.place("embroidery", 1536, 768, fibre(source, 5))
    for i in range(12):
        a = Art(256, 96, "#f6e6b7")
        a.text(128, 47, f"{i+1:02d}  F", 65, PINE, "book")
        sheet.place("level" + str(i + 1), 256 * (i % 4), 1280 + i // 4 * 96, a)
    for i, (a, b) in enumerate([("接待处", "CONCIERGE"), ("信 箱", "MAIL"), ("休息厅", "LOUNGE")]):
        plaque = Art(512, 160, PINE)
        plaque.text(256, 55, a, 68, GOLD, "cn")
        plaque.text(256, 122, b, 38, BONE, 2)
        sheet.place("desk" + str(i), 512 * (i % 2), 1568 + 160 * (i // 2), plaque)
    a = Art(1024, 384, BONE)
    a.text(512, 93, "PORT  MERIDIAN", 91, PINE, "book")
    a.text(512, 222, "访 客 登 记", 80, PINE, "cn")
    a.text(512, 319, "G U E S T    R E G I S T E R", 39, DUSK, 2)
    sheet.place("logbook", 1024, 1280, a)
    for i in range(2):
        a = Art(512, 384, BONE if i else SKY)
        a.crest(256, 137, 128, PINE if i else GOLD)
        a.text(256, 307, "S O L A C E", 54, PINE if i else BONE, "book")
        sheet.place("folio" + str(i), 1024 + 512 * i, 1664, a)
    sheet.save()


if __name__ == "__main__":
    design()
