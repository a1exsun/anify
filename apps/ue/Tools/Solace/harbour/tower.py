"""Cape Street 08. Express lift and the daylight staircase. All lengths in metres."""

from math import atan, degrees, pi, cos, sin
from atelier import Block, finish, metal, glow, TEAL, CREAM, GOLD, INK, OAK, BRONZE, WINE, WHITE
from mathutils import Vector

DOWN = -35.64
PAPER = finish("render", "f6edda")
OCHRE = finish("oak", "ba774a")
SABLE = finish("oak", "694339")
PEARL = finish("limestone", "eee2c7")
JADE = finish("limestone", "386562")
FLOOR = finish("terrazzo", "d5ccbb")
LAMP = glow("ffedbf")
BRASS = metal("efc27f")
STEEL = metal("bab6a8")


def leaf():
    b = Block("LiftLeaf")
    b.box((0, 0, 1.15), (0.046, 0.717, 2.296), metal("b6a287"), 0.004, "Champagne steel")
    for side in (-1, 1):
        for y in (-0.298, 0.298):
            b.box((side * 0.023, y, 1.15), (0.003, 0.008, 2.274), BRASS, 0.001, "Brass reveal")
        b.box((0.024 * side, 0, 0.122), (0.006, 0.70, 0.19), metal("695343"), 0.002, "Kick plate")
        b.box((0.024 * side, 0, 1.032), (0.004, 0.708, 0.019), BRASS, 0.001, "Belt")
        # Reeds flank each side of the two sliding leaves.
        for y in (-0.274, -0.258, 0.258, 0.274):
            b.box((0.024 * side, y, 1.15), (0.002, 0.006, 2.281), metal("8f795c"), name="Reed")
        for y in (-0.355, 0.355):
            b.box((0.023 * side, y, 1.15), (0.004, 0.008, 2.291), INK, name="Edge seal")
    b.save(dynamic=True, ambient=False)


