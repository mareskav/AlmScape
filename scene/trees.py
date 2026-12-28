"""Models the trees that stand in front of the views and renders them as sprites.

    blender --background --factory-startup --python scene/trees.py -- [--preview] [season ...]

Everything is grown here by rules; no models or textures are used. One sheet per season, shared by all views
(web/trees.js says what stands where):

    trees-<season>-color.webp  colour with the shade between the boughs, and coverage in the alpha channel
    trees-<season>-shape.webp  half the size: normal to the right (R) and up (G), 0..1, and lying snow (B)
    trees-<season>.json        where the sprites are on the sheet, in pixels from its top left corner

A new season is a function in SEASONS that returns the same names. With --preview the sheet goes to scene/out/
at 40 percent size, with a lit picture.
"""
import json
import math
import random
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Euler, Matrix

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build import Material, new_mesh, value_noise  # noqa: E402

ROOT = Path(__file__).resolve().parent
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PREVIEW = "--preview" in ARGS
WORK = ROOT / "out"
OUT = WORK if PREVIEW else ROOT.parent / "src" / "AlmScape" / "web"
SCALE = 0.4 if PREVIEW else 1.0
SAMPLES = 16 if PREVIEW else 48

SHEET = (2048, 1888)
# Name: x, y, width, height on the sheet and pixels per metre.
SPRITES = {
    "spruce": (0, 0, 700, 1510, 100),
    "spruce-slim": (704, 0, 520, 1510, 100),
    "broadleaf": (1228, 0, 820, 1000, 100),
    "young": (1228, 1004, 440, 506, 105),
    "sapling": (1672, 1004, 376, 506, 125),
    "ground": (0, 1514, 2048, 374, 80),
}
LOOK_DOWN = 4.0      # degrees; shows the snow on the boughs
ROOTS = 0.02         # height of the foot of a tree in its sprite

UP = np.array([0.0, 0.0, 1.0])


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


class Soup:
    """Collects triangles and quads of one material."""

    def __init__(self):
        self.vertices, self.faces, self.count = [], [], 0

    def add(self, vertices, faces):
        self.vertices.append(np.asarray(vertices, dtype=float).reshape(-1, 3))
        self.faces += (np.asarray(faces) + self.count).tolist()
        self.count += len(self.vertices[-1])

    def tube(self, points, radii, sides=6):
        """A pipe along points; the ends stay open."""
        points = np.asarray(points, dtype=float)
        along = unit(np.gradient(points, axis=0))
        side = unit(np.cross(along, np.where(np.abs(along[:, 2:]) > 0.9, [[1.0, 0, 0]], [UP])))
        other = np.cross(side, along)
        angle = np.arange(sides) * 2 * math.pi / sides
        ring = side[:, None] * np.cos(angle)[None, :, None] + other[:, None] * np.sin(angle)[None, :, None]
        a = np.arange(sides)
        b = (a + 1) % sides
        rows = np.arange(len(points) - 1)[:, None] * sides
        self.add(points[:, None] + ring * np.asarray(radii)[:, None, None],
                 np.stack([rows + a, rows + b, rows + b + sides, rows + a + sides], axis=-1).reshape(-1, 4))

    def mesh(self, name, material, smooth=True):
        mesh = new_mesh(name, np.vstack(self.vertices).tolist() if self.count else [], self.faces, smooth)
        mesh.materials.append(material)
        return mesh


def show(mesh, matrix=None):
    obj = bpy.data.objects.new(mesh.name, mesh)
    if matrix is not None:
        obj.matrix_world = matrix
    bpy.context.collection.objects.link(obj)


# --- Spruces -----------------------------------------------------------------------------------------------

