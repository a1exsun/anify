"""House blends, port travel poster, pressure gauge and latte art for Moor, Cape Street."""

from math import sin, cos, pi, exp, sqrt
from random import Random
from paint import Art, Atlas, BONE, BRINE, SUN, FLAME
from store_art import cup, brand, BUFF, MINT, SEA, NAVY, PEARL
from reception_art import fibre


def boat(a, x, y, size, ink, leeward):
    d = a.draw

    def pt(u, v):
        return x + size * u, y + size * v

    d.polygon([pt(-0.84, -0.196), pt(0.79, -0.196), pt(0.456, 0), pt(-0.667, 0)], fill=ink)
    d.polygon([pt(-0.51, -0.27), pt(0.742, -0.27), pt(-0.37, -1.954)], fill=leeward)
    d.polygon([pt(-0.51, -0.39), pt(0.582, -0.39), pt(-0.37, -1.954)], fill=ink)
    d.polygon([pt(-0.579, -0.296), pt(-1.032, -0.296), pt(-0.425, -1.831)], fill=ink)
    for j in range(4):
        a.line(
            [pt(-0.51 + 0.18 * j, 0.078 + 0.109 * j), pt(0.39 - 0.1 * j, 0.078 + 0.109 * j)],
            ink,
            max(2, int(size * 0.038)),
        )


def cruise():
    a = Art(768, 1024, "#86ceca")
    d = a.draw
    a.disc(486, 359, 178, "#fbe6a8")
    for j in range(4):
        d.rounded_rectangle((127 + j * 39, 282 - j * 8, 330 - j * 28, 301), radius=7, fill=PEARL)
    for j, c in enumerate(("#80a5a1", "#608580", SEA)):
        d.polygon(
            [
                (i, 505 + 56 * j + (46 * sin(i / 99 + j * 0.68) + 16 * cos(i / 33) + 12 * sin(i / 19)))
                for i in range(0, 780, 5)
            ]
            + [(780, 815), (-2, 815)],
            fill=c,
        )
    d.rectangle((0, 651, 768, 1024), fill="#306f7b")
    for j in range(11):
        x = 486 + int(sin(3 * j) * 18)
        w = int(137 - 6 * j + 13 * sin(7 * j))
        d.rounded_rectangle((x - w, 655 + 16 * j, x + w, 663 + 16 * j), radius=4, fill=BUFF)
    boat(a, 239, 759, 201, PEARL, FLAME)
    boat(a, 525, 711, 79, NAVY, PEARL)
    boat(a, 611, 730, 46, NAVY, PEARL)
    a.text(384, 93, "SUN PIER", 133, PEARL, "book")
    a.text(384, 191, "M E R I D I A N     •     S O U T H", 37, NAVY, 2)
    for j in range(5):
        x = 345 + 54 * j
        y = 447 - 36 * j + 9 * cos(5 * j)
        for s in (-1, 1):
            a.line([(x + s * i, y - 0.5 * i + 0.016 * i * i) for i in range(23)], NAVY, 4)
    d.rectangle((0, 835, 767, 1024), fill=NAVY)
    a.text(384, 920, "日 光 栈 桥", 83, BONE, "cn")
    a.draw.rectangle((19, 19, 748, 1004), outline=PEARL, width=6)
    return fibre(a, 6)


def chalk():
    a = Art(1024, 1024, SEA)
    a.draw.rounded_rectangle((22, 22, 1001, 1001), radius=60, outline=BUFF, width=4)
    a.text(88, 82, "0 9     /     C A P E   S T R E E T", 32, BUFF, 2, "lm")
    a.text(938, 82, "8 AM       —       6 PM", 32, MINT, 2, "rm")
    a.text(85, 197, "MOOR", 143, BONE, "book", "lm")
    cup(a, 832, 210, 104)
    a.text(93, 302, "泊 岸 咖 啡", 59, MINT, "cn", "lm")
    a.line([(88, 368), (935, 368)], PEARL, 4)
    for j, (cn, en, p) in enumerate(
        [
            ("浓缩咖啡", "Espresso", "3.60"),
            ("醇白咖啡", "Flat white", "4.80"),
            ("海盐拿铁", "Salted latte", "5.70"),
            ("今日手冲", "Pour over", "6.20"),
            ("冷萃咖啡", "Cold brew", "5.50"),
            ("热巧克力", "Hot chocolate", "5.80"),
        ]
    ):
        y = 431 + 82 * j
        a.text(94, y, cn, 49, BONE, "cn", "lm")
        a.text(386, y, en, 46, PEARL, "book", "lm")
        a.text(930, y, p, 58, BUFF, 2, "rm")
    a.line([(88, 895), (935, 895)], PEARL, 3)
    a.text(510, 946, "R O A S T E D     A T     T H E     P I E R", 31, MINT, 2)
    return fibre(a, 4)


