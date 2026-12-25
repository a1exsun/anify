"""Breakers roof. Reversible canvas slings, brass fittings and enamel café sets."""

from math import pi, sin, cos
from atelier import Block, finish, metal
from breakers import DECK, HALL, BRASS, PETROL, INDIGO, PALE, MARBLE, BOTTLE, AQUA, RUBY

BAMBOO = finish("oak", "df9b57")
PEACH = finish("cloth", "ec6949")
BAY = finish("cloth", "399ba3")
CHALK = finish("cloth", "fff2d8")
BASE = HALL[2] + DECK + 0.007


def sling(b, y, shade):
    """A stitched sling with a fold around the two load bearing dowels."""
    path = [
        (-0.399, 0.367),
        (-0.424, 0.411),
        (-0.399, 0.448),
        (-0.33, 0.447),
        (-0.14, 0.400),
        (0.012, 0.373),
        (0.088, 0.366),
        (0.141, 0.378),
        (0.182, 0.418),
        (0.328, 0.745),
        (0.472, 1.077),
        (0.513, 1.119),
        (0.545, 1.1),
        (0.559, 1.05),
    ]
    for j in range(11):
        a = y + (j - 5.5) * 0.052
        vertices = [(x, a + k * 0.052, z) for x, z in path for k in (0, 1)]
        faces = [(i, i + 2, i + 3, i + 1) for i in range(0, len(vertices) - 2, 2)]
        # solid cloth so the reverse receives directional light independently
        v = len(vertices)
        body = vertices + [(x + 0.004 if z > 0.51 else x, u, z - 0.005) for x, u, z in vertices]
        back = [tuple(v + i for i in reversed(f)) for f in faces]
        b.mesh(body, faces + back, shade if j % 2 == 0 else CHALK, "Summer stripe", True)
    for s in [-1, 1]:
        t = y + s * 0.311
        b.rod((-0.419, t, 0.025), (0.545, t, 1.118), 0.027, BAMBOO, "Teak back", 8)
        b.rod((-0.434, t + s * 0.047, 0.439), (0.422, t + s * 0.047, 0.024), 0.029, BAMBOO, "Folding leg", 8)
        b.rod((-0.369, t + s * 0.042, 0.394), (-0.186, t + s * 0.042, 0.593), 0.019, BRASS, "Brace", 8)
        b.box((0.01, t + s * 0.042, 0.609), (0.591, 0.067, 0.039), BAMBOO, 0.014, "Armrest")
        for x, z in [(-0.160, 0.308), (0.095, 0.610)]:
            b.disc((x, t + s * 0.028, z), 0.03, 0.114, BRASS, 10, (90, 0, 0), "Rivet")
    for x, z in [(-0.4, 0.41), (0.526, 1.086), (0.404, 0.057), (-0.38, 0.069)]:
        b.disc((x, y, z), 0.028, 0.731 if z < 0.6 else 0.648, BAMBOO, 10, (90, 0, 0), "Crosspiece")
    for e in [-1, 1]:
        b.tube([(x, y + e * 0.285, z) for x, z in path], 0.0085, CHALK, "Piping", 5)
    b.barrier((0.059, y, 0.472), (1.041, 0.731, 0.94))


