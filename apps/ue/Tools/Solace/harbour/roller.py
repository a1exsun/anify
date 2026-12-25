"""The Rolling Tide alley. Positions are the product of the lane layout and launch profile."""

from math import pi, sin, cos, hypot, degrees, atan2
from atelier import Block, finish, glow, metal
from breakers import INDIGO, LEMON, RUBY, AQUA, SAFFRON, BOTTLE, PALE, TEAL, GARNET, CHROME, WOOD
from tower import DOWN as Z

ORIGIN = (145.04, 64.55, Z + 0.023)


def lane():
    b = Block("Roller", "Surf")
    b.barrier((2.1, 0, 1.167), (4.207, 2.386, 2.367))
    b.box((2.117, 0, 0.385), (4.234, 2.348, 0.775), INDIGO, 0.038, "Cabinet")
    b.box((2.101, 0, 0.078), (4.242, 2.372, 0.145), BOTTLE, 0.017, "Plinth")
    b.box((1.161, 0, 0.754), (2.322, 2.146, 0.097), WOOD, name="Alley")
    b.box((0.108, 0, 0.787), (0.216, 2.296, 0.129), RUBY, 0.026, "Apron")
    # The skirting follows the lift of the kicking ramp. The ball leaves
    # the lane just before x=2.5 m with a speed of about 3.58 m/s.
    for k in range(12):
        x = 1.84 + k * 0.055
        a = 0.803 + 0.215 * (k / 12) ** 2
        h = 0.803 + 0.215 * ((k + 1) / 12) ** 2
        b.box(
            (x + 0.0275, 0, (h + a) * 0.5 - 0.039),
            (0.061, 2.136, 0.078),
            WOOD,
            name="Lip",
            rot=(0, -degrees(atan2(h - a, 0.055)), 0),
        )
    for s in (-1, 1):
        y = 1.108 * s
        b.box((2.08, y, 0.846), (4.221, 0.149, 0.368), RUBY, 0.045, "Guard")
        b.box((2.061, y, 1.036), (4.221, 0.134, 0.046), TEAL, 0.009, "Guide")
        b.box((3.165, y, 1.247), (2.009, 0.147, 0.426), INDIGO, 0.034, "Return")
        b.box((3.165, y, 1.469), (2.022, 0.149, 0.045), SAFFRON, 0.016, "Rim")
        b.box((4.147, y, 1.814), (0.186, 0.162, 1.696), RUBY, 0.031, "Jamb")
        b.box((4.039, y, 2.036), (0.057, 0.074, 1.174), TEAL, 0.014, "Strip")
        b.disc((4.147, y, 2.764), 0.129, 0.214, BOTTLE, 12, name="Shoulder")
        b.ball((4.147, y, 2.936), 0.134, SAFFRON, "Star")
    b.box((4.124, 0, 1.683), (0.177, 2.266, 1.956), INDIGO, 0.036, "Backboard")
    # Five catch troughs with receding dividers and a common foreground slot.
    for j in range(5):
        y = 0.42 * (j - 2)
        b.box((3.586, y, 0.826), (0.847, 0.416, 0.058), BOTTLE, name="Catch")
        b.box((3.631, y, 0.976), (0.692, 0.371, 0.028), "132234", name="Return slot")
        b.box((3.245, y, 1.064), (0.043, 0.41, 0.186), RUBY if j == 2 else AQUA, name="Apron")
    for j in range(6):
        b.box((3.63, 0.42 * (j - 2.5), 1.088), (0.813, 0.023, 0.401), PALE, 0.011, "Divider")
    b.label_face("pockets", (4.029, 0, 1.449), (-1, 0, 0), 2.106, 0.279, kind="Glow")
    b.box((4.022, 0, 1.951), (0.056, 2.167, 0.358), BOTTLE, name="Score")
    b.box((4.016, 0, 2.446), (0.091, 2.181, 0.598), RUBY, 0.029, "Marquee")
    b.label_face("rolling", (3.968, 0, 2.459), (-1, 0, 0), 2.088, 0.472, kind="Glow")
    # In portrait the front apron is behind the virtual sticks. Keep just one instruction on the lane.
    for s in (-1, 1):
        for j in range(3):
            b.box(
                (-0.005, s * 0.63, 0.536 + j * 0.065),
                (0.025, 0.855, 0.029),
                AQUA if j == 1 else PALE,
                0.008,
                "Coachline",
            )
    b.box((-0.018, 0, 0.437), (0.061, 0.309, 0.467), CHROME, 0.028, "Faceplate")
    b.box((-0.055, 0, 0.476), (0.029, 0.174, 0.208), BOTTLE, 0.015, "Mechanism")
    b.box((-0.071, 0, 0.513), (0.009, 0.017, 0.098), "101721", 0.003, "Token slot")
    b.box((-0.085, 0, 0.421), (0.047, 0.104, 0.033), GARNET, 0.006, "Release")
    b.label_face("play", (0.687, 0, 0.808), (0, 0, 1), 1.338, 0.209)
    for j in (-2, -1, 0, 1, 2):
        y = j * 0.42
        for s in (-1, 1):
            b.box(
                (1.438, y + s * 0.092, 0.808),
                (0.207, 0.028, 0.005),
                RUBY if j == 0 else "f2deaa",
                name="Chevron",
                rot=(0, 0, -45 * s),
            )
    b.save(poses=[ORIGIN])


def runner():
    b = Block("TideBall", "Gala")
    # Two latitude bands make the travel direction readable while the ball rolls.
    b.ball((0, 0, 0), 0.087, "fff5c1", "Ball", 20, 12)
    for j in (-1, 1):
        b.disc((0, 0, 0.026 * j), 0.086, 0.013, RUBY, 20, name="Stripe", bevel=0.003)
    b.tube(
        [(0.087 * sin(t * pi / 16), 0.087 * cos(t * pi / 16), 0) for t in range(32)],
        0.003,
        BOTTLE,
        "Joint",
        6,
        True,
    )
    b.save(dynamic=True, ambient=False)


def cursor():
    b = Block("TideMarker")
    b.shape([(0, -0.104, 0.137), (0, 0.104, 0.137), (0, 0, 0)], (0.036, 0, 0), SAFFRON, "Pointer")
    b.box((0.018, 0, 0.162), (0.042, 0.083, 0.087), SAFFRON, name="Tick")
    b.save(dynamic=True, ambient=False)


def display():
    b = Block("TideReadout", "Surf")
    b.label_face("pts0", (0, 0, 0.141), (-1, 0, 0), 0.667, 0.375, kind="Readout")
    b.save(dynamic=True, ambient=False)
