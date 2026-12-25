"""CPU prefilter for the harbour light volume and the road's reflected scene. Requires scipy."""

import numpy as np
from scipy.ndimage import gaussian_filter
from PIL import Image
from paint import ART
from strata import HEIGHT, SIZE, PITCH


def store(name, pixels):
    a = np.uint8(np.clip(pixels * 255 + 0.5, 0, 255))
    if a.ndim == 4:
        a = np.vstack([np.hstack(a[i : i + 4]) for i in range(0, 16, 4)])
    Image.fromarray(a).save(ART / f"T_Solace{name}.png", compress_level=6)


def field():
    g = np.load(ART.parents[3] / "Intermediate/Solace/district.npy")
    count = g[..., 5]
    tint = g[..., :3] / np.maximum(0.01, count[..., None])
    lamps = np.minimum(1.5, g[..., 3] / 28)
    glass = np.minimum(1, g[..., 4] / 16)
    coverage = 1 - np.exp(-count / 9)

    # Gather diffuse sky and warm light on planes separated by nonuniform heights.
    # Small kernel for contacts, broad for the light that spills out of awnings.
    def blur(x, r):
        return gaussian_filter(x, (0, r / PITCH, r / PITCH))

    dz = HEIGHT[:, None] - HEIGHT[None, :]

    def diffuse(x, r):
        m = np.exp(-0.5 * (dz / r) ** 2).astype("f")
        return (m @ blur(x, r).reshape(16, -1)).reshape(x.shape)

    sky = np.ones_like(count)
    for i in range(14, -1, -1):
        sky[i] = gaussian_filter(
            sky[i + 1] * (1 - 0.73 * coverage[i + 1]), min(9.0, (HEIGHT[i + 1] - HEIGHT[i]) * 1.52)
        )
    sky = blur(sky, 0.45)
    occ = np.clip(blur(coverage, 0.63) * 0.67 + blur(coverage, 2.6) * 0.62, 0, 1)
    spread = lamps + 0.064 * glass
    warm = diffuse(spread, 0.59) * 1.82 + diffuse(spread, 1.72) * 1.41 + diffuse(spread, 3.45) * 0.79
    # Retain the wide pools beneath tall lanterns, even when the housings are small.
    road = np.sum(lamps[5:9], axis=0)
    warm[:5] += gaussian_filter(road, 4.5)[None, :, :] * 1.52
    warm = 2.2 * warm / (warm + 0.62)
    store("LanternLight", np.stack((np.sqrt(warm * 0.5), sky, occ), axis=-1))
    # Store premultiplied, square-root encoded radiance. The silhouette of each layer
    # occludes more distant hits, but thin objects retain partial coverage.
    rgb = tint * (
        np.array([0.14, 0.17, 0.27], np.float32)
        + warm[..., None] * np.array([0.82, 0.423, 0.164], np.float32)
    )
    rgb = rgb * coverage[..., None]
    light = lamps * 8.7 + blur(lamps, 0.38) * 2.15 + glass * 0.34
    rgb += light[..., None] * np.array([1.0, 0.56, 0.213], np.float32)
    rad = np.concatenate((np.sqrt(rgb / 7.5), coverage[..., None]), axis=-1)
    store("StreetEcho", rad)
    print("sky", sky.mean(), "warm", np.percentile(warm, [50, 90, 99]), "arc", warm[:9, 245, 194])


def weathering():
    rng = np.random.default_rng(372)
    size = 1024

    def noise(n):
        a = rng.normal(size=(n, n)).astype("f")
        w = size // n
        return np.array(
            Image.fromarray(np.pad(a, 2, mode="wrap")).resize((size + 4 * w,) * 2, Image.Resampling.BICUBIC)
        )[2 * w : -2 * w, 2 * w : -2 * w]

    f = [noise(2**i) for i in range(2, 11)]
    pools = sum(x * 0.65**i for i, x in enumerate(f))
    grain = 0.33 * f[5] + 0.45 * f[6] + 0.66 * f[7] + f[8]
    rough = f[4] + 0.84 * f[5] + 0.42 * f[6] + 0.28 * f[7] + 0.23 * f[8]
    # Ten metre seamless plate. Centre differences are in tangent space.
    dx, dy = [np.roll(rough, 1, i) - np.roll(rough, -1, i) for i in (1, 0)]
    store(
        "Rain",
        np.stack((0.5 + 0.204 * dx, 0.5 + 0.204 * dy, 0.5 + 0.188 * pools, 0.5 + 0.17 * grain), axis=-1),
    )


if __name__ == "__main__":
    field()
    weathering()
