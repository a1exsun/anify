"""Build riichi.glb: the tiles, the small pieces, and the table in its tea room. Run it through make.ts, which draws the pictures.

Metres. In the glb y is up, the middle of the table top is the origin, and the player sits at +z.
Each root node but "place" is a piece with its origin in its own middle. Its front looks to +z and its top to +y, so
turn [0, 0, 0] stands a tile up with its face to the player, [-90, 0, 0] lays it face up and [90, 0, 0] face down.
    m0-m9 p0-p9 s0-s9 z1-z7   the tiles, named as in games/riichi/src/tiles.ts; 0 is the red five
    back                      a tile with an empty front, for every tile that the player may not see
    riichi-stick dealer dice  the stick lies along x; the dice show 1 in front, 6 behind, 2 on top, 5 below, 3 to the right, 4 to the left
A tile takes .034 x .0459 x .0255 with its gap, 1.5 times a real one. games/riichi-3d/src/layout.ts lays them out in these steps.

Here in Blender z is up and the player sits at -y, so the front of a piece looks to -y.
"""

import math
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[4] / "apps/ue/Tools/Solace"))
from lib import box, cyl, lathe, move, prism, reset, rod, sphere, surface, sweep, tube

PICTURES = Path(sys.argv[sys.argv.index("--") + 1])
TILE = .034 * .98
SIZE = (TILE, TILE * .75, TILE * 1.35)  # across, deep, high
ROUND = .0026
SHEET = (2048, 1024)
BACK, IVORY, RED = (1976, 64), (1976, 192), (1976, 320)  # places of plain colour in tiles.png
FLOOR, CEILING, WALL = -.72, 1.88, 2.3

reset()


def linear(code):
    return [(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4) for c in (int(code[i:i + 2], 16) / 255 for i in (1, 3, 5))]


def paint(name, color="#ffffff", rough=.85, glow=None, picture=None, glowing=False):
    mat = bpy.data.materials.new(name)
    mat.use_backface_culling = True
    shader = mat.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (*linear(color), 1)
    shader.inputs["Roughness"].default_value = rough
    if glow:
        shader.inputs["Emission Color"].default_value = (*linear(glow), 1)
        shader.inputs["Emission Strength"].default_value = 1
    if picture:
        node = mat.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = bpy.data.images.load(str(PICTURES / picture), check_existing=True)
        mat.node_tree.links.new(node.outputs["Color"], shader.inputs["Emission Color" if glowing else "Base Color"])
        if glowing:
            shader.inputs["Emission Strength"].default_value = 1
    return name


tiles = paint("tiles", rough=.4, picture="tiles.png")
picture = paint("picture", rough=.8, picture="room.png")
view = paint("view", "#000000", 1, picture="room.png", glowing=True)
plaster = paint("plaster", "#f8e9d2", .95, "#5c5144")
ceiling = paint("ceiling", "#fdf3e4", .95, "#8a8071")
wood = paint("wood", "#cc9c6b", .6)
dark = paint("dark-wood", "#91623f", .55)
felt = paint("felt", "#2f7d62", .95)
panel = paint("panel", "#24463f", .5)
screen = paint("screen", "#142824", .3, "#0d211c")
gold = paint("gold", "#d9b777", .45)
sage = paint("sage", "#9dbb98", .9)
rose = paint("rose", "#d98f86", .9)
paper = paint("paper", "#fff3dc", 1, "#c9b594")
lamp = paint("lamp", "#ffffff", 1, "#ffecd0")
china = paint("china", "#f7f3ea", .35)
blue = paint("blue", "#7fa6bd", .4)
leaf = paint("leaf", "#74a368", .85)
soil = paint("soil", "#6b4a38", .95)


def join(name, parts, parent=None):
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    if any(part.data.uv_layers for part in parts):  # a join keeps only the layers of the first part
        for part in parts:
            (part.data.uv_layers[0] if part.data.uv_layers else part.data.uv_layers.new()).name = "UVMap"
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    bpy.ops.object.transform_apply()
    made = parts[0]
    made.name = made.data.name = name
    made.parent = parent
    return made


# ---- the pieces: all in one material, coloured by where their texture coordinates point

