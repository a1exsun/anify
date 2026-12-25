"""Wind-pruned pine terraces and small stone lamps above Lyre Lane."""

from math import sin, cos, pi
from random import Random
from mathutils import Vector
from atelier import Block, finish, glow
from florist import Bouquet, dye, BOX, LILAC, PEARL
from grove import cloud, branch
from hill import STEP, FOOT, PITCH, Z, BASE, CROWN, CAST, BRASS, ROCK
from bamboo import MAPLE

PINE = ("482631", "795345", "103635", "126353", "288359", "80a551", "c0df92")
SAGE = ("233835", "895b33", "35593c", "598242", "6f9e36", "b5d049", "e3ea77")


def tree(b, rng, palette):
    trunk = [
        (0, 0, -0.137),
        (-0.012, 0, 0.053),
        (0.163, 0.196, 0.646),
        (0.172, 0.377, 0.986),
        (-0.242, 0.342, 1.483),
        (-0.111, 0.062, 1.937),
        (0.313, 0.009, 2.445),
        (0.253, -0.126, 3.003),
        (0.361, -0.052, 3.867),
    ]
    branch(b, rng, palette, trunk, [0.297, 0.254, 0.196, 0.174, 0.153, 0.139, 0.126, 0.089, 0.045], 9)
    for j in range(7):
        t = rng.uniform(0, pi * 2)
        branch(
            b,
            rng,
            palette,
            [
                (0, 0, 0.245),
                (0.374 * cos(t), 0.374 * sin(t), 0.056),
                (0.543 * cos(t + 0.16), 0.543 * sin(t + 0.16), -0.016),
            ],
            [0.087, 0.064, 0.036],
            6,
        )
    for j in range(11):
        a = j * 2.3967
        r = (11 - j) * 0.096 + rng.uniform(0.536, 1.096)
        d = Vector((cos(a), sin(a), 0))
        e = Vector((-sin(a), cos(a), 0))
        pivot = Vector(trunk[3 + j // 2])
        q = pivot + r * d
        end = q + Vector((0, 0, rng.uniform(0.465, 0.981)))
        elbow = pivot.lerp(q, 0.73) + e * 0.11
        branch(
            b,
            rng,
            palette,
            [pivot, pivot.lerp(q, 0.327) - Vector((0, 0, 0.099)), elbow, q + Vector((0, 0, 0.156)), end],
            [0.119, 0.093, 0.066, 0.044, 0.021],
            7,
        )
        if j % 2 == 1:
            side = elbow + e * 0.653 + Vector((0, 0, 0.457))
            branch(b, rng, palette, [elbow, side - Vector((0, 0, 0.189)), side], [0.072, 0.046, 0.022], 6)
            cloud(b, rng, side, (0.842, 0.63, 0.347), palette, 1, 5)
        cloud(b, rng, end, (rng.uniform(0.792, 1.286), 0.875, 0.426), palette, 2, 7)
    cloud(b, rng, (0.253, -0.126, 4.346), (1.276, 0.843, 0.537), palette, 2, 12)


def row():
    b = Block("Niwaki")
    rng = Random(56001)
    tree(b, rng, dye(PINE))
    b.save(
        poses=[
            (
                x,
                -FOOT - j * PITCH - 2.512,
                Z + 0.624 + (j + 1) * STEP,
                (j * 73 + i * 29) % 360,
                0.92 + 0.082 * ((i + j) % 3),
            )
            for j in range(3)
            for i, x in enumerate([-3.68, 3.34, 19.731, 24.14])
        ]
    )


def maple():
    b = Block("Kaede")
    rng = Random(813)
    tree(b, rng, dye(MAPLE))
    b.save(
        poses=[
            (
                x,
                -FOOT - j * PITCH - 2.891,
                Z + 0.626 + (j + 1) * STEP,
                (47 + j * 121 + i * 71) % 360,
                0.876 + 0.151 * j,
            )
            for j in range(3)
            for i, x in enumerate([0.04, 7.49])
        ]
    )


def beds():
    b = Block("Karensui")
    rng = Random(617)
    for j in range(2):
        start, end = (-5.266, 9.582) if j == 0 else (17.597, 25.969)
        # Lichen-covered stones and islands of clipped shrubs.
        for i in range(round((end - start) * 2.621)):
            x = rng.uniform(start + 0.387, end - 0.273)
            y = rng.uniform(-4.312, -0.927)
            r = rng.uniform(0.187, 0.68)
            if i % 3:
                cloud(
                    b, rng, (x, y, 0.612 + r * 0.27), (r * 1.286, r, r * 0.826), dye(SAGE if i % 2 else BOX), 1, 5
                )
            else:
                b.ball(
                    (x, y, 0.597),
                    (r * 0.819, r * 0.702, r * rng.uniform(0.916, 2.557)),
                    rng.choice(["707779", "554a3c", "93918c", "677078"]),
                    "Granite",
                    8,
                    4,
                )
        for k in range(5):
            x = start + 0.537 + k * (end - start - 1.112) / 4
            for u in range(3):
                b.disc((x + 0.083 * sin(u), -5.578 - (u - 1) * 0.398, 0.019), 0.226, 0.039, ROCK, 9, name="Step")
        for x in (start + 0.756, end - 0.71):
            y = -1.051
            b.disc((x, y, 0.837), 0.291, 0.517, ROCK, 8, r2=0.208)
            b.disc((x, y, 1.208), 0.171, 0.592, CROWN, 8, r2=0.161)
            b.box((x, y, 1.487), (0.716, 0.712, 0.111), ROCK, 0.023, "Lamp", segs=1)
            b.box((x, y, 1.787), (0.366, 0.364, 0.486), glow("ffb662"), 0.023, "Lamp", segs=1)
            for sx in (-0.203, 0.203):
                for sy in (-0.203, 0.203):
                    b.box((x + sx, y + sy, 1.789), (0.083, 0.081, 0.55), ROCK, name="Pillar")
            b.disc((x, y, 2.146), 0.562, 0.314, CAST, 6, r2=0.172)
            b.ball((x, y, 2.339), (0.099, 0.099, 0.138), BRASS, "Cap", 8, 5)
    b.save(poses=[(0, -FOOT - j * PITCH, Z + 0.012 + STEP * (j + 1)) for j in range(3)])
