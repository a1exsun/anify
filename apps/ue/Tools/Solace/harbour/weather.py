"""Paint a continuous summer sky on two joined hemispheres. Longitude 0 faces the park."""

from math import pi
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from paint import Atlas


def blend(canvas, ink, alpha):
    t = np.clip(alpha, 0, 1)[..., None]
    return canvas * (1 - t) + np.asarray(ink, dtype=np.float32) * t


def firmament():
    rng = np.random.default_rng(18413)
    w, h = 4064, 1008
    y, x = np.mgrid[:h, :w].astype("float32")
    a = (x / w - 0.25) * 2 * pi
    elevation = (90 - 102 * y / h) * pi / 180
    sky = np.clip(np.sin(elevation) * 1.65, 0, 1)
    col = blend(np.array([218, 231, 233], np.float32), [66, 151, 206], sky**0.65)
    col = blend(col, [33, 97, 185], np.maximum(np.sin(elevation), 0) ** 1.45)
    sun = np.cos(elevation) * np.cos(a - 163 * pi / 180) * 0.9205 + 0.3907 * np.sin(elevation)
    halo = np.clip(sun, 0, 1)
    col = blend(col, [255, 239, 211], 0.55 * halo**9 + 0.5 * halo**2000)

    def noise(u, v):
        z = rng.standard_normal((v, u + 2)).astype("float32")
        z[:, 0], z[:, -1] = z[:, -2], z[:, 1].copy()
        r = round(w / u)
        return np.asarray(Image.fromarray(z).resize((w + 2 * r, h), Image.Resampling.BICUBIC))[:, r : r + w]

    trace = noise(27, 58) + 0.43 * noise(61, 120) + 0.23 * noise(160, 230)
    col = blend(col, [238, 239, 248], (trace - 0.54) * 0.13 * np.maximum(0, 1 - np.abs(y - 480) / 178))
    grains = (
        noise(68, 22) * 0.46
        + noise(126, 38) * 0.3
        + noise(258, 68) * 0.13
        + noise(503, 174) * 0.068
        + noise(1045, 324) * 0.037
    )
    # Flattened, stacked lobes, low vapour shelf and a sunlit lip above the blue core.
    for row, (height, count) in enumerate(((826, 35), (791, 16), (686, 11), (550, 6))):
        bodies = Image.new("L", (w, h))
        draw = ImageDraw.Draw(bodies)
        for i in range(count):
            xx = rng.uniform(0, w)
            yy = height + rng.uniform(-51, 47)
            size = rng.uniform(85, 269) * (1 + 0.12 * row)
            if row > 1 and abs(xx - w * 0.25) < 280:
                size *= 0.68
            shape = []
            for j in range(36):
                t = rng.uniform(-1, 1)
                r = size * rng.uniform(0.03, 0.39) * (1 - 0.88 * abs(t))
                heightfactor = rng.uniform(0.27, 0.89)
                base = yy + rng.normal(0, 8) + t * size * 0.053
                shape.append((xx + t * size, base - r * heightfactor * 0.88, r * 1.07, r * heightfactor))
                if r > 23:
                    shape.append(
                        (
                            xx + t * size + 0.72 * r,
                            base - r * heightfactor * 1.39,
                            r * 0.55,
                            r * heightfactor * 0.73,
                        )
                    )
            for j in range(9):
                shape.append(
                    (
                        xx + rng.uniform(-1, 1) * size,
                        yy + 17 * rng.normal(),
                        rng.uniform(0.15, 0.75) * size,
                        size * rng.uniform(0.008, 0.051),
                    )
                )
            for cx, cy, rx, ry in shape:
                for shift in (-w, 0, w):
                    draw.ellipse((cx + shift - rx, cy - ry, cx + shift + rx, cy + ry), 255)
        mass = np.asarray(bodies.filter(ImageFilter.GaussianBlur(3 + row)), np.float32) / 255
        soft = np.asarray(bodies.filter(ImageFilter.GaussianBlur(22 + 4 * row)), np.float32) / 255
        profile = mass + 0.263 * grains + 0.042 * trace
        core = np.clip((profile - 0.32) * 6.8, 0, 1) * np.clip(mass * 14, 0, 1)
        light = 1.13 * (soft - np.roll(soft, 39, axis=0)) + 0.27 * (1 - mass) + 0.097 * trace + 0.32
        vapor = blend(np.array([160, 193, 227], np.float32), [255, 250, 235], light)
        vapor = blend(vapor, [255, 255, 247], np.maximum(0, light - 0.46) * 1.44)
        col = blend(col, vapor, core * (0.55 + 0.115 * row))
    # Small sun aligned with the in-game light and muted coastal horizon.
    col = blend(col, [255, 251, 226], (sun - 0.99948) * 8100)
    col = blend(col, [217, 229, 222], (y - 810) / 128)
    for n, base in enumerate((872, 899, 918)):
        ridge = np.zeros(w)
        for j in range(1, 28):
            ridge += rng.uniform(-32, 32) * np.sin(x[0] * 2 * pi * j / w + rng.uniform(-pi, pi)) / j**0.69
        ridge += grains[0] * 5 + base
        col = blend(col, [(158, 193, 207), (119, 170, 185), (103, 148, 157)][n], 0.77 * (y - ridge[None, :]))
    # Paint adjacent texels across the two cap seams, including mip gutters.
    # The game's shared grade expands blue chroma at the low end.
    # Match the haze of the existing bay windows before applying the grade.
    neutral = col[:, :, [1]]
    tone = np.clip((neutral - 140) / 64, 0, 1)
    col = neutral + (0.197 + 0.353 * tone) * (col - neutral) + 22 * (1 - tone)
    col = blend(col, [163, 184, 200], np.maximum(0, 1 - y / 562) * 0.09)
    # Keep a softer hue above 40 degrees, where the glass roof frames the clear zenith.
    col = blend(col, [143, 172, 188], 0.68 * np.clip((471 - y) / 328, 0, 1) ** 1.3)
    img = Image.fromarray(np.uint8(np.clip(col + 0.4, 0, 255)))
    sheet = Atlas("Nimbus")
    for i, key in enumerate(("morning", "sunward")):
        patch = img.crop((i * w // 2, 0, (i + 1) * w // 2, h))
        sheet.place(key, 0, i * 1024, patch.resize((2048, 1024), Image.Resampling.LANCZOS))
        for edge in (0, 2032):
            c = (i * w // 2 + edge) % w
            strip = np.array(img)[:, np.arange(c - 8, c + 8) % w]
            sheet.image.paste(
                Image.fromarray(np.pad(strip, ((8, 8), (0, 0), (0, 0)), mode="edge")), (edge, i * 1024)
            )
    sheet.save()


if __name__ == "__main__":
    firmament()
