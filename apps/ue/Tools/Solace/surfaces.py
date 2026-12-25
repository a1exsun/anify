"""Paint the plain, marble and wall tile textures in Content/Apartment/Textures.

    python3 Tools/Solace/surfaces.py    # writes Intermediate/Solace/Surfaces
"""
import os

import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "Intermediate", "Solace", "Surfaces")


def fbm(size, octaves=4, seed=0, fx=4, fy=4):
    """Tileable noise in [0, 1] from random periodic sines."""
    rng = np.random.default_rng(seed)
    y = np.linspace(0, 2 * np.pi, size, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0, 2 * np.pi, size, endpoint=False, dtype=np.float32)[None, :]
    acc, amp, norm = np.zeros((size, size), np.float32), 1.0, 0.0
    for o in range(octaves):
        layer = np.zeros((size, size), np.float32)
        for _ in range(6):
            kx = rng.integers(1, fx * 2 ** o + 1) * rng.choice([-1, 1])
            ky = rng.integers(1, fy * 2 ** o + 1) * rng.choice([-1, 1])
            layer += np.sin(kx * x + ky * y + rng.uniform(0, 2 * np.pi))
        acc += amp * layer / 6
        norm += amp
        amp *= 0.5
    return np.clip(acc / norm * 0.5 + 0.5, 0, 1)


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def save(name, arr):
    os.makedirs(OUT, exist_ok=True)
    Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8)).save(os.path.join(OUT, f"{name}.png"))




def marble(size=1024):
    y, x = np.mgrid[:size, :size] / size
    veins = np.abs(np.sin(np.pi * (2 * x + y + .4 * fbm(size, 3, 51, 3, 3)))) < .105
    return np.where(veins[..., None], [.72, .74, .79], [.93, .93, .94])


def wall_tile(size=1024):
    yy, xx = np.mgrid[0:size, 0:size]
    cw, ch = size // 2, size // 4
    edge = np.minimum(np.minimum(xx % cw, cw - 1 - xx % cw), np.minimum(yy % ch, ch - 1 - yy % ch)).astype(np.float32)
    grout = 1 - smooth(1.5, 5.0, edge)
    tile = np.full_like(edge, .915)
    return np.stack([tile, tile + 0.005, tile], -1) * (1 - grout[..., None]) + np.array([.855, .865, .855]) * grout[..., None]


save("T_Default_D", np.ones((8, 8, 3), np.float32))
save("T_Marble_D", marble())
save("T_WallTile_D", wall_tile())
