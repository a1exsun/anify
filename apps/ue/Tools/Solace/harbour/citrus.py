"""Citrus Court. Sweet oranges and a mosaic-lined water channel, north of Palm Hall."""

from math import pi, cos, sin
from random import Random
from mathutils import Vector
from atelier import Block, finish, metal, WHITE
from tower import LAMP, DOWN as Z
from grove import branch, cloud, topo
from florist import Bouquet, dye, PEARL, MYRTLE
from houseplants import radial, ZED, GRASS
from crystal import ORIGIN, PATINA, GILT, DEEP, CORN, STONE, VERDE, RIB, GLAZE, COPPER
from street import fill

LEMON = ("705139", "915d38", "153c29", "236639", "4b973e", "91c849", "d5e35b")
BASE = (120.50, -76.812, Z)
WOOD = finish("oak", "824626")
TERRACOTTA = finish("tile", "b95830")


def tree():
    rng = Random(990)
    b = Block("Citrus")
    branch(
        b,
        rng,
        dye(LEMON),
        [(0, 0, -0.06), (0, 0, 0.294), (0.031, -0.065, 0.95), (-0.048, 0, 1.437), (0.146, -0.018, 2.198)],
        [0.204, 0.118, 0.107, 0.077, 0.04],
        10,
    )
    fg = Bouquet(rng)
    b.barrier((0, 0, 0.943), (0.312, 0.327, 1.93))
    for i in range(7):
        a = i * 2.396
        d = radial(a)
        p = Vector((0.014, -0.059, 0.891 + 0.132 * i))
        end = p + d * rng.uniform(0.656, 0.924) + ZED * rng.uniform(0.786, 1.261)
        branch(
            b,
            rng,
            dye(LEMON),
            [p, p + d * 0.369 + ZED * 0.228, end - d * 0.141 - ZED * 0.113, end],
            [0.071, 0.053, 0.029, 0.019],
            6,
        )
        cloud(b, rng, end, (0.728, 0.733, 0.682), dye(LEMON), 2, 5)
        for j in range(4):
            v = radial(a + rng.uniform(-1.119, 1.119))
            pos = end + (v * rng.uniform(0.338, 0.587) - ZED * rng.uniform(0.382, 0.588))
            fg.stems(pos, pos + ZED * 0.346 - v * 0.159, 0.013, dye(LEMON[:3]))
            for k in [-1, 1]:
                fg.leaf(
                    pos + ZED * 0.119,
                    radial(a + k * 0.774) * 0.171 - ZED * 0.028,
                    radial(a + k * 0.774 + pi / 2) * 0.056,
                    dye(GRASS),
                )
            coords, triangles = topo(1)
            r = rng.uniform(0.088, 0.116)
            fg.points(
                [pos + u * r for u in coords],
                [dye(("d23d0a", "ff8122", "ffbc32"))[0 if u.z < -0.4 else 1 if u.z < 0.4 else 2] for u in coords],
                triangles,
            )
    cloud(b, rng, Vector((0.08, 0, 2.843)), (0.849, 0.888, 0.769), dye(LEMON), 2, 11)
    for i in range(8):
        fg.tufts(radial(i * 2.4) * 0.32 + ZED * 0.04, 0.319, 8)
    fg.send(b, "Oranges")
    poses = []
    for s in [-1, 1]:
        for j in range(3):
            for y in (-3.254, 3.254):
                poses.append(
                    (
                        BASE[0] + s * (4.375 + j * 4.031),
                        BASE[1] + y,
                        Z + 0.122,
                        rng.randrange(355),
                        rng.uniform(0.863, 1.193),
                    )
                )
    b.save(poses=poses)