def art():
    a = Art(512, 512, "#ab5c20")
    rng = Random(9920)
    for j in range(48):
        a.disc(256, 256, 252 - 1.13 * j, ("#b56620", "#ae5e24", "#c47a3b", "#c67b36")[j % 4])
    a.disc(256, 256, 201, "#be7230")
    for j in range(230):
        theta = rng.uniform(-pi, pi)
        r = rng.uniform(191, 249)
        a.disc(
            256 + r * cos(theta), 256 + r * sin(theta), rng.uniform(1, 4), rng.choice((BUFF, "#d49449", "#ac5520"))
        )
    # A poured rosetta, narrowing to the stalk.
    for k in range(8):
        for s in (-1, 1):
            w = 161 - 17 * k

            def stroke(i, edge):
                t = i / 32
                radius = sin(pi * t * 0.49) + 0.036 * edge * sin(pi * t)
                x = 256 + s * (5 + w * radius)
                y = (
                    390
                    - 31 * k
                    - (122 - 13 * k) * t**2.86
                    + 11 * sin(pi * t)
                    + (12 - 1.23 * k) * edge * (1 - t * t)
                )
                return x, y

            a.draw.polygon(
                [stroke(i, 1) for i in range(33)] + [stroke(i, -1) for i in reversed(range(33))], fill=PEARL
            )
    a.draw.polygon([(256, 431), (267, 123), (245, 123)], fill=PEARL)
    for s in (-1, 1):
        a.disc(256 + s * 19, 112, 26, PEARL)
    a.draw.polygon([(256, 155), (222, 129), (289, 129)], fill=PEARL)
    return fibre(a, 3)


def dial():
    a = Art(256, 256, BONE)
    for j in range(41):
        phi = (0.75 + 1.5 * j / 40) * pi
        r = 92 if j % 5 else 77
        a.line(
            [(128 + r * cos(phi), 128 + r * sin(phi)), (128 + 104 * cos(phi), 128 + 104 * sin(phi))],
            NAVY if j < 36 else FLAME,
            3,
        )
        if j % 10 == 0:
            a.text(128 + 58 * cos(phi), 128 + 58 * sin(phi), str(4 * j // 10), 20, NAVY)
    a.line([(118, 157), (158, 58)], FLAME, 6)
    a.disc(128, 128, 12, NAVY)
    a.text(128, 193, "BAR", 22, SEA, 2)
    return a


def collection():
    atlas = Atlas("Brew")
    atlas.place("coast", 0, 0, cruise())
    atlas.place("chalk", 768, 0, chalk())
    atlas.place("bar", 1792, 0, dial())
    for j in range(3):
        a = Art(256, 256, (SEA, FLAME, NAVY)[j])
        a.text(128, 69, ("01", "02", "03")[j], 63, BONE, "book")
        a.text(128, 158, ("海岸", "果园", "高原")[j], 77, BONE, "cn")
        atlas.place("blendTag" + str(j), 1792, 256 * (j + 1), a)
    atlas.place("latte", 0, 1024, art())
    atlas.place("seal", 512, 1024, brand(False))
    for i, (title, cn, base, note) in enumerate(
        [
            ("SEASIDE", "海岸", SEA, "TOFFEE    /    PEAR"),
            ("ORCHARD", "果园", FLAME, "GRAPE    /    PLUM"),
            ("SUMMIT", "高原", NAVY, "COCOA    /    FIG"),
        ]
    ):
        a = Art(512, 512, base)
        a.text(256, 61, "M O O R    •    0" + str(i + 1), 39, BONE, 2)
        a.text(256, 165, cn, 93, BONE, "cn")
        if i == 0:
            boat(a, 256, 354, 64, MINT, BONE)
        if i == 1:
            for k in range(3):
                for j in range(4 - k):
                    a.disc(256 + 44 * (j + 0.5 * k - 1.5), 263 + 39 * k, 20, BUFF)
            a.line([(256, 253), (267, 227), (321, 219)], BONE, 6)
        if i == 2:
            for v in (-56, 49):
                a.draw.polygon([(256 + v, 233), (371 + v, 353), (158 + v, 353)], fill=MINT if v < 0 else BUFF)
        a.text(256, 411, title, 54, PEARL, "book")
        a.text(256, 467, note, 29, BONE, 2)
        atlas.place("blend" + str(i), i * 512, 1536, fibre(a))
    a = Art(1024, 512, NAVY)
    for i in range(11):
        for j in range(7):
            x = (i - 0.5 * (j % 2)) * 104
            y = j * 83
            a.disc(x, y, 54, MINT)
            a.disc(x, y, 51, SEA)
            a.disc(x, y, 36, "#288198")
            a.disc(x, y, 34, SEA)
    atlas.place("scale", 1024, 1024, a)
    a = Art(512, 512, BONE)
    a.text(256, 63, "MERIDIAN", 78, NAVY, "book")
    a.text(256, 119, "本 日 港 报", 35, SEA, "cn")
    a.line([(28, 146), (484, 146)], NAVY, 5)
    a.text(256, 188, "Clock line returns", 55, NAVY, "book")
    a.draw.rectangle((31, 231, 286, 401), fill=MINT)
    a.disc(189, 294, 48, BUFF)
    boat(a, 140, 366, 63, NAVY, BONE)
    rng = Random(501)
    for j in range(23):
        for x in ([312] if j < 17 else [31, 170, 312]):
            a.line([(x, 236 + 10 * j), (x + rng.randint(64, 116), 236 + 10 * j)], BRINE, 4)
    atlas.place("gazette", 1536, 1536, fibre(a, 6))
    atlas.save()


if __name__ == "__main__":
    collection()
