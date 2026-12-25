"""Sunset local. Yellow paired motor cars, on the gauge in viaduct.py."""

from math import pi, cos, sin
from atelier import Block, finish, metal, glow
from viaduct import RAIL, TRACK, X, Y, Z, IRON, LIME, GREEN, SAND, BAND, CORN
from tower import BRASS, STEEL, PEARL, LAMP

TYRE = metal("353944")
TREAD = metal("827671")
BRAKE = metal("626977")
LICORICE = metal("24383c")
TEA = metal("206361")
TURQUOISE = metal("3c9292")
MARIGOLD = "ffb328"
CREAM = "fff5d1"
TANGERINE = "ed642a"


def bogie(b, y):
    b.box((0, y, 0.641), (2.01, 2.209, 0.345), TYRE, 0.09, "Bogie")
    for side in [-1, 1]:
        b.box((1.051 * side, y, 0.524), (0.103, 2.04, 0.217), BRAKE, 0.03, "Suspension frame")
        for shift in [-0.776, 0.776]:
            pivot = y + shift
            for x, r, d, skin in [
                (0.711, 0.389, 0.138, TREAD),
                (0.779, 0.326, 0.035, TYRE),
                (0.975, 0.137, 0.425, TREAD),
                (1.139, 0.114, 0.119, BRAKE),
                (1.216, 0.064, 0.046, STEEL),
            ]:
                b.disc((side * x, pivot, 0.389), r, d, skin, 16 if r > 0.2 else 8, (0, 90, 0), "Wheel and axle")
        for z in (0.327, 0.402, 0.477):
            b.disc((side * 1.119, y, z), 0.165, 0.062, LICORICE, 10, name="Spring")


def cabin(b, s):
    y = s * 6.592
    b.box((0, y, 1.98), (2.718, 12.69, 2.67), MARIGOLD, 0.287, "Enamel body", segs=4)
    b.box((0, y, 3.219), (2.715, 12.73, 0.651), CREAM, 0.299, "Roof shell", segs=4)
    b.box((0, y, 0.791), (2.669, 12.7, 0.471), TEA, 0.169, "Lower valance")
    b.box((0, y, 0.578), (2.342, 11.96, 0.349), LICORICE, 0.133, "Floor beam")
    b.box((0, y, 2.194), (2.733, 12.704, 1.275), TEA, 0.232, "Window band", segs=4)
    for direction in (-1, 1):
        bogie(b, y + direction * 4.05)
        b.box((direction * 1.141, y, 0.401), (0.224, 4.104, 0.54), BRAKE, 0.064, "Battery boxes")
        for j in range(-4, 5):
            b.box((direction * 1.257, y + j * 0.298, 0.42), (0.034, 0.08, 0.272), TYRE, name="Vent")
        n = (direction, 0, 0)
        for z, h, skin in [
            (1.044, 0.052, CREAM),
            (1.484, 0.052, TANGERINE),
            (2.899, 0.084, TANGERINE),
            (3.016, 0.046, TEA),
        ]:
            b.box((direction * 1.361, y, z), (0.014, 12.18, h), skin, name="Belt line")
        for j, offset in enumerate([-4.996, -1.083, 1.083, 4.996]):
            b.label_face("railGlass" + str(j), (1.371 * direction, y + offset, 2.189), n, 2.11, 1.075)
        for k in [-1, 1]:
            centre = y + k * 3.021
            b.box((direction * 1.369, centre, 1.875), (0.056, 1.799, 1.998), LICORICE, 0.025, "Pocket door")
            for a in (-1, 1):
                leaf = centre + a * 0.42
                b.box((direction * 1.402, leaf, 1.881), (0.02, 0.814, 1.888), TANGERINE, name="Door")
                b.box((direction * 1.418, leaf, 2.241), (0.043, 0.676, 0.958), LICORICE, 0.018, "Seal")
                b.box((direction * 1.442, leaf, 2.241), (0.016, 0.584, 0.866), "457484", name="Tint")
                b.rod(
                    (direction * 1.468, leaf - a * 0.344, 1.45),
                    (direction * 1.468, leaf - a * 0.344, 1.794),
                    0.023,
                    STEEL,
                    "Grab",
                )
            b.box((direction * 1.417, centre, 0.9), (0.15, 1.694, 0.06), STEEL, name="Step")
            b.label_face("service", (direction * 1.373, y + 4.85 * k, 1.272), n, 0.704, 0.346)
        b.label_face("line", (direction * 1.375, y, 1.272), n, 1.557, 0.396, kind="Glow")
    # Rounded cab with a pair of recessed windshields and separate running lights.
    front = y + 6.35 * s
    for q in (-1, 1):
        b.box((q * 0.518, front + s * 0.024, 2.205), (0.989, 0.059, 1.054), LICORICE, 0.029, "Cab window")
        b.box((q * 0.518, front + s * 0.059, 2.205), (0.883, 0.025, 0.941), "235164", name="Screen")
        b.rod((q * 0.571, front + 0.096 * s, 1.715), (q * 0.834, front + 0.096 * s, 2.326), 0.023, TYRE, "Wiper")
        for r, d, skin in ((0.185, 0.06, LICORICE), (0.127, 0.091, LAMP if s > 0 else glow("de3221"))):
            b.disc((q * 0.948, front + s * d * 0.44, 1.249), r, d, skin, 16, (90, 0, 0), "Marker")
    b.label_face("service", (0, front + 0.012 * s, 1.236), (0, s, 0), 1.11, 0.534)
    b.label_face("line", (0, front + 0.022 * s, 2.975), (0, s, 0), 1.163, 0.296, kind="Glow")
    b.box((0, front, 0.535), (0.476, 0.403, 0.315), TYRE, 0.079, "Coupling")
    for u in (-3.914, 2.4):
        b.box((0, y + s * u, 3.607), (1.443, 2.194, 0.224), STEEL, 0.096, "Ventilation")
        for v in (-0.51, 0.51):
            b.disc((0, y + s * u + v, 3.724), 0.402, 0.045, BRAKE, 20, name="Fan")
            for x in range(-2, 3):
                b.box((x * 0.119, y + s * u + v, 3.75), (0.057, 0.642, 0.018), TREAD, name="Grating")


