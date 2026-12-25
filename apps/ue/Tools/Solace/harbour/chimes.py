"""An open bell pavilion built around a return stair with a public upper gallery."""

from math import pi, sin, cos
from atelier import Block, finish, metal, glow
from lanterns import roof, paper, LACQUER, DARK, TWILIGHT, CELADON, RICE, FIRE
from hill import Z, HIGH, TEAK, BROWN, CAST, BRONZE, CROWN, BRASS, PALE, SLATE, flight, rail

CENTRE = (3.85, -74.95, Z + HIGH)
BASE = [CENTRE]
DECK = 0.064
UP = DECK + 4.2
EAVE = UP + 4.34
EXT = 5.892
FOOT = 3.136
TURN = -1.664
WIDTH = 1.963
FIRST = -2.994
SECOND = -0.781
LEFT = FIRST - WIDTH * 0.5
RIGHT = SECOND + WIDTH * 0.5
WING = -3.762
BELL = 2.833
PEWTER = metal("54746a")
GOLD = metal("ffb955")
GONG = metal("bf8440")
SOOT = finish("oak", "361817")
HINOKI = finish("oak", "d9914e")
SCREEN = finish("oak", "9f5128")
LIME = finish("render", "f9ddaf")


def core():
    b = Block("Belfry", "Mikan")
    b.wall((0, 0, 0.019), (EXT * 2, EXT * 2, 0.09), SLATE, 0.032, "Podium")
    for j in range(36):
        x = -EXT + (j + 0.5) * EXT * 2 / 36
        b.box((x, 0, DECK - 0.021), (EXT * 2 / 36 - 0.006, EXT * 2 - 0.027, 0.048), HINOKI, name="Floor")
    for s in (-1, 1):
        for k in range(-2, 3):
            t = 2.568 * k
            for x, y in [(s * 5.136, t)] + ([(t, s * 5.136)] if abs(k) < 2 else []):
                # The three central bays remain clear in front of the entrance.
                b.barrier((x, y, EAVE * 0.5), (0.487, 0.481, EAVE))
                b.disc((x, y, EAVE * 0.5), 0.211, EAVE, LACQUER, 12, name="Column")
                for z in (DECK, UP):
                    for h, r, d, m in (
                        (0.153, 0.342, 0.281, CROWN),
                        (0.279, 0.287, 0.064, BRONZE),
                        (0.319, 0.266, 0.056, PALE),
                        (0.534, 0.23, 0.061, GOLD),
                        (3.336, 0.244, 0.123, DARK),
                        (3.571, 0.284, 0.134, PALE),
                    ):
                        b.disc((x, y, z + h), r, d, m, 12, name="Collar")
                    for j in range(2):
                        b.box((x, y, z + 3.696 + j * 0.21), (0.825 + j * 0.556, 0.273, 0.114), DARK, name="Corbel")
                        b.box((x, y, z + 3.789 + j * 0.21), (0.273, 1.026 + j * 0.541, 0.127), TEAK, name="Corbel")
        for z in (UP, EAVE):
            for j in range(2):
                w = 2 * EXT
                b.box(
                    (s * 5.136 * j, s * 5.136 * (1 - j), z - 0.382),
                    (0.237, w, 0.284) if j else (w, 0.239, 0.282),
                    DARK,
                    name="Lintel",
                )
                b.box(
                    (s * 5.136 * j, s * 5.136 * (1 - j), z - 0.218),
                    (0.278, w, 0.071) if j else (w, 0.279, 0.071),
                    BRASS,
                    name="Fillet",
                )
        for axis in (-1, 1):
            for h in (UP, EAVE):
                paper(b, s * 5.951, axis * 5.961, h - 0.911, 0.964, RICE)
                b.rod(
                    (s * 5.961, axis * 5.961, h - 0.621),
                    (s * 5.961, axis * 5.961, h - 0.048),
                    0.023,
                    SOOT,
                    "Hanger",
                )

    def boards(a, c, u, v):
        x = (a + u) / 2
        y = (c + v) / 2
        b.wall((x, y, UP - 0.132), (u - a, v - c, 0.264), DARK, name="Beam")
        n = max(2, round((u - a) / 0.317))
        for j in range(n):
            px = a + (j + 0.5) * (u - a) / n
            b.box((px, y, UP - 0.013), ((u - a) / n - 0.006, v - c - 0.004, 0.036), HINOKI, name="Boards")

    boards(-EXT, -EXT, EXT, WING)
    boards(-EXT, FOOT, EXT, EXT)
    boards(-EXT, WING, LEFT, FOOT)
    boards(RIGHT, WING, EXT, FOOT)
    for s in (-1, 1):
        a = EXT - 0.123
        rail(b, -a, s * a, a, s * a, UP)
        rail(b, s * a, -a, s * a, a, UP)
        b.box((0, s * EXT, UP - 0.162), (EXT * 2, 0.108, 0.168), LACQUER, name="Edge")
        b.box((s * EXT, 0, UP - 0.162), (0.108, EXT * 2, 0.168), LACQUER, name="Edge")
        b.box((s * 5.322, 0, 3.021), (0.157, 2.093, 0.787), BRONZE, 0.019, "Slab")
        b.label_face("Stop2", (s * 5.416, 0, 3.021), (s, 0, 0), 2.016, 0.695, kind="Glow", color="e7ce96")
        b.rod((s * 5.309, -0.744, 3.268), (s * 5.309, -0.744, 3.91), 0.034, BRONZE, "Stay")
        b.rod((s * 5.309, 0.744, 3.268), (s * 5.309, 0.744, 3.91), 0.034, BRONZE, "Stay")
    rail(b, LEFT - 0.032, -WING, RIGHT + 0.032, -WING, UP)
    rail(b, LEFT - 0.032, -WING, LEFT - 0.032, -FOOT, UP)
    rail(b, RIGHT + 0.032, -WING, RIGHT + 0.032, -FOOT, UP)
    rail(b, LEFT - 0.032, -FOOT, SECOND - 0.962, -FOOT, UP)
    b.save(poses=BASE, shadow=True)


