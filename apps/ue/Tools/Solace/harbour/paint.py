"""Surface motifs and wayfinding for the Meridian district. CPU authoring, no game dependency."""

from pathlib import Path
import json
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ART = Path(__file__).resolve().parents[1] / "Models" / "Meridian"
FONTS = Path("/System/Library/Fonts")
BONE, BRINE, SUN, FLAME = "#fff4d6", "#183b43", "#edbf6c", "#c85036"


def face(size, style=2):
    name, index = (
        ("Avenir Next.ttc", style)
        if isinstance(style, int)
        else {
            "book": ("NewYork.ttf", 0),
            "cn": ("Hiragino Sans GB.ttc", 2),
            "light": ("Hiragino Sans GB.ttc", 0),
        }[style]
    )
    return ImageFont.truetype(str(FONTS / name), size, index=index)


class Art:
    def __init__(self, w, h, color):
        self.w, self.h = w, h
        self.image = Image.new("RGB", (w, h), color)
        self.draw = ImageDraw.Draw(self.image)

    def text(self, x, y, value, size, color=BONE, style=2, anchor="mm"):
        self.draw.text((x, y), str(value), fill=color, font=face(size, style), anchor=anchor)

    def disc(self, x, y, r, color):
        self.draw.ellipse((x - r, y - r, x + r, y + r), fill=color)

    def line(self, pts, color, width=2):
        self.draw.line(pts, fill=color, width=width, joint="curve")

    def crest(self, x, y, r, color=SUN):
        # Rising sun and a curved wake.
        self.draw.chord((x - r * 0.58, y - r * 0.88, x + r * 0.58, y + r * 0.28), 180, 360, fill=color)
        for i in range(3):
            self.line(
                [
                    (x + r * t / 32, y + r * (0.23 * i - 0.08 + 0.115 * math.sin(t * math.pi / 31)))
                    for t in range(-32 + i * 5, 33 - i * 5)
                ],
                color,
                max(2, round(r * 0.1)),
            )

    def arrow(self, x, y, direction, color, size=28):
        a = math.radians(direction)
        s, c = math.sin(a), math.cos(a)

        def p(u, v):
            return x + size * (u * c - v * s), y + size * (u * s + v * c)

        self.line([p(-1, 0), p(0.92, 0)], color, max(3, size // 5))
        self.line([p(0.12, -0.79), p(0.92, 0), p(0.12, 0.79)], color, max(3, size // 5))


class Atlas:
    def __init__(self, name, size=2048):
        self.name, self.size = name, size
        self.image = Image.new("RGB", (size, size), BRINE)
        self.areas = {}

    def place(self, key, x, y, art, gap=8):
        pic = art.image if isinstance(art, Art) else art
        w, h = pic.size
        assert key not in self.areas
        assert x >= 0 and y >= 0 and x + w <= self.size and y + h <= self.size
        for name, (a, b, c, d, _) in self.areas.items():
            assert a >= x + w or b >= y + h or x >= a + c or y >= b + d, (key, name)
        self.areas[key] = [x, y, w, h, gap]
        if gap:
            pic = Image.fromarray(
                np.pad(
                    np.array(pic.resize((w - 2 * gap, h - 2 * gap), Image.Resampling.LANCZOS)),
                    ((gap, gap), (gap, gap), (0, 0)),
                    mode="edge",
                )
            )
        self.image.paste(pic, (x, y))

    def save(self):
        ART.mkdir(exist_ok=True)
        self.image.save(ART / f"T_Solace{self.name}.png", compress_level=9)
        (ART / (self.name + ".json")).write_text(json.dumps(self.areas, indent=2) + "\n")


def surfaces(sheet):
    rng = np.random.default_rng(426)
    y, x = np.mgrid[:512, :512]

    def clouds(w, h=None):
        pic = Image.fromarray(rng.standard_normal((h or w, w)).astype("float32"))
        return np.array(pic.resize((512, 512), Image.Resampling.BICUBIC))

    def grey(label, i, lum):
        sheet.place(
            label, i % 4 * 512, i // 4 * 512, Image.fromarray(np.clip(lum, 0, 255).astype(np.uint8)).convert("RGB")
        )

    # Softly banded limestone with pale mineral inclusions.
    f = 0.046 * x + 0.018 * y + clouds(4) * 0.64 + clouds(17) * 0.14 + clouds(111) * 0.03
    veins = np.exp(-np.square(np.sin(f) * 9))
    grey("limestone", 0, 231 + 4 * clouds(12) + 3 * clouds(512) - 15 * veins + 4 * np.cos(f * 2))
    # Crown-cut oak, long fibres along V.
    p = x + 8 * np.cos(y * 0.011 + x * 0.027) + 2.5 * clouds(5) + clouds(36, 6) * 0.65
    grey(
        "oak",
        1,
        214
        + 10 * clouds(53, 5)
        + 17 * clouds(9, 4)
        + 5 * clouds(250, 24)
        - 20 * np.exp(-np.square(4 * np.sin(0.29 * p)))
        + 5 * clouds(512),
    )
    grey("render", 2, 240 + 4 * clouds(8) + 3 * clouds(100) + 7 * clouds(512))
    grey("satin", 3, 222 + 9 * np.sin(x * 0.018) + 4 * np.cos(x * 0.041) + 9 * clouds(512, 7))
    floor = Image.fromarray(np.uint8(np.clip(222 + 4 * clouds(8) + 7 * clouds(512), 0, 255)))
    d = ImageDraw.Draw(floor)
    for _ in range(5200):
        a, b = rng.uniform(0, 512, 2)
        r = rng.uniform(0.35, 3.6)
        phase = rng.uniform(0, 6)
        d.polygon(
            [(a + r * math.cos(phase + u), b + r * 0.65 * math.sin(phase + u)) for u in (0, 1.8, 3.1, 4.2, 5.3)],
            fill=int(rng.choice([130, 170, 188, 192, 236, 245, 255])),
        )
    grey("terrazzo", 4, np.asarray(floor))
    grey("cloth", 5, 216 + 11 * clouds(512) + 12 * np.sin(0.96 * x + 0.8 * y) + 7 * np.sin(1.9 * x - 1.6 * y))
    grey("plain", 6, 255 + 0 * x)
    # Glazed squares with inset grout.
    t = np.minimum(np.abs(x % 64 - 31.5), np.abs(y % 64 - 31.5))
    edge = np.maximum(np.abs(x % 64 - 31.5), np.abs(y % 64 - 31.5))
    grey(
        "tile",
        7,
        np.where(
            edge > 30, 135, 235 + 10 * clouds(9) + 3 * clouds(140) + np.where(edge > 27, -18 * np.sin(t * 0.08), 0)
        ),
    )


def wayfinding(sheet):
    for j in range(12):
        a = Art(160, 192, BRINE)
        a.text(80, 92, j + 1, 106, SUN)
        a.text(80, 157, "L O B B Y" if j == 0 else "F L O O R", 19)
        sheet.place("floor" + str(j + 1), j * 160, 1024, a)
    for i, (key, zh, en, mark) in enumerate(
        [
            ("lift", "电 梯", "LIFT   01", 180),
            ("street", "岬 岸 街", "CAPE STREET", 0),
            ("stairs", "楼 梯", "STAIRS", -90),
            ("return", "住 宅", "RESIDENCES", 180),
            ("garden", "云帆公园", "SAIL PARK", 0),
            ("station", "钟 楼 站", "CLOCK STATION", 180),
            ("lobby", "大 堂", "LOBBY", 180),
            ("exit", "出 口", "EXIT", 0),
        ]
    ):
        a = Art(384, 128, BRINE if key != "exit" else "#0e7258")
        a.arrow(62, 64, mark, SUN)
        a.text(133, 45, zh, 41, style="cn", anchor="lm")
        a.text(134, 97, en, 23, SUN, 5, "lm")
        sheet.place(key, i % 4 * 384, 1216 + (i // 4) * 128, a)
    a = Art(512, 256, BRINE)
    a.crest(80, 135, 55)
    a.text(314, 132, "1201", 136, BONE, "book")
    sheet.place("number", 1536, 1216, a)
    a = Art(768, 256, BRINE)
    a.crest(125, 135, 84)
    a.text(480, 101, "S O L A C E", 85, SUN, "book")
    a.text(480, 195, "岬   岸   公   馆", 41, BONE, "light")
    sheet.place("solace", 0, 1472, a)
    a = Art(416, 576, "#ede4ce")
    a.crest(84, 72, 43, FLAME)
    a.text(259, 71, "MERIDIAN", 41, BRINE, 2)
    a.line([(32, 125), (384, 125)], BRINE, 4)
    for i, (zh, en, n) in enumerate([("公 寓", "RESIDENCE", "12"), ("大 堂", "LOBBY", "01")]):
        y = 221 + i * 152
        a.text(95, y, n, 74, FLAME, 5)
        a.text(182, y - 27, zh, 37, BRINE, "cn", "lm")
        a.text(182, y + 27, en, 24, BRINE, 2, "lm")
        a.line([(32, y + 77), (384, y + 77)], BRINE, 2)
    a.text(207, 500, "EXPRESS    •    900 kg", 23, BRINE)
    a.text(207, 542, "直达梯     限乘 12 人", 22, BRINE, "light")
    sheet.place("directory", 768, 1472, a)
    a = Art(768, 256, "#dfc999")
    a.text(384, 103, "S O L A C E", 98, BRINE, "book")
    a.text(384, 206, "C A P E    S T R E E T    •    0 8", 32, BRINE, 2)
    sheet.place("mat", 0, 1728, a)
    for i, (key, value) in enumerate([("up", -90), ("down", 90), ("one", "1"), ("twelve", "12")]):
        a = Art(144, 144, BRINE)
        if isinstance(value, int):
            a.arrow(72, 72, value, BONE, 47)
        else:
            a.text(72, 73, value, 86, BONE)
        sheet.place(key, 1184, 1472 + i * 144, a)
    a = Art(720, 576, "#eddeb4")
    for t in range(264):
        a.line([(0, t), (720, t)], (111 + t // 3, 171 + t // 6, 188 + t // 14))
    a.disc(453, 201, 115, "#fce9af")
    for j, col in enumerate(("#93b8b5", "#5e9495", "#396e7c")):
        a.draw.polygon(
            [(0, 398)]
            + [
                (x, 213 + j * 35 + 31 * math.sin(x * 0.014 + j) + 9 * math.cos(x * 0.031 + j * 4))
                for x in range(0, 722, 2)
            ]
            + [(721, 398)],
            fill=col,
        )
    a.draw.rectangle((0, 318, 720, 520), fill="#4b9199")
    for i in range(24):
        w = int(83 * math.sin(i * 2.634) + 120)
        a.line([(453 - w, 320 + i * 7), (453 + w, 320 + i * 7)], "#f9ce75", 3)
    for x, y, w in ((216, 425, 125), (316, 387, 56), (80, 358, 38)):
        a.draw.polygon(
            [(x - w * 0.64, y), (x - w * 0.43, y + w * 0.12), (x + w * 0.47, y + w * 0.12), (x + w * 0.58, y)],
            fill=BRINE,
        )
        a.draw.polygon([(x - w * 0.5, y - w * 0.045), (x, y - w * 0.05), (x, y - w * 1.1)], fill=BONE)
        a.draw.polygon(
            [(x + w * 0.03, y - w * 0.9), (x + w * 0.03, y - w * 0.05), (x + w * 0.4, y - w * 0.1)], fill="#ef703f"
        )
    a.text(360, 550, "S A I L    P A R K      /      0 8", 25, BRINE)
    sheet.place("regatta", 1328, 1472, a)


if __name__ == "__main__":
    chart = Atlas("Meridian")
    surfaces(chart)
    wayfinding(chart)
    chart.save()
