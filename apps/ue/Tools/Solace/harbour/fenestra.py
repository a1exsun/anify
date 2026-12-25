"""Paint occupied windows for the higher floors, brise soleil and frost lines."""

import numpy as np
from PIL import Image, ImageDraw
from paint import Art, Atlas, BRINE, BONE, FLAME, SUN
from pavers import grain

rng = np.random.default_rng(12335)


def windows(seed, w=512, h=512):
    y = np.arange(h, dtype=np.float32)[:, None, None] / h
    v = np.array(([123, 167, 186], [89, 149, 173], [125, 159, 164], [149, 179, 183])[seed % 4])
    sky = (1 - y) * v + y * np.array([53, 79, 86])
    reflection = Image.fromarray(np.uint8(np.tile(sky, (1, w, 1))))
    d = ImageDraw.Draw(reflection, "RGBA")
    for _ in range(12):
        x = rng.integers(0, w)
        d.rectangle((x, int(rng.integers(h // 2, h)), x + int(rng.integers(30, 158)), h), fill=(21, 40, 56, 65))
    for i in range(2):
        x = rng.integers(64, 432)
        d.polygon([(x - 80, 0), (x, 0), (x - 280, h), (x - 356, h)], fill=(234, 249, 255, 28))
    if seed % 5 == 0:
        d.rectangle((20, 20, w - 20, h - 20), fill=(254, 195, 119, 150))
    if seed % 3 == 0:
        for i in range(3):
            end = rng.integers(6, 22) + 11 * (i % 2)
            for j in range(1, end):
                d.rectangle((i * w // 3 + 9, j * 12, (i + 1) * w // 3 - 9, j * 12 + 8), (228, 222, 194, 133))
    else:
        for x0 in (-7, w - 127):
            for i in range(rng.integers(8, 16)):
                x = x0 + i * 11
                d.rectangle((x, 12, x + 8, h - 20), (236, 224, 196, int(rng.integers(64, 158))))
    for x in (0, 171, 341, 511):
        d.rectangle((x - 7, 0, x + 7, h), fill="#324549")
        d.line((x - 7, 0, x - 7, h), fill="#aea28d", width=3)
    for z in (0, 129, 511):
        d.rectangle((0, z - 8, w, z + 8), fill="#314045")
        d.line((0, z - 8, w, z - 8), fill="#9ea8a2", width=3)
    d.rectangle((0, 0, w, 56), fill=(18, 31, 39, 64))
    return grain(reflection, (1, 1, 1.6, 1.4))


def skyline(color, index):
    w = 512
    a = Art(w, w, color)
    for i in range(6):
        for j in range(8):
            x = i * 85 + 6
            y = j * 64 + 7
            c = rng.choice(
                ["#5a818f", "#658289", "#638292", "#7692a5", "#93b4bd", "#586e79", "#638292", "#b7bbaf", "#abbbc6"]
            )
            a.draw.rectangle((x, y, x + 73, y + 46), fill=c)
            a.line([(x, y + 44), (x, y), (x + 74, y)], "#495864", 4)
            if index % 2:
                a.line([(x + 37, y), (x + 37, y + 46)], color, 5)
            if rng.random() < 0.3:
                a.draw.rectangle((x + 3, y + 3, x + 69, y + 16), fill="#bcbeb3")
            if index > 1:
                a.line([(x - 4, y + 53), (x + 78, y + 53)], "#7d8888", 6)
    return a


def decoration():
    a = Art(1024, 512, BRINE)
    for i in range(3):
        a.line(
            [
                (26 + i * 7, 27 + i * 7),
                (998 - i * 7, 27 + i * 7),
                (998 - i * 7, 485 - i * 7),
                (26 + i * 7, 485 - i * 7),
                (26 + i * 7, 27 + i * 7),
            ],
            SUN,
            3,
        )
    a.crest(514, 166, 134)
    a.text(514, 291, "岬 岸 街 八 号", 70, BONE, "cn")
    a.text(514, 392, "0 8   /   C A P E    S T R E E T", 43, SUN)
    return a


def frieze():
    a = Art(1024, 256, "#39716f")
    for x in range(0, 1025, 128):
        for j in range(5):
            r = 112 - j * 18
            a.draw.arc((x - r, 162 - r, x + r, 162 + r), 180, 359, fill="#c2a76c", width=4)
        for i in range(2):
            a.draw.arc((x - 48, 153 + i * 17, x + 48, 232 + i * 17), 0, 179, fill="#e9c479", width=5)
    return a


def paint():
    c = Atlas("Crown")
    for i in range(8):
        c.place("window" + str(i), 512 * (i % 4), 512 * (i // 4), windows(i))
    for i, col in enumerate(["#c9c8bc", "#94aeb8", "#cab6a5", "#a0aaa8"]):
        c.place("grid" + str(i), 512 * i, 1024, skyline(col, i))
    c.place("address", 0, 1536, decoration())
    c.place("comb", 1024, 1536, frieze())
    a = Art(1024, 256, "#193d45")
    a.crest(141, 147, 108)
    a.text(600, 132, "S O L A C E", 138, BONE, "book")
    c.place("entry", 1024, 1792, a)
    c.save()


if __name__ == "__main__":
    paint()