def lower():
    b = Block("PagodaStair", "Mikan")
    flight(b, FIRST, -FOOT, WIDTH, FOOT - TURN, 2.1, DECK, 12)
    x = (LEFT + RIGHT) * 0.5
    b.wall((x, (TURN + WING) * 0.5, DECK + 1.95), (RIGHT - LEFT, TURN - WING, 0.3), TEAK, name="Landing")
    # Closed, panelled stair box, the embroidery is visible from the entrance.
    b.barrier((x, (WING + TURN) * 0.5, DECK + 0.951), (RIGHT - LEFT, TURN - WING, 1.931))
    b.barrier((SECOND, (FOOT + TURN) * 0.5, DECK + 1.043), (WIDTH - 0.031, FOOT - TURN, 2.034))
    b.box(
        (x, (WING + TURN) * 0.5, DECK + 1.012),
        (RIGHT - LEFT - 0.051, TURN - WING, 1.998),
        SCREEN,
        name="Landing fascia",
    )
    b.box((SECOND, (FOOT + TURN) * 0.5, DECK + 1.043), (WIDTH - 0.031, FOOT - TURN, 2.034), SCREEN, name="Apron")
    for s in (-1, 1):
        x = LEFT if s < 0 else RIGHT
        b.wall((x, (FOOT + WING) * 0.5, DECK + 2.08), (0.073, FOOT - WING, 4.123), DARK, name="Screen")
        for j in range(3):
            y = WING + (j + 0.5) * (FOOT - WING) / 3
            b.box((x + s * 0.047, y, 1.977), (0.057, 2.176, 3.15), LIME, 0.021, "Panel")
            b.label_face("Scales", (x + s * 0.083, y, 1.979), (s, 0, 0), 1.876, 2.65, color="c98254")
        for y in (WING + 0.033, FOOT - 0.033):
            b.box((x, y, DECK + 2.046), (0.271, 0.206, 4.121), LACQUER, name="Post")
    b.wall(((LEFT + RIGHT) * 0.5, WING, 2.066), (RIGHT - LEFT, 0.109, 4.249), DARK, name="Back")
    b.wall((SECOND, FOOT - 0.109, DECK + 2.047), (WIDTH - 0.137, 0.182, 4.109), SCREEN, name="Front")
    b.box((SECOND, FOOT + 0.041, 1.77), (0.151 * 9, 0.152, 0.712), BRONZE, 0.023, "Frame")
    b.label_face("Stop2", (SECOND, FOOT + 0.123, 1.773), (0, 1, 0), 1.274, 0.648)
    # The inclined waist bears on each end of the intermediate landing.
    b.save(poses=BASE, shadow=True)