def needles(soup, points, density, length):
    """Needles all around a twig, pointing to its tip."""
    steps = np.linalg.norm(np.diff(points, axis=0), axis=1)
    count = max(int(steps.sum() * density), 3)
    at = np.sort(rng.random(count)) * (len(points) - 1)
    i = np.minimum(at.astype(int), len(points) - 2)
    base = points[i] + (points[i + 1] - points[i]) * (at - i)[:, None]
    along = unit(points[i + 1] - points[i])
    side = unit(np.cross(along, UP))
    over = np.cross(side, along)
    angle = rng.random(count)[:, None] * 2 * math.pi
    out = unit(along * rng.uniform(0.5, 1.1, (count, 1)) + side * np.cos(angle) + over * np.sin(angle) * 0.8)
    wide = unit(np.cross(out, rng.normal(size=(count, 3)))) * 0.0045
    tip = base + out * length * rng.uniform(0.7, 1.2, (count, 1))
    soup.add(np.stack([base - wide, base + wide, tip], axis=1), np.arange(count * 3).reshape(-1, 3))


def bough(length):
    """A branch along x with its fan of twigs. Returns bark, needles and the snow lying on the fan."""
    bark, green = Soup(), Soup()
    laden = []       # x, y, z, radius of the snow
    s = np.linspace(0, 1, 14)
    droop = rng.uniform(0.10, 0.20)
    # Down under the load, with the tip turning up again.
    axis = np.stack([s * length, 0.04 * length * np.sin(s * 5 + rng.uniform(0, 6)) * s,
                     length * (-droop * np.sin(s * 2.4) + 0.05 * s ** 4)], axis=1)
    bark.tube(axis, 0.008 + 0.022 * length / 3 * (1 - s), 5)
    needles(green, axis[3:], 330, 0.055)
    lie = rng.random() * 100

    def load(points, radius):
        points = np.asarray(points)
        t = np.linspace(0, len(points) - 1, max(int(np.linalg.norm(points[-1] - points[0]) / 0.018), 3))
        i = np.minimum(t.astype(int), len(points) - 2)
        p = points[i] + (points[i + 1] - points[i]) * (t - i)[:, None]
        lumps = value_noise(p[:, 0] + lie, p[:, 1] + 50 + lie, 0.16, 5)
        r = radius * (0.35 + 1.15 * lumps) * np.clip((len(points) - 1 - t) / 0.7, 0.35, 1)
        laden.append(np.column_stack([p, r])[r > 0.016])

    load(axis[2:], 0.10)
    spacing = 0.075
    for k in range(int(length * 0.88 / spacing)):
        t = 0.10 + k * spacing / length
        i = min(int(t * 13), 12)
        root = axis[i] + (axis[i + 1] - axis[i]) * (t * 13 - i)
        reach = length * 0.40 * min(1, t / 0.30 + 0.25) * (1 - t) ** 0.75 * rng.uniform(0.65, 1.2) + 0.06
        side = 1 if k % 2 else -1
        turn = math.radians(rng.uniform(42, 62) - 14 * t)
        u = np.linspace(0, 1, 6)
        hang = rng.uniform(0.15, 0.45)
        # Twigs bend forward and hang down.
        heading = turn - 0.45 * u
        twig = root + np.stack([u * reach * np.cos(heading), side * u * reach * np.sin(heading), -hang * reach * u ** 1.6], axis=1)
        bark.tube(twig, 0.005 * (1.3 - u), 3)
        needles(green, twig, 380, 0.05)
        if rng.random() < 0.9:
            load(twig, 0.072)
        for m in range(int(reach / 0.11)):
            v = 0.2 + 0.75 * m * 0.11 / reach
            j = min(int(v * 5), 4)
            start = twig[j] + (twig[j + 1] - twig[j]) * (v * 5 - j)
            small = (0.10 + 0.32 * reach * (1 - v)) * rng.uniform(0.6, 1.2)
            bend = turn - 0.3 + (0.75 if m % 2 else -0.75)
            w = np.linspace(0, 1, 4)
            twiglet = start + np.stack([w * small * math.cos(bend), side * w * small * math.sin(bend), -0.55 * small * w ** 1.5], axis=1)
            needles(green, twiglet, 380, 0.045)
            if rng.random() < 0.75:
                load(twiglet, 0.048)
    return bark, green, blanket(np.vstack(laden))