def train():
    b = Block("SunsetCoach", "Express")
    for s in [-1, 1]:
        cabin(b, s)
    b.box((0, 0, 1.977), (2.26, 0.815, 2.032), LICORICE, 0.143, "Vestibule")
    for i in range(-2, 3):
        b.box((0, i * 0.124, 1.976), (2.397, 0.071, 2.147), TYRE, name="Rubber bellows")
    for q in (-1, 1):
        y = q * 6.48
        for x in (-0.506, 0.506):
            for h in (3.58, 3.661):
                b.disc((x, y, h), 0.135, 0.069, STEEL, 10, name="Insulator")
            b.rod((x, y, 3.692), (x, y - q * 1.126, 4.059), 0.056, BRAKE, "Collector")
            b.rod((x, y - q * 1.126, 4.059), (x, y, 4.401), 0.04, TYRE, "Pickup")
        b.box((0, y, 4.426), (1.722, 0.098, 0.05), TYRE, name="Carbon shoe")
        b.rod((-0.525, y - 1.126 * q, 4.059), (0.525, y - 1.126 * q, 4.059), 0.048, TREAD, "Hinge")
    b.save(poses=[(X - TRACK, Y, Z + RAIL), (X + TRACK, Y + 83, Z + RAIL, 180, 1)])


def shed():
    # Covered track beyond the explorable area. The entire train clears the portals before wrapping.
    b = Block("Cutting", "Rail")
    b.box((0, 27, 14.487), (10.52, 55, 0.704), LIME, 0.095, "Viaduct deck")
    b.box((0, 53, 10.94), (9.76, 0.441, 6.83), LICORICE, name="End")
    b.box((0, 17.75, 10.97), (9.35, 0.285, 6.494), "151e28", name="Bend")
    for s in [-1, 1]:
        b.box((s * 4.724, 27, 10.91), (0.814, 54, 6.66), LIME, name="Gallery")
        b.box((s * 4.305, 27, 11.029), (0.051, 54, 6.211), "394054", name="Shadow")
        b.box((s * 4.687, 0, 10.87), (1.135, 1.299, 7.083), BAND, 0.074, "Quoin")
        for z in (8.296, 12.125, 14.208):
            b.box((s * 4.697, 0, z), (1.309, 1.419, 0.441), SAND, 0.035, "Block")
        b.rod((s * 4.687, -0.667, 12.964), (s * 4.687, -0.776, 12.964), 0.272, GREEN, "Stop", 16)
        b.rod((s * 4.687, -0.765, 12.964), (s * 4.687, -0.821, 12.964), 0.144, LAMP, "Roundel", 16)
        for j in range(8):
            b.box((s * 5.144, 3.07 + j * 6.8, 11.091), (0.282, 0.665, 6.73), BAND, name="Pier")
        # A glazed gallery faces the sea. Opaque panes conceal the turning track.
        for z, height, overhang, colour in [
            (8.36, 0.41, 5.174, BAND),
            (8.913, 0.196, 5.26, SAND),
            (12.912, 0.189, 5.29, SAND),
            (13.272, 0.576, 5.17, GREEN),
            (14.371, 0.398, 5.316, SAND),
            (14.764, 0.167, 5.369, IRON),
        ]:
            b.box((s * overhang, 27, z), (0.507, 54.0, height), colour, name="Cornice")
        for j in range(8):
            y = 2.763 + 6.8 * j
            b.disc((5.412 * s, y + 0.31, 13.269), 0.196, 0.078, BRASS, 10, (0, 90, 0), "Medal")
            for k in (-1, 0, 1):
                t = y + 1.893 * k
                b.box((s * 5.134, t, 10.961), (0.084, 1.693, 3.664), IRON, name="Casing")
                b.label_face("vault", (s * 5.182, t, 10.961), (s, 0, 0), 1.518, 3.404, color="799cbe")
                b.box((s * 5.247, t, 10.968), (0.131, 0.078, 3.561), SAND, name="Mullion")
                b.box((s * 5.227, t, 11.612), (0.135, 1.773, 0.094), CORN, name="Transom")
        for j in range(5):
            b.box((s * 4.201, 3.11 + j * 3.16, 11.325), (0.172, 0.546, 0.233), glow("e8a574"), name="Guide light")
    b.box((0, -0.42, 14.699), (11.149, 1.351, 0.676), SAND, 0.061, "Crown")
    b.box((0, -0.83, 14.057), (8.628, 0.379, 0.489), IRON, name="Lintel")
    b.save(poses=[(X, Y + 86, Z), (X, Y - 86, Z, 180, 1)])
