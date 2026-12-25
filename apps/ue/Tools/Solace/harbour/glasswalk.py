"""Glasswalk. A vaulted pedestrian passage under the six west bays of the podium."""

from math import sin, cos, pi
import bmesh
from atelier import Block, finish, metal, glow
from tower import DOWN as Z, PEARL, JADE, LAMP, BRASS, SABLE, PAPER, OCHRE
from street import fill
import lib

Y = -9.92
X = -4.34
BAY = 4.17
EAVES = 3.147
LENGTH = BAY * 6
PAVILION = (X, Y, Z)
BISQUE = finish("limestone", "e8bd86")
CORNICE = finish("limestone", "cca678")
PLINTH = finish("tile", "20556a")
REED = metal("326672")
SEAL = finish("satin", "153748", "Metal")
IRON = metal("193242")
BLUE = "183649"
TERRACOTTA = finish("render", "cf5b44")
PARCHMENT = finish("render", "fee8c2")


def light(b, y, j):
    # Fit the entire leaded cartoon in one piece, clipping the upper corners.
    r = 1.349
    h = r * 512 / 168
    origin = 0.821
    spring = origin + h - r
    edges = [(-r, origin), (r, origin)]
    edges += [(r * cos(t * pi / 32), spring + r * sin(t * pi / 32)) for t in range(33)]
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    face = bm.faces.new([bm.verts.new((-0.151, y + v, z)) for v, z in reversed(edges)])
    for loop, (v, z) in zip(face.loops, reversed(edges)):
        loop[uv].uv = (0.5 + v / (2 * r), (z - origin) / h)
    b.dress(
        lib._finish(bm, "Blank", smooth=False, keep_uv=True), finish(f"panel{j}", "fff5de", "Glow"), "Light", True
    )
    for u in (-1, 1):
        b.box(
            (-0.116, y + u * (r + 0.055), (origin + spring) / 2),
            (0.231, 0.124, spring - origin + 0.008),
            BISQUE,
            name="Reveal",
        )
    for i in range(17):
        rd = r + 0.125 if i != 8 else r + 0.231
        a = i * pi / 17 + 0.003
        v = (i + 1) * pi / 17 - 0.003
        outline = [(-0.057, y + w * cos(t), spring + w * sin(t)) for t, w in [(a, r), (v, r), (v, rd), (a, rd)]]
        b.shape(outline, (-0.211 if i == 8 else -0.174, 0, 0), CORNICE if i == 8 else BISQUE, "Tracery")
    b.tube([(-0.176, y + v, z) for v, z in edges], 0.029, IRON, "Came", 6, True)
    for h in (1.825, 3.592):
        b.rod((-0.171, y - r, h), (-0.171, y + r, h), 0.012, IRON, "Saddle bar", 6)
    b.box((-0.157, y, 0.746), (0.404, 3.134, 0.158), PEARL, 0.019, "Sill")
    b.box((-0.133, y, 0.635), (0.281, 2.888, 0.126), CORNICE, name="Stool")


