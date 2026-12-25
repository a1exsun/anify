"""Combine contact occlusion and sunlight. The linear BC4 mask holds half the surface gain."""

from PIL import Image
from pathlib import Path
import numpy as np
from paint import ART

if __name__ == "__main__":
    path = Path(__file__).resolve().parents[3] / "Saved" / "Solace" / "Contact.png"
    image = Image.open(path)
    assert image.width == image.height and image.width & (image.width - 1) == 0
    assert image.mode == "RGB"
    plate = np.flipud(np.asarray(image, np.float32) / 255)
    ao = plate[:, :, 0]
    sun = np.clip(plate[:, :, 1] / 0.946, 0, 1)
    assert 0.02 < sun.mean() < 0.99, "Check the direct light pass"
    result = (0.273 + 0.727 * ao**1.89) * (0.84 + 0.852 * sun) * 0.5
    Image.fromarray(np.uint8(result * 255 + 0.5)).save(ART / "T_SolaceDapple.png", compress_level=9)
