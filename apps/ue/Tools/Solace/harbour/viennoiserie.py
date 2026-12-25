"""Small batch baking. Each loaf is swept on a bent spine; cuts open onto the pale crumb."""

from math import cos, sin, pi, sqrt, exp, radians
from random import Random
import numpy as np
from mathutils import Vector
from atelier import Block, finish, metal, tint, WHITE, TEAL, INK
from tower import BRASS, STEEL, SABLE, PEARL, PAPER
from shopfront import MATIN
from grove import topo
import lib

PALE = "ffd185"
TOAST = "d48131"
HONEY = "f2a136"
BASE = "93401b"
CRUMB = "ffefb9"
JAM = "ca1e26"


def pastry(b, p, kind, angle=0, scale=1):
    x, y, z = p
    dx = Vector((cos(angle), sin(angle), 0))
    dy = Vector((-sin(angle), cos(angle), 0))
    dz = Vector((0, 0, 1))
    count, radial, l, r, h, tag = {
        0: (28, 10, 0.131, 0.062, 0.052, "Croissant"),
        2: (18, 10, 0.157, 0.119, 0.085, "Country loaf"),
        3: (24, 8, 0.309, 0.062, 0.055, "Baguette"),
        5: (14, 10, 0.091, 0.068, 0.047, "Pain au chocolat"),
    }[kind]
    verts, faces, colours = [], [], []
    for i in range(count + 1):
        t = 2 * i / count - 1
        f = abs(t)
        middle = Vector(p) + dy * (l * t * scale)
        side = dx
        if kind == 0:
            middle += dx * (0.096 * (t * t - 0.395) * scale)
            side = (dx - dy * (1.466 * t)).normalized()
            profile = (1 - f**1.32) ** 0.624
            arch = 1
        elif kind == 5:
            profile = (1 - f**12) ** 0.346
            arch = 0.46
        else:
            profile = (1 - f ** (2.38 if kind == 2 else 5.62)) ** 0.46
            arch = 0.831
        for j in range(radial):
            a = 2 * pi * j / radial
            u = cos(a)
            v = sin(a)
            spread = abs(u) ** arch * (1 if u >= 0 else -1)
            rising = abs(v) ** arch * (1 if v >= 0 else -1)
            m = profile
            if kind == 0:
                # Raised coils followed by the narrow laminated lips.
                q = (3.5 * t + 0.5 - 0.109 * u) % 1
                m *= 1.026 - 0.253 * exp(-48 * (q - 0.029) ** 2) + 0.087 * sin(pi * q)
                c = BASE if q < 0.135 else PALE if q < 0.246 else HONEY if v < 0.44 else TOAST
                if v < -0.46:
                    c = BASE
            elif kind == 5:
                m *= 0.98 + 0.043 * cos(pi * 4.61 * t)
                c = HONEY if v < 0.47 else TOAST
            else:
                slash = (t + (u * 0.139 if kind == 3 else u * 0.282)) * (7.5 if kind == 3 else 4.5)
                pale = abs(slash - round(slash)) < 0.168 and v > 0.414 and abs(t) < 0.75
                m *= 1 - (0.105 if pale else 0.03 * sin(t * 14 + 3 * a))
                c = CRUMB if pale else HONEY if v < 0.1 else TOAST
            # Short support arc on the bottom, with the ends curled clear of the tray.
            ht = 1.0 if kind != 0 else 0.65 + 0.35 * m
            rise = max(0, 0.818 * ht + m * rising)
            verts.append(middle + side * (r * spread * m * scale) + dz * (h * rise * scale))
            colours.append(tint(c))
    for i in range(count):
        for j in range(radial):
            k = i * radial + j
            n = i * radial + (j + 1) % radial
            if i == 0:
                faces.append((k, k + radial, n + radial))
            elif i == count - 1:
                faces.append((k, k + radial, n))
            else:
                faces.append((k, k + radial, n + radial, n))
    b.mesh(verts, faces, finish("scored" if kind == 2 else "crust"), tag, True, colours)
    if kind == 5:
        for q in (-1, 1):
            u = Vector(p) + dx * q * 0.033 * scale + dz * 0.038 * scale
            b.rod(u - dy * 0.094 * scale, u + dy * 0.094 * scale, 0.014 * scale, "432523", "Chocolate core", 8)