def cabin():
    b = Block("Cabin")
    b.box((0, 0, -0.066), (2.56, 2.44, 0.116), INK, 0.004, "Car floor")
    b.box((0, 0, -0.012), (2.55, 2.37, 0.024), FLOOR, 0.002, "Travertine")
    b.box((0, 0, 2.622), (2.56, 2.44, 0.082), PAPER, name="Ceiling")
    b.box((0, 0, 2.565), (2.08, 1.8, 0.048), SABLE, 0.014, "Coffer")
    b.box((0, 0, 2.541), (1.97, 1.69, 0.026), BRASS, 0.009, "Reflector")
    b.box((0, 0, 2.532), (1.94, 1.66, 0.024), LAMP, 0.008, "Opaline")
    for x in (-0.96, -0.325, 0.325, 0.96):
        b.box((x, 0, 2.518), (0.025, 1.67, 0.012), BRASS, 0.003, "Mullion")
    for s in (-1, 1):
        b.box((0, s * 1.199, 1.29), (2.48, 0.06, 2.58), INK, name="Wall backing")
        b.box((0, s * 0.997, 0.001), (1.96, 0.065, 0.002), JADE, name="Floor border")
        b.box((s * 0.98, 0, 0.001), (0.065, 2.06, 0.002), JADE, name="Floor return")
        b.box((0, s * 0.944, 0.001), (1.84, 0.008, 0.002), BRASS, name="Marquetry")
        b.box((s * 0.92, 0, 0.001), (0.008, 1.895, 0.002), BRASS, name="Marquetry")
        b.box((s * 1.22, 0, 2.442), (0.12, 2.4, 0.282), SABLE, 0.008, "End cap")
        for y in (-0.952, 0.952):
            b.box((s * 1.202, y, 1.15), (0.076, 0.462, 2.3), STEEL, 0.005, "Stile")
            b.box((s * 1.159, y, 1.15), (0.017, 0.371, 2.27), OCHRE, 0.004, "Stile insert")
            b.box((s * 1.148, y, 1.56), (0.009, 0.247, 0.664), INK, 0.003, "Side control")
            b.box((s * 1.143, y, 1.56), (0.004, 0.239, 0.655), BRASS, 0.002, "Bezel")
            b.label_face("directory", (s * 1.14, y, 1.68), (-s, 0, 0), 0.217, 0.306)
            b.label_face("floor12", (s * 1.145, y, 2.054), (-s, 0, 0), 0.186, 0.222, kind="Readout")
            for i, key in enumerate(("twelve", "one")):
                yy = y + s * (i - 0.5) * 0.104
                b.disc((s * 1.13, yy, 1.4), 0.048, 0.022, BRASS, 24, (0, 90, 0), "Button", 0.004)
                b.label_face(key, (s * 1.116, yy, 1.4), (-s, 0, 0), 0.069, 0.069, kind="Glow")
            for i in range(5):
                b.box((s * 1.138, y, 1.267 + 0.014 * i), (0.014, 0.16, 0.004), INK, name="Vent")
        for x in (-0.78, 0, 0.78):
            b.box((x, s * 1.157, 1.28), (0.772, 0.032, 2.52), OCHRE, 0.007, "Quartered walnut")
            b.box((x, s * 1.138, 0.55), (0.73, 0.02, 0.864), SABLE, 0.005, "Wainscot")
            for dx in (-0.343, 0.343):
                b.box((x + dx, s * 1.139, 1.737), (0.008, 0.008, 1.38), BRASS, 0.002, "Fillet")
        for z, h in ((0.064, 0.128), (0.954, 0.034), (2.494, 0.06)):
            b.box((0, s * 1.124, z), (2.30, 0.022, h), metal("aa8c62"), 0.004, "String course")
        for x in (-0.936, -0.38, 0.38, 0.936):
            b.rod((x, s * 1.126, 0.908), (x, s * 1.045, 0.908), 0.019, BRASS, "Saddle")
        b.rod((-0.993, s * 1.045, 0.908), (0.993, s * 1.045, 0.908), 0.03, BRASS, "Handrail", 20)
        for x in (-0.993, 0.993):
            b.ball((x, s * 1.045, 0.908), 0.03, BRASS)
        b.box((0, s * 1.127, 1.715), (0.672, 0.038, 0.568), SABLE, 0.008, "Frame")
        b.box((0, s * 1.104, 1.715), (0.644, 0.011, 0.542), BRASS, 0.004, "Inner line")
        b.box((0, s * 1.095, 1.715), (0.624, 0.009, 0.523), CREAM, name="Mat")
        b.label_face("regatta", (0, s * 1.088, 1.715), (0, -s, 0), 0.556, 0.445)
        b.box((s * 1.151, 0, 2.441), (0.025, 0.612, 0.20), INK, 0.009, "Indicator")
        b.label_face("floor12", (s * 1.137, 0, 2.441), (-s, 0, 0), 0.164, 0.185, kind="Readout")
        for i in range(3):
            b.box((s * (1.18 + i * 0.032), 0, 0.002), (0.012, 1.44, 0.004), metal("71655a"), name="Track")
    b.save(dynamic=True)


