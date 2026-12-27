"""Write a stand-in table game: tiles with numbers, two kinds of counters, a table in a small room, and what lies on it.

python3 Tools/Solace/stage_sample.py <folder>
Then, in a desktop build: Anify.Stage <folder>, and Anify.Show <folder>/next.json to see pieces move.
"""

import io
import json
import math
from pathlib import Path
import struct
import sys

from PIL import Image, ImageDraw, ImageFont

KINDS = 34
TILE = (.026, .036, .02)  # metres: across, up, deep
CELLS = 6  # tiles in a row of the picture


def picture():
    """One picture for all tiles: a number on ivory for each kind. The last cell is the green of the backs."""
    size = 128
    sheet = Image.new("RGB", (CELLS * size,) * 2, (28, 120, 84))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default(84)
    for kind in range(KINDS):
        x, y = kind % CELLS * size, kind // CELLS * size
        draw.rectangle((x, y, x + size - 1, y + size - 1), fill=(244, 238, 222))
        draw.text((x + size / 2, y + size / 2), str(kind + 1), font=font, anchor="mm", fill=((190, 40, 40), (30, 70, 160), (20, 110, 60))[kind % 3])
    out = io.BytesIO()
    sheet.save(out, "PNG")
    return out.getvalue()


def box(half, center=(0, 0, 0), face_uv=None, side_uv=(.99, .99)):
    """Positions, normals, texture coordinates and indices. face_uv is the picture on the +z side."""
    at, normals, uvs, indices = [], [], [], []
    for axis in range(3):
        for sign in (1, -1):
            n = [0, 0, 0]
            n[axis] = sign
            u = [0, 0, 0]
            u[0 if axis else 2] = 1 if axis else -1
            v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]]
            base = len(at)
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                at.append([center[i] + half[i] * (n[i] + a * u[i] + b * v[i]) for i in range(3)])
                normals.append(n)
                if face_uv and axis == 2 and sign == 1:
                    left, top, side = face_uv
                    uvs.append((left + side * (a + 1) / 2, top + side * (1 - b) / 2))
                else:
                    uvs.append(side_uv)
            indices += [base, base + 1, base + 2, base, base + 2, base + 3]
    return at, normals, uvs, indices


def cylinder(radius, height, sides=24):
    at, normals, uvs, indices = [], [], [], []
    ring = [(math.cos(i * math.tau / sides), math.sin(i * math.tau / sides)) for i in range(sides)]
    for i in range(sides):
        a, b = ring[i], ring[(i + 1) % sides]
        base = len(at)
        for (x, z), y in ((a, -1), (b, -1), (b, 1), (a, 1)):
            at.append((x * radius, y * height / 2, z * radius))
            normals.append((x, 0, z))
        indices += [base, base + 2, base + 1, base, base + 3, base + 2]
        for sign in (1, -1):
            base = len(at)
            for x, z in ((0, 0), a, b):
                at.append((x * radius, sign * height / 2, z * radius))
                normals.append((0, sign, 0))
            indices += [base, base + 2, base + 1] if sign == 1 else [base, base + 1, base + 2]
    return at, normals, [(.99, .99)] * len(at), indices


class Glb:
    def __init__(self):
        self.bin = bytearray()
        self.json = dict(asset=dict(version="2.0"), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[],
                         materials=[], textures=[dict(source=0)], images=[])

    def view(self, data):
        self.bin += b"\0" * (-len(self.bin) % 4)
        self.json["bufferViews"].append(dict(buffer=0, byteOffset=len(self.bin), byteLength=len(data)))
        self.bin += data
        return len(self.json["bufferViews"]) - 1

    def accessor(self, rows, kind):
        flat = [n for row in rows for n in row] if kind != "SCALAR" else rows
        data = struct.pack(f"<{len(flat)}{'H' if kind == 'SCALAR' else 'f'}", *flat)
        made = dict(bufferView=self.view(data), componentType=5123 if kind == "SCALAR" else 5126, count=len(rows), type=kind)
        if rows is flat or len(rows[0]) != 3:
            pass
        else:
            made.update(min=[min(r[i] for r in rows) for i in range(3)], max=[max(r[i] for r in rows) for i in range(3)])
        self.json["accessors"].append(made)
        return len(self.json["accessors"]) - 1

    def material(self, name, color, textured=False, rough=.7):
        pbr = dict(baseColorFactor=[*color, 1], roughnessFactor=rough, metallicFactor=0)
        if textured:
            pbr["baseColorTexture"] = dict(index=0)
        self.json["materials"].append(dict(name=name, pbrMetallicRoughness=pbr))
        return len(self.json["materials"]) - 1

    def node(self, name, parts=(), children=(), root=True, **rest):
        node = dict(name=name, **rest)
        if parts:
            self.json["meshes"].append(dict(primitives=[dict(material=material, indices=self.accessor(i, "SCALAR"), attributes=dict(
                POSITION=self.accessor(p, "VEC3"), NORMAL=self.accessor(n, "VEC3"), TEXCOORD_0=self.accessor(t, "VEC2")))
                for (p, n, t, i), material in parts]))
            node["mesh"] = len(self.json["meshes"]) - 1
        if children:
            node["children"] = list(children)
        self.json["nodes"].append(node)
        index = len(self.json["nodes"]) - 1
        if root:
            self.json["scenes"][0]["nodes"].append(index)
        return index

    def save(self, path):
        self.bin += b"\0" * (-len(self.bin) % 4)
        self.json["buffers"] = [dict(byteLength=len(self.bin))]
        text = json.dumps(self.json, separators=(",", ":")).encode()
        text += b" " * (-len(text) % 4)
        path.write_bytes(struct.pack("<5I", 0x46546C67, 2, 28 + len(text) + len(self.bin), len(text), 0x4E4F534A) + text +
                         struct.pack("<2I", len(self.bin), 0x004E4942) + self.bin)


