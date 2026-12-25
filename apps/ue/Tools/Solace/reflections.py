"""Interior reflection probes baked against the actual Blender geometry, in metres."""

# Glass centre, sign along the normal axis, room depth, in-plane bounds, roughness.
PROBES = {
    "West": ((-3.60, 0, 1.45), 1, 6.62, (-2.5, 2.5), 0.24),
    "Bay": ((15, 4.925, 1.45), -1, 6.8, (3.72, 6.13), 0.28),
    "Breakfast": ((-3.60, 5.51, 1.45), 1, 7.18, (2.52, 8.50), 0.26),
    "Library": ((-3.60, 11.62, 1.45), 1, 7.18, (8.50, 14.74), 0.29),
    "Oven": ((2.961, 0.355, 1.463), -1, 6.50, (-2.5, 2.5), 0.15),
    "Display": ((-0.4, 11.014, 1.239), 1, 3.3, (-3.6, 3.6), 0.284),
    "Pearl": ((3.8305, 8.49, 1.649), 1, 6.27, (6.25, 14.74), 0.11),
    "Mirror": ((10.321, 10.892, 1.746), 1, 4.66, (9.62, 14.74), 0.11),
}


def normal_axis(label):
    return 1 if label == "Display" else 0


class ProbeScene:
    """Retain authored UV seams across Blender's per-room scene resets."""

    def __init__(self):
        self.vertices = []
        self.faces = []
        self.paints = []
        self.atlas = {}

    def add(self, mesh, points, polygons):
        from palette import MATERIALS, MODEL_TEXTURES

        offset = len(self.vertices)
        self.vertices.extend(points)
        uv = mesh.uv_layers[0].data
        textured = {}
        for face, (indices, material) in enumerate(polygons):
            if material.startswith("M_Solace") or material in ("MI_CurtainSage", "MI_S9SeaLinen"):
                continue
            label = MATERIALS[material].get("tex")
            if label in MODEL_TEXTURES:
                textured[face] = (mesh.materials[mesh.polygons[face].material_index].name, label,
                                  MATERIALS[material].get("tile", 1))
                continue
            self.faces.append(tuple(i + offset for i in indices))
            self.paints.append(material)
        if textured:
            for tri in mesh.loop_triangles:
                if tri.polygon_index not in textured:
                    continue
                material, label, tile = textured[tri.polygon_index]
                self.atlas[len(self.faces)] = (label, tuple((*(uv[i].uv*tile), 0.) for i in tri.loops))
                self.faces.append(tuple(i + offset for i in tri.vertices))
                self.paints.append(material)


def apply_paint(pixels, hits):
    """Evaluate bilinear UV0 in linear light, one source atlas at a time."""
    import bpy
    import numpy as np
    from palette import MODEL_TEXTURES

    for label, samples in hits.items():
        image = bpy.data.images.load(str(MODEL_TEXTURES[label]))
        assert image.colorspace_settings.name == "sRGB", (label, image.colorspace_settings.name)
        width, height = image.size
        rgba = np.empty((height, width, 4), dtype=np.float32)
        image.pixels.foreach_get(rgba.ravel())
        # Blender exposes the encoded bytes of these PNGs through foreach_get.
        # Convert the 256 channel values before filtering, just like an sRGB sampler.
        assert not image.is_float
        bpy.data.images.remove(image)
        encoded = np.arange(256, dtype=np.float32) / 255.
        decode = np.where(encoded <= .04045, encoded / 12.92, ((encoded + .055) / 1.055)**2.4)
        rgb = decode[np.rint(rgba[:, :, :3]*255).astype(np.uint8)]
        row, col, u, v = np.asarray(samples).T
        x = np.clip(u*width-.5, 0, width-1)
        y = np.clip(v*height-.5, 0, height-1)
        i, j = x.astype(int), y.astype(int)
        right, up = np.minimum(i+1, width-1), np.minimum(j+1, height-1)
        dx, dy = (x-i)[:, None], (y-j)[:, None]
        a = rgb[j, i]*(1-dx) + rgb[j, right]*dx
        b = rgb[up, i]*(1-dx) + rgb[up, right]*dx
        pixels[row.astype(int), col.astype(int), :3] *= a*(1-dy) + b*dy


