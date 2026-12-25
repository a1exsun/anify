"""Original paper prints for Solace. Pack the series into one diffuse atlas."""

from math import cos, sin

# Atlas tiles, counted from the bottom left. Wider prints use adjacent columns.
PRINTS = {
    "Orchard": (0, 0, 3), "Vinyl": (3, 0, 1),
    "Sprig": (0, 1, 1), "Fold": (1, 1, 1), "Palm": (2, 1, 1), "Seed": (3, 1, 1),
    "Ripples": (0, 2, 2), "Nocturne": (2, 2, 2),
    "Leaves": (0, 3, 2), "Linen": (2, 3, 2),
}


def print_uv(name, panel=None):
    x, y, width = PRINTS[name]
    if panel is not None:
        x += panel
        width = 1
    return ((x+0.022)/4, (y+0.022)/4, (x+width-0.022)/4, (y+0.978)/4)


def paper():
    import numpy as np
    rng = np.random.default_rng(5821)
    # Oversample the paths to preserve the paper edges in grazing views.
    size = 512
    atlas = np.zeros((size*4, size*4, 3), dtype=np.float32)
    ink = (0.036, 0.071, 0.067)
    sage = (0.182, 0.327, 0.248)
    sea = (0.084, 0.172, 0.196)
    cream = (0.89, 0.818, 0.682)
    ochre = (0.812, 0.442, 0.122)
    clay = (0.484, 0.161, 0.094)
    moss = (0.446, 0.557, 0.369)

    for name, (col, row, width) in PRINTS.items():
        canvas = atlas[row*size:(row+1)*size, col*size:(col+width)*size]
        v, u = np.indices(canvas.shape[:2], dtype=np.float32) / size
        canvas[:] = cream

        def oval(x, y, a, b, color, angle=0):
            dx, dy = (u-x), (v-y)
            p = (dx*cos(angle) + dy*sin(angle))/a
            q = (dy*cos(angle) - dx*sin(angle))/b
            canvas[p*p + q*q < 1] = color

        def branch(x, y, length, bend, spread, colors):
            t = (v-y)/length
            canvas[(t >= 0) & (t <= 1) & (abs(u - x - bend*t*t) < 0.006)] = ink
            for k in range(7):
                t = 0.21 + 0.113*k
                a = 0.41 + k*0.073
                sign = 1 if k % 2 else -1
                r = spread*(1-0.049*k)
                oval(x + bend*t*t + sign*r*cos(a), y+length*t+r*sin(a),
                     r*1.04, r*0.27, colors[k % len(colors)], sign*a)

        if name == "Orchard":
            # Three panels share a table edge. A tall branch balances the lower fruit.
            canvas[v < 0.27 + 0.036*u] = moss
            oval(0.694, 0.597, 0.344, 0.196, ochre)
            branch(1.48, 0.334, 0.52, -0.217, 0.19, (ink, sage, sea))
            oval(1.5, 0.385, 0.291, 0.161, sea)
            canvas[(abs(u-1.479) < 0.102) & (v > 0.39) & (v < 0.593)] = sea
            for x, y, color in [(0.42, 0.307, clay), (0.7, 0.277, ink),
                                (2.31, 0.353, clay), (2.59, 0.38, ochre)]:
                oval(x, y, 0.153, 0.092, color)
                oval(x+0.045, y+0.102, 0.076, 0.019, sage, 0.21)
            branch(2.184, 0.333, 0.505, 0.331, 0.207, (sage, ink))
        elif name == "Vinyl":
            canvas[:] = sea
            r = np.hypot(u-0.35, v-0.54)
            canvas[(r < 0.44) & (np.cos(178*r) > 0.42)] = moss
            oval(0.35, 0.54, 0.13, 0.14, ochre)
            canvas[(u > 0.65) & (abs(v - 1.87*u + 0.991) < 0.084)] = clay
        elif name in ("Sprig", "Palm", "Leaves"):
            if name == "Palm":
                canvas[:] = sage
                oval(0.657, 0.784, 0.22, 0.174, ochre)
                for k in range(10):
                    angle = 0.41 + k*0.161
                    oval(0.186+0.375*cos(angle), 0.13+0.375*sin(angle), 0.392, 0.038,
                         cream if k%2 else ink, angle)
            else:
                branch(0.33, 0.054, 0.825, 0.285, 0.191, (sage, ink, moss))
                if name == "Leaves":
                    oval(1.365, 0.52, 0.366, 0.383, ochre)
                    branch(1.164, 0.043, 0.835, -0.302, 0.26, (ink, sage))
                    branch(1.279, 0.041, 0.698, 0.46, 0.207, (clay, sea))
        elif name in ("Ripples", "Nocturne"):
            if name == "Nocturne":
                canvas[:] = sea
                oval(0.42, 0.61, 0.224, 0.218, cream)
            else:
                oval(1.489, 0.719, 0.208, 0.247, clay)
            for i, color in enumerate((moss, sage, sea, ink)):
                ridge = 0.57 - i*0.103 + 0.113*np.sin(u*3.4 + i*1.713)
                canvas[v < ridge] = color
                canvas[abs(v-ridge) < 0.005] = ochre
        elif name == "Fold":
            canvas[u + v*0.92 < 0.884] = clay
            canvas[u*0.3 - v > -0.217] = ink
            canvas[(u > 0.51) & (v > u*0.63)] = moss
        elif name == "Seed":
            for i, color in enumerate((sage, ink, clay, ochre)):
                oval(0.32 + i%2*0.366, 0.328 + i//2*0.35, 0.134, 0.209, color, 0.69-i*0.42)
        elif name == "Linen":
            # A folded textile and one warm disc read as a pair in the portrait crop.
            oval(0.45, 0.57, 0.389, 0.284, sage)
            oval(1.534, 0.697, 0.281, 0.217, ochre)
            canvas[v < 0.357+0.137*np.cos(u*4.2+0.84)] = moss
            canvas[v < 0.247+0.166*np.cos(u*4.2-0.87)] = sea
            for i in range(3):
                canvas[abs(v-0.281-i*0.036-0.125*np.cos(u*4.9-0.48)) < 0.007] = cream

    atlas = atlas.reshape(1024, 2, 1024, 2, 3).mean(axis=(1, 3))
    atlas *= 1 + 0.021*rng.standard_normal((1024, 1024, 1))
    return atlas
