"""Fibre-lit twin drum cabinets, maple sticks and coin machines."""

from math import cos, sin, pi
from atelier import Block, metal, glow, finish
from breakers import (
    HALL,
    WINE,
    WOOD,
    PALE,
    CREAM,
    INDIGO,
    LEMON,
    RUBY,
    GARNET,
    AQUA,
    SAFFRON,
    BRASS,
    BOTTLE,
    CHROME,
    TEAL,
)
from cranes import local, BLACK
from tower import DOWN as Z
import lib


def drum(b, y, col):
    b.box((-0.492, y, 0.322), (0.612, 0.697, 0.645), INDIGO, 0.058, "Pedestal")
    for s in (-1, 1):
        b.box((-0.492, y + 0.299 * s, 0.606), (0.409, 0.092, 0.559), WOOD, 0.029, "Cradle")
    import bpy

    start = set(bpy.context.scene.objects)
    b.disc((0, 0, 0), 0.341, 0.586, col, 28, name="Drum", bevel=0.018)
    for s in (-1, 1):
        b.disc((0, 0, 0.261 * s), 0.358, 0.073, PALE, 32, name="Hoop", bevel=0.015)
        b.disc((0, 0, 0.304 * s), 0.309, 0.026, finish("cloth", "f7e6bf"), 32, name="Head", bevel=0.006)
        for j in range(16):
            a = j * pi / 8
            b.ball((0.337 * cos(a), 0.337 * sin(a), 0.296 * s), 0.014, INDIGO, "Tack", 6, 4)
    for i in range(14):

        def pin(j, s):
            a = (i + j) * pi / 7
            return 0.347 * cos(a), 0.347 * sin(a), 0.237 * s

        for step in (-0.5, 0.5):
            b.rod(pin(0, -1), pin(step, 1), 0.009, PALE, "Tension", 6)
    lib.move([ob for ob in bpy.context.scene.objects if ob not in start], (-0.54, y, 1.041), rot=(0, -39, 0))
    # Carved pair ready in a trough on the outer edge.
    for s in (-1, 1):
        v = y + s * 0.428
        b.disc((-0.644, v, 0.595), 0.065, 0.339, BOTTLE, 14, name="Quiver")
        b.disc((-0.644, v, 0.77), 0.071, 0.034, BRASS, 14, name="Lip")
        b.rod((-0.638, v, 0.69), (-0.774, v, 1.172), 0.019, WOOD, "Stick")
        b.rod((-0.647, v, 0.741), (-0.689, v, 0.887), 0.023, INDIGO, "Grip")
        b.ball((-0.779, v, 1.192), (0.027, 0.029, 0.048), PALE, "Bead", 8, 6)


def rhythm():
    b = Block("Drums", "Gala")
    b.barrier((-0.141, 0, 1.233), (1.876, 2.413, 2.588))
    b.box((0.327, 0, 0.481), (0.813, 2.289, 0.936), RUBY, 0.066, "Console")
    b.box((0.447, 0, 1.478), (0.557, 2.451, 1.526), INDIGO, 0.069, "Cabinet")
    b.box((0.172, 0, 1.653), (0.194, 1.536, 1.038), BLACK, 0.043, "Bezel")
    # Side bezels; the game is a static printed motif.
    for s in (-1, 1):
        y = 0.989 * s
        b.box((0.114, y, 1.423), (0.237, 0.381, 1.425), RUBY, 0.039, "Speaker")
        for j in range(3):
            z = 1.051 + j * 0.431
            for x, r, tint in [
                (-0.033, 0.174, CHROME),
                (-0.069, 0.149, INDIGO),
                (-0.102, 0.094, BOTTLE),
                (-0.132, 0.047, SAFFRON),
            ]:
                b.disc((x, y, z), r, 0.041, tint, 18, (0, 90, 0), "Cone")
        for j in range(3):
            b.box(
                (0.282, y + s * (0.139 + j * 0.047), 1.736),
                (0.296, 0.029, 0.962),
                TEAL if j % 2 else SAFFRON,
                name="Rib",
            )
        drum(b, s * 0.509, RUBY if s > 0 else AQUA)
    b.box((0.443, 0, 2.41), (0.601, 1.538, 0.661), RUBY, 0.12, "Crown")
    b.label_face("drum", (0.138, 0, 2.406), (-1, 0, 0), 1.229, 0.584, kind="Glow")
    for s in (-1, 1):
        b.disc((0.361, s * 0.925, 2.298), 0.294, 0.519, INDIGO, 24, (0, 90, 0), "Seal")
        b.roundel("sail", (0.097, s * 0.925, 2.298), (-1, 0, 0), 0.267)
    sites = [local((7.702, -13.902, 0)), local((7.702, -10.285, 0))]
    b.save(poses=sites)


