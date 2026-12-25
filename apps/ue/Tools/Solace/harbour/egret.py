"""Egret Island. The octagonal quay stands on a riprap bed below high water."""

from math import cos, sin, atan2, hypot, degrees, ceil
from random import Random
from atelier import Block, finish
from swift import ISLE, WOOD, SLIP, HULL, IVORY, MINT, SEA
from tower import DOWN as Z, BRASS, LAMP
from launch import PIER, END

X = ISLE - 5.17 - END - 23
FLOOR = Z + 0.006
BASE = [(X, 0, FLOOR)]
WEST_GATE = (-2.356, 6.432)
OUTLINE = [(23, 11), (14, 20), (-14, 20), (-23, 11), (-23, -11), (-14, -20), (14, -20), (23, -11)]
ROCK = finish("limestone", "736654")
ROAD = finish("limestone", "e7c395")
VEIN = finish("limestone", "f8e4ba")


def isle():
    b = Block("Isle", "Swift")
    rng = Random(395)
    b.shape([(x, y, -3.1) for x, y in OUTLINE], (0, 0, 3.10), ROAD, "Paved quay")
    b.barrier((0, 0, -1), (46, 40, 2))
    for k in range(8):
        x, y = OUTLINE[k]
        u, v = OUTLINE[(k + 1) % 8]
        length = hypot(u - x, v - y)
        dx, dy = (u - x) / length, (v - y) / length
        angle = degrees(atan2(dy, dx))

        def at(q, t, z):
            return (x + dx * q + dy * t, y + dy * q - dx * t, z)

        for i in range(ceil(length * 1.1)):
            q = rng.uniform(0, length)
            if (k == 7 and abs(y + q) < 7.3) or (k == 3 and -4.7 < y - q < 8.9):
                continue
            t = rng.uniform(0.54, 4.16)
            b.disc(
                at(q, t, -2.039),
                rng.uniform(1.36, 2.934),
                rng.uniform(1.78, 3.5) - t * 0.23,
                finish("limestone", rng.choice(("827e6b", "786352", "706453", "9b7e68"))),
                6,
                (rng.uniform(-12, 12), rng.uniform(-12, 12), rng.random() * 45),
                "Basalt",
                0.084,
                rng.uniform(0.51, 1.417),
            )
        edges = [(0, length)]
        if k == 7:
            edges = [(0, 11 - PIER), (11 + PIER, length)]
        if k == 3:
            edges = [(0, 11 - WEST_GATE[1]), (11 - WEST_GATE[0], length)]
        for start, stop in edges:
            span = stop - start
            b.barrier(at((start + stop) * 0.5, -0.122, 1.318), (span + 0.105, 0.259, 2.72), (0, angle, 0))
            for z, w, h, t, m in (
                (-0.885, 0.19, 1.911, -0.037, ROCK),
                (0.061, 0.393, 0.154, -0.131, VEIN),
                (-1.217, 0.11, 0.227, 0.086, HULL),
            ):
                b.box(at((start + stop) * 0.5, t, z), (span + 0.012, w, h), m, name="Coping", rot=(0, 0, angle))
            n = ceil(span / 2.487)
            for j in range(n + int(k in (3, 7) and start == 0)):
                p = start + span * j / n
                b.box(at(p, -0.14, -0.561), (0.187, 0.249, 3.799), WOOD, 0.028, "Pier", rot=(0, 0, angle), segs=1)
                b.box(at(p, -0.14, 1.29), (0.224, 0.273, 0.109), IVORY, 0.012, "Ferrule", rot=(0, 0, angle), segs=1)
                if j == 0:
                    b.disc(at(p, -0.14, 1.507), 0.083, 0.337, HULL, 10)
                    b.disc(at(p, -0.14, 1.812), 0.212, 0.461, LAMP, 10, r2=0.298)
                    b.disc(at(p, -0.14, 2.117), 0.354, 0.198, SEA, 10, r2=0.054)
            for z, r, m in ((0.432, 0.031, HULL), (0.781, 0.031, HULL), (1.155, 0.062, SLIP)):
                b.rod(at(start, -0.14, z), at(stop, -0.14, z), r, m, "Balustrade", 8)
    for i in range(-2, 3):
        b.box((0.04, i * 1.166, 0.003), (45.72, 1.144, 0.006), VEIN, name="Path")
    for i in range(-9, 10):
        for side in (-1, 1):
            b.box((2.324 * i, 3.119 * side, 0.006), (2.274, 0.29, 0.012), ROCK, name="Edge")
    b.save(poses=BASE)
