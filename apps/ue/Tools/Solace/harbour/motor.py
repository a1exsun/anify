"""Port Loop. Twin short-wheelbase buses on the reserved roadway."""

from atelier import Block, metal, glow
from strait import FLOOR, TRACK, CENTRE, COPPER, LIGHT, RAIL, IRON, ASH
from marina import NAVY, CHROME
from picnic import GLASS, INK, TYRE

SEA = metal("0c827a")
BONE = metal("fff3d3")
MARK = "f7ad43"


def loop():
    b = Block("PortLoop", "Kestrel")
    b.box((0, 0, 0.846), (2.376, 9.263, 1.073), SEA, 0.233, "Panel", segs=3)
    b.box((0, 0, 1.731), (2.421, 9.331, 1.769), BONE, 0.152, "Coach", segs=3)
    b.box((0, 0, 2.801), (2.396, 9.338, 0.611), SEA, 0.118, "Head")
    b.box((0, 0, 3.028), (2.512, 9.451, 0.162), BONE, 0.073, "Cowl")
    b.box((0, 0.858, 3.204), (1.843, 4.778, 0.279), ASH, 0.117, "Air")
    for i in [-1, 1]:
        b.disc((0, 0.848 + i * 1.12, 3.359), 0.693, 0.067, IRON, 16, name="Vent")
        b.disc((0, 0.848 + i * 1.12, 3.398), 0.483, 0.036, CHROME, 12, name="Fan")
    for s in [-1, 1]:
        x = s * 1.202
        b.box((x, 0, 1.943), (0.061, 9.148, 1.199), INK, 0.03, "Glazing")
        for j in range(8):
            v = (j - 3.5) * 1.119
            if s == 1 and j in [2, 7]:
                b.box((x + 0.013, v, 1.567), (0.084, 1.087, 2.221), INK, 0.031, "Door")
                for t in [-1, 1]:
                    b.box((x + 0.042, v + t * 0.256, 1.599), (0.051, 0.453, 1.965), GLASS, 0.016, "Window")
                    b.box((x + 0.072, v + t * 0.258, 1.176), (0.016, 0.444, 0.136), MARK, name="Alert")
            else:
                b.box((s * 1.224, v, 1.941), (0.055, 1.036, 1.137), GLASS, 0.021, "Window")
                b.box((s * 1.251, v, 2.241), (0.019, 1.031, 0.039), CHROME, name="Bar")
        b.box((x, 0, 1.288), (0.037, 9.125, 0.093), MARK, name="Line")
        for v in [-2.969, 2.834]:
            b.disc((s * 1.174, v, 0.462), 0.459, 0.311, TYRE, 20, (0, 90, 0), "Tyre", 0.054)
            b.disc((s * 1.319, v, 0.462), 0.294, 0.089, CHROME, 16, (0, 90, 0), "Hub")
            b.disc((s * 1.364, v, 0.462), 0.171, 0.064, RAIL, 16, (0, 90, 0), "Hub")
        b.box((s * 1.221, 0.148, 1.033), (0.073, 2.976, 0.471), SEA, 0.022, "Panel")
        b.label_face("Company", (s * 1.264, 0.146, 1.026), (s, 0, 0), 2.531, 0.413)
        b.box((0, s * 4.657, 1.962), (2.182, 0.082, 1.284), INK, 0.032, "Windshield")
        b.box((0, s * 4.697, 1.96), (2.086, 0.058, 1.173), GLASS, 0.025, "Glass")
        b.box((0, s * 4.652, 2.752), (1.858, 0.102, 0.482), INK, 0.047, "Board")
        b.label_face("Route", (0, s * 4.706, 2.747), (0, s, 0), 1.746, 0.414, kind="Glow")
        b.box((0, s * 4.601, 0.514), (2.537, 0.221, 0.221), INK, 0.062, "Crash bar")
        b.box((0, s * 4.732, 0.554), (0.524, 0.057, 0.221), MARK, 0.019, "Tag")
        b.box((x, 4.181, 2.214), (0.569, 0.106, 0.069), NAVY, name="Mirror")
        b.box((s * 1.444, 4.184, 2.047), (0.174, 0.146, 0.429), SEA, 0.033, "Mirror")
        for d in [-1, 1]:
            b.box(
                (d * 0.933, s * 4.658, 0.953),
                (0.336, 0.163, 0.204),
                LIGHT if s == 1 else glow("eb3722"),
                0.062,
                "Lamp",
            )
    b.disc((0, 4.678, 1.044), 0.208, 0.082, COPPER, 18, (90, 0, 0), "Badge")
    b.roundel("Brand", (0, 4.721, 1.044), (0, 1, 0), 0.188)
    b.save(poses=[(CENTRE - 2.246, -84, FLOOR + TRACK), (CENTRE + 2.246, 0, FLOOR + TRACK, 180, 1)], shadow=True)
