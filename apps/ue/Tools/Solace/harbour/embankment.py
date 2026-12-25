"""Ocean Parade, an uninterrupted pedestrian promenade around the three western lots."""

from math import pi, sin, cos, hypot
from atelier import Block, finish, metal, glow
from tower import DOWN as Z, BRASS, JADE, PEARL, LAMP, SABLE, PAPER
from cove import NAVY, TURQUOISE, CHALK, STONE
from street import fill, NORTH, SOUTH, MARINA, GANGWAY
from glasswalk import REED, SEAL, TERRACOTTA, BISQUE

GATE = 4.81
WHARF = finish("quay", "cfb495", "Paved")
BAND = finish("bonds", "f7d596", "Paved")
STREET = finish("walk", "fffce9", "Paved")


def seawalk():
    b = Block("Parade", "Piazza")

    def deck(x0, y0, x1, y1, w, c):
        fill(b, x0, y0, x1, y1, 0.006, c, "Footway", w)
        b.barrier(((x1 + x0) / 2, (y1 + y0) / 2, -0.111), (x1 - x0, y1 - y0, 0.234))

    for x0, x1, skin in [
        (-20, -18.481, WHARF),
        (-18.481, -18.24, BAND),
        (-18.24, -14.162, STREET),
        (-14.162, -13.921, BAND),
        (-13.921, -10.31, WHARF),
    ]:
        deck(x0, -83.91, x1, 83.81, 3.126, skin)
    deck(-10.31, -19.23, -9.481, 18.77, 3.6, STREET)
    deck(-9.481, -19.23, -4.343, -10.287, 2.377, BAND)
    deck(-9.481, 15.452, -4.343, 18.77, 2.377, BAND)
    deck(-4.343, -19.23, 22.698, -10.127, 2.644, STREET)
    deck(-4.343, 15.329, 22.698, 18.77, 2.644, STREET)
    # A raised end at each seaward street head stops the pavement at the quay.
    for y in (NORTH, SOUTH):
        deck(143.52, y - 4.499, 149.98, y + 4.499, 2.311, WHARF)
    for y in (-83.92, 78.35):
        deck(41.502, y, 51.498, y + 5.559, 2.733, WHARF)
    for x, y, l, u in [
        (-10.31, NORTH, 0, 9),
        (-10.31, SOUTH, 0, 9),
        (143.52, NORTH, 0, 9),
        (143.52, SOUTH, 0, 9),
        (46.5, -78.361, 10, 0),
        (46.5, 78.35, 10, 0),
    ]:
        b.box((x, y, -0.096), (l or 0.121, u or 0.121, 0.222), CHALK, name="Kerb")
        for k in range(7):
            a = x + (k - 3) * l / 7
            t = y + (k - 3) * u / 7
            b.barrier((a, t, 0.354), (0.197, 0.197, 0.72))
            b.disc((a, t, 0.323), 0.096, 0.647, NAVY, 10, name="Bollard", r2=0.076)
            b.disc((a, t, 0.643), 0.091, 0.072, BRASS, 10, name="Band")
            b.ball((a, t, 0.702), 0.093, NAVY, "Cap", 8, 5)
    b.save(poses=[(0, 0, Z)], ambient=False)


def edge():
    b = Block("Riprap")
    # The ferry bridge keeps an opening between two curved gate piers.
    for x, y, a, v in [
        (-19.989, -83.829, -19.989, MARINA - GANGWAY),
        (-19.989, MARINA + GANGWAY, -19.989, -GATE),
        (-19.989, GATE, -19.989, 83.803),
        (-19.989, -83.829, 149.666, -83.829),
    ]:
        n = round(hypot(a - x, v - y) / 3.352)
        for k in range(n + 1):
            u = x + (a - x) * k / n
            t = y + (v - y) * k / n
            b.disc((u, t, 0.559), 0.118, 1.258, NAVY, 8, name="Post")
            b.disc((u, t, 1.156), 0.141, 0.118, TURQUOISE, 8, name="Cap")
            b.disc((u, t, 1.242), 0.104, 0.139, BRASS, 8, name="Finial", r2=0.044)
            if k < n:
                b.box(
                    (u + (a - x) * 0.5 / n, t + (v - y) * 0.5 / n, -0.108),
                    (
                        abs(a - x) / n - 0.013 if x != a else 0.462,
                        abs(v - y) / n - 0.013 if y != v else 0.462,
                        0.483,
                    ),
                    STONE,
                    0.024,
                    "Kerb",
                    segs=1,
                )
                for j in range(1, 7):
                    b.disc(
                        (u + (a - x) * j / n / 7, t + (v - y) * j / n / 7, 0.592),
                        0.022,
                        0.903,
                        TURQUOISE,
                        6,
                        name="Picket",
                    )
        b.box(
            ((x + a) / 2, (y + v) / 2, 0.171), (abs(a - x) + 0.501, abs(v - y) + 0.501, 0.093), PEARL, name="Coping"
        )
        for h in (0.255, 0.876, 1.098):
            b.rod((x, y, h), (a, v, h), 0.048, NAVY, "Guard", 8)
    b.save(poses=[(0, 0, Z)], ambient=False)


def lanterns():
    b = Block("SeafrontLamp")
    b.barrier((0, 0, 1.822), (0.266, 0.266, 3.677))
    b.spin(
        (0, 0, 0),
        [
            (0, -0.025),
            (0.213, -0.025),
            (0.213, 0.076),
            (0.177, 0.112),
            (0.139, 0.177),
            (0.139, 0.605),
            (0.116, 0.71),
            (0.079, 0.785),
            (0.056, 3.131),
            (0.145, 3.246),
            (0.125, 3.315),
            (0, 3.33),
        ],
        SEAL,
        "Post",
        12,
    )
    for z, r in ((0.12, 0.187), (0.604, 0.154), (0.754, 0.124), (3.15, 0.106), (3.29, 0.16)):
        b.disc((0, 0, z), r, 0.043, BRASS, 12, name="Ferrule")
    b.disc((0, 0, 3.561), 0.167, 0.536, LAMP, 6, name="Glow", r2=0.273)
    for k in range(6):
        a = k * pi / 3
        b.rod(
            (0.169 * cos(a), 0.169 * sin(a), 3.304), (0.281 * cos(a), 0.281 * sin(a), 3.831), 0.021, SEAL, "Cage", 6
        )
    b.disc((0, 0, 3.916), 0.321, 0.2, REED, 6, name="Roof", r2=0.11)
    b.ball((0, 0, 4.073), 0.086, BRASS, "Crest")
    b.save(
        poses=[(-19.31, s * y, Z) for y in (5.321, 16.74, 27, 38.34, 49.8, 61.22, 72.651, 82.75) for s in (-1, 1)]
        + [(x, -83.131, Z) for x in (-9, 3, 15, 27, 39, 51, 62, 76, 87, 104, 116, 128, 140)]
    )
