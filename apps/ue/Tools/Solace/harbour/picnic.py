"""Enamel-panelled kitchens and folding tables at the foot of Lantern Hill."""

from math import sin, cos, pi
from atelier import Block, finish, metal, glow, tabletop
from street import Z
from pier import MAPLE
from marina import CHROME, BRASS, NAVY, TURQUOISE, BULB
from glasswalk import TERRACOTTA

FISH = (-8.218, -40.843, Z + 0.012)
CITRUS = (-8.218, -66.532, Z + 0.012)
WHITE = "fff4d6"
MILK = metal("fff5db")
INK = metal("203949")
GLASS = metal("395c6c")
DARK = "162530"
TYRE = "23242a"
RUBBER = "303136"
ORANGE = "ed592e"
ENAMEL = [metal("e24829"), metal("14a17c")]
CANVAS = [finish("cloth", "df4519"), finish("cloth", "15977b")]
OLIVE = metal("dedf4b")
SUB = metal("ffe3bc")


def wheel(b, x, y, s, body):
    z = 0.397
    b.disc((x, y, z), 0.397, 0.226, TYRE, 28, (0, 90, 0), "Tyre", 0.058)
    for r, h, u, c in [
        (0.303, 0.019, 0.11, RUBBER),
        (0.279, 0.026, 0.127, CHROME),
        (0.237, 0.029, 0.138, MILK),
        (0.178, 0.03, 0.149, body),
        (0.117, 0.048, 0.176, CHROME),
    ]:
        b.disc((x + s * u, y, z), r, h, c, 20, (0, 90, 0), "Hub", 0.007)
    for j in range(8):
        a = j * pi / 4
        b.disc((x + s * 0.154, y + 0.211 * sin(a), z + 0.211 * cos(a)), 0.021, 0.011, DARK, 8, (0, 90, 0), "Slot")
    for j in range(5):
        a = j * pi * 0.4
        b.disc((x + s * 0.173, y + 0.15 * sin(a), z + 0.15 * cos(a)), 0.013, 0.026, BRASS, 6, (0, 90, 0), "Nut")
    b.tube(
        [(x + s * 0.078, y + 0.458 * cos(q * pi / 24), z + 0.458 * sin(q * pi / 24)) for q in range(25)],
        0.049,
        MILK,
        "Wheel arch",
        8,
    )


