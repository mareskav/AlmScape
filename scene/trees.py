"""Models the trees that stand in front of the views and renders them as sprites.

    blender --background --factory-startup --python scene/trees.py -- [--preview] [sheet ...]

The conifers, the rocks, the bark and the soil are scans from Poly Haven (cc0.py says which and where they go);
the rest is grown here by rules. The sheets are in SHEETS: for the valleys and for the views near or above the tree
line, each snowed in and green, and for the tropics. Seasons and views share them (web/trees.js says what stands where):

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
import cc0  # noqa: E402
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
# The hearts of the crowns of palms are in the middle of the sprites, as high as HUBS in web/trees.js says.
TROPIC = {
    "palm": (0, 0, 1080, 1400, 129),
    "palm-young": (1080, 0, 964, 760, 165),
    "scrub": (1080, 764, 964, 440, 260),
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

    def tube(self, points, radii, sides=6, beside=None):
        """A pipe along points; the ends stay open. beside: a way that none of it goes, so that it does not twist."""
        points = np.asarray(points, dtype=float)
        along = unit(np.gradient(points, axis=0))
        side = unit(np.cross(along, beside if beside is not None else np.where(np.abs(along[:, 2:]) > 0.9, [[1.0, 0, 0]], [UP])))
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


# --- Larch -------------------------------------------------------------------------------------------------

def larch_bough(length):
    """A bare branch along x with loose hanging twigs. Returns bark and the snow lying on it."""
    bark = Soup()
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
        at = np.linspace(0.1, 1, max(int(long / 0.03), 2)) * (len(twig) - 1.001)
        i = at.astype(int)
        points = twig[i] + (twig[i + 1] - twig[i]) * (at - i)[:, None]
        lumps = value_noise(points[:, 0] + 7, points[:, 1] + 30, 0.12, 5)
        r = (0.030 if twig is axis else 0.019) * (0.4 + 1.2 * lumps)
        laden.append(np.column_stack([points, r])[r > 0.017])
    return bark, blanket(np.vstack(laden), 0.009)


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


def boughs(paint):
    """A stock of branches of several lengths, each planted many times."""
    stock = []
    for length in (0.35, 0.6, 1.0, 1.5, 2.1, 2.8):
        for variant in range(4):
            bark, snow = larch_bough(length)
            stock.append((length, [part.mesh(f"bough{length}-{variant}-{kind}", paint[kind])
                                   for part, kind in ((bark, "bark"), (snow, "snow")) if part.count]))
    return stock


def larch(height, radius, paint):
    """In winter: irregular whorls of boughs up a trunk, rising at the top and hanging further down."""
    stock = boughs(paint)
    trunk, snow = Soup(), Soup()
    s = np.linspace(0, 1, 30)
    bend = np.stack([0.05 * np.sin(s * 4), 0.04 * np.sin(s * 5 + 1), s * height], axis=1)
    trunk.tube(bend, 0.012 * height * (1 - s) ** 0.9 + 0.008, 10)
    show(trunk.mesh("trunk", paint["bark"]))
    snow.tube(bend[27:] + [0.012, 0, 0.02], [0.045, 0.05, 0.022], 8)
    show(snow.mesh("cap", paint["snow"]))

    z = height * 0.12
    turn = 0.0
    while z < height * 0.985:
        t = z / height
        reach = radius * (1 - t) ** 0.82 * min(1, 0.72 + t * 2.5) + 0.007 * height
        count = 4 if t > 0.85 else 5
        # Every whorl is a little different, which gives the outline its steps.
        tier = random.uniform(0.60, 1.14)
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
        z += 0.108 + 0.228 * reach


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


# --- Scanned models ----------------------------------------------------------------------------------------

def scanned(paint, asset, copies, height, leaf, snowy, wide=1.0, cut=0.0, point=0.0, thick=0.044):
    """A tree from copies (name, turn in degrees, size) of scanned ones that stand in each other, which makes them
    denser. cut: how much of the bare foot is below the ground; point: how much the top is narrowed to a tip;
    thick: the radius of the snow."""
    held = []
    for (name, turn, size), obj in zip(copies, cc0.load(asset, [f"{name}_LOD0" for name, _, _ in copies])):
        mesh = obj.data
        p = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
        mesh.vertices.foreach_get("co", p)
        p = p.reshape(-1, 3)
        top = p[:, 2].max()
        scale = height * size / (top * (1 - cut))
        z = (p[:, 2] - cut * top) * scale
        across = scale * wide * (1 - point * np.clip((z / height - 0.5) / 0.5, 0, 1) ** 1.3)
        c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
        p = np.stack([(p[:, 0] * c - p[:, 1] * s) * across, (p[:, 0] * s + p[:, 1] * c) * across, z], axis=1)
        mesh.vertices.foreach_set("co", p.astype(np.float32).ravel())
        mesh.update()
        needles = None
        for i, old in enumerate(mesh.materials):
            if not old:
                continue
            look = cc0.picture(old)
            if "twig" in old.name:
                needles = i, look.alpha
            mesh.materials[i] = paint.skin(leaf if "twig" in old.name else "bark", look)
        show(mesh)
        if snowy:
            held.append(sprinkle(mesh, *needles))
    if snowy:
        clumps(paint, np.vstack(held), thick)


def sprinkle(mesh, slot, alpha, density=900):
    """Random points on the needles of the twig cards, by the solid part of their picture; density: per m2."""
    def read(of, name, kind, width):
        v = np.empty(len(of) * width, dtype=kind)
        of.foreach_get(name, v)
        return v.reshape(-1, width) if width > 1 else v

    mesh.calc_loop_triangles()
    wanted = read(mesh.loop_triangles, "material_index", np.int32, 1) == slot
    corners = read(mesh.loop_triangles, "loops", np.int32, 3)[wanted]
    at = read(mesh.vertices, "co", np.float32, 3)[read(mesh.loop_triangles, "vertices", np.int32, 3)[wanted]]
    area = np.linalg.norm(np.cross(at[:, 1] - at[:, 0], at[:, 2] - at[:, 0]), axis=1) / 2
    rng = np.random.default_rng(77)
    pick = np.repeat(np.arange(len(at)), rng.poisson(area * density))
    u, v = rng.random((2, len(pick)))
    outside = u + v > 1
    u[outside], v[outside] = 1 - u[outside], 1 - v[outside]
    share = np.stack([1 - u - v, u, v], axis=1)[:, :, None]
    uv = read(mesh.attributes["UVMap"].data, "vector", np.float32, 3)[:, :2]
    uv = (uv[corners[pick]] * share).sum(1)
    solid = np.empty(alpha.size[0] * alpha.size[1] * 4, dtype=np.float32)
    alpha.pixels.foreach_get(solid)
    solid = solid.reshape(alpha.size[1], alpha.size[0], 4)[:, :, 0]
    texel = (np.mod(uv, 1) * alpha.size[:]).astype(int)
    return (at[pick] * share).sum(1)[solid[texel[:, 1], texel[:, 0]] > 0.35]


def clumps(paint, points, thick, cell=0.03, clear=0.35):
    """Snow on the points that nothing covers closely from above, in rounded clumps."""
    column = np.floor(points[:, :2] / cell).astype(np.int64) + 5000
    column = column[:, 0] * 10000 + column[:, 1]
    order = np.lexsort((points[:, 2], column))
    points, column = points[order], column[order]
    covered = np.append((column[1:] == column[:-1]) & (np.diff(points[:, 2]) < clear), False)
    points = points[~covered & (points[:, 2] > -0.3)]
    x, y, z = points.T
    # In lumps, with gaps where it slid off.
    lumps = value_noise(x + 20 + z * 0.7, y + 20 + z * 1.3, 0.34, 51) * 0.55 + value_noise(x + 40 + z, y + 40 - z * 0.5, 0.8, 52) * 0.45
    r = thick * 0.78 * np.clip((lumps - 0.24) / 0.28, 0, 1.3)
    keep = r > 0.015
    points, r = points[keep] + UP * r[keep][:, None] * 0.55, r[keep]
    mesh = bpy.data.meshes.new("clumps")
    mesh.vertices.add(len(points))
    mesh.vertices.foreach_set("co", points.astype(np.float32).ravel())
    mesh.attributes.new("size", "FLOAT", "POINT").data.foreach_set("value", r.astype(np.float32))
    show(mesh)
    # One skin around all of them.
    group = bpy.data.node_groups.new("skin", "GeometryNodeTree")
    for way in ("INPUT", "OUTPUT"):
        group.interface.new_socket("Geometry", in_out=way, socket_type="NodeSocketGeometry")

    def node(kind, before=None, **values):
        made = group.nodes.new(kind)
        for name, value in values.items():
            made.inputs[name.replace("_", " ")].default_value = value
        if before:
            group.links.new(before.outputs[0], made.inputs[0])
        return made

    size = group.nodes.new("GeometryNodeInputNamedAttribute")
    size.data_type = "FLOAT"
    size.inputs["Name"].default_value = "size"
    dots = node("GeometryNodeMeshToPoints", node("NodeGroupInput"))
    group.links.new(size.outputs["Attribute"], dots.inputs["Radius"])
    volume = node("GeometryNodePointsToVolume", dots, Resolution_Mode="Size", Voxel_Size=0.013)
    group.links.new(size.outputs["Attribute"], volume.inputs["Radius"])
    skin = node("GeometryNodeVolumeToMesh", volume, Threshold=0.1)
    # Melted together: without this they are heaps of balls.
    blur = group.nodes.new("GeometryNodeBlurAttribute")
    blur.data_type = "FLOAT_VECTOR"
    blur.inputs["Iterations"].default_value = 22
    group.links.new(group.nodes.new("GeometryNodeInputPosition").outputs[0], next(i for i in blur.inputs if i.type == "VECTOR"))
    melted = node("GeometryNodeSetPosition", skin)
    group.links.new(next(o for o in blur.outputs if o.type == "VECTOR"), melted.inputs["Position"])
    smooth = node("GeometryNodeSetShadeSmooth", melted)
    node("NodeGroupOutput", node("GeometryNodeSetMaterial", smooth, Material=paint["snow"]))
    bpy.data.objects[mesh.name].modifiers.new("skin", "NODES").node_group = group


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


def frond(green, wood, straw, start, way, length, droop, dead=False):
    """A leaf of a coconut palm: a rib that arches over, and leaflets hanging from both sides of it like a comb."""
    steps = 26
    side = unit(np.cross(way, UP) + 1e-6)
    points = [start]
    for k in range(steps):
        way = unit(way + (-UP * droop * (0.35 + 1.9 * (k / steps) ** 1.2) + side * rng.normal(0, 0.25)) / steps)
        points.append(points[-1] + way * length / steps)
    points = np.array(points)
    u = np.linspace(0, 1, steps + 1)
    (straw if dead else wood).tube(points, 0.030 * (1.04 - u) + 0.004, 5)
    along = unit(np.gradient(points, axis=0))
    twist = rng.normal(0, 0.35)      # the whole leaf turns on its rib
    count = int(length * 30)
    for hand in (-1, 1):
        at = np.sort(rng.uniform(0.13, 1.0, count))
        point = np.stack([np.interp(at, u, points[:, i]) for i in range(3)], axis=1)
        rib = unit(np.stack([np.interp(at, u, along[:, i]) for i in range(3)], axis=1))
        across = unit(np.cross(rib, UP + side * twist)) * hand
        above = np.cross(across, rib) * hand
        long = length * 0.235 * np.sin(np.pi * np.clip(0.10 + 0.86 * at, 0, 1)) ** 0.55 * rng.uniform(0.82, 1.12, count)
        out = unit(across * (1.0 - 0.45 * at)[:, None] + rib * (0.45 + 0.75 * at)[:, None] + above * rng.normal(0.16, 0.12, (count, 1)))
        # They hang the more, the farther from the rib; some are broken.
        hang = (rng.uniform(0.25, 0.75, count) + (0.9 if dead else 0.0) + (rng.random(count) < 0.06) * 0.9)[:, None]
        middle = point + (out - UP * 0.25 * hang) * long[:, None] * 0.5
        tip = middle + unit(out - UP * 1.25 * hang) * long[:, None] * 0.5
        flat = unit(np.cross(out, np.cross(out, UP) + rng.normal(0, 0.35, (count, 3)))) * 0.5 + rib * 0.7
        wide = flat * 0.021
        corners = np.stack([point - wide * 0.6, point + wide * 0.6, middle + wide, middle - wide, tip], axis=1)
        base = np.arange(count)[:, None] * 5
        soup = straw if dead else green
        soup.add(corners, (base + [0, 1, 2, 3]).tolist())
        soup.faces += (base + [3, 2, 4] + soup.count - count * 5).tolist()


def palm(name, paint, tall, foot, leaves_, length):
    """A coconut palm whose crown is over the middle, its trunk leaning in from foot."""
    green, wood, straw = Soup(), Soup(), Soup()
    u = np.linspace(0, 1, 150)
    # It leans out low down and then turns up to the light.
    trunk = np.stack([foot * (1 - u) ** 1.7, 0.25 * np.sin(u * 2.5), tall * u ** (0.92 if foot else 1.0)], axis=1)
    # A swollen foot, and a ring where each leaf has been.
    radius = 0.108 * (1 - 0.30 * u) + 0.11 * np.exp(-u * tall / 0.35) + 0.006 * (np.arange(150) % 3 == 0)
    wood.tube(trunk, radius, 14, beside=[0.0, 1.0, 0.0])
    heart = trunk[-1]
    for k in range(leaves_):
        # The youngest stand upright, the oldest hang down along the trunk.
        age = (k + 0.5) / leaves_
        turn = k * 2.39996 + rng.normal(0, 0.15)
        rise = math.radians(82 - 98 * age ** 1.05 + rng.normal(0, 5))
        way = np.array([math.cos(turn) * math.cos(rise), math.sin(turn) * math.cos(rise), math.sin(rise)])
        frond(green, wood, straw, heart + way * 0.10, way, length * (0.80 + 0.28 * math.sin(math.pi * min(age + 0.2, 1))) * rng.uniform(0.92, 1.06),
              0.9 + 0.9 * age, dead=name == "palm" and k >= leaves_ - 2)
    if name == "palm":
        for k in range(11):
            turn, down = k * 2.4, rng.uniform(0.18, 0.55)
            centre = heart + [math.cos(turn) * 0.27, math.sin(turn) * 0.27, -down]
            v = np.linspace(0, math.pi, 9)
            wood.tube(centre + np.stack([0 * v, 0 * v, 0.15 * np.cos(v)], axis=1), 0.115 * np.sin(v) + 0.002, 10)
    show(wood.mesh("wood", paint["trunk"]))
    show(green.mesh("leaves", paint["leaf"], False))
    show(straw.mesh("straw", paint["straw"], False))


def scrub(paint):
    """Beach cabbage and its kind: a low thicket with large leaves in rosettes."""
    bark, green = Soup(), Soup()
    for k in range(420):
        x, y = rng.uniform(-1.75, 1.75), rng.uniform(-0.8, 0.8)
        top = (1.32 * max(1 - (abs(x) / 1.85) ** 2.6, 0.05) ** 0.7 * (1 - 0.35 * abs(y))
               * (0.72 + 0.36 * float(value_noise(np.array([[x * 1.0]]), np.array([[y + 5.0]]), 0.6, 4)[0, 0]) + rng.uniform(-0.22, 0.16)))
        u = np.linspace(0, 1, 6)
        path = np.stack([x + (u - 1) * 0.25 * x, np.full(6, y), top * u], axis=1)
        path[1:] += rng.normal(0, 0.02, (5, 3))
        bark.tube(path, 0.011 * (1.2 - u), 4)
        # Down to the sand on the side one sees.
        for level, count in ((-1, 13), (-2, 9), *(((-3, 8), (-4, 8), (-5, 6)) if y < 0.1 else ())):
            turn = np.arange(count) * 2.4 + rng.uniform(0, 6)
            rise = np.linspace(1.15, 0.05, count) + rng.normal(0, 0.12, count)
            out = np.stack([np.cos(turn) * np.cos(rise), np.sin(turn) * np.cos(rise), np.sin(rise)], axis=1)
            size = rng.uniform(0.10, 0.17, (count, 1))
            side = unit(np.cross(out, UP)) * size * 0.24
            root = path[level] + out * 0.02
            corners = np.stack([root, root + out * size * 0.6 + side, root + out * size - UP * 0.015, root + out * size * 0.6 - side], axis=1)
            green.add(corners, np.arange(count * 4).reshape(-1, 4))
    show(bark.mesh("twigs", paint["trunk"]))
    show(green.mesh("leaves", paint["leaf"], False))


def tropic(name, paint, snowy):
    if name == "scrub":
        return scrub(paint)
    palm(name, paint, *((6.4, -2.7, 31, 3.55) if name == "palm" else (1.55, 0.0, 21, 2.75)))


ROCKS = [("rock_moss_set_01", f"rock0{k}") for k in range(1, 7)] + [("boulder_01", "LOD0")]


def quarry(paint, snowy):
    """The scanned rocks, each in a box from -1 to 1 with its real proportions beside it, and the snow on them."""
    if "quarry" in paint:
        return paint["quarry"]
    stock = paint["quarry"] = []
    for asset, name in ROCKS:
        mesh = cc0.load(asset, [name])[0].data
        p = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
        mesh.vertices.foreach_get("co", p)
        p = p.reshape(-1, 3)
        half = (p.max(0) - p.min(0)) / 2
        p = (p - p.min(0)) / half - 1
        way = np.empty(p.size, dtype=np.float32)
        mesh.vertices.foreach_get("normal", way)
        mesh.vertices.foreach_set("co", p.ravel())
        mesh.update()
        mesh.materials[0] = paint.skin("rock", cc0.picture(mesh.materials[0]))
        parts = [mesh]
        if snowy:
            # It stays where the face is level enough, thickest in the middle.
            edges = np.empty(len(mesh.edges) * 2, dtype=np.int32)
            mesh.edges.foreach_get("vertices", edges)
            one, other = edges.reshape(-1, 2).T
            ends = np.bincount(edges, minlength=len(p))
            lies = np.clip((way.reshape(-1, 3)[:, 2] - 0.55) / 0.3, 0, 1) * np.clip(p[:, 2] * 3, 0, 1)
            for _ in range(25):
                lies = (lies + np.bincount(one, lies[other], len(p)) + np.bincount(other, lies[one], len(p))) / (1 + ends)
            mesh.calc_loop_triangles()
            faces = np.empty(len(mesh.loop_triangles) * 3, dtype=np.int32)
            mesh.loop_triangles.foreach_get("vertices", faces)
            faces = faces.reshape(-1, 3)
            cap = Soup()
            cap.add(p + UP * ((lies - 0.2) * 0.17)[:, None], faces[(lies[faces] > 0.15).all(1)])
            parts.append(cap.mesh("cap", paint["snow"]))
        stock.append((half, parts))
    return stock


def rock(paint, middle, size, snowy, which=None, stretch=1.0):
    """A scanned rock of about that half size around the middle; which: by its place in ROCKS. stretch: how much
    taller it gets than it is in nature."""
    stock = quarry(paint, snowy)
    half, parts = stock[random.randrange(len(stock)) if which is None else which]
    wide = (size[0] + size[1]) / (half[0] + half[1])
    tall = half[2] * wide * min(max(size[2] / (half[2] * wide), 0.8), 1.5) * stretch
    high = size[2] * stretch
    # Its foot has to be in the ground.
    z = min(middle[2] + high - tall, middle[2] - 0.6 * high + tall)
    matrix = (Matrix.Translation((middle[0], middle[1], z)) @ Matrix.Rotation(random.uniform(0, 6.28), 4, "Z")
              @ Matrix.Diagonal((half[0] * wide, half[1] * wide, tall, 1)))
    for mesh in parts:
        show(mesh, matrix)


def boulders(paint, snowy):
    for which, (x, y, a, b, c) in enumerate(((-1.05, 0.3, 0.72, 0.6, 0.62), (0.35, 0.5, 0.70, 0.6, 0.85), (1.35, 0.1, 0.55, 0.5, 0.48),
                          (-0.15, -0.5, 0.42, 0.4, 0.33), (1.95, -0.2, 0.26, 0.26, 0.2), (-1.95, -0.2, 0.30, 0.28, 0.22))):
        rock(paint, (x, y, c * 0.30), (a, b, c), snowy, which)


# --- The ground they stand on ------------------------------------------------------------------------------

def rise():
    """The rise that hides the feet of the trees, higher at the sides: x, y, z and the faces between them."""
    x, y = np.meshgrid(np.arange(-13.4, 13.4, 0.04), np.arange(-3, 9, 0.05))
    side = np.abs(x / 12.8)
    high = 1.0 + 1.75 * np.clip((side - 0.22) / 0.78, 0, 1) ** 1.5 + 0.28 * np.where(x < 0, 1, 0) * side
    crest = 1 - ((y - 4.0) / 6.5) ** 2
    drifts = value_noise(x * 0.6 + y * 0.5, y * 1.5 + 40, 1.6, 21) - 0.5
    ripples = value_noise(x + y * 0.6 + 60, y * 2.6 + 60, 0.45, 22) - 0.5
    # Humps along the edge. Seen from the side, the edge is the highest along y, so noise in x alone shows there.
    humps = value_noise(x + 90, 0 * y + 5.5, 1.1, 23) - 0.5
    lumps = value_noise(x + 30, y * 1.4 + 90, 0.35, 24) - 0.5
    z = high * crest + 0.38 * drifts + 0.05 * ripples + 0.42 * humps * crest + 0.13 * lumps - 0.55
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
        rocks(paint, z, 18, True)
    else:
        rocks(paint, z, 7, True)
    # Tufts of dead grass, small in the middle, where the view goes far.
    for _ in range(70):
        cx = random.uniform(-12.6, 12.6)
        side = 0.35 + 0.65 * abs(cx) / 12.6
        cy, size = random.uniform(0.2, 4.2), random.uniform(0.3, 1.4) * side
        for _ in range(random.randint(4, 26)):
            px, py = cx + random.gauss(0, 0.13), cy + random.gauss(0, 0.13)
            foot = height_at(z, np.float64(px), np.float64(py))
            tall, lean = size * random.uniform(0.15, 0.6), random.gauss(0, 0.38)
            u = np.linspace(0, 1, 6)
            straw.tube(np.stack([px + lean * u ** 2 * tall * 2, np.full(6, py), foot - 0.03 + tall * (u - 0.45 * abs(lean) * u ** 3)], axis=1),
                       0.008 * (1.2 - u), 3)
    # Dry stalks with their seed heads, and bare twigs of low shrubs.
    for _ in range(34):
        cx = random.choice((-1, 1)) * random.uniform(2.0, 12.6)
        cy, shrubby = random.uniform(0.6, 4.2), random.random() < 0.35
        for _ in range(random.randint(3, 9)):
            px, py = cx + random.gauss(0, 0.1), cy + random.gauss(0, 0.1)
            foot = height_at(z, np.float64(px), np.float64(py))
            tall = random.uniform(0.3, 0.75) * (0.4 + 0.6 * abs(cx) / 12.6)
            u, lean = np.linspace(0, 1, 5), random.gauss(0, 0.5 if shrubby else 0.14)
            line = np.stack([px + lean * u * tall, np.full(5, py), foot - 0.03 + tall * u], axis=1)
            straw.tube(line, 0.011 * (1.3 - u), 3)
            for k in (2, 3, 4):
                if shrubby:
                    way = np.array([random.gauss(0, 0.5), 0, random.uniform(0.2, 0.8)]) * tall * 0.35
                    straw.tube(np.stack([line[k], line[k] + way]), [0.006, 0.003], 3)
            if not shrubby:
                straw.tube(np.stack([line[-1], line[-1] + [lean * 0.04, 0, 0.09]]), [0.022, 0.008], 4)
    show(straw.mesh("straw", paint["straw"]))


def rocks(paint, z, count, snowy):
    """Loose ones. The ground is as wide as the screen but low, which would press them flat like planks."""
    for _ in range(count):
        x, y = random.uniform(-12.6, 12.6), random.uniform(0.2, 4.4)
        size = random.uniform(0.14, 0.5) * (0.5 + 0.5 * abs(x) / 12.6)
        rock(paint, (x, y, height_at(z, np.float64(x), np.float64(y)) + size * 0.1), (size * 1.1, size, size * random.uniform(0.6, 0.9)), snowy, stretch=2.3)


def meadow(paint, stony):
    """Grass with flowers; high up it is short, with rocks and mats of dwarf shrubs."""
    x, y, z, faces = rise()
    soil, grass, flowers, mats = Soup(), Soup(), Soup(), Soup()
    soil.add(np.stack([x, y, z], axis=-1), faces)
    show(soil.mesh("soil", paint.skin("soil", cc0.texture("aerial_grass_rock", (0.45, 0.45, 0.45)))))
    n = 260000
    px, py = rng.uniform(-13.2, 13.2, n), rng.uniform(-2.5, 5.5, n)
    lush = value_noise(px + 30, py * 1.5 + 30, 0.9, 41) * 0.6 + value_noise(px + 50, py * 1.5 + 50, 0.22, 42) * 0.4
    if stony:
        keep = lush > 0.36     # leaves bare spots
        px, py, lush = px[keep], py[keep], lush[keep]
    patch = value_noise(px + 110, py * 1.5 + 110, 1.7, 45)
    foot = np.column_stack([px, py, height_at(z, px, py) - 0.02])
    tall = (0.09 + 0.20 * lush if stony else 0.14 + 0.42 * lush ** 1.5) * rng.uniform(0.5, 1.25, len(px))
    tall = tall * (0.45 + 1.15 * patch)     # grazed here, left to grow there
    lean = np.column_stack([rng.normal(0, 0.35, (len(px), 2)), np.ones(len(px))])
    tip = foot + lean * tall[:, None]
    wide = np.column_stack([np.full(len(px), 0.009), rng.normal(0, 0.006, len(px)), np.zeros(len(px))])
    grass.add(np.stack([foot - wide, foot + wide, tip], axis=1), np.arange(len(px) * 3).reshape(-1, 3))
    # Stalks that stand above the rest.
    high = np.flatnonzero((value_noise(px + 20, py * 1.5 + 70, 0.7, 44) > 0.5) & (rng.random(len(px)) < 0.03))
    stalk = foot[high] + lean[high] * [0.5, 0.5, 1] * (tall[high] * rng.uniform(1.2, 1.9, len(high)))[:, None]
    thin = wide[high] * 0.45
    grass.add(np.stack([foot[high] - thin, foot[high] + thin, stalk + thin * 0.6, stalk - thin * 0.6], axis=1), np.arange(len(high) * 4).reshape(-1, 4))
    ears = Soup()
    along = UP * 0.05 + lean[high] * [0.03, 0.03, 0]
    ears.add(np.stack([stalk - along * 0.6, stalk + thin * 3, stalk + along, stalk - thin * 3], axis=1), np.arange(len(high) * 4).reshape(-1, 4))
    # Tussocks: fans of long blades that arch over.
    for _ in range(70 if stony else 110):
        cx = random.uniform(-12.8, 12.8)
        cy, size = random.uniform(-0.2, 4.3), random.uniform(0.2, 0.75) * (0.45 + 0.55 * abs(cx) / 12.8)
        for _ in range(random.randint(30, 70)):
            px_, py_ = cx + random.gauss(0, 0.07), cy + random.gauss(0, 0.07)
            foot_ = height_at(z, np.float64(px_), np.float64(py_))
            long, lean_ = size * random.uniform(0.5, 1.25), random.gauss(0, 0.55)
            u = np.linspace(0, 1, 5)
            line = np.stack([px_ + lean_ * u ** 2 * long, np.full(5, py_), foot_ - 0.02 + long * (u - 0.4 * abs(lean_) * u ** 3)], axis=1)
            side = np.outer(0.011 * (1 - 0.85 * u), [1.0, 0.0, 0.0])
            grass.add(np.concatenate([line - side, line + side]), [(i, i + 5, i + 6, i + 1) for i in range(4)])
    # Docks, plantains and their kind: rosettes of broad leaves.
    broad = Soup()
    for _ in range(45 if stony else 90):
        cx, cy = random.uniform(-12.8, 12.8), random.uniform(-0.2, 4.2)
        count = random.randint(8, 30)
        mx, my = cx + rng.normal(0, 0.13, count), cy + rng.normal(0, 0.1, count)
        leaves(broad, np.column_stack([mx, my, height_at(z, mx, my) + rng.uniform(0.03, 0.24, count)]), random.uniform(0.08, 0.16), 0.02)
    show(broad.mesh("broad", paint["leaf"], False))
    # Tall flowers with flat heads, mostly towards the sides.
    stems, heads = Soup(), Soup()
    for _ in range(10 if stony else 26):
        cx = random.choice((-1, 1)) * random.uniform(3.0, 12.6)
        cy = random.uniform(0.4, 4.0)
        for _ in range(random.randint(1, 4)):
            px_, py_ = cx + random.gauss(0, 0.2), cy + random.gauss(0, 0.1)
            foot_ = height_at(z, np.float64(px_), np.float64(py_))
            long = random.uniform(0.4, 0.85) * (0.4 + 0.6 * abs(cx) / 12.6)
            top = np.array([px_ + random.gauss(0, 0.08), py_, foot_ + long])
            stems.tube(np.stack([[px_, py_, foot_], top]), [0.009, 0.005], 3)
            count = 60
            spot = top + np.column_stack([rng.normal(0, 0.05, count), rng.normal(0, 0.05, count), rng.normal(0.02, 0.012, count)])
            leaves(heads, spot, 0.022, 0.004)
    show(stems.mesh("stems", paint["grass"], False))
    show(heads.mesh("heads", paint["flower"], False))
    show(ears.mesh("ears", paint["straw"], False))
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
        rocks(paint, z, 45, False)
    else:
        rocks(paint, z, 9, False)


# --- Sheets ------------------------------------------------------------------------------------------------

# Model, copies, height and form.
FIRS = {
    "spruce": ("fir_tree_01", [("a", 0, 1.0), ("b", 70, 0.80)], 14.3, {"wide": 0.92, "cut": 0.30, "point": 0.62}),
    "spruce-slim": ("fir_tree_01", [("a", 160, 1.0)], 14.3, {"wide": 0.70, "cut": 0.30, "point": 0.62}),
    "young": ("fir_sapling_medium", [("a", 0, 1.0), ("c", 110, 0.82)], 4.35, {"cut": 0.08, "wide": 0.95, "point": 0.3}),
    "sapling": ("fir_sapling_medium", [("b", 40, 1.0), ("c", 190, 0.8)], 3.55, {"cut": 0.10, "wide": 0.9, "point": 0.3}),
}


def valley(name, paint, snowy):
    if name == "ground":
        return snowbank(paint, False) if snowy else meadow(paint, False)
    if name == "broadleaf":
        return broadleaf(9.4, paint, 11, snowy)
    asset, copies, height, shape = FIRS[name]
    scanned(paint, asset, copies, height, "needle", snowy, **shape)


def alpine(name, paint, snowy):
    if name == "ground":
        return snowbank(paint, True) if snowy else meadow(paint, True)
    if name == "larch":
        if not snowy:
            return scanned(paint, "fir_sapling_medium", [("b", 200, 1.0), ("c", 20, 0.8)], 8.1, "leaf", False, wide=0.85, cut=0.05, point=0.3)
        return larch(8.1, 1.95, paint)
    if name == "stone-pine":
        return scanned(paint, "pine_sapling_medium", [("a", 0, 1.0), ("b", 130, 0.78)], 6.9, "pine", snowy, wide=1.25, cut=0.06, thick=0.034)
    if name == "boulder":
        return rock(paint, (0, 0, 0.42), (1.0, 0.85, 0.95), snowy)
    {"dwarf-pine": dwarf_pine, "shrub": shrub, "boulders": boulders}[name](paint, snowy)


# Name: size, sprites, what grows them, whether there is snow.
SHEETS = {
    "winter": ((2048, 1888), VALLEY, valley, True),
    "green": ((2048, 1888), VALLEY, valley, False),
    "alpine-winter": ((2048, 1298), ALPINE, alpine, True),
    "alpine-green": ((2048, 1298), ALPINE, alpine, False),
    "tropic-green": ((2048, 1400), TROPIC, tropic, False),
}
UNCROWNED = ("ground", "boulder", "boulders")

# What the parts look like: two colours to vary between, how much the normal of the part itself counts against
# the one of the whole crown, and how the snow dusts it.
PARTS = {
    "bark": ((0.12, 0.098, 0.080), (0.20, 0.170, 0.145), 0.75, 0.25),
    "trunk": ((0.20, 0.172, 0.14), (0.40, 0.355, 0.30), 0.9, 0.0),
    "needle": ((0.080, 0.090, 0.055), (0.175, 0.190, 0.115), 0.30, 0.22),
    "snow": ((0.95, 0.96, 0.96), (0.99, 0.99, 0.98), 0.80, 0.0),
    "straw": ((0.42, 0.32, 0.18), (0.58, 0.46, 0.27), 0.5, 0.0),
    "pine": ((0.080, 0.115, 0.068), (0.190, 0.240, 0.135), 0.35, 0.15),
    "rock": ((0.20, 0.20, 0.205), (0.42, 0.41, 0.40), 1.0, 0.25),
    "soil": ((0.10, 0.085, 0.05), (0.17, 0.15, 0.09), 1.0, 0.0),
    "leaf": ((0.34,) * 3, (0.62,) * 3, 0.45, 0.0),
    "grass": ((0.34,) * 3, (0.62,) * 3, 0.20, 0.0),
    "flower": ((0.6,) * 3, (0.8,) * 3, 0.20, 0.0),
}
# Grey here; the season gives them their colours. How far the tones go: up to 0.7 they are between the first and
# the second colour of web/trees.js, above that they are its third.
TONE = {"leaf": 1.0, "grass": 0.72, "flower": None}


class Paint(dict):
    """The materials of one of the two passes, made when they are asked for. crown: whether the parts stand
    around a trunk."""

    def __init__(self, *how):
        super().__init__()
        self.how = how

    def __missing__(self, part):
        self[part] = material(part, *self.how)
        return self[part]

    def skin(self, part, picture):
        """Like the part, but with the colours of a picture."""
        key = part, picture.name
        if key not in self:
            self[key] = material(part, *self.how, picture)
        return self[key]


def material(part, kind, crown, snowy, picture=None):
    dark, pale, own, dust = PARTS[part]
    if part == "needle" and snowy:
        # Next to the snow they look darker.
        dark, pale = ([0.6 * c for c in colour] for colour in (dark, pale))
        # Frosted between the lumps, or the boughs look black with cotton wool on them.
        dust = 0.6
    m = Material(f"{part}-{kind}")
    normal, position = m.geometry.outputs["Normal"], m.geometry.outputs["Position"]

    if part == "bark" and not picture:
        picture = cc0.texture("pine_bark", (1.3, 1.3, 0.65))

    def image(which):
        node = m.node("ShaderNodeTexImage", image=which)
        uv = m.node("ShaderNodeAttribute", attribute_name="UVMap").outputs["Vector"]
        if picture.loose:
            node.projection, node.projection_blend, uv = "BOX", 0.3, position
        m.tree.links.new(m.vector("MULTIPLY", uv, picture.repeat), node.inputs["Vector"])
        return node.outputs["Color"]

    if picture and picture.relief and part == "rock":
        relief = m.node("ShaderNodeNormalMap", uv_map="UVMap")
        relief.inputs["Strength"].default_value = 1.4
        m.tree.links.new(image(picture.relief), relief.inputs["Color"])
        normal = relief.outputs["Normal"]
    elif picture and picture.loose:
        relief = m.node("ShaderNodeBump")
        relief.inputs["Distance"].default_value = 0.06
        m.tree.links.new(image(picture.colour), relief.inputs["Height"])
        normal = relief.outputs["Normal"]
    split = m.node("ShaderNodeSeparateXYZ")
    m.tree.links.new(normal, split.inputs[0])
    noise = m.node("ShaderNodeTexNoise", noise_dimensions="3D")
    noise.inputs["Scale"].default_value = 5
    noise.inputs["Detail"].default_value = 4
    m.tree.links.new(position, noise.inputs["Vector"])
    speck = noise.outputs["Fac"]
    each = m.geometry.outputs["Random Per Island"] if part in TONE else m.node("ShaderNodeObjectInfo").outputs["Random"]
    # Snow dust on whatever looks up.
    facing = m.math("MULTIPLY", m.math("ABSOLUTE" if part in ("needle", "pine") else "MAXIMUM", split.outputs[2]), dust if snowy else 0.0)
    white = 1.0 if part == "snow" else m.math("MULTIPLY", facing, m.math("GREATER_THAN", speck, 0.47))
    if kind == "shape":
        blend = m.vector("MULTIPLY", normal, (own,) * 3)
        if crown:
            around = m.vector("NORMALIZE", m.vector("MULTIPLY", position, (1, 1, 0)))
            blend = m.vector("ADD", blend, m.vector("MULTIPLY", around, (0.95 - own,) * 3))
            blend = m.vector("ADD", blend, (0, 0, 0.35 * (1 - own)))
            if part in ("leaf", "needle", "pine"):
                # Every clump of leaves has a lit and a shady side.
                clumps = m.node("ShaderNodeTexNoise", noise_dimensions="3D")
                clumps.inputs["Scale"].default_value = 1.1 if part == "leaf" else 1.8
                m.tree.links.new(position, clumps.inputs["Vector"])
                lean = m.vector("SUBTRACT", clumps.outputs["Color"], (0.5, 0.5, 0.5))
                blend = m.vector("ADD", blend, m.vector("MULTIPLY", lean, (3.2 if part == "leaf" else 2.0,) * 3))
        elif part in TONE:
            blend = m.vector("ADD", blend, (0, 0, 1 - own))
        if not snowy:
            white = 0.0
        if part in TONE:
            tone = 1.0
            if TONE[part]:
                if part == "grass":
                    # Greener and drier patches.
                    patches = m.node("ShaderNodeTexNoise", noise_dimensions="3D")
                    patches.inputs["Scale"].default_value = 0.9
                    m.tree.links.new(position, patches.inputs["Vector"])
                    speck = m.math("ADD", m.math("MULTIPLY", speck, 0.5), m.math("SUBTRACT", m.math("MULTIPLY", patches.outputs["Fac"], 1.6), 0.55))
                lumps = m.math("MULTIPLY", m.math("SUBTRACT", speck, 0.3), 1.2)
                tone = m.math("MULTIPLY", m.math("ADD", lumps, m.math("MULTIPLY", each, 0.55)), TONE[part])
                tone = m.math("MINIMUM", m.math("MAXIMUM", tone, 0.0), 1.0)
            white = m.math("ADD", 0.25, m.math("MULTIPLY", tone, 0.75))
        out = m.node("ShaderNodeSeparateXYZ")
        m.tree.links.new(m.vector("NORMALIZE", blend), out.inputs[0])
        m.emit(m.math("ADD", m.math("MULTIPLY", out.outputs[0], 0.5), 0.5),
               m.math("ADD", m.math("MULTIPLY", out.outputs[2], 0.5), 0.5), white)
    else:
        if picture:
            # As bright and tinted as the part should be; the picture brings the detail.
            wanted = (np.array(dark) + pale) / 2
            tint = m.vector("MULTIPLY", image(picture.colour), tuple(wanted / picture.mean()))
            keep = {"rock": 0.25, "leaf": 0.0}.get(part, 1.0)
            if keep < 1:
                # The scans are brown and mossy, the rock here is grey; leaves get their colours later.
                grey = m.node("ShaderNodeRGBToBW")
                m.tree.links.new(tint, grey.inputs[0])
                tint = m.vector("ADD", m.vector("MULTIPLY", tint, (keep,) * 3), m.vector("MULTIPLY", grey.outputs[0], (1 - keep,) * 3))
            tint = m.vector("MULTIPLY", tint, m.vector("ADD", m.vector("MULTIPLY", noise.outputs["Fac"], (0.7,) * 3), (0.65,) * 3))
        else:
            mix = m.node("ShaderNodeMix", data_type="RGBA")
            m.feed(mix.inputs["Factor"], m.math("ADD", m.math("MULTIPLY", each, 0.5), m.math("MULTIPLY", speck, 0.5)))
            mix.inputs["A"].default_value, mix.inputs["B"].default_value = (*dark, 1), (*pale, 1)
            tint = next(o for o in mix.outputs if o.type == "RGBA")
        dusted = m.node("ShaderNodeMix", data_type="RGBA")
        m.feed(dusted.inputs["Factor"], 0.0 if part == "snow" else white)
        a, b = (next(i for i in dusted.inputs if i.type == "RGBA" and i.name == name) for name in "AB")
        m.tree.links.new(tint, a)
        b.default_value = (0.88, 0.91, 0.95, 1)
        # The shade between the boughs, near and wide.
        shade = 1.0
        for distance, strength in ((0.25, 0.30), (1.6, 0.45)) if part == "snow" else ((0.25, 0.45), (1.6, 0.65)):
            hidden = m.node("ShaderNodeAmbientOcclusion", samples=4)
            hidden.inputs["Distance"].default_value = distance
            shade = m.math("MULTIPLY", shade, m.math("ADD", 1 - strength, m.math("MULTIPLY", hidden.outputs["AO"], strength)))
        scaled = m.node("ShaderNodeVectorMath", operation="SCALE")
        m.tree.links.new(next(o for o in dusted.outputs if o.type == "RGBA"), scaled.inputs[0])
        m.feed(scaled.inputs["Scale"], shade)
        m.emit(scaled.outputs[0])
    if picture and picture.alpha:
        cut = m.node("ShaderNodeMixShader")
        m.feed(cut.inputs[0], m.math("GREATER_THAN", image(picture.alpha), 0.35))
        m.tree.links.new(m.node("ShaderNodeBsdfTransparent").outputs[0], cut.inputs[1])
        m.tree.links.new(m.emission.outputs[0], cut.inputs[2])
        m.tree.links.new(cut.outputs[0], m.output.inputs["Surface"])
    return m.material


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
    scene.cycles.transparent_max_bounces = 64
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
            grow(name, Paint(kind, name not in UNCROWNED, snowy), snowy)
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
    wanted = [a for a in ARGS if not a.startswith("--")] or list(SHEETS)
    if wanted != ["tropic-green"]:      # that one has no scans in it
        cc0.check()
    for name in wanted:
        build(name)
