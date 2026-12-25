"""The harvest at Tide Market. Shared bentwood crates and seed-to-stem painted surfaces."""

from math import sin, cos, pi, sqrt
from random import Random
from mathutils import Vector
from atelier import Block, finish, metal, tint, WHITE
from florist import Bouquet, dye, SAGE, ROSE, GOLD, PEARL, LILAC
from kiosk import OFFSETS, TOP, CUT, placement
from fair import COCO, BOARDS, BONE, BLUE, JADE, INK, QUINCE
from tower import BRASS, STEEL

LIME = ("518025", "b4ce44", "ffeb79")
ORANGE = ("bf551b", "ff9432", "ffcf52")
APPLE = ("95152c", "ee4130", "ff9066")
CARROT = ("ae2611", "f46821", "ffb440")
PLUM = ("301736", "743374", "966495")
TOMATO = ("a81a12", "fc4127", "ff8940")
LEAVES = ("204b28", "498340", "aac658")
HEART = ("634029", "986440", "d39555")
WALNUT = finish("oak", "7d4237")
BURLAP = finish("cloth", "b8935c")


def trug(b, x, y, z, w, d, h=0.18, tile=BOARDS):
    # The two rows of planks on each side leave a slot for fingers.
    b.box((x, y, z + 0.018), (w - 0.032, d - 0.032, 0.036), WALNUT, name="Case")
    for s in (-1, 1):
        for i in range(2):
            b.box(
                (x + s * (w / 2 - 0.009), y, z + (0.251 + 0.5 * i) * h),
                (0.018, d, 0.415 * h),
                tile,
                0.0024,
                "Lath",
                segs=1,
            )
            b.box(
                (x, y + s * (d / 2 - 0.009), z + (0.251 + 0.5 * i) * h),
                (w - 0.036, 0.018, 0.414 * h),
                tile,
                0.0024,
                "Lath",
                segs=1,
            )
        for t in (-1, 1):
            b.box(
                (x + s * (w / 2 - 0.036), y + t * (d / 2 - 0.036), z + h * 0.489),
                (0.036, 0.036, h),
                COCO,
                name="Stave",
            )


class Orchard(Bouquet):
    def fruit(self, p, r, skin):
        # Meridian profiles are in radii. Use a slightly lobed, indented crown on pomes.
        pit = skin in (APPLE, TOMATO)
        turnip = skin == CARROT
        aubergine = skin == PLUM
        base = Vector(p)
        a = self.rng.random() * pi * 2
        stem = Vector((0.19 * cos(a), 0.19 * sin(a), 1)).normalized()
        u = stem.orthogonal().normalized()
        v = stem.cross(u)
        z0 = base - stem * r
        if turnip:
            stem = Vector((0.94, 0.068 * cos(a), -0.346)).normalized()
            u = stem.orthogonal().normalized()
            v = stem.cross(u)
            z0 = base - stem * r * 2.86
            pattern = [(0.39, -1.61), (0.81, 0.49), (1, 2.27), (0.77, 2.76)]
            tip = base + stem * r * 2.823
        elif aubergine:
            pattern = [(0.689, -0.818), (1, -0.22), (0.74, 0.58), (0.5, 1.516), (0.29, 1.821)]
            tip = base + stem * r * 1.865
        elif pit:
            pattern = [(0.67, -0.835), (0.926, -0.361), (1, 0.26), (0.797, 0.772), (0.451, 0.933), (0.215, 0.739)]
            tip = base + stem * r * 0.682
        else:
            pattern = [(0.57, -0.814), (0.939, -0.356), (0.939, 0.352), (0.562, 0.81)]
            tip = base + stem * r * 0.963
        dark, mid, light = dye(skin)
        n = 8 if not turnip else 6
        pts, colours = [z0], [dark]
        faces = []
        mark = self.rng.uniform(-0.2, 0.2)
        for j, (width, height) in enumerate(pattern):
            k = len(pts)
            for i in range(n):
                t = 2 * pi * i / n + a
                radius = width * (1 + (0.044 * cos(t * 4) if pit else 0))
                pts.append(base + (stem * height + (u * cos(t) + v * sin(t)) * radius) * r)
                m = (j + 0.373) / len(pattern) + mark + 0.056 * cos(t * 2)
                colours.append(mid.lerp(light if m > 0.49 else dark, min(1, abs(m - 0.49) * 1.59)))
                ix, iy = k + i, k + (i + 1) % n
                if j == 0:
                    faces.append((0, iy, ix))
                else:
                    faces.append((ix - n, iy - n, iy, ix))
        pts.append(tip)
        colours.append(mid if pit else light)
        for i in range(n):
            faces.append((k + i, k + (i + 1) % n, len(pts) - 1))
        self.points(pts, colours, faces)
        start = tip - stem * 0.014
        end = tip + stem * (0.034 if pit else 0.018)
        if turnip or aubergine:
            self.stems(start, end, 0.013, dye(LEAVES))
            if turnip:
                self.tufts(end, 0.124, 5)
            else:
                for j in range(5):
                    t = 2 * pi * j / 5
                    self.leaf(
                        end,
                        (u * cos(t) + v * sin(t) - stem * 1.06) * 0.046,
                        (-u * sin(t) + v * cos(t)) * 0.022,
                        dye(LEAVES),
                    )
        elif skin != ORANGE or self.rng.random() < 0.25:
            self.stems(start, end, 0.0045, dye(LEAVES if skin == TOMATO else HEART))
            if skin == TOMATO:
                self.tufts((tip + stem * 0.007), 0.041, 5)
            elif self.rng.random() < 0.44:
                self.leaf(
                    end,
                    (u * cos(a) + v * sin(a) + stem * 0.38) * r * 0.935,
                    (-u * sin(a) + v * cos(a)) * r * 0.257,
                    dye(LEAVES),
                )


