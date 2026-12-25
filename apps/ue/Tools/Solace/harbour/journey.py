"""Public notices and route arrows on the blind returns of the residential podium."""

from math import cos, sin, pi
from atelier import Block, finish, metal
from tower import DOWN as Z, LAMP, PEARL, JADE, STEEL, BRASS
from glasswalk import PLINTH, SEAL, BISQUE, CORNICE, IRON, PARCHMENT
from lyre import OAK, BASE
from street import NORTH, SOUTH

BRICK = finish("tile", "944131")
DARK = finish("oak", "284444")
WHITE = "fff3cf"


def frieze():
    b = Block("Journey", "Journey")
    y = 15.32
    size = 3.365
    for j in range(8):
        x = 9.18 + (j - 3.5) * size
        b.wall((x, y + 0.147, 3.203), (size - 0.002, 0.284, 6.399), JADE, name="Wall")
        for z, h, d, t in (
            (0.323, 0.648, 0.212, PLINTH),
            (0.611, 0.076, 0.301, CORNICE),
            (3.873, 0.186, 0.332, BISQUE),
            (4.035, 0.081, 0.428, BRASS),
            (5.932, 0.156, 0.461, BRASS),
            (6.182, 0.346, 0.622, BISQUE),
        ):
            b.box((x, y + 0.253, z), (size, d, h), t, name="Course")
        b.box((x, y + 0.307, 2.168), (2.492, 0.193, 3.014), SEAL, 0.049, "Case")
        b.box((x, y + 0.422, 2.168), (1.952, 0.061, 2.873), BRASS, 0.017, "Frame")
        b.label_face("Print" + str(j), (x, y + 0.457, 2.179), (0, 1, 0), 1.811, 2.716)
        for s in (-1, 1):
            b.box((x + 1.117 * s, y + 0.412, 2.156), (0.032, 0.029, 2.777), BRASS, name="Pin")
            b.rod((x + 1.415 * s, y + 0.368, 3.383), (x + 1.415 * s, y + 1.833, 4.25), 0.071, DARK, "Stay", 8)
        b.box((x, y + 1.198, 4.37), (size, 2.327, 0.219), DARK, name="Eave")
        b.box((x, y + 2.385, 4.366), (size, 0.144, 0.354), BRASS, name="Fascia")
        b.disc((x, y + 1.289, 4.184), 0.416, 0.174, SEAL, 16, name="Ceiling")
        b.disc((x, y + 1.289, 4.089), 0.331, 0.044, LAMP, 16, name="Light")
        b.box((x, y + 0.371, 5.191), (2.568, 0.139, 0.985), DARK, 0.039, "Air brick")
        for k in range(5):
            b.box((x, y + 0.478, 4.819 + k * 0.176), (2.421, 0.108, 0.111), PLINTH, name="Vent", rot=(28, 0, 0))
    for j in range(9):
        x = 9.18 + (j - 4) * size
        b.wall((x, y + 0.316, 3.168), (0.307, 0.506, 6.361), PEARL, 0.013, "Pier")
        b.box((x, y + 0.387, 0.441), (0.517, 0.607, 0.886), PLINTH, 0.017, "Plinth")
        for h in (0.856, 3.875, 5.981):
            b.box((x, y + 0.367, h), (0.416, 0.554, 0.157), BRASS, 0.014, "Ring")
    b.save(poses=[(0, 0, BASE)], shadow=True)


def escarpment():
    b = Block("BlueCorner", "Journey")
    # Arrow orientation follows the observer. Looking at the north elevation, west lies to the right.
    for side, y in [(-1, -19.23), (1, 18.77)]:
        for x, w in ((23.196, 0.328), (25.984, 0.261), (28.713, 0.353)):
            b.wall((x, y + side * 0.117, 2.088), (w, 0.349, 4.226), BISQUE, 0.022, "Quoin")
            for z, h, m in [(0.39, 0.78, PLINTH), (0.811, 0.123, BRASS), (3.863, 0.417, JADE)]:
                b.box((x, y + side * 0.146, z), (w + 0.14, 0.428, h), m, 0.014, "Socket")
        for z, h, d, m in (
            (0.261, 0.523, 0.271, JADE),
            (0.591, 0.163, 0.308, BRASS),
            (3.496, 0.123, 0.341, SEAL),
            (4.13, 0.223, 0.416, JADE),
        ):
            b.box((25.958, y + side * 0.13, z), (5.847, d, h), m, name="Cornice")
        for i, x in enumerate((24.628, 27.341)):
            b.box((x, y + side * 0.127, 2.043), (1.967, 0.201, 2.63), SEAL, 0.028, "Frame")
            b.label_face(
                "Print" + str(((0, 4) if side < 0 else (2, 3))[i]),
                (x, y + side * 0.237, 2.046),
                (0, side, 0),
                1.673,
                2.51,
            )
            for q in (-1, 1):
                b.box((x + 0.912 * q, y + side * 0.241, 2.039), (0.031, 0.023, 2.58), BRASS, name="Line")
        b.box((25.946, y + side * 0.151, 3.811), (4.27, 0.231, 0.527), SEAL, 0.052, "Sign")
        b.label_face("Street" + str(int(side < 0)), (25.944, y + side * 0.281, 3.811), (0, side, 0), 3.934, 0.491)
        # A small projecting pair of arrows hung at the café / bakery service corner.
        b.wall((22.731, y + 0.314 * side, 1.909), (0.178, 0.197, 3.867), SEAL, 0.028, "Wayfinding")
        for j in range(2):
            z = 2.591 - 0.746 * j
            x = 21.847
            b.box((x, y + 0.314 * side, z), (1.848, 0.206, 0.743), SEAL, 0.038, "Enamel")
            b.label_face(
                "Way" + str(j) + str(int((side < 0) ^ bool(j))),
                (x, y + 0.426 * side, z),
                (0, side, 0),
                1.766,
                0.662,
            )
            b.label_face(
                "Way" + str(j) + str(int((side > 0) ^ bool(j))),
                (x, y + 0.204 * side, z),
                (0, -side, 0),
                1.766,
                0.662,
            )
    x = -4.345
    for j in range(2):
        y = -14.688 + j * 2.817
        b.box((x - 0.093, y, 2.483), (0.17, 2.706, 4.948), JADE, 0.022, "Frieze")
        b.box((x - 0.188, y, 2.236), (0.117, 2.431, 3.685), BRASS, 0.021, "Aperture")
        b.label_face("Print" + str((4, 0)[j]), (x - 0.257, y, 2.236), (-1, 0, 0), 2.322, 3.482)
    b.barrier((x - 0.109, -13.281, 2.478), (0.233, 5.425, 4.961))
    b.box((x - 0.14, -13.282, 4.573), (0.27, 5.877, 0.648), SEAL, name="Sign")
    b.label_face("Street1", (x - 0.281, -13.282, 4.577), (-1, 0, 0), 4.106, 0.513)
    b.save(poses=[(0, 0, BASE)])
