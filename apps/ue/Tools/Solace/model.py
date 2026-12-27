"""Solace • single-storey home. Modelled in metres, +X toward the entry."""

import os
import sys
from math import cos, pi

sys.path.insert(0, os.path.dirname(__file__))
from authored import append_group
from daylight import partition, bake_daylight
from reflections import bake
from occlusion import bake_contacts
from finishes import bake_finishes
from plan import walls, furniture, SOUTH
from lib import (
    OUT,
    pieces,
    probe_scene,
    box,
    cyl,
    export,
    move,
    reset,
    quad,
    rod,
    surface,
)

plaster, oak, wood, dark = "MI_CreamPlaster", "MI_OakFloor", "MI_Walnut", "MI_WalnutDark"
brass, steel = "MI_Brass", "MI_BlackMetal"
stone = "MI_Marble"
glow = "MI_LampGlow"


def contacts():
    """One non-blocking sheet mesh. UV distance grows only across the penumbra."""
    reset()

    def patch(a, b, c, d, z, feather):
        xs = (a - feather, a, c, c + feather)
        ys = (b - feather, b, d, d + feather)
        uv = (0, 0.5, 0.5, 1)
        for i in range(3):
            for j in range(3):
                corners = ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))
                quad([(xs[x], ys[y], z) for x, y in corners], "M_SolaceContact",
                     [(uv[x], uv[y]) for x, y in corners])

    for a, b, c, d in walls:
        if b > 6.13 or (a > 3.6 and d < 3.6 and a != 15) or c <= 3.72:
            continue
        a = max(3.66, a)
        patch(a, b, c, d, 0.002, 0.24)
    for name, (a, b, c, d, _) in furniture.items():
        if name not in ("gallery", "bay"):
            continue
        # Pull back from countertop overhangs and open frames.
        inset = 0.055
        dx, dy = min(inset, (c - a) * 0.35), min(inset, (d - b) * 0.35)
        patch(a + dx, b + dy, c - dx, d - dy, 0.021, 0.32)
    # Service shelf footprints, at the top of each ledge plus 1 mm.
    for y, radius, height in [
        (-0.385, .071, 1.618), (-0.782, .059, 1.618),
        (-1.96, .049, 1.618), (-1.731, .054, 1.618), (-1.527, .045, 1.618),
        (-1.921, .046, 2.067), (-1.56, .061, 2.067), (-1.209, .041, 2.067),
    ]:
        patch(3.404-radius, y-radius, 3.404+radius, y+radius, height, .064)
    patch(3.326, -.65, 3.482, -.26, 2.067, .058)
    patch(3.22, -.767, 3.358, -.629, .9475, .092)
    patch(-1.283, -0.88, -1.105, -0.751, 0.394, 0.075)
    patch(-0.573, -0.953, -0.507, -0.887, 0.481, 0.071)
    export("SM_SolaceContacts")


def shell():
    reset()
    partition(box((5.7, 6.12, -0.061), (18.84, 17.48, 0.122), oak))
    partition(box((5.7, 6.12, 2.96), (18.84, 17.48, 0.12), plaster))
    for a, b, c, d in walls:
        if c <= -3.6 or b >= SOUTH or a == 1.78:
            continue
        mat = wood if a == 3.6 and b < 0 else plaster
        if a == 15:
            for y, t in ([(b, d)] if d < 0 else [(b, 3.72), (6.13, d)]):
                box((15.06, (t + y) / 2, 1.45), (0.12, t - y, 2.9), plaster)
            continue
        x, y = (a + c) / 2, (b + d) / 2
        wall = box((x, y, 1.45), (c - a, d - b, 2.9), mat)
        if b < -2.5:
            partition(wall)
        box((x, y, 0.045), (c - a + 0.028, d - b + 0.028, 0.09), wood, 0.004)
        box((x, y, 2.818), (c - a + 0.11, d - b + 0.11, 0.164), plaster, 0.008)
        box((x, y, 2.756), (c - a + 0.12, d - b + 0.12, 0.015), glow)
    box((15.06, -.23, 2.65), (.12, 1.234, .5), plaster)
    for s in (-1, 1):
        for x in (-2.2, -0.25, 1.75):
            cyl((x, s * 1.75, 2.888), 0.058, 0.024, steel)
            cyl((x, s * 1.75, 2.873), 0.046, 0.01, "MI_DownlightGlow")
    # Flat luminous glazing split from the frame so it transmits directional light.
    for y in (-2.46, -1.27, 0, 1.27, 2.46):
        box((-3.56, y, 1.45), (0.08, 0.048, 2.90), dark, 0.004)
        box((-3.513, y, 1.45), (0.014, 0.011, 2.9), brass, 0.003)
    for z in (0.077, 2.45, 2.84):
        box((-3.56, 0, z), (0.10, 5, 0.072), dark, 0.006)
    # Keep the west skyline below the last slat at 2.234 m.
    for i in range(9):
        box((-3.445, 0, 2.786 - i * 0.069), (0.086, 4.88, 0.011), wood, 0.003, rot=(0, -24, 0))
    for y in (-1.55, 1.55):
        rod((-3.45, y, 2.216), (-3.45, y, 2.87), 0.003, brass)
    box((-3.48, 0, 0.075), (0.24, 5, 0.15), stone, 0.017)
    append_group("Origami", "S9_Curtains")
    append_group("Portico", "S9_Portico")
    architecture()
    export("SM_SolaceShell")
    reset()
    box((5.7, SOUTH + 0.01, 1.45), (18.6, 0.02, 2.9), "M_SolacePrivacy")
    export("SM_SolaceLight")
    # Clear panes toward the harbour. The game draws the city only while one of them is on screen,
    # so each side of the home keeps its own bounds.
    reset()
    box((-3.61, 6.12, 1.45), (0.02, 17.24, 2.9), "M_SolaceGlazing")
    export("SM_SolaceWestGlazing")
    reset()
    box((15.01, 4.925, 1.45), (0.02, 2.41, 2.9), "M_SolaceGlazing")
    export("SM_SolaceBayGlazing")


