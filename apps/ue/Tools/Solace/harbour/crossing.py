"""Cast pedestrian lights, street blades, festival flags and the plan of the gardens."""

from math import cos, sin, pi
from mathutils import Vector
from atelier import Block, finish, metal, glow, INK, CREAM, TEAL, WHITE
from tower import DOWN as Z
from street import NORTH, SOUTH, CENTRE as Y
from parkside import IRON, GILT
import lib

BLACK = finish("satin", "233435", "Metal")
ENAMEL = "315661"


def stand(b, x, y, h, z=0):
    for base, r, span, top, skin in [
        (-0.039, 0.184, 0.121, 0.178, BLACK),
        (0.079, 0.172, 0.091, 0.122, GILT),
        (0.148, 0.104, 0.417, 0.096, IRON),
        (0.526, 0.114, 0.076, 0.094, BLACK),
        (0.596, 0.087, 0.038, 0.08, GILT),
        (0.625, 0.068, h - 0.617, 0.05, IRON),
        (h - 0.074, 0.083, 0.055, 0.065, GILT),
        (h - 0.023, 0.085, 0.066, 0.085, BLACK),
    ]:
        b.disc((x, y, z + base + span / 2), r, span, skin, 12, r2=top, name="Pedestal")
    b.ball((x, y, z + h + 0.091), 0.066, GILT, "Cap", 10, 6)
    b.barrier((x, y, z + h * 0.5), (0.239, 0.239, h))


def light():
    b = Block("Crossing", "Pilot")
    stand(b, 0, 0, 3.029)
    b.box((0.112, 0, 1.024), (0.165, 0.203, 0.275), metal("efa235"), 0.026, "Crossing box")
    b.rod((0.188, 0, 1.022), (0.213, 0, 1.022), 0.069, BLACK, "Button well", 16)
    b.rod((0.211, 0, 1.022), (0.224, 0, 1.022), 0.046, GILT, "Plunger", 16)
    for z in (1.93, 2.707):
        b.box((0.098, 0, z), (0.241, 0.124, 0.046), BLACK, 0.012, "Tie", segs=1)
    b.box((0.231, 0, 2.32), (0.203, 0.411, 0.843), BLACK, 0.041, "Housing")
    b.box((0.331, 0, 2.32), (0.022, 0.392, 0.821), finish("satin", "0d1c22"), 0.012, "Lens frame")
    for z in (2.141, 2.522):
        b.rod((0.336, 0, z), (0.359, 0, z), 0.182, "101d21", "Lens", 16)

        def pos(u, v):
            return 0.344 + v * 0.169, 0.186 * cos(u * pi), z + 0.186 * sin(u * pi)

        for k in range(10):
            pts = [pos(k / 10, 0), pos((k + 1) / 10, 0), pos((k + 1) / 10, 1), pos(k / 10, 1)]
            b.shape(pts, (0, 0.008 * cos(pi * (k + 0.5) / 10), 0.008 * sin(pi * (k + 0.5) / 10)), BLACK, "Visor")
    b.label_face("walkman", (0.361, 0, 2.141), (1, 0, 0), 0.284, 0.284, kind="Glow")
    b.rod((0.359, 0, 2.522), (0.36, 0, 2.522), 0.123, "512523", "Stop", 20)
    b.save(
        poses=[(x, Y + s * 2.346, Z, yaw, 1) for x, s, yaw in ((40.94, -1, 0), (52.06, 1, 180))]
        + [
            (x, y + s * 5.136, Z, yaw, 0.962)
            for x, s, yaw in ((40.943, 1, 0), (52.057, -1, 180))
            for y in (NORTH, SOUTH)
        ]
    )


