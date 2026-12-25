"""From the park at Solar Road to the octagonal lantern at the end of the pier."""

from math import cos, sin, pi
from atelier import Block, finish, metal, glow
from street import fill, patch
from tower import DOWN as Z, LAMP
from cove import PIER, SEA, NAVY, TURQUOISE, RED, SAIL, STONE, CHALK, TIMBER
from random import Random

WHARF = (PIER, 0, Z)
DECK = 0.012
COPPER = metal("b77339")
BELL = metal("ebbe6d")
MAPLE = finish("oak", "daa968")
HONEY = finish("oak", "b67b41")
WOOD = finish("pier")
BLUE = "215072"


def piles():
    b = Block("Piles")
    for s in (-1, 1):
        x = s * 2.62
        # The upper part of the beach runs beneath the planks, closed off by timber skirts.
        for i in range(14):
            y = 57.75 + i * 1.5
            b.box((s * 2.79, y, -0.973), (0.127, 1.492, 1.893), TIMBER, name="Apron")
            for j in range(8):
                b.box(
                    (s * 2.849, y + 0.18 * (j - 3.5), -0.953),
                    (0.044, 0.161, 1.864),
                    HONEY if j % 2 else TIMBER,
                    name="Slat",
                )
        for j in range(6):
            b.box((s * 2.71, 61.55 + j * 9, -0.249), (0.255, 9.0, 0.346), TIMBER, name="Edge beam")
    for j in range(11):
        y = 62 + 6 * j
        w = 9.71 if j >= 8 else 2.918
        b.box((0, y, -0.437), (w * 2, 0.232, 0.303), TIMBER, name="Headstock")
        for x in ([-8.99, -6.167, -2.62, 2.62, 6.167, 8.99] if w > 3 else [-2.62, 2.62]):
            b.disc((x, y, -1.614), 0.225, 2.925, TIMBER, 12, name="Pile")
            for z in (-0.591, -1.652):
                b.disc((x, y, z), 0.239, 0.112, NAVY, 12, name="Brace")
            if j < 10:
                for k in (-1, 1):
                    b.rod(
                        (x, y + 3.0 - 2.794 * k, -0.326), (x, y + 3 + 2.794 * k, -1.921), 0.093, TIMBER, "Strut", 6
                    )
    b.save(poses=[WHARF], ambient=False)


def decks():
    b = Block("Jetty", "Coast")
    for x, y, w, d in [(0, 83.5, 5.82, 53), (0, 119, 19.5, 18)]:
        fill(b, x - w / 2, y - d / 2, x + w / 2, y + d / 2, DECK, WOOD, "Boards", 2.99)
        b.box((x, y, DECK - 0.067), (w, d, 0.123), TIMBER, name="Planks")
        b.barrier((x, y, DECK - 0.081), (w, d, 0.162))
    # Close the low pocket under the approach with collision as well as the batten screen.
    b.barrier((0, 73.51, -1.17), (5.69, 32.99, 2.064))
    for side in (-1, 1):
        for i in range(18):
            y = 58.467 + i * 2.942
            b.box((side * 2.777, y, -0.043), (0.265, 2.938, 0.197), MAPLE, 0.008, "Margin", segs=1)
        b.box((side * 9.598, 119, -0.145), (0.299, 18, 0.332), TIMBER, name="Margin")
        b.box((side * 6.316, 110.075, -0.134), (6.791, 0.156, 0.276), TIMBER, name="Margin")
    b.box((0, 127.87, -0.134), (19.5, 0.217, 0.255), TIMBER, name="Margin")
    b.save(poses=[WHARF], ambient=False)


def fence(b, p, q, steps):
    x, y = p
    dx = (q[0] - x) / steps
    dy = (q[1] - y) / steps
    cx, cy = (q[0] + x) / 2, (q[1] + y) / 2
    b.barrier((cx, cy, 1.412), (abs(dx * steps) + 0.141, abs(dy * steps) + 0.141, 2.923))
    for j in range(steps + 1):
        u = x + j * dx
        v = y + j * dy
        b.box((u, v, 0.567), (0.153, 0.153, 1.129), NAVY, 0.013, "Post", segs=1)
        b.box((u, v, 1.109), (0.206, 0.206, 0.11), SAIL, 0.014, "Casting", segs=1)
        b.box((u, v, 0.085), (0.239, 0.239, 0.152), TURQUOISE, 0.012, "Foot", segs=1)
        if j == steps:
            break
        for i in range(4):
            t = (i + 0.5) * 0.25
            b.rod((u + t * dx, v + t * dy, 0.217), (u + t * dx, v + t * dy, 1.026), 0.017, NAVY, "Spindle", 6)
    for z, skin, r in [(1.057, MAPLE, 0.059), (0.782, NAVY, 0.031), (0.232, NAVY, 0.033)]:
        b.rod((*p, z), (*q, z), r, skin, "Rail", 8)


def rail():
    b = Block("JettyRail")
    for s in (-1, 1):
        fence(b, (s * 2.782, 57.082), (s * 2.782, 110.126), 22)
        fence(b, (s * 3.147, 110.126), (s * 9.327, 110.126), 3)
        fence(b, (s * 9.584, 110.126), (s * 9.584, 127.534), 8)
    fence(b, (-9.584, 127.788), (9.584, 127.788), 8)
    b.save(poses=[WHARF], ambient=False)


def lighting():
    b = Block("PierLantern")
    b.spin(
        (0, 0, 0.007),
        [
            (0, 0),
            (0.172, 0),
            (0.172, 0.127),
            (0.125, 0.187),
            (0.117, 0.388),
            (0.076, 0.48),
            (0.051, 2.528),
            (0.212, 2.582),
            (0.138, 2.634),
            (0, 2.634),
        ],
        NAVY,
        "Spun metal",
        16,
    )
    b.disc((0, 0, 2.802), 0.167, 0.365, glow("fff4d7"), 12, name="Glass", r2=0.194)
    b.disc((0, 0, 3.049), 0.246, 0.174, NAVY, 12, name="Eave", r2=0.067)
    b.ball((0, 0, 3.157), 0.067, BELL, "Finial")
    for k in range(6):
        t = pi * k / 3
        b.rod(
            (0.159 * cos(t), 0.159 * sin(t), 2.594), (0.196 * cos(t), 0.196 * sin(t), 2.998), 0.015, NAVY, "Cage", 6
        )
    b.barrier((0, 0, 1.267), (0.197, 0.197, 2.618))
    b.save(
        poses=[(PIER + s * 2.378, y, Z) for s in (-1, 1) for y in (60.793, 75.247, 89.69, 104.207)]
        + [(PIER + s * 9.077, y, Z) for s in (-1, 1) for y in (110.774, 127.207)]
    )


def approach():
    b = Block("PierPath", "Piazza")
    fill(b, -4.04, 34.77, 4.04, 57, 0.002, finish("quay", "ebc397", "Paved"), "Approach", 3)
    b.barrier((0, 45.885, -0.148), (8.08, 22.23, 0.3))
    for i in range(11):
        for s in (-1, 1):
            b.box((3.838 * s, 35.781 + i * 2.021, 0.001), (0.401, 2.016, 0.04), CHALK, 0.008, "Trim", segs=1)
            b.box((2.537 * s, 35.781 + i * 2.021, 0.002), (0.096, 2.019, 0.019), TURQUOISE, name="Stripe")
    b.save(poses=[WHARF], ambient=False)
