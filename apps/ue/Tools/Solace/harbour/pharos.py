"""South light, Port Meridian. Sixty-four treads wrap once to the watch gallery."""

from math import atan, degrees, sin, cos, pi, hypot
from mathutils import Vector
from atelier import Block, finish, metal, glow
from cove import PIER, CHALK, STONE, RED, NAVY, TURQUOISE, SAIL
from pier import DECK, BELL, TIMBER, MAPLE, HONEY, COPPER
from tower import DOWN as Z
from terminus import PANE

BASE = (PIER, 119, Z + DECK)
TURN = pi / 32
RISE = 0.17
TOP = 64 * RISE
MID = 3.72
MILK = finish("render", "fff3da")
LIGHT = finish("render", "db432a")
TREAD = finish("limestone", "e1d3bc")
BRICK = finish("limestone", "9a7658")
BLADE = metal("e5dbbc")


def here(t, r, z):
    a = pi - TURN * t
    return r * cos(a), r * sin(a), z


def segment(b, t, u, r0, r1, z, depth, skin, name):
    vs = [here(t, r0, z), here(u, r0, z), here(u, r1, z), here(t, r1, z)]
    b.shape(vs, (0, 0, -depth), skin, name)


def cage(b, r, z, h, sides):
    # Inscribed boxes form a regular convex polygon around the masonry.
    for k in range(sides):
        theta = (k + 0.5) * pi / sides
        b.barrier(
            (0.0, 0.0, z + h * 0.5),
            (2 * r * cos(pi / (2 * sides)), 2 * r * sin(pi / (2 * sides)), h),
            (0, degrees(theta), 0),
        )


def tower():
    b = Block("SouthLight", "Coast")
    cage(b, 2.782, 0, TOP, 12)
    b.disc((0, 0, TOP * 0.5), 2.752, TOP, MILK, 64, name="Whitewash")
    for j in (0, 1):
        z = 2.521 + j * 5.022
        b.disc((0, 0, z), 2.767, 2.361, LIGHT, 64, name="Vermilion band")
        for s in [-1, 1]:
            b.disc((0, 0, z + s * 1.263), 2.758, 0.051, LIGHT, 64, name="Stripe")
    for z, h, r, skin in [
        (0.22, 0.44, 2.866, BRICK),
        (0.474, 0.081, 2.901, CHALK),
        (0.539, 0.047, 2.878, COPPER),
        (TOP - 0.634, 0.376, 2.824, CHALK),
        (TOP - 0.667, 0.065, 2.843, NAVY),
        (TOP - 0.214, 0.219, 2.945, CHALK),
    ]:
        b.disc((0, 0, z), r, h, skin, 64, name="String course")
    # Portholes along the stair, each on the centre of a face of the drum.
    for j in range(8):
        t = j * 8 + 2.5
        p = Vector(here(t, 2.784, RISE * t + 1.438))
        n = Vector(here(t, 1, 0))
        tangent = Vector((-n.y, n.x, 0))
        up = Vector((0, 0, 1))
        for r, d, z, c in [
            (0.296, 0.128, 0, NAVY),
            (0.259, 0.031, 0.076, BELL),
            (0.207, 0.018, 0.09, "45717f"),
            (0.164, 0.011, 0.105, "6c9db2"),
        ]:
            b.disc(p + n * z, r, d, c, 24, (0, 90, 180.0 - t * 5.625), "Porthole")
        for i in range(8):
            a = pi * i / 4
            b.ball(p + n * 0.101 + (up * sin(a) + tangent * cos(a)) * 0.235, 0.015, BLADE, "Rivet", 6, 4)
        for e in (up, tangent):
            b.rod(p + n * 0.118 - e * 0.212, p + n * 0.118 + e * 0.212, 0.014, BELL, "Crossbar", 6)
    # Locked service door. The visitor stair starts on its west side.
    b.box((0, -2.784, 1.226), (1.535, 0.195, 2.456), NAVY, 0.038, "Reveal")
    b.box((0, -2.885, 1.181), (1.281, 0.093, 2.321), TURQUOISE, 0.017, "Access")
    for j in range(9):
        b.box(((j - 4) * 0.132, -2.937, 1.138), (0.015, 0.026, 2.11), NAVY, name="Groove")
    b.box((0, -2.954, 1.869), (1.3, 0.054, 0.646), CHALK, 0.03, "Enamel")
    b.label_face("jetty", (0, -2.985, 1.869), (0, -1, 0), 1.251, 0.609)
    b.box((0.453, -2.954, 1.021), (0.096, 0.058, 0.349), COPPER, 0.016, "Pull")
    b.ball((0.453, -3.048, 1.09), 0.076, BELL, "Knob")
    b.barrier((0, -2.795, 1.218), (1.492, 0.431, 2.44))
    b.save(poses=[BASE], shadow=True)


