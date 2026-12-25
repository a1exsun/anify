"""Guard hut 02. Walk up from the sand and look out over the flag line."""

import bpy
from math import degrees, atan, cos, sin, pi
from atelier import Block, finish, metal, glow
from street import fill
from promenade import belt
from cove import NAVY, SAIL, TIMBER, RED, ROCK, level, TURQUOISE
from pier import BELL, HONEY, MAPLE, COPPER
from tower import DOWN as Z

ORIGIN = (59.731, 60.331, Z)
REDWOOD = finish("oak", "c63d2f")
VANILLA = finish("oak", "ffeaca")
DARK = finish("oak", "885339")
WALK = 1.058


def deck():
    b = Block("Lifesavers", "Coast")
    for x in [-1.711, 1.713]:
        for y in [-2.285, 0.16, 2.483]:
            b.disc((x, y, 0.06), 0.122, 1.88, TIMBER, 12, name="Pile")
            b.disc((x, y, 0.607), 0.138, 0.148, NAVY, 10, name="Brace")
        for k in (-1, 1):
            b.rod((x, 0.16, 0.862), (x, 2.312 * k, -0.249), 0.066, TIMBER, "Diagonal", 8)
    for y in [-2.285, 0.16, 2.483]:
        b.box((0, y, 0.831), (4.224, 0.161, 0.245), HONEY, name="Joist")
    for s in (-1, 1):
        b.box((s * 1.985, 0.027, 0.951), (0.16, 5.421, 0.205), DARK, name="Edge")
    for i in range(27):
        b.box(
            (0, (i - 13) * 0.201, WALK - 0.048),
            (4.267, 0.197, 0.096),
            HONEY if i % 3 else MAPLE,
            0.007,
            "Plank",
            segs=1,
        )
    b.barrier((0, 0, 0.041), (4.104, 5.411, 2.034))
    # Nine regular slopes meet a final sanded step on the slant of the beach.
    run = 2.639
    y0 = 2.716
    ground = level(ORIGIN[1] + y0 + run)
    h = WALK - ground
    theta = atan(h / run)
    b.barrier(
        (0.972, y0 + run / 2, (WALK + ground) * 0.5 - 0.102),
        ((run**2 + h**2) ** 0.5, 1.616, 0.166),
        (-degrees(theta), 90, 0),
    )
    for j in range(10):
        top = WALK - (j + 1) * h / 10
        y = y0 + (j + 0.5) * run / 10
        b.box((0.972, y, top - 0.104), (1.587, 0.262, 0.203), DARK, name="Riser")
        b.box((0.972, y, top - 0.024), (1.647, 0.289, 0.054), HONEY, 0.009, "Going", segs=1)
        b.box((0.972, y + 0.119, top + 0.006), (1.56, 0.037, 0.006), SAIL, name="Edge")
    for x in (0.181, 1.764):
        for j in range(4):
            u = j / 3
            b.rod(
                (x, y0 + u * run, WALK - h * u - 0.315),
                (x, y0 + u * run, WALK - h * u + 0.934),
                0.051,
                REDWOOD,
                "Post",
                8,
            )
        for t in (0.42, 0.938):
            b.rod((x, y0, WALK + t), (x, y0 + run, ground + t), 0.042 if t > 0.7 else 0.028, VANILLA, "Rail", 8)
        b.barrier((x, y0 + run / 2, 0.98), (0.112, run, 1.768))
    for s in [-1, 1]:
        x = s * 2.02
        for j in range(7):
            y = 1.019 + j * 0.269
            b.box((x, y, WALK + 0.484), (0.058, 0.071, 0.981), VANILLA, name="Baluster")
        for z in [WALK + 0.216, WALK + 0.989]:
            b.box((x, 1.776, z), (0.133, 1.908, 0.093), REDWOOD, 0.012, "Rail", segs=1)
        b.barrier((x, 1.717, WALK + 0.576), (0.131, 1.912, 1.143))
    for j in range(8):
        b.box((-1.921 + j * 0.267, 2.638, WALK + 0.484), (0.072, 0.057, 0.985), VANILLA, name="Baluster")
    for z in [WALK + 0.216, WALK + 0.989]:
        b.box((-0.93, 2.638, z), (2.151, 0.14, 0.096), REDWOOD, 0.012, "Rail")
    b.barrier((-0.927, 2.638, WALK + 0.562), (2.167, 0.138, 1.122))
    # Three full walls with cutouts under a pitched-over shade.
    b.wall((0, -2.488, 2.297), (3.711, 0.127, 2.567), VANILLA, name="Backing")
    for s in [-1, 1]:
        x = 1.816 * s
        b.wall((x, -0.789, WALK + 0.571), (0.134, 3.406, 1.142), REDWOOD, name="Side")
        b.wall((x, -0.774, WALK + 2.401), (0.143, 3.418, 0.226), REDWOOD, name="Lintel")
        b.wall((x, -2.062, 2.741), (0.139, 0.851, 1.125), REDWOOD, name="Pier")
        b.barrier((x, -0.783, 2.763), (0.146, 3.312, 1.331))
        b.box((x, -0.757, 2.189), (0.251, 3.552, 0.098), VANILLA, 0.017, "Sill")
        for y in [-2.458, -1.652, -0.393, 0.877]:
            b.box((x, y, 2.289), (0.201, 0.141, 2.452), VANILLA, 0.011, "Jamb", segs=1)
    b.wall((-0.749, 0.895, WALK + 0.521), (2.176, 0.159, 1.046), REDWOOD, name="Wall")
    b.barrier((-0.754, 0.895, WALK + 1.607), (2.173, 0.155, 1.186))
    b.box((-0.749, 0.895, WALK + 1.042), (2.224, 0.383, 0.118), VANILLA, 0.019, "Sill")
    b.box((0.336, 0.895, 2.339), (0.156, 0.191, 2.471), VANILLA, name="Door")
    b.wall((0, 0.926, 3.458), (3.807, 0.214, 0.192), REDWOOD, name="Head")
    b.wall((0, -0.313, 3.648), (4.416, 5.052, 0.172), VANILLA, 0.042, "Shade")
    for i in range(18):
        b.box(
            ((i - 8.5) * 0.246, -0.313, 3.794),
            (0.242, 5.075, 0.129),
            RED if i % 2 else VANILLA,
            0.018,
            "Stripe",
            segs=1,
        )
    for y, s in [(2.183, 1), (-2.789, -1)]:
        b.box((0, y, 3.843), (2.73, 0.173, 1.319), REDWOOD, 0.048, "Board")
        b.label_face("rescue", (0, y + 0.089 * s, 3.843), (0, s, 0), 2.652, 1.273)
    b.disc((-1.771, 1.862, 3.452), 0.041, 4.733, NAVY, 10, name="Flagpole")
    b.ball((-1.771, 1.862, 5.862), 0.088, BELL, "Finial")
    for j in (0, 1):
        vertices = []
        for i in range(13):
            y = 1.862 + i * 0.118
            x = -1.771 + 0.134 * sin(i * 0.782)
            zz = 5.613 - 0.018 * i + 0.061 * cos(i * 0.511) - j * 0.396
            vertices.extend([(x, y, zz), (x, y, zz - 0.397)])
        faces = [(i, i + 1, i + 3, i + 2) for i in range(0, 24, 2)]
        b.mesh(
            vertices,
            faces + [tuple(reversed(f)) for f in faces],
            finish("cloth", RED if not j else "ffda4a"),
            "Flag",
        )
    b.save(poses=[ORIGIN], shadow=True)