def blanket(points, cell=0.014):
    """Snow over sample points (x, y, z, radius): one skin whose outline follows the twigs in rounded fingers."""
    margin = points[:, 3].max() + 3 * cell
    low, high = points[:, :2].min(0) - margin, points[:, :2].max(0) + margin
    nx, ny = np.ceil((high - low) / cell).astype(int)
    depth = np.zeros((nx, ny))
    weight = np.full((nx, ny), 1e-9)
    ground = np.zeros((nx, ny))
    for x, y, z, r in points:
        i0, j0 = np.floor((np.array([x, y]) - low - r) / cell).astype(int)
        i1, j1 = np.ceil((np.array([x, y]) - low + r) / cell).astype(int) + 1
        gx = np.arange(i0, i1)[:, None] * cell + low[0] - x
        gy = np.arange(j0, j1)[None] * cell + low[1] - y
        inside = np.clip(1 - (gx * gx + gy * gy) / (r * r), 0, 1)
        patch = np.s_[i0:i1, j0:j1]
        depth[patch] = np.maximum(depth[patch], np.sqrt(inside) * r)
        weight[patch] += inside ** 2
        ground[patch] += inside ** 2 * z
    filled = depth > 0
    x, y = np.meshgrid(np.arange(nx) * cell + low[0], np.arange(ny) * cell + low[1], indexing="ij")
    lumps = value_noise(x + 20, y + 20, 0.05, 9)
    z = ground / weight + depth * (0.75 + 0.5 * lumps) - 0.012
    index = np.arange(nx * ny).reshape(nx, ny)
    keep = filled[:-1, :-1] & filled[1:, :-1] & filled[1:, 1:] & filled[:-1, 1:]
    quads = np.stack([index[:-1, :-1], index[1:, :-1], index[1:, 1:], index[:-1, 1:]], axis=-1)[keep]
    used, renumbered = np.unique(quads, return_inverse=True)
    soup = Soup()
    soup.add(np.stack([x, y, z], axis=-1).reshape(-1, 3)[used], renumbered.reshape(-1, 4))
    return soup


def boughs(paint):
    """A stock of branches of several lengths, each planted many times."""
    stock = []
    for length in (0.35, 0.6, 1.0, 1.5, 2.1, 2.8):
        for variant in range(4):
            bark, green, snow = bough(length)
            stock.append((length, [part.mesh(f"bough{length}-{variant}-{kind}", paint[kind], kind != "needle")
                                   for part, kind in ((bark, "bark"), (green, "needle"), (snow, "snow"))]))
    return stock


def spruce(height, radius, paint, stock, bare=0.05):
    """Whorls of boughs up a trunk: rising at the top, hanging under their load further down."""
    trunk, snow = Soup(), Soup()
    s = np.linspace(0, 1, 30)
    bend = np.stack([0.05 * np.sin(s * 4), 0.04 * np.sin(s * 5 + 1), s * height], axis=1)
    trunk.tube(bend, 0.012 * height * (1 - s) ** 0.9 + 0.008, 10)
    show(trunk.mesh("trunk", paint["bark"]))
    green = Soup()
    needles(green, bend[27:], 500, 0.06)
    show(green.mesh("leader", paint["needle"], False))
    snow.tube(bend[27:] + [0.012, 0, 0.02], [0.045, 0.05, 0.022], 8)
    show(snow.mesh("cap", paint["snow"]))

    z = height * bare
    turn = 0.0
    while z < height * 0.985:
        t = z / height
        reach = radius * (1 - t) ** 0.82 * min(1, 0.72 + t * 2.5) + 0.007 * height
        count = 6 if t > 0.85 else 7
        # Every whorl is a little different, which gives the outline its steps.
        tier = random.uniform(0.80, 1.14)
        for k in range(count):
            turn_here = turn + 2 * math.pi * (k + random.uniform(-0.25, 0.25)) / count
            length = reach * tier * random.uniform(0.78, 1.12)
            pitch = 52 * max(t - 0.62, 0) / 0.38 - 20 * (1 - t) + random.uniform(-6, 6)
            sizes = sorted(stock, key=lambda b: abs(math.log(b[0] / length)))[:4]
            size, parts = random.choice(sizes)
            matrix = (Matrix.Translation((0, 0, z + random.uniform(-0.12, 0.12) * min(1, reach)))
                      @ Euler((random.uniform(-0.12, 0.12), math.radians(-pitch), turn_here), "XYZ").to_matrix().to_4x4()
                      @ Matrix.Scale(length / size, 4))
            for mesh in parts:
                show(mesh, matrix)
        turn += 2.4
        z += 0.09 + 0.19 * reach