def mask():
    sites = [local((7.702, -13.902, 0)), local((7.702, -10.285, 0))]
    p = Block("DrumScreen", "Surf")
    p.label_face("beat", (0.071, 0, 1.653), (-1, 0, 0), 1.409, 0.934, kind="Glow")
    p.save(poses=sites)


def change():
    b = Block("Change", "Gala")
    b.barrier((0, 0, 1.072), (0.784, 1.084, 2.181))
    b.box((0, 0, 0.063), (0.826, 1.064, 0.125), BLACK, 0.023, "Plinth")
    b.box((0, 0, 1.094), (0.736, 1.018, 2.021), RUBY, 0.051, "Case")
    b.box((-0.347, 0, 1.02), (0.146, 0.902, 1.689), INDIGO, 0.031, "Recess")
    b.box((-0.369, 0, 1.935), (0.137, 1.037, 0.319), BOTTLE, 0.019, "Lightbox")
    b.label_face("token", (-0.439, 0, 1.934), (-1, 0, 0), 0.959, 0.224, kind="Glow")
    b.disc((-0.432, 0, 1.492), 0.219, 0.056, BRASS, 22, (0, 90, 0), "Coin")
    b.roundel("coin", (-0.463, 0, 1.492), (-1, 0, 0), 0.201)
    for y in (-0.34, 0.34):
        b.box((-0.439, y, 1.511), (0.059, 0.074, 0.399), GARNET, 0.018, "Bar")
    b.box((-0.453, 0, 1.061), (0.081, 0.711, 0.276), CHROME, 0.019, "Reader")
    b.box((-0.514, -0.129, 1.081), (0.065, 0.312, 0.145), BLACK, 0.013, "Slot")
    b.box((-0.549, -0.129, 1.081), (0.014, 0.263, 0.027), TEAL, name="Ready")
    for i in range(2):
        b.disc((-0.499, 0.136 + 0.124 * i, 1.064), 0.041, 0.061, [GARNET, SAFFRON][i], 12, (0, 90, 0), "Key")
    b.box((-0.477, 0, 0.595), (0.149, 0.663, 0.367), BLACK, 0.036, "Chute")
    b.box((-0.549, 0, 0.403), (0.231, 0.686, 0.068), CHROME, 0.016, "Tray")
    for i in range(4):
        y = (i - 1.5) * 0.127
        b.disc((-0.607, y, 0.444), 0.054, 0.015, BRASS, 16, name="Token")
        b.roundel("coin", (-0.607, y, 0.453), (0, 0, 1), 0.051, sides=14)
    b.save(poses=[local((6.701, y, 0)) for y in (-0.714, 0.714)])


def roof_sign():
    b = Block("SurfLookout", "Surf")
    b.box((0, 0, 0), (0.098, 1.184, 0.839), BRASS, 0.034, "Sign")
    b.label_face("roof", (-0.051, 0, 0), (-1, 0, 0), 1.13, 0.797)
    for s in (-1, 1):
        b.rod((0, s * 0.364, 0.416), (0, s * 0.364, 1.344), 0.017, BOTTLE, "Hanger")
    b.save(poses=[(148.416, 47.287, Z + 3.371, 90, 1)])
