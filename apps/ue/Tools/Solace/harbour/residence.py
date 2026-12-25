"""No. 08 Cape Street. A stepped apartment house on a glazed, two-storey podium."""

from math import pi, sin, cos
from random import Random
from atelier import Block, finish, glow, metal, TEAL, CREAM, INK, GOLD, BRONZE
from tower import DOWN as Z, PEARL, JADE, LAMP, BRASS, OCHRE, SABLE, PAPER, STEEL

PATINA = finish("limestone", "48807b")
SHALE = finish("render", "36505a")
HULL = finish("render", "e6d8b7")
GLINT = metal("c59853")
Y = -0.23


def entry():
    b = Block("Portico", "Crown")
    # An oval-ended canopy, detaching from the 6 m glass wall.
    for h, d, l, w, skin, tag in (
        (3.75, 0.23, 3.86, 4.21, TEAL, "Soffit"),
        (3.875, 0.055, 3.89, 4.25, BRASS, "Drip line"),
        (4.221, 0.68, 3.84, 4.20, JADE, "Fascia"),
        (4.58, 0.06, 3.93, 4.28, BRASS, "String course"),
        (4.671, 0.117, 3.78, 4.08, TEAL, "Top"),
    ):
        pts = [(34.51, Y - w, Z + h - d / 2)]
        for j in range(12):
            t = j * pi / 22
            pts.append((34.51 + l - 0.89 + 0.89 * sin(t), Y - w + 0.89 * (1 - cos(t)), Z + h - d / 2))
        for j in range(12):
            t = j * pi / 22
            pts.append((34.51 + l - 0.89 + 0.89 * cos(t), Y + w - 0.89 + 0.89 * sin(t), Z + h - d / 2))
        pts.append((34.51, Y + w, Z + h - d / 2))
        b.shape(pts, (0, 0, d), skin, tag, 0.014)
    for j in range(13):
        b.box((36.4, Y + (j - 6) * 0.539, Z + 3.626), (3.57, 0.524, 0.06), OCHRE, 0.007, "Underside")
    for y in (-2.694, -1.079, 1.079, 2.694):
        for x in (35.37, 37.52):
            b.disc((x, Y + y, Z + 3.578), 0.115, 0.044, BRASS, 24, name="Recess")
            b.disc((x, Y + y, Z + 3.555), 0.095, 0.009, LAMP, 24, name="Lamp")
    for s in (-1, 1):
        y = Y + s * 3.714
        b.barrier((37.585, y, Z + 1.86), (0.39, 0.39, 3.72))
        for height, radius, depth, skin in (
            (0.081, 0.298, 0.162, JADE),
            (0.179, 0.252, 0.041, BRASS),
            (0.549, 0.218, 0.718, PATINA),
            (0.94, 0.232, 0.068, BRASS),
            (2.24, 0.143, 2.56, TEAL),
            (3.495, 0.182, 0.049, BRASS),
            (3.58, 0.214, 0.124, JADE),
            (3.646, 0.272, 0.061, BRASS),
        ):
            b.disc((37.585, y, Z + height), radius, depth, skin, 24, name="Support", bevel=0.006)
        for j in range(10):
            a = 2 * pi * j / 10
            b.disc((37.585 + 0.143 * cos(a), y + 0.143 * sin(a), Z + 2.229), 0.012, 2.486, GLINT, 8, name="Flute")
        b.rod((37.61, y, Z + 4.648), (34.73, y, Z + 5.91), 0.039, BRASS, "Tie")
        b.box((34.69, y, Z + 5.891), (0.216, 0.24, 0.34), TEAL, 0.014, "Bracket")
        b.box((35.85, Y + s * 4.21, Z + 4.243), (2.48, 0.056, 0.378), TEAL, 0.019, "Frieze")
        b.label_face("comb", (35.85, Y + s * 4.248, Z + 4.243), (0, s, 0), 2.45, 0.358)
        # The ends of the window wall are stone piers with cast bronze sconces.
        y = Y + s * 7.31
        b.wall((34.86, y, Z + 3.156), (0.603, 0.985, 6.312), PEARL, 0.021, "Pilaster")
        b.box((34.97, y, Z + 0.306), (0.768, 1.051, 0.612), JADE, 0.019, "Plinth")
        b.box((34.966, y, Z + 0.640), (0.784, 1.054, 0.058), GLINT, 0.005, "Band")
        b.box((35.187, y, Z + 2.257), (0.089, 0.452, 1.928), TEAL, 0.022, "Lantern back")
        for h in (1.632, 2.88):
            b.box((35.326, y, Z + h), (0.316, 0.389, 0.104), GLINT, 0.01, "Cage")
        b.disc((35.31, y, Z + 2.25), 0.151, 1.192, LAMP, 20, name="Opal tube")
        for d in (-1, 1):
            b.box((35.446, y + d * 0.147, Z + 2.25), (0.023, 0.039, 1.18), TEAL, 0.003, "Cage")
        # Align the address with the piers so neither side masks the directory.
        y = Y + s * 4.684
        b.barrier((37.406, y, Z + 0.685), (0.344, 0.905, 1.37))
        b.box((37.40, y, Z + 0.047), (0.489, 1.041, 0.094), BRONZE, 0.023, "Foot")
        b.box((37.4, y, Z + 0.76), (0.299, 0.973, 1.41), JADE, 0.032, "Podium")
        b.box((37.40, y, Z + 1.46), (0.338, 1.012, 0.046), BRASS, 0.008, "Trim")
        b.label_face("address", (37.553, y, Z + 1.18), (1, 0, 0), 0.885, 0.442)
        for j in range(9):
            b.box((37.557, y + 0.094 * (j - 4), Z + 0.523), (0.021, 0.026, 0.676), GLINT, 0.004, "Reed", segs=1)
        b.lamp((36.85, Y + s * 2.76, Z + 2.702), 136, 3.42)
    b.typeface("S O L A C E", (38.405, Y, Z + 4.244), (1, 0, 0), 4.27, 0.433, BRASS, 0.09, resolution=6)
    for s in (-1, 1):
        for i in range(3):
            b.box(
                (38.361, Y + 2.718 * s, Z + 4.25 + i * 0.103 - 0.103),
                (0.049, 0.95 - 0.13 * i, 0.026),
                GLINT,
                0.007,
                "Wing",
            )
    b.save(shadow=True)


