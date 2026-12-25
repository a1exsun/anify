"""Tide Harp. A covered outdoor chamber with two string screens and a keyboard walk."""

from math import sin, cos
from atelier import Block, finish, metal
from strait import FLOOR, BASE, END, KERB, START, OVER, SIDE, slab, guard
from strait import BRASS, CHROME, NAVY, RUBY, IRON, RAIL, LIGHT, ASH, COPPER, PINE
from marina import TEAL

IVORY = finish("satin", "f9e7be")
COPPER_LIGHT = metal("ffcc7e")
PANEL = finish("render", "1c4667")
SAIL = finish("cloth", "fff7dc")
REED = metal("158584")
DRUM = finish("oak", "623835")
Y = 4.395
PORT = -236.44
WEST = PORT - 18
P = PORT - 9
W = 8.62
A = Y - W
C = Y + W


def strings():
    b = Block("Strings", "Kestrel")
    for i in range(16):
        x = -1.25 * (i + 0.5)
        m = [IVORY, PINE, TEAL, REED, COPPER, PANEL, PINE, IVORY][i % 8]
        b.box((x, 0, 0.012), (1.19, 2.974, 0.021), m, 0.004, "Key", segs=1)
        for s in [-1, 1]:
            b.box((x, s * 1.451, 0.026), (1.181, 0.049, 0.012), BRASS, name="Line")
            for q in [-1, 1]:
                b.disc((x + q * 0.517, s * 1.333, 0.026), 0.026, 0.013, RAIL, 8, name="Stud")
            b.disc((x, s * 1.143, 0.024), 0.128, 0.015, PANEL, 18, name="Note")
            b.roundel("Brand", (x, s * 1.143, 0.033), (0, 0, 1), 0.116, sides=18)
    b.save(poses=[(-211, Y, FLOOR)], ambient=False)


def shelter():
    b = Block("TideHarp", "Kestrel")
    slab(b, WEST, PORT, A, C, 0)
    for x, y, u, v in [
        (PORT, A, PORT, Y - 2.04),
        (WEST, A, PORT, A),
        (WEST, A, WEST, C),
        (WEST, C, PORT, C),
        (PORT, Y + 2.04, PORT, C),
    ]:
        guard(b, (x, y, 0), (u, v, 0), 1.181)
    # Thin ridged plate warped between the high and low corners.
    for s in [-1, 1]:
        for t in [-1, 1]:
            x = P + s * 6.097
            y = Y + t * 5.922
            h = 4.781 - 1.41 * s * t
            b.disc((x, y, h * 0.5), 0.133, h + 0.221, REED, 12, name="Column")
            b.disc((x, y, 0.16), 0.337, 0.321, PANEL, 12, name="Shoe", r2=0.251)
            b.disc((x, y, h + 0.153), 0.249, 0.157, COPPER, 12, name="Crown")
            b.ball((x, y, h + 0.427), 0.196, LIGHT, "Signal")
            b.barrier((x, y, h * 0.5), (0.436, 0.436, h))
            b.disc((x, y, -1.641), 0.533, 2.742, ASH, 12, name="Piling")
        for i in range(-3, 4):
            b.box((P + i * 2.432, Y + s * 8.084, -0.546), (2.391, 1.141, 0.43), RAIL, 0.069, "Apron")

    def canopy(u, v):
        return (P + 6.097 * u, Y + 5.922 * v, 4.781 - 1.41 * u * v + 0.522 * (1 - v * v))

    for k in range(12):
        points = [canopy((k + j / 2) / 6 - 1, i / 12 - 1) for j in range(3) for i in range(25)]
        faces = []
        for i in range(49):
            if i % 25 == 24:
                continue
            faces.extend([(i, i + 1, i + 26, i + 25), (i + 25, i + 26, i + 1, i)])
        b.mesh(points, faces, SAIL if k % 3 else REED, "Membrane", True)
    for k in range(13):
        b.tube([canopy(k / 6 - 1, i / 12 - 1) for i in range(25)], 0.059, COPPER, "Arch", 7)
    for s in [-1, 1]:
        b.tube([canopy(u, s) for u in [-1, 1]], 0.091, PANEL, "End", 9)
        b.tube([canopy(s, i / 12 - 1) for i in range(25)], 0.091, PANEL, "Edge", 9)
        # Harp sound-box. Thick bass strings shorten towards the high corner.
        y = Y + s * 5.922
        b.wall((P, y, 0.308), (11.901, 0.416, 0.612), DRUM, 0.059, "Resonator")
        b.box((P, y, 0.613), (11.876, 0.502, 0.173), PINE, 0.023, "Bridge")
        for k in range(25):
            u = s * (k - 12) / 13
            x, _, h = canopy(u, s)
            b.disc((x, y, 0.696), 0.082, 0.174, COPPER_LIGHT, 10, name="Anchor")
            b.rod(
                (x, y, 0.711),
                (x, y, h - 0.029),
                0.028 - 0.012 * u * s,
                CHROME if k % 4 else COPPER_LIGHT,
                "String",
                8,
            )
            b.disc((x, y, h - 0.162), 0.089, 0.281, PANEL, 10, name="Peg")
            b.box((x, y, 0.235), (0.244, 0.431, 0.192), NAVY, 0.034, "Vent")
        b.barrier((P, y, 1.883), (11.949, 0.415, 3.764))
        for i in [-1, 1]:
            x = P + 3.743 * i
            v = y - s * 1.884
            for k in range(5):
                b.box((x, v + 0.137 * (k - 2), 0.487), (3.48, 0.123, 0.091), PINE, 0.015, "Seat")
            b.barrier((x, v, 0.283), (3.492, 0.733, 0.559))
            for j in [-1, 1]:
                b.box((x + 1.263 * j, v, 0.234), (0.186, 0.612, 0.463), PANEL, 0.026, "Leg")
    for k in range(-9, 10):
        u = k * 0.296
        v = 0.143 * sin(k * 0.541)
        h = 4.135 + 0.363 * cos(k * 0.53)
        b.rod((P + v, Y + u, h), (P + v, Y + u, canopy(v / 6.097, u / 5.922)[2]), 0.017, RAIL, sides=6)
        b.disc((P + v, Y + u, h), 0.103, 0.372, LIGHT, 12, name="Reed", r2=0.065)
        b.disc((P + v, Y + u, h + 0.214), 0.111, 0.092, COPPER, 12, name="Bell")
    b.box((P + 6.115, Y, 2.995), (0.145, 6.641, 0.929), PANEL, 0.033, "Panel")
    for k in [-1, 1]:
        v = k * 2.947
        b.rod((P + 6.109, Y + v, 3.337), canopy(1, v / 5.922), 0.034, REED)
        b.label_face(
            "Strings", (P + 6.115 + k * 0.079, Y, 2.995), (k, 0, 0), 6.37, 0.746, kind="Glow", color="ffeac1"
        )
    for r, c in [(2.028, COPPER), (1.932, NAVY)]:
        b.disc((P, Y, 0.009 if r > 2 else 0.021), r, 0.012, c, 56, name="Inlay")
    b.roundel("Brand", (P, Y, 0.028), (0, 0, 1), 1.896)
    b.save(poses=BASE, shadow=True)