def cab(b, j):
    paint = ENAMEL[j]
    n = str(j)
    b.barrier((0, 0, 1.239), (2.086, 5.473, 2.478))
    b.box((0, 0, 0.331), (1.618, 5.197, 0.293), INK, 0.117, "Frame")
    b.box((0, 0, 0.802), (1.824, 5.362, 0.839), paint, 0.192, "Body", segs=4)
    for s in [-1, 1]:
        for y in [-1.631, 1.685]:
            wheel(b, s * 0.994, y, s, paint)
        for y, d in [(-2.378, 0.482), (0.027, 2.218), (2.381, 0.384)]:
            b.box((s * 0.946, y, 0.679), (0.169, d, 0.471), paint, 0.061, "Skirt")
        for y in [-1.631, 1.685]:
            b.box((s * 0.943, y, 0.692), (0.131, 0.997, 0.41), TYRE, 0.172, "Inset", segs=4)
        b.box((s * 0.918, 0, 1.029), (0.256, 5.181, 0.341), paint, 0.076, "Valance")
        b.box((s * 0.951, 0, 1.164), (0.218, 5.136, 0.073), CHROME, 0.031, "Belt")
        # Ribbed kickplates and side lights.
        for h in [0.478, 0.564, 0.649]:
            b.box((s * 1.034, 0, h), (0.019, 2.001, 0.021), SUB, 0.005, "Flute")
        b.box((0, s * 2.649, 0.501), (2.137, 0.228, 0.184), CHROME, 0.061, "Bumper")
        b.box((0, s * 2.718, 0.586), (0.561, 0.108, 0.318), INK, 0.026, "Licence")
        b.label_face("Tag" + n, (0, s * 2.774, 0.586), (0, s, 0), 0.514, 0.256)
        for w in [-0.911, 0.911]:
            b.box((w, s * 2.706, 0.482), (0.106, 0.166, 0.229), INK, 0.031, "Guard")
        b.box((s * 1.04, 1.712, 1.209), (0.071, 1.311, 0.358), MILK, 0.027, "Door")
        b.box((s * 1.026, 1.712, 1.672), (0.119, 1.332, 0.727), INK, 0.057, "Bead")
        b.box((s * 1.067, 1.71, 1.691), (0.041, 1.235, 0.603), GLASS, 0.019, "Quarter glass")
        b.box((s * 1.086, 2.035, 1.691), (0.022, 0.032, 0.611), MILK, name="Divide")
        b.box((s * 1.092, 1.34, 1.239), (0.055, 0.189, 0.042), CHROME, 0.016, "Handle")
        b.rod((s * 1.08, 2.267, 1.448), (s * 1.273, 2.312, 1.532), 0.022, CHROME, "Stay")
        b.box((s * 1.254, 2.312, 1.616), (0.16, 0.083, 0.237), paint, 0.041, "Mirror")
        b.box((s * 1.254, 2.266, 1.616), (0.134, 0.016, 0.197), CHROME, 0.006, "Rearview")
        for r, h, u, c in [(0.181, 0.061, 2.656, INK), (0.163, 0.052, 2.693, CHROME), (0.134, 0.031, 2.731, BULB)]:
            b.disc((s * 0.751, u, 0.914), r, h, c, 24, (90, 0, 0), "Headlamp", 0.006)
        b.box((s * 0.751, 2.672, 1.172), (0.209, 0.067, 0.061), glow("ffaa41"), 0.021, "Indicator")
        b.box((s * 0.787, -2.68, 0.901), (0.132, 0.098, 0.369), INK, 0.039, "Tail")
        for k in [0, 1, 2]:
            b.box(
                (s * 0.787, -2.737, 0.795 + 0.105 * k),
                (0.108, 0.032, 0.088),
                [MILK, ORANGE, "ad2114"][k],
                0.013,
                "Lens",
            )
    b.box((0, 1.738, 1.586), (2.068, 1.79, 1.011), MILK, 0.161, "Cab", segs=4)
    b.box((0, 1.711, 2.129), (2.202, 2.04, 0.209), paint, 0.095, "Visor", segs=4)
    b.box((0, 2.611, 1.674), (1.883, 0.146, 0.747), INK, 0.059, "Frame")
    b.box((0, 2.655, 1.681), (1.772, 0.076, 0.656), GLASS, 0.033, "Screen")
    b.box((0, 2.694, 1.686), (0.036, 0.019, 0.663), MILK, 0.008, "Divider")
    for s in [-1, 1]:
        b.rod((s * 0.14, 2.706, 1.31), (s * 0.304, 2.706, 1.435), 0.014, INK)
        b.rod((s * 0.132, 2.707, 1.408), (s * 0.742, 2.707, 1.514), 0.018, DARK)
    b.box((0, 2.681, 0.932), (0.843, 0.066, 0.348), INK, 0.032, "Intake")
    for k in range(5):
        b.box((0, 2.723, 0.811 + 0.059 * k), (0.792, 0.027, 0.026), CHROME, 0.007, "Grille")
    b.disc((0, 2.735, 0.948), 0.164, 0.066, CHROME, 24, (90, 0, 0), "Badge")
    b.roundel("Seal" + n, (0, 2.771, 0.948), (0, 1, 0), 0.15)


