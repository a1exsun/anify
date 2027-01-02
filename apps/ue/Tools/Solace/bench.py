"""The table for creating a scene: a small room in the making, its plan on the wall. Metres; +X points out of the wall."""

import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from lib import box, cyl, join_scene, lathe, reset, rod, write_fbx

wood, dark, brass, steel, glow = "MI_Walnut", "MI_WalnutDark", "MI_Brass", "MI_BlackMetal", "MI_LampGlow"
paper, sage, white, oak, mustard, red = "MI_CreamPlaster", "MI_KitchenSage", "MI_WhiteEnamel", "MI_OakFloor", "MI_KitchenMustardEnamel", "MI_KitchenRedEnamel"

reset()
# The table.
TOP = .84
box((.34, 0, TOP - .02), (.60, 1.36, .04), wood, .008)
box((.34, 0, TOP - .075), (.52, 1.24, .07), dark, .005)
for x in (.10, .58):
    for y in (-.61, .61):
        rod((x, y, .0), (x, y * .97, TOP - .04), .022, dark)
        cyl((x, y, .02), .024, .04, brass, segs=16)
box((.34, 0, .20), (.46, 1.16, .025), wood, .006)
for y, h, mat in ((-.42, .16, sage), (-.20, .11, mustard), (.34, .13, dark)):
    box((.34, y, .2125 + h / 2), (.30, .19, h), mat, .008)

# The little room, open to the front and above.
base, floor, high, deep, wide = TOP + .012, TOP + .028, .27, .36, .60
cx, cy = .30, -.14
box((cx, cy, base), (deep + .07, wide + .07, .024), dark, .004)
box((cx, cy, floor), (deep, wide, .012), oak)
back, side = cx - deep / 2, cy - wide / 2
# The back wall around a window, and one side wall around a door.
for y, w in ((side + .09, .18), (side + wide - .13, .26)):
    box((back, y, floor + high / 2), (.014, w, high), paper, .001)
window = (side + .18 + side + wide - .26) / 2
box((back, window, floor + .045), (.014, .16, .09), paper, .001)
box((back, window, floor + high - .025), (.014, .16, .05), paper, .001)
for dy in (-.08, 0, .08):
    box((back, window + dy, floor + .155), (.018, .006, .13), brass)
for z in (.09, .155, .22):
    box((back, window, floor + z), (.018, .166, .006), brass)
box((cx - .11, side, floor + high / 2), (.14, .014, high), sage, .001)
box((cx + .12, side, floor + high / 2), (.12, .014, high), sage, .001)
box((cx + .01, side, floor + high - .03), (.10, .014, .06), sage, .001)
# A bed, a rug, a table with a lit lamp, a shelf.
bed = side + wide - .13
box((cx - .04, bed, floor + .030), (.25, .15, .036), dark, .004)
box((cx - .04, bed, floor + .058), (.24, .14, .026), white, .009)
box((cx + .01, bed, floor + .066), (.15, .146, .020), mustard, .008)
box((cx - .13, bed, floor + .080), (.045, .10, .020), white, .008)
cyl((cx + .06, side + .22, floor + .008), .085, .004, red, segs=40)
cyl((cx + .06, side + .22, floor + .011), .060, .004, paper, segs=40)
cyl((cx - .11, bed - .12, floor + .035), .028, .006, wood, segs=24)
rod((cx - .11, bed - .12, floor), (cx - .11, bed - .12, floor + .035), .006, dark)
rod((cx - .11, bed - .12, floor + .038), (cx - .11, bed - .12, floor + .070), .003, brass)
lathe([(.024, .062), (.014, .092), (0, .092)], glow, (cx - .11, bed - .12, floor), segs=24)
for z in (.03, .09, .15):
    box((back + .035, side + .07, floor + z), (.05, .10, .006), wood)
for y in (.022, .118):
    box((back + .035, side + y, floor + .085), (.05, .006, .17), wood)

# What is still to go in, and the tools.
for x, y, s, mat in ((.47, .27, .045, red), (.50, .34, .036, sage), (.44, .345, .030, white)):
    box((x, y, TOP + s / 2), (s, s, s), mat, .003, rot=(0, 0, 20 + 400 * y))
box((.50, .50, TOP + .003), (.19, .26, .003), paper, rot=(0, 0, 8))
for x, y, w, d in ((.50, .50, .13, .003), (.455, .50, .003, .17), (.545, .50, .003, .17), (.50, .42, .09, .003)):
    box((x, y, TOP + .0055), (w, d, .001) if w > d else (w, d, .001), steel, rot=(0, 0, 8))
rod((.60, .40, TOP + .010), (.57, .60, TOP + .010), .0045, mustard)
lathe([(.036, 0), (.040, .10), (.034, .10), (.031, .008), (0, .008)], sage, (.16, .44, TOP), segs=28)
for dx, dy, mat in ((.012, .0, mustard), (-.010, .012, red), (.0, -.014, dark), (-.012, -.008, brass)):
    rod((.16 + dx * .5, .44 + dy * .5, TOP + .01), (.16 + dx * 2.2, .44 + dy * 2.2, TOP + .175), .004, mat)
for i, (y, z) in enumerate(((.555, .030), (.612, .030), (.583, .078))):
    cyl((.17, y, TOP + z), .028, .22, (paper, sage, paper)[i], segs=24, rot=(0, 90, 0))

# The plan on the wall: a framed board with the outline of the same room.
mid = 1.52
box((.012, 0, mid), (.024, 1.16, .62), wood, .005)
box((.022, 0, mid), (.016, 1.08, .54), sage, .002)
for y, z, w, h in ((-.20, .18, .50, .008), (-.20, -.18, .30, .008), (-.446, 0, .008, .36), (.046, 0, .008, .36), (-.06, -.06, .008, .24), (-.25, .05, .12, .008)):
    box((.032, y, mid + z), (.004, w, h), brass)
for k, (y, z) in enumerate(((.30, .10), (.42, .10), (.30, -.10), (.42, -.10))):
    box((.032, y, mid + z), (.004, .095, .13), (paper, mustard, red, paper)[k], .001)
write_fbx(join_scene("SM_SceneBench"), "SM_SceneBench")
