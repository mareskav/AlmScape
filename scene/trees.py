"""Models the trees that stand in front of the views and renders them as sprites.

    blender --background --factory-startup --python scene/trees.py -- [--preview] [sheet ...]

Everything is grown here by rules; no models or textures are used. The sheets are in SHEETS: for the valleys and
for the views near or above the tree line, each snowed in and green. Seasons and views share them (web/trees.js
says what stands where):

    trees-<sheet>-color.webp  colour with the shade between the boughs, and coverage in the alpha channel
    trees-<sheet>-shape.webp  half the size: normal to the right (R) and up (G), 0..1, and lying snow (B)
    trees-<sheet>.json        where the sprites are on the sheet, in pixels from its top left corner

The green sheets serve spring, summer and autumn: what changes its colour is grey there, and B is not snow but
which of its colours a leaf gets (TONE). web/trees.js has the colours. With --preview the sheet goes to
scene/out/ at 40 percent size, with a lit picture.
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

# Name: x, y, width, height on the sheet and pixels per metre.
VALLEY = {
    "spruce": (0, 0, 700, 1510, 100),
    "spruce-slim": (704, 0, 520, 1510, 100),
    "broadleaf": (1228, 0, 820, 1000, 100),
    "young": (1228, 1004, 440, 506, 105),
    "sapling": (1672, 1004, 376, 506, 125),
    "ground": (0, 1514, 2048, 374, 80),
}
ALPINE = {
    "larch": (0, 0, 480, 920, 108),
    "stone-pine": (484, 0, 620, 920, 125),
    "dwarf-pine": (1108, 0, 940, 330, 230),
    "shrub": (1108, 334, 460, 290, 260),
    "boulder": (1572, 334, 476, 290, 170),
    "boulders": (1108, 628, 940, 292, 190),
    "ground": (0, 924, 2048, 374, 80),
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


def bough(length, snowy=True):
    """A branch along x with its fan of twigs. Returns bark, needles and the snow lying on the fan."""
    bark, green = Soup(), Soup()
    laden = []       # x, y, z, radius of the snow
    s = np.linspace(0, 1, 14)
    droop = rng.uniform(0.10, 0.20) * (1 if snowy else 0.6)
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
    return bark, green, blanket(np.vstack(laden)) if snowy else Soup()


def larch_bough(length, snowy):
    """Thinner than that of a spruce, with loose hanging twigs; bare under snow, else with tufts of soft needles."""
    bark, green = Soup(), Soup()
    laden = []
    s = np.linspace(0, 1, 12)
    axis = np.stack([s * length, 0.06 * length * np.sin(s * 6 + rng.uniform(0, 6)) * s, length * (-0.16 * np.sin(s * 2.6) + 0.16 * s ** 3)], axis=1)
    twigs = [axis]
    bark.tube(axis, 0.008 + 0.02 * length / 3 * (1 - s), 5)
    for k in range(int(length * 0.9 / 0.085)):
        t = 0.10 + k * 0.085 / length
        i = min(int(t * 11), 10)
        root = axis[i] + (axis[i + 1] - axis[i]) * (t * 11 - i)
        reach = (0.10 + length * 0.34 * min(1, t / 0.3 + 0.2) * (1 - t) ** 0.7) * rng.uniform(0.5, 1.3)
        turn = math.radians(rng.uniform(40, 85)) * (1 if k % 2 else -1)
        u = np.linspace(0, 1, 6)
        twig = root + np.stack([u * reach * math.cos(turn), u * reach * math.sin(turn), -rng.uniform(0.25, 0.95) * reach * u ** 1.5], axis=1)
        bark.tube(twig, 0.0055 * (1.35 - u), 3)
        twigs.append(twig)
    for twig in twigs:
        long = np.linalg.norm(np.diff(twig, axis=0), axis=1).sum()
        at = np.linspace(0.1, 1, max(int(long / (0.03 if snowy else 0.032)), 2)) * (len(twig) - 1.001)
        i = at.astype(int)
        points = twig[i] + (twig[i + 1] - twig[i]) * (at - i)[:, None]
        if snowy:
            lumps = value_noise(points[:, 0] * 1.0 + 7, points[:, 1] + 30, 0.12, 5)
            r = (0.030 if twig is axis else 0.019) * (0.4 + 1.2 * lumps)
            laden.append(np.column_stack([points, r])[r > 0.017])
        else:
            tufts(green, points, np.tile(unit(twig[-1] - twig[0]), (len(points), 1)), 20, 0.066, 1.6, 0.0065)
    return bark, green, blanket(np.vstack(laden), 0.009) if snowy else Soup()


def tufts(soup, points, ways, count, length, open_, wide):
    """A bunch of needles at every point, around the way it grows; open_ is how far they stand out."""
    points, ways = np.repeat(points, count, axis=0), np.repeat(ways, count, axis=0)
    out = unit(ways + unit(rng.normal(size=points.shape)) * open_)
    side = unit(np.cross(out, rng.normal(size=points.shape))) * wide
    tip = points + out * length * rng.uniform(0.7, 1.15, (len(points), 1))
    soup.add(np.stack([points - side, points + side, tip], axis=1), np.arange(len(points) * 3).reshape(-1, 3))


def blanket(points, cell=0.014, steep=None):
    """Snow over sample points (x, y, z, radius): one skin whose outline follows the twigs in rounded fingers.
    It breaks where it would rise by more than steep from cell to cell."""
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
    if steep:
        heights = z.ravel()[quads]
        quads = quads[np.ptp(heights, axis=1) < steep]
    used, renumbered = np.unique(quads, return_inverse=True)
    soup = Soup()
    soup.add(np.stack([x, y, z], axis=-1).reshape(-1, 3)[used], renumbered.reshape(-1, 4))
    return soup


def boughs(paint, grow, leaf="needle"):
    """A stock of branches of several lengths, each planted many times."""
    stock = []
    for length in (0.35, 0.6, 1.0, 1.5, 2.1, 2.8):
        for variant in range(4):
            bark, green, snow = grow(length)
            stock.append((length, [part.mesh(f"bough{length}-{variant}-{kind}", paint[kind], kind in ("bark", "snow"))
                                   for part, kind in ((bark, "bark"), (green, leaf), (snow, "snow")) if part.count]))
    return stock


def conifer(height, radius, paint, stock, leaf="needle", snowy=True, bare=0.05, loose=0):
    """Whorls of boughs up a trunk: rising at the top, hanging under their load further down.
    loose: how irregular they are, and how far apart."""
    trunk, snow = Soup(), Soup()
    s = np.linspace(0, 1, 30)
    bend = np.stack([0.05 * np.sin(s * 4), 0.04 * np.sin(s * 5 + 1), s * height], axis=1)
    trunk.tube(bend, 0.012 * height * (1 - s) ** 0.9 + 0.008, 10)
    show(trunk.mesh("trunk", paint["bark"]))
    green = Soup()
    needles(green, bend[27:], 500, 0.06)
    if leaf:
        show(green.mesh("leader", paint[leaf], False))
    snow.tube(bend[27:] + [0.012, 0, 0.02], [0.045, 0.05, 0.022], 8)
    if snowy:
        show(snow.mesh("cap", paint["snow"]))

    z = height * bare
    turn = 0.0
    while z < height * 0.985:
        t = z / height
        reach = radius * (1 - t) ** 0.82 * min(1, 0.72 + t * 2.5) + 0.007 * height
        count = (6 if t > 0.85 else 7) - round(2 * loose)
        # Every whorl is a little different, which gives the outline its steps.
        tier = random.uniform(0.80 - 0.2 * loose, 1.14)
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
        z += (0.09 + 0.19 * reach) * (1 + 0.2 * loose)


# --- Broadleaf tree ----------------------------------------------------------------------------------------

def broadleaf(height, paint, seed, snowy):
    """Limbs that fork down to the finest twigs, bare with snow along the upper sides or in leaf. The seed makes
    it the same tree in every season."""
    dice = np.random.default_rng(seed)
    wood, snow, green = Soup(), Soup(), Soup()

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
        if level >= 4 and not snowy:
            # Some twigs are full, others nearly bare, which lets the sky through between the clumps.
            leaves(green, points[1:].repeat(rng.choice([0, 1, 3, 6]), axis=0), 0.052, 0.075)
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
    for soup in (wood, snow, green):
        soup.vertices = [v * height / top for v in soup.vertices]
    show(wood.mesh("wood", paint["bark"]))
    show(snow.mesh("snow", paint["snow"]) if snowy else green.mesh("leaves", paint["leaf"], False))


def leaves(soup, points, size, scatter):
    """A leaf near every point, as a folded diamond."""
    n = len(points)
    middle = points + rng.normal(0, scatter, (n, 3))
    # They turn their faces up and to the light rather than edge on.
    face = unit(rng.normal(size=(n, 3)) + [0, -0.5, 0.8])
    along = unit(np.cross(face, rng.normal(size=(n, 3))))
    side = np.cross(face, along)
    long, wide = (size * rng.uniform(0.7, 1.25, (n, 1)) * share for share in (0.62, 0.40))
    corners = np.stack([middle - along * long, middle + side * wide, middle + along * long, middle - side * wide], axis=1)
    soup.add(corners, np.arange(n * 4).reshape(-1, 4))


# --- Near the tree line ------------------------------------------------------------------------------------

def spray(path, bark, points, ways, thick):
    """A branch along path with upturned twigs. Adds where the tufts of its needles go and how they point."""
    steps = np.linalg.norm(np.diff(path, axis=0), axis=1)
    reach = steps.sum()
    last = len(path) - 1
    bark.tube(path, thick * (1.1 - 0.8 * np.linspace(0, 1, last + 1)), 6)
    paths = [path[last // 2:]]
    for k in range(max(int(reach / 0.10), 3)):
        u = min(rng.uniform(0.28, 1.0), 0.999) * last
        i = int(u)
        way = unit(path[i + 1] - path[i])
        side = unit(np.cross(way, UP)) * (1 if k % 2 else -1)
        out = unit(way * 0.8 + side * rng.uniform(0.3, 1.1) + UP * rng.uniform(-0.1, 0.6))
        long = (0.12 + 0.30 * reach * (1.15 - u / last)) * rng.uniform(0.6, 1.15)
        w = np.linspace(0, 1, 5)[:, None]
        twig = path[i] + (path[i + 1] - path[i]) * (u - i) + out * long * w + UP * 0.32 * long * w ** 2
        bark.tube(twig, thick * 0.35 * (1.2 - w[:, 0]), 4)
        paths.append(twig)
    for twig in paths:
        long = np.linalg.norm(np.diff(twig, axis=0), axis=1).sum()
        at = np.linspace(0.35, 1, max(int(long / 0.075), 2)) * (len(twig) - 1.001)
        i = at.astype(int)
        points.append(twig[i] + (twig[i + 1] - twig[i]) * (at - i)[:, None])
        ways.append(unit(unit(twig[i + 1] - twig[i]) + UP * 0.35))


def pine(paths, paint, snowy, thick, length):
    """Puts branches along paths, with bunches of long needles and what snow they hold."""
    bark, green = Soup(), Soup()
    for path in paths:
        points, ways = [], []
        spray(path, bark, points, ways, thick)
        points, ways = np.vstack(points), np.vstack(ways)
        tufts(green, points, ways, 60, length, 0.85, 0.0045)
        if snowy:
            held = points[rng.random(len(points)) < 0.8]
            r = length * rng.uniform(0.45, 0.95, len(held))
            if len(held):
                show(blanket(np.column_stack([held + UP * length * 0.45, r]), steep=0.045).mesh("snow", paint["snow"]))
    show(bark.mesh("branches", paint["bark"]))
    show(green.mesh("needles", paint["pine"], False))


def stone_pine(paint, snowy):
    """An old tree of the upper edge of the forest: a stout bent trunk, a rounded crown, gaps left by storms."""
    height, spread_ = 6.9, 2.2
    s = np.linspace(0, 1, 30)
    trunk = np.stack([0.42 * np.sin(s * 3.4) * s - 0.12, 0.2 * np.sin(s * 5), s * height * 0.95], axis=1)
    soup = Soup()
    soup.tube(trunk, 0.19 * (1 - s) ** 0.8 + 0.02 + 0.12 * np.exp(-s * 25), 12)
    show(soup.mesh("trunk", paint["bark"]))
    paths = []
    for k in range(88):
        t = 0.15 + 0.85 * (k / 87) ** 0.9
        if rng.random() < 0.10:
            continue
        i = min(int(t * 29), 29)
        reach = spread_ * min(1, 0.55 + (t - 0.15) * 2.2) * (1 - 0.80 * t ** 2.6) * rng.uniform(0.62, 1.12)
        angle = k * 2.4 + rng.uniform(-0.4, 0.4)
        u = np.linspace(0, 1, 9)
        rise = rng.uniform(-0.12, 0.10) + 0.5 * t
        paths.append(trunk[i] + np.stack([u * reach * math.cos(angle), u * reach * math.sin(angle),
                                          reach * (rise * u + 0.35 * u ** 2.2)], axis=1))
    paths.append(np.stack([np.full(9, trunk[-1, 0]), np.full(9, trunk[-1, 1]), np.linspace(0.90, 0.99, 9) * height], axis=1))
    pine(paths, paint, snowy, 0.045, 0.15)


def dwarf_pine(paint, snowy):
    """Pressed down by the snow of many winters: stems that creep outwards and turn up."""
    paths = []
    for k in range(110):
        angle = k * 2.4
        reach = 1.75 * math.sqrt((k % 64 + 1) / 64) * rng.uniform(0.8, 1.08)
        u = np.linspace(0, 1, 9)
        # The last ones stay low and hide the stems.
        rise = (1.02 - 0.42 * (reach / 1.75) ** 2) * (rng.uniform(0.72, 1.12) if k < 64 else rng.uniform(0.12, 0.45))
        paths.append(np.stack([u * reach * math.cos(angle), 0.7 * u * reach * math.sin(angle), rise * u ** 1.6 - 0.05], axis=1))
    pine(paths, paint, snowy, 0.02, 0.10)


def shrub(paint, snowy):
    """Alpine rose and bilberry: a low cushion of fine twigs."""
    bark, green = Soup(), Soup()
    held = []
    for k in range(230):
        angle = k * 2.4
        reach = 0.74 * math.sqrt((k + 0.5) / 230)
        u = np.linspace(0, 1, 7)
        top = (0.74 - 0.75 * reach ** 2) * rng.uniform(0.7, 1.15)
        path = np.stack([reach * math.cos(angle) * u ** 0.7, 0.8 * reach * math.sin(angle) * u ** 0.7, top * u - 0.02], axis=1)
        path[1:] += rng.normal(0, 0.012, (6, 3))
        bark.tube(path, 0.006 * (1.2 - u), 3)
        if snowy:
            if rng.random() < 0.62:
                held.append([*path[-2, :2], 0.72 - 0.75 * reach ** 2, rng.uniform(0.07, 0.14)])
        else:
            leaves(green, path[2:].repeat(16, axis=0), 0.042, 0.035)
    show(bark.mesh("twigs", paint["bark"]))
    show(blanket(np.array(held)).mesh("snow", paint["snow"]) if snowy else green.mesh("leaves", paint["leaf"], False))


def rock(paint, middle, size, snowy):
    """A block with broken faces, sunk into the ground a bit."""
    a, b = np.meshgrid(np.linspace(0, 2 * math.pi, 97), np.linspace(0, math.pi, 49), indexing="ij")
    way = np.stack([np.cos(a) * np.sin(b), np.sin(a) * np.sin(b), np.cos(b)], axis=-1)
    planes = unit(rng.normal(size=(17, 3)) * [1, 1, 0.9])
    far = rng.uniform(0.62, 1.0, 17)
    # Smallest distance to a face, with the edges worn off.
    r = (np.maximum(way @ planes.T, 0.05) / far) ** 26
    r = np.minimum(r.sum(-1) ** (-1 / 26), 1.12)
    r = r * (1 + 0.10 * (value_noise(way[..., 0] * 3 + 9, way[..., 2] * 3 + way[..., 1] * 2 + 9, 0.5, 31) - 0.5)
             + 0.09 * (value_noise(way[..., 0] * 9 + 40, way[..., 2] * 9 + way[..., 1] * 7 + 40, 0.5, 32) - 0.5))
    turn = rng.uniform(0, 6.28)
    x, y = r * way[..., 0] * size[0], r * way[..., 1] * size[1]
    p = np.stack([x * math.cos(turn) - y * math.sin(turn), x * math.sin(turn) + y * math.cos(turn), r * way[..., 2] * size[2]], axis=-1) + middle
    index = np.arange(p[..., 0].size).reshape(p.shape[:2])
    quads = np.stack([index[:-1, :-1], index[:-1, 1:], index[1:, 1:], index[1:, :-1]], axis=-1)
    stone = Soup()
    stone.add(p, quads.reshape(-1, 4))
    show(stone.mesh("rock", paint["rock"]))
    if snowy:
        # It stays where the face is level enough, thickest in the middle.
        du, dv = np.gradient(p, axis=0), np.gradient(p, axis=1)
        up = np.abs(unit(np.cross(du, dv))[..., 2]) * (way[..., 2] > 0)
        lies = np.clip((up - 0.45) / 0.3, 0, 1) * np.clip(way[..., 2] * 3, 0, 1)
        for _ in range(9):
            lies = (lies + np.roll(lies, 1, 0) + np.roll(lies, -1, 0) + np.pad(lies, ((0, 0), (1, 0)), "edge")[:, :-1] + np.pad(lies, ((0, 0), (0, 1)), "edge")[:, 1:]) / 5
        cap = Soup()
        cap.add(p + UP * ((lies - 0.12) * 0.34 * min(size))[..., None], quads[(lies[:-1, :-1] > 0.1) & (lies[1:, 1:] > 0.1)])
        show(cap.mesh("cap", paint["snow"]))


def boulders(paint, snowy):
    for x, y, a, b, c in ((-1.05, 0.3, 0.72, 0.6, 0.62), (0.35, 0.5, 0.70, 0.6, 0.85), (1.35, 0.1, 0.55, 0.5, 0.48),
                          (-0.15, -0.5, 0.42, 0.4, 0.33), (1.95, -0.2, 0.26, 0.26, 0.2), (-1.95, -0.2, 0.30, 0.28, 0.22)):
        rock(paint, (x, y, c * 0.30), (a, b, c), snowy)


# --- The ground they stand on ------------------------------------------------------------------------------

def rise():
    """The rise that hides the feet of the trees, higher at the sides: x, y, z and the faces between them."""
    x, y = np.meshgrid(np.arange(-13.4, 13.4, 0.04), np.arange(-3, 9, 0.05))
    side = np.abs(x / 12.8)
    high = 1.0 + 1.75 * np.clip((side - 0.22) / 0.78, 0, 1) ** 1.5 + 0.28 * np.where(x < 0, 1, 0) * side
    crest = 1 - ((y - 4.0) / 6.5) ** 2
    drifts = value_noise(x * 0.6 + y * 0.5, y * 1.5 + 40, 1.6, 21) - 0.5
    ripples = value_noise(x + y * 0.6 + 60, y * 2.6 + 60, 0.45, 22) - 0.5
    z = high * crest + 0.38 * drifts + 0.05 * ripples - 0.55
    ny, nx = z.shape
    index = np.arange(nx * ny).reshape(ny, nx)
    return x, y, z, np.stack([index[:-1, :-1], index[:-1, 1:], index[1:, 1:], index[1:, :-1]], axis=-1).reshape(-1, 4)


def height_at(z, x, y):
    ny, nx = z.shape
    return z[np.clip(((y + 3) / 0.05).astype(int), 0, ny - 1), np.clip(((x + 13.4) / 0.04).astype(int), 0, nx - 1)]


def snowbank(paint, stony):
    """Drifted snow; dry grass sticks out, or rocks."""
    x, y, z, faces = rise()
    snow, straw = Soup(), Soup()
    snow.add(np.stack([x, y, z], axis=-1), faces)
    show(snow.mesh("bank", paint["snow"]))
    if stony:
        rocks(paint, z, 26, True)
    for _ in range(26):
        cx = random.choice((-1, 1)) * random.uniform(3.5, 12.6)
        cy = random.uniform(0.5, 3.8)
        for _ in range(random.randint(5, 14)):
            px, py = cx + random.gauss(0, 0.16), cy + random.gauss(0, 0.16)
            foot = height_at(z, np.float64(px), np.float64(py))
            tall, lean = random.uniform(0.18, 0.55), random.gauss(0, 0.22)
            u = np.linspace(0, 1, 6)
            straw.tube(np.stack([px + lean * u ** 2, np.full(6, py), foot - 0.03 + tall * (u - 0.25 * abs(lean) * u ** 3)], axis=1),
                       0.007 * (1.2 - u), 3)
    show(straw.mesh("straw", paint["straw"]))


def rocks(paint, z, count, snowy):
    for _ in range(count):
        x, y = random.uniform(-12.6, 12.6), random.uniform(0.2, 4.4)
        size = random.uniform(0.14, 0.5) * (0.5 + 0.5 * abs(x) / 12.6)
        rock(paint, (x, y, height_at(z, np.float64(x), np.float64(y)) + size * 0.1), (size * 1.3, size, size * random.uniform(0.6, 0.9)), snowy)


def meadow(paint, stony):
    """Grass with flowers; high up it is short, with rocks and mats of dwarf shrubs."""
    x, y, z, faces = rise()
    soil, grass, flowers, mats = Soup(), Soup(), Soup(), Soup()
    soil.add(np.stack([x, y, z], axis=-1), faces)
    show(soil.mesh("soil", paint["soil"]))
    n = 260000
    px, py = rng.uniform(-13.2, 13.2, n), rng.uniform(-2.5, 5.5, n)
    lush = value_noise(px + 30, py * 1.5 + 30, 0.9, 41) * 0.6 + value_noise(px + 50, py * 1.5 + 50, 0.22, 42) * 0.4
    if stony:
        keep = lush > 0.36     # leaves bare spots
        px, py, lush = px[keep], py[keep], lush[keep]
    foot = np.column_stack([px, py, height_at(z, px, py) - 0.02])
    tall = (0.09 + 0.20 * lush if stony else 0.14 + 0.42 * lush ** 1.5) * rng.uniform(0.5, 1.25, len(px))
    lean = np.column_stack([rng.normal(0, 0.35, (len(px), 2)), np.ones(len(px))])
    tip = foot + lean * tall[:, None]
    wide = np.column_stack([np.full(len(px), 0.009), rng.normal(0, 0.006, len(px)), np.zeros(len(px))])
    grass.add(np.stack([foot - wide, foot + wide, tip], axis=1), np.arange(len(px) * 3).reshape(-1, 3))
    show(grass.mesh("grass", paint["grass"], False))
    # Flowers come in groups.
    where = np.flatnonzero((value_noise(px + 80, py + 80, 1.1, 43) > 0.60) & (rng.random(len(px)) < (0.025 if stony else 0.05)))
    leaves(flowers, tip[where].repeat(2, axis=0) + UP * 0.015, 0.062, 0.008)
    show(flowers.mesh("flowers", paint["flower"], False))
    if stony:
        for _ in range(60):
            cx, cy = random.uniform(-12.8, 12.8), random.uniform(0.0, 4.6)
            wide_, count = random.uniform(0.25, 0.7), 2600
            mx, my = cx + rng.normal(0, wide_ * 0.5, count), cy + rng.normal(0, wide_ * 0.35, count)
            up = 0.26 * np.exp(-((mx - cx) ** 2 + (my - cy) ** 2) / wide_ ** 2) * rng.uniform(0.3, 1.1, count)
            leaves(mats, np.column_stack([mx, my, height_at(z, mx, my) + up]), 0.05, 0.01)
        show(mats.mesh("mats", paint["leaf"], False))
        rocks(paint, z, 60, False)


# --- Sheets ------------------------------------------------------------------------------------------------

def valley(name, paint, snowy):
    if name == "ground":
        return snowbank(paint, False) if snowy else meadow(paint, False)
    if name == "broadleaf":
        return broadleaf(9.4, paint, 11, snowy)
    stock = boughs(paint, lambda length: bough(length, snowy))
    height, radius = {"spruce": (14.3, 3.0), "spruce-slim": (14.3, 2.1), "young": (4.35, 1.65), "sapling": (3.55, 1.15)}[name]
    conifer(height, radius, paint, stock, snowy=snowy)


def alpine(name, paint, snowy):
    if name == "ground":
        return snowbank(paint, True) if snowy else meadow(paint, True)
    if name == "larch":
        stock = boughs(paint, lambda length: larch_bough(length, snowy), "leaf")
        return conifer(8.1, 1.95, paint, stock, None if snowy else "leaf", snowy, 0.12, 1)
    if name == "boulder":
        return rock(paint, (0, 0, 0.42), (1.0, 0.85, 0.95), snowy)
    {"stone-pine": stone_pine, "dwarf-pine": dwarf_pine, "shrub": shrub, "boulders": boulders}[name](paint, snowy)


# Name: size, sprites, what grows them, whether there is snow.
SHEETS = {
    "winter": ((2048, 1888), VALLEY, valley, True),
    "green": ((2048, 1888), VALLEY, valley, False),
    "alpine-winter": ((2048, 1298), ALPINE, alpine, True),
    "alpine-green": ((2048, 1298), ALPINE, alpine, False),
}
UNCROWNED = ("ground", "boulder", "boulders")

# What the parts look like: two colours to vary between, how much the normal of the part itself counts against
# the one of the whole crown, and how the snow dusts it.
PARTS = {
    "bark": ((0.17, 0.135, 0.11), (0.27, 0.23, 0.20), 0.75, 0.25),
    "needle": ((0.036, 0.105, 0.062), (0.095, 0.195, 0.095), 0.30, 0.22),
    "snow": ((0.95, 0.96, 0.96), (0.99, 0.99, 0.98), 0.80, 0.0),
    "straw": ((0.42, 0.32, 0.18), (0.58, 0.46, 0.27), 0.5, 0.0),
    "pine": ((0.105, 0.225, 0.125), (0.270, 0.440, 0.220), 0.35, 0.15),
    "rock": ((0.20, 0.20, 0.205), (0.42, 0.41, 0.40), 1.0, 0.25),
    "soil": ((0.10, 0.085, 0.05), (0.17, 0.15, 0.09), 1.0, 0.0),
    "leaf": ((0.34,) * 3, (0.62,) * 3, 0.45, 0.0),
    "grass": ((0.34,) * 3, (0.62,) * 3, 0.20, 0.0),
    "flower": ((0.6,) * 3, (0.8,) * 3, 0.20, 0.0),
}
# Grey here; the season gives them their colours. How far the tones go: up to 0.7 they are between the first and
# the second colour of web/trees.js, above that they are its third.
TONE = {"leaf": 1.0, "grass": 0.72, "flower": None}


def materials(kind, crown, snowy):
    """The material of every part in one of the two passes. crown: whether the parts stand around a trunk."""
    found = {}
    for part, (dark, pale, own, dust) in PARTS.items():
        if part == "needle" and not snowy:
            # Without snow around them they would look black against the Sun.
            dark, pale = ([k * c for k, c in zip((4.3, 3.3, 3.2), colour)] for colour in (dark, pale))
        m = Material(f"{part}-{kind}")
        normal, position = m.geometry.outputs["Normal"], m.geometry.outputs["Position"]
        split = m.node("ShaderNodeSeparateXYZ")
        m.tree.links.new(normal, split.inputs[0])
        noise = m.node("ShaderNodeTexNoise", noise_dimensions="3D")
        noise.inputs["Scale"].default_value = 5
        noise.inputs["Detail"].default_value = 4
        m.tree.links.new(position, noise.inputs["Vector"])
        speck = noise.outputs["Fac"]
        each = m.node("ShaderNodeObjectInfo").outputs["Random"]
        if part in TONE:
            each = m.geometry.outputs["Random Per Island"]
        # Snow dust on whatever looks up.
        facing = m.math("MULTIPLY", m.math("ABSOLUTE" if part == "needle" else "MAXIMUM", split.outputs[2]), dust)
        if not snowy:
            dust = facing = 0.0
        white = 1.0 if part == "snow" else m.math("MULTIPLY", facing, m.math("GREATER_THAN", speck, 0.47))
        if kind == "shape":
            blend = m.vector("MULTIPLY", normal, (own,) * 3)
            if crown:
                around = m.vector("NORMALIZE", m.vector("MULTIPLY", position, (1, 1, 0)))
                blend = m.vector("ADD", blend, m.vector("MULTIPLY", around, (0.95 - own,) * 3))
                blend = m.vector("ADD", blend, (0, 0, 0.35 * (1 - own)))
                if part == "leaf":
                    # Every clump of leaves has a lit and a shady side.
                    clumps = m.node("ShaderNodeTexNoise", noise_dimensions="3D")
                    clumps.inputs["Scale"].default_value = 1.1
                    m.tree.links.new(position, clumps.inputs["Vector"])
                    lean = m.vector("SUBTRACT", clumps.outputs["Color"], (0.5, 0.5, 0.5))
                    blend = m.vector("ADD", blend, m.vector("MULTIPLY", lean, (3.2,) * 3))
            elif part in TONE:
                blend = m.vector("ADD", blend, (0, 0, 1 - own))
            if not snowy:
                white = 0.0
            if part in TONE:
                tone = 1.0
                if TONE[part]:
                    lumps = m.math("MULTIPLY", m.math("SUBTRACT", speck, 0.3), 1.2)
                    tone = m.math("MULTIPLY", m.math("ADD", lumps, m.math("MULTIPLY", each, 0.55)), TONE[part])
                    tone = m.math("MINIMUM", m.math("MAXIMUM", tone, 0.0), 1.0)
                white = m.math("ADD", 0.25, m.math("MULTIPLY", tone, 0.75))
            out = m.node("ShaderNodeSeparateXYZ")
            m.tree.links.new(m.vector("NORMALIZE", blend), out.inputs[0])
            m.emit(m.math("ADD", m.math("MULTIPLY", out.outputs[0], 0.5), 0.5),
                   m.math("ADD", m.math("MULTIPLY", out.outputs[2], 0.5), 0.5), white)
        else:
            tint = m.node("ShaderNodeMix", data_type="RGBA")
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

def render(name, kind, cell):
    """The sprite as straight colours and alpha, row 0 at the bottom."""
    _, _, w, h, density = cell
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


def build(sheet_name):
    global rng
    size, sprites, grow, snowy = SHEETS[sheet_name]
    w, h = (round(v * SCALE) for v in size)
    sheets = {kind: np.zeros((h, w, 4), dtype=np.float32) for kind in ("color", "shape")}
    for name, cell in sprites.items():
        for kind, sheet in sheets.items():
            # Grown again for every pass, from the same seeds.
            bpy.ops.wm.read_factory_settings(use_empty=True)
            random.seed(name)
            rng = np.random.default_rng(len(name))
            grow(name, materials(kind, name not in UNCROWNED, snowy), snowy)
            sprite = render(name, kind, cell)
            left, bottom = round(cell[0] * SCALE), max(h - round(cell[1] * SCALE) - sprite.shape[0], 0)
            sheet[bottom:bottom + sprite.shape[0], left:left + sprite.shape[1]] = sprite
        print(f"{sheet_name} {name}: {sheets['color'][:, :, 3].mean():.3f}")
    colour, shape = sheets["color"], sheets["shape"]
    alpha = np.clip(colour[:, :, 3], 0, 1)
    rgb = spread(colour[:, :, :3], alpha)
    small = halve(spread(shape[:, :, :3], np.clip(shape[:, :, 3], 0, 1)))
    save(OUT / f"trees-{sheet_name}-color.webp", rgb, alpha, 84)
    save(OUT / f"trees-{sheet_name}-shape.webp", small, None, 84)
    (OUT / f"trees-{sheet_name}.json").write_text(json.dumps({
        "size": size, "roots": ROOTS, "sprites": {name: cell[:4] for name, cell in sprites.items()},
    }) + "\n", encoding="utf-8", newline="\n")
    if PREVIEW:
        big = small.repeat(2, 0).repeat(2, 1)[:h, :w]
        if not snowy:
            rgb = np.where(big[..., 2:] > 0.17, rgb * np.array([0.40, 0.62, 0.16]) * (0.6 + 0.8 * big[..., 2:]), rgb)
        light = 0.45 + 0.35 * (big[..., 1:2] * 2 - 1) - 0.35 * (big[..., :1] * 2 - 1) + 0.15
        sky = np.array([0.30, 0.45, 0.72])
        save(OUT / f"trees-{sheet_name}-preview.png", rgb * light * alpha[..., None] * 1.9 + sky * (1 - alpha[..., None]))


if __name__ == "__main__":
    WORK.mkdir(parents=True, exist_ok=True)
    for name in [a for a in ARGS if not a.startswith("--")] or SHEETS:
        build(name)