# --- Broadleaf tree ----------------------------------------------------------------------------------------

def broadleaf(height, paint, seed):
    """A bare tree: limbs that fork down to the finest twigs, with snow along the upper sides."""
    dice = np.random.default_rng(seed)
    wood, snow = Soup(), Soup()

    def grow(start, way, length, radius, level):
        steps = max(int(length / 0.16), 4) if level < 4 else 4
        points, headings = [start], [way]
        for _ in range(steps):
            # Each step turns a bit; thin wood more, and it reaches for the light.
            way = unit(way + dice.normal(0, (0.035, 0.09, 0.13, 0.17, 0.2, 0.2)[level], 3) + UP * (0, 0.07, 0.05, 0.03, 0.02, 0.0)[level])
            points.append(points[-1] + way * length / steps)
            headings.append(way)
        points, headings = np.array(points), np.array(headings)
        t = np.linspace(0, 1, steps + 1)
        end = 0.62 if level == 0 else 0.35
        radii = np.maximum(radius * (1 - t * (1 - end)), 0.0055)
        if level == 0:
            radii[0] *= 1.35     # the foot
        wood.tube(points, radii, (12, 9, 7, 5, 4, 3)[min(level, 5)])
        # What lies on it: more on level wood, and with gaps.
        level_ = np.clip((np.hypot(headings[:, 0], headings[:, 1]) - 0.35) / 0.4, 0, 1)
        lumps = np.clip(dice.normal(0.8, 0.5, steps + 1), 0.05, 1.7)
        pile = level_ * lumps * np.minimum(0.6 * radii + 0.005, 0.055)
        pile[-1] *= 0.4
        if pile.max() > 0.006:
            snow.tube(points + UP * (radii * 0.75 + pile * 0.45)[:, None], pile + 0.001, 6)
        if level >= 5:
            return
        # Side branches, then the fork at the end.
        children = (3, 5, 5, 5, 4)[level]
        for k in range(children):
            u = (0.62 if level == 0 else 0.25) + (0.34 if level == 0 else 0.7) * (k + dice.uniform(0, 0.8)) / max(children, 1)
            i = min(int(u * steps), steps - 1)
            branch(points[i] + (points[i + 1] - points[i]) * (u * steps - i), headings[i], length * (1.15 if level == 0 else 1.05 - 0.5 * u), radii[i] * (0.42 if level == 0 else 0.55), level,
                   dice.uniform(55, 72) if level == 0 else dice.uniform(38, 66), k / 3 + dice.uniform(-0.1, 0.1) if level == 0 else None)
        forks = 5 if level == 0 else 2
        for k in range(forks):
            if level == 0 and k == 0:     # one goes on upwards
                branch(points[-1], headings[-1], length * 1.45, radii[-1] * 0.8, level, 6)
                continue
            branch(points[-1], headings[-1], length * (1.35 if level == 0 else 0.85), radii[-1] * (0.72 if level == 0 else 0.85), level,
                   dice.uniform(30, 52) if level == 0 else dice.uniform(12, 34), (k + dice.uniform(-0.2, 0.2)) / forks)

    def branch(start, way, length, radius, level, angle, around=None):
        side = unit(np.cross(way, UP if abs(way[2]) < 0.9 else np.array([1.0, 0, 0])))
        over = np.cross(side, way)
        phi = 2 * math.pi * (dice.random() if around is None else around)
        a = math.radians(angle)
        out = unit(way * math.cos(a) + (side * math.cos(phi) + over * math.sin(phi)) * math.sin(a))
        if out[2] < -0.15:
            out = unit(out * [1, 1, -0.3])
        shrink = (1.0, 0.55, 0.52, 0.56, 0.68)[level]
        grow(start, out, length * shrink * dice.uniform(0.8, 1.15), radius, level + 1)

    grow(np.zeros(3), unit(np.array([-0.06, 0.0, 1.0])), height * 0.25, height * 0.021, 0)
    # The limbs decide how tall it gets, so scale to the height asked for.
    top = max(v[:, 2].max() for v in wood.vertices)
    for soup in (wood, snow):
        soup.vertices = [v * height / top for v in soup.vertices]
    show(wood.mesh("wood", paint["bark"]))
    show(snow.mesh("snow", paint["snow"]))


