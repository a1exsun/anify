"""Street coordinates shared by the Blender bake and offline filter."""

import numpy as np

SIZE = 512
PITCH = 0.375
ORIGIN = (-32, -96)
HEIGHT = np.array(
    [0.4, 1.05, 1.68, 2.25, 2.76, 3.16, 3.55, 3.95, 4.55, 5.55, 6.96, 9.0, 12.0, 17.0, 26.0, 43.0]
)
