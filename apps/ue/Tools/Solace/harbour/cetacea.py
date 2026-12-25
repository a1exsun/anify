"""Humpback teaching mount for Whale Hall. All dimensions are artistic approximations."""

from math import sin, cos, pi, exp, sqrt
from mathutils import Vector
from atelier import Block
from marine import BASE, GUN, W, RISE, EAVE

IVORY = "f8e7c7"
CREST = "fff5d8"
BONE = "ecdbb5"
FOSSIL = "d7b37b"
SHADOW = "b5956c"


def sweep(b, name, coords, skin=IVORY, sides=9, guide=(1, 0, 0)):
    # Parallel transport of an elliptic section around the centre line.
    centers = [Vector(p[:3]) for p in coords]
    u = Vector(guide)
    pts = []
    faces = []
    for j, p in enumerate(centers):
        n = (centers[min(j + 1, len(coords) - 1)] - centers[max(j - 1, 0)]).normalized()
        if abs(u.dot(n)) > 0.997:
            u = n.orthogonal()
        v = n.cross(u).normalized()
        u = v.cross(n)
        for k in range(sides):
            angle = k * 2 * pi / sides
            pts.append(p + u * (cos(angle) * coords[j][3]) + v * (sin(angle) * coords[j][-1]))
            if j:
                i = (j - 1) * sides + k
                t = (j - 1) * sides + (k + 1) % sides
                faces.append((i, t, t + sides, i + sides))
    faces.extend([list(reversed(range(sides))), list(range(len(pts) - sides, len(pts)))])
    b.mesh(pts, faces, skin, name, True)


def skull(b):
    # Broad open rostrum with a ridge down the centre and two splayed maxillae.
    sweep(
        b,
        "Vomer",
        [
            (0, -9.046, 5.78, 0.072, 0.041),
            (0, -8.63, 6.035, 0.071, 0.102),
            (0, -7.18, 6.579, 0.105, 0.154),
            (0, -6.12, 6.784, 0.156, 0.227),
            (0, -5.37, 6.739, 0.258, 0.279),
            (0, -4.36, 6.645, 0.236, 0.192),
        ],
        CREST,
        12,
    )
    sweep(
        b,
        "Occipital",
        [
            (0, -5.426, 6.674, 0.227, 0.223),
            (0, -5.123, 6.698, 0.456, 0.327),
            (0, -4.795, 6.709, 0.708, 0.461),
            (0, -4.401, 6.654, 0.731, 0.476),
            (0, -4.118, 6.591, 0.328, 0.289),
        ],
        BONE,
        16,
    )
    for s in (-1, 1):

        def ribs(title, stations, color=IVORY):
            sweep(b, title, [(x * s, *rest) for x, *rest in stations], color, 12)

        ribs(
            "Maxilla",
            [
                (0.033, -9.131, 5.771, 0.049, 0.064),
                (0.195, -8.951, 5.842, 0.142, 0.066),
                (0.362, -8.336, 6.139, 0.267, 0.101),
                (0.514, -7.353, 6.371, 0.338, 0.134),
                (0.605, -6.381, 6.422, 0.403, 0.148),
                (0.628, -5.613, 6.415, 0.441, 0.164),
                (0.573, -5.193, 6.527, 0.466, 0.232),
                (0.39, -4.867, 6.641, 0.288, 0.223),
            ],
            BONE,
        )
        ribs(
            "Premaxilla",
            [
                (0.113, -8.904, 5.861, 0.046),
                (0.259, -8.044, 6.358, 0.118),
                (0.315, -6.561, 6.687, 0.163),
                (0.366, -5.483, 6.742, 0.151),
                (0.213, -4.871, 6.98, 0.16),
            ],
            CREST,
        )
        ribs(
            "Supraorbital",
            [
                (0.244, -5.433, 6.683, 0.147, 0.192),
                (0.926, -5.252, 6.418, 0.195, 0.351),
                (1.399, -5.183, 6.182, 0.184, 0.204),
                (1.48, -5.103, 6.042, 0.086, 0.091),
            ],
        )
        ribs(
            "Squamosal",
            [
                (0.392, -4.621, 6.571, 0.248, 0.378),
                (0.831, -4.434, 6.231, 0.334, 0.366),
                (1.248, -4.396, 6.054, 0.259, 0.226),
                (1.451, -4.47, 5.838, 0.141, 0.132),
            ],
            BONE,
        )
        ribs(
            "Zygomatic arch",
            [
                (1.348, -4.366, 5.918, 0.117),
                (1.456, -4.745, 5.967, 0.093),
                (1.471, -5.057, 5.927, 0.097),
                (1.28, -5.461, 6.103, 0.113),
            ],
        )
        ribs(
            "Jaw",
            [
                (0.038, -9.229, 4.702, 0.044, 0.069),
                (0.174, -9.182, 4.663, 0.093, 0.118),
                (0.657, -8.886, 4.666, 0.099, 0.153),
                (1.143, -8.389, 4.749, 0.115, 0.17),
                (1.536, -7.461, 4.898, 0.158, 0.184),
                (1.639, -6.496, 5.084, 0.141, 0.193),
                (1.566, -5.635, 5.357, 0.154, 0.206),
                (1.336, -4.972, 5.616, 0.188, 0.229),
                (1.148, -4.504, 5.836, 0.186, 0.267),
                (1.121, -4.342, 5.903, 0.127, 0.184),
            ],
        )
        ribs(
            "Coronoid",
            [
                (1.502, -5.535, 5.353, 0.138, 0.176),
                (1.391, -5.316, 5.642, 0.109, 0.147),
                (1.35, -5.131, 5.887, 0.078, 0.072),
            ],
            CREST,
        )
        ribs(
            "Hyoid",
            [
                (0.056, -5.524, 5.254, 0.081),
                (0.456, -5.531, 5.328, 0.147),
                (0.854, -5.362, 5.504, 0.093),
                (1.046, -4.944, 5.838, 0.048),
            ],
            FOSSIL,
        )
        b.ball((s * 0.78, -4.691, 6.005), (0.218, 0.378, 0.224), FOSSIL, "Bulla")