def lounge():
    reset()
    append_group("Sofa", "S9_Sofa")
    append_group("Salon", "S9_Salon")
    append_group("Conservatory", "S9_Fern")
    append_group("Conservatory", "S9_Pot")
    append_group("Origami", "S9_Pendant")
    append_group("Media", "S9_Media")
    export("SM_SolaceLounge")


SINK_OPENING = (1.519, -2.345, 2.121, -1.981)


def kitchen():
    reset()
    append_group("Pantry", "S9_Pantry")
    append_group("Oven", "S9_Oven")
    append_group("Service", "S9_Service")
    export("SM_SolaceKitchen")


def architecture():
    # Pocket openings, walnut jambs and recessed brass reveals.
    for x, y, w, across in [
        (3.66, 1.675, 1.45, True),
        (1.02, 2.56, 1.4, False),
        (9.41, 1.965, 1.43, True),
        (10.9, 0.74, 1.1, False),
        (12.725, 3.66, 1.75, False),
        (6.725, 3.66, 2.25, False),
        (2.11, 8.46, 1.42, False),
        (6.09, 6.19, 1.38, False),
        (10.16, 7.725, 1.45, True),
        (12.76, 9.56, 1.32, False),
    ]:

        def beam(u, z, l, h, t, mat):
            box(
                (x if across else x + u, y + u if across else y, z),
                (t, l, h) if across else (l, t, h),
                mat,
                0.004,
            )

        beam(0, 2.65, w, 0.5, 0.12, plaster)
        beam(0, 2.41, w, 0.061, 0.199, wood)
        beam(0, 2.387, w, 0.012, 0.202, brass)
        for s in (-1, 1):
            beam(s * (w / 2 + 0.01), 1.2, 0.05, 2.4, 0.199, wood)
    # Bays have their own frames, pelmets, drawn folds and marble sills.
    for x, y, w, angle in [
        (-3.6, 5.51, 5.98, 0),
        (-3.6, 11.62, 6.24, 0),
        (0, SOUTH, 7.2, -90),
        (6.91, SOUTH, 6.38, -90),
        (15, 4.925, 2.41, 180),
    ]:
        parts = []
        n = round(w / 1.24)
        for j in range(n + 1):
            parts.append(box((0.032, w * (j / n - 0.5), 1.45), (0.075, 0.048, 2.9), dark, 0.004))
        for z in (0.135, 2.38, 2.86):
            parts.append(box((0.041, 0, z), (0.085, w, 0.077), wood))
        parts.append(box((0.083, 0, 0.065), (0.18, w, 0.13), stone, 0.01))
        for i in range(7):
            parts.append(box((0.12, 0, 2.82 - 0.067 * i), (0.097, w, 0.012), wood, 0.002, rot=(0, -27, 0)))
        # The east window has its own curtain rail and folds in S9_Nook.
        if x != 15:
            for s in (-1, 1):
                parts.append(
                    surface(
                        lambda u, v: (
                            0.224 + 0.036 * cos(12 * pi * u),
                            s * (w / 2 - 0.06 - u * (0.48 + 0.08 * v)),
                            0.046 + 2.812 * v,
                        ),
                        54,
                        5,
                        "MI_CurtainSage",
                    )
                )
        move(parts, (x, y, 0), (0, 0, angle))
    # Only the narrow sidelights are open behind the tub. Leave the tiled wall clear.
    for x in (10.487, 14.733):
        for side in (-1, 1):
            box((x+side*0.243, SOUTH-0.079, 1.45), (0.046, 0.158, 2.90), wood, 0.003)
        for z in (0.11, 2.43, 2.84):
            box((x, SOUTH-0.082, z), (0.502, 0.164, 0.048), wood, 0.003)
        box((x, SOUTH-0.091, 0.063), (0.552, 0.229, 0.126), "MI_UtilityStone", 0.008)
    for x, y in ((6.91, SOUTH), (12.61, SOUTH)):
        box((x, y - 0.073, 1.45), (3.71, 0.146, 2.9), wood if x < 10 else "MI_WallTile")
    for x, y in [
        (1, 3.5),
        (1, 7.3),
        (2, 9.5),
        (1.5, 12.8),
        (5, 7),
        (9, 7),
        (7, 11),
        (13, 7.9),
        (10.9, -0.36),
        (12, 2),
        (14, 0),
        (6, 1),
        (7.5, -0.9),
        (11.9, 10.6),
        (14, 13),
    ] + [(x, 4.85) for x in (3, 5, 7, 9, 11, 13)]:
        cyl((x, y, 2.886), 0.073, 0.027, brass)
        cyl((x, y, 2.868), 0.056, 0.012, "MI_DownlightGlow")


