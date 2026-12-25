"""Open-air wash stand at the beach end of Tideline. Two water heads and a low foot tap."""

from math import sin, cos, pi
from atelier import Block, finish, metal
from tideline import FIR, PINE, OCHRE, MICA, FOAM
from cove import NAVY, TURQUOISE, CHALK
from tower import DOWN as Z, BRASS, STEEL
from street import fill

BASE = (85.828, 54.411, Z)
RUBBER = metal("263141")


def stand():
    b = Block("WashStand")
    b.barrier((0, 0, -0.119), (2.826, 2.69, 0.276))
    # Water collection falls between slats into a trough.
    b.box((0, 0, -0.058), (2.858, 2.699, 0.108), MICA, 0.032, "Tray")
    for i in range(23):
        x = (i - 11) * 0.122
        b.box((x, 0, -0.006), (0.111, 2.642, 0.048), OCHRE, 0.004, "Slat", segs=1)
        for s in (-1, 1):
            b.disc((x, s * 1.22, 0.019), 0.011, 0.004, STEEL, 6, name="Nail")
    for y in (-1.339, 1.339):
        b.box((0, y, -0.017), (2.853, 0.039, 0.074), NAVY, name="Edge")
    b.wall((0, -0.238, 1.254), (0.287, 1.702, 2.431), FIR, 0.044, "Shower post")
    for y in (-1.118, 0.628):
        b.box((0, y, 1.217), (0.33, 0.094, 2.421), PINE, 0.032, "Stile")
    for i in range(12):
        b.box((0, -0.969 + 0.133 * i, 1.232), (0.312, 0.111, 2.372), OCHRE, 0.012, "Backing", segs=1)
    b.box((0, -0.237, 2.481), (0.428, 1.918, 0.084), TURQUOISE, 0.025, "Cap")
    for s in (-1, 1):
        y = -0.334
        for z in (0.83, 1.795, 2.028):
            b.disc((s * 0.184, y, z), 0.079, 0.061, STEEL, 12, (0, 90, 0), "Flange")
            b.rod((s * 0.192, y, z), (s * 0.275, y, z), 0.026, BRASS, "Bracket", 8)
        path = [(0.276 * s, y, 0.831), (0.276 * s, y, 2.216)]
        for j in range(1, 8):
            a = j * pi / 14
            path.append((s * (0.449 - 0.173 * cos(a)), y, 2.216 + 0.173 * sin(a)))
        path.append((s * 0.809, y, 2.389))
        for j in range(1, 8):
            a = j * pi / 14
            path.append((s * (0.809 + 0.072 * sin(a)), y, 2.317 + 0.072 * cos(a)))
        path.append((s * 0.881, y, 2.245))
        b.tube(path, 0.026, STEEL, "Pipe", 9)
        for z, r, w, c in [
            (2.264, 0.042, 0.058, BRASS),
            (2.214, 0.191, 0.058, STEEL),
            (2.178, 0.168, 0.023, RUBBER),
        ]:
            b.disc((s * 0.881, y, z), r, w, c, 24, name="Rose")
        for n in (1, 6, 12, 18):
            for j in range(n):
                a = j * 2 * pi / n
                b.disc(
                    (s * 0.881 + n * 0.0078 * cos(a), y + n * 0.0078 * sin(a), 2.164),
                    0.009,
                    0.01,
                    FOAM,
                    5,
                    name="Nozzle",
                )
        b.disc((0.277 * s, y, 1.074), 0.087, 0.141, STEEL, 14, (0, 90, 0), "Mixer")
        b.disc((0.372 * s, y, 1.074), 0.052, 0.079, NAVY, 14, (0, 90, 0), "Button")
        b.disc((0.417 * s, y, 1.074), 0.043, 0.017, TURQUOISE, 14, (0, 90, 0), "Dot")
        b.rod((0.155 * s, 0.451, 1.636), (0.288 * s, 0.451, 1.636), 0.021, BRASS, "Hook")
        b.ball((0.29 * s, 0.451, 1.654), 0.042, BRASS, "Hook")
    b.disc((0, 0.702, 0.467), 0.086, 0.065, STEEL, 12, (90, 0, 0), "Plate")
    b.rod((0, 0.702, 0.467), (0, 0.891, 0.467), 0.043, BRASS, "Faucet")
    b.rod((0, 0.89, 0.482), (0, 0.89, 0.383), 0.033, BRASS, "Spout")
    b.disc((0, 0.785, 0.534), 0.031, 0.112, STEEL, 10, name="Valve")
    b.disc((0, 0.785, 0.605), 0.071, 0.039, NAVY, 8, name="Knob")
    b.save(poses=[BASE])
