"""Loads the scanned models and textures that scene/trees.py uses.

They are from Poly Haven (https://polyhaven.com, CC0) and not in the repository, as only the rendered pictures are
needed to build the app. Save them in scene/data/cc0/<name>/ under the names they have there:

    models, as .blend with their textures/ folder: fir_tree_01, fir_sapling_medium and pine_sapling_medium at 1K,
        boulder_01 and rock_moss_set_01 at 2K
    textures, the diffuse map as JPG at 2K: aerial_grass_rock and pine_bark (<name>_diff_2k.jpg)
"""
import sys
from pathlib import Path

import bpy
import numpy as np

SOURCE = Path(__file__).resolve().parent / "data" / "cc0"
MODELS = {"fir_tree_01": "1k", "fir_sapling_medium": "1k", "pine_sapling_medium": "1k", "boulder_01": "2k", "rock_moss_set_01": "2k"}
TEXTURES = ("aerial_grass_rock", "pine_bark")


def blend(asset):
    return SOURCE / asset / f"{asset}_{MODELS[asset]}.blend"


def diffuse(asset):
    return SOURCE / asset / f"{asset}_diff_2k.jpg"


def check():
    missing = [str(path) for path in [*map(blend, MODELS), *map(diffuse, TEXTURES)] if not path.exists()]
    if missing:
        sys.exit(f"Missing, see the top of {Path(__file__).name} for where they come from:\n  " + "\n  ".join(missing))


def load(asset, names):
    """The meshes of a model file as new objects, not in the scene yet."""
    with bpy.data.libraries.load(str(blend(asset)), link=False) as (_, wanted):
        wanted.objects = [f"{asset}_{name}" for name in names]
    for image in bpy.data.images:
        if image.filepath.startswith("//textures"):
            image.filepath = str(blend(asset).parent / "textures" / Path(image.filepath.replace("\\", "/")).name)
    for obj in wanted.objects:
        obj.location = (0, 0, 0)
        obj.modifiers.clear()
    return wanted.objects


class Picture:
    """What a surface looks like: its colours, where it is solid, its small forms, and how often it repeats. A loose
    one belongs to no model: it is laid on from all sides, repeating so often in a metre."""

    def __init__(self, name, colour, alpha=None, relief=None, repeat=(1, 1, 1), loose=False):
        self.name, self.colour, self.alpha, self.relief, self.repeat, self.loose = name, colour, alpha, relief, repeat, loose
        colour.colorspace_settings.name = "sRGB"
        for data in (alpha, relief):
            if data:
                data.colorspace_settings.name = "Non-Color"

    def mean(self):
        """The mean colour of the solid part, linear."""
        def pixels(image):
            v = np.empty(image.size[0] * image.size[1] * 4, dtype=np.float32)
            image.pixels.foreach_get(v)
            return v.reshape(-1, 4)[:, :3]
        rgb = pixels(self.colour)
        # Those with 16 bits come linear already.
        linear = rgb if self.colour.is_float else np.where(rgb < 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
        if self.alpha and self.alpha.size[:] == self.colour.size[:]:
            linear = linear[pixels(self.alpha)[:, 0] > 0.5]
        return linear.mean(0)


def texture(asset, repeat):
    return Picture(asset, bpy.data.images.load(str(diffuse(asset)), check_existing=True), repeat=repeat, loose=True)


def picture(material):
    """Finds the maps of a material by their names. A trunk has two sets, of which its own counts."""
    nodes = [n for n in material.node_tree.nodes if n.type == "TEX_IMAGE" and n.image]

    def find(part):
        found = [n for n in nodes if part in n.image.name]
        return next((n for n in found if "_trunk" in n.image.name), found[0] if found else None)

    def repeat(node):
        """The scale of the mapping node before it."""
        while node.inputs and node.inputs["Vector"].is_linked if node.type in ("TEX_IMAGE", "MAPPING") else node.type == "REROUTE":
            if node.type == "MAPPING":
                return tuple(node.inputs["Scale"].default_value)
            node = node.inputs[0].links[0].from_node
        return 1, 1, 1

    colour, alpha, relief = find("_diff"), find("_alpha"), find("_nor")
    return Picture(material.name, colour.image, alpha and alpha.image, relief and relief.image, repeat(colour))
