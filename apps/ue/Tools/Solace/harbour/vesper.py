"""Procedural maritime dusk, mapped to the two existing Nimbus hemispheres."""

import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates
from paint import ART


def horizon():
    w, h = 4064, 1008
    rng = np.random.default_rng(107)
    y, x = np.mgrid[:h, :w].astype("f")
    az = (x / w - 0.25) * 2 * np.pi
    alt = (90 - 102 * y / h) * np.pi / 180
    # The sun sets behind the breakwater at the southern end of Cape Street.
    delta = az - 1.65
    e = np.maximum(alt, 0)
    phi = np.cos(delta)
    q = np.maximum(0, np.cos(alt - 0.07) * phi)

    def mix(c, t, f):
        a = np.clip(f, 0, 1)[..., None]
        return np.asarray(c, np.float32) * (1 - a) + np.asarray(t, np.float32) * a

    def field(sx, sy):
        noise = rng.normal(size=(sy, sx)).astype("f")
        return map_coordinates(noise, (y * (sy / h), x * (sx / w)), order=1, mode="grid-wrap")

    high = np.sin(e)
    base = mix([243, 155, 121], [87, 100, 154], (high * 3.98) ** 0.84)
    base = mix(base, [44, 75, 117], (high - 0.15) * 1.5)
    base = mix(base, [255, 149, 130], q**8 * np.exp(-e * 3.8))
    base = mix(base, [255, 220, 160], q**77)
    # Cloud banks at different depths; shape the edges with ridged noise.
    for i in (0, 1, 2):
        frequency = (33, 20, 11)[i]
        f = sum(0.58**k * field(frequency * 2**k, 15 * 2**k) for k in range(7))
        outline = (0.097, 0.21, 0.32)[i] + (0.044 + 0.04 * i) * f
        body = np.clip((outline - alt) * 36, 0, 1) * np.clip((alt + 0.042 + f * 0.025) * 30, 0, 1)
        if i == 2:
            body *= np.clip((field(11, 5) + 0.25 * f - 0.13) * 2, 0, 1)
        shade = mix([82, 90, 129], [135, 104, 143], phi * 0.51 + 0.38)
        edge = np.maximum(0, 1 - (outline - alt) * 10)
        light = np.clip(0.47 + f * 0.12 + np.roll(f, -14, axis=0) * 0.08 + edge * 0.5 + phi * 0.34, 0, 1)
        lit = mix(shade, [247, 143, 138], (0.54 * light + 0.63 * edge) * (0.64 + 0.36 * phi))
        lit = mix(lit, [255, 213, 152], q**6 * (0.48 + 0.69 * edge))
        base = mix(base, lit, body * (0.78 - 0.13 * i))
    # Backlit cumulus towers on both sides of the gap in the southern cloud bank.
    # Use circular distances to wrap the ridges around the equirectangular seam.
    formation = (
        field(83, 29)
        + 0.54 * field(186, 52)
        + 0.379 * field(415, 132)
        + 0.23 * field(790, 228)
        + 0.127 * field(1640, 511)
    )
    for angle, peak in [(1.27, 0.327), (1.97, 0.411), (2.5, 0.235), (-1.18, 0.273), (-0.3, 0.208)]:
        d = np.arccos(np.clip(np.cos(az - angle), -1, 1))
        ridge = peak * np.exp(-((d / 0.244) ** 2)) * (0.935 + 0.098 * formation)
        outline = np.clip(ridge + 0.036 * formation + 0.022 * f - alt, -1, 1)
        density = np.clip(32 * outline, 0, 1) * np.clip(20 * (alt - 0.055 + 0.042 * f), 0, 1)
        rim = np.clip(
            (d / 0.32) ** 2 + 0.24 * formation + 0.09 * f + np.exp(-np.maximum(outline, 0) * 13), 0, 1
        )
        body = mix([88, 79, 120], [205, 111, 127], 0.75 * rim + 0.06 * f + 0.24 * phi)
        body = mix(body, [255, 173, 135], 0.84 * rim * q**4)
        base = mix(base, body, 0.80 * density)
    streak = field(14, 55) + 0.54 * field(35, 167) + 0.32 * field(121, 332) + 0.18 * field(248, 591)
    base = mix(base, [245, 141, 143], (streak - 0.58) * 0.33 * np.exp(-(((e - 0.32) * 3) ** 2)))
    base = mix(base, [255, 181, 128], q**58 * 0.51)
    sun = np.cos(alt) * phi * np.cos(0.064) + np.sin(alt) * np.sin(0.064)
    base = mix(base, [255, 240, 186], np.maximum(sun, 0) ** 440 * 0.94)
    base = mix(base, [255, 255, 253], (sun - 0.99985) * 23000)
    base = mix(base, [121, 114, 136], (-alt + 0.008) * 12)
    img = np.uint8(np.clip(base + 0.5, 0, 255))
    # Both horizontal and vertical caps have eight texels of margin.
    parts = [
        np.pad(img[:, np.arange(i - 8, i + w // 2 + 8) % w], ((8, 8), (0, 0), (0, 0)), mode="edge")
        for i in (0, w // 2)
    ]
    Image.fromarray(np.vstack(parts)).save(ART / "T_SolaceVesper.png")


if __name__ == "__main__":
    horizon()