def dining():
    reset()
    append_group("Supper", "S9_Supper")
    append_group("Orchard", "S9_Orchard")
    export("SM_SolaceDining")


def music():
    reset()
    append_group("Nocturne", "S9_Nocturne")
    append_group("Hifi", "S9_Hifi")
    append_group("Recital", "S9_Recital")
    export("SM_SolaceMusic")


def entry():
    reset()
    movable = {"Bolection", "Bookmatch", "Door", "Door stile", "Enamel", "Fastener",
               "Handle", "Inlay", "Lens rim", "Lockplate", "Medallion", "Ray", "Rosette",
               "Shank", "Thumb", "Underseal", "Viewer", "Wrapped grip"}
    append_group("Threshold", "S9_Threshold", lambda name: name not in movable and name != "Stop")
    # The old shadow backing filled the entire aperture. Recess three stops into the jamb instead.
    for y in (-.843, .383):
        box((14.979, y, 1.2), (.060, .044, 2.4), steel, .003)
    box((14.979, -.23, 2.39), (.060, 1.2, .03), steel, .003)
    append_group("Post", "S9_Post")
    append_group("Nook", "S9_Nook")
    append_group("Promenade", "S9_Promenade")
    export("SM_SolaceEntry")
    reset()
    append_group("Threshold", "S9_Threshold", movable.__contains__)
    # Hall side lockset, peep viewer, raised panels and inset brass line.
    box((14.95, -.23, 1.207), (.016, 1.085, 2.21), wood, .007)
    for y in (-.765, .305):
        box((14.96, y, 1.207), (.009, .008, 2.176), brass, .002)
    for z in (.123, 2.291):
        box((14.96, -.23, z), (.009, 1.07, .008), brass, .002)
    box((14.971, .197, 1.052), (.026, .106, .336), steel, .012, 3)
    for z, r in ((1.139, .037), (.963, .032), (1.606, .033)):
        y = -.23 if z > 1.4 else .197
        cyl((14.99 if y > 0 else 14.967, y, z), r, .022, brass, rot=(0, 90, 0), bevel=.003)
        cyl((14.983 if y < 0 else 15.004, y, z), .016, .011, steel, rot=(0, 90, 0))
    rod((14.994, .197, 1.139), (15.047, .197, 1.139), .018, brass)
    rod((15.047, .197, 1.139), (15.047, .014, 1.139), .017, brass)
    rod((15.047, .165, 1.139), (15.047, .043, 1.139), .019, wood)
    export("SM_SolaceHomeLeaf", pivot=(14.884, -.843, 0))


def study():
    reset()
    append_group("Drafting", "S9_Drafting")
    append_group("Reading", "S9_Reading")
    append_group("Atlas", "S9_Atlas")
    append_group("Library", "S9_Library")
    export("SM_SolaceStudy")


def bedroom():
    reset()
    append_group("Tide", "S9_Tide")
    append_group("Moon", "S9_Moon")
    append_group("Shore", "S9_Shore")
    append_group("Pearl", "S9_Pearl")
    append_group("Bower", "S9_Bower")
    export("SM_SolaceBedroom")


def dressing():
    reset()
    append_group("Last", "S9_Last")
    append_group("Voyage", "S9_Voyage")
    append_group("Atelier", "S9_Atelier")
    append_group("Inlay", "S9_Inlay")
    export("SM_SolaceDressing")


def wet():
    def tile(a, b, c, d):
        box(((a + c) / 2, (b + d) / 2, 0.003), (c - a, d - b, 0.006), "MI_WallTile")

    # The rooms are separated by the corridor and dressing room. Keep
    # independent bounds so a laundry sightline need not draw the bath.
    reset()
    tile(9.47, -2.5, 12.4, 0.68)
    append_group("Laundry", "S9_Laundry")
    append_group("Linen", "S9_Linen")
    export("SM_SolaceLaundry")

    reset()
    tile(10.22, 9.62, 15, SOUTH)
    append_group("Spring", "S9_Spring")
    append_group("Lagoon", "S9_Lagoon")
    append_group("Cabana", "S9_Cabana")
    append_group("Rain", "S9_Rain")
    export("SM_SolaceWet")


if __name__ == "__main__":
    contacts()
    shell()
    lounge()
    kitchen()
    dining()
    music()
    entry()
    study()
    bedroom()
    dressing()
    wet()
    bake_daylight(pieces, OUT)
    bake_finishes(OUT)
    bake(probe_scene, OUT)
    bake_contacts(pieces, OUT, SINK_OPENING)
