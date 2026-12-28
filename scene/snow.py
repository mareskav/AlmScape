"""Makes the grain of the snow close by, web/snow.webp, a tile that repeats without a seam.

    blender --background --factory-startup --python scene/snow.py

It comes from "Snow 02" by Poly Haven (https://polyhaven.com/a/snow_02, CC0): save its 2K JPG maps "Diffuse" and
"Normal (GL)" as scene/data/cc0/snow_02/snow_02_diff_2k.jpg and snow_02_nor_gl_2k.jpg. The result is committed, so
nothing else needs them.

R and G are the slope of the surface to the right and up, B is how bright it is, all around 0.5.
"""
import sys
from pathlib import Path

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "data" / "cc0" / "snow_02"
OUT = ROOT.parent / "src" / "AlmScape" / "web" / "snow.webp"
SIZE = 512


def read(path):
    image = bpy.data.images.load(str(path))
    image.colorspace_settings.name = "Non-Color"
    w, h = image.size
    pixels = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    pixels = pixels.reshape(h, w, 4)[:, :, :3]
    by = h // SIZE
    return pixels.reshape(SIZE, by, SIZE, by, 3).mean((1, 3))


def even(v, most):
    """Without its large forms, which would show that the tile repeats, and with the marks in it toned down."""
    f = np.hypot(np.fft.fftfreq(SIZE)[:, None], np.fft.fftfreq(SIZE)) * SIZE   # waves per tile
    v = np.fft.ifft2(np.fft.fft2(v) * (1 - np.exp(-(f / 7) ** 2))).real
    v /= np.percentile(abs(v), 90)
    return 0.5 + most * np.tanh(v)


def main():
    files = [SOURCE / f"snow_02_{kind}_2k.jpg" for kind in ("nor_gl", "diff")]
    missing = [str(path) for path in files if not path.exists()]
    if missing:
        sys.exit("Missing, see the top of this script for where they come from:\n  " + "\n  ".join(missing))
    normal, diffuse = (read(path) for path in files)
    image = bpy.data.images.new("snow", SIZE, SIZE)
    image.colorspace_settings.name = "Non-Color"
    rgba = np.ones((SIZE, SIZE, 4), dtype=np.float32)
    rgba[:, :, 0], rgba[:, :, 1] = even(normal[:, :, 0], 0.4), even(normal[:, :, 1], 0.4)
    rgba[:, :, 2] = even(diffuse.mean(2), 0.4)
    image.pixels.foreach_set(rgba.ravel())
    image.file_format = "WEBP"
    image.save(filepath=str(OUT), quality=70)
    print(f"{OUT.name}: {OUT.stat().st_size / 1024:.0f} KB")


main()