def color(ob, uv_of):
    """uv_of(normal, corner) gives a place in tiles.png in pixels from its top left."""
    layer = ob.data.uv_layers.new(name="UVMap")
    for face in ob.data.polygons:
        for loop in face.loop_indices:
            x, y = uv_of(face, ob.data.vertices[ob.data.loops[loop].vertex_index].co)
            layer.data[loop].uv = (x / SHEET[0], 1 - y / SHEET[1])
    return ob


def rounded(size, radius, cut=None):
    """A box with round edges whose flat sides stay flat to the light."""
    ob = box((0, 0, 0), size, tiles, radius, 3)
    if cut is not None:
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, cut, 0), plane_no=(0, 1, 0))
        bm.to_mesh(ob.data)
        bm.free()
    inner = [s / 2 - radius for s in size]
    ob.data.normals_split_custom_set_from_vertices(
        [Vector(c - max(-i, min(i, c)) for c, i in zip(v.co, inner)).normalized() for v in ob.data.vertices])
    return ob


def tile(name, cell=None):
    seam = SIZE[1] * .16  # the coloured back is a third of the thickness
    wide, high = 256 / 1.35, 256

    def uv_of(face, at):
        if face.center.y > seam:
            return BACK
        if cell is None or face.normal.y > -.5:
            return IVORY
        return (cell[0] + .5 + at.x / SIZE[0]) * wide, (cell[1] + .5 - at.z / SIZE[2]) * high
    join(name, [color(rounded(SIZE, ROUND, seam), uv_of)])


for row, suit in enumerate("mpsz"):
    for at in range(7 if suit == "z" else 10):
        tile(f"{suit}{at + 1 if suit == 'z' else at}", (at, row))
tile("back")

join("riichi-stick", [color(rounded((.13, .005, .011), .0018), lambda *_: IVORY)] + [
    color(cyl((0, side * .0025, 0), .0036, .0006, tiles, 20, (90, 0, 0)), lambda *_: RED) for side in (-1, 1)])


def dealer(face, at):
    return RED if abs(face.normal.y) < .5 else (1976 - at.x / .046 * 128 * (1 if face.normal.y > 0 else -1), 448 - at.z / .046 * 128)


join("dealer", [color(rounded((.046, .009, .046), .0035), dealer)])


def pips(face, at):
    n = face.normal
    axis = max(range(3), key=lambda i: abs(n[i]))
    if abs(n[axis]) < .9:
        return IVORY
    number = {(1, -1): 1, (1, 1): 6, (2, 1): 2, (2, -1): 5, (0, 1): 3, (0, -1): 4}[axis, 1 if n[axis] > 0 else -1] - 1
    u, v = [c for i, c in enumerate(at) if i != axis]
    return 1944 + number % 2 * 64 + u / .022 * 64, 544 + number // 2 * 64 - v / .022 * 64


join("dice", [color(rounded((.022, .022, .022), .003), pips)])

# ---- the place

place = bpy.data.objects.new("place", None)
bpy.context.scene.collection.objects.link(place)


def add(name, *parts):
    """Flat sides stay flat beside round edges, and sharp edges stay sharp."""
    made = join(name, list(parts), place)
    made.data.set_sharp_from_angle(angle=math.radians(40))
    made.modifiers.new("normals", "WEIGHTED_NORMAL").keep_sharp = True
    return made


def sheet(corners, area, mat=picture):
    """One flat rectangle, seen from the side where its corners run against the clock, with a part of room.png (x, y, w, h) on it."""
    x, y, w, h = area
    a, b, _, d = [Vector(c) for c in corners]
    ob = surface(lambda u, v: a + (b - a) * u + (d - a) * v, 1, 1, mat, uv=True)
    for loop in ob.data.uv_layers[0].data:
        u, v = loop.uv
        loop.uv = ((x + 1 + u * (w - 2)) / 1024, 1 - (y + h - 1 - v * (h - 2)) / 1024)
    return ob


