"""Skyline Records. Browsing racks, catalogue sleeves and a two-seat listening room."""

from math import sin, cos, pi
from random import Random
from atelier import Block, finish, metal, glow, CREAM
from mews import address, WALNUT, TOFFEE, BLACK, SAGE, WARM
from tower import BRASS, LAMP, STEEL, SABLE

INK = "172236"
ROSE = "e47f72"
NAVY = finish("cloth", "20344a")
PINE = finish("oak", "f1b16b")
RUST = finish("cloth", "ac3b2b")
SOFT = finish("cloth", "3d2931")
GRILLE = metal("273034")
HUES = ["9ad0db", INK, "ffbfbb", "fa7546", "0d6669", "f1dec8", "443b76", "adc35d"]


def sleeve(b, x, y, z, s, w, j):
    b.box((x, y, z), (0.022, w, w), HUES[j], name="Sleeve")
    b.label_face("lp" + str(j), (x + 0.012 * s, y, z), (s, 0, 0), w, w)


def racks():
    b = Block("RecordShop", "Racks")
    rng = Random(39)
    for side in (-1, 1):
        x = 2.251 * side
        b.box((2.42 * side, -4.062, 1.813), (0.109, 7.486, 3.53), NAVY, name="Felt")
        b.wall((x, -3.962, 0.516), (0.647, 6.764, 1.004), WALNUT, 0.023, "Library")
        for k in range(8):
            y = -1.078 - 0.824 * k
            b.box((x - 0.306 * side, y, 0.555), (0.029, 0.779, 0.809), PINE, name="Drawer")
            b.box((x - 0.351 * side, y, 0.728), (0.068, 0.197, 0.046), BRASS, 0.009, "Pull", segs=1)
            for j in range(2):
                Y = y - 0.195 + 0.39 * j
                i = (k + j + (side + 1) * 2) % 8
                for t in range(11):
                    b.box(
                        (x - 0.205 * side + t * 0.028 * side, Y, 1.145),
                        (0.026, 0.358, 0.315 + rng.random() * 0.035),
                        rng.choice(HUES),
                        name="Jacket",
                    )
                sleeve(b, x - 0.233 * side, Y, 1.169, -side, 0.36, i)
        for j in range(17):
            b.box((x, -0.665 - 0.412 * j, 1.119), (0.534, 0.023, 0.219), PINE, name="Divider")
        for k in range(3):
            z = 1.5 + 0.477 * k
            b.box((x, -3.975, z), (0.302, 6.734, 0.048), TOFFEE, 0.007, "Lip", segs=1)
            for j in range(15):
                sleeve(b, x + 0.029 * side, -0.801 - j * 0.45, z + 0.222, -side, 0.398, (j + 2 * k + side) % 8)
        b.box((x, -3.963, 2.981), (0.384, 6.953, 0.265), PINE, name="Light box")
        b.box((x - 0.123 * side, -3.963, 2.842), (0.096, 6.869, 0.025), LAMP, name="Wash")
    b.wall((0, -3.232, 0.454), (0.843, 2.915, 0.887), INK, 0.033, "Island")
    b.box((0, -3.232, 0.894), (0.923, 2.985, 0.089), PINE, 0.012, "Top")
    b.box((0, -3.232, 1.107), (0.049, 2.935, 0.378), WALNUT, name="Spine")
    for s in (-1, 1):
        for j in range(7):
            y = -2.006 - j * 0.408
            sleeve(b, s * 0.291, y, 1.145, s, 0.393, (j + 3 * s) % 8)
            for k in range(8):
                b.box(
                    (s * (0.06 + 0.028 * k), y, 1.121),
                    (0.025, 0.362, 0.367 + rng.random() * 0.054),
                    rng.choice(HUES),
                    name="Imports",
                )
        b.box((s * 0.369, -3.232, 1.001), (0.045, 2.923, 0.124), WALNUT, name="Rim")
    b.box((0, -1.758, 0.487), (0.724, 0.052, 0.477), ROSE, 0.018, "Fascia")
    b.disc((0, -1.709, 0.487), 0.202, 0.052, INK, 32, (90, 0, 0), "Vinyl")
    b.roundel("vinyl", (0, -1.679, 0.487), (0, 1, 0), 0.2)
    for p, normal, label in [(-2.107, 1, "wax"), (-6.282, 1, "booth"), (-2.107, -1, "wax"), (-6.282, -1, "booth")]:
        if normal > 0:
            b.box((0, p, 2.422), (2.701, 0.116, 0.749), WALNUT, 0.025, "Sign")
            for x in (-1.038, 1.038):
                b.rod((x, p, 2.789), (x, p, 3.719), 0.015, BLACK)
        b.label_face(label, (0, p + 0.061 * normal, 2.422), (0, normal, 0), 2.583, 0.643, kind="Glow")
    for y in (-1.962, -4.626):
        b.box((0, y, 0.022), (1.881, 1.342, 0.018), RUST, name="Rug")
    b.save(poses=[address(4)])