def baluster(b, t, r, z):
    b.rod(here(t, r, z - 0.038), here(t, r, z + 1.135), 0.047, NAVY, "Station", 8)
    b.ball(here(t, r, z + 1.138), 0.068, BELL, "Finial")
    b.rod(here(t, r, z - 0.039), here(t, r, z + 0.073), 0.069, TURQUOISE, "Foot", 8)


def spiral():
    b = Block("Helix")
    pitch = atan(RISE / (MID * TURN))
    for j in range(64):
        top = (j + 1) * RISE
        segment(b, j, j + 1, 2.714, 4.671, top - 0.058, 0.24, BRICK, "Riser")
        segment(b, j - 0.037, j + 1, 2.763, 4.727, top, 0.062, TREAD, "Tread")
        segment(b, j + 0.038, j + 0.119, 2.881, 4.592, top + 0.002, 0.017, COPPER, "Traction")
        # One continuous inclined walk per tread. Extra length covers the outside corner.
        b.barrier(
            here(j + 0.5, MID, top - 0.17), (0.518, 1.964, 0.153), (degrees(pitch), 90 - (j + 0.5) * 5.625, 0)
        )
        if j % 2 == 0:
            baluster(b, j + 0.5, 4.566, top)
            b.barrier(here(j + 1, 4.657, top + 1.021), (0.188, 0.987, 2.596), (0, 180 - (j + 1) * 5.625, 0))
        else:
            b.rod(here(j + 0.5, 4.566, top), here(j + 0.5, 4.566, top + 1.059), 0.019, NAVY, "Spindle", 6)
        if j % 4 == 1:
            b.rod(here(j, 2.768, top - 0.631), here(j, 4.491, top - 0.3), 0.056, NAVY, "Knee brace")
    for radius, h, width, color in [
        (4.566, 1.136, 0.052, HONEY),
        (4.566, 0.396, 0.028, NAVY),
        (4.566, 0.72, 0.023, NAVY),
    ]:
        path = [here(j + 0.5, radius, (j + 1) * RISE + h) for j in range(64)]
        path.extend([here(64, radius, TOP + h), here(64.5, 4.701, TOP + h)])
        b.tube(path, width, color, "Helical rail", 8)
    b.save(poses=[BASE], shadow=True)


def gallery():
    b = Block("LanternWalk")
    b.disc((0, 0, TOP - 0.067), 2.801, 0.135, CHALK, 64, name="Sun deck")
    for j in range(48):
        segment(b, j, j + 1, 2.79, 4.859, TOP, 0.206, CHALK, "Walkway")
        segment(b, j, j + 1, 4.483, 4.562, TOP + 0.005, 0.012, TURQUOISE, "Edge")
        segment(b, j, j + 1, 4.833, 4.883, TOP + 0.077, 0.318, LIGHT, "Trim")
        if j % 2 == 0:
            b.barrier(here(j + 1, 3.491, TOP - 0.104), (2.71, 0.99, 0.208), (0, 180 - (j + 1) * 5.625, 0))
            b.barrier(here(j + 1, 4.803, TOP + 1.387), (0.173, 1.033, 2.963), (0, 180 - (j + 1) * 5.625, 0))
            baluster(b, j + 0.5, 4.701, TOP)
        if j % 4 == 2:
            b.rod(here(j, 2.674, TOP - 0.933), here(j, 4.618, TOP - 0.214), 0.084, NAVY, "Bracket", 8)
        for t in [0.18, 0.62]:
            b.rod(here(j + t, 4.701, TOP), here(j + t, 4.701, TOP + 1.13), 0.021, NAVY, "Spindle", 6)
    # Maintain headroom over the rising quarter-turn beneath the lookout.
    for h, r, c in [(1.136, 0.052, HONEY), (0.376, 0.029, NAVY), (0.749, 0.024, NAVY)]:
        path = [here(j + 0.5, 4.701, TOP + h) for j in range(48)]
        path.append(here(48, 4.701, TOP + h))
        path.extend([here(48, 2.826, TOP + h), here(48, 2.725, TOP + h)])
        path.extend([here(j, 2.725, TOP + h) for j in range(49, 65)])
        b.tube(path, r, c, "Balcony rail", 8)
    for j in range(8):
        baluster(b, 48 + j * 2, 2.725, TOP)
        b.barrier(here(49 + j * 2, 2.719, TOP + 1.298), (0.141, 0.588, 2.769), (0, 180 - (49 + j * 2) * 5.625, 0))
    for r in [2.925, 3.81, 4.701]:
        baluster(b, 48, r, TOP)
    b.barrier((0, -3.702, TOP + 1.298), (0.117, 2.173, 2.796))
    cage(b, 2.78, TOP - 0.192, 0.192, 10)
    b.save(poses=[BASE], shadow=True)