def ring(half, z, wide, high, mat, corner=.05):
    """A square frame with round corners, its inner side at half."""
    path = [(s[0] * (half - corner) + corner * math.cos(a), s[1] * (half - corner) + corner * math.sin(a), z)
            for q, s in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))) for a in (math.pi / 2 * (q + i / 6) for i in range(7))]
    r = min(wide, high) * .3
    profile = [(cx + r * math.cos(a), cy + r * math.sin(a))
               for q, (cx, cy) in enumerate(((wide - r, high - r), (r, high - r), (r, r), (wide - r, r))) for a in (math.pi / 2 * (q + i / 3) for i in range(4))]
    return sweep(profile, path, mat, closed=True)


def plate(half, z, high, mat, corner=.02):
    points = [(s[0] * (half - corner) + corner * math.cos(a), s[1] * (half - corner) + corner * math.sin(a), z)
              for q, s in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))) for a in (math.pi / 2 * (q + i / 6) for i in range(7))]
    return prism(points, (0, 0, high), mat)


def around(make):
    return [part for turn in range(4) for part in move(make(), rot=(0, 0, turn * 90))]


# The rivers begin .104 from the middle, so everything there is within .098 and lower than a lying tile.
add("table",
    box((0, 0, -.02), (1.06, 1.06, .04), felt), ring(.52, -.05, .06, .07, wood), ring(.516, -.002, .006, .006, gold, .048),
    plate(.098, 0, .003, gold), plate(.095, 0, .0045, panel, .018), plate(.036, 0, .006, gold, .01), plate(.0335, 0, .0068, panel, .009),
    *around(lambda: [box((0, -.066, .0045), (.088, .034, .003), screen, .001), box((0, -.0435, .0045), (.05, .003, .0022), gold, .0008)]),
    *around(lambda: [box((0, -.5, -.095), (.94, .035, .11), wood, .008), box((.49, -.49, (FLOOR - .04) / 2), (.075, .075, -.04 - FLOOR), wood, .016)]))


def chair():
    seat = -.29
    legs = [rod((x * .19, y * .18, seat - .03), (x * .215, y * .205, FLOOR), .017, dark) for x in (-1, 1) for y in (-1, 1)]
    posts = [tube([(x * .19, -.18, seat - .03), (x * .195, -.21, seat + .2), (x * .195, -.25, seat + .46)], .016, dark) for x in (-1, 1)]
    rail = [tube([(-.22 + .055 * i, -.25 - .035 * math.sin(math.pi * i / 8), z) for i in range(9)], r, dark) for z, r in ((seat + .46, .022), (seat + .2, .013))]
    slats = [rod((x, -.235 - .03 * math.cos(x * 7), seat + .2), (x, -.25 - .034 * math.cos(x * 7), seat + .45), .009, dark) for x in (-.1, -.035, .035, .1)]
    return legs + posts + rail + slats + [box((0, 0, seat - .02), (.44, .43, .035), dark, .014, 3), box((0, .005, seat + .022), (.41, .4, .06), sage, .027, 4)]


for i, name in enumerate(("chair-player", "chair-right", "chair-opposite", "chair-left")):
    add(name, *move(move(chair(), loc=(0, -.86, 0)), rot=(0, 0, 90 * i)))

boards = []
for row in range(23):
    y = -WALL + row * .2
    x = -WALL - (row * 7 % 5) * .28
    for n in range(4):
        a, b = max(-WALL, x + n * 1.6), min(WALL, x + (n + 1) * 1.6)
        if a < b:
            boards.append(sheet([(a, y, FLOOR), (b, y, FLOOR), (b, y + .2, FLOOR), (a, y + .2, FLOOR)], (0, 512 + (row * 5 + n * 3) % 8 * 64, (b - a) / 1.6 * 1024, 64)))
add("floor", *boards)
mat_top = FLOOR + .012
add("mat", box((0, 0, FLOOR + .005), (2.9, 2.9, .01), sage, .004),
    *(sheet([(x, y, mat_top), (x + 1.36, y, mat_top), (x + 1.36, y + 1.36, mat_top), (x, y + 1.36, mat_top)], (768, 0, 256, 512)) for x in (-1.38, .02) for y in (-1.38, .02)))

