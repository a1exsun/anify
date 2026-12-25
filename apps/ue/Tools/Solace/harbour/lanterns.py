"""The lantern street gateway and layered eaves of the hillside quarter."""

from math import pi, cos, sin, hypot
from mathutils import Vector
from atelier import Block, finish, metal, glow
from hill import C, Z, HIGH, FOOT, STEP, REST, RUN, PITCH, TOP, BASE, BRASS, BRONZE, CAST, PALE, BROWN, TEAK, CROWN

CELADON = metal("2a7469")
LACQUER = finish("oak", "b62b20")
DARK = finish("oak", "722416")
TWILIGHT = finish("render", "1d3740")
EAVES = ["38635a", "234b52", "325665", "306466"]
FIRE = "ec4624"
RICE = glow("ff9742")
MILK = "ffedd1"
CORD = "382837"
PAPER = "ffb038"


def roof(b, center, w, d, height, slate=EAVES, tile=0.264):
    """Hipped roof. The corners turn up as the panels fall away from the ridge."""
    x, y, z = center
    ridge = max(0.061, w - d)
    corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]

    def point(s, u, v):
        i, j = corners[s]
        a, c = corners[(s + 1) % 4]
        p = i + (a - i) * u
        q = j + (c - j) * u
        brim = 0.163 * (1 - v) ** 0.68 * (2 * u - 1) ** 6
        lift = height * v**1.69 + brim * min(d, 2.87)
        return Vector((x + p * (w * (1 - v) + ridge * v), y + q * d * (1 - v), z + lift))

    # One editable panel per side. Raised hip battens meet at turned ridge caps.
    for s in range(4):
        n = max(4, round(2 * (w if s % 2 == 0 else d) / tile))
        rows = max(4, round(d / 0.369))
        for k in range(4):
            points = []
            faces = []
            for i in range(k, n, 4):
                start = len(points)
                for j in range(rows + 1):
                    points.extend([point(s, u / n, j / rows) for u in [i, i + 1]])
                    if j:
                        p = start + j * 2
                        faces.append((p - 2, p - 1, p + 1, p))
            b.mesh(points, faces, slate[k], "Tile runs", False)
        eave = [point(s, i / n, 0) for i in range(n + 1)]
        b.tube(eave, 0.08, TWILIGHT, "Edge roll", 7)
        b.tube([p - Vector((0, 0, 0.118)) for p in eave], 0.075, DARK, "Fascia", 7)
        for i in range(0, n):
            pts = [point(s, (i + 0.5) / n, k / rows) for k in range(rows + 1)]
            b.tube(pts, 0.043, slate[(i + 2) % 4], "Round tile", 5)
            if i % 2 == 0:
                b.ball(pts[0], 0.065, BRONZE, "Nail", 6, 4)
        corner = [point(s, 0, j / rows) for j in range(rows + 1)]
        so = corner[0] + (corner[0] - corner[1]).normalized() * 0.231 + Vector((0, 0, 0.24))
        b.tube([so] + corner, 0.126, CELADON, "Hip", 8)
        b.ball(so, 0.129, BRASS, "Dew drop", 8, 5)
    b.rod((x - ridge - 0.243, y, z + height), (x + ridge + 0.243, y, z + height), 0.152, TWILIGHT, "Ridge", 9)
    for sign in (-1, 1):
        p = x + (ridge + 0.225) * sign
        b.disc((p, y, z + height + 0.101), 0.156, 0.263, CELADON, 8, r2=0.09)
        b.ball((p, y, z + height + 0.283), 0.097, BRASS, "Finial", 9, 5)
    b.box((x, y, z - 0.115), (w * 1.852, d * 1.833, 0.146), BROWN, name="Coffer")


def paper(b, x, y, z, s=1, mat=FIRE):
    b.spin(
        (x, y, z),
        [
            (r * s, h * s)
            for r, h in (
                (0.123, -0.346),
                (0.239, -0.276),
                (0.328, -0.128),
                (0.351, 0),
                (0.324, 0.151),
                (0.239, 0.271),
                (0.124, 0.336),
            )
        ],
        mat,
        "Shade",
        12,
    )
    for q in (-1, 1):
        b.disc((x, y, z + s * q * 0.347), s * 0.14, s * 0.096, BRONZE, 10, name="Cap")
        b.disc((x, y, z + s * q * 0.302), s * 0.191, s * 0.046, PALE, 10)
        b.disc((x, y, z + s * q * 0.19), s * 0.301, s * 0.014, DARK, 12)
    b.disc((x, y, z - s * 0.469), s * 0.018, s * 0.162, LACQUER, 6)
    b.disc((x, y, z - s * 0.674), s * 0.067, s * 0.291, DARK, 7, r2=0.017)
    b.disc((x, y, z - s * 0.538), s * 0.045, s * 0.044, BRASS, 8)