def portal(b, s, z):
    """Landing front. s = -1 upstairs, +1 in the lobby."""
    y = -0.23
    x = 20.8 + s * 1.40
    for i in (-1, 1):
        b.wall((x, y + i * 1.138, z + 1.15), (0.09, 0.838, 2.30), PEARL, name="Lift reveal")
        b.box((x + s * 0.054, y + i * 0.768, z + 1.19), (0.065, 0.102, 2.38), BRASS, 0.006, "Architrave")
        b.box((x + s * 0.055, y + i * 0.842, z + 1.19), (0.042, 0.026, 2.38), INK, 0.003, "Shadow line")
        b.box((x - s * 0.025, y + i * 0.722, z + 1.15), (0.12, 0.014, 2.30), metal(BRONZE), name="Jamb")
        b.box((x + s * 0.059, y + i * 1.39, z + 1.48), (0.04, 0.32, 2.96), SABLE, name="Shaft cheek")
        for j in range(6):
            b.box(
                (x + s * 0.085, y + i * 1.39 + 0.05 * (j - 2.5), z + 1.48),
                (0.033, 0.028, 2.95),
                OCHRE,
                0.004,
                "Flute",
            )
    b.wall((x, y, z + 2.63), (0.09, 3.114, 0.66), PEARL, name="Portal head")
    b.box((x + s * 0.056, y, z + 2.348), (0.068, 1.636, 0.10), BRASS, 0.006, "Lintel")
    b.box((x + s * 0.061, y, z + 2.586), (0.042, 0.86, 0.282), INK, 0.009, "Floor sign")
    b.label_face(
        "floor12" if s < 0 else "floor1", (x + s * 0.084, y, z + 2.59), (s, 0, 0), 0.216, 0.256, kind="Glow"
    )
    b.label_face(
        "down" if s < 0 else "up", (x + s * 0.084, y - s * 0.255, z + 2.59), (s, 0, 0), 0.125, 0.125, kind="Glow"
    )
    yy = y - s * 1.041
    b.box((x + s * 0.065, yy, z + 1.245), (0.06, 0.177, 0.49), BRASS, 0.012, "Call station")
    b.box((x + s * 0.097, yy, z + 1.245), (0.01, 0.15, 0.454), TEAL, 0.003, "Inset")
    b.disc((x + s * 0.109, yy, z + 1.175), 0.059, 0.024, BRASS, 24, (0, 90, 0), "Button", 0.006)
    b.label_face("down" if s < 0 else "up", (x + s * 0.123, yy, z + 1.175), (s, 0, 0), 0.086, 0.086, kind="Glow")
    for j in range(4):
        b.box((x + s * 0.104, yy, z + 1.338 + j * 0.017), (0.009, 0.102, 0.006), INK, name="Intercom")
    b.box((x + s * 0.03, y, z - 0.008), (0.195, 1.43, 0.024), STEEL, 0.004, "Sill")


def lantern(b, x, y, z):
    b.disc((x, y, z - 0.022), 0.244, 0.044, BRASS, 36, name="Sconce")
    b.disc((x, y, z - 0.059), 0.201, 0.046, LAMP, 36, name="Diffuser", bevel=0.008)
    for i in range(3):
        a = i * pi * 2 / 3.0
        b.rod(
            (x + 0.212 * cos(a), y + 0.212 * sin(a), z - 0.024),
            (x + 0.212 * cos(a), y + 0.212 * sin(a), z - 0.093),
            0.009,
            BRASS,
            "Suspension",
        )
    b.disc((x, y, z - 0.091), 0.224, 0.019, BRASS, 32, name="Lip")
    b.disc((x, y, z - 0.102), 0.209, 0.01, LAMP, 32, name="Dome")