def tower():
    b = Block("Promenade", "Crown")
    rng = Random(736)
    # Grade along the service lane. No solid passes through a home, stair or lift lobby.
    for x, y, w, d in ((-4.18, 2.59, 0.32, 25.4), (9.34, -9.96, 27.36, 0.32), (9.34, 15.16, 27.36, 0.32)):
        b.wall((x, y, Z + 3.25), (w, d, 6.50), SHALE, name="Podium")
    for y, d in ((-8.98, 1.9), (11.445, 7.75)):
        b.wall((22.90, y, Z + 3.23), (0.36, d, 6.46), HULL, name="Service wing")
    b.wall((28.62, Y, Z + 6.43), (12.36, 16.15, 0.58), HULL, name="Coping")
    for h, w, d, skin in ((6.117, 12.7, 0.166, TEAL), (6.258, 12.96, 0.091, BRASS), (6.737, 12.87, 0.245, TEAL)):
        b.box((28.62, Y, Z + h), (w, 16.366, d), skin, 0.045, "Cornice")
    for side in (-1, 1):
        b.box((34.691, Y + side * 6.98, Z + 6.73), (0.67, 2.05, 0.76), PEARL, 0.035, "Cap")
        for j in range(3):
            b.box((34.99, Y + side * (6.73 + j * 0.262), Z + 6.693), (0.104, 0.105, 0.827), GLINT, 0.015, "Reed")
    b.label_face("comb", (34.80, Y, Z + 6.482), (1, 0, 0), 11.92, 0.315)
    # North & south elevations share the string courses. A shallow four-sided
    # high-rise envelope preserves the apartment windows and enclosed circulation.
    x0, x1, y0, y1 = -4.32, 22.98, -10.12, 15.32
    width = x1 - x0
    depth = y1 - y0
    x = (x0 + x1) / 2
    y = (y0 + y1) / 2
    for s in (-1, 1):
        b.box((x + s * (width / 2 - 0.09), y, Z + 22.65), (0.18, depth, 32.35), HULL, name="End wall")
        b.box((x, y + s * (depth / 2 - 0.09), Z + 22.65), (width, 0.18, 32.35), HULL, name="Flank wall")
    for j in range(10):
        z = Z + 6.48 + j * 3.24
        for delta, d, w, skin in (
            (0.112, 0.277, 0.54, PAPER),
            (0.29, 0.072, 0.46, TEAL),
            (2.997, 0.084, 0.245, BRONZE),
        ):
            for side in (-1, 1):
                b.box(
                    (x + side * (width * 0.5 + w * 0.25), y, z + delta),
                    (w * 0.5, depth + w, d),
                    skin,
                    name="Belt course",
                )
                b.box(
                    (x, y + side * (depth * 0.5 + w * 0.25), z + delta),
                    (width, w * 0.5, d),
                    skin,
                    name="Belt return",
                )
        for s in (-1, 1):
            for i in range(8):
                cx = x + s * (width / 2 + 0.046)
                cy = y + (i - 3.5) * 3.075
                w = 2.085 if i in (3, 4) else 2.581
                b.box((cx, cy, z + 1.72), (0.131, w + 0.139, 2.453), SHALE, name="Recess")
                b.label_face("window" + str(rng.randrange(8)), (cx + s * 0.07, cy, z + 1.72), (s, 0, 0), w, 2.317)
                b.box((cx + s * 0.098, cy, z + 0.571), (0.234, w + 0.08, 0.103), PATINA, name="Sill")
                if i in (0, 1, 6, 7):
                    b.box((cx + s * 0.518, cy, z + 0.253), (1.17, 3.07, 0.24), HULL, name="Terrace")
                    b.box((cx + s * 1.04, cy, z + 0.792), (0.12, 3.09, 0.832), PATINA, name="Balcony")
                    b.box((cx + s * 1.04, cy, z + 1.236), (0.15, 3.09, 0.054), TEAL, name="Capping")
                    b.box(
                        (cx + s * 0.541, cy + (-1 if i < 2 else 1) * 1.456, z + 0.819),
                        (1.079, 0.151, 0.89),
                        PEARL,
                        name="Cheek",
                    )
            for i in range(9):
                cx = x + (i - 4) * 2.967
                cy = y + s * (depth / 2 + 0.058)
                b.box((cx, cy, z + 1.724), (2.291, 0.129, 2.472), SHALE, name="Reveal")
                b.label_face(
                    "window" + str(rng.randrange(8)), (cx, cy + s * 0.069, z + 1.724), (0, s, 0), 2.165, 2.325
                )
                b.box((cx, cy + s * 0.138, z + 0.548), (2.364, 0.205, 0.087), PATINA, name="Sill")
    for s in (-1, 1):
        for i in range(-4, 5):
            h = 33.15 if abs(i) > 1 else 35.33
            cx = x + s * (width * 0.5 + 0.175)
            cy = y + i * 3.075
            b.box((cx, cy, Z + 6.46 + h * 0.5), (0.474, 0.317, h), PAPER, name="Pier")
            b.box((cx + 0.253 * s, cy, Z + 6.53 + h * 0.5), (0.049, 0.075, h - 0.54), GLINT, name="Rib")
    for h, w, d, t, skin in (
        (39, 28.42, 26.47, 0.34, TEAL),
        (39.265, 28.69, 26.67, 0.19, HULL),
        (39.551, 27.98, 26, 0.42, PAPER),
        (40.78, 19.23, 16.87, 2.09, PEARL),
        (41.874, 19.58, 17.18, 0.21, TEAL),
        (42.66, 15.95, 13.81, 1.52, PATINA),
    ):
        b.box((x, y, Z + h), (w, d, t), skin, 0.07, "Crown")
    for i in range(-4, 5):
        b.box((x + 9.63, y + i * 1.02, Z + 40.785), (0.21, 0.823, 1.46), SHALE, name="Vent")
    b.disc((x, y, Z + 44.05), 1.873, 1.256, JADE, 32, name="Turret")
    b.disc((x, y, Z + 44.87), 2.071, 0.47, GLINT, 32, name="Rim", r2=0.491)
    b.disc((x, y, Z + 47.915), 0.107, 5.893, TEAL, 16, name="Staff", r2=0.045)
    b.ball((x, y, Z + 50.871), 0.188, glow("f35d41"), "Beacon")
    b.save()