def player(b, x, y, z):
    b.box((x, y, z + 0.069), (0.774, 0.544, 0.134), WALNUT, 0.022, "Turntable")
    b.box((x, y, z + 0.132), (0.741, 0.511, 0.022), STEEL, 0.007, "Plate")
    X = x - 0.077
    b.disc((X, y, z + 0.168), 0.236, 0.051, BLACK, 36, name="Platter")
    b.disc((X, y, z + 0.196), 0.218, 0.012, INK, 48, name="LP")
    b.roundel("vinyl", (X, y, z + 0.203), (0, 0, 1), 0.217)
    b.disc((X, y, z + 0.217), 0.009, 0.028, BRASS, 10, name="Spindle")
    for j in range(3):
        b.disc((x + 0.198 + 0.064 * j, y + 0.184, z + 0.16), 0.024, 0.041, BLACK if j else ROSE, 14, name="Speed")
    b.disc((x + 0.291, y - 0.154, z + 0.217), 0.046, 0.164, BLACK, 16, name="Pivot")
    b.rod((x + 0.291, y - 0.232, z + 0.282), (x + 0.193, y + 0.039, z + 0.282), 0.012, STEEL, "Arm")
    b.rod((x + 0.193, y + 0.039, z + 0.282), (x + 0.082, y + 0.073, z + 0.246), 0.012, STEEL, "Arm")
    b.box((x + 0.082, y + 0.073, z + 0.229), (0.038, 0.043, 0.042), ROSE, 0.004, "Pickup")


def listening():
    b = Block("Listening", "Racks")
    b.box((0, -7.783, 1.791), (4.864, 0.188, 3.481), NAVY, name="Sound wall")
    for j in range(39):
        b.box(((j - 19) * 0.123, -7.669, 1.823), (0.063, 0.062, 3.565), TOFFEE, name="Absorber")
    b.wall((0, -7.223, 0.493), (4.29, 0.859, 0.961), WALNUT, 0.011, "Deck")
    b.box((0, -7.223, 0.983), (4.31, 0.863, 0.064), PINE, 0.012, "Surface")
    for s in [-1, 1]:
        player(b, 0.982 * s, -7.251, 1.015)
        x = s * 1.752
        b.box((x, -7.256, 1.542), (0.584, 0.558, 1.046), BLACK, 0.042, "Cabinet")
        b.box((x, -6.957, 1.542), (0.532, 0.077, 1), WALNUT, 0.015, "Baffle")
        for z, r in [(1.344, 0.216), (1.816, 0.13)]:
            b.disc((x, -6.912, z), r, 0.051, STEEL, 24, (90, 0, 0), "Basket")
            b.disc((x, -6.879, z), r * 0.89, 0.038, GRILLE, 24, (90, 0, 0), "Cone")
            b.ball((x, -6.856, z), (r * 0.46, 0.046, r * 0.46), SABLE, "Dome", 16, 8)
        x = s * 0.944
        y = -6.258
        b.disc((x, y, 0.051), 0.283, 0.076, STEEL, 24, name="Foot")
        b.disc((x, y, 0.35), 0.055, 0.584, BLACK, 12, name="Steel")
        b.disc((x, y, 0.669), 0.306, 0.13, RUST, 24, bevel=0.034, name="Seat")
        b.barrier((x, y, 0.377), (0.539, 0.539, 0.707))
        X = s * 1.018
        b.box((X, -7.585, 1.975), (1.034, 0.117, 1.037), INK, 0.014, "Frame")
        b.label_face("lp" + str(0 if s > 0 else 1), (X, -7.522, 1.975), (0, 1, 0), 0.981, 0.981)
    for j in range(3):
        z = 1.105 + j * 0.189
        b.box((0, -7.164, z), (0.692, 0.558, 0.178), BLACK, 0.018, "Amplifier")
        b.box((0, -6.882, z), (0.645, 0.026, 0.149), STEEL, name="Plate")
        for s in (-1, 1):
            b.disc((s * 0.231, -6.844, z), 0.045, 0.062, INK, 12, (90, 0, 0), "Knob")
            b.box((s * 0.08, -6.855, z), (0.131, 0.028, 0.076), glow("f5b358"), name="VU")
            b.rod(
                (s * 0.08, -6.832, z - 0.031),
                (s * 0.08 + 0.02 * j - 0.011, -6.832, z + 0.022),
                0.004,
                INK,
                "Needle",
                5,
            )
    b.lamp((0, -6.672, 2.152), 83, 3.815)
    b.save(poses=[address(4)])
