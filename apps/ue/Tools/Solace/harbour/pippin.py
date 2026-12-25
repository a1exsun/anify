"""Pippin 01, a burnt orange counterweighted tram on Lantern Hill."""

from math import pi, sin, cos, degrees, atan2, hypot
from atelier import Block, finish, metal, glow
from hill import (
    CARX,
    LOW,
    PEAK,
    HIGH,
    DOCK,
    LAND,
    EAST,
    Z,
    BASE,
    SLATE,
    PAVING,
    CAST,
    WHITE,
    POLISH,
    CROWN,
    LAMP,
    BRONZE,
    BRASS,
    TEAK,
    BROWN,
    JADE,
    PALE,
    STEP,
    rail,
    flight,
)
from shopfront import glass

PEEL = metal("e75c29")
PINE = metal("175248")
IVORY = metal("ffe3ba")
SLEEPER = finish("oak", "724330")
BLACK = metal("183342")
CHROME = metal("abb9b5")
BENCH = finish("cloth", "2f6961")
PRINT = finish("satin", "df3223")
SOOT = finish("render", "3c3946")
RATIO = (HIGH - DOCK) / (PEAK - LOW)
OFFSET = 1.031


def rolling():
    b = Block("Pippin", "Mikan")
    b.box((0, 0, -0.103), (3.564, 5.612, 0.185), PEEL, 0.066, "Pan")
    b.box((0, 0, -0.247), (3.218, 5.369, 0.168), BLACK, 0.053, "Chassis")
    for j in range(23):
        x = (j - 11) * 0.147
        b.box((x, 0, -0.017), (0.144, 5.448, 0.034), TEAK, name="Parquet")
    for i in (-1, 1):
        x = i * 0.684
        # Axle heights differ. The cabin floor stays level as the wheels follow the line.
        for k in (-1, 1):
            y = k * 1.899
            z = -OFFSET - y * RATIO + 0.201
            b.disc((x, y, z), 0.198, 0.176, BLACK, 18, (0, 90, 0), "Wheel", 0.017)
            b.disc((x + 0.077 * i, y, z), 0.164, 0.062, CHROME, 18, (0, 90, 0), "Tyre")
            b.disc((x + 0.116 * i, y, z), 0.079, 0.04, PEEL, 12, (0, 90, 0), "Axle box")
            b.box((x, y, (z - 0.196) * 0.5), (0.127, 0.23, -z - 0.094), BLACK, name="Suspension")
            b.rod((x, y, z), (x, y * 0.48, -0.189), 0.064, CAST, "Tie")
            if i > 0:
                b.rod((-0.713, y, z), (0.713, y, z), 0.069, BLACK, "Axle")
    for i in (-1, 1):
        y = i * 2.721
        for z, w, depth, h, m in [
            (0.302, 3.491, 0.128, 0.627, PEEL),
            (0.599, 3.561, 0.161, 0.048, PALE),
            (0.691, 3.461, 0.135, 0.132, IVORY),
            (0.834, 3.538, 0.161, 0.158, PINE),
            (0.916, 3.481, 0.172, 0.061, BROWN),
            (2.109, 3.514, 0.157, 0.087, BROWN),
            (2.309, 3.548, 0.188, 0.371, IVORY),
            (2.543, 3.687, 0.224, 0.129, PEEL),
        ]:
            b.box((0, y, z), (w, depth, h), m, 0.018, "Front", segs=1)
        b.box((0, i * 2.82, 2.334), (1.949, 0.074, 0.452), PINE, 0.037, "Destination")
        b.label_face(
            "Train" + str(1 if i < 0 else 0),
            (0, i * 2.87, 2.334),
            (0, i, 0),
            1.851,
            0.399,
            kind="Glow",
            color="cfa383",
        )
        b.label_face("Train" + str(0 if i < 0 else 1), (0, i * 2.614, 2.334), (0, -i, 0), 1.846, 0.346)
        b.disc((0, i * 2.797, 0.397), 0.287, 0.058, PALE, 24, (90, 0, 0), "Badge")
        b.roundel("Seal", (0, i * 2.832, 0.397), (0, i, 0), 0.257)
        for s in (-1, 1):
            x = s * 1.461
            for p, d, r, c in [(2.8, 0.141, 0.199, PINE), (2.876, 0.051, 0.178, PALE), (2.902, 0.044, 0.142, LAMP)]:
                b.disc((x, i * p, 0.391), r, d, c, 16, (90, 0, 0), "Headlamp", 0.01)
            b.box((s * 1.681, y, 1.476), (0.164, 0.148, 2.199), IVORY, 0.022, "Corner")
            b.box((s * 0.588, y, 1.551), (0.076, 0.133, 1.201), POLISH, 0.014, "Mullion")
            b.box((s * 0.953, i * 2.816, 0.101), (0.618, 0.039, 0.072), BLACK, 0.018, "Bumper")
            b.label_face("No0", (s * 0.848, i * 2.796, 0.389), (0, i, 0), 0.469, 0.231)
        glass(b, (0, y, 1.504), (0, i, 0), 3.319, 1.188)
        b.rod((-1.625, i * 2.571, 1.051), (1.625, i * 2.571, 1.051), 0.03, BRASS, "Guard")
        b.rod((0, i * 2.832, -0.331), (0, i * 3.129, -0.331), 0.095, CAST, "Grip")
        b.disc((0, i * 3.148, -0.331), 0.148, 0.171, BLACK, 12, (90, 0, 0), "Buffer")
    for x in (-1.725, 1.725):
        for j in (-1, 0, 1):
            if x < 0 and j == 0:
                continue
            y = 1.792 * j
            for z, w, d, m in [
                (0.286, 0.599, 0.102, PEEL),
                (0.566, 0.078, 0.131, PALE),
                (0.699, 0.196, 0.079, IVORY),
                (0.828, 0.088, 0.169, PINE),
                (0.889, 0.061, 0.15, POLISH),
                (2.139, 0.095, 0.134, POLISH),
                (2.316, 0.331, 0.142, IVORY),
                (2.549, 0.139, 0.227, PEEL),
            ]:
                b.box((x, y, z), (d, 1.786, w), m, name="Panel")
            glass(b, (x, y, 1.461), ((1 if x > 0 else -1), 0, 0), 1.782, 1.358)
            b.box((x, y, 1.881), (0.102, 1.782, 0.047), BROWN, name="Transom")
            b.box((x, y, 1.474), (0.123, 0.054, 1.201), BROWN, name="Vent")
            b.rod((x * 0.932, y - 0.842, 1.032), (x * 0.932, y + 0.842, 1.032), 0.026, BRASS, "Rail")
            if x < 0:
                b.label_face("Train0", (x - 0.072, y, 0.314), (-1, 0, 0), 1.266, 0.321)
        for y in (-0.919, 0.919):
            b.box((x, y, 1.311), (0.132, 0.113, 2.565), IVORY, 0.018, "Stile", segs=1)
    b.box((-1.726, 0, 2.45), (0.161, 1.889, 0.326), PEEL, 0.015, "Lintel")
    b.box((-1.676, 0, 0.007), (0.228, 1.976, 0.021), CHROME, 0.005, "Doorstep")
    b.box((-1.621, 0, 0.022), (0.028, 1.967, 0.008), PALE, name="Edge")
    b.label_face("Train1", (-1.82, 0, 2.431), (-1, 0, 0), 1.461, 0.261)
    for s in (-1, 1):
        b.rod((-1.497, s * 0.937, 0.044), (-1.497, s * 0.937, 2.611), 0.029, BRASS, "Entrance pole", 10)
        for z in (0.032, 2.548):
            b.disc((-1.497, s * 0.937, z), 0.079, 0.059, BLACK, 12)
        b.box((-0.91, s * 2.579, 0.48), (1.133, 0.086, 0.622), BROWN, 0.019, "Poster frame")
        b.label_face("Notice" if s > 0 else "Map", (-0.91, s * 2.528, 0.48), (0, -s, 0), 1.066, 0.551)
    b.box((1.392, 0, 0.208), (0.53, 3.82, 0.392), POLISH, 0.048, "Box")
    for i in range(6):
        y = (i - 2.5) * 0.641
        b.box((1.383, y, 0.408), (0.596, 0.624, 0.134), BENCH, 0.047, "Pad")
        b.box((1.624, y, 0.717), (0.11, 0.613, 0.58), BENCH, 0.049, "Back", rot=(0, 10, 0))
        b.box((1.393, y, 0.457), (0.563, 0.624, 0.017), JADE, 0.008, "Piping")
        b.box((1.569, y, 0.911), (0.025, 0.494, 0.05), PALE, 0.009, "Band")
    for s in (-1, 1):
        b.rod((1.604, s * 1.951, 0.262), (1.07, s * 1.951, 0.624), 0.044, CAST, "Seat bracket")
        b.box((1.34, s * 1.95, 0.666), (0.641, 0.092, 0.066), BROWN, 0.017, "Arm")
        b.rod((0.802, s * 2.274, 0.04), (0.802, s * 2.274, 2.543), 0.034, BRASS, "Pole")
        b.box((s * 0.583, 0, 2.522), (0.283, 4.812, 0.093), BLACK, 0.026, "Ceiling lamp")
        b.box((s * 0.583, 0, 2.455), (0.221, 4.747, 0.061), LAMP, 0.017, "Lamp")
    b.rod((0.802, -2.274, 2.311), (0.802, 2.274, 2.311), 0.034, BRASS, "Overhead")
    for i in range(7):
        y = (i - 3) * 0.612
        b.box((0.802, y, 2.219), (0.052, 0.057, 0.21), BROWN, 0.013, "Strap")
        b.tube(
            [(0.802, y + 0.108 * cos(j * pi / 9), 2.024 + 0.107 * sin(j * pi / 9)) for j in range(18)],
            0.017,
            IVORY,
            "Handle",
            7,
            True,
        )
    b.box((0, 0, 2.639), (3.816, 5.954, 0.193), PINE, 0.077, "Roof")
    for i in range(11):
        b.box(((i - 5) * 0.312, 0, 2.531), (0.308, 5.36, 0.064), BROWN, name="Veneer")
    for i in range(-4, 5):
        b.box((i * 0.379, 0, 2.769), (0.062, 5.613, 0.078), IVORY, 0.024, "Seam", segs=1)
    b.box((0, 0, 2.866), (1.023, 2.041, 0.283), PINE, 0.059, "Vent")
    for y in (-0.499, 0.499):
        b.disc((0, y, 3.024), 0.376, 0.049, BLACK, 24)
        for i in range(8):
            b.box((0, y + (i - 3.5) * 0.077, 3.051), (0.444, 0.024, 0.023), CHROME, name="Grate")
    b.save(dynamic=True)