def bake(scene, directory):
    import os
    import bpy
    import numpy as np
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    from palette import MATERIALS, REFLECTANCE
    from mathutils.geometry import barycentric_transform

    vertices, faces, paints = scene.vertices, scene.faces, scene.paints
    tree = BVHTree.FromPolygons(vertices, faces)

    # Diffuse approximation for the small, filtered reflection only. No actors.
    colors = {}
    for key in set(paints):
        spec = MATERIALS[key.removesuffix("_Day").removesuffix("_Fresco")]
        rgb = spec.get("preview", spec.get("tint", (1, 1, 1)))
        if key.startswith("MI_S9"):
            rgb = spec.get("glow", spec["tint"])[:3]
        if key == "MI_Marble":
            rgb = (0.78, 0.76, 0.71)
        if key == "MI_WallTile":
            rgb = (0.65, 0.69, 0.69)
        colors[key] = Vector(tuple(c**2.2 for c in rgb)) * REFLECTANCE.get(key, 1.)

    for label, (center, sign, depth, bounds, roughness) in PROBES.items():
        size = {"Breakfast": 256, "Library": 256, "Display": 128, "Pearl": 512}.get(label, 512)
        axis = normal_axis(label)
        origin = Vector(center)
        # Start inside the room, beyond blinds, hardware and tap spouts.
        origin[axis] += sign * {"Bay": 0.28, "Oven": 0.08, "Mirror": 0.21, "Pearl": 0.21, "Display": 0.02}.get(label, 0.26)
        # Mirror mullions should remain vertical in texture space. Supersample offline
        # to avoid shimmering high-contrast edges without extra runtime lookups.
        mirror = label in ("Mirror", "Pearl")
        samples = size * 2 if mirror else size
        pixels = np.empty((samples, samples, 4), dtype=np.float32)
        hits = {}
        for row in range(samples):
            v = (row + 0.5) / samples - 0.5
            for column in range(samples):
                u = (column + 0.5) / samples - 0.5
                if mirror:
                    y = 2 * u
                    normal_component = 1 - abs(y)
                    z = max(normal_component, abs(y)) * 2*v / (1 - 2*abs(v))
                else:
                    y, z = u + v, v - u
                    normal_component = sign * (1 - abs(y) - abs(z))
                direction = Vector((y, normal_component, z) if axis else (normal_component, y, z))
                pos, normal, index, distance = tree.ray_cast(origin, direction, 16)
                if index is None or paints[index] == "MI_ChandelierGlow":
                    color = (0.72, 0.83, 0.87)
                elif "Glow" in paints[index]:
                    color = (1.0, 0.82, 0.57)
                else:
                    key = max(0, normal.z * 0.52 - normal.x * 0.38 + 0.22 * normal.y)
                    strength = (0.31 + key) * (0.68 + 0.32 * min(1, pos.z * 1.8))
                    color = colors[paints[index]] * strength
                    if index in scene.atlas:
                        label_tex, coords = scene.atlas[index]
                        a, b, c = faces[index]
                        uv = barycentric_transform(pos, vertices[a], vertices[b], vertices[c], *coords)
                        hits.setdefault(label_tex, []).append((row, column, uv.x, uv.y))
                pixels[row, column] = (*color, 1)
        apply_paint(pixels, hits)
        if mirror:
            pixels = pixels.reshape(size, 2, size, 2, 4).mean(axis=(1, 3))
        image = bpy.data.images.new(label, width=size, height=size, alpha=False, float_buffer=True)
        image.pixels.foreach_set(pixels.ravel())
        image.filepath_raw = os.path.join(directory, f"T_Solace{label}.png")
        image.file_format = "PNG"
        image.save()
        print("[solace] baked", image.filepath_raw)
