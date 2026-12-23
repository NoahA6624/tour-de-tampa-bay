"""Pack photo textures (Poly Haven, CC0) into the small files the app loads.

    python -I tools/pack_textures.py       data/raw/polyhaven -> public/textures

Each surface becomes one image: red is brightness relative to its surroundings (0.5 = average), green and blue
are the slope of the surface. Rows run upwards, so texture "up" is up a wall or a roof. Grass colour is kept as colour.
"""
import os

import numpy as np
from PIL import Image
from scipy import ndimage

SRC, OUT, N = "data/raw/polyhaven", "public/textures", 1024
LAYERS = ["clean_asphalt", "asphalt_02", "grass_ground", "leafy_grass:colour", "painted_plaster_wall", "grey_roof_01", "clay_roof_tiles_02", "brushed_concrete_04"]
BARK = {"bark-oak": ("jolcham_oak_bark_01", 104), "bark-palm": ("palm_tree_bark", 128)}


def read(name, kind):
    return np.asarray(Image.open(f"{SRC}/{name}_{kind}.jpg").convert("RGB").resize((N, N), Image.LANCZOS), np.float32) / 255


def even(a, spread=90):
    """Brightness relative to the neighbourhood, so a repeated tile shows no blotches."""
    return a / np.maximum(ndimage.gaussian_filter(a, spread, mode="wrap"), 0.02)


def main():
    os.makedirs(OUT, exist_ok=True)
    for i, spec in enumerate(LAYERS):
        name, _, colour = spec.partition(":")
        rgb = read(name, "Diffuse") ** 2.2
        if colour:
            out = np.stack([even(rgb[..., k]) for k in range(3)], -1) * 0.5
        else:
            nor = read(name, "nor_gl")
            out = np.stack([even(rgb @ [0.3, 0.6, 0.1]) * 0.5, nor[..., 0], nor[..., 1]], -1)
        Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)[::-1]).save(f"{OUT}/{i}.jpg", quality=86, subsampling=0)
    for f, (name, mean) in BARK.items():
        a = read(name, "Diffuse")
        Image.fromarray(np.clip(a * mean / a.mean(), 0, 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS).save(f"{OUT}/{f}.jpg", quality=86)
    print({f: os.path.getsize(f"{OUT}/{f}") // 1000 for f in sorted(os.listdir(OUT))})


main()