def leaf(station):
    b = Block("PeakLeaf" if station else "PippinLeaf")
    c = CAST if station else PEEL
    for y in (-0.424, 0.424):
        b.box((0, y, 1.191), (0.058, 0.067, 2.351), c, 0.008, "Stile", segs=1)
    for z, h in ((0.136, 0.249), (0.971, 0.183), (2.167, 0.346)):
        b.box((0, 0, z), (0.066, 0.797, h), c, name="Panel")
    glass(b, (0, 0, 1.131), (1, 0, 0), 0.798, 1.927)
    b.box((0, 0, 1.098), (0.073, 0.821, 0.038), PALE, name="Warning strip")
    b.save(dynamic=True)


def platformdoors():
    leaf(True)


def rollingdoors():
    leaf(False)


def stations():
    b = Block("Incline", "Mikan")
    for i, t in enumerate((LOW, PEAK)):
        h = HIGH if i else DOCK
        a = EAST if i else 24.471
        x = (a + LAND) / 2
        width = LAND - a
        edge = 3.362
        b.wall((x, -t, h - 0.152), (width, 2 * edge, 0.304), SLATE, 0.009, "Platform")
        b.box((x, -t, h - 0.026), (width - 0.007, 2 * edge - 0.004, 0.068), CROWN, name="Flags")
        b.box((LAND - 0.319, -t, h + 0.013), (0.271, 6.675, 0.011), PALE, name="Caution stripe")
        for j in range(34):
            b.disc((LAND - 0.313, -t - 3.167 + j * 0.192, h + 0.026), 0.037, 0.026, BRONZE, 8)
        if i:
            rail(b, EAST, t - edge, LAND, t - edge, h)
            rail(b, EAST, t + edge, LAND, t + edge, h)
            b.box((x, -t, h * 0.5 - 0.161), (width - 0.116, 6.543, h - 0.298), JADE, name="Head house")
            for s in (-1, 1):
                b.box((x, s * 3.26 - t, h * 0.5 - 0.062), (width, 0.106, h - 0.201), POLISH, name="Wing")
        else:
            flight(b, x, t - edge - 2.558, width, 2.558, h - 0.012, 0.012, 7)
            for side in (-1, 1):
                b.box(
                    (x + side * (width - 0.084) / 2, -t + edge + 1.278, 0.288),
                    (0.115, 2.557, 0.554),
                    SLATE,
                    name="Cheek",
                )
            rail(b, a + 0.056, t - edge, a + 0.056, t + edge, h)
            rail(b, a + 0.056, t + edge, LAND, t + edge, h)
            b.wall((x, -t, 0.426), (width - 0.083, 6.656, 0.843), JADE, name="Masonry")
            b.box((x, -t + edge + 0.072, h + 3.178), (width, 0.208, 0.847), PINE, 0.014, "Palm")
            b.label_face(
                "Route", (x, -t + edge + 0.182, h + 3.172), (0, 1, 0), 3.289, 0.717, kind="Glow", color="dfd4af"
            )
        for s in (-1, 1):
            y = s * 2.147 - t
            p = LAND - 0.082
            b.barrier((p, y, h + 1.331), (0.158, 2.424, 2.69))
            b.box((p - 0.039, y, h + 0.394), (0.097, 2.426, 0.788), PINE, name="Apron")
            for dy in (0.954, 2.003, 3.289):
                b.box((p - 0.039, s * dy - t, h + 1.377), (0.109, 0.102, 2.753), BRONZE, name="Post")
            for dz in (0.798, 1.202, 2.638):
                b.box((p, y, h + dz), (0.116, 2.421, 0.082), PEEL, name="Rail")
            glass(b, (p, y, h + 1.758), (-1, 0, 0), 2.398, 1.796)
            b.label_face("Train0", (p - 0.099, y, h + 0.416), (-1, 0, 0), 1.896, 0.468)
            for xx in (24.637, LAND - 0.298):
                y1 = -t + s * 3.165
                b.wall((xx, y1, h + 1.818), (0.176, 0.178, 3.627), PINE, 0.012, "Post")
                b.disc((xx, y1, h + 0.11), 0.167, 0.208, BRASS, 12)
                b.disc((xx, y1, h + 3.318), 0.176, 0.141, IVORY, 12)
                b.rod((xx, y1, h + 2.971), (xx, y1 - 0.491 * s, h + 3.529), 0.049, BRONZE, "Stay", 7)
        b.box((LAND - 0.1, -t, h + 2.871), (0.147, 6.735, 0.407), CAST, name="Portal")
        b.label_face("Stop" + str(i), (LAND - 0.183, -t, h + 2.88), (-1, 0, 0), 1.756, 0.373, kind="Glow")
        b.label_face("Stop" + str(i), (LAND - 0.019, -t, h + 2.88), (1, 0, 0), 1.756, 0.373)
        b.box((28.166, -t, h + 3.661), (7.76, 7.223, 0.239), PINE, 0.062, "Roof")
        for k in range(-5, 6):
            b.box((28.166, -t + k * 0.703, h + 3.807), (7.655, 0.083, 0.09), PEEL, name="Seam")
            b.box((26.166, -t + k * 0.672, h + 3.501), (3.442, 0.061, 0.135), BROWN, name="Beam")
        b.box((26.211, -t, h + 3.436), (0.291, 5.993, 0.073), LAMP, name="Buttermilk")
        b.box((24.199, -t, h + 3.212), (0.23, 3.024, 0.888), PINE, 0.026, "Sign")
        b.label_face("Route", (24.074, -t, h + 3.211), (-1, 0, 0), 2.926, 0.821)
        b.label_face("Stop" + str(i), (24.326, -t, h + 3.211), (1, 0, 0), 2.826, 0.781)
        b.lamp((26.411, -t, h + 2.866), 172, 4.8)
    b.save(poses=BASE, shadow=True)