# --- The ground they stand on ------------------------------------------------------------------------------

def snowbank(paint):
    """A drifted rise, higher at the sides, that hides the feet of the trees; dry grass sticks out."""
    x, y = np.meshgrid(np.arange(-13.4, 13.4, 0.04), np.arange(-3, 9, 0.05))
    side = np.abs(x / 12.8)
    rise = 1.0 + 1.75 * np.clip((side - 0.22) / 0.78, 0, 1) ** 1.5 + 0.28 * np.where(x < 0, 1, 0) * side
    crest = 1 - ((y - 4.0) / 6.5) ** 2
    drifts = value_noise(x * 0.6 + y * 0.5, y * 1.5 + 40, 1.6, 21) - 0.5
    ripples = value_noise(x + y * 0.6 + 60, y * 2.6 + 60, 0.45, 22) - 0.5
    z = rise * crest + 0.38 * drifts + 0.05 * ripples - 0.55
    ny, nx = z.shape
    index = np.arange(nx * ny).reshape(ny, nx)
    snow, straw = Soup(), Soup()
    snow.add(np.stack([x, y, z], axis=-1), np.stack([index[:-1, :-1], index[:-1, 1:], index[1:, 1:], index[1:, :-1]], axis=-1).reshape(-1, 4))
    show(snow.mesh("bank", paint["snow"]))
    for _ in range(26):
        cx = random.choice((-1, 1)) * random.uniform(3.5, 12.6)
        cy = random.uniform(0.5, 3.8)
        for _ in range(random.randint(5, 14)):
            px, py = cx + random.gauss(0, 0.16), cy + random.gauss(0, 0.16)
            foot = z[np.clip(int((py + 3) / 0.05), 0, ny - 1), np.clip(int((px + 13.4) / 0.04), 0, nx - 1)]
            tall, lean = random.uniform(0.18, 0.55), random.gauss(0, 0.22)
            u = np.linspace(0, 1, 6)
            straw.tube(np.stack([px + lean * u ** 2, np.full(6, py), foot - 0.03 + tall * (u - 0.25 * abs(lean) * u ** 3)], axis=1),
                       0.007 * (1.2 - u), 3)
    show(straw.mesh("straw", paint["straw"]))


# --- Seasons -----------------------------------------------------------------------------------------------

def winter(name, paint):
    if name == "ground":
        return snowbank(paint)
    if name == "broadleaf":
        return broadleaf(9.4, paint, 11)
    stock = boughs(paint)
    height, radius = {"spruce": (14.3, 3.0), "spruce-slim": (14.3, 2.1), "young": (4.35, 1.65), "sapling": (3.55, 1.15)}[name]
    spruce(height, radius, paint, stock)


SEASONS = {"winter": winter}

# What the parts look like: two colours to vary between, how much the normal of the part itself counts against
# the one of the whole crown, and how the snow dusts it.
PARTS = {
    "bark": ((0.17, 0.135, 0.11), (0.27, 0.23, 0.20), 0.75, 0.25),
    "needle": ((0.036, 0.105, 0.062), (0.095, 0.195, 0.095), 0.30, 0.22),
    "snow": ((0.95, 0.96, 0.96), (0.99, 0.99, 0.98), 0.80, 0.0),
    "straw": ((0.42, 0.32, 0.18), (0.58, 0.46, 0.27), 0.5, 0.0),
}