middle, tall = (FLOOR + CEILING) / 2, CEILING - FLOOR
add("walls", *around(lambda: [
    box((0, WALL + .05, middle), (WALL * 2 + .2, .1, tall), plaster),
    box((0, WALL - .012, FLOOR + .42), (WALL * 2, .024, .84), wood),
    *(box((x * .46, WALL - .03, FLOOR + .44), (.38, .02, .6), wood, .008) for x in range(-4, 5)),
    box((0, WALL - .025, FLOOR + .87), (WALL * 2, .05, .05), dark, .012), box((0, WALL - .022, FLOOR + .05), (WALL * 2, .044, .1), dark, .01),
    box((0, WALL - .025, CEILING - .04), (WALL * 2, .05, .08), dark, .012)]))
add("ceiling", box((0, 0, CEILING + .05), (WALL * 2 + .2, WALL * 2 + .2, .1), ceiling),
    *(box((x, 0, CEILING - .03), (.09, WALL * 2, .06), wood, .012) for x in (-1.5, -.75, .75, 1.5)))
# It stays above the light that the scene hangs 12 cm below the ceiling.
add("ceiling-lamp", cyl((0, 0, CEILING - .015), .36, .03, wood, 48, bevel=.008), cyl((0, 0, CEILING - .05), .32, .05, lamp, 48, bevel=.02))


def circle(r, y, z, n=48):
    return [(r * math.cos(math.tau * i / n), y, z + r * math.sin(math.tau * i / n)) for i in range(n)]


# Opposite the player: a round window over a low cabinet, a scroll and a branch in a vase.
high, r = .82, .62
glass = surface(lambda u, v: (r * v * math.sin(math.tau * u), WALL - .006, high + r * v * math.cos(math.tau * u)), 48, 1, view)
layer = glass.data.uv_layers[0]
for loop in glass.data.loops:
    at = glass.data.vertices[loop.vertex_index].co
    layer.data[loop.index].uv = ((256 + at.x / r * 254) / 1024, 1 - (256 - (at.z - high) / r * 254) / 1024)
bars = [rod((x, WALL - .03, high - math.sqrt(r * r - x * x)), (x, WALL - .03, high + math.sqrt(r * r - x * x)), .011, dark, 8) for x in (-.36, .36)]
bars += [rod((-math.sqrt(r * r - z * z), WALL - .03, high + z), (math.sqrt(r * r - z * z), WALL - .03, high + z), .011, dark, 8) for z in (-.36, .36)]
add("window", glass, tube(circle(r + .02, WALL - .02, high), .042, dark, closed=True, segs=12), *bars)


def cabinet(x, y, w, d, h, doors):
    parts = [box((x, y, FLOOR + h / 2 + .03), (w, d, h - .06), wood, .012), box((x, y, FLOOR + h), (w + .06, d + .05, .04), dark, .014)]
    each = w / doors
    for i in range(doors):
        at = x - w / 2 + each * (i + .5)
        parts += [box((at, y - d / 2 - .006, FLOOR + h / 2 + .03), (each - .04, .02, h - .16), plaster, .006), sphere((at + each * .36, y - d / 2 - .026, FLOOR + h / 2 + .06), .014, gold, 16, 8)]
        parts += [box((at + s * each / 5, y - d / 2 - .018, FLOOR + h / 2 + .03), (.012, .008, h - .16), wood) for s in (-1, 1)]
        parts += [box((at, y - d / 2 - .018, FLOOR + h / 2 + .03), (each - .04, .008, .012), wood)]
    return parts + [box((x + s * (w / 2 - .06), y, FLOOR + .03), (.06, d - .06, .06), dark) for s in (-1, 1)]


def teapot(x, y, z, mat):
    body = [(0, 0), (.05, 0), (.085, .03), (.09, .06), (.07, .1), (.04, .118), (0, .12)]
    return [lathe(body, mat, (x, y, z), 32), sphere((x, y, z + .128), .013, gold, 16, 8), tube([(x + .075, y, z + .05), (x + .12, y, z + .075), (x + .135, y, z + .11)], [.018, .012, .009], mat),
            tube([(x + .07 * math.cos(a), y, z + .1 + .085 * math.sin(a)) for a in (math.pi * i / 12 for i in range(13))], .007, dark, 8)]


def cup(x, y, z, mat):
    return [lathe([(0, 0), (.02, 0), (.032, .02), (.036, .052), (.032, .052), (.028, .02), (0, .012)], mat, (x, y, z), 24)]


