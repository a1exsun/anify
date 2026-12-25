"""The moon bridge over a pair of koi pools, north of the fish market."""

from math import sin, cos, pi, degrees, hypot, atan2
from random import Random
from mathutils import Vector
from atelier import Block, metal, finish, glow, CREAM, INK, GOLD, WHITE
from kiosk import CUT
from fair import BASE, BONE, BLUE, BOARDS, COCO, IRON, CORAL, QUINCE
from tower import BRASS, LAMP, STEEL, SABLE
from street import fill
from florist import Bouquet, ROSE, PEARL, GOLD as DAFFODIL
from koi import WATER, POOL_Y
import lib

ROOT = (BASE[0], POOL_Y, BASE[2])
STONE = finish("limestone", "b1b5a6")
MOSS = finish("limestone", "688479")
CHERRY = finish("oak", "bc3b27")
IJU = finish("satin", "ce563a")
LAKE = "325a59"
HONEY = "ffcd83"
END = 4.52


def rise(t):
    return 1.04 * (1 - (t / END) ** 2)


def bridge():
    b = Block("MoonBridge")
    # A dozen tangent chords on the collision hull; the planks follow a finer arc.
    for j in range(12):
        y, r = END * (j / 6 - 1), END / 6
        z, h = rise(y), rise(y + r)
        a = atan2(h - z, r)
        b.barrier(
            (0, y + 0.5 * r + 0.079 * sin(a), 0.5 * (z + h) - 0.079 * cos(a)),
            (hypot(h - z, r) + 0.011, 2.828, 0.158),
            (degrees(a), 90, 0),
        )
        for s in (-1, 1):
            b.box(
                (s * 1.22, y + 0.5 * r, 0.5 * (z + h) - 0.181),
                (0.176, hypot(h - z, r) + 0.089, 0.325),
                SABLE,
                name="Rib",
                rot=(degrees(a), 0, 0),
            )
            b.box(
                (s * 1.38, y + 0.5 * r, 0.5 * (z + h) - 0.07),
                (0.137, hypot(h - z, r) + 0.046, 0.167),
                IJU,
                name="Apron",
                rot=(degrees(a), 0, 0),
            )
    for j in range(36):
        u = 2 * END / 36
        y = -END + (j + 0.5) * u
        t = atan2(rise(y + u / 2) - rise(y - u / 2), u)
        skin = finish("oak", ("bc7449", "ae6a41", "af663a", "ba7140")[j % 4])
        b.box(
            (0, y + 0.042 * sin(t), rise(y) - 0.042 * cos(t)),
            (2.784, u / cos(t) - 0.004, 0.084),
            skin,
            0.004,
            "Plank",
            rot=(degrees(t), 0, 0),
            segs=1,
        )
        for s in (-1, 1):
            b.disc((s * 1.079, y, rise(y)), 0.024, 0.009, BRASS, 8, (degrees(t), 0, 0), "Nail")
    for s in (-1, 1):
        x = s * 1.324
        b.barrier((x, 0, 1.13), (0.149, 9.081, 2.41))
        for z, w, c in ((0.277, 0.041, IJU), (0.694, 0.047, IJU), (0.872, 0.071, CHERRY)):
            b.tube([(x, y, rise(y) + z) for j in range(37) for y in [-END + j * END / 18]], w, c, "Rail", 8)
        for j in range(-4, 5):
            y = j * END / 4
            z = rise(y)
            b.box((x, y, z + 0.378), (0.149, 0.163, 1.102), CHERRY, 0.009, "Baluster")
            for h in (0.085, 0.779, 0.941):
                b.box((x, y, z + h), (0.165, 0.174, 0.051), BRASS, 0.007, "Mount", segs=1)
            b.ball((x, y, z + 1.024), 0.089, BRASS, "Crest")
            if j != 4:
                for d in (1, 2, 3):
                    a = y + d * END / 16
                    b.box((x, a, rise(a) + 0.479), (0.065, 0.079, 0.4), IJU, name="Spindle")
    b.save(poses=[ROOT], shadow=True)


