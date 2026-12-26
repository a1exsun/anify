"""Static diffuse transfer for the home. Coordinates throughout are metres."""
import json
import math
import os
import random

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from palette import MATERIALS, MODEL_DIR

SIZE = 1024
PAD = 32
# Texel rectangles, origins and signed metre spans. Share floor texels with
# both rugs: no shadow discontinuity or second layer of translucent tint.
FLOOR = (32, 32, 576, 864, (-3.72, -2.62, .025), (7.38, 0, 0), (0, 11.08, 0))
NORTH = (672, 32, 320, 128, (-3.72, -2.498, 0), (7.38, 0, 0), (0, 0, 2.9))
MEDIA = (672, 224, 320, 128, (-3.72, 2.498, 0), (7.38, 0, 0), (0, 0, 2.9))
CEILING = (672, 416, 320, 480, (-3.72, -2.62, 2.898), (7.38, 0, 0), (0, 11.08, 0))

# Broad attenuation needs only a few samples per metre in the remaining strip.
STUDY_CEILING = (816, 1000, 32, 16, (-3.72, 8.46, 2.898), (7.38, 0, 0), (0, 6.4, 0))

MUSIC_CEILING = (880, 1000, 64, 16, (3.66, -2.62, 2.898), (11.46, 0, 0), (0, 11.08, 0))

# Each tabletop and textile surface uses the bottom strip with a 16 texel gutter.
COFFEE = (
    (16, 944, 64, 64, (-1.59, -1.23, .394), (.88, 0, 0), (0, .88, 0)),
    (112, 944, 64, 64, (-.81, -1.18, .481), (.54, 0, 0), (0, .54, 0)),
)

SUPPER = (
    (208, 944, 152, 64, (-1.425, 4.9, .772), (2.85, 0, 0), (0, 1.2, 0)),
    (392, 944, 224, 32, (-1.344, 5.332, .7815), (2.688, 0, 0), (0, .336, 0)),
    (648, 944, 32, 32, (-.19, 4.94, .776), (.38, 0, 0), (0, .38, 0)),
    (712, 944, 32, 32, (-.19, 5.68, .776), (.38, 0, 0), (0, .38, 0)),
)
ORCHARD = (
    (776, 944, 144, 24, (-2.737, 7.846, .922), (3.444, 0, 0), (0, .568, 0)),
    (952, 944, 56, 20, (1.974, 2.59, .932), (1.572, 0, 0), (0, .56, 0)),
)
# The far napkin also receives the buffet light. Its 8 texel gutters fit under the runner.
NAPKIN = (424, 1000, 8, 16, (.212, 5.758, .786), (.10, 0, 0), (0, .224, 0))
TABLES = COFFEE + SUPPER + ORCHARD + (NAPKIN,)


def fresco_charts():
    charts = {}
    occupied = np.zeros((SIZE, SIZE), dtype=bool)
    for row in json.loads((MODEL_DIR / "Fresco" / "charts.json").read_text()):
        x, y, w, h = row["rect_blender"]
        assert row["rect_png"] == [x, SIZE-y-h, w, h]
        p = row["pad"]
        assert min(x, y, SIZE-x-w, SIZE-y-h) >= p
        area = occupied[y-p:y+h+p, x-p:x+w+p]
        assert not area.any()
        area[:] = True
        key = row["surface"] if "wall_plane" not in row else (tuple(row["normal"]), row["wall_plane"])
        charts.setdefault(key, []).append((x, y, w, h, row["origin"], row["du"], row["dv"]))
    return charts


FRESCO = fresco_charts()
RUNNERS = {"MI_S9MailRunner", "MI_S9Walkway", "MI_S9ShoreRug", "MI_S9RecitalRug", "MI_S9StudyRug"}


