"""Short-range static contact transfer on selected receiving planes, in metres."""

import math
import os

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from lib import export, quad, reset
from plan import SOUTH, furniture


def bake_contacts(pieces, directory, sink):
    # Include the source meshes only. Translucent contact patches and the probe
    # surfaces are not occluders and the resident never enters this bake.
    verts, faces = [], []
    for vertices, polygons in pieces:
        offset = len(verts)
        verts.extend(vertices)
        faces.extend(tuple(i + offset for i in indices) for indices, material in polygons
                     if not material.startswith("M_Solace"))
    tree = BVHTree.FromPolygons(verts, faces)
    reset()

    # Each patch owns a 3 texel gutter. Store linear coverage, not display colour.
    size, rays = 512, 32
    atlas = np.zeros((size, size), dtype=np.float32)
    used = np.zeros_like(atlas, dtype=bool)

    def project(x, y, w, h, start, along, across, reach, strength=0.71, cutout=None, slats=None):
        region = np.s_[y-3:y+h+3, x-3:x+w+3]
        assert used[region].shape == (h+6, w+6) and not used[region].any()
        used[region] = True
        u, v = Vector(along), Vector(across)
        n = u.cross(v).normalized()
        origin = Vector(start) + 0.001*n
        # Golden-angle, cosine weighted. Use a fixed sequence to avoid
        # texel-to-texel flicker. Nearby hits receive the most weight.
        directions = []
        for i in range(rays):
            a = i * math.pi * (3-math.sqrt(5))
            r = math.sqrt((i+0.5) / rays)
            tangent = math.cos(a)*u.normalized() + math.sin(a)*v.normalized()
            directions.append(r*tangent + math.sqrt(1-r*r)*n)
        samples = np.zeros((h, w), dtype=np.float32)
        for j in range(h):
            row = origin + ((j+0.5)/h)*v
            for i in range(w):
                point = row + ((i+0.5)/w)*u
                occluded = 0
                for direction in directions:
                    distance = tree.ray_cast(point, direction, reach)[3]
                    if distance is not None:
                        occluded += (1 - distance/reach)**2
                samples[j, i] = strength * occluded / rays
        # Half-texel smoothing at full size before UE builds lower mips.
        for axis in (0, 1):
            padded = np.pad(samples, 1, mode="edge")
            samples = sum(weight*np.roll(padded, i, axis) for i, weight in
                          ((-1, 0.2), (0, 0.6), (1, 0.2)))[1:-1, 1:-1]
        atlas[region] = np.pad(samples, 3, mode="edge")

        def rectangle(a, b, c, d):
            corners = ((a, b), (c, b), (c, d), (a, d))
            quad([origin + s*u + t*v for s, t in corners], "M_SolaceOcclusion",
                 [((x+s*w)/size, (y+t*h)/size) for s, t in corners])

        if slats:
            # One continuous illumination field but no receiver between the boards.
            for low, high in slats:
                rectangle(0, low, 1, high)
        elif cutout:
            # One UV rectangle spans the entire quartz. Trim the receiving
            # geometry to the same XY opening as the cut slab.
            left, back, right, front = cutout
            a, c = [(xx-origin.x)/u.x for xx in (left, right)]
            b, d = [(yy-origin.y)/v.y for yy in (back, front)]
            rectangle(0, 0, a, 1)
            rectangle(a, 0, c, b)
            rectangle(a, d, c, 1)
            rectangle(c, 0, 1, 1)
        else:
            rectangle(0, 0, 1, 1)

    # The upper three shelves stop on either side of the ship. Separate
    # charts leave the opening free of geometry, including at lower mips.
    project(4, 4, 200, 90, (-2.96, 14.5395, .145), (5.84, 0, 0), (0, 0, 2.58), .23, .40)
    for i in range(6):
        spans = ((4, 358, -2.96, 2.88),) if i < 3 else ((4, 112, -2.96, -1.019), (250, 112, .943, 2.88))
        for x, width, left, right in spans:
            project(x, 199+i*23, width, 17, (left, 14.319, .1605+i*.431),
                    (right-left, 0, 0), (0, .218, 0), .19, .49)

    # The top cap and the drawer cavity have no exposed objects. Trace
    # the four shoe bays and the hat boxes, stopping just before each lip.
    for i, z in enumerate((.687, 1.061, 1.327, 1.61, 1.953)):
        project(368, 199+i*27, 68, 21, (14.945, 7.54, z), (0, 1.28, 0), (-.457, 0, 0), .105, .63)

    # One tray under the hat, travel case and jewellery dish, inside the
    # stone bevel. Turn the chart to share the strip beside the desk.
    project(222, 367, 22, 84, (11.946, 8.985, .97), (0, .5, 0), (-1.71, 0, 0), .149, .65)

    # Floor panels lie 1 mm over the 6 mm tile. Adjacent strips meet
    # under the tower and behind the WC rather than overlapping.
    project(210, 4, 46, 119, (9.481, -1.45, .006), (0, -1.04, 0), (2.908, 0, 0), .24, .78)
    project(4, 100, 96, 24, (12.389, -1.45, .006), (0, 2.09, 0), (-.82, 0, 0), .21, .70)
    project(106, 100, 94, 24, (11.05, 9.631, .006), (0, 2.736, 0), (-.818, 0, 0), .21, .69)
    project(172, 367, 44, 87, (10.44, 14.54, .006), (0, -1.445, 0), (2.518, 0, 0), .31, .79)
    project(4, 431, 79, 23, (14.989, 9.714, .006), (0, 1.951, 0), (-1.042, 0, 0), .25, .75)
    project(89, 431, 77, 23, (13.224, 11.665, .006), (1.765, 0, 0), (0, .458, 0), .19, .69)

    # Double basin, bath caddy and two different wall shelves.
    project(4, 130, 100, 24, (10.825, 9.638, .92), (0, 2.524, 0), (-.589, 0, 0), .155, .68)
    project(110, 130, 67, 24, (11.279, 13.45, .682), (0, .96, 0), (-.288, 0, 0), .089, .62,
            slats=[((.049*i+.002)/.288, (.049*i+.041)/.288) for i in range(6)])
    project(183, 130, 72, 12, (10.791, 14.41, 1.196), (1.82, 0, 0), (0, .174, 0), .105, .63)
    project(261, 130, 31, 16, (14.513, 12.14, 1.461), (.47, 0, 0), (0, .221, 0), .091, .66)

    # The 138 mm shelf sits behind the base doors. Only the four
    # open shelves carry towels and baskets visible from the basin.
    for i, z in enumerate((1.018, 1.438, 1.83, 2.146)):
        project(262, 4+i*30, 30, 14, (14.963, 10.788, z), (0, .852, 0), (-.358, 0, 0), .14, .59)

    # One chaise foot stands on the rug. The other three and the planter
    # cast onto the floor. No contact sheet bridges the two support heights.
    project(298, 4, 24, 60, (8.91, 9.78, 0), (0, -.41, 0), (1.183, 0, 0), .21, .64)
    project(298, 70, 24, 22, (9.19, 13.643, 0), (.584, 0, 0), (0, .748, 0), .23, .69)
    project(298, 98, 24, 27, (9.71, 11.077, 0), (.385, 0, 0), (0, .46, 0), .21, .64)
    project(298, 131, 24, 21, (8.91, 11.069, .0175), (.264, 0, 0), (0, .45, 0), .21, .64)

    # The piano straddles the carpet. Keep the rear casters and left
    # toe on the oak and the right toe and bench on the woven surface.
    project(329, 4, 105, 105, (4.97, -2.13, .0175), (3.34, 0, 0), (0, 3.34, 0), .31, .70)
    project(329, 116, 105, 16, (4.16, -2.49, 0), (2.58, 0, 0), (0, .335, 0), .20, .67)
    project(329, 139, 38, 28, (4.16, -2.155, 0), (.785, 0, 0), (0, .58, 0), .20, .67)
    # Clock and journals sit on the flat inner part of the nightstands.
    for i, left in enumerate((5.05, 8.14)):
        project(374 + i*33, 139, 27, 20, (left+.017, 14.144, .56),
                (.596, 0, 0), (0, .344, 0), .12, .60)

    # Rotate the record cabinet maps to run along the grain of the slab.
    project(329, 173, 105, 19, (9.35, -2.39, 0), (0, 3.39, 0), (-.64, 0, 0), .24, .61)
    project(4, 161, 131, 31, (4.41, -2.474, 1.255), (2.11, 0, 0), (0, .424, 0), .17, .60)
    project(142, 161, 180, 31, (9.34, -2.22, .86), (0, 3.05, 0), (-.46, 0, 0), .18, .63)

    # Use the ship opening in the atlas for the desk legs and chair wheels.
    # Inset the contact area to keep the rounded carpet corners clear.
    project(122, 268, 122, 63, (-2.11, 9.91, .0175), (3.70, 0, 0), (0, 3.30, 0), .32, .68)
    project(466, 435, 36, 36, (2.48, 10.82, .620), (.34, 0, 0), (0, .34, 0), .13, .60)
    project(466, 477, 40, 31, (2.05, 10.64, 0), (1.25, 0, 0), (0, 1.99, 0), .21, .64)

    # Archive plinth on the floor and the globe and folios on the stone slab.
    project(4, 337, 219, 23, (-2.83, 8.52, 0), (3.55, 0, 0), (0, .63, 0), .23, .60)
    project(230, 337, 204, 23, (-2.66, 8.54, .80), (3.22, 0, 0), (0, .39, 0), .24, .61)

    # Desk top, writing mat and the east wall's baseboard return.
    a, b, c, d, top = furniture["desk"]
    project(4, 367, 162, 58, (a+0.018, b+0.018, top), (c-a-0.036, 0, 0), (0, d-b-0.036, 0), 0.21)
    project(4, 461, 126, 46, (-0.920, 11.174, 0.776), (0.97, 0, 0), (0, 0.35, 0), 0.083)
    project(442, 4, 17, 230, (3.31, 8.52, 0), (0.29, 0, 0), (0, SOUTH-8.52, 0), 0.28)

    # The hall slab runs along X. Trace the vase foot, mail and key dish
    # across one field. Preserve the rounded stone edge.
    project(442, 240, 17, 100, (9.547, 3.576, .86), (0, -.472, 0), (2.196, 0, 0), .15, .67)

    project(389, 435, 67, 20, (7.365, 5.696, .80), (2.45, 0, 0), (0, .409, 0), .16, .64)

    # Two recessed shelves and the display cabinet. Keep the sheets inside
    # their rounded lips and use the actual support heights for the camera and books.
    for i, height in enumerate((1.263, 1.843)):
        project(466+i*22, 4, 14, 158, (-2.082, 2.48, height),
                (0, -0.22, 0), (2.304, 0, 0), .15, .52)
    project(137, 461, 107, 18, (-2.066, 2.118, .57), (2.332, 0, 0), (0, .35, 0), .19, .60)

    project(137, 485, 100, 23, (1.785, 2.115, .8925), (1.46, 0, 0), (0, .34, 0), .18, .55)

    # Quartz beside the sink, split around the cut-out. Trays sit above the stone.
    project(252, 367, 236, 61, (0.707, -2.445, 0.9315), (2.258, 0, 0), (0, 0.582, 0), 0.18,
            cutout=sink)
    # Stay inside the flat parts of the breakfast tray and the fruit bowl.
    # The old rotated board would leave a floating rectangular shadow here.
    project(252, 435, 101, 56, (0.844, -2.238, 0.9475), (0.48, 0, 0), (0, 0.264, 0), 0.106)
    project(360, 435, 21, 21, (2.382, -2.193, 0.9565), (0.098, 0, 0), (0, 0.098, 0), 0.075)
    # The bowl spans just 98 mm. Keep 4.7 mm texels there and use the
    # remaining strip for the laundry stone up to the basin lip and the shelf.
    project(360, 462, 96, 25, (9.49, -2.481, .950), (1.696, 0, 0), (0, .69, 0), .105, .71)
    project(360, 493, 96, 16, (9.502, -2.478, 1.9845), (2.246, 0, 0), (0, .37, 0), .147, .73)
    # The duvet carries its own contact transfer. Use its old atlas strip
    # for the bed and bench legs instead of stamping circles over the rug.
    project(466, 175, 42, 60, (8.31, 11.25, .0175),
            (0, 3.21, 0), (-2.80, 0, 0), .28, .70)
    # The mirrored dresser carries one slab, one raised perfume tray and
    # a separate low seat. Keep the receiving planes inside the edge bevels.
    project(466, 241, 18, 102, (3.745, 7.373, .800), (.542, 0, 0), (0, 2.214, 0), .135, .57)
    project(490, 241, 18, 30, (3.898, 8.813, .830), (.286, 0, 0), (0, .592, 0), .089, .59)
    project(490, 277, 18, 45, (3.73, 7.255, 0), (.653, 0, 0), (0, 2.36, 0), .22, .68)
    project(490, 328, 18, 20, (4.383, 8.175, 0), (.597, 0, 0), (0, .61, 0), .20, .68)
    export("SM_SolaceOcclusion")

    scene = bpy.context.scene
    scene.view_settings.view_transform = 'Raw'
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'BW'
    scene.render.image_settings.color_depth = '8'
    scene.render.dither_intensity = 0
    image = bpy.data.images.new("T_SolaceOcclusion", width=size, height=size, alpha=False, float_buffer=True)
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[:, :, :3] = atlas[:, :, None]
    image.pixels.foreach_set(rgba.ravel())
    image.save_render(os.path.join(directory, "T_SolaceOcclusion.png"), scene=scene)