def tart(b, p, s=1):
    x, y, z = p
    b.disc((x, y, z + 0.018 * s), 0.071 * s, 0.036 * s, finish("crust", TOAST), 20, r2=0.083 * s, name="Shell")
    b.disc((x, y, z + 0.038 * s), 0.079 * s, 0.012 * s, CRUMB, 20, r2=0.066 * s, name="Custard")
    verts, faces, colours = [], [], []
    ico, triangles = topo(1)
    for k in range(10):
        a = k * pi * 2 / 7
        r = 0.048 if k < 7 else 0.015
        center = Vector((x + s * r * cos(a), y + s * r * sin(a), z + s * (0.055 if k < 7 else 0.075)))
        offset = len(verts)
        for v in ico:
            u = v.x * 0.022 * (1 - 0.29 * v.z)
            d = v.y * 0.023
            verts.append(center + Vector((u * cos(a) - d * sin(a), d * cos(a) + u * sin(a), 0.029 * v.z)) * s)
            colours.append(tint("ff7152" if v.z > 0.51 else JAM if v.z > -0.51 else "84142b"))
        faces.extend(tuple(offset + m for m in f) for f in triangles)
    b.mesh(verts, faces, WHITE, "Strawberries", True, colours)
    for j in range(3):
        a = j * 2.39
        b.ball(
            (x + s * 0.024 * cos(a), y + s * 0.024 * sin(a), z + 0.092 * s), 0.011 * s, "8db241", "Pistachio", 6, 4
        )


def swirl(b, p, s=1):
    x, y, z = p
    b.disc((x, y, z + 0.026 * s), 0.065 * s, 0.052 * s, finish("crust", HONEY), 16, r2=0.075 * s, name="Roll")
    pts = []
    for i in range(34):
        r = 0.066 * (1 - i / 34)
        t = i * 0.53
        pts.append((x + s * r * cos(t), y + s * r * sin(t), z + s * (0.054 + 0.021 * i / 34)))
    b.tube(pts, 0.011 * s, PALE, "Spiral", 6)
    for j in range(2):
        b.disc(
            (x + j * 0.018 * s, y + j * 0.013 * s, z + 0.092 * s),
            0.021 * s,
            0.006 * s,
            "ffda45",
            8,
            rot=(15 + 20 * j, 0, 0),
            name="Lemon",
        )


def cake(b, i, p, angle=0, s=1):
    if i == 1:
        tart(b, p, s)
    elif i == 4:
        swirl(b, p, s)
    else:
        pastry(b, p, i, angle, s)


COUNTER = -6.056
CENTRE = -1.153
WIDTH = 4.812
LOWER = 0.779
UPPER = 1.146


def goods():
    from atelier import tabletop

    b = Block("Baskets", "Knead")
    rng = Random(876)
    for index in range(6):
        top = index < 3
        x = COUNTER - 0.126 if top else COUNTER + 0.011
        y = CENTRE + (1 - index % 3) * 1.542
        z = UPPER if top else LOWER
        depth = 0.663 if top else 0.859
        # Hemp liner and a mitred ash frame with finger holds.
        b.box((x, y, z + 0.025), (depth, 1.446, 0.049), SABLE, 0.014, "Tray")
        cloth = lib.box((x, y, z + 0.053), (depth - 0.033, 1.401, 0.011), "Blank", 0.004)
        b.dress(tabletop(cloth, 0.062), finish("cloth", "ffd7a1"), "Liner")
        for side in (-1, 1):
            b.box(
                (x + side * (depth * 0.5 - 0.012), y, z + 0.049),
                (0.026, 1.445, 0.081),
                finish("oak", "c78141"),
                0.008,
                "Rail",
            )
            b.box(
                (x, y + side * 0.709, z + 0.049),
                (depth - 0.009, 0.027, 0.08),
                finish("oak", "c78141"),
                0.007,
                "Rail",
            )
        rows, cols, size, theta = {
            0: (3, 4, 0.992, 0.081),
            1: (3, 6, 1.129, 0),
            2: (2, 4, 1.028, 0.18),
            3: (5, 2, 1.023, 0.024),
            4: (4, 6, 1.146, 0),
            5: (4, 6, 1.053, 0.106),
        }[index]
        for i in range(rows):
            for j in range(cols):
                xx = x + (i + 0.5 - rows / 2) * (depth - 0.049) / rows + rng.uniform(-0.006, 0.006)
                yy = y + (j + 0.5 - cols / 2) * 1.375 / cols + rng.uniform(-0.007, 0.007)
                cake(
                    b,
                    index,
                    (xx, yy, z + 0.058),
                    theta + rng.uniform(-0.049, 0.049),
                    size * rng.uniform(0.945, 1.019),
                )
        u = COUNTER + (0.321 if top else 0.499)
        b.box((u, y, z + 0.03), (0.125, 0.323, 0.033), BRASS, 0.006, "Clip foot")
        b.box((u + 0.01, y, z + 0.1), (0.012, 0.38, 0.128), BRASS, 0.006, "Clip", rot=(0, -18, 0))
        b.label_face("breadTag" + str(index), (u + 0.021, y, z + 0.103), (0.951, 0, 0.309), 0.367, 0.116)
    b.save(poses=[MATIN])


