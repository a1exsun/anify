"""Surrounding air and the harbour skyline, including distant-only buildings."""

from math import pi, sin, cos
import lib
from atelier import Block, finish
from tower import DOWN


def nimbus():
    b = Block("Nimbus", "Nimbus")
    for half, key in enumerate(("morning", "sunward")):

        def sky(u, v):
            a = (half - 0.5 + u) * pi
            h = (102 * v - 12) * pi / 180
            r = 884 * cos(h)
            return 56 + r * cos(a), r * sin(a), DOWN + 2 + 884 * sin(h)

        ob = lib.surface(sky, 48, 26, "Blank", uv=True)
        # Preserve the direction of the panorama. Only the inner surface is seen.
        ob.data.flip_normals()
        b.dress(ob, finish(key, "ffffff", "Sky"), key, True)
    b.save(ambient=False)


def neighbours():
    """Beyond the tram catchment: clusters of steps, apartment slabs and the business ridge."""
    from random import Random

    rng = Random(25253)
    b = Block("Ridge", "Crown")
    for band, count in ((0, 44), (1, 61)):
        for i in range(count):
            a = 2 * pi * (i + rng.uniform(-0.24, 0.24)) / count
            d = rng.uniform(177, 217) + band * 102
            x = 62 + cos(a) * d
            y = sin(a) * d
            # Open up the western water view and southern approaches to the wharf.
            if x < -31 and abs(y) < 119:
                continue
            if y > 117 and -60 < x < 148:
                continue
            w = rng.uniform(9, 19) + band * 3.9
            l = rng.uniform(10, 19) + band * 4
            cluster = max(0, cos(4 * (a + 0.28))) ** 3
            if cluster < 0.2 and rng.random() < (0.49 if band == 0 else 0.23):
                continue
            roof = (rng.randint(3, 9) + rng.randrange(7, 22) * cluster) * (3.14 + band * 0.48)
            if rng.random() < 0.125:
                roof += rng.randrange(21, 47)
            stone = rng.choice(["cbc5ba", "b9bec0", "bcbaba", "b4b7b2", "c5cace", "d4c7b3"])
            eave = rng.choice(["485963", "7e8e89", "a5a9a6", "8f7970"])
            # Each cluster belongs to a sloping shore, with a breakwater below the waterline.
            r = max(w, l)
            ridge(b, x, y, a, r, band, Random(24561 + band * 108 + i))
            b.box((x, y, DOWN + roof / 2 - 2), (w, l, roof + 4), stone, name="Tower")
            b.box((x, y, DOWN + roof + 0.345), (w + 0.44, l + 0.44, 0.73), eave, name="Parapet")
            stories = max(1, round(roof / 24))
            pattern = "grid" + str(rng.randrange(4))
            for j in range(stories):
                z = DOWN + roof * (j + 0.5) / stories
                h = roof / stories - 0.81
                for sign in (-1, 1):
                    if not band or (x - 65) * sign < w / 2 + 92:
                        b.label_face(pattern, (x + sign * (w / 2 + 0.062), y, z), (sign, 0, 0), l - 1.23, h)
                    if not band or sign * y < l / 2 + 101:
                        b.label_face(pattern, (x, y + sign * (l / 2 + 0.062), z), (0, sign, 0), w - 1.17, h)
            if not band:
                podium(b, x, y, w, l, stone, eave, pattern, i)
            if i % 5 == 0:
                for s in (-1, 1):
                    b.box((x + s * 0.46 * w, y, DOWN + roof - 0.5), (1.43, l + 0.525, 5), stone, name="Girder")
            if i % 6 != 1:
                b.box((x, y, DOWN + roof + 1.93), (w * 0.61, l * 0.62, 3.85), stone, name="Head house")
                b.box((x + 1, y + 0.04 * l, DOWN + roof + 4.261), (w * 0.37, l * 0.41, 1.24), eave, name="Plant")
            if i % 11 == 2:
                b.disc((x, y, DOWN + roof + 8.72), 0.355, 15.8, "858984", 8, name="Telecom", r2=0.126)
                b.disc((x, y, DOWN + roof + 16.64), 0.24, 0.65, "f09560", 8, name="Beacon")
    # Coastal shelf under the back row occludes the underside from the ferry pier.
    b.box((65, 0, DOWN - 12), (936, 918, 14), "8ea6a3", name="Below tide")
    b.save(ambient=False)