def safety():
    b = Block("Safety", "Coast")
    # Buoy, lifeguard's observation stool, first-aid cabinet and rescue floats.
    belt(b, 0, 0)
    for ob in list(bpy.context.scene.objects):
        if ob.type == "MESH":
            ob.rotation_euler.z = -pi / 2
            ob.location = (-1.233, 2.711, 1.591)
    b.wall((-0.941, -0.183, 1.968), (1.269, 0.449, 0.109), HONEY, 0.021, "Watch desk")
    for s in [-1, 1]:
        b.box((-0.941 + s * 0.55, -0.181, 1.511), (0.078, 0.372, 0.926), DARK, name="Frame")
    b.barrier((-0.941, -0.183, 1.513), (1.271, 0.474, 0.922))
    b.disc((-0.925, -0.861, 1.367), 0.072, 0.584, NAVY, 12, name="Stool")
    b.disc((-0.925, -0.861, 1.644), 0.264, 0.077, REDWOOD, 20, name="Seat")
    b.barrier((-0.925, -0.861, 1.352), (0.482, 0.482, 0.588))
    b.disc((-0.925, -0.861, 1.091), 0.244, 0.052, NAVY, 16, name="Foot")
    b.box((0.823, -2.307, 2.45), (1.023, 0.226, 0.761), SAIL, 0.049, "Cabinet")
    for w, h in [(0.499, 0.143), (0.141, 0.505)]:
        b.box((0.823, -2.187, 2.45), (w, 0.015, h), "29936a", name="Cross")
    b.box((-0.551, -2.207, 1.962), (1.587, 0.143, 0.117), HONEY, name="Rack")
    for i in range(3):
        x = -1.062 + 0.492 * i
        b.ball((x, -2.12, 1.705), (0.168, 0.114, 0.462), "ff5723", "Rescue can", 14, 9)
        b.disc((x, -2.119, 1.783), 0.151, 0.093, SAIL, 12, name="Band")
        b.tube(
            [
                (x - 0.116, -2.12, 1.931),
                (x - 0.134, -2.12, 2.224),
                (x, -2.12, 2.277),
                (x + 0.141, -2.12, 2.218),
                (x + 0.115, -2.12, 1.906),
            ],
            0.024,
            RED,
            "Grip",
            8,
        )
    for x in [-0.939, -0.868]:
        b.rod((x, -0.252, 2.064), (x, -0.087, 2.064), 0.049, NAVY, "Binoculars", 12)
        b.rod((x, -0.091, 2.064), (x, -0.079, 2.064), 0.042, "568faf", "Lens")
    b.save(poses=[ORIGIN])