def axis(t):
    return (
        2.647 * t**3 * sin(t * 6.114 - 0.94),
        -4.191 + 12.898 * t,
        6.579 + 0.466 * sin(4.231 * t) + 1.469 * t**7,
    )


def dorsals(b):
    count = 51

    def vertebra(i):
        f = i / count
        return (*axis(f + 0.016 * sin(f * 2 * pi)),)

    sweep(b, "Support", [(*vertebra(j), 0.044) for j in range(count + 1)], GUN, 7)
    for i in range(count):
        a, c = Vector(vertebra(i)), Vector(vertebra(i + 1))
        t = i / count
        r = 0.147 + 0.103 * sin(min(1, t * 1.587) * pi) - 0.109 * t**4
        n = (c - a).normalized()
        u = Vector((n.y, -n.x, 0)).normalized()
        v = u.cross(n)
        p = a.lerp(c, 0.5)
        shape = [
            (*a.lerp(c, j), w * r)
            for j, w in (
                (0.041, 0.977),
                (0.162, 1.057),
                (0.432, 0.781),
                (0.661, 0.781),
                (0.899, 1.037),
                (0.943, 0.874),
            )
        ]
        sweep(b, "Centrum", shape, BONE, 10)
        if i > 46:
            continue
        scale = 1.637 * sin(pi * (t + 0.073)) ** 1.25 if t < 0.927 else 0.0
        h = r * (2.2 + 1.923 * scale)
        sweep(
            b,
            "Neural spine",
            [
                (*(p + v * z + n * w), r * rw, r * rd)
                for z, w, rw, rd in [
                    (0, 0, 0.763, 0.526),
                    (1.736 * r, 0.019, 0.492, 0.373),
                    (h * 0.788, 0.111, 0.216, 0.464),
                    (h, 0.147, 0.225, 0.409),
                    (h + 0.039, 0.169, 0.118, 0.353),
                ]
            ],
            CREST,
            7,
        )
        for sign in (-1, 1):
            length = sign * (r * (4.061 - 1.499 * t))
            sweep(
                b,
                "Process",
                [
                    (*(p + u * length * x + v * r * z + n * y), r * q, r * w)
                    for x, z, y, q, w in [
                        (0, 0.187, 0, 0.536, 0.498),
                        (0.563, 0.229, 0, 0.333, 0.324),
                        (0.932, -0.077, 0.036, 0.303, 0.419),
                        (1, -0.092, 0.046, 0.34, 0.312),
                    ]
                ],
                IVORY,
                7,
                (0, 1, 0),
            )
        if i >= 28:
            sweep(
                b,
                "Chevron",
                [
                    (*(p + v * r * k + n * y), r * w)
                    for k, y, w in [(0, 0, 0.571), (-1.7, 0.051, 0.56), (-2.761, 0.108, 0.202)]
                ],
                FOSSIL,
                7,
            )

    for i in range(14):
        t = i / 13
        x, y, z = vertebra(i + 1)
        half = 1.865 - 1.154 * (2 * t - 1) ** 2
        depth = 2.612 - 0.839 * (2 * t - 1) ** 2
        sweep_back = 0.232 + 1.761 * t**1.65
        for s in (-1, 1):
            path = [
                (x + s * w, y + j * sweep_back, z - depth * e, r, r * 1.209)
                for w, j, e, r in [
                    (0.081, 0, 0, 0.084),
                    (0.631, 0, 0.008, 0.073),
                    (0.817, 0.086, 0.05, 0.091),
                    (half * 0.557 + 0.686, 0.243, 0.136, 0.067),
                    (half * 0.73 + 0.674, 0.398, 0.273, 0.06),
                    (half * 0.742 + 0.697, 0.6, 0.596, 0.063),
                    (half * 0.756 + 0.513, 0.756, 0.805, 0.064),
                    (0.291 + half * (0.466 + 0.292 * t), 0.85, 0.972, 0.052),
                    (0.159 + half * (0.163 + 0.557 * t), 0.957, 1, 0.045),
                    (0.065 + half * (0.141 + 0.535 * t), 1, 1, 0.028),
                ]
            ]
            sweep(b, "Rib", path, IVORY if i % 3 else BONE, 8, (0, 1, 0))
    sweep(
        b,
        "Sternum",
        [
            (0, -3.802, 4.742, 0.109, 0.137),
            (0, -3.456, 4.65, 0.436, 0.141),
            (0, -3.063, 4.464, 0.328, 0.136),
            (0, -2.41, 4.333, 0.112, 0.097),
        ],
        IVORY,
        11,
    )