def jar(x, y, z, s, mat):
    return [lathe([(0, 0), (.05 * s, 0), (.075 * s, .05 * s), (.07 * s, .11 * s), (.045 * s, .14 * s), (0, .14 * s)], mat, (x, y, z), 28),
            lathe([(0, .135 * s), (.052 * s, .135 * s), (.05 * s, .16 * s), (.012 * s, .168 * s), (0, .19 * s)], wood, (x, y, z), 28)]


top = FLOOR + .55 + .02
add("cabinet", *cabinet(0, WALL - .24, 1.9, .36, .55, 4))
add("tea-set", box((-.52, WALL - .24, top + .008), (.52, .26, .016), dark, .006), *teapot(-.6, WALL - .24, top + .016, blue),
    *cup(-.4, WALL - .29, top + .016, china), *cup(-.34, WALL - .2, top + .016, china), *jar(.42, WALL - .24, top, 1.1, rose), *jar(.62, WALL - .24, top, .85, china))


def scroll(x):
    y = WALL - .035
    return [sheet([(x - .19, y, .37), (x + .19, y, .37), (x + .19, y, 1.13), (x - .19, y, 1.13)], (512, 0, 256, 512)),
            box((x, y + .008, .75), (.46, .01, 1.0), sage), *(rod((x - .26, y, z), (x + .26, y, z), .017, dark) for z in (.25, 1.25)),
            tube([(x - .2, y, 1.26), (x, y, 1.42), (x + .2, y, 1.26)], .004, gold, 6)]


add("scroll", *scroll(-1.35))


def leaf_at(root, angle, up, long, wide):
    way = Vector((math.cos(angle) * math.cos(up), math.sin(angle) * math.cos(up), math.sin(up)))
    side = way.cross(Vector((0, 0, 1))).normalized()

    def at(u, v):
        return Vector(root) + way * long * v + side * (u - .5) * wide * math.sin(math.pi * min(.97, v * .92 + .05)) + Vector((0, 0, -long * .35 * v * v))
    return surface(at, 2, 5, leaf)


def bamboo(x, y):
    parts = [lathe([(0, 0), (.13, 0), (.17, .1), (.175, .26), (.19, .3), (.165, .3), (.155, .26), (0, .26)], china, (x, y, FLOOR), 36), cyl((x, y, FLOOR + .262), .155, .01, soil)]
    for i in range(6):
        a = i * 2.4
        foot, tip = Vector((x + .08 * math.cos(a), y + .08 * math.sin(a), FLOOR + .26)), Vector((x + .2 * math.cos(a), y + .2 * math.sin(a), FLOOR + 1.35 + .11 * (i * 3 % 5)))
        parts.append(rod(foot, tip, .011, leaf, 10))
        for n in range(9):
            parts.append(leaf_at(foot.lerp(tip, .35 + .65 * n / 8), a + n * 2.1, .35, .24, .045))
    return parts


add("bamboo", *bamboo(1.85, 1.82))


def lantern(x, y):
    ribs = []
    for i in range(7):
        z, a = FLOOR + .62 + .11 * i, (i - 3) / 3.6
        ribs.append(tube([(x + (.2 * math.sqrt(1 - a * a * .72) + .002) * math.cos(t), y + (.2 * math.sqrt(1 - a * a * .72) + .002) * math.sin(t), z) for t in (math.tau * k / 32 for k in range(32))], .004, wood, 6, True))
    body = [(0, FLOOR + .59)] + [(.2 * math.sqrt(1 - ((i - 8) / 9.6) ** 2 * .72), FLOOR + .6 + .7 * i / 16) for i in range(17)] + [(0, FLOOR + 1.31)]
    return ribs + [lathe(body, lamp, (x, y, 0), 32), cyl((x, y, FLOOR + .59), .125, .03, dark, bevel=.006), cyl((x, y, FLOOR + 1.31), .125, .03, dark, bevel=.006),
                   *(rod((x + .1 * math.cos(a), y + .1 * math.sin(a), FLOOR + .58), (x + .19 * math.cos(a), y + .19 * math.sin(a), FLOOR), .013, dark) for a in (.5, .5 + math.tau / 3, .5 + math.tau * 2 / 3))]