def materials(kind, crown):
    """The material of every part in one of the two passes. crown: whether the parts stand around a trunk."""
    found = {}
    for part, (dark, pale, own, dust) in PARTS.items():
        m = Material(f"{part}-{kind}")
        normal, position = m.geometry.outputs["Normal"], m.geometry.outputs["Position"]
        split = m.node("ShaderNodeSeparateXYZ")
        m.tree.links.new(normal, split.inputs[0])
        noise = m.node("ShaderNodeTexNoise", noise_dimensions="3D")
        noise.inputs["Scale"].default_value = 5
        noise.inputs["Detail"].default_value = 4
        m.tree.links.new(position, noise.inputs["Vector"])
        speck = noise.outputs["Fac"]
        # Snow dust on whatever looks up.
        facing = m.math("MULTIPLY", m.math("ABSOLUTE" if part == "needle" else "MAXIMUM", split.outputs[2]), dust)
        white = 1.0 if part == "snow" else m.math("MULTIPLY", facing, m.math("GREATER_THAN", speck, 0.47))
        if kind == "shape":
            blend = m.vector("MULTIPLY", normal, (own,) * 3)
            if crown:
                around = m.vector("NORMALIZE", m.vector("MULTIPLY", position, (1, 1, 0)))
                blend = m.vector("ADD", blend, m.vector("MULTIPLY", around, (0.95 - own,) * 3))
                blend = m.vector("ADD", blend, (0, 0, 0.35 * (1 - own)))
            out = m.node("ShaderNodeSeparateXYZ")
            m.tree.links.new(m.vector("NORMALIZE", blend), out.inputs[0])
            m.emit(m.math("ADD", m.math("MULTIPLY", out.outputs[0], 0.5), 0.5),
                   m.math("ADD", m.math("MULTIPLY", out.outputs[2], 0.5), 0.5), white)
        else:
            tint = m.node("ShaderNodeMix", data_type="RGBA")
            each = m.node("ShaderNodeObjectInfo").outputs["Random"]
            m.feed(tint.inputs["Factor"], m.math("ADD", m.math("MULTIPLY", each, 0.5), m.math("MULTIPLY", speck, 0.5)))
            tint.inputs["A"].default_value, tint.inputs["B"].default_value = (*dark, 1), (*pale, 1)
            snowy = m.node("ShaderNodeMix", data_type="RGBA")
            m.feed(snowy.inputs["Factor"], white)
            m.tree.links.new(tint.outputs["Result"], snowy.inputs["A"])
            snowy.inputs["B"].default_value = (0.88, 0.91, 0.95, 1)
            if part == "snow":
                snowy.inputs["Factor"].default_value = 0
            # The shade between the boughs, near and wide.
            shade = 1.0
            for distance, strength in ((0.25, 0.30), (1.6, 0.45)) if part == "snow" else ((0.25, 0.45), (1.6, 0.65)):
                hidden = m.node("ShaderNodeAmbientOcclusion", samples=4)
                hidden.inputs["Distance"].default_value = distance
                shade = m.math("MULTIPLY", shade, m.math("ADD", 1 - strength, m.math("MULTIPLY", hidden.outputs["AO"], strength)))
            scaled = m.node("ShaderNodeVectorMath", operation="SCALE")
            m.tree.links.new(snowy.outputs["Result"], scaled.inputs[0])
            m.feed(scaled.inputs["Scale"], shade)
            m.emit(scaled.outputs[0])
        found[part] = m.material
    return found


# --- Rendering ---------------------------------------------------------------------------------------------