def concession(j):
    name = ["Haddock", "Calamansi"][j]
    b = Block(name, "Picnic")
    p = ENAMEL[j]
    t = str(j)
    cab(b, j)
    y = -0.85
    b.box((0, y, 2.466), (2.248, 3.832, 0.239), MILK, 0.108, "Cap", segs=3)
    b.box((0, y, 2.374), (2.257, 3.811, 0.11), p, 0.046, "Gutter")
    b.box((0.986, y, 1.745), (0.153, 3.646, 1.212), MILK, 0.042, "Wall")
    for u in [-2.58, 0.913]:
        b.box((0, u, 1.741), (2.107, 0.185, 1.228), MILK, 0.051, "Wall")
    b.box((0, y, 1.169), (2.089, 3.586, 0.134), CHROME, 0.031, "Steel")
    for s in [-1, 1]:
        b.box((s * 1.014, y, 2.211), (0.12, 3.666, 0.286), p, 0.037, "Fascia")
        for v in [-2.567, 0.899]:
            b.box((s * 1.031, v, 1.628), (0.093, 0.161, 0.96), p, 0.022, "Post")
        b.box((s * 1.012, y, 2.866), (0.112, 2.732, 0.718), p, 0.036, "Sign")
        b.label_face("Kitchen" + t, (s * 1.071, y, 2.866), (s, 0, 0), 2.641, 0.656, kind="Glow", color="fff2ca")
        for k in range(5):
            b.disc((s * 0.866, -2.692, 1.694 + k * 0.121), 0.023, 0.121, CHROME, 8, (0, 90, 0), "Hinge")
        b.box((s * 0.771, -2.706, 1.781), (0.144, 0.048, 1.089), p, 0.021, "Batten")
    b.box((0, -2.701, 1.782), (1.387, 0.094, 1.143), INK, 0.046, "Frame")
    b.label_face("Cart" + t, (0, -2.752, 1.781), (0, -1, 0), 1.11, 1.109)
    b.roundel("Seal" + t, (1.066, y, 1.717), (1, 0, 0), 0.403)
    b.box((-1.194, y, 1.126), (0.543, 3.661, 0.113), MAPLE, 0.026, "Counter")
    b.barrier((-1.22, y, 0.813), (0.448, 3.651, 0.783))
    b.box((-1.071, y, 0.929), (0.061, 1.529, 0.364), MILK, 0.021, "Skirt")
    b.label_face("Rail" + t, (-1.106, y, 0.929), (-1, 0, 0), 1.388, 0.341)
    for v in [-2.523, 0.847]:
        b.rod((-1.08, v, 1.766), (-1.876, v, 2.052), 0.026, CHROME)
        b.rod((-1.08, v, 2.238), (-1.876, v, 2.052), 0.026, CHROME)
    for k in range(15):
        v = y + (k - 7) * 0.247
        c = CANVAS[j] if k % 2 == 0 else WHITE
        b.box((-1.501, v, 2.221), (0.973, 0.247, 0.047), c, 0.006, "Stripe", rot=(0, -16, 0), segs=1)
        b.box((-1.958, v, 2.031), (0.043, 0.246, 0.123), c, 0.014, "Drape")
        b.disc((-1.957, v, 1.971), 0.12, 0.042, c, 16, (0, 90, 0), "Scallop")
    provisions(b, j)
    b.save(poses=[[FISH, CITRUS][j]], shadow=True)


def vans():
    for j in [0, 1]:
        concession(j)