def model(path):
    glb = Glb()
    glb.json["images"].append(dict(bufferView=glb.view(picture()), mimeType="image/png"))
    tiles = glb.material("tiles", (1, 1, 1), textured=True, rough=.4)
    felt, wood, wall, floor = (glb.material(n, c) for n, c in (
        ("felt", (.03, .16, .12)), ("wood", (.22, .1, .05)), ("wall", (.5, .42, .36)), ("floor", (.25, .16, .1))))
    red, blue = glb.material("red", (.7, .05, .04)), glb.material("blue", (.05, .12, .6))
    glb.json["extensionsUsed"] = ["KHR_lights_punctual"]
    glb.json["extensions"] = dict(KHR_lights_punctual=dict(lights=[dict(type="point", color=[1, .85, .65], intensity=6)]))
    lamp = glb.node("lamp", root=False, translation=[-1.2, .9, -1.4], extensions=dict(KHR_lights_punctual=dict(light=0)))
    table = glb.node("table", [(box((.45, .02, .45), (0, -.02, 0)), felt)] + [
        (box(half, center), wood) for half, center in (
            ((.49, .03, .02), (0, -.02, .47)), ((.49, .03, .02), (0, -.02, -.47)), ((.02, .03, .45), (.47, -.02, 0)), ((.02, .03, .45), (-.47, -.02, 0)),
            ((.06, .33, .06), (0, -.38, 0)))], root=False)
    room = glb.node("room", [(box((2, .02, 2), (0, -.74, 0)), floor)] + [
        (box(half, center), wall) for half, center in (
            ((2, 1.3, .02), (0, .55, -2)), ((2, 1.3, .02), (0, .55, 2)), ((.02, 1.3, 2), (2, .55, 0)), ((.02, 1.3, 2), (-2, .55, 0)), ((2, .02, 2), (0, 1.85, 0)))], root=False)
    glb.node("place", children=[table, room, lamp])
    half = [n / 2 for n in TILE]
    for kind in range(KINDS):
        cell = 1 / CELLS
        glb.node(f"tile-{kind + 1}", [(box(half, face_uv=(kind % CELLS * cell, kind // CELLS * cell, cell)), tiles)], translation=[kind * .04, 1, 0])
    for name, material in (("red", red), ("blue", blue)):
        glb.node(name, [(cylinder(.016, .008), material)])
    glb.save(path)


def shows():
    """136 tiles as in the middle of a round of mahjong: four hands, four rows of discards and the wall."""
    order = [(i * 37) % 136 for i in range(136)]
    wide, tall, deep = TILE
    objects = []

    def lay(at, turn=(0, 0, 0), **rest):
        tile = order[len(objects)]
        objects.append(dict(id=f"t{tile}", piece=f"tile-{tile // 4 + 1}", at=[round(n, 4) for n in at], turn=list(turn), **rest))

    def around(seat, x, z):
        """A place seen from the player, turned to one of the four sides."""
        a = math.radians(90 * seat)
        return x * math.cos(a) + z * math.sin(a), z * math.cos(a) - x * math.sin(a)

    for n in range(14):
        tile = order[len(objects)]
        objects.append(dict(id=f"t{tile}", piece=f"tile-{tile // 4 + 1}", hand=n, touch=True))
    for seat in (1, 2, 3):
        for n in range(13):
            x, z = around(seat, (n - 6) * (wide + .001), .39)
            lay((x, tall / 2, z), (0, 90 * seat, 0))
    for seat in range(4):
        for n in range(12):
            x, z = around(seat, (n % 6 - 2.5) * (wide + .001), .11 + n // 6 * (tall + .002))
            lay((x, deep / 2, z), (-90, 90 * seat, 0))
    left = 136 - len(objects)
    for n in range(left):
        seat = n * 4 // left
        place = n - math.ceil(seat * left / 4)
        x, z = around(seat, (place // 2 - 4) * (wide + .001), .29)
        lay((x, deep * (1.5 if place % 2 == 0 else .5), z), (90, 90 * seat, 0))
    counters = [dict(id=f"c{n}", piece=("red", "blue")[n % 2], at=[-.06 + n * .04, .004, 0], touch=True) for n in range(4)]
    seats = [dict(note="东 25000"), dict(note="南 25000", say="这一局我可不会让你。"), dict(note="西 25000")]
    first = dict(ms=0, objects=objects + counters, seats=seats)
    # The third tile is raised, the fourteenth is played, and two counters change places.
    later = json.loads(json.dumps(objects))
    later[2]["raised"] = True
    played = later[13]
    del played["hand"], played["touch"]
    played.update(at=[-2.5 * (wide + .001), deep / 2, .11 + 2 * (tall + .002)], turn=[-90, 0, 0])
    swapped = [dict(c, at=counters[(n + 1) % 4]["at"]) for n, c in enumerate(counters)]
    return first, dict(ms=600, objects=later + swapped, seats=[dict(note="东 25000", say="嗯……"), dict(note="南 25000"), dict(note="西 25000")])


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    model(folder / "stage.glb")
    first, later = shows()
    assert len(first["objects"]) == 140 and len({o["id"] for o in first["objects"]}) == 140
    (folder / "stage.json").write_text(json.dumps(dict(seats=[dict(name=n) for n in ("小满", "阿澄", "知夏")]), ensure_ascii=False))
    (folder / "show.json").write_text(json.dumps(first, ensure_ascii=False))
    (folder / "next.json").write_text(json.dumps(later, ensure_ascii=False))
