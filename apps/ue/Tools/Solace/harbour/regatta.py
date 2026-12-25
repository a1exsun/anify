"""Cape Sailing Club. Level boarding deck, a through-hall and a race terrace."""

from math import cos, sin, pi
from atelier import Block, finish, metal, tabletop
from marina import CLUB, CHROME, NAVY, TURQUOISE, BRASS, BULB, INK, TEAL, guard
from hill import flight
from street import fill
from shopfront import glass
from pier import MAPLE, WOOD

X = 6.432
N = -6.992
S = 4.435
ROOF = 4.2
U = 6.717
E = S + 0.452
F = N - 0.28
LAND = -7.636
TURN = -4.80
OUTER = 8.041
NAVAL = finish("oak", "1a3751")
SEAFOAM = finish("oak", "4a9c99")
PAINT = finish("render", "fff4db")
DEEP = finish("oak", "195154")
SALMON = finish("cloth", "f15232")
SAFFRON = finish("cloth", "ffc540")
CREAM = finish("cloth", "fff9de")
STEEL = metal("536d7a")
ROPE = "e8c077"


def shell():
    b = Block("Boathouse", "Keel")
    for s in (-1, 1):
        x = s * X
        for j, (a, c) in enumerate([(N, -1.546), (1.546, S)]):
            y = (c + a) / 2
            span = c - a
            b.wall((x, y, 0.479), (0.209, span, 0.958), DEEP, 0.01, "Wainscot")
            b.box((x, y, 0.989), (0.284, span, 0.076), MAPLE, 0.009, "Sill")
            b.barrier((x, y, 2.176), (0.182, span, 2.481))
            glass(b, (x, y, 2.196), (s, 0, 0), span, 2.483)
            panes = 5 if j == 0 else 3
            for i in range(panes + 1):
                b.box((x, a + i * span / panes, 2.089), (0.187, 0.077, 2.854), NAVAL, name="Pane")
            for h in [1.514, 2.991, 3.485]:
                b.box((x, y, h), (0.179, span, 0.086), NAVAL, name="Bar")
            b.box((x, y, 3.668), (0.226, span, 0.371), PAINT, name="Frame")
            for k in range(panes * 2):
                b.box(
                    (x + s * 0.111, a + (k + 0.5) * span / (panes * 2), 0.46),
                    (0.041, 0.409, 0.829),
                    SEAFOAM,
                    name="Panel",
                )
        for sign in (-1, 1):
            p = sign * 1.546
            b.wall((x, p, 1.928), (0.361, 0.328, 3.876), NAVAL, 0.022, "Pier")
            for h in [0.156, 0.358, 2.991, 3.468]:
                b.box((x, p, h), (0.406, 0.398, 0.107), BRASS, 0.016, "Ferrule", segs=1)
            # Folding leaves parked against the reveals.
            b.barrier((x - s * 0.837, p, 1.396), (1.466, 0.114, 2.798))
            glass(b, (x - s * 0.837, p, 1.911), (0, sign, 0), 1.457, 1.778)
            for h in [1.047, 2.799]:
                b.box((x - s * 0.837, p, h), (1.457, 0.088, 0.083), NAVAL, name="Rail")
            for d in [0.146, 0.822, 1.535]:
                b.box((x - s * d, p, 1.883), (0.097, 0.093, 1.812), NAVAL, name="Stile")
            b.box((x - s * 0.837, p, 0.538), (1.451, 0.106, 1.043), DEEP, name="Door")
            b.rod(
                (x - s * 1.348, p - sign * 0.076, 0.868),
                (x - s * 1.348, p - sign * 0.076, 1.449),
                0.035,
                BRASS,
                "Pull",
            )
            b.disc((x + s * 0.247, p, 2.528), 0.123, 0.437, BULB, 12, bevel=0.023)
            for h in [2.341, 2.728]:
                b.box((x + s * 0.186, p, h), (0.416, 0.254, 0.083), NAVY, 0.01, "Lamp")
        b.box((x + s * 0.212, 0, 3.352), (0.266, 4.991, 1.221), NAVAL, 0.051, "Plaque")
        b.label_face("Cape", (x + s * 0.349, 0, 3.352), (s, 0, 0), 4.676, 1.162, kind="Glow", color="efdab7")
        for y in [N, S]:
            b.disc((x, y, 1.981), 0.223, 3.986, PAINT, 14, name="Tower")
            for h in [0.352, 3.488, 3.739]:
                b.disc((x, y, h), 0.264, 0.139, TURQUOISE, 14, name="Drum")
    for y, s in [(N, -1), (S, 1)]:
        b.wall((0, y, 1.976), (2 * X, 0.202, 3.954), PAINT, name="Plaster")
        for k in range(-3, 4):
            x = k * 1.789
            b.box((x, y, 1.938), (0.124, 0.304, 3.894), NAVAL, name="Stud")
            p = x + 0.858
            if k != 3:
                b.disc((p, y + s * 0.102, 2.129), 0.569, 0.196, NAVY, 24, (90, 0, 0), "Porthole")
                b.disc((p, y + s * 0.209, 2.129), 0.503, 0.092, BRASS, 24, (90, 0, 0), "Porthole")
                b.disc((p, y + s * 0.259, 2.129), 0.452, 0.077, STEEL, 24, (90, 0, 0), "Porthole")
        for h in [0.197, 1.196, 3.611]:
            b.box((0, y, h), (2 * X, 0.324, 0.173), DEEP, name="Rail")
    for y in [-4.49, -1.18, 2.167]:
        b.box((0, y, 3.796), (12.811, 0.216, 0.283), NAVAL, name="Tie")
        for x in [-3.886, 0, 3.886]:
            b.disc((x, y, 3.632), 0.069, 0.322, BRASS, 10)
            b.disc((x, y, 3.496), 0.294, 0.146, NAVY, 16, r2=0.152)
            b.disc((x, y, 3.416), 0.237, 0.036, BULB, 16)
    for x in (-2.284, 2.284):
        b.lamp((x, -1.186, 2.776), 198, 6.68, (1, 0.906, 0.767))
    b.save(poses=CLUB, shadow=True)