def upper():
    b = Block("PagodaTurn")
    flight(b, -SECOND, TURN, WIDTH, FOOT - TURN, 2.1, DECK + 2.1, 12)
    b.save(poses=[(*CENTRE, 180, 1)])


def finial():
    b = Block("LanternRoof")
    roof(b, (0, 0, EAVE), 6.517, 6.403, 2.036, tile=0.398)
    b.box((0, 0, EAVE + 2.089), (4.473, 4.454, 1.753), LACQUER, name="Drum")
    for s in (-1, 1):
        for j in (-1, 0, 1):
            for x, y in [(s * 2.262, j * 1.328), (j * 1.328, s * 2.262)]:
                b.box(
                    (x, y, EAVE + 2.329),
                    (0.133, 1.033, 0.946) if abs(x) > 2 else (1.033, 0.133, 0.946),
                    RICE,
                    name="Lantern",
                )
                for d in (-0.36, -0.18, 0, 0.18, 0.36):
                    b.box(
                        (x + (s * 0.076 if abs(x) > 2 else d), y + (d if abs(x) > 2 else s * 0.076), EAVE + 2.318),
                        (0.046, 0.045, 1.061),
                        SOOT,
                        name="Lattice",
                    )
    roof(b, (0, 0, EAVE + 3.213), 3.863, 3.76, 1.812, tile=0.337)
    b.disc((0, 0, EAVE + 6.217), 0.179, 2.651, BRASS, 12, r2=0.034)
    for j in range(6):
        b.disc((0, 0, EAVE + 5.178 + j * 0.268), 0.552 - 0.061 * j, 0.171, CELADON, 14, r2=0.267 - 0.038 * j)
    b.ball((0, 0, EAVE + 7.071), 0.258, PALE, "Pearl")
    b.save(poses=BASE, shadow=True)