def banners():
    for i, name in enumerate(("Regatta", "Line")):
        b = Block(name, "Pilot")
        stand(b, 0, 0, 4.575)
        for ht in (2.381, 4.361):
            b.rod((-0.136, 0, ht), (1.148, 0, ht), 0.027, IRON, "Spar")
            b.disc((0, 0, ht), 0.101, 0.128, GILT, 12, name="Ferrule")
            b.ball((1.148, 0, ht), 0.047, GILT, "Stopper")
        for k in range(2):
            # Two printed faces stretched between stays. The hem and reads reverse independently.
            def fold(u, v):
                t = u if k else 1 - u
                return (
                    0.131 + t * 0.96,
                    0.023 * sin(t * 12 + v * 3) * sin(v * pi) + (0.003 if k else -0.003),
                    2.4 + v * 1.943,
                )

            face = lib.surface(fold, 18, 9, "Blank", uv=True)
            face.data.flip_normals()
            b.dress(face, finish("rail" if i else "regatta"), "Festival print", True)
        for x in (0.18, 1.046):
            for z in (2.418, 4.317):
                b.rod((x, -0.012, z), (x, 0.012, z), 0.023, GILT, "Eye", 8)
        b.save(
            poses=[
                (x, Y + s * (12.424 if i else 5.898), Z, 180 if x > 50 else 0, 1)
                for x in (40.231, 52.759)
                for s in (-1, 1)
            ]
            + [
                (x, Y + s * (58.2 if i else 42.3), Z, 180 if x > 50 else 0, 1)
                for x in (40.231, 52.759)
                for s in (-1, 1)
            ]
        )


def plate(b, p, direction, number, arrow=False):
    v = Vector((*direction, 0))
    n = Vector((-v.y, v.x, 0))
    origin = Vector(p)

    def at(u, t, h):
        return origin + u * v + t * n + Vector((0, 0, h))

    lo = 0.128
    hi = 1.256
    outline = [at(lo, -0.033, -0.228), at(hi, -0.033, -0.228)]
    if arrow:
        outline.append(at(hi + 0.235, -0.033, 0))
    outline.extend([at(hi, -0.033, 0.228), at(lo, -0.033, 0.228)])
    b.shape(outline, n * 0.066, ENAMEL, "Street blade", 0.013)
    for sign in (-1, 1):
        b.label_face("plate" + str(number), at(0.695, 0.036 * sign, 0), n * sign, 1.1, 0.426)
        if arrow:
            for d in (-1, 1):
                b.rod(at(1.275, 0.038 * sign, d * 0.101), at(1.379, 0.038 * sign, 0), 0.014, WHITE, "Chevron", 6)
    for z in (-0.129, 0.129):
        b.disc(at(0, 0, z), 0.087, 0.095, IRON, 12, name="Band")
        b.rod(at(0, 0, z), at(0.179, 0, z), 0.032, GILT, "Clamp")


def wayfinding():
    b = Block("ParkPlan", "Pilot")
    for y in (-0.91, 0.91):
        stand(b, 0, y, 2.63)
        for z in (0.67, 2.221):
            b.rod((0, y, z), (0, 0.691 * y, z), 0.037, GILT, "Crossbar")
    b.box((0, 0, 1.451), (0.159, 1.561, 1.562), IRON, 0.035, "Mount")
    for s in (-1, 1):
        b.box((0.075 * s, 0, 1.451), (0.023, 1.521, 1.521), GILT, 0.01, "Brass surround")
    b.barrier((0, 0, 1.394), (0.19, 1.71, 1.697))
    b.label_face("plan", (-0.088, 0, 1.451), (-1, 0, 0), 1.471, 1.471)
    for s in (-1, 1):
        b.label_face("regatta" if s == 1 else "rail", (0.089, 0.37 * s, 1.451), (1, 0, 0), 0.719, 1.463)
    b.box((0, 0, 2.351), (0.527, 2.238, 0.111), IRON, 0.038, "Drip edge")
    b.box((0, 0, 2.407), (0.498, 2.215, 0.047), GILT, 0.017, "Flashing")
    b.save(poses=[(56.27, Y - 4.569, Z)])
    for j, (name, road, y) in enumerate((("Lyre", 1, NORTH), ("Solar", 2, SOUTH))):
        b = Block(name, "Pilot")
        stand(b, 0, 0, 3.383)
        plate(b, (0, 0, 3.025), (1, 0), road)
        plate(b, (0, 0, 2.531), (0, 1), 0)
        b.save(poses=[(39.616, y + 5.45, Z, 0, 1), (53.467, y - 5.45, Z, 180, 1)])
    b = Block("Fingerpost", "Pilot")
    stand(b, 0, 0, 3.67)
    for dz, dir, index in [(3.28, (1, 0), 4), (3.28, (-1, 0), 7), (2.76, (0, -1), 5), (2.76, (0, 1), 6)]:
        plate(b, (0, 0, dz), dir, index, True)
    b.save(poses=[(55.493, Y + 3.81, Z), (82.57, Y - 3.669, Z - 0.016)])