def landing():
    b = Block("Landing")
    # Cut the soffit back to the stair opening. The lift threshold meets the moving floor at x=19.52.
    b.wall((17.32, -0.04, -0.08), (4.40, 3.8, 0.16), FLOOR, name="Top landing")
    b.wall((17.32, -0.04, 2.996), (4.40, 3.8, 0.112), PAPER, name="Soffit")
    b.wall((17.26, 1.94, 1.47), (4.52, 0.16, 2.94), PAPER)
    for x, length in ((15.285, 0.33), (19.205, 0.47)):
        b.wall((x, -2.02, 1.47), (length, 0.16, 2.94), PAPER)
    for s in (-1, 1):
        b.wall((19.4, -0.23 + s * 1.815, 1.47), (0.12, 0.55, 2.94), PEARL)
    portal(b, -1, 0)
    b.barrier((15.06, -0.23, 2.65), (0.12, 1.234, 0.5))
    for side in (-1, 1):
        b.box((15.066, -0.23 + side * 0.596, 1.198), (0.148, 0.052, 2.396), SABLE, 0.003, "Reveal lining")
        b.box((15.135, -0.23 + side * 0.649, 1.22), (0.058, 0.126, 2.44), OCHRE, 0.007, "Casing")
        b.box((15.167, -0.23 + side * 0.687, 1.22), (0.009, 0.013, 2.44), BRASS, 0.002, "Bead")
    b.box((15.068, -0.23, 2.398), (0.147, 1.21, 0.075), SABLE, name="Soffit lining")
    b.box((15.135, -0.23, 2.449), (0.058, 1.42, 0.096), OCHRE, 0.006, "Header")
    b.box((15.19, -0.23, 0.009), (0.38, 1.177, 0.018), BRASS, 0.003, "Threshold")
    b.box((15.15, 0.923, 1.57), (0.06, 0.545, 0.302), BRASS, 0.013, "Number")
    b.label_face("number", (15.182, 0.923, 1.57), (1, 0, 0), 0.519, 0.274)
    b.box((15.166, 0.923, 1.206), (0.073, 0.136, 0.244), INK, 0.01, "Bell")
    b.disc((15.207, 0.923, 1.176), 0.046, 0.018, BRASS, 24, (0, 90, 0), "Knocker")
    b.disc((15.203, 0.923, 1.267), 0.016, 0.016, STEEL, 20, (0, 90, 0), "Lens")
    b.box((15.811, -0.23, 0.006), (0.79, 1.42, 0.012), TEAL, 0.004, "Doormat")
    b.label_face("mat", (15.811, -0.23, 0.013), (0, 0, 1), 1.26, 0.48, rotate=180)
    for j in range(9):
        x = 15.37 + j * 0.47
        b.box((x, 1.837, 0.565), (0.464, 0.05, 1.13), JADE, 0.004, "Dado")
        for i in (-1, 1):
            b.box((x + 0.20 * i, 1.808, 0.565), (0.009, 0.014, 0.927), BRASS, 0.002, "Panel inlay")
    for z, d, h, skin in (
        (0.066, 0.082, 0.132, SABLE),
        (1.12, 0.096, 0.045, BRASS),
        (2.793, 0.125, 0.218, OCHRE),
        (2.679, 0.102, 0.018, LAMP),
    ):
        b.box((17.26, 1.863 - d / 2, z), (4.28, d, h), skin, 0.004, "Southern band")
    for i in range(3):
        x = 16.06 + i * 1.192
        b.box((x, 1.836, 1.894), (0.94, 0.07, 0.858), OCHRE, 0.017, "Picture rail")
        b.box((x, 1.794, 1.894), (0.904, 0.021, 0.815), BRASS, 0.008, "Picture inner")
        b.box((x, 1.776, 1.894), (0.884, 0.017, 0.791), CREAM, 0.005, "Mat")
        key = ("stairs", "regatta", "lift")[i]
        if i == 1:
            b.label_face(key, (x, 1.765, 1.894), (0, -1, 0), 0.811, 0.65)
        else:
            b.label_face(key, (x, 1.765, 1.894), (0, -1, 0), 0.811, 0.285)
    for x in (15.89, 17.26, 18.63):
        lantern(b, x, -0.23, 2.94)
    for y in (-1.201, 0.741):
        for dy, thick, skin in ((0, 0.066, JADE), (0.051, 0.011, BRASS)):
            b.box((17.23, y + dy, 0.001), (4.115, thick, 0.002), skin, name="Terrazzo inlay")
    b.lamp((17.485, 0.14, 2.17), 134, 3.01)
    b.lamp((16.07, -1.48, 1.878), 54, 2.26, (0.88, 0.94, 1))
    b.save(shadow=True)


