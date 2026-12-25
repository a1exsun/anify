"""Painted layers for The Paper Boat. RGBA at 1024², with a printable 2:1 establishing shot."""

from math import cos, sin, pi
import json
from random import Random
from PIL import Image, ImageDraw
from paint import Art, ART, BONE, SUN, BRINE
from east_art import boat, light, gull, CORN, PEONY, JAM, LACQUER, HIBISCUS, ORANGE, REEF, LAGOON, BLUEBIRD


def make():
    image = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    a = Art(1024, 512, LAGOON)
    d = a.draw
    rng = Random(4906)
    for j in range(512):
        if j < 314:
            k = (j / 314) ** 0.64
            color = (round(94 + 157 * k), round(79 + 87 * k), round(126 - 20 * k))
        else:
            k = (j - 314) / 198
            color = (round(37 - 15 * k), round(141 - 67 * k), round(146 - 31 * k))
        a.line([(0, j), (1024, j)], color, 1)
    a.disc(681, 211, 114, CORN)
    a.disc(681, 211, 105, "#ffecb1")
    for j in range(48):
        x = rng.randrange(1024)
        y = rng.randrange(12, 194)
        if x > 540 and x < 772:
            continue
        n = rng.randint(8, 74)
        a.line([(x, y), (x + n, y)], rng.choice([CORN, ORANGE, "#ea997f"]), rng.choice([1, 2, 3]))
    for i in range(3):
        p = []
        for x in range(0, 1026, 3):
            y = round(
                188
                + 44 * i
                + 53 * sin(x / 177 - 2)
                + 31 * cos(x / 61 + 2 * i)
                + 11 * cos(x / 21)
                + rng.uniform(-3, 4)
            )
            p.append((x, min(312, y)))
        d.polygon(p + [(1024, 330), (0, 330)], [PEONY, JAM, BLUEBIRD][i])
    for j in range(85):
        x = rng.randrange(1024)
        z = rng.randint(11, 80)
        h = round(z * (0.44 + abs(cos(x / 111)) * 0.6))
        d.rectangle((x, 327 - h, x + rng.randrange(8, 23), 328), fill=BLUEBIRD)
        for k in range(h // 10):
            a.line([(x + 4, 333 - h + k * 10), (x + 7, 333 - h + k * 10)], SUN, 2)
    for x in [188, 444, 902]:
        a.line([(x, 322), (x, 220), (x + 26, 189), (x + 54, 215)], BLUEBIRD, 7)
        d.rectangle((x - 9, 249, x + 21, 326), fill=BLUEBIRD)
        a.line([(x - 38, 261), (x + 63, 261)], BLUEBIRD, 4)
    for j in range(240):
        x = rng.randrange(1031)
        y = rng.randrange(332, 511)
        length = rng.randrange(5, 41)
        ink = rng.choice([REEF, LAGOON, "#6499a2", BLUEBIRD])
        if abs(x - 656) < rng.randint(33, 117):
            ink = rng.choice([SUN, CORN, HIBISCUS])
        a.line([(x, y), (x + length, y)], ink, rng.randrange(1, 5))
    image.paste(a.image, (0, 0))

    def blank(w, h):
        art = Art(w, h, LACQUER)
        art.image = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        art.draw = ImageDraw.Draw(art.image)
        return art

    a = blank(384, 208)
    boat(a, 188, 136, 1.02)
    image.paste(a.image, (0, 520))
    a = blank(352, 488)
    light(a, 156, 418, 0.984)
    a.draw.polygon([(6, 448), (78, 421), (161, 382), (268, 424), (343, 458), (233, 467), (78, 461)], BLUEBIRD)
    a.draw.polygon([(39, 444), (154, 418), (206, 432), (317, 459), (216, 452)], LAGOON)
    a.draw.polygon([(95, 421), (161, 382), (144, 413)], REEF)
    image.paste(a.image, (664, 520))
    a = blank(240, 152)
    gull(a, 120, 85, 103, BONE)
    image.paste(a.image, (400, 528))
    a = blank(640, 256)
    a.text(320, 99, "纸 船 去 远 方", 84, BONE, "cn")
    a.text(320, 204, "T H E   P A P E R   B O A T", 37, CORN, 2)
    image.paste(a.image, (8, 760))
    image.save(ART / "T_SolacePaper.png", compress_level=9)
    # Chart rectangles address a normalized 2048 square, even when a graphic is half-sized.
    (ART / "Paper.json").write_text(json.dumps({"paper": [0, 0, 2048, 1024, 8]}) + "\n")


if __name__ == "__main__":
    make()
