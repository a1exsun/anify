"""An overlapping canopy screen, with forked stems and paired serrated leaflets."""

from math import cos, sin, pi
from random import Random
from PIL import Image, ImageDraw
from paint import ART


def sprays():
    rng = Random(345)
    size = 2048
    im = Image.new("RGB", (size, size))
    draw = ImageDraw.Draw(im)
    for i in range(490):
        x = rng.uniform(0, size)
        y = rng.uniform(0, size)
        heading = rng.uniform(-pi, pi)
        shade = rng.uniform(0.34, 0.94) * (0.82 + 0.18 * i / 490)
        span = rng.uniform(71, 153)
        for u in (-size, 0, size):
            for v in (-size, 0, size):
                if -249 < x + u < size + 249 and -249 < y + v < size + 249:
                    local = Random(i)

                    def branch(t):
                        return (
                            x + u + span * t * cos(heading + 0.27 * t),
                            y + v + span * t * sin(heading + 0.27 * t),
                        )

                    draw.line([branch(j / 10) for j in range(11)], (61, 255, 66), 3)
                    for j in range(8):
                        ox, oy = branch(0.09 + 0.123 * j)
                        a = heading + (-1 if j % 2 else 1) * local.uniform(0.72, 1.44) + 0.17 * j / 7
                        length = span * local.uniform(0.32, 0.65)
                        breadth = length * local.uniform(0.14, 0.35)
                        bend = local.uniform(-0.47, 0.47)
                        value = shade * local.uniform(0.62, 1.10)

                        def point(f, q=0):
                            d = length * f
                            b = breadth * q + bend * length * f * f
                            return ox + d * cos(a) - b * sin(a), oy + d * sin(a) + b * cos(a)

                        for side in (-1, 1):
                            contour = [
                                point(k / 16, side * (0.81 + 0.20 * (k % 2)) * sin(pi * k / 16) ** 0.81)
                                for k in range(17)
                            ]
                            light = int(value * (203 + side * 43))
                            draw.polygon(
                                contour + [point(1 - k / 8) for k in range(9)], (light, 255, 141 + side * 77)
                            )
                        draw.line([point(k / 8) for k in range(9)], (min(255, int(300 * value)), 255, 255), 2)
    im.resize((1024, 1024), Image.Resampling.LANCZOS).save(ART / "T_SolaceSprays.png")


if __name__ == "__main__":
    sprays()