def railway():
    b = Block("Rack", "Mikan")
    first = LOW - 3.365
    last = PEAK + 3.365
    angle = atan2(HIGH - DOCK, PEAK - LOW)

    def z(t):
        return DOCK - OFFSET + (t - LOW) * RATIO

    def track(x, w, d, thickness, depth, skin, name):
        mid = (first + last) * 0.5
        b.box(
            (CARX + x, -mid, z(mid) + depth),
            (w, (last - first + d) / cos(angle), thickness),
            skin,
            name=name,
            rot=(-degrees(angle), 0, 0),
        )

    for s in (-1, 1):
        track(s * 1.178, 0.284, 0, 0.563, -0.516, PINE, "Girder")
        track(s * 0.685, 0.17, 0, 0.057, -0.171, BLACK, "Foot")
        track(s * 0.685, 0.071, 0, 0.132, -0.089, CAST, "Rail")
        track(s * 0.685, 0.101, 0, 0.052, -0.025, CHROME, "Head")
        track(s * 0.114, 0.051, 0, 0.052, -0.033, BLACK, "Cable")
    for i in range(63):
        t = first + (last - first) * i / 62
        b.box((CARX, -t, z(t) - 0.251), (2.883, 0.183, 0.151), SLEEPER, name="Tie", rot=(-degrees(angle), 0, 0))
        for x in (-0.841, 0.841):
            b.box(
                (CARX + x, -t, z(t) - 0.151),
                (0.144, 0.184, 0.069),
                BLACK,
                name="Cleat",
                rot=(-degrees(angle), 0, 0),
            )
    for i in range(10):
        t = LOW + 3.847 * i
        height = z(t) - 0.687
        if height < 0.1:
            continue
        b.box((CARX, -t, height - 0.112), (3.114, 0.643, 0.396), SLATE, 0.024, "Cap", segs=1)
        for s in (-1, 1):
            x = CARX + s * 1.166
            b.box((x, -t, height * 0.5), (0.327, 0.327, height), PINE, name="Pier")
            b.box((x, -t, 0.256), (0.526, 0.529, 0.531), SLATE, 0.027, "Boot", segs=1)
            b.box((x, -t, 0.577), (0.433, 0.432, 0.187), IVORY, name="Collar")
            if i >= 3:
                b.rod((x, -t, 0.574), (CARX - s * 1.166, -t, height - 0.266), 0.076, CAST, "X brace")
    # Fixed guards around the well, stopping at the two platform openings.
    rail(b, 31.977, first, 31.977, last, 0.012)
    for t in (first, last):
        rail(b, LAND, t, 31.977, t, 0.012)
    rail(b, LAND, LOW + 3.362, LAND, PEAK - 3.362, 0.012)
    rail(b, LAND, PEAK - 3.362, LAND, last, 0.012)
    # The perimeter is solid. Keep the moving deck and both thresholds free.
    b.barrier((LAND, -(first + LOW + 3.362) / 2, 0.5), (0.137, 6.722, 1.016))
    for i, t in enumerate((LOW - 3.275, PEAK + 3.275)):
        h = DOCK if i == 0 else HIGH
        for x in (28.093, 31.689):
            b.box((x, -t, (h + 3.522) * 0.5), (0.172, 0.18, h + 3.619), PINE, 0.022, "Portal", segs=1)
        centre = -(LOW if i == 0 else PEAK)
        b.box((31.765, centre, (h + 0.733) * 0.5), (0.178, 6.571, h + 0.761), JADE, name="Apron")
        for z, d, c in (
            (h + 0.778, 0.106, TEAK),
            (h + 3.229, 0.667, PINE),
            (h + 2.88, 0.071, BRASS),
            (0.277, 0.54, SOOT),
        ):
            b.box((31.765, centre, z), (0.241, 6.615, d), c, name="Cornice")
        for j in range(-2, 3):
            b.box((31.768, centre + 1.61 * j, h + 1.811), (0.179, 0.118, 3.536), IVORY, name="Pier")
            if i:
                b.box((31.884, centre + 1.61 * j, h * 0.5), (0.171, 0.212, h + 0.391), PINE, name="Pilaster")
        b.label_face(
            "Train" + str(i), (31.903, centre, h + 3.217), (1, 0, 0), 3.084, 0.577, kind="Glow", color="d5aa84"
        )
        if i:
            for z in (1.081, 7.709, 8.502):
                b.box((31.914, centre, z), (0.13, 6.63, 0.207), PEEL, name="Band")
            for j in range(2):
                y = centre + 1.61 * (1 if j else -1)
                b.box((32.063, y, 4.414), (0.128, 3.084, 4.648), BRASS, 0.018, "Print")
                b.chart = "Journey"
                b.label_face("Print" + str(4 if j else 5), (32.139, y, 4.414), (1, 0, 0), 2.918, 4.413)
            b.chart = "Mikan"
        b.box((CARX, -t + (1 if not i else -1) * 0.116, h + 0.797), (3.064, 0.067, 0.776), IVORY, name="Frame")
        b.label_face(
            "Route", (CARX, -t + (0.158 if not i else -0.158), h + 0.795), (0, -1 if i else 1, 0), 2.984, 0.687
        )
        b.box((CARX, -t, h + 0.617), (3.538, 0.139, 1.374), POLISH, name="Apron")
        for x in (-1.612, 0, 1.612):
            b.box((CARX + x, -t, h + 2.362), (0.083, 0.141, 2.372), TEAK, name="Fin")
        for s in (-1, 1):
            u = CARX + s * 0.793
            b.box((u, -t, h + 0.786), (1.492, 0.171, 0.831), PINE, name="Map")
            b.label_face(
                "Map" if i == 0 else "Notice",
                (u, -t + (0.096 if i else -0.096), h + 0.806),
                (0, 1 if i else -1, 0),
                1.423,
                0.717,
            )
    b.save(poses=BASE, shadow=True)