def galley_charts():
    # Use the spare west part of the floor and ceiling charts. West floors
    # below y=8.46 and the entire west ceiling already receive Daylight.
    rows = json.loads((MODEL_DIR / "Galley" / "charts.json").read_text())
    charts = {}
    used = np.zeros((SIZE, SIZE), dtype=bool)
    for row in rows:
        x, y, w, h = row["rect"]
        p = row["pad"]
        assert row["rect_png"] == [x, SIZE-y-h, w, h]
        chart = FRESCO["floor" if x < 512 else "ceiling"][0]
        a, b, width, height, origin, du, dv = chart
        xmax = a + width*(3.66-origin[0])/du[0]
        ymax = b + height*(8.46-origin[1])/dv[1] if x < 512 else b + height
        assert a <= x-p and b <= y-p and x+w+p <= xmax-p and y+h+p <= ymax-p
        area = used[y-p:y+h+p, x-p:x+w+p]
        assert not area.any()
        area[:] = True
        charts[row["surface"]] = (x, y, w, h, row["origin"], row["du"], row["dv"])
    return charts


GALLEY = galley_charts()


def fresco_receiver(part, mat, face):
    if part == "SM_SolaceKitchen":
        if mat == "MI_SageWall":
            return GALLEY["Shelves • liner"]
        x, y, z = face.center
        if mat == "MI_S9Reed":
            if face.normal.y > .999 and abs(y + 2.466) < .0001:
                return GALLEY["Splash_back"]
            if face.normal.x < -.999 and abs(x - 3.564) < .0001:
                return GALLEY["Splash_return"]
        return
    # Continuous ground coordinates under rugs. Wet rooms use their own tiled
    # floor and support shadows, and never receive this second layer.
    if mat in RUNNERS and face.center.z < .03:
        return FRESCO["floor"][0]
    if part != "SM_SolaceShell":
        return
    if mat == "MI_OakFloor" and face.normal.z > .99 and abs(face.center.z) < .001:
        return FRESCO["floor"][0]
    if mat != "MI_CreamPlaster":
        return
    if face.normal.z < -.99 and abs(face.center.z-2.9) < .001:
        return FRESCO["ceiling"][0]
    # Match only full-height wall runs. Exclude returns and mouldings.
    if abs(face.center.z-1.45) < .001 and face.area > .13*2.9:
        for axis in (0, 1):
            if abs(face.normal[axis]) > .999:
                key = tuple(round(v) for v in face.normal), round(face.center[axis], 3)
                for chart in FRESCO.get(key, ()):
                    _, _, _, _, origin, du, _ = chart
                    t = face.center[1-axis] - origin[1-axis]
                    if 0 <= t <= du[1-axis]:
                        return chart