def render(name, kind):
    """The sprite as straight colours and alpha, row 0 at the bottom."""
    _, _, w, h, density = SPRITES[name]
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = SAMPLES
    scene.cycles.use_denoising = False
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.max_bounces = 0
    scene.cycles.filter_width = 1.1
    scene.render.resolution_x, scene.render.resolution_y = round(w * SCALE), round(h * SCALE)
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Raw"
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_mode = "RGBA"
    data = bpy.data.cameras.new("camera")
    data.type = "ORTHO"
    data.ortho_scale = max(w, h) / density
    camera = bpy.data.objects.new("camera", data)
    tilt = math.radians(LOOK_DOWN)
    # The foot of the tree goes to the bottom edge.
    middle = h / density * (0.5 - ROOTS) / math.cos(tilt)
    camera.location = (0, -40 * math.cos(tilt), middle + 40 * math.sin(tilt))
    camera.rotation_euler = (math.radians(90) - tilt, 0, 0)
    bpy.context.collection.objects.link(camera)
    scene.camera = camera
    path = WORK / f"trees-{name}-{kind}.exr"
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(str(path))
    pixels = np.empty(image.size[0] * image.size[1] * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    pixels = pixels.reshape(image.size[1], image.size[0], 4)
    path.unlink()
    pixels[:, :, :3] /= np.maximum(pixels[:, :, 3:], 1e-4)
    return pixels


def spread(rgb, alpha):
    """Fills the transparent part with the colours around, so that nothing bleeds in when it is shrunk or packed."""
    h, w = alpha.shape
    if min(h, w) < 2:
        return np.broadcast_to((rgb * alpha[..., None]).sum((0, 1)) / max(alpha.sum(), 1e-4), rgb.shape)
    weight, colour = (halve(v) for v in (alpha[..., None], rgb * alpha[..., None]))
    below = spread(colour / np.maximum(weight, 1e-4), np.minimum(weight[..., 0] * 2, 1))
    below = below.repeat(2, 0).repeat(2, 1)[:h, :w]
    return rgb * alpha[..., None] + below * (1 - alpha[..., None])


def halve(v):
    v = np.pad(v, ((0, v.shape[0] % 2), (0, v.shape[1] % 2), (0, 0)), mode="edge")
    return (v[::2, ::2] + v[1::2, ::2] + v[::2, 1::2] + v[1::2, 1::2]) / 4


def save(path, rgb, alpha=None, quality=88):
    h, w = rgb.shape[:2]
    image = bpy.data.images.new(path.stem, w, h, alpha=alpha is not None)
    image.colorspace_settings.name = "Non-Color"
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(rgb, 0, 1)
    if alpha is not None:
        rgba[:, :, 3] = alpha
    image.pixels.foreach_set(rgba.ravel())
    image.file_format = "WEBP" if path.suffix == ".webp" else "PNG"
    image.save(filepath=str(path), quality=quality)
    print(f"{path.name}: {path.stat().st_size / 1024:.0f} KB")


def build(season):
    global rng
    w, h = (round(v * SCALE) for v in SHEET)
    sheets = {kind: np.zeros((h, w, 4), dtype=np.float32) for kind in ("color", "shape")}
    for name, (x, y, _, height, _) in SPRITES.items():
        for kind, sheet in sheets.items():
            # Grown again for every pass, from the same seeds.
            bpy.ops.wm.read_factory_settings(use_empty=True)
            random.seed(name)
            rng = np.random.default_rng(len(name))
            SEASONS[season](name, materials(kind, name != "ground"))
            sprite = render(name, kind)
            left, bottom = round(x * SCALE), max(h - round(y * SCALE) - sprite.shape[0], 0)
            sheet[bottom:bottom + sprite.shape[0], left:left + sprite.shape[1]] = sprite
        print(f"{season} {name}: {sheets['color'][:, :, 3].mean():.3f}")
    colour, shape = sheets["color"], sheets["shape"]
    alpha = np.clip(colour[:, :, 3], 0, 1)
    rgb = spread(colour[:, :, :3], alpha)
    small = halve(spread(shape[:, :, :3], np.clip(shape[:, :, 3], 0, 1)))
    save(OUT / f"trees-{season}-color.webp", rgb, alpha, 84)
    save(OUT / f"trees-{season}-shape.webp", small, None, 84)
    (OUT / f"trees-{season}.json").write_text(json.dumps({
        "size": SHEET, "roots": ROOTS, "sprites": {name: cell[:4] for name, cell in SPRITES.items()},
    }) + "\n", encoding="utf-8", newline="\n")
    if PREVIEW:
        big = small.repeat(2, 0).repeat(2, 1)[:h, :w]
        light = 0.45 + 0.35 * (big[..., 1:2] * 2 - 1) - 0.35 * (big[..., :1] * 2 - 1) + 0.15
        sky = np.array([0.30, 0.45, 0.72])
        save(OUT / f"trees-{season}-preview.png", rgb * light * alpha[..., None] * 1.1 + sky * (1 - alpha[..., None]))


if __name__ == "__main__":
    WORK.mkdir(parents=True, exist_ok=True)
    for season in [a for a in ARGS if not a.startswith("--")] or SEASONS:
        build(season)