def signals():
    b = Block("KestrelMark", "Kestrel")
    x = START + 0.564
    for s in [-1, 1]:
        y = s * (SIDE - 0.137)
        b.wall((x, y, 2.166), (0.412, 0.403, 4.361), RUBY, 0.024, "Portal")
        for h in [0.343, 2.543, 3.034, 4.245]:
            b.box((x, y, h), (0.51, 0.527, 0.139), BRASS, 0.031, "Collar")
        b.disc((x, y, 4.556), 0.209, 0.397, LIGHT, 12, name="Light")
        b.disc((x, y, 4.822), 0.342, 0.192, NAVY, 12, name="Hood", r2=0.061)
    b.box((x, 0, 3.613), (0.376, 5.175, 1.276), RAIL, 0.047, "Board")
    for s in [-1, 1]:
        b.label_face("Title", (x + s * 0.191, 0, 3.613), (s, 0, 0), 4.734, 1.166, kind="Glow", color="ffeaca")
    b.box((x + 0.308, 2.179, 1.662), (0.151, 1.158, 1.161), NAVY, 0.031, "Frame")
    b.label_face("Signs", (x + 0.387, 2.179, 1.662), (1, 0, 0), 1.103, 1.104)
    b.barrier((x + 0.266, 2.179, 1.351), (0.211, 1.159, 1.749))
    # The upper overlooks have sheltered benches and marker lights.
    for s in [-1, 1]:
        for k in range(6):
            y = s * (3.614 + k * 9.753)
            x = END - 0.293
            b.disc((x, y, OVER + 1.46), 0.063, 2.938, RAIL, 10, name="Pole")
            b.disc((x, y, OVER + 3.066), 0.132, 0.561, LIGHT, 12, name="Marker", r2=0.181)
            b.disc((x, y, OVER + 3.362), 0.236, 0.147, RUBY, 12, name="Tip", r2=0.047)
            b.barrier((x, y, OVER + 1.46), (0.214, 0.214, 3.304))
        for y in [12 * s, 32 * s, 46 * s]:
            x = KERB + 0.981
            b.box((x, y, OVER + 0.451), (0.681, 3.308, 0.134), PINE, 0.022, "Bench")
            b.barrier((x, y, OVER + 0.496), (0.74, 3.296, 1.04))
            for k in [-1, 0, 1]:
                b.box((x - 0.247, y, OVER + 0.804 + k * 0.192), (0.115, 3.309, 0.169), PINE, 0.022, "Back")
            for t in [-1, 1]:
                b.box((x, y + t * 1.216, OVER + 0.207), (0.441, 0.162, 0.398), IRON, 0.017, "Foot")
                b.box((x - 0.292, y + t * 1.216, OVER + 0.709), (0.107, 0.121, 0.793), IRON, name="Frame")
    b.save(poses=BASE)