def terrace():
    b = Block("Committee", "Coast")
    for a, u, t, v in [(-U, U, F, E), (LAND, TURN, E, OUTER)]:
        p = ((a + u) * 0.5, (t + v) * 0.5)
        b.wall((*p, ROOF - 0.136), (u - a, v - t, 0.272), PAINT, 0.016, "Slab")
        fill(b, a, t, u, v, ROOF + 0.006, WOOD, "Boards", 2.256)
        for y in [t, v]:
            b.box((p[0], y, ROOF - 0.117), (u - a, 0.128, 0.186), NAVAL, name="Deck edge")
        for x in [a, u]:
            b.box((x, p[1], ROOF - 0.117), (0.131, v - t, 0.194), NAVAL, name="Facing")
    for x in [LAND + 0.291, TURN - 0.222]:
        b.wall((x, OUTER - 0.22, 1.973), (0.312, 0.312, 3.971), PAINT, 0.019, "Pier")
    b.wall((TURN - 0.113, 6.489, 2.006), (0.17, 2.389, 4.001), NAVAL, name="Supports")
    for x, y, u, v in [
        (-U, F, U, F),
        (-U, F, -U, E),
        (U, F, U, E),
        (TURN, E, U, E),
        (LAND, E, -U, E),
        (LAND, E, LAND, OUTER),
        (LAND, OUTER, TURN, OUTER),
        (TURN, E, TURN, 5.346),
        (TURN, 7.633, TURN, OUTER),
    ]:
        guard(b, (x, y, ROOF), (u, v, ROOF), 1.031, 1.726)
    b.save(poses=CLUB, shadow=True)
    b = Block("Chandlery")
    flight(b, -6.49, TURN, 2.416, 9.6, ROOF, 0, 24)
    b.save(poses=[(*CLUB[0], -90, 1)])


