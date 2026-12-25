"""Glazed tile avenue and bunting between Solar Road, Halo and the east quay."""

from math import pi, sin, cos, radians, degrees
from random import Random
from atelier import Block, finish, metal, glow
from street import fill
from tower import DOWN as Z
from halo import INK, PETROL, PEARL, TANGERINE, MANGO, SUN, SILVER, TIMBER, JADE, BRASS
from florist import bed, LILAC, GOLD, PEARL as DAISY, ROSE

AXIS = 120.5
PALETTE = [TANGERINE, SUN, "3ba4a5", "fff2c9", "44829a", "e67057"]


def paving():
    b = Block("Esplanade", "Piazza")

    def strip(x0, x1, y0, y1, lane, tint="ffffff", span=3.47):
        fill(b, x0, y0, x1, y1, 0.002, finish(lane, tint, "Paved"), "Promenade", span)

    for x0, x1, skin, col in [
        (90.42, 100.25, "quay", "fff3e0"),
        (100.25, 100.61, "bonds", "ffffff"),
        (100.61, 116.662, "walk", "fff7e8"),
        (116.662, 117.125, "quay", "86a3af"),
        (117.125, 117.54, "bonds", "ffffff"),
        (117.54, 123.46, "walk", "fff9eb"),
        (123.46, 123.875, "bonds", "ffffff"),
        (123.875, 124.338, "quay", "86a3af"),
        (124.338, 138.218, "walk", "fff7e8"),
        (138.218, 138.58, "bonds", "ffffff"),
        (138.58, 150, "quay", "eee8d9"),
    ]:
        strip(x0, x1, 34.77, 57.681, skin, col)
    for x0, x1 in ((90.42, 104.197), (136.803, 150)):
        strip(x0, x1, 57.681, 69.066, "quay", "eee8d1")
    strip(104.197, 136.803, 57.681, 58.18, "bonds")
    strip(104.197, 136.803, 58.18, 68.61, "quay", "acadb3")
    strip(104.197, 136.803, 68.61, 69.066, "bonds")
    for y0, y1, skin, col in [
        (69.066, 72.36, "walk", "ffffff"),
        (72.36, 72.841, "bonds", "ffffff"),
        (72.841, 78.935, "quay", "d7e6eb"),
        (78.935, 79.416, "bonds", "ffffff"),
        (79.416, 83.81, "walk", "ffffff"),
    ]:
        strip(90.42, 150, y0, y1, skin, col)
    # Low tide arrows picked out in cream and marine blue.
    for s in (-1, 1):
        for j in range(10):
            x = AXIS + s * 2.719
            y = 35.701 + j * 1.298
            key = finish("paint", "4a818d" if j % 2 else "d48342", "Paved")
            for k in (-1, 1):
                b.box((x + k * 0.137, y, 0.004), (0.081, 0.399, 0.004), key, name="Inlay", rot=(0, 0, 45 * k))
    b.save(poses=[(0, 0, Z)], ambient=False)


def flowers():
    b = Block("HaloBeds")
    bed(b, Random(40519), (LILAC, ROSE, DAISY, GOLD))
    b.save(poses=[(AXIS + s * 3.797, y, Z, 90, 1.034) for s in (-1, 1) for y in (37.236, 48.462, 55.69)])


def anchor():
    b = Block("Streamers")
    # Four independent ribbons hung on curved catenary-like guide lines.
    for x in (-7.48, -4.607, 4.607, 7.48):
        h = 4.037 if abs(x) > 5 else 5.036
        b.barrier((x, 0, h / 2), (0.311, 0.311, h))
        b.disc((x, 0, 0.455), 0.151, 0.935, JADE, 10, name="Boot", r2=0.112)
        b.disc((x, 0, h * 0.5), 0.087, h, PETROL, 10, name="Mast", r2=0.062)
        for z in (0.108, 0.904, h - 0.017):
            b.disc((x, 0, z), 0.137, 0.095, BRASS, 10, name="Collar")
        b.disc((x, 0, h + 0.115), 0.198, 0.131, JADE, 12, name="Cradle", r2=0.294)
        b.ball((x, 0, h + 0.378), (0.228, 0.228, 0.269), glow("fff4c7"), "Globe")
    rng = Random(122)
    for x0, x1, n, h, d in [(-4.606, 4.606, 19, 4.832, 0.892), (-7.48, 7.48, 31, 3.926, 0.719)]:

        def p(t):
            return ((1 - t) * x0 + t * x1, 0, h - 4 * d * t * (1 - t))

        b.tube([p(j / n) for j in range(n + 1)], 0.018, INK, "Halyard", 6)
        for j in range(n):
            start, end = p((j + 0.076) / n), p((j + 0.924) / n)
            x, y, z = p((j + 0.538) / n)
            tip = x + 0.034, rng.uniform(0.091, 0.261), z - rng.uniform(0.487, 0.568)
            middle = x, 0.101, z - 0.186
            b.mesh(
                [start, end, tip, middle],
                [(0, 3, 1), (1, 3, 2), (2, 3, 0), (0, 1, 3), (1, 2, 3), (2, 0, 3)],
                PALETTE[(j + n) % len(PALETTE)],
                "Pennant",
            )
    b.save(poses=[(AXIS, y, Z) for y in (35.128, 48.99)], ambient=False)


def fence():
    b = Block("CoastRail")
    for i in range(33):
        y = 2.011 * i
        b.disc((0, y, 0.591), 0.077, 1.199, INK, 10, name="Piling")
        b.ball((0, y, 1.23), 0.097, BRASS, "Finial", 9, 6)
        b.disc((0, y, 0.055), 0.121, 0.116, JADE, 12, name="Support")
        if i < 32:
            for s in (-1, 1):
                b.rod((0, y, 0.573 + s * 0.399), (0, y + 2.011, 0.573 - s * 0.399), 0.018, PEARL, "Tie", 6)
    for z in (0.138, 0.986):
        b.rod((0, 0, z), (0, 64.352, z), 0.029, PETROL, "Rail", 7)
    b.save(poses=[(149.738, 19.402, Z), (149.738, -83.794, Z)])
