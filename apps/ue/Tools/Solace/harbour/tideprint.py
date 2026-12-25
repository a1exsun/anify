"""A repeatable tangent slope field and a foam breakup mask for Sun Pier."""

from pathlib import Path
import numpy as np
from PIL import Image

N = 512
rng = np.random.default_rng(741)
fy, fx = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N, indexing="ij")


def field(ax, ay):
    power = np.exp(-0.5 * ((fx / ax) ** 2 + (fy / ay) ** 2))
    a = np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * power).real
    return a / np.std(a)


def slope():
    h = field(3, 7) + 0.545 * field(7, 15) + 0.197 * field(15, 37) + 0.063 * field(34, 81)
    grad = lambda i: np.roll(h, 1, i) - np.roll(h, -1, i)
    norm = lambda a: (a - a.mean()) / a.std()
    foam = field(4, 6) + 0.633 * field(15, 11) + 0.489 * field(31, 35) + 0.353 * field(75, 69)
    pixels = np.stack([norm(grad(1)), norm(grad(0)), norm(foam)], axis=-1)
    return Image.fromarray(np.clip(128 + pixels * 43, 0, 255).astype(np.uint8))


if __name__ == "__main__":
    slope().save(Path(__file__).resolve().parents[1] / "Models/Meridian/T_SolaceWindSea.png", compress_level=9)