def partition(ob):
    """Cut only architectural slabs, before UV0 is generated. No internal caps."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for point, axis in [((3.66, 0, 0), (1, 0, 0)), ((0, 8.46, 0), (0, 1, 0))]:
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
                               plane_co=point, plane_no=axis)
    bm.to_mesh(ob.data)
    bm.free()


def receiver(part, mat, face):
    x, y, z = face.center
    if (part == 'SM_SolaceShell' and mat == 'MI_CreamPlaster'
            and abs(z-2.9) < .001 and face.normal.z < -.99):
        if x < 3.66:
            return CEILING if y < 8.46 else STUDY_CEILING
    if part == 'SM_SolaceShell' and x < 3.66 and y < 8.46:
        if mat == 'MI_OakFloor' and face.normal.z > .99:
            return FLOOR
        if mat == 'MI_CreamPlaster':
            if abs(y + 2.5) < .001 and face.normal.y > .99:
                return NORTH
            if abs(y - 2.5) < .001 and face.normal.y < -.99:
                return MEDIA
    if part == 'SM_SolaceDining' and mat == 'MI_S9Bistro' and .7701 < z < .785:
        _, _, _, _, (cx, cy, _), (width, _, _), (_, depth, _) = NAPKIN
        if cx < x < cx+width and cy < y < cy+depth:
            return NAPKIN
    if face.normal.z > .999:
        charts = ()
        if part == 'SM_SolaceLounge' and mat == 'MI_S9Kiln':
            charts = COFFEE
        elif part == 'SM_SolaceDining' and mat == 'MI_S9Bistro':
            charts = SUPPER
        elif part == 'SM_SolaceDining' and mat == 'MI_S9Orchard':
            charts = ORCHARD
        for chart in charts:
            (_, _, _, _, (cx, cy, cz), (width, _, _), (_, depth, _)) = chart
            if abs(z + .002 - cz) < .0002 and cx < x < cx+width and cy < y < cy+depth:
                return chart
    if part in ('SM_SolaceLounge', 'SM_SolaceDining') and z < .03:
        if mat in ('MI_RugBorder', 'MI_S9Shoal', 'MI_S9SupperRug', 'MI_RugWool', 'MI_RugFringe', 'MI_BedCushionSage'):
            return FLOOR


def cloth_transfer(mesh, uv, material):
    """Store a single diffuse gain per vertex in UV1.x, without overlays or an extra sampler."""
    tree = BVHTree.FromPolygons([v.co for v in mesh.vertices], [p.vertices[:] for p in mesh.polygons])
    directions = []
    for i in range(48):
        angle = i*math.pi*(3-math.sqrt(5))
        r = math.sqrt((i+.5)/48)
        directions.append((r*math.cos(angle), r*math.sin(angle), math.sqrt(1-r*r)))
    gains = {}
    for face in mesh.polygons:
        if mesh.materials[face.material_index].name != material:
            continue
        for index in face.loop_indices:
            key = mesh.loops[index].vertex_index
            if key not in gains:
                vertex = mesh.vertices[key]
                n = vertex.normal
                assert n.length > .99
                u = n.orthogonal().normalized()
                v = n.cross(u)
                start = vertex.co + .002*n
                blocked = 0.
                for x, y, z in directions:
                    distance = tree.ray_cast(start, x*u+y*v+z*n, .22)[3]
                    if distance is not None:
                        blocked += (1-distance/.22)**2
                gains[key] = 1 - .68*blocked/len(directions)
            uv.data[index].uv = (gains[key], 0.)
    print('[daylight] upholstery vertices, min/max:', len(gains), min(gains.values()), max(gains.values()), flush=True)


def map_receivers(ob):
    if ob.name not in ('SM_SolaceShell', 'SM_SolaceLounge', 'SM_SolaceDining', 'SM_SolaceBedroom',
                       'SM_SolaceEntry', 'SM_SolaceStudy', 'SM_SolaceMusic', 'SM_SolaceDressing',
                       'SM_SolaceKitchen'):
        return
    mesh = ob.data
    uv = mesh.uv_layers.new(name='Daylight', do_init=False)
    if ob.name == 'SM_SolaceDressing':
        # The gallery side of the wardrobe faces away from the room lights.
        # The brass trim keeps its original finish, independent of this gain.
        inlay = mesh.attributes["inlay"]
        for face in mesh.polygons:
            if mesh.materials[face.material_index].name == "MI_S9Cordovan":
                gain = 1.875 if inlay.data[face.index].value else 1.
                for index in face.loop_indices:
                    uv.data[index].uv = (gain, 0.)
        mesh.attributes.remove(inlay)
        mesh.uv_layers.active_index = 0
        return
    if ob.name == 'SM_SolaceLounge':
        cloth_transfer(mesh, uv, 'MI_S9Loam')
    elif ob.name == 'SM_SolaceBedroom':
        cloth_transfer(mesh, uv, 'MI_S9Lagoon')
    slots = {}
    for face in mesh.polygons:
        mat = mesh.materials[face.material_index].name
        if mat == 'MI_S9Meridian':
            # Only the dial artwork occupies the upper left tile of Meridian.
            # Reuse the vertex gain input instead of relighting the wall and console.
            for i in face.loop_indices:
                u, v = mesh.uv_layers[0].data[i].uv
                dial = u < .5625 and v > .4375
                uv.data[i].uv = (2.4 if dial else 1., 0.)
            continue
        chart = receiver(ob.name, mat, face)
        name = mat + '_Day'
        if not chart:
            chart = fresco_receiver(ob.name, mat, face)
            name = mat + '_Fresco'
        if not chart:
            continue
        if name not in slots:
            slots[name] = len(mesh.materials)
            mesh.materials.append(bpy.data.materials.get(name) or bpy.data.materials.new(name))
        face.material_index = slots[name]
        x, y, w, h, origin, along, across = chart
        u, v = Vector(along), Vector(across)
        for i in face.loop_indices:
            delta = mesh.vertices[mesh.loops[i].vertex_index].co - Vector(origin)
            s, t = delta.dot(u)/u.length_squared, delta.dot(v)/v.length_squared
            assert -.001 <= s <= 1.001 and -.001 <= t <= 1.001, (mat, s, t)
            uv.data[i].uv = ((x+s*w)/SIZE, (y+t*h)/SIZE)
    mesh.uv_layers.active_index = 0
    print('[daylight]', ob.name, slots, flush=True)


def window_sun(tree, chart, normal):
    """Visibility of the harbour sun through actual glazing, slats, curtains and furniture."""
    # The sun of the painted harbour view (studio/harbour/quay.py), in source space, pointing toward it.
    direction = Vector((-.626439, .387796, .676157)).normalized()
    incidence = direction.dot(Vector(normal))
    if incidence <= 0:
        return 0.
    _, _, w, h, origin, along, across = chart
    a, b = Vector(along), Vector(across)
    u = direction.orthogonal().normalized()
    v = direction.cross(u)
    # Use an extended source so narrow slats merge smoothly with distance.
    rays = []
    for i in range(16):
        angle = i*math.pi*(3-math.sqrt(5))
        r = .027*math.sqrt((i+.5)/16)
        rays.append((direction+r*(math.cos(angle)*u+math.sin(angle)*v)).normalized())
    direct = np.zeros((h, w, 1), dtype=np.float32)
    for j in range(h):
        row = Vector(origin) + ((j+.5)/h)*b
        for i in range(w):
            p = row + ((i+.5)/w)*a
            distance = p.x + 3.60
            if distance <= 0 or p.z+distance*.98 > 2.9:
                continue
            count = 0
            for ray in rays:
                t = distance / -ray.x
                y, z = p.y + ray.y*t, p.z + ray.z*t
                if not (.14 < z < 2.81 and (-2.46 < y < 2.46 or 2.56 < y < 8.46)):
                    continue
                if tree.ray_cast(p, ray, t)[0] is None:
                    count += 1
            direct[j, i, 0] = incidence * count/len(rays)
    return direct * np.array([.705, .745, .801], dtype=np.float32)


def read_gain(path, w, h):
    """Read an 8-bit data map in bottom-up Blender order, without colour conversion."""
    image = bpy.data.images.load(str(path), check_existing=False)
    image.colorspace_settings.name = 'Non-Color'
    assert tuple(image.size) == (w, h)
    pixels = np.empty((h, w, 4), dtype=np.float32)
    image.pixels.foreach_get(pixels.ravel())
    bpy.data.images.remove(image)
    return pixels[:, :, :3]


def bake_daylight(pieces, directory):
    verts, faces, colors = [], [], []
    for points, polygons in pieces:
        offset = len(verts)
        verts.extend(points)
        for indices, mat in polygons:
            if mat.startswith('M_Solace'):
                continue
            faces.append(tuple(offset+i for i in indices))
            spec = MATERIALS[mat]
            color = spec.get('preview', spec.get('tint', (.75, .72, .67)))
            colors.append(Vector(tuple(min(1, c)**2.2 for c in color)))
    tree = BVHTree.FromPolygons(verts, faces)
    atlas = np.full((SIZE, SIZE, 4), .5, dtype=np.float32)
    atlas[:, :, 3] = 1
    occupied = np.zeros((SIZE, SIZE), dtype=bool)
    receivers = [(FLOOR, (0, 0, 1)), (NORTH, (0, 1, 0)), (MEDIA, (0, -1, 0)), (CEILING, (0, 0, -1))]
    receivers.extend((chart, (0, 0, 1)) for chart in TABLES)
    for chart, normal in receivers:
        x, y, w, h, origin, along, across = chart
        u, v, n = Vector(along), Vector(across), Vector(normal)
        a, b = u.normalized(), v.normalized()
        samples = np.empty((h, w, 3), dtype=np.float32)
        # Frame-to-wall contact is millimetres. Keep it separate from
        # the much longer penumbra cast by the west opening.
        wall = n.y != 0
        table = chart in TABLES
        reach = .20 if wall or table else 1.35
        aperture = np.empty((h, w, 1), dtype=np.float32)
        # Cosine hemisphere for close support and a short-range, one-hit
        # albedo bleed approximation. Sample the actual west opening separately.
        rays = []
        for i in range(24):
            angle = i*math.pi*(3-math.sqrt(5))
            r = math.sqrt((i+.5)/24)
            rays.append(r*(math.cos(angle)*a + math.sin(angle)*b) + math.sqrt(1-r*r)*n)
        # Vary stratified aperture samples by texel so chair legs never
        # cast a fan of duplicate hard-edged silhouettes.
        rng = random.Random(4701)
        windows = [[[Vector((-3.605, cy+radius*((col+rng.random())/3-1),
                             .22+2.5*(row+rng.random())/5))
                     for col in range(6) for row in range(5)] for _ in range(128)]
                   for cy, radius in ((0, 2.42), (5.51, 2.91))]
        for j in range(h):
            row = Vector(origin) + ((j+.5)/h)*v
            for i in range(w):
                p = row + ((i+.5)/w)*u
                shade, bleed = 0., Vector()
                for direction in rays:
                    _, _, index, d = tree.ray_cast(p, direction, reach)
                    if d is not None:
                        shade += (1-d/reach)**2
                        bleed += (1-d/reach)*colors[index]
                visible = 0.
                for target in windows[int(p.y > 2.56)][rng.randrange(128)]:
                    ray = target - p
                    if tree.ray_cast(p, ray, ray.length)[0] is None:
                        visible += (target.z/1.47 if wall else 1.)
                aperture[j, i, 0] = visible/30
                light = (.86 - .33*shade/24) if wall else (.76 - .65*shade/24)
                bounce = .29/24*bleed
                samples[j, i] = (light+bounce.x, light+bounce.y, light+bounce.z)
        # Filter the broad area source independently of contact detail.
        for axis in (0, 1):
            radius = 3 if wall or table else 5
            padded = np.pad(aperture, ((radius, radius), (radius, radius), (0, 0)), mode='edge')
            kernel = np.exp(-.5*(np.arange(-radius, radius+1)/(radius*.55))**2)
            aperture = sum(f*np.roll(padded, k, axis) for k, f in
                           enumerate(kernel/kernel.sum(), -radius))[radius:-radius, radius:-radius]
        samples += aperture * (.43 if wall else .60)
        samples += window_sun(tree, chart, normal)
        if chart == CEILING:
            # The window proxy is a point rather than an aperture. Spread its
            # ceiling irradiance over a wider radius without moving the light
            # away from the curtains or changing the resident's key light.
            xx = origin[0] + (np.arange(w)+.5)*u.x/w
            yy = origin[1] + (np.arange(h)+.5)*v.y/h
            for cx, cy, cz in ((-2.35, 0, 1.65), (-2.62, 5.71, 1.38)):
                d2 = (xx[None, :]-cx)**2 + (yy[:, None]-cy)**2 + (origin[2]-cz)**2
                samples *= (d2/(d2+8.0*np.exp(-.20*d2)))[:, :, None]
        # Prevent a hard cut where the two room charts end in open doorways.
        if chart in (FLOOR, CEILING):
            fade = np.minimum(np.arange(w)[::-1][None, :]/(.042*w), np.arange(h)[::-1][:, None]/(.028*h))
            samples = 1 + np.minimum(fade, 1)[:, :, None]*(samples-1)
        # Smooth the finite window sample pattern without filtering across charts.
        for axis in (0, 1):
            padded = np.pad(samples, ((2, 2), (2, 2), (0, 0)), mode='edge')
            samples = sum(f*np.roll(padded, k, axis) for k, f in
                          enumerate((1, 4, 6, 4, 1), -2))[2:-2, 2:-2]/16
        if chart in (FLOOR, CEILING):
            # Both Cycles corrections were fitted to the quantized charts.
            # Apply them in bottom-up order before dilating each edge.
            if chart == FLOOR:
                pixels = read_gain(MODEL_DIR / "Bounce" / "Diffuse_32_32.png", w, h)
                gain = 1 + (np.rint(pixels.astype(np.float64)*255) - 128)/256
            else:
                pixels = read_gain(MODEL_DIR / "Atrium" / "Plaster_672_416.png", w, h)
                gain = 1 + np.rint(pixels.astype(np.float64)*255)/192
            base = np.clip(samples*.5, 0, 1).astype(np.float32)
            base = np.floor(base*255 + .5).astype(np.float64)
            if chart == FLOOR:
                samples = np.rint(base/255*gain*255)*(2/255)
            else:
                samples = np.minimum(255, np.rint(base*gain))*(2/255)
        if chart == NAPKIN:
            # Milk-white cloth shares UV0 with the plates. Adjust only the
            # fabric response in UV1, leaving the ceramic finish independent.
            samples *= .46
        pad = 8 if chart == NAPKIN else 16 if table else PAD
        region = np.s_[y-pad:y+h+pad, x-pad:x+w+pad]
        assert not occupied[region].any()
        occupied[region] = True
        atlas[region][:, :, :3] = np.pad(.5*samples, ((pad, pad), (pad, pad), (0, 0)), mode='edge')
        print('[daylight]', normal, samples.min(), samples.mean(), samples.max(), flush=True)

    # Spread the point-source peaks only on the ceiling. Keep the illumination
    # of the study blinds, desktop, keys and score independent of this adjustment.
    for chart in (STUDY_CEILING, MUSIC_CEILING):
        x, y, w, h, origin, along, across = chart
        if chart == MUSIC_CEILING:
            # Retain the original bake for comparison. Fresco covers the full east ceiling.
            response = read_gain(MODEL_DIR / "Canopy" / "EastCeiling.png", w, h)
        else:
            xx = origin[0] + (np.arange(w)+.5)*along[0]/w
            yy = origin[1] + (np.arange(h)+.5)*across[1]/h
            d2 = (xx[None, :]+2.64)**2 + (yy[:, None]-11.78)**2 + (origin[2]-1.37)**2
            response = (.5*d2/(d2+4.2*np.exp(-.20*d2)))[:, :, None]
        region = np.s_[y-8:y+h+8, x-8:x+w+8]
        assert not occupied[region].any()
        occupied[region] = True
        atlas[region][:, :, :3] = np.pad(response, ((8, 8), (8, 8), (0, 0)), mode='edge')

    scene = bpy.context.scene
    scene.view_settings.view_transform = 'Raw'
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.image_settings.color_depth = '8'
    scene.render.dither_intensity = 0
    image = bpy.data.images.new('Daylight', width=SIZE, height=SIZE, alpha=False, float_buffer=True)
    image.pixels.foreach_set(atlas.ravel())
    image.save_render(os.path.join(directory, 'T_SolaceDaylight.png'), scene=scene)