def fins(b):
    for s in (-1, 1):

        def toe(name, u, v, r):
            a = Vector((s * u[0], *u[1:]))
            c = Vector((s * v[0], *v[1:]))
            sweep(
                b,
                name,
                [
                    (*a.lerp(c, f), r * q)
                    for f, q in (
                        (0.01, 0.868),
                        (0.098, 1.012),
                        (0.417, 0.638),
                        (0.752, 0.682),
                        (0.904, 1.074),
                        (0.978, 0.954),
                    )
                ],
                IVORY,
                8,
                (0, 1, 0),
            )

        # The shoulder blade broadens into a fan above the first ribs.
        sweep(
            b,
            "Scapula",
            [
                (s * w, y, z, r, d)
                for w, y, z, r, d in [
                    (1.933, -2.687, 5.503, 0.206, 0.208),
                    (1.978, -2.712, 5.768, 0.157, 0.32),
                    (1.881, -2.719, 6.113, 0.111, 0.718),
                    (1.71, -2.537, 6.538, 0.117, 0.998),
                    (1.483, -2.49, 6.813, 0.127, 0.708),
                    (1.423, -2.426, 6.883, 0.068, 0.301),
                ]
            ],
            BONE,
            13,
        )
        toe("Acromion", (1.978, -2.583, 5.697), (2.059, -3.413, 5.478), 0.111)
        toe("Humerus", (1.965, -2.713, 5.523), (2.821, -2.568, 4.817), 0.224)
        toe("Radius", (2.746, -2.718, 4.939), (3.596, -2.305, 4.353), 0.145)
        toe("Ulna", (2.827, -2.355, 4.957), (3.421, -1.83, 4.387), 0.151)
        for i, n in enumerate((5, 8, 7, 4)):

            def digit(t):
                return (
                    3.491
                    - 0.094 * i
                    + (0.189 + 1.899 * sin((i + 0.759) * pi / 4.601)) * (1.197 * t - 0.197 * t * t),
                    -2.385 + i * 0.204 + (0.73 + 0.279 * i) * t**1.4,
                    4.36 - 0.667 * sin(t * 1.982) + 0.494 * t * t + 0.044 * i,
                )

            b.ball((s * digit(0)[0], *digit(0)[1:]), (0.181, 0.135, 0.148), BONE, "Carpal", 8, 5)
            for j in range(n):
                toe("Phalanx", digit(j / n), digit((j + 1) / n), 0.094 - 0.053 * j / n)


def whale():
    b = Block("Cetacea")
    skull(b)
    dorsals(b)
    fins(b)
    for s in (-1, 1):
        for x, y, z, ring, line in [
            (1.536, -7.461, 4.898, 1.76, -7.476),
            (1.881, -2.719, 6.113, 2.197, -3.738),
            (3.596, -2.305, 4.353, 4.08, -3.738),
        ]:
            top = EAVE + RISE * sqrt(1 - (ring / W) ** 2)
            b.rod((s * x, y, z), (s * ring, line, top), 0.014, GUN, "Wire", 6)
    for i in (0, 15, 31, 46):
        x, y, z = axis(i / 51)
        for s in (-1, 1):
            b.rod((x, y, z), (x + s * 1.248, round(y / 3.738) * 3.738, 14.993), 0.017, GUN, "Wire", 6)
    for i in (-1, 1):
        b.lamp((i * 3.29, -6.415, 6.372), 224, 5.844)
        b.lamp((i * 3.054, -0.214, 6.942), 265, 7.241, (0.833, 0.951, 1))
    b.lamp((0.213, 6.25, 5.433), 212, 5.462)
    b.save(poses=BASE)