def rail(b, a, c):
    start, stop = Vector(a), Vector(c)
    for i in range(4):
        root = start.lerp(stop, i / 3)
        b.rod(root - (Vector((0, 0, 0.082))), root + Vector((0, 0, 0.98)), 0.021, metal(BRONZE), "Baluster", 8)
        b.disc(root + Vector((0, 0, 0.886)), 0.026, 0.043, BRASS, 10, name="Collar")
    for h in (0.19, 0.45, 0.71):
        offset = Vector((0, 0, h))
        b.rod(start + offset, stop + offset, 0.009, BRASS, "Intermediate rail", 8)
    offset = Vector((0, 0, 0.99))
    b.rod(start + offset, stop + offset, 0.038, OCHRE, "Oak handrail", 12)
    for p in (start, stop):
        b.ball(p + offset, 0.039, BRASS)


def flights():
    b = Block("Flight")
    # One complete storey, repeated as an asset rather than eleven mesh copies.
    for i, s in enumerate((-1, 1)):
        x = 17.21 + s * 0.88
        start = -1.94 if s < 0 else -4.46
        z = -i * 1.62
        angle = degrees(atan(1.62 / 2.52))
        # Leave a smooth walkable slope below the visible nosings.
        b.barrier((x, start + s * 1.235, z - 0.858), (3.04, 1.76, 0.125), (-angle, s * 90, 0))
        b.box((x, start + s * 1.26, z - 0.987), (1.751, 3.04, 0.176), PAPER, 0, "Stringer", (-s * angle, 0, 0))
        for j in range(9):
            y = start + s * (j + 0.5) * 0.28
            top = z - 0.18 * (j + 1)
            b.box((x, y, top - 0.097), (1.746, 0.28, 0.19), finish("render", "c8c5b6"), name="Riser")
            b.box((x, y + s * 0.009, top - 0.021), (1.747, 0.295, 0.042), FLOOR, 0.004, "Step", segs=1)
            b.box((x, y + s * 0.132, top + 0.001), (1.716, 0.029, 0.002), BRASS, name="Anti-slip")
            b.box((x, y + s * 0.093, top + 0.001), (1.716, 0.009, 0.002), INK, name="Inset")
        rail(b, (x - s * 0.805, start, z - 0.007), (x - s * 0.805, start + s * 2.52, z - 1.627))
        b.rod(
            (x + s * 0.793, start, z + 0.965),
            (x + s * 0.793, start + s * 2.52, z - 0.655),
            0.036,
            OCHRE,
            "Wall rail",
        )
        for t in (0.14, 0.5, 0.86):
            y = start + s * 2.52 * t
            p = z + 0.965 - 1.62 * t
            b.rod((x + s * 0.883, y, p), (x + s * 0.793, y, p), 0.018, BRASS, "Bracket")
    b.barrier((17.21, -3.20, -0.644), (0.21, 2.55, 4.65))
    b.wall((17.21, -5.24, -1.715), (3.52, 1.56, 0.19), FLOOR, name="Half landing")
    for x in (15.37, 19.05):
        b.wall((x, -3.98, -1.62), (0.16, 4.08, 3.24), PAPER)
    # Shadow gaps, deep frames and reeded transom in the stair window.
    b.wall((17.21, -6.12, -1.62), (3.84, 0.2, 3.24), PAPER)
    b.box((17.21, -6.006, -0.22), (2.974, 0.041, 2.342), JADE, name="Window reveal")
    b.box((17.21, -5.98, -0.22), (2.823, 0.015, 2.196), glow("bbdbef"), name="Daylight")
    for j in range(7):
        b.box((17.21 + (j - 3) * 0.47, -5.95, -0.22), (0.044, 0.077, 2.244), metal(BRONZE), name="Sash")
    for z in (-1.31, 0.344, 0.877):
        b.box((17.21, -5.945, z), (2.841, 0.064, 0.045), metal(BRONZE), name="Transom")
    b.box((17.21, -5.891, -1.317), (3.046, 0.242, 0.088), PEARL, 0.01, "Sill")
    for x in (15.52, 18.90):
        for h in (-2.3, -2.255):
            b.box((x, -5.24, h), (0.25, 1.56, 0.025), TEAL, name="Stripe")
    b.lamp((17.2, -5.42, 0.32), 82, 3.24, (0.8, 0.92, 1))
    b.save(poses=[(0, 0, -3.24 * j) for j in range(11)])