def casting():
    """A hollow, shouldered harbour bell, sixteen bosses per row and two wave friezes."""
    b = Block("BellFrame")
    x, y, lip = BELL, -0.977, 5.54
    for s in (-1, 1):
        u = x + s * 1.156
        for v in [y, 2.357]:
            b.wall((u, v, (7.958 + UP) * 0.5), (0.264, 0.283, 7.958 - UP), SOOT, 0.015, "Pier")
            b.box((u, v, UP + 0.131), (0.412, 0.392, 0.262), CAST, 0.024, "Socket")
            for z in (UP + 0.318, 7.183, 7.666):
                b.box((u, v, z), (0.301, 0.306, 0.074), GOLD, 0.006, "Band")
            b.rod((u, v, 7.156), (u - s * 0.757, v, 7.967), 0.098, TEAK, "Brace", 8)
        b.box((u, 0.69, 7.975), (0.246, 4.977, 0.273), SCREEN, 0.014, "Tie")
        for v in [y, 2.357]:
            b.rod((u, v, 7.187), (u, v + (0.663 if v < 0 else -0.663), 7.914), 0.083, TEAK, "Brace", 8)
    for v in [y, 0.472, 1.568, 2.357]:
        b.box((x, v, 8.071), (3.117, 0.307, 0.308), DARK, 0.018, "Lintel")
        for s in (-1, 1):
            b.box((x + s * 1.551, v, 8.071), (0.056, 0.318, 0.322), PALE, 0.008, "End")
        if v in (0.472, 1.568):
            b.disc((x, v, 7.882), 0.065, 0.201, BRASS, 12)
    b.tube(
        [(x + 0.168 * cos(i * pi / 10), y, 7.543 + 0.322 * sin(i * pi / 10)) for i in range(20)],
        0.059,
        GOLD,
        "Hanger",
        10,
        True,
    )
    b.disc((x, y, 7.915), 0.054, 0.686, BRONZE, 16, (90, 0, 0))
    b.disc((x, y, 7.804), 0.172, 0.248, BRASS)
    b.spin(
        (x, y, lip),
        [
            (0, 1.579),
            (0.352, 1.548),
            (0.419, 1.509),
            (0.46, 1.38),
            (0.492, 1.02),
            (0.541, 0.515),
            (0.619, 0.212),
            (0.691, 0.071),
            (0.71, 0.024),
            (0.738, 0),
            (0.777, 0.026),
            (0.776, 0.094),
            (0.734, 0.124),
            (0.671, 0.309),
            (0.638, 0.64),
            (0.593, 1.127),
            (0.567, 1.415),
            (0.535, 1.567),
            (0.456, 1.658),
            (0.261, 1.72),
            (0.114, 1.729),
            (0, 1.733),
        ],
        PEWTER,
        "Patina",
        48,
    )
    for h, r, d, m in [
        (0.075, 0.783, 0.028, GOLD),
        (0.308, 0.679, 0.024, GONG),
        (0.345, 0.678, 0.02, GOLD),
        (0.722, 0.644, 0.014, GOLD),
        (0.77, 0.636, 0.034, BRASS),
        (1.203, 0.601, 0.048, GONG),
        (1.271, 0.596, 0.017, GOLD),
        (1.522, 0.563, 0.063, GONG),
        (1.596, 0.531, 0.019, GOLD),
        (1.711, 0.342, 0.061, CAST),
        (1.747, 0.231, 0.09, GOLD),
    ]:
        b.disc((x, y, lip + h), r, d, m, 48, name="Keeper")
    for j in range(2):
        pts = []
        for i in range(129):
            a = pi * i / 64
            h = 0.535 + 0.081 * sin(8 * a) + j * 0.053
            r = 0.701 - 0.1 * h
            pts.append((x + r * cos(a), y + r * sin(a), lip + h))
        b.tube(pts, 0.012, GOLD, "Wave", 6)
    for k in range(16):
        a = k * pi / 8
        for j in range(3):
            h = 0.871 + j * 0.119
            r = 0.695 - 0.09 * h
            b.ball((x + r * cos(a), y + r * sin(a), lip + h), 0.053, GONG, "Boss", 10, 6)
        b.ball((x + 0.566 * cos(a), y + 0.566 * sin(a), lip + 1.404), 0.031, GOLD, "Pearl", 8, 6)
    # Reserve the whole moving envelope at head height. Leave passage on all sides.
    b.barrier((x, y, UP + 1.489), (1.477, 1.551, 2.976))
    b.barrier((x, 1.222, UP + 1.075), (0.361, 2.731, 2.15))
    b.save(poses=BASE, shadow=True)


def striker():
    """Two cords pivot in parallel. The wooden cylinder stays horizontal."""
    b = Block("Cedar")
    b.disc((0, 0, 0), 0.135, 1.571, HINOKI, 24, (90, 0, 0), "Cedar", 0.009)
    for s in (-1, 1):
        for y, r, h, m in [
            (0.728, 0.139, 0.038, BRASS),
            (0.785, 0.116, 0.01, BROWN),
            (0.682, 0.14, 0.021, GOLD),
            (0.548, 0.153, 0.126, CAST),
            (0.439, 0.143, 0.017, GONG),
        ]:
            b.disc((0, s * y, 0), r, h, m, 24, (90, 0, 0), "Ring")
        for i in range(-3, 4):
            b.disc((0, s * 0.548 + i * 0.019, 0), 0.157, 0.012, TEAK, 20, (90, 0, 0), "Binding")
    b.save(dynamic=True)
    b = Block("Braids")
    for v in [-0.548, 0.548]:
        b.rod((0, v, -0.017), (0, v, -1.893), 0.019, GOLD, "Cord", 10)
        for z in (-0.064, -1.739):
            b.disc((0, v, z), 0.039, 0.113, BRONZE, 10)
    b.save(dynamic=True)