def produce(i):
    b = Block("Pomelo" if i == 0 else "Peapod")
    r = Random(451 + i)
    group = Orchard(r)
    for j, y in enumerate(OFFSETS):
        skin = (LIME, ORANGE, APPLE)[j] if i == 0 else (CARROT, PLUM, TOMATO)[j]
        trug(b, -0.457, y, TOP, 0.839, 1.579, 0.149)
        if skin == CARROT:
            for u in range(2):
                for l in range(2):
                    for k in range(12 - l):
                        group.fruit(
                            (
                                -0.658 + 0.4 * u + r.uniform(-0.014, 0.014),
                                y + (k - 5.5 + l / 2) * 0.116,
                                0.997 + 0.109 * l,
                            ),
                            0.054,
                            skin,
                        )
        else:
            nx, ny = {LIME: (4, 8), PLUM: (5, 10)}.get(skin, (5, 10))
            size = 0.743 / (nx * 2)
            for layer in range(2):
                for u in range(nx - layer):
                    for k in range(ny - layer):
                        x = -0.457 + (u - (nx - layer - 1) * 0.5) * 0.751 / nx
                        v = y + (k - (ny - layer - 1) * 0.5) * 1.49 / ny
                        z = TOP + 0.037 + size * (1 + layer * 1.491)
                        if skin == PLUM and layer:
                            continue
                        group.fruit(
                            (x + r.uniform(-0.006, 0.006), v + r.uniform(-0.006, 0.006), z),
                            size * r.uniform(0.913, 1.037),
                            skin,
                        )
        # Restocking crates under the tile border.
        for k in range(r.randint(1, 3)):
            trug(b, -2.516, y, 0.886 + k * 0.193, 0.518, 1.131, 0.191, CUT)
    group.send(b, "Citrus and apples" if i == 0 else "Greengrocer")
    b.save(poses=[placement(i)])


def crops():
    produce(0)
    produce(3)


def camellia():
    b = Block("Camellia")
    rng = Random(681)
    group = Bouquet(rng)
    for j, y in enumerate(OFFSETS):
        for k in range(5):
            x = -0.654 if k <= 2 else -0.285
            v = y + (k - 1) * 0.486 if k <= 2 else y + (k - 3.5) * 0.47
            h = 0.37 if k <= 2 else 0.248
            steel = (STEEL, metal("779f99"), metal("ffb465"))[(k + j) % 3]
            rad = 0.188 if k <= 2 else 0.163
            b.spin(
                (x, v, TOP),
                [
                    (0, 0),
                    (0.107, 0),
                    (rad, h - 0.029),
                    (rad + 0.005, h - 0.023),
                    (rad + 0.005, h),
                    (rad - 0.012, h),
                    (rad - 0.014, h - 0.041),
                    (0, h - 0.041),
                ],
                steel,
                "Galvanised pail",
                16,
            )
            b.disc((x, v, TOP + h - 0.043), rad - 0.013, 0.012, "283527", 16, name="Leaves")
            b.disc((x, v, TOP + 0.078), 0.131, 0.021, steel, 16, name="Ridge", r2=0.135)
            for f in range(13):
                a = 2.4 * f
                d = (0.096 if k <= 2 else 0.089) * sqrt(f / 13)
                flower = rng.choice(
                    ((LILAC, PEARL), (ROSE, ("ec5050", "ff8177", "ffc4b3", "d99414", "f8ed9a")), (GOLD, PEARL))[j]
                )
                group.plant(
                    (x + d * cos(a), v + d * sin(a), TOP + h - 0.047),
                    rng.uniform(0.165, 0.37),
                    flower,
                    rng.uniform(0.052, 0.093),
                    0.115,
                    3,
                    6 if j != 1 else 9,
                )
            if k <= 2:
                b.spin(
                    (-2.502, v, 0.886),
                    [
                        (0, 0),
                        (0.131, 0),
                        (0.168, 0.246),
                        (0.171, 0.258),
                        (0.063, 0.397),
                        (0.073, 0.41),
                        (0.067, 0.422),
                        (0.057, 0.422),
                        (0.049, 0.373),
                        (0, 0.329),
                    ],
                    COCO,
                    "Paper sleeve",
                    12,
                )
    group.send(b, "Lisianthus, camellia and freesia")
    b.save(poses=[placement(1)])