def stairwell():
    b = Block("Stairwell")
    b.wall((17.21, -3.98, 3.02), (3.84, 4.08, 0.16), PAPER)
    b.wall((17.21, -6.12, 1.47), (3.84, 0.2, 2.94), PAPER)
    for x in (15.37, 19.05):
        b.wall((x, -3.98, 1.47), (0.16, 4.08, 2.94), PAPER)
    for i in range(1, 11):
        z = -3.24 * i
        b.wall((17.21, -1.05, z - 0.095), (3.52, 1.78, 0.19), FLOOR, name="Return landing")
        b.wall((17.21, -0.08, z + 1.525), (3.52, 0.16, 3.05), PAPER)
        b.wall((17.21, -0.182, z + 0.476), (3.52, 0.044, 0.952), JADE, name="Wainscot")
        b.box((17.21, -0.19, z + 0.963), (3.52, 0.083, 0.048), BRASS, name="Cap")
        for x in (15.37, 19.05):
            b.wall((x, -1.05, z + 1.525), (0.16, 1.78, 3.05), PAPER)
        b.box((17.21, -0.196, z + 1.777), (0.57, 0.076, 0.674), BRASS, 0.008, "Floor marker")
        b.label_face("floor" + str(12 - i), (17.21, -0.237, z + 1.777), (0, -1, 0), 0.526, 0.63, kind="Glow")
        lantern(b, 17.21, -1.05, z + 3.05)
    for x, z in ((18.10, 0), (16.32, DOWN)):
        rail(b, (x - 0.791, -1.99, z), (x + 0.791, -1.99, z))
        b.barrier((x, -1.99, z + 0.51), (1.724, 0.082, 1.08))
    b.save(shadow=True)


def foyer():
    b = Block("Foyer")
    z = DOWN
    # Stair exit wraps around the southern side of the lift core.
    # Both slabs wrap the shaft. The car brings its own floor and roof.
    for x, y, w, d in ((17.32, -0.07, 4.08, 3.74), (18.72, 3.65, 6.88, 3.70)):
        b.wall((x, y, z - 0.11), (w, d, 0.22), FLOOR, name="Arcade")
        b.wall((x, y, z + 3.14), (w, d, 0.20), PAPER, name="Soffit")
    b.wall((15.20, 1.78, z + 1.52), (0.16, 7.44, 3.04), JADE)
    b.wall((18.72, 5.58, z + 1.52), (6.88, 0.16, 3.04), PEARL)
    b.wall((20.63, -2.02, z + 1.52), (3.32, 0.16, 3.04), PAPER)
    b.wall((15.36, -2.02, z + 1.52), (0.2, 0.16, 3.04), PAPER)
    b.wall((19.35, -0.044, z + 1.52), (0.19, 3.79, 3.04), SABLE)
    b.wall((20.8, 1.8, z + 1.52), (3.09, 0.19, 3.04), JADE)
    b.wall((20.8, -1.735, z + 1.52), (2.88, 0.20, 3.04), JADE)
    portal(b, 1, z)
    for y in (1.505, -1.883):
        b.wall((22.20, y, z + 1.52), (0.09, 0.37, 3.04), JADE)
    for x in (16.24, 18.34, 20.52):
        lantern(b, x, 3.737, z + 3.04)
    for y in (0.16, 3.74):
        b.lamp((17.46, y, z + 2.393), 116, 3.77)
    b.box((17.644, 5.444, z + 1.71), (1.602, 0.135, 0.62), BRASS, 0.01, "Wayfinding")
    b.label_face("lobby", (17.644, 5.374, z + 1.71), (0, -1, 0), 1.546, 0.564)
    b.save(shadow=True)