def provisions(b, j):
    t = str(j)
    for s in [-1, 1]:
        b.box((0.519, -0.838 + s * 0.794, 1.528), (0.751, 1.524, 0.591), INK, 0.011, "Panel")
        for i in [-1, 1]:
            y = -0.838 + s * 0.794 + i * 0.369
            b.box((0.149, y, 1.529), (0.072, 0.704, 0.511), CHROME, 0.019, "Cupboard")
            b.box((0.103, y, 1.666), (0.035, 0.312, 0.035), INK, 0.009, "Handle")
    b.box((0.487, -0.838, 1.84), (0.847, 3.296, 0.057), MILK, 0.011, "Ledge")
    b.box((0, -0.838, 2.333), (0.124, 2.609, 0.029), BULB, 0.008, "Light")
    for k in range(9):
        y = -2.121 + k * 0.319
        c = [ENAMEL[0], ENAMEL[1], OLIVE][k // 3]
        b.disc((0.359, y, 1.989), 0.101, 0.232, c, 14, name="Tin", bevel=0.01)
        b.label_face("Name" + t, (0.254, y, 1.997), (-1, 0, 0), 0.142, 0.107)
        b.disc((0.359, y, 2.114), 0.111, 0.043, MILK, 14, name="Cap")
    b.box((-0.903, -2.081, 1.626), (0.057, 0.712, 0.768), NAVY, 0.013, "Frame")
    b.label_face("Cart" + t, (-0.934, -2.081, 1.626), (-1, 0, 0), 0.683, 0.691, kind="Glow", color="ffeab8")
    b.box((-0.639, 0.469, 1.304), (0.422, 0.51, 0.144), INK, 0.029, "Till")
    b.box((-0.645, 0.469, 1.434), (0.281, 0.456, 0.199), MILK, 0.049, "Till")
    b.box((-0.638, 0.469, 1.618), (0.071, 0.397, 0.198), INK, 0.024, "Display")
    b.label_face("Rail" + t, (-0.676, 0.469, 1.622), (-1, 0, 0), 0.379, 0.093)
    for k in [-1, 0, 1]:
        y = -0.639 + k * 0.569
        b.box((-0.656, y, 1.269), (0.486, 0.51, 0.079), CHROME, 0.032, "Sink")
        b.box((-0.656, y, 1.298), (0.423, 0.462, 0.024), INK, 0.011, "Well")
        if j:
            for a in [-1, 0, 1]:
                for q in [-1, 0, 1]:
                    x = -0.656 + 0.124 * a
                    v = y + 0.134 * q
                    z = 1.342 + 0.034 * (1 - abs(a * q))
                    b.ball((x, v, z), 0.072, ["9fbe37", "ff9414", "ffca46"][k + 1], "Fruit", 10, 6)
                    b.rod((x, v, z + 0.065), (x + 0.034, v, z + 0.085), 0.013, "396531", sides=6)
        else:
            for a in [-1, 0, 1]:
                b.box((-0.656 + 0.136 * a, y, 1.354), (0.111, 0.403, 0.127), "e79a34", 0.042, "Fillet", segs=2)
                b.box(
                    (-0.673 + 0.136 * a, y + 0.096, 1.407), (0.056, 0.105, 0.031), "fbc05b", 0.014, "Crust", segs=1
                )
        # Samples on the fold-down counter.
        u = -1.243
        if j:
            b.disc((u, y, 1.289), 0.068, 0.212, ["b8d642", "f79120", "ffde48"][k + 1], 18, r2=0.087, name="Soda")
            b.disc((u, y, 1.401), 0.094, 0.024, MILK, 18, name="Cover")
            b.rod((u, y, 1.381), (u + 0.008, y + 0.062, 1.548), 0.008, ENAMEL[0], "Straw", 7)
            b.disc((u, y - 0.068, 1.421), 0.052, 0.018, "8caf39", 14, (0, 90, 0), "Twist")
            b.disc((u - 0.01, y - 0.068, 1.421), 0.044, 0.003, "edf272", 14, (0, 90, 0), "Pulp")
        else:
            b.disc((u, y, 1.252), 0.079, 0.143, ENAMEL[0], 8, r2=0.114, name="Chips")
            for i in range(17):
                a = i * 2.4
                r = 0.019 * (i**0.5)
                b.box(
                    (u + r * cos(a), y + r * sin(a), 1.342 + 0.036 * cos(a * 5)),
                    (0.019, 0.019, 0.154),
                    "ffd865" if i % 3 else "e79a29",
                    0.003,
                    "Fry",
                    rot=(9 * sin(a), 11 * cos(a), i * 19),
                    segs=1,
                )
        b.roundel(
            "Seal" + t,
            (u - 0.106 if not j else u - 0.084, y, 1.258 if not j else 1.314),
            (-1, 0, 0),
            0.047,
            sides=12,
        )


def picnic():
    b = Block("PicnicSet", "Picnic")
    b.barrier((0, 0, 0.393), (2.137, 2.128, 0.829))
    for s in (-1, 1):
        # Two A-frame ends with chamfered feet.
        y = s * 0.802
        for t in (-1, 1):
            b.box((t * 0.447, y, 0.367), (0.132, 0.109, 0.862), TERRACOTTA, 0.012, "Leg", rot=(0, -32 * t, 0))
            b.box((t * 0.668, y, 0.037), (0.17, 0.139, 0.074), INK, 0.012, "Shoe")
        b.box((0, y, 0.335), (2.156, 0.131, 0.123), INK, 0.011, "Tie")
        b.box((0, y, 0.694), (1.141, 0.131, 0.124), INK, 0.011, "Frame")
        for x in [-0.521, 0.521]:
            b.disc((x, y + s * 0.067, 0.335), 0.035, 0.014, CHROME, 8, (90, 0, 0), "Bolt")
    for x in [-1, -0.798, -0.412, -0.206, 0, 0.206, 0.412, 0.798, 1]:
        h = 0.445 if abs(x) > 0.51 else 0.779
        tabletop(b.box((x, 0, h), (0.192, 2.284, 0.084), MAPLE, 0.014, "Slat"), 0.147)
        for s in [-1, 1]:
            b.disc((x, s * 0.801, h + 0.043), 0.014, 0.005, BRASS, 8, name="Rivet")
    b.disc((0, 0, 1.379), 0.046, 2.75, INK, 12, name="Stem")
    b.disc((0, 0, 0.844), 0.094, 0.059, BRASS, 12, name="Foot")
    for j in range(12):
        t = pi * j / 6
        pts = []
        fs = []
        for i in range(6):
            u = i / 5
            n = t + pi / 6 * u
            a = 1 - 0.087 * sin(u * pi)
            z = -0.081 * sin(pi * u)
            for r, h in [(0.024, 2.988), (0.726, 2.796), (1.371, 2.469), (1.533, 2.297), (1.533, 2.166 + z)]:
                pts.append((r * a * cos(n), r * a * sin(n), h + z * r * 0.278))
            for k in range(4):
                idx = i * 5 + k
                if i:
                    fs.extend([(idx - 5, idx - 4, idx + 1, idx), (idx, idx + 1, idx - 4, idx - 5)])
        b.mesh(pts, fs, WHITE if j % 2 else CANVAS[1], "Canopy", True)
        b.rod((0, 0, 2.469), (0.891 * cos(t), 0.891 * sin(t), 2.69), 0.013, BRASS, sides=6)
        b.tube(pts[:4], 0.016, BRASS, "Ribs", 6)
    b.ball((0, 0, 2.996), 0.084, BRASS, "Finial")
    b.barrier((0, 0, 1.56), (0.101, 0.101, 2.931))
    # The order holder has a card on each side.
    for s in [-1, 1]:
        y = s * 0.637
        b.box((0, y, 0.848), (0.102, 0.218, 0.052), NAVY, 0.014, "Stand")
        b.box((0, y, 0.983), (0.018, 0.212, 0.227), MILK, name="Card")
        for t in [-1, 1]:
            b.roundel("Seal" + str(int(s > 0)), (0.011 * t, y, 0.981), (t, 0, 0), 0.092, sides=20)
        for k in range(2):
            b.disc((0.143, y + 0.128 * k - 0.061, 0.873), 0.042, 0.106, MILK if k else INK, 10, name="Salt")
            b.disc((0.143, y + 0.128 * k - 0.061, 0.948), 0.044, 0.043, CHROME, 10, name="Cap", r2=0.031)
    b.save(poses=[(-8.565, -y, Z + 0.012) for y in [47.592, 51.592, 59.774, 74.137, 78.137]], shadow=True)


def friezes():
    b = Block("Tessera", "Flotilla")
    for i, (y, h, w) in enumerate([(-74.82, 4.151, 13.872), (-57.342, 2.661, 6.99)]):
        b.wall((-6.258, y, h), (0.131, w + 0.294, w * 0.5 + 0.291), INK, 0.024, "Backing")
        b.label_face("Mural" + str(i), (-6.335, y, h), (-1, 0, 0), w, w * 0.5)
        for s in [-1, 1]:
            b.box((-6.328, y + s * (w * 0.5 + 0.065), h), (0.106, 0.119, w * 0.5 + 0.241), BRASS, 0.009, "End band")
            b.box((-6.328, y, h + s * (w * 0.25 + 0.065)), (0.106, w + 0.036, 0.119), BRASS, 0.009, "Frame")
            for t in [-1, 1]:
                b.disc(
                    (-6.389, y + s * (w * 0.5 + 0.067), h + t * (w * 0.25 + 0.065)),
                    0.044,
                    0.021,
                    CHROME,
                    10,
                    (0, 90, 0),
                    "Stud",
                )
        for j in [-1, 0, 1]:
            v = y + j * w * 0.339
            a = h + w * 0.25 + 0.146
            b.rod((-6.157, v, a), (-6.923, v, a + 0.097), 0.036, NAVY)
            b.box((-6.887, v, a + 0.103), (0.211, 0.817, 0.148), NAVY, 0.026, "Hood")
            b.box((-6.872, v, a + 0.029), (0.163, 0.734, 0.017), BULB, 0.006, "Glass")
    b.save(poses=[(0, 0, Z)])