def lens():
    b = Block("Fresnel")
    cage(b, 1.949, TOP, 5.21, 12)

    def cylinder(z, r, h, c, name, sides=32, r2=None):
        b.disc((0, 0, TOP + z), r, h, c, sides, name=name, r2=r2)

    cylinder(0.51, 1.938, 1.012, LIGHT, "Lamp room", 16)
    cylinder(0.138, 2.079, 0.227, NAVY, "Sill", 16)
    cylinder(0.878, 2.01, 0.132, CHALK, "Apron", 16)
    cylinder(1.044, 2.04, 0.153, NAVY, "Lip", 16)
    cylinder(3.651, 2.164, 0.195, NAVY, "Eave", 16)
    cylinder(3.801, 2.196, 0.121, BELL, "Drip", 16)
    cylinder(4.326, 2.207, 0.989, LIGHT, "Conical roof", 32, 0.321)
    cylinder(4.841, 0.392, 0.197, COPPER, "Funnel")
    cylinder(5.42, 0.061, 1.157, NAVY, "Finial")
    b.ball((0, 0, TOP + 6.009), 0.133, BELL, "Ball", 16, 8)
    for i in range(16):
        a = i * pi / 8

        def pos(z, r, t=a):
            return r * cos(t), r * sin(t), z + TOP

        b.rod(pos(1.04, 1.892), pos(3.621, 1.892), 0.062, NAVY, "Mullion", 8)
        b.rod(pos(3.844, 2.216), pos(4.842, 0.314), 0.023, COPPER, "Seam", 6)
        b.mesh(
            [pos(z, 1.886, a + u) for u, z in [(0, 1.083), (pi / 8, 1.083), (pi / 8, 3.585), (0, 3.585)]],
            [(0, 1, 2, 3)],
            PANE,
            "Gleaming facet",
        )
        if i % 2 == 0:
            b.rod(pos(1.067, 1.902), pos(3.582, 1.902, a + pi / 8), 0.028, NAVY, "Diagonal stay", 8)
    for z in [1.48, 3.18]:
        b.spin(
            (0, 0, TOP + z),
            [(1.866, -0.021), (1.915, -0.021), (1.915, 0.021), (1.866, 0.021), (1.866, -0.021)],
            NAVY,
            "Rim",
            16,
        )
    cylinder(1.289, 0.769, 0.417, NAVY, "Motor", 20)
    cylinder(1.56, 1.061, 0.221, COPPER, "Basin")
    cylinder(1.688, 1.151, 0.117, BELL, "Platter")
    # Faceted, stepped bands around a translucent lantern.
    for i in range(-5, 6):
        z = 2.397 + i * 0.116
        r = 1.127 - i * i * 0.009
        cylinder(z, r, 0.115, glow("ffd478") if i % 2 else glow("fff4b6"), "Dioptric ring", 32, r - 0.084)
        cylinder(z - 0.052, r + 0.006, 0.018, COPPER, "Stile")
    cylinder(3.098, 0.976, 0.184, COPPER, "Lid", 32, 0.592)
    cylinder(3.336, 0.397, 0.498, NAVY, "Flue", 16)
    for i in range(6):
        a = i * pi / 3
        b.rod(
            (1.111 * cos(a), 1.111 * sin(a), TOP + 1.656),
            (0.985 * cos(a), 0.985 * sin(a), TOP + 3.113),
            0.029,
            BELL,
            "Compression rod",
        )
    b.save(poses=[BASE])