def signal(b, x, y, z, span, m):
    """A halyard with swallowtail flags in changing club colours."""

    def at(t):
        return (x + t * span, y + 0.053 * sin(t * pi * 2), z - 0.824 * sin(pi * t))

    b.tube([at(j / 24) for j in range(25)], 0.017, ROPE, "Halyard", 6)
    for k in range(17):
        t = (k + 0.5) / 17
        u, v, h = at(t)
        a, c = at(t - 0.023), at(t + 0.023)
        b.mesh(
            [
                a,
                c,
                (u + 0.121, v + 0.124, h - 0.613),
                (u + 0.076, v + 0.073, h - 0.491),
                (u - 0.081, v + 0.147, h - 0.617),
            ],
            [(0, 1, 2, 3, 4), (4, 3, 2, 1, 0)],
            m[k % len(m)],
            "Flag",
        )


def terrace_seats():
    b = Block("FlyingBridge", "Keel")
    # Sails pinned diagonally to four swaged tension poles.
    for sign in (-1, 1):
        x = sign * 3.533
        y = -3.861
        for s in [-1, 1]:
            for t in [-1, 1]:
                h = 3.168 + s * t * 0.662
                u = x + 2.338 * s
                v = y + 2.321 * t
                b.disc((u, v, h * 0.5), 0.061, h + 0.047, CHROME, 12, name="Mast")
                b.disc((u, v, 0.131), 0.141, 0.261, NAVY, 12, name="Shoe")
                b.disc((u, v, h), 0.098, 0.166, BRASS, 12, name="Collar")
                b.ball((u, v, h + 0.149), 0.081, BULB, "Lamp", 10, 5)
                b.barrier((u, v, h * 0.5), (0.148, 0.148, h))

        def canopy(a, c):
            return (
                x + 2.338 * a * (0.867 + 0.133 * c * c),
                y + 2.321 * c * (0.867 + 0.133 * a * a),
                3.168 + a * c * 0.662 - 0.197 * (1.0 - a * a) * (1.0 - c * c),
            )

        pts = []
        faces = []
        for i in range(13):
            for j in range(13):
                pts.append(canopy(i / 6.0 - 1, j / 6.0 - 1))
                if i * j:
                    n = len(pts) - 1
                    faces.extend([(n - 14, n - 1, n, n - 13), (n - 14, n - 13, n, n - 1)])
        b.mesh(pts, faces, CREAM if sign == 1 else SALMON, "Canvas", True)
        for s in (-1, 1):
            b.tube([canopy(s, i / 8 - 1) for i in range(17)], 0.027, NAVAL, "Bolt rope", 6)
            b.tube([canopy(i / 8 - 1, s) for i in range(17)], 0.027, NAVAL, "Bolt rope", 6)
        b.disc((x, y, 0.353), 0.129, 0.683, NAVY, 12)
        b.disc((x, y, 0.046), 0.361, 0.079, BRASS, 18, r2=0.264)
        tabletop(b.disc((x, y, 0.753), 0.897, 0.104, MAPLE, 32, bevel=0.021, name="Compass table"), 0.088)
        b.roundel("Club", (x, y, 0.806), (0, 0, 1), 0.414)
        b.barrier((x, y, 0.386), (1.396, 1.396, 0.799))
        for j in range(6):
            a = j * pi / 3
            u = x + 1.302 * cos(a)
            v = y + 1.302 * sin(a)
            b.disc((u, v, 0.245), 0.163, 0.489, CHROME, 10, r2=0.087)
            b.disc((u, v, 0.482), 0.303, 0.039, MAPLE, 16)
            b.disc((u, v, 0.549), 0.285, 0.114, SALMON if j % 2 else SAFFRON, 16, bevel=0.041, name="Seat")
            b.barrier((u, v, 0.295), (0.482, 0.482, 0.589))
            for k in (-1, 1):
                q = a + 0.745 * k
                b.disc((u + 0.261 * cos(q), v + 0.261 * sin(q), 0.711), 0.027, 0.423, CHROME, 8)
            b.tube(
                [(u + 0.259 * cos(a + k * 0.192), v + 0.259 * sin(a + k * 0.192), 0.889) for k in range(-5, 6)],
                0.059,
                NAVAL,
                "Hoop",
                8,
            )
    for s in [-1, 1]:
        b.disc((6.384 * s, 3.598, 2.635), 0.089, 5.271, CHROME, 12, r2=0.056)
        b.ball((6.384 * s, 3.598, 5.331), 0.136, BRASS, "Knob")
        b.barrier((6.384 * s, 3.598, 2.635), (0.183, 0.183, 5.271))
    signal(b, -6.384, 3.598, 5.141, 12.768, [CREAM, SALMON, SAFFRON, TEAL, INK])
    b.save(poses=[(*CLUB[0][:2], CLUB[0][2] + ROOF + 0.006)], shadow=True)