def display():
    from shopfront import glass, MAPLE
    from tower import LAMP, OCHRE
    from reception import EBONY, WALNUT, PATINA

    b = Block("Vitrine")
    x, y = COUNTER, CENTRE
    b.barrier((x, y, 0.78), (1.348, WIDTH, 1.56))
    for z, w, h, d, skin, tag in [
        (0.061, 1.161, 0.122, WIDTH - 0.125, EBONY, "Kick"),
        (0.132, 1.202, 0.021, WIDTH - 0.068, PATINA, "Ribbon"),
        (0.413, 1.239, 0.561, WIDTH - 0.039, WALNUT, "Panel"),
        (0.691, 1.261, 0.063, WIDTH - 0.019, EBONY, "Trim"),
        (0.754, 1.314, 0.05, WIDTH, PEARL, "Shelf"),
    ]:
        b.box((x, y, z), (w, d, h), skin, 0.013, tag)
    for j in range(5):
        y0 = y + (0.5 + j - 2.5) * 0.933
        b.box((x + 0.613, y0, 0.413), (0.046, 0.88, 0.395), MAPLE, 0.008, "Field")
        b.box((x + 0.631, y0, 0.413), (0.036, 0.824, 0.344), WALNUT, 0.006, "Inset")
        for s in (-1, 1):
            b.rod((x + 0.654, y0 + s * 0.293, 0.416), (x + 0.654, y0 + s * 0.194, 0.416), 0.009, BRASS, "Rule", 6)
        b.rod((x + 0.653, y0, 0.416), (x + 0.667, y0, 0.416), 0.068, BRASS, "Knob", 10)
    b.box((x - 0.104, y, UPPER - 0.027), (0.928, WIDTH - 0.021, 0.054), OCHRE, 0.008, "Shelf")
    # Angled front from x +.647 at sill to x +.398 at the top.
    for j in range(4):
        t = y + (j - 1.5) * 1.576
        b.rod((x + 0.653, t, 0.766), (x + 0.402, t, 1.621), 0.023, BRASS, "Rib", 8)
        b.box((x - 0.593, t, 1.169), (0.047, 0.047, 0.797), PATINA, 0.004, "Leg")
        b.box((x - 0.104, t, 1.579), (1.036, 0.036, 0.037), BRASS, name="Bracket")
    for s in (-1, 1):
        t = y + s * 2.36
        corners = [(x - 0.566, t, 0.781), (x + 0.644, t, 0.781), (x + 0.409, t, 1.574), (x - 0.566, t, 1.574)]
        b.dress(lib.quad(corners, "Blank"), finish("plain", WHITE, "Pane"), "End pane")
    glass(b, (x + 0.53, y, 1.18), (0.956, 0, 0.293), 4.71, 0.829)
    glass(b, (x - 0.088, y, 1.583), (0, 0, 1), 4.716, 0.986)
    for u, z in ((0.672, 0.783), (0.403, 1.595), (-0.586, 1.595), (0.366, 1.129)):
        b.box((x + u, y, z), (0.063, WIDTH, 0.084), PATINA, 0.011, "Reglet")
        b.box((x + u - 0.039, y, z - 0.024), (0.031, WIDTH - 0.139, 0.022), LAMP, 0.005, "Strip", segs=1)
    for j in range(3):
        b.lamp((x + 0.198, y + (j - 1) * 1.568, 1.426), 5.6, 1.221, (1, 0.72, 0.43))
    b.save(poses=[MATIN])