def tubs():
    b = Block("Orchard", "Botany")
    for s in [-1, 1]:
        for y in (-3.254, 3.254):
            for i in range(3):
                x = s * (4.375 + i * 4.031)
                b.disc((x, y, 0.036), 1.396, 0.173, finish("terrazzo", "714f2e"), 16, name="Soil")
                for j in range(16):
                    t = j * 2 * pi / 16
                    b.box(
                        (x + 1.365 * cos(t), y + 1.365 * sin(t), 0.11),
                        (0.204, 0.532, 0.26),
                        CORN if j % 4 else STONE,
                        0.008,
                        "Kerb",
                        (0, 0, t * 180 / pi),
                        1,
                    )
        p = s * 4.652
        b.wall((p, -0.028, 0.492), (2.582, 0.721, 0.117), WOOD, 0.023, "Bench")
        for q in (-1, 1):
            b.box((p + q * 1.043, -0.028, 0.228), (0.211, 0.544, 0.478), PATINA, name="Foot")
        b.box((p, -0.378, 0.782), (2.562, 0.107, 0.514), WOOD, 0.015, "Back")
        for h in (0.713, 0.921):
            b.box((p, -0.315, h), (2.582, 0.025, 0.037), GILT, name="Trim")
        b.disc((s * 1.586, 4.892, 1.977), 0.088, 4.041, RIB, 12, name="Post")
        b.disc((s * 1.586, 4.892, 0.322), 0.23, 0.744, CORN, 12, name="Stump")
        b.barrier((s * 1.586, 4.892, 1.747), (0.347, 0.357, 3.491))
        b.ball((s * 1.586, 4.892, 4.185), (0.173, 0.173, 0.242), GILT, "Pear", 10, 6)
    b.box((0, 4.892, 3.241), (3.356, 0.116, 1.416), PATINA, 0.084, "Lintel")
    for s in (-1, 1):
        b.label_face("orchard" if s > 0 else "palm", (0, 4.892 + s * 0.062, 3.248), (0, s, 0), 2.613, 1.306)
    b.save(poses=[BASE])


def court():
    b = Block("CitrusWall", "Piazza")
    fill(b, -1.776, -6.884, 1.776, 0.907, 0.001, finish("bonds", "bb9977", "Paved"), "Approach", 3.13)
    for s in [-1, 1]:
        x0, x1 = sorted((s * 1.776, s * 15.462))
        fill(b, x0, -1.477, x1, 1.477, 0.001, finish("bonds", "beac86", "Paved"), "Court", 3.13)
        x0, x1 = sorted((s * 2.664, s * 15.474))
        fill(b, x0, -6.36, x1, -5.121, 0.001, finish("quay", "dba987", "Paved"), "Parterre", 2.994)
        b.wall((s * 9.006, -5.732, 0.284), (12.61, 1.021, 0.617), TERRACOTTA, name="Runnel")
        b.box((s * 9.006, -5.73, 0.617), (12.64, 1.014, 0.085), metal("5f9d9f"), name="Water")
        for dy in [-0.516, 0.516]:
            b.box((s * 9.006, -5.729 + dy, 0.661), (12.739, 0.161, 0.168), CORN, 0.031, "Lip")
        for j in range(5):
            x = s * (4.019 + j * 2.74)
            b.disc((x, -6.219, 1.242), 0.273, 0.727, VERDE, 12, (90, 0, 0), "Rosette")
            b.tube(
                [(x, -5.856 + 0.453 * t / 7, 1.247 - 0.582 * (t / 7) ** 2) for t in range(8)],
                0.043,
                metal("96d7cc"),
                "Jet",
                7,
            )
    b.wall((-2.041, -6.714, 1.437), (35.246, 0.577, 2.938), STONE, name="Backing")
    b.box((-2.041, -6.715, 2.966), (35.341, 0.785, 0.22), DEEP, name="Cap")
    for j in range(13):
        x = -15.07 + 2.74 * j
        if x > 14:
            continue
        b.box((x, -6.419, 1.682), (2.415, 0.09, 2.153), GLAZE, name="Inset")
    for j in range(13):
        x = (j - 6) * 2.74
        if x > 15.3:
            continue
        b.box((x, -6.422, 1.502), (0.344, 0.406, 3.105), CORN, name="Pier")
        b.ball((x, -6.311, 3.206), (0.164, 0.165, 0.213), GILT, "Pineapple", 8, 5)
    b.save(poses=[BASE], shadow=True)
