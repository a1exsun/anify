"""Sawn harbour granite, porphyry, cast iron and road markings for Cape Street."""

from math import cos, sin, pi
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from paint import Art, Atlas, BONE, BRINE, SUN, FLAME

rng = np.random.default_rng(88468)


def field(w, h, cell):
    return np.asarray(
        Image.fromarray(rng.normal(0, 1, (max(1, h // cell), max(1, w // cell))).astype("float32")).resize(
            (w, h), Image.Resampling.BICUBIC
        )
    )


def grain(pic, strength):
    w, h = pic.size
    values = np.asarray(pic, dtype=np.float32)
    shift = np.zeros((h, w))
    for i, r in enumerate(strength):
        shift += r * field(w, h, 1 << i)
    return Image.fromarray(np.uint8(np.clip(values + shift[:, :, None], 0, 255)))


def pavement(w, h, base, count, jitter, stone=True):
    a = Art(w, h, "#77766b")
    nx, ny = count
    for j in range(ny):
        for i in range(-1, nx):
            l, t = int((i + (j % 2) * 0.5) * w / nx), j * h // ny
            r, b = l + w // nx, t + h // ny
            value = tuple(
                int(q) for q in np.clip(np.array(base) + rng.normal(0, jitter) + rng.normal(0, 2.17, 3), 0, 255)
            )
            a.draw.rounded_rectangle((l + 1, t + 1, r - 2, b - 2), 3, fill=value)
            a.line([(l + 1, b - 3), (l + 1, t + 2), (r - 3, t + 2)], tuple(min(255, v + 20) for v in value), 2)
            a.line([(l + 3, b - 2), (r - 2, b - 2), (r - 2, t + 3)], tuple(max(0, v - 27) for v in value), 2)
    if stone:
        for _ in range(940):
            x, y = rng.uniform(0, w), rng.uniform(0, h)
            a.line([(x, y), (x + rng.uniform(1, 6), y + 1)], rng.choice(["#babbb1", "#dfdccc", "#aaa691"]), 1)
    return grain(a.image, (8, 3, 1.4, 1.2, 2, 0.75, 3))


def asphalt():
    w = 1024
    a = Art(w, w, "#858686")
    for _ in range(19):
        x, y = rng.random(2) * w
        for i in range(rng.integers(4, 37)):
            p, q = x + rng.normal(0.7, 4), y + rng.uniform(1, 7)
            a.line([(x, y), (p, q)], "#666360", 1)
            x, y = p, q
    for _ in range(22104):
        x, y = rng.random(2) * w
        a.disc(x, y, rng.uniform(0.28, 1.31), rng.choice(["#626364", "#a5a29d", "#999691", "#686967"]))
    return grain(a.image, (13.8, 5.1, 4.5, 1.9, 0.95, 2.8, 2.1, 2.4))


def iron():
    a = Art(512, 512, "#64635c")
    for r, c in (
        (256, "#2b3034"),
        (248, "#99938a"),
        (238, "#3d413d"),
        (230, "#626663"),
        (217, "#333632"),
        (208, "#525760"),
    ):
        a.disc(256, 256, r, c)
    for radius, count in ((98, 16), (138, 24), (178, 33)):
        for j in range(count):
            t = j * 2 * pi / count
            x, y = 256 + radius * cos(t), 256 + radius * sin(t)
            a.disc(x, y + 3, 12, "#191f28")
            a.disc(x, y, 10, "#827c72")
            a.disc(x, y + 1, 6, "#4d5151")
    a.disc(256, 256, 75, "#383a3a")
    a.disc(256, 256, 70, "#696865")
    a.crest(256, 264, 66, "#aea995")
    for x in (53, 459):
        a.draw.rounded_rectangle((x - 9, 227, x + 9, 285), 4, fill="#26282a")
    return grain(a.image, (7, 5, 2, 3))


def crossing():
    a = Art(512, 512, "#5c5e62")
    for j in range(0, 512, 64):
        for i in range(0, 512, 64):
            x, y = i + 32, j + 32
            a.draw.rounded_rectangle((i + 2, j + 2, i + 61, j + 61), 5, fill="#6e7175")
            a.disc(x, y + 4, 15, "#212328")
            a.disc(x, y - 2, 15, "#a4a7a8")
            a.disc(x, y, 13, "#757980")
    return grain(a.image, (5, 2, 3))


def lawn():
    a = Art(512, 512, "#94ad61")
    for i in range(33900):
        x, y = rng.random(2) * 512
        a.line(
            [(x, y), (x + rng.normal(0, 1.35), y - rng.uniform(1, 7))],
            rng.choice(["#758f45", "#c3c576", "#9db463", "#659053", "#75a352"]),
            1,
        )
    return grain(a.image, (8, 7, 3, 5, 3, 6, 7))


def draw():
    sheet = Atlas("Piazza")
    sheet.place("asphalt", 0, 0, asphalt())
    sheet.place("walk", 1024, 0, pavement(1024, 1024, (207, 200, 184), (6, 12), 6))
    sheet.place("bonds", 0, 1024, pavement(1024, 512, (184, 110, 75), (8, 8), 13, False))
    sheet.place("iron", 1024, 1024, iron())
    sheet.place("tactile", 1536, 1024, crossing())
    sheet.place("lawn", 0, 1536, lawn())
    sheet.place("quay", 512, 1536, pavement(512, 512, (146, 143, 133), (6, 12), 14))
    sheet.place("granite", 1024, 1536, grain(Image.new("RGB", (512, 512), "#b6b4ab"), (10, 8, 3, 1, 5, 3)))
    sheet.place("paint", 1536, 1536, grain(Image.new("RGB", (512, 512), "#f7f5e4"), (14, 3, 3, 1, 2, 1, 4)))
    sheet.save()


if __name__ == "__main__":
    draw()