def gate():
    b = Block("LanternGate", "Mikan")
    t = 43.317
    h = 4.364
    for s in (-1, 1):
        x = C + s * 2.733
        b.barrier((x, -t, h * 0.5), (0.654, 0.665, h + 0.106))
        b.disc((x, -t, h * 0.5), 0.242, h, LACQUER, 16, name="Column")
        for p, r, q, m in (
            (0.164, 0.439, 0.29, CROWN),
            (0.338, 0.377, 0.109, BRONZE),
            (0.513, 0.317, 0.274, CROWN),
            (0.774, 0.272, 0.071, BRASS),
            (3.106, 0.26, 0.127, BRONZE),
            (3.207, 0.267, 0.064, PALE),
            (3.527, 0.319, 0.313, DARK),
        ):
            b.disc((x, -t, p), r, q, m, 12, name="Collar")
        for i in range(3):
            b.box(
                (x, -t, 3.671 + 0.147 * i),
                (1.149 + 0.44 * i, 0.576 + 0.323 * i, 0.137),
                DARK if i % 2 else TEAK,
                name="Bracket",
            )
            b.box((x, -t, 3.578 + 0.147 * i), (0.535 + 0.141 * i, 1.117 + 0.323 * i, 0.146), LACQUER, name="Block")
        for j in (-1, 1):
            b.rod((x, -t + j * 0.891, h + 0.031), (x, -t + j * 0.891, 3.516), 0.017, CORD, "Flex")
            paper(b, x, -t + j * 0.891, 3.152, 1.114, RICE)
            b.rod((x, -t + j * 0.238, 2.786), (x - s * 1.214, -t + j * 0.238, 3.886), 0.089, DARK, "Bracket")
    b.box((C, -t, 3.781), (7.463, 0.493, 0.461), LACQUER, 0.028, "Beam")
    b.box((C, -t, 4.18), (7.629, 0.614, 0.196), CELADON, name="Plate")
    for s in (-1, 1):
        b.box((C, -t + s * 0.425, 3.851), (3.292, 0.213, 1.012), TEAK, 0.048, "Sign")
        b.label_face("Stop1", (C, -t + s * 0.536, 3.863), (0, s, 0), 3.146, 0.916)
        b.box((C, -t + s * 0.547, 3.319), (3.229, 0.121, 0.049), BRASS, 0.01, "Bead")
    roof(b, (C, -t, h), 3.913, 1.32, 1.051)
    b.save(poses=BASE, shadow=True)


def strings():
    b = Block("Garlands")
    for k in range(3):
        y = -(FOOT + RUN + PITCH * k + 0.684)
        z = 0.012 + (k + 1) * STEP
        for s in (-1, 1):
            x = C + s * 3.785
            b.wall((x, y, z + 1.966), (0.226, 0.213, 3.912), LACQUER, 0.023, "Post")
            b.disc((x, y, z + 3.984), 0.183, 0.223, BRONZE, 9, r2=0.131)
            b.disc((x, y, z + 0.246), 0.25, 0.482, CAST, 9)
            b.disc((x, y, z + 0.498), 0.241, 0.057, BRASS, 9)
        for j in range(2):

            def mid(u):
                return (C + u * 3.79, y, z + 3.91 - 0.436 * (1 - u * u) + j * 0.131)

            b.tube([mid((i - 12) / 12) for i in range(25)], 0.021, CORD, "Cable", 6)
        for i in range(-5, 6):
            x, v, h = mid(i / 5.66)
            m = (PAPER, FIRE, MILK, FIRE)[(i + k + 8) % 4]
            paper(b, x, v, h - 0.512, 0.79, m)
            b.rod((x, v, h - 0.267), (x, v, h), 0.012, CORD, "Stem", 6)
    b.save(poses=BASE)
