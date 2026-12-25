"""Enamel boards, salt-bleached timber and rippled beach for Sun Pier."""

from math import sin, cos, pi
from random import Random
from PIL import Image
import numpy as np
from paint import Atlas, Art, BRINE, BONE, SUN
from reception_art import fibre

INK = "#19314b"
MINT = "#208587"
CREAM = "#fff4d5"
LIFE = "#c6382a"
GOLD = "#faae37"


def sand():
    n = 512
    yy, xx = np.mgrid[:n, :n]
    x = xx * 2 * pi / n
    y = yy * 2 * pi / n
    rng = np.random.default_rng(5165)

    def noise(k):
        grid = rng.standard_normal((k, k)).astype(np.float32)
        return np.asarray(Image.fromarray(grid).resize((n, n), Image.Resampling.BICUBIC))

    ripple = np.sin(x * 4 + y * 13 + np.sin(y * 3 + x * 0.7) * 1.532 + noise(5))
    level = (
        noise(512) * 13.84
        + noise(26) * 3.25
        + noise(9) * 4.02
        + ripple * 4.21
        + np.maximum(0.0, ripple) ** 7 * 5.41
    )
    arr = np.array([225, 193, 142]) + level[..., None] * np.array([0.757, 0.879, 1.187])
    a = Art(n, n, INK)
    a.image.paste(Image.fromarray(np.uint8(np.clip(arr, 0, 255))))
    gen = Random(237)
    for i in range(420):
        u, v = gen.uniform(0, 512), gen.uniform(0, 512)
        d = 0.24 + gen.random() ** 6 * 1.67
        a.disc(u, v, d, gen.choice(["#ac8c65", "#c9a673", "#ffdfb2", "#ffeace"]))
    return a


def timber():
    n = 512
    yy, xx = np.mgrid[:n, :n]
    seed = np.random.default_rng(237)
    grain = seed.normal(0, 6, (n, n)) + seed.normal(0, 5, (n, 1)) + 2.44 * np.sin((yy + np.sin(xx * 0.023)) * 2.16)
    planks = seed.normal(0, 14, (8, 1))[yy // 64, 0]
    grain += planks + np.where(yy % 64 <= 1, -118, np.where(yy % 64 <= 3, 34, 0))
    grain += np.where(np.minimum(xx, 511 - xx) < 1, -82, 0)
    for i in (9, 55):
        for j in (17, 495):
            grain[((yy % 64 - i) ** 2 + (xx - j) ** 2) < 8] -= 104
    return Image.fromarray(np.uint8(np.clip(np.array([182, 127, 81]) + grain[..., None], 0, 255)))


def waves(a, y, c):
    for j in range(2):
        a.line([(x, y + 17 * j + 7 * sin(x * pi / 54)) for x in range(0, a.image.width + 2, 3)], c, 6)


def crest(a, x, y, r):
    a.disc(x, y, r, CREAM)
    a.disc(x, y, r * 0.94, MINT)
    a.disc(x, y - r * 0.182, r * 0.562, GOLD)
    for i in range(3):
        a.line(
            [(x + u * r / 75, y + r * (0.056 + 0.169 * i + 0.051 * sin(u * pi / 39))) for u in range(-75, 76, 2)],
            CREAM,
            max(4, int(r * 0.089)),
        )


def fascia():
    a = Art(1024, 256, INK)
    a.draw.rounded_rectangle((6, 6, 1017, 249), 17, outline=GOLD, width=6)
    crest(a, 140, 128, 93)
    a.text(601, 85, "日  光  栈  桥", 107, CREAM, "cn")
    a.text(596, 187, "S U N   P I E R", 56, GOLD, 2)
    return fibre(a)


def guide(w, t, s, c):
    a = Art(w, 128, c)
    a.draw.rectangle((5, 5, w - 6, 122), outline=CREAM, width=4)
    a.text(w * 0.5, 49, t, 42, CREAM, "cn")
    a.text(w * 0.5, 94, s, 20, CREAM, 2)
    return a


if __name__ == "__main__":
    a = Atlas("Coast", 1024)
    a.place("strand", 0, 0, sand())
    a.place("pier", 512, 0, timber())
    a.place("fascia", 0, 512, fascia())
    for i, field in enumerate(
        [
            ("rescue", "海 滨 救 护", "RESCUE    02", LIFE),
            ("jetty", "近 海 灯 塔", "LIGHTHOUSE", INK),
            ("sand", "贝 壳 湾", "SHELL BEACH", MINT),
            ("guard", "泳 区 边 界", "NO SWIMMING", LIFE),
            ("sail", "航 海 会", "SAILING CLUB", INK),
            ("ferry", "游 船 码 头", "WHARF    03", MINT),
            ("reef", "潮 汐 礁", "TIDAL REEF", INK),
            ("towel", "更 衣 亭", "CHANGING", MINT),
        ]
    ):
        k, t, s, c = field
        a.place(k, (i % 4) * 256, 768 + (i // 4) * 128, guide(256, t, s, c), 6)
    a.save()