def terrace():
    b = Block("Veranda")
    for side in [-1, 1]:
        sling(b, side * 0.841, PEACH if side == 1 else BAY)
    b.disc((0, 0, 0.043), 0.253, 0.086, PETROL, 20, name="Foot", r2=0.16)
    b.disc((0, 0, 0.301), 0.052, 0.444, BRASS, 12, name="Pedestal")
    b.disc((0, 0, 0.546), 0.374, 0.069, BRASS, 32, name="Lip")
    b.disc((0, 0, 0.579), 0.369, 0.045, MARBLE, 32, name="Enamel", bevel=0.007)
    b.barrier((0, 0, 0.304), (0.53, 0.53, 0.60))
    for e, c in [(-1, "ff9759"), (1, "49c7c6")]:
        x = 0.054 * e
        y = 0.138 * e
        b.disc((x, y, 0.606), 0.096, 0.009, BAMBOO, 16, name="Coaster")
        b.spin(
            (x, y, 0.611), [(0.001, 0), (0.056, 0), (0.074, 0.173), (0.071, 0.185), (0.001, 0.185)], c, "Float", 16
        )
        b.spin(
            (x, y, 0.784),
            [(0.074, 0), (0.079, 0.008), (0.077, 0.019), (0.055, 0.019), (0.055, 0)],
            PALE,
            "Band",
            16,
        )
        b.ball((x, y, 0.803), (0.061, 0.061, 0.049), "fff5d4", "Vanilla", 10, 6)
        b.ball((x, y, 0.853), 0.018, "ad2533", "Cherry", 8, 5)
        b.rod((x - 0.034, y, 0.781), (x - 0.104, y, 0.948), 0.007, RUBY, "Straw", 7)
        # lemon wheel and rind
        for r, w, skin in [(0.048, 0.012, "ffb617"), (0.041, 0.014, "ffec99")]:
            b.disc((x, y + e * 0.065, 0.816), r, w, skin, 12, (0, 90, 0), "Citrus")
    b.save(poses=[(x, y, BASE) for x in (142.526, 146.217) for y in (42.36, 65.94)])


def telescope():
    b = Block("Spyglass")
    b.spin(
        (0, 0, 0),
        [
            (0, 0),
            (0.226, 0),
            (0.226, 0.057),
            (0.189, 0.074),
            (0.147, 0.086),
            (0.107, 0.116),
            (0.087, 0.21),
            (0.072, 0.911),
            (0.079, 0.919),
            (0.091, 0.962),
            (0.091, 1.079),
            (0.08, 1.102),
            (0, 1.102),
        ],
        BOTTLE,
        "Pier",
        18,
    )
    b.barrier((0, 0, 0.779), (0.383, 0.604, 1.55))
    for i in range(6):
        a = i * pi / 3
        b.disc((0.16 * cos(a), 0.16 * sin(a), 0.082), 0.017, 0.033, BRASS, 6, name="Anchor")
    b.disc((0, 0, 1.073), 0.109, 0.075, BRASS, 16, name="Socket")
    b.box((0, 0, 1.164), (0.205, 0.469, 0.147), PETROL, 0.041, "Cradle")
    b.box((0.035, 0, 1.424), (0.346, 0.348, 0.213), AQUA, 0.067, "Housing", segs=4)
    for side in [-1, 1]:
        b.box((0, 0.216 * side, 1.315), (0.139, 0.05, 0.313), PETROL, 0.024, "Fork")
        b.disc((0, 0.226 * side, 1.435), 0.088, 0.129, BRASS, 12, (90, 0, 0), "Pivot")
        b.disc((0, 0.279 * side, 1.435), 0.062, 0.051, BOTTLE, 12, (90, 0, 0), "Lock")
        for x, l, r, mat in [
            (-0.185, 0.289, 0.087, BOTTLE),
            (-0.316, 0.061, 0.101, BRASS),
            (-0.348, 0.009, 0.079, metal("1c4055")),
            (0.232, 0.063, 0.061, BRASS),
            (0.276, 0.055, 0.057, INDIGO),
            (0.304, 0.007, 0.037, metal("39757a")),
        ]:
            b.disc(
                (x, side * (0.097 if x < 0 else 0.067), 1.434),
                r,
                l,
                mat,
                16,
                (0, 90, 0),
                "Objective" if x < 0 else "Ocular",
            )
        b.rod((0.006, 0.245 * side, 1.434), (0.249, 0.289 * side, 1.246), 0.022, BRASS, "Handle", 9)
        b.rod((0.126, 0.265 * side, 1.34), (0.25, 0.289 * side, 1.246), 0.031, BOTTLE, "Grip", 9)
    b.save(poses=[(140.44, y, BASE) for y in (51.68, 56.62)])