def cutter(b, x, y, z, tint):
    """A scale racing cutter in a hardwood cradle, two loose-footed sails."""
    from keel import OFFSETS

    scale = 0.162
    for s in [-1, 1]:

        def point(i, w, h):
            u, v, t = OFFSETS[i]
            return (x - u * scale, y + s * v * w * scale, z + t * h * scale)

        for a, v, c, d, m in [
            (0.22, -0.675, 0.84, -0.13, PAINT),
            (0.84, -0.13, 0.94, 0.124, BRASS),
            (0.94, 0.124, 1, 1, tint),
        ]:
            verts = [point(i, k, h) for i in range(len(OFFSETS)) for k, h in [(a, v), (c, d)]]
            b.mesh(verts, [(j, j + 2, j + 3, j + 1)[::s] for j in range(0, len(verts) - 2, 2)], m, "Sheer", True)
        b.tube([point(i, 1, 1) for i in range(len(OFFSETS))], 0.011, PAINT, "Bulwark", 6)
        for i in range(len(OFFSETS) - 1):
            b.mesh(
                [point(i, 1, 1), point(i + 1, 1, 1), point(i + 1, 0, 1), point(i, 0, 1)],
                [(0, 1, 2, 3)[::s]],
                MAPLE,
                "Plank",
            )
    b.box((x + 0.647, y, z + 0.035), (0.014, 0.29, 0.26), tint, 0.006, "Counter")
    b.rod((x - 0.125, y, z + 0.088), (x - 0.125, y, z + 1.259), 0.016, BRASS, "Mast")
    b.rod((x - 0.125, y, z + 0.329), (x + 0.593, y, z + 0.309), 0.013, MAPLE, "Boom")
    b.box((x + 0.14, y, z + 0.179), (0.375, 0.245, 0.127), PAINT, 0.042, "Cabin")
    for s in [-1, 1]:
        for k in [0, 1, 2]:
            b.disc((x + 0.039 + k * 0.105, y + s * 0.123, z + 0.193), 0.029, 0.008, NAVY, 12, (90, 0, 0), "Scuttle")
        b.disc((x + 0.292 * s, y, z - 0.151), 0.029, 0.228, BRASS, 12, name="Plinth")
    b.box((x, y, z - 0.267), (1.385, 0.39, 0.051), MAPLE, 0.018, "Plinth")
    for side in [-1, 1]:
        sail = []
        for j in range(8):
            t = j / 7
            h = 0.326 + 0.864 * t
            for k in range(9):
                f = k / 8
                sail.append(
                    (
                        x - 0.125 + side * (0.018 + (0.665 if side == 1 else 0.533) * (1 - 0.979 * t) * f),
                        y + 0.108 * sin(f * pi) * (1 - t),
                        z + h - 0.027 * f,
                    )
                )
        for j in range(7):
            faces = []
            for i in range(8):
                p = j * 9 + i
                faces.extend([(p, p + 1, p + 10, p + 9), (p + 9, p + 10, p + 1, p)])
            b.mesh(
                sail[9 * j : 9 * j + 18],
                [tuple(a - 9 * j for a in f) for f in faces],
                tint if j == 4 or (side == 1 and j == 6) else CREAM,
                "Gores",
                True,
            )
        b.rod((x - 0.125, y, z + 1.221), (x + side * 0.649, y, z + 0.213), 0.0045, BRASS, "Stay", 6)