def rockery():
    b = Block("LotusBasin")
    for s in (-1, 1):
        x = 7.354 * s
        b.box((x, 0, 0.05), (14.608, 5.36, 0.141), finish("terrazzo", "59796d"), name="Bed")
        for t in (-1, 1):
            y = 2.613 * t
            b.box((x, y, 0.235), (14.704, 0.242, 0.598), MOSS, name="Retaining wall")
            for j in range(14):
                b.box((s * (j + 0.5) * 1.049, y, 0.536), (1.046, 0.339, 0.094), STONE, 0.012, "Edging", segs=1)
            b.barrier((s * 8.036, y, 0.792), (13.299, 0.312, 1.658))
            # A slender bamboo fence leaves a clear viewing band beneath the rail.
            b.box((s * 8.084, t * 2.633, 0.851), (13.222, 0.066, 0.071), BOARDS, 0.013, "Ribbon")
            for i in range(11):
                v = s * (1.506 + 1.309 * i)
                b.disc((v, y, 0.759), 0.052, 0.452, COCO, 10, name="Post")
                b.disc((v, y, 0.944), 0.061, 0.036, BRASS, 10, name="Ring")
        b.box((s * 14.562, 0, 0.257), (0.269, 5.06, 0.618), MOSS, name="End")
        for j in range(5):
            b.box((s * 14.562, (j - 2) * 0.976, 0.536), (0.344, 0.974, 0.103), STONE, 0.012, "Coping")
        b.barrier((s * 14.562, 0, 0.804), (0.344, 5.222, 1.701))
    # A full footway joins both outer paths around the canal.
    for x in (-15.18, 15.18):
        b.barrier((x, 0, -0.11), (1.46, 5.36, 0.22))
        b.box((x, 0, -0.122), (1.46, 5.36, 0.244), finish("terrazzo", "dea975", "Paved"), name="Side path")
    for sign, d in ((-1, 2.433), (1, 2.292)):
        near = 2.68
        y = sign * (near + d * 0.5)
        b.barrier((0, y, -0.11), (31.82, d, 0.22))
        for i in range(22):
            b.box(
                ((i - 10.5) * 1.446, y, -0.095),
                (1.444, d, 0.19),
                finish("terrazzo", "d6c6a0", "Paved"),
                0.004,
                "Verge",
                segs=1,
            )
    b.save(poses=[ROOT])


def surface():
    b = Block("Stillwater")
    # Split the two rectangles underneath the bridge.
    for s in (-1, 1):

        def face(u, v):
            return -7.202 * s + 14.406 * (u - 0.5), 4.995 * (v - 0.5), WATER

        ob = lib.surface(face, 2, 2, "Blank", uv=True)
        b.dress(ob, finish("plain", "bcdcdc", "Ripple"), "Pond", True)
    b.save(poses=[ROOT], ambient=False)


def gardens():
    b = Block("Lotus")
    rng = Random(16)
    flowers = Bouquet(rng)
    for s in (-1, 1):
        for t in (-1, 1):
            for j in range(4):
                x = s * (1.995 + j * 3.567)
                y = t * 1.99
                for k in range(5):
                    a = k * 2.4
                    px = x + cos(a) * 0.459
                    py = y + sin(a) * 0.312
                    z = WATER + rng.uniform(0.01, 0.031)
                    r = rng.uniform(0.107, 0.267)
                    blade = rng.choice(("79af59", "628746", "659c54", "417456"))
                    b.disc((px, py, z), r, 0.017, blade, 12, name="Pad")
                    for i in range(4):
                        angle = a + 2 * pi * i / 4
                        b.rod(
                            (px, py, z + 0.007),
                            (px + r * 0.84 * cos(angle), py + r * 0.84 * sin(angle), z + 0.011),
                            0.0041,
                            "afb46b",
                            "Rib",
                            4,
                        )
                    if k in (1, 3):
                        base = Vector((px, py, z))
                        p = base + Vector((0.028, 0.015, r * 0.647))
                        flowers.stems(base, p, 0.013, [(0.054, 0.21, 0.058)] * 3)
                        n = Vector((rng.uniform(-0.22, 0.22), 0.18, 1))
                        for l in range(3):
                            flowers.bloom(
                                p,
                                n,
                                1.045 * r * (1 - 0.171 * l),
                                [ROSE, PEARL, DAFFODIL][l],
                                9 - l,
                                0.24 + l * 0.43,
                            )
                for k in range(3):
                    length = rng.uniform(0.184, 0.493)
                    b.ball(
                        (x + 1.22 + 0.264 * k, y * 1.074, 0.33),
                        (length * 0.673, 0.332, length),
                        rng.choice([STONE, MOSS, "626861"]),
                        "Basalt",
                        8,
                        5,
                    )
    flowers.send(b, "Lotus")
    b.save(poses=[ROOT])
