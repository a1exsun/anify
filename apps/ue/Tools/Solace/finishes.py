"""Seamless local veneer and honed quartz. Bake once, using the existing paint sampler."""

def bake_finishes(directory):
    import os
    import numpy as np
    import bpy
    from prints import paper

    size = 512
    rng = np.random.default_rng(1407)
    v, u = np.indices((size, size), dtype=float) / size

    def noise(cols, rows, y=v):
        grid = rng.standard_normal((rows, cols))
        x = u * cols
        y = y * rows
        i, j = np.floor(x).astype(int), np.floor(y).astype(int)
        a, b = x - i, y - j
        a, b = a*a*(3 - 2*a), b*b*(3 - 2*b)

        def line(row):
            return (1-a)*grid[row % rows, i % cols] + a*grid[row % rows, (i+1) % cols]

        return (1-b)*line(j) + b*line(j+1)

    # Encode the linear samples once to an 8-bit sRGB albedo before UE compression.
    scene = bpy.context.scene
    scene.view_settings.view_transform = 'Standard'
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.image_settings.color_depth = '8'
    scene.render.dither_intensity = 0

    def save(name, rgb):
        h, w, _ = rgb.shape
        rgba = np.ones((h, w, 4), dtype=np.float32)
        rgba[:, :, :3] = rgb
        tex = bpy.data.images.new(name, width=w, height=h, alpha=False, float_buffer=True)
        tex.pixels.foreach_set(rgba.ravel())
        tex.save_render(os.path.join(directory, name + ".png"), scene=scene)

    # Long fibres run along U. Slow drift across board width breaks the stripe pattern.
    fibres = v + .011 * noise(3, 4) + .002 * noise(5, 17)
    grain = .088*noise(2, 26, fibres) + .041*noise(6, 132, fibres) + .024*noise(23, 243, fibres)
    pores = np.maximum(0, noise(41, 305, fibres) - 1.36)
    save("T_SolaceVeneer", (.139, .046, .016) * np.clip(1 + grain - .19*pores, .56, 1.43)[:, :, None])
    flakes = np.maximum(0, noise(169, 169) - 1.24)
    quartz = 1 + .023*noise(5, 5) + .026*noise(64, 64) + .024*noise(310, 310) - .15*flakes
    save("T_SolaceQuartz", (.73, .704, .64) * np.clip(quartz, .68, 1.17)[:, :, None])
    save("T_SolacePrints", paper())

    # Mid-scale woven diamonds and double binding, independent of the wall prints.
    x, y = 3.05*(u-0.5), 1.92*(v-0.5)
    border = np.minimum(1.525-abs(x), 0.96-abs(y))
    fabric = np.empty((size, size, 3), dtype=np.float32)
    fabric[:] = (0.578, 0.515, 0.421)
    fabric[border < 0.042] = (0.311, 0.298, 0.227)
    fabric[(border > 0.064) & (border < 0.079)] = (0.164, 0.232, 0.179)
    fabric[(border > 0.105) & (border < 0.126)] = (0.401, 0.313, 0.194)
    for col in range(-2, 3):
        diamond = abs(x - 0.53*col)/0.231 + abs(y)/0.622
        fabric[diamond < 1] = (0.422, 0.452, 0.338) if col%2 else (0.479, 0.401, 0.284)
        fabric[diamond < 0.79] = (0.616, 0.552, 0.457)
        fabric[diamond < 0.46] = (0.287, 0.354, 0.279)
    weave = 1 + 0.022*noise(57, 94) + 0.019*noise(133, 78)
    save("T_SolaceRug", fabric*weave[:, :, None])