def racing():
    b = Block("RaceDay", "Keel")
    for i, tint in enumerate([NAVY, "db392e", TEAL]):
        x = (i - 1) * 3.326
        y = -3.841
        b.wall((x, y, 0.412), (2.173, 1.013, 0.811), NAVAL, 0.038, "Case")
        b.box((x, y, 0.091), (2.238, 1.051, 0.137), DEEP, 0.017, "Skirt")
        b.box((x, y, 0.844), (2.258, 1.091, 0.081), MAPLE, 0.018, "Lip")
        b.box((x, y, 2.647), (2.231, 1.092, 0.104), DEEP, 0.021, "Lip")
        b.barrier((x, y, 1.719), (2.176, 1.049, 1.845))
        for s in [-1, 1]:
            b.label_face("Sail" + str(i), (x, y + s * 0.509, 0.478), (0, s, 0), 0.462, 0.462)
            glass(b, (x, y + s * 0.501, 1.736), (0, s, 0), 2.16, 1.723)
            glass(b, (x + s * 1.08, y, 1.736), (s, 0, 0), 1.008, 1.723)
            b.box((x, y + s * 0.381, 2.586), (1.913, 0.047, 0.022), BULB, name="Display lamp")
            for t in [-1, 1]:
                b.box((x + s * 1.078, y + t * 0.501, 1.731), (0.043, 0.045, 1.733), BRASS, 0.005, "Jamb")
        cutter(b, x, y, 1.1765, tint)
    for i in range(6):
        x = (i - 2.5) * 1.789
        b.disc((x, N + 0.185, 2.265), 0.586, 0.121, NAVAL, 36, (90, 0, 0), "Ensign")
        b.disc((x, N + 0.249, 2.265), 0.548, 0.046, BRASS, 36, (90, 0, 0), "Ensign")
        b.roundel("Club", (x, N + 0.274, 2.265), (0, 1, 0), 0.513)
        # Oars in crossed pairs set against the panel.
        y = S - 0.198
        for s in (-1, 1):
            v = y - 0.061 * s
            b.rod((x + 0.391 * s, v, 1.539), (x - 0.471 * s, v, 3.246), 0.031, MAPLE, "Shaft")
            b.box(
                (x + 0.363 * s, v, 1.583),
                (0.201, 0.061, 0.614),
                SALMON if i % 2 == 0 else TEAL,
                0.029,
                "Blade",
                rot=(0, -26.807 * s, 0),
            )
            b.rod((x - 0.394 * s, v, 3.094), (x - 0.481 * s, v, 3.263), 0.043, BRASS, "Handle")
        b.box((x, S - 0.386, 2.365), (0.224, 0.468, 0.151), NAVAL, 0.017, "Mount")
        b.label_face("Sail" + str(i % 4), (x, S - 0.625, 2.369), (0, -1, 0), 0.476, 0.476)
    b.save(poses=CLUB)