add("lantern-back", *lantern(-1.9, 1.86))
add("lantern-front", *lantern(1.9, -1.86))


def shoji(x, w, z, h, out=.02):
    """Lit paper in a lattice, made for the wall opposite the player and then turned."""
    y = WALL - out
    parts = [box((x, y - .004, z), (w, .02, h), paper)]
    parts += [box((x + s * w / 2, y - .02, z), (.05, .05, h + .05), dark, .008) for s in (-1, 1)] + [box((x, y - .02, z + s * h / 2), (w, .05, .05), dark, .008) for s in (-1, 1)]
    parts += [box((x - w / 2 + w * i / 4, y - .018, z), (.016, .02, h), wood) for i in (1, 2, 3)] + [box((x, y - .018, z - h / 2 + h * i / 5), (w, .02, .016), wood) for i in range(1, 5)]
    return parts


add("shoji-right", *move(shoji(-.47, .9, .82, 1.2) + shoji(.47, .9, .82, 1.2), rot=(0, 0, -90)))
add("bench-right", *move([box((0, WALL - .22, FLOOR + .2), (1.7, .38, .4), wood, .014), *(box((x, WALL - .22, FLOOR + .43), (.54, .37, .08), rose, .034, 4) for x in (-.56, 0, .56))], rot=(0, 0, -90)))


def shelves():
    parts = [box((s * .66, WALL - .15, .3), (.04, .28, 2.04), dark, .008) for s in (-1, 1)] + [box((0, WALL - .02, .3), (1.3, .03, 2.0), wood)]
    levels = [FLOOR + .06, FLOOR + .52, FLOOR + .96, FLOOR + 1.38, FLOOR + 1.78]
    parts += [box((0, WALL - .15, z), (1.3, .28, .035), dark, .008) for z in levels] + [box((0, WALL - .15, 1.32), (1.42, .32, .05), dark, .012)]
    y = WALL - .16
    for i, x in enumerate((-.45, -.15, .15, .45)):
        parts += jar(x, y, levels[1] + .018, 1.35, (china, blue, china, rose)[i])
    parts += teapot(-.35, y, levels[2] + .018, rose) + [p for x in (.05, .17, .29, .41) for p in cup(x, y, levels[2] + .018, china)]
    parts += [box((-.5 + i * .052, y, levels[3] + .018 + h / 2), (.045, .18, h), (rose, sage, china, blue, gold)[i % 5], .006) for i, h in enumerate((.24, .27, .22, .26, .25, .23, .28))]
    parts += jar(.12, y, levels[3] + .018, 1.1, sage) + teapot(.4, y, levels[3] + .018, china)
    parts += [box((x, y, levels[0] + .16), (.5, .22, .28), gold, .03, 3) for x in (-.33, .33)]
    return parts


add("shelves", *move(shelves(), rot=(0, 0, 90)))
add("door", *move([*shoji(-.42, .82, FLOOR + 1.03, 2.0, .06), *shoji(.42, .82, FLOOR + 1.03, 2.0, .06), box((0, WALL - .05, FLOOR + 2.1), (1.9, .11, .09), dark, .012)], rot=(0, 0, 180)))
add("scroll-front", *move(scroll(1.4), rot=(0, 0, 180)))


def light(name, at, candela, color):
    data = bpy.data.lights.new(name, "POINT")
    data.energy, data.color = candela * 4 * math.pi, linear(color)
    ob = bpy.data.objects.new(name, data)
    ob.location, ob.parent = at, place
    bpy.context.scene.collection.objects.link(ob)


light("lantern-back-light", (-1.6, 1.55, .5), 3, "#ffdcae")
light("lantern-front-light", (1.6, -1.55, .5), 3, "#ffdcae")
light("window-light", (0, 1.5, .95), 2.2, "#e6f1ff")
light("ceiling-light", (0, 0, 1.45), 2.6, "#ffeeda")

bpy.ops.export_scene.gltf(filepath=str(HERE / "riichi.glb"), export_format="GLB", export_apply=True, export_lights=True, export_animations=False,
                          export_skins=False, export_morph=False, export_import_convert_lighting_mode="COMPAT", export_unused_images=False)