def ridge(b, x, y, a, r, band, rng):
    from grove import topo
    from atelier import tint

    # Skirt the skyline in stepped basalt, upper lawns and tree crowns. Every
    # meridian shares the same radial deformation all the way to the seabed.
    n = 10 if band else 22
    offsets = [rng.uniform(0.931, 1.086) for _ in range(n)]
    ring = [(x + d * cos(k * 2 * pi / n), y + d * sin(k * 2 * pi / n)) for k, d in enumerate(offsets)]

    def level(h, rad):
        return [(x + (u - x) * r * rad, y + (v - y) * r * rad, DOWN + h) for u, v in ring]

    last = level(-3.027, 2.686)
    for radius, z, m in [
        (2.56, -1.662, "355463"),
        (2.41, -0.649, "617177"),
        (2.14, 0.114, "939188"),
        (2.09, 0.291, "c4b295"),
        (1.976, 0.369, "618262"),
        (1.48, 1.643, "82a264"),
    ]:
        edge = level(z, radius)
        b.mesh(last + edge, [(k, (k + 1) % n, (k + 1) % n + n, k + n) for k in range(n)], m, "Terrace")
        last = edge
    b.mesh(last, [tuple(range(n))], "789459", "Grass")
    points, tri = topo(1)
    v = []
    f = []
    colors = []
    for k in range(6 if band else 21):
        q = a + pi + rng.uniform(-1.61, 1.61)
        rad = r * rng.uniform(1.228, 1.86)
        px, py = x + rad * cos(q), y + rad * sin(q)
        r0 = rng.uniform(1.41, 3.96)
        h = rng.uniform(2.687, 8.428)
        if k % 3 == 0:
            r0 *= 0.573
            h *= 1.421
        p = len(v)
        low = tint(rng.choice(["235456", "396a59", "366463"]))
        high = tint(rng.choice(["9ca961", "83a964", "73a470", "589565", "597f53"]))
        for u in points:
            v.append((px + r0 * u.x, py + r0 * u.y, DOWN + 0.43 + 0.5 * h * (1 + u.z)))
            colors.append([l + (hue - l) * (0.5 + 0.5 * u.z) for l, hue in zip(low, high)])
        f.extend([tuple(p + j for j in face) for face in tri])
    b.mesh(v, f, "ffffff", "Grove", True, colors)


def podium(b, x, y, w, l, stone, eave, pattern, i):
    # Short street walls and louvres divide the ground line below the high-rises.
    width = w + 5
    length = l + 4
    h = 5.341 + i % 3 * 1.216
    b.box((x, y, DOWN + h / 2), (width, length, h), stone, name="Street level")
    b.box((x, y, DOWN + h + 0.29), (width + 0.644, length + 0.644, 0.594), eave, name="Cornice")
    for s in [-1, 1]:
        b.label_face(
            pattern, (x + s * (width * 0.5 + 0.021), y, DOWN + h * 0.624), (s, 0, 0), length - 1.124, h * 0.571
        )
        b.label_face(
            pattern, (x, y + s * (length * 0.5 + 0.021), DOWN + h * 0.624), (0, s, 0), width - 1.124, h * 0.571
        )
        for t in [-1, 1]:
            b.box(
                (x + (width * 0.5 - 0.437) * s, y + (length * 0.5 - 0.437) * t, DOWN + h * 0.5),
                (0.961, 0.961, h),
                eave,
                name="Corner",
            )