def compass():
    """Two double-sided engraved boards stand clear of the portico's open axis."""
    b = Block("Directory", "Compass")
    for s, key in [(-1, "Harbour"), (1, "Town")]:
        x, y = 35.985, Y + s * 3.714
        b.wall((x, y, Z + 1.634), (2.493, 0.146, 1.343), TEAL, 0.039, "Enamel")
        for p in [-1, 1]:
            t = x + p * 0.982
            b.disc((t, y, Z + 0.082), 0.166, 0.162, JADE, 16, bevel=0.014)
            b.disc((t, y, Z + 0.56), 0.069, 0.978, GLINT, 12, name="Pillar")
            b.disc((t, y, Z + 0.359), 0.084, 0.473, TEAL, 16, name="Sheath")
            b.disc((t, y, Z + 0.928), 0.122, 0.109, BRASS, 16, name="Cap")
            b.barrier((t, y, Z + 0.492), (0.173, 0.173, 0.992))
            b.label_face(key, (x, y + p * 0.079, Z + 1.633), (0, p, 0), 2.383, 1.186)
            for q in [-1, 1]:
                b.box((x + q * 1.201, y + p * 0.076, Z + 1.633), (0.028, 0.034, 1.213), BRASS, 0.004, "Bead")
                b.box((x, y + p * 0.076, Z + 1.633 + q * 0.604), (2.406, 0.034, 0.028), BRASS, 0.004, "Bead")
        b.box((x, y, Z + 2.307), (2.533, 0.239, 0.066), GLINT, 0.023, "Lintel")
        b.box((x, y, Z + 2.349), (2.379, 0.176, 0.056), TEAL, 0.013, "Lintel")
    b.save()
