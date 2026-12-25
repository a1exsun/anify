"""Capsule centre clearance. Evaluate the built game's overlap mask or the design."""

from pathlib import Path
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from plan import WEST, NORTH, EAST, SOUTH, walls, furniture, rooms


def measure(step, raw=None):
    scale = 100 / step
    w, h = round((EAST - WEST) * scale), round((SOUTH - NORTH) * scale)

    def xy(x, y):
        return round((x - WEST) * scale), round((y - NORTH) * scale)

    plan = Image.new("RGB", (w, h), "#f7f0de")
    pen = ImageDraw.Draw(plan)
    blocked = np.zeros((h, w), bool)
    for a, b, c, d, *height in walls + list(furniture.values()):
        pen.rectangle([xy(a, b), xy(c, d)], "#a07450" if height else "#293333")
        i, j = xy(a - 0.29, b - 0.29)
        k, l = xy(c + 0.29, d + 0.29)
        i, j, k, l = max(i, 0), max(j, 0), min(k + 1, w), min(l + 1, h)
        x = WEST + (np.arange(i, k) + 0.5) / scale
        y = NORTH + (np.arange(j, l) + 0.5) / scale
        blocked[j:l, i:k] |= (
            np.maximum(0, np.maximum(a - x, x - c)) ** 2
            + np.maximum(0, np.maximum(b - y, y - d))[:, None] ** 2
            <= 0.28**2
        )
    if raw:
        actual = np.fromfile(raw, dtype=np.uint8).reshape(h, w).astype(bool)
        print("UE vs design XOR m²", np.count_nonzero(blocked != actual) / scale**2)
        blocked = actual
    mask = Image.fromarray(blocked.astype("uint8")).copy()
    assert mask.getpixel(xy(*rooms["Entry"])) == 0, "Entrance is blocked"
    ImageDraw.floodfill(mask, xy(*rooms["Entry"]), 2)
    walk = np.array(mask) == 2
    for name, pos in rooms.items():
        assert mask.getpixel(xy(*pos)) == 2, name
    area = walk.sum() / scale**2
    print(
        step,
        "cm",
        "floor",
        w * h / scale**2,
        "reachable",
        area,
        "ratio",
        area / 58.38,
        "isolated",
        ((~blocked) & ~walk).sum() / scale**2,
    )
    if step == 1:
        # Centres adjacent to a change of classification bound the uncertain strip
        # in this orthogonal plan. Sample both sides of the discrete contour.
        band = np.zeros_like(walk)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                band |= walk != np.roll(walk, (dy, dx), (0, 1))
        print(
            "one-cell boundary strip m² inside",
            (band & walk).sum() / scale**2,
            "outside",
            (band & ~walk).sum() / scale**2,
        )
        if raw:
            assert abs(area - 3 * 58.38) < 2, "Walkable floor changed"
        out = Path(sys.argv[1])
        out.mkdir(exist_ok=True, parents=True)
        for label in ["plan", "reachable"]:
            if label == "reachable":
                plan.paste("#9bc4ae", mask=Image.fromarray(walk))
            view = plan.copy()
            draw = ImageDraw.Draw(view)
            font = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 24)
            for name, pos in rooms.items():
                draw.text(
                    xy(*pos), name, "#123931", anchor="mm", font=font, stroke_width=3, stroke_fill="#fffbed"
                )
            draw.line((50, 42, 250, 42), fill="#123931", width=6)
            for mark in (50, 150, 250):
                draw.line((mark, 33, mark, 51), fill="#123931", width=4)
            draw.text(
                (267, 42),
                "2 m",
                fill="#123931",
                anchor="lm",
                font=font,
                stroke_width=2,
                stroke_fill="#fffbed",
            )
            view.save(out / (label + ".png"))


if __name__ == "__main__":
    for step in (4, 2, 1):
        measure(step, Path(sys.argv[2]) / f"walk{step}.bin" if len(sys.argv) > 2 else None)