def passage():
    b = Block("Glasswalk", "Glasswalk")
    fill(b, -5.14, -0.343, -0.017, LENGTH + 0.343, 0.008, finish("terrazzo", "c8c8b8", "Paved"), "Gallery", 2.17)
    b.barrier((-2.571, LENGTH / 2, -0.134), (5.14, LENGTH + 0.686, 0.284))
    for x in (-4.828, -3.512, -0.866):
        b.box((x, LENGTH / 2, 0.003), (0.136, LENGTH + 0.673, 0.026), JADE, name="Border")
        b.box((x + 0.091, LENGTH / 2, 0.009), (0.038, LENGTH + 0.654, 0.017), BRASS, name="Inlay")
    b.box((-0.069, LENGTH / 2, 2.69), (0.129, LENGTH, 5.418), PLINTH, name="Tiles")
    b.barrier((-0.093, LENGTH / 2, 2.661), (0.223, LENGTH, 5.391))
    b.box((-2.28, LENGTH / 2, 5.653), (4.632, LENGTH + 0.549, 0.573), PARCHMENT, name="Vault")
    b.box((-2.246, LENGTH / 2, 6.091), (4.934, LENGTH + 0.926, 0.401), JADE, 0.036, "Attic")
    for w, d, c, h in [(5.121, 0.091, BRASS, 6.233), (5.056, 0.191, PEARL, 6.341), (5.244, 0.056, SEAL, 6.464)]:
        b.box((-2.39, LENGTH / 2, h), (w, LENGTH + 1.05, d), c, 0.013, "Copings")
    for j in range(7):
        y = j * BAY
        # Twin orders. The walk is uninterrupted under the vault.
        b.wall((-4.209, y, 1.688), (0.525, 0.57, 3.409), PEARL, 0.027, "Pier")
        b.box((-0.184, y, 2.644), (0.317, 0.617, 5.417), PEARL, 0.025, "Pilaster")
        for x in (-4.209, -0.153):
            for w, z, h, c in [
                (0.647, 0.342, 0.677, JADE),
                (0.711, 0.138, 0.268, REED),
                (0.756, 0.654, 0.076, BRASS),
                (0.58, 0.772, 0.105, CORNICE),
                (0.778, 3.019, 0.219, BISQUE),
                (0.86, 3.151, 0.067, SEAL),
            ]:
                b.box((x, y, z), (w, w, h), c, 0.018, "Capital")
            b.barrier((x, y, 0.362), (0.68, 0.711, 0.73))
            for t in range(3):
                b.box((x - 0.265, y + (t - 1) * 0.137, 1.864), (0.038, 0.052, 2.065), JADE, 0.01, "Fluting")
        b.box((-2.217, y, 5.372), (4.252, 0.245, 0.184), CORNICE, name="Rib")
        if j == 6:
            break
        y += BAY / 2
        light(b, y, j)
        # Dressed masonry between the arch and the flat spandrel.
        r = BAY * 0.5 - 0.267
        path = [(-4.48, y + r * cos(t * pi / 24), EAVES + r * sin(t * pi / 24)) for t in range(25)]
        b.shape(
            [(-4.48, y + BAY * 0.5, 5.95), (-4.48, y + BAY * 0.5, EAVES)]
            + path
            + [(-4.48, y - BAY * 0.5, EAVES), (-4.48, y - BAY * 0.5, 5.95)],
            (0.565, 0, 0),
            PARCHMENT,
            "Spandrel",
        )
        # Crescent ceiling follows the arcade and meets the decorated wall.
        for i in range(22):
            a = pi * i / 22
            t = pi * (i + 1) / 22
            outline = [
                (-3.914, y + d * cos(theta), EAVES + d * sin(theta))
                for theta, d in ((a, r), (t, r), (t, r + 0.146), (a, r + 0.146))
            ]
            b.shape(outline, (0.302, 0, 0), JADE if i % 2 else CORNICE, "Arch block")
        for d, rib, skin in [(r, 0.052, SEAL), (r + 0.191, 0.067, BISQUE)]:
            b.tube(
                [(-4.52, y + d * cos(t * pi / 24), EAVES + d * sin(t * pi / 24)) for t in range(25)],
                rib,
                skin,
                "Archivolt",
                7,
            )
        b.box((-4.567, y, 4.972), (0.319, 0.352, 0.527), JADE, 0.024, "Key")
        b.disc((-4.743, y, 5.02), 0.127, 0.074, BRASS, 12, (0, 90, 0), "Rosette")
        b.box((-4.518, y, 5.61), (0.087, 3.549, 0.112), SEAL, name="Belt")
        b.rod((-2.295, y, 5.465), (-2.295, y, 4.113), 0.026, BRASS, "Chain", 8)
        for z, w, c in ((4.176, 0.224, REED), (4.129, 0.28, BRASS), (3.528, 0.253, IRON)):
            b.disc((-2.295, y, z), w, 0.072, c, 8, name="Rim")
        b.disc((-2.295, y, 3.831), 0.204, 0.609, LAMP, 8, name="Opaline", r2=0.242)
        for k in range(4):
            dx = 0.172 * cos(k * pi * 0.5 + 0.785)
            dy = 0.172 * sin(k * pi * 0.5 + 0.785)
            b.rod((-2.295 + dx, y + dy, 3.535), (-2.295 + dx, y + dy, 4.135), 0.017, IRON, "Cage", 6)
        b.ball((-2.295, y, 3.424), 0.073, BRASS, "Finial", 8, 5)
        if j % 2:
            b.lamp((-1.911, y - 1.72, 3.021), 86, 5.11, (1, 0.86, 0.594))
    b.save(poses=[PAVILION], shadow=True)
