"""The door to the rooms, on the wall of the music room and again inside every room. Metres; +X points out of the wall."""

import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from lib import box, cyl, join_scene, reset, rod, write_fbx

wood, dark, brass, steel, glow = "MI_Walnut", "MI_WalnutDark", "MI_Brass", "MI_BlackMetal", "MI_LampGlow"

reset()
# Jambs, head and brass reveal in the profile of the apartment's openings.
for s in (-1, 1):
    box((.04, s * .52, 1.155), (.08, .08, 2.31), dark, .006)
    box((.045, s * .474, 1.135), (.07, .008, 2.27), brass, .002)
box((.045, 0, 2.35), (.09, 1.16, .08), dark, .006)
box((.045, 0, 2.306), (.074, .96, .008), brass, .002)
box((.03, 0, .008), (.06, .96, .016), brass, .003)
# The leaf: two raised panels with a brass line, and a lit oval in the upper one.
box((.024, 0, 1.158), (.048, .94, 2.284), wood, .004)
for z, h in ((.62, .92), (1.67, .98)):
    box((.052, 0, z), (.012, .70, h), dark, .005)
    box((.058, 0, z), (.012, .66, h - .04), brass, .003)
    box((.062, 0, z), (.014, .64, h - .06), wood, .005)
for r, x, mat in ((.15, .066, brass), (.135, .07, glow)):
    cyl((x, 0, 1.72), r, .014, mat, segs=48, rot=(0, 90, 0), bevel=.003)
for a, b in (((-.13, 0), (.13, 0)), ((0, -.13), (0, .13))):
    rod((.079, a[0], 1.72 + a[1]), (.079, b[0], 1.72 + b[1]), .005, brass)
# Lever and lock plate.
box((.066, .39, 1.05), (.012, .05, .24), steel, .006)
rod((.066, .39, 1.09), (.115, .39, 1.09), .011, brass)
rod((.115, .398, 1.09), (.115, .27, 1.09), .012, brass)
write_fbx(join_scene("SM_RoomDoor"), "SM_RoomDoor")