def cup(b, x, y, z, scale, tint):
    b.disc((x, y, z + 0.054 * scale), 0.226 * scale, 0.108 * scale, NAVAL, 12, name="Base")
    b.box((x, y - 0.226 * scale, z + 0.057 * scale), (0.144 * scale, 0.006, 0.061 * scale), BRASS, 0.003, "Plate")
    profile = [
        (0, 0.108),
        (0.179, 0.108),
        (0.168, 0.137),
        (0.108, 0.167),
        (0.057, 0.211),
        (0.045, 0.286),
        (0.086, 0.319),
        (0.083, 0.349),
        (0.169, 0.403),
        (0.247, 0.504),
        (0.271, 0.629),
        (0.276, 0.778),
        (0.306, 0.802),
        (0.309, 0.825),
        (0.296, 0.831),
        (0.266, 0.806),
        (0.244, 0.756),
        (0.231, 0.599),
        (0.21, 0.516),
        (0.152, 0.446),
        (0.074, 0.398),
        (0, 0.388),
    ]
    b.spin((x, y, z), [(r * scale, h * scale) for r, h in profile], tint, "Challenge cup", 24)
    for s in [-1, 1]:

        def p(w, h):
            return (x + s * w * scale, y, z + h * scale)

        b.tube(
            [
                p(w, h)
                for w, h in [
                    (0.263, 0.727),
                    (0.38, 0.747),
                    (0.426, 0.805),
                    (0.479, 0.749),
                    (0.451, 0.605),
                    (0.386, 0.501),
                    (0.241, 0.446),
                    (0.221, 0.468),
                ]
            ],
            0.026 * scale,
            tint,
            "Wing",
            8,
        )
        b.ball(p(0.422, 0.803), 0.036 * scale, PAINT, "Pearl", 10, 6)


def trophies():
    b = Block("Trophy", "Keel")
    y = S - 1.029
    for s in [-1, 1]:
        x = s * 3.614
        b.wall((x, y, 0.478), (3.024, 0.917, 0.946), DEEP, 0.035, "Credenza")
        for j in [-1, 0, 1]:
            p = x + 0.966 * j
            b.box((p, y - 0.461, 0.499), (0.922, 0.029, 0.733), SEAFOAM, 0.016, "Panel")
            b.rod((p - 0.098, y - 0.496, 0.748), (p + 0.098, y - 0.496, 0.748), 0.018, BRASS, "Catch")
            b.box((p, y - 0.491, 0.742), (0.164, 0.036, 0.044), BRASS, 0.006, "Foot")
            cup(b, p, y, 0.999, [0.706, 1, 0.706][j + 1], BRASS if j == 0 else CHROME)
        b.box((x, y, 0.967), (3.112, 0.973, 0.064), MAPLE, 0.016, "Counter")
        b.box((x, y, 0.138), (3.062, 0.958, 0.115), BRASS, 0.011, "Plinth")
    # A steering wheel raised on a hollow brass pedestal.
    y -= 0.461
    b.barrier((0, y, 0.816), (1.467, 0.708, 1.631))
    b.disc((0, y, 0.055), 0.417, 0.11, BRASS, 24)
    b.spin(
        (0, y, 0),
        [
            (0.298, 0.099),
            (0.271, 0.197),
            (0.158, 0.243),
            (0.131, 0.821),
            (0.216, 0.938),
            (0.179, 1.013),
            (0, 1.013),
        ],
        NAVAL,
        "Pedestal",
        24,
    )
    y -= 0.259
    b.disc((0, y + 0.124, 1.017), 0.128, 0.422, BRASS, 24, (90, 0, 0), "Axle")
    for r, m, q in [(0.613, MAPLE, 0.058), (0.546, BRASS, 0.021), (0.679, BRASS, 0.019)]:
        b.tube([(r * cos(k * pi / 32), y, 1.017 + r * sin(k * pi / 32)) for k in range(65)], q, m, "Wheel", 10)
    for i in range(10):
        a = i * pi / 5

        def p(r):
            return (r * cos(a), y, 1.017 + r * sin(a))

        b.rod(p(0.086), p(0.742), 0.025, BRASS, "Spoke", 8)
        b.rod(p(0.694), p(0.839), 0.039, MAPLE, "Grip", 10)
        b.ball(p(0.839), 0.039, MAPLE, "Knob", 10, 6)
    b.roundel("Club", (0, y - 0.092, 1.017), (0, -1, 0), 0.114)
    b.save(poses=CLUB)
