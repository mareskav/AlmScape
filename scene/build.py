"""Renders the mountain layers of the wallpaper from Copernicus elevation data.

    blender --background --factory-startup --python scene/build.py -- [--preview] [scene ...]

Needs the Copernicus DEM GLO-30 tiles of the scenes as scene/data/N47_E010.tif and so on.
The output is not a picture but what the wallpaper needs to light one itself:

    <scene>-normal.webp  world normal (x east, y north, z up), of trees shortened by how dark they are
    <scene>.json         its name and the camera
    <scene>-data.webp    R distance (logarithmic), G material, B coverage
    <scene>-shadow.webp  sunlight reaching the point in the morning (R), at noon (G), in the evening (B)

With --preview the same images go to scene/out/ at quarter size, together with a lit preview.
"""
import json
import math
import random
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parent
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PREVIEW = "--preview" in ARGS
OUT = ROOT / "out" if PREVIEW else ROOT.parent / "src" / "AlmScape" / "web"
WIDTH, HEIGHT = (640, 400) if PREVIEW else (2560, 1600)

# Where the camera stands, where it looks (degrees from north, clockwise) and how high above the ground.
SCENES = {
    "eibsee": ("Zugspitze from the Eibsee", 47.4650, 10.9800, 182.0, 45.0),
    "matterhorn": ("Matterhorn from the Riffelsee", 45.9835, 7.7620, 262.0, 45.0),
    "montblanc": ("Mont Blanc from Lac Blanc", 45.9820, 6.8920, 190.0, 280.0),
    "jungfrau": ("Eiger, Mönch and Jungfrau from the Männlichen", 46.6130, 7.9410, 148.0, 350.0),
    "watzmann": ("Watzmann from Ramsau", 47.6220, 12.9000, 165.0, 150.0),
    "oeschinensee": ("Blüemlisalp above the Oeschinensee", 46.4985, 7.6990, 101.0, 320.0),
    "hallstatt": ("Dachstein above the Hallstätter See", 47.6000, 13.6700, 197.0, 350.0),
}
# Horizontal field of view in degrees and the height of the horizon in the picture, 0..1. The camera looks level
# and moves the horizon instead, so that verticals stay vertical. Over a lake deep below it has to be higher.
LENS = (62.0, 0.364)
LENSES = {"oeschinensee": (72.0, 0.35), "hallstatt": (48.0, 0.42)}
# Slopes from so many degrees are bare rock. The woods above the Hallstätter See climb steeper ones.
ROCKY = 36.0
ROCKIER = {"hallstatt": 43.0}
# Lakes seen from high above show more of their own colour, here by day, and mirror less: the fourth number is the
# least share of the mirror image. The Oeschinensee is turquoise from glacier meal.
WATER = {"oeschinensee": (0.04, 0.44, 0.46, 0.15), "hallstatt": (0.03, 0.20, 0.27, 0.2)}
STEP = 25.0          # grid spacing in metres
REACH = 18_000.0     # how far the terrain goes

M_PER_LAT = 111_200.0
FAR = 25_000.0

# Sun azimuth and altitude of the three baked shadow maps.
SUNS = [(105.0, 16.0), (180.0, 42.0), (255.0, 16.0)]

rng = np.random.default_rng(7)


def load_tile(path):
    image = bpy.data.images.load(str(path))
    image.colorspace_settings.name = "Non-Color"
    w, h = image.size
    pixels = np.empty(w * h * image.channels, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    data = pixels.reshape(h, w, image.channels)[::-1, :, 0].copy()   # row 0 = north
    bpy.data.images.remove(image)
    return data


def bilinear(grid, row, col):
    row = np.clip(row, 0, grid.shape[0] - 1.001)
    col = np.clip(col, 0, grid.shape[1] - 1.001)
    r, c = row.astype(int), col.astype(int)
    fr, fc = row - r, col - c
    return ((grid[r, c] * (1 - fc) + grid[r, c + 1] * fc) * (1 - fr)
            + (grid[r + 1, c] * (1 - fc) + grid[r + 1, c + 1] * fc) * fr)


def place(name):
    """Makes a scene current: its camera and the rectangle of ground it can see."""
    global CAMERA_LAT, CAMERA_LON, HEADING, CAMERA_ABOVE_GROUND, M_PER_LON, X_RANGE, Y_RANGE, FOV, HORIZON, ROCK_FROM
    _, CAMERA_LAT, CAMERA_LON, HEADING, CAMERA_ABOVE_GROUND = SCENES[name]
    FOV, HORIZON = LENSES.get(name, LENS)
    ROCK_FROM = ROCKIER.get(name, ROCKY)
    M_PER_LON = M_PER_LAT * math.cos(math.radians(CAMERA_LAT))
    edge = REACH / math.cos(math.radians(FOV / 2))
    points = [(0.0, 0.0)] + [(edge * math.sin(a), edge * math.cos(a))
                             for a in (math.radians(HEADING + d) for d in (-FOV / 2 - 4, 0, FOV / 2 + 4))]
    xs, ys = zip(*points)
    X_RANGE = (math.floor((min(xs) - 1500) / STEP) * STEP, math.ceil((max(xs) + 1500) / STEP) * STEP)
    Y_RANGE = (math.floor((min(ys) - 1500) / STEP) * STEP, math.ceil((max(ys) + 1500) / STEP) * STEP)


def tile_name(lat, lon):
    return f"N{lat:02d}_E{lon:03d}"


def height_grid():
    xs = np.arange(X_RANGE[0], X_RANGE[1] + STEP, STEP)
    ys = np.arange(Y_RANGE[0], Y_RANGE[1] + STEP, STEP)
    x, y = np.meshgrid(xs, ys)
    lat = CAMERA_LAT + y / M_PER_LAT
    lon = CAMERA_LON + x / M_PER_LON

    lats = range(int(lat.min()), int(lat.max()) + 1)
    lons = range(int(lon.min()), int(lon.max()) + 1)
    missing = [tile_name(a, o) for a in lats for o in lons if not (ROOT / "data" / f"{tile_name(a, o)}.tif").exists()]
    if missing:
        raise SystemExit(f"missing elevation tiles in scene/data: {', '.join(missing)}")
    rows = [[load_tile(ROOT / "data" / f"{tile_name(a, o)}.tif") for o in lons] for a in reversed(lats)]
    dem = np.vstack([np.hstack(row) for row in rows])
    per_degree = rows[0][0].shape[0]
    z = bilinear(dem, (lats[-1] + 1 - lat) * per_degree - 0.5, (lon - lons[0]) * per_degree - 0.5)
    return xs, ys, x, y, z.astype(np.float64)


def value_noise(x, y, scale, seed):
    table = np.random.default_rng(seed).random((256, 256))
    u, v = x / scale, y / scale
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    fu, fv = u - i, v - j
    fu, fv = fu * fu * (3 - 2 * fu), fv * fv * (3 - 2 * fv)
    a, b = table[i % 256, j % 256], table[(i + 1) % 256, j % 256]
    c, d = table[i % 256, (j + 1) % 256], table[(i + 1) % 256, (j + 1) % 256]
    return (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv


def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def classify(x, y, z):
    """Rock, forest and water shares of every grid point; the rest is meadow."""
    gy, gx = np.gradient(z, STEP)
    slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    wobble = value_noise(x, y, 180, 1) * 0.65 + value_noise(x, y, 45, 2) * 0.35
    rock = np.maximum(smooth(ROCK_FROM, ROCK_FROM + 10, slope + (wobble - 0.5) * 14), smooth(1950, 2200, z + (wobble - 0.5) * 300))
    treeline = smooth(1850, 1650, z + (wobble - 0.5) * 350)
    clearing = value_noise(x, y, 420, 3) * 0.7 + value_noise(x, y, 110, 4) * 0.3
    valley = smooth(1150, 900, z) * smooth(16, 7, slope)        # flat valley floor: fields
    forest = treeline * (1 - rock) * smooth(0.30, 0.42, clearing) * (1 - valley * smooth(0.62, 0.45, clearing))
    # Lakes are perfectly level in the elevation data. A point is water when its whole
    # neighbourhood is, after which the shore is grown back.
    flat = np.hypot(gx, gy) < 0.002
    core = flat.copy()
    for dr in range(-2, 3):
        for dc in range(-2, 3):
            core &= np.roll(flat, (dr, dc), (0, 1))
    water = core.copy()
    for dr in range(-3, 4):
        for dc in range(-3, 4):
            water |= np.roll(core, (dr, dc), (0, 1)) & flat
    water = water.astype(np.float64)
    return forest * (1 - water), rock * (1 - water), water


def sun_visibility(x, y, z, azimuth, altitude):
    """1 where the sun is seen, 0 in the shadow of the terrain."""
    dx, dy = math.sin(math.radians(azimuth)), math.cos(math.radians(azimuth))
    rise = math.tan(math.radians(altitude))
    lit = np.ones_like(z)
    distance = 40.0
    while distance < 9000:
        other = bilinear(z, (y + dy * distance - Y_RANGE[0]) / STEP, (x + dx * distance - X_RANGE[0]) / STEP)
        lit = np.minimum(lit, 1 - smooth(-10, 25, other - (z + rise * distance)))
        distance *= 1.09
        distance += 12
    return lit


def make_image(name, rgb):
    """A float image over the ground plane, sampled by the materials."""
    h, w = rgb.shape[:2]
    image = bpy.data.images.new(name, w, h, alpha=True, float_buffer=True)
    image.colorspace_settings.name = "Non-Color"
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = rgb
    image.pixels.foreach_set(rgba.ravel())
    image.pack()
    return image


def new_mesh(name, vertices, faces, smooth_faces=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    if smooth_faces:
        mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), dtype=bool))
    return mesh


def terrain(x, y, z):
    ny, nx = z.shape
    vertices = np.column_stack([x.ravel(), y.ravel(), z.ravel()]).tolist()
    index = np.arange(nx * ny).reshape(ny, nx)
    faces = np.stack([index[:-1, :-1], index[:-1, 1:], index[1:, 1:], index[1:, :-1]], axis=-1).reshape(-1, 4).tolist()
    obj = bpy.data.objects.new("terrain", new_mesh("terrain", vertices, faces))
    bpy.context.collection.objects.link(obj)
    return obj


def with_up(mesh):
    """Notes for the materials how high in the tree each point is."""
    up = mesh.attributes.new("up", "FLOAT", "POINT")
    up.data.foreach_set("value", [min(max(v.co.z, 0.0), 1.0) for v in mesh.vertices])
    return mesh


def conifer(name, tiers, wide, ragged, bare):
    """A spruce, fir or larch one unit tall: whorls of drooping branches. The lowest part of the trunk is bare."""
    vertices, faces = [], []
    sides = 14
    lean = (random.uniform(-0.02, 0.02), random.uniform(-0.02, 0.02))
    for tier in range(tiers):
        t = tier / tiers
        bottom = bare + (0.97 - bare) * t
        radius = wide * (1 - t) ** 0.8 * random.uniform(0.85, 1.1) + 0.012
        top = min(1.0, bottom + 1.9 * (1 - bare) / tiers + 0.02)
        start = len(vertices)
        turn = random.uniform(0, 2 * math.pi)
        for side in range(sides):
            angle = turn + 2 * math.pi * (side + random.uniform(-0.25, 0.25)) / sides
            # Every other point lies between two branches.
            r = radius * (random.uniform(1 - ragged, 1.12) if side % 2 else random.uniform(0.45, 0.7))
            vertices.append((r * math.cos(angle) + lean[0] * bottom, r * math.sin(angle) + lean[1] * bottom,
                             bottom - 0.25 * r + random.uniform(-0.01, 0.01)))
        vertices.append((lean[0] * top, lean[1] * top, top))
        faces += [(start + s, start + (s + 1) % sides, start + sides) for s in range(sides)]
    return with_up(new_mesh(name, vertices, faces, smooth_faces=False))


def broadleaf(name, puffs, twigs=0):
    """A beech or maple one unit tall: a trunk and a dome of overlapping clumps of leaves.

    With twigs every clump is itself made of that many small ones; near the camera a plain clump looks like a boulder.
    """
    vertices = [(0.02 * math.cos(a), 0.02 * math.sin(a), h) for h in (0, 0.4) for a in (0, 2.1, 4.2)]
    faces = [(s, (s + 1) % 3, (s + 1) % 3 + 3, s + 3) for s in range(3)]
    clumps = []
    for i in range(puffs):
        # The clumps sit on an egg, spread evenly by the golden angle.
        up = (i + 0.5) / puffs
        around, out = i * 2.39996, 0.27 * math.sin(math.pi * up ** 0.8) ** 0.6
        size = random.uniform(0.09, 0.15)
        centre = (out * math.cos(around), out * math.sin(around), 0.24 + 0.64 * up)
        if not twigs:
            clumps.append((centre, size))
        for _ in range(twigs):
            way = [random.gauss(0, 1) for _ in range(3)]
            reach = size * random.uniform(0.6, 1.15) / math.hypot(*way)
            clumps.append(([c + w * reach for c, w in zip(centre, way)], random.uniform(0.014, 0.034)))
    for centre, size in clumps:
        start = len(vertices)
        rings, sides = 4, 7
        for ring in range(1, rings):
            polar = math.pi * ring / rings
            for side in range(sides):
                angle = 2 * math.pi * (side + 0.5 * (ring % 2)) / sides
                r = size * random.uniform(0.8, 1.2)
                vertices.append((centre[0] + r * math.sin(polar) * math.cos(angle),
                                 centre[1] + r * math.sin(polar) * math.sin(angle), centre[2] + 0.85 * r * math.cos(polar)))
        vertices += [(centre[0], centre[1], centre[2] + size * 0.85), (centre[0], centre[1], centre[2] - size * 0.85)]
        top, low = start + (rings - 1) * sides, start + (rings - 1) * sides + 1
        for s in range(sides):
            n = (s + 1) % sides
            faces.append((top, start + s, start + n))
            faces += [(start + r * sides + s, start + (r + 1) * sides + s, start + (r + 1) * sides + n, start + r * sides + n)
                      for r in range(rings - 2)]
            faces.append((low, start + (rings - 2) * sides + n, start + (rings - 2) * sides + s))
    return with_up(new_mesh(name, vertices, faces, smooth_faces=False))


def in_sight(x, y, z, camera):
    """1 at the grid points whose trees could be seen past the terrain before them, with some margin."""
    eye = camera.location
    best = np.full(z.shape, -1e9)
    away = np.hypot(x, y) + 1e-6
    for part in 1 - np.geomspace(0.02, 0.985, 70):
        ground = bilinear(z, (y * part - Y_RANGE[0]) / STEP, (x * part - X_RANGE[0]) / STEP)
        best = np.maximum(best, (ground - eye.z) / (away * part))
    return ((z + 45 - eye.z) / away > best).astype(np.float64)


def scatter(name, mesh, points, tall, wide, tone):
    """Puts a copy of the mesh on every point; done by geometry nodes, as there are hundreds of thousands."""
    model = bpy.data.objects.new(name, mesh)
    cloud = bpy.data.meshes.new(f"{name}-points")
    cloud.vertices.add(len(points))
    cloud.vertices.foreach_set("co", points.astype(np.float32).ravel())
    scale = np.column_stack([wide, wide, tall]).astype(np.float32)
    cloud.attributes.new("size", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", scale.ravel())
    turn = np.zeros_like(scale)
    turn[:, 2] = rng.uniform(0, 2 * math.pi, len(points))
    cloud.attributes.new("turn", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", turn.ravel())
    cloud.attributes.new("tone", "FLOAT", "POINT").data.foreach_set("value", tone.astype(np.float32))

    group = bpy.data.node_groups.new(name, "GeometryNodeTree")
    group.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    group.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    start, end = group.nodes.new("NodeGroupInput"), group.nodes.new("NodeGroupOutput")
    place_ = group.nodes.new("GeometryNodeInstanceOnPoints")
    info = group.nodes.new("GeometryNodeObjectInfo")
    info.inputs["Object"].default_value = model
    info.inputs["As Instance"].default_value = True
    group.links.new(start.outputs[0], place_.inputs["Points"])
    group.links.new(info.outputs["Geometry"], place_.inputs["Instance"])
    for attribute, socket in (("size", "Scale"), ("turn", "Rotation")):
        read = group.nodes.new("GeometryNodeInputNamedAttribute")
        read.data_type = "FLOAT_VECTOR"
        read.inputs["Name"].default_value = attribute
        group.links.new(read.outputs["Attribute"], place_.inputs[socket])
    group.links.new(place_.outputs[0], end.inputs[0])
    obj = bpy.data.objects.new(f"{name}-all", cloud)
    obj.modifiers.new("trees", "NODES").node_group = group
    bpy.context.collection.objects.link(obj)


def forest(x, y, z, share, camera, conifers, leafy):
    """Grows a closed forest where the ground is wooded and the camera can see it."""
    # The mixture: spruces and slimmer firs, larches higher up, beeches and maples lower down.
    kinds = {
        "spruce": [conifer(f"spruce{i}", n, w, 0.25, 0.05) for i, (n, w) in enumerate(((13, 0.17), (15, 0.15), (11, 0.19), (14, 0.16)))],
        "fir": [conifer(f"fir{i}", n, w, 0.2, 0.08) for i, (n, w) in enumerate(((16, 0.115), (14, 0.13)))],
        "larch": [conifer(f"larch{i}", n, w, 0.45, 0.14) for i, (n, w) in enumerate(((10, 0.18), (9, 0.16)))],
        "broadleaf": [broadleaf(f"broadleaf{i}", n) for i, n in enumerate((26, 32, 22))],
        "near broadleaf": [broadleaf(f"near-broadleaf{i}", n, 70) for i, n in enumerate((20, 26, 17))],
    }
    for kind, meshes in kinds.items():
        for mesh in meshes:
            mesh.materials.append(conifers if kind in ("spruce", "fir") else leafy)

    heading = math.radians(HEADING)
    forward = np.array([math.sin(heading), math.cos(heading)])
    right = np.array([forward[1], -forward[0]])
    half = math.tan(math.radians(FOV / 2)) * 1.08
    seen = in_sight(x, y, z, camera)
    chosen = []
    # As close together as crowns are; farther away, where one tree is a few pixels, somewhat fewer and larger.
    # Near the camera every tree shows, so they get room to be told apart.
    for near, far, spacing, larger in ((0, 900, 8.0, 1.0), (900, 2500, 5.2, 1.0), (2500, 5000, 6.5, 1.1),
                                       (5000, 9500, 9.0, 1.3), (9500, 18000, 14.0, 1.6)):
        px, py = np.meshgrid(np.arange(X_RANGE[0], X_RANGE[1], spacing), np.arange(Y_RANGE[0], Y_RANGE[1], spacing))
        ahead = px * forward[0] + py * forward[1]
        aside = px * right[0] + py * right[1]
        keep = (ahead > 12) & (ahead >= near) & (ahead < far) & (np.abs(aside) < ahead * half + 40)
        px, py = px[keep], py[keep]
        px = px + rng.uniform(-0.6, 0.6, px.shape) * spacing
        py = py + rng.uniform(-0.6, 0.6, py.shape) * spacing
        row, col = (py - Y_RANGE[0]) / STEP, (px - X_RANGE[0]) / STEP
        wooded = bilinear(share, row, col)
        # Closed inside; where the forest thins out it breaks up into clumps rather than into single trees.
        clump = 0.6 * value_noise(px, py, 38, 11) + 0.4 * value_noise(px, py, 14, 12)
        closed = smooth(0.30, 0.75, wooded + 0.9 * (clump - 0.5))
        # Single trees stand out on the meadow.
        closed = np.maximum(closed, 0.05 * smooth(0.02, 0.3, wooded))
        # Small gaps where trees fell.
        closed *= 0.96 - 0.8 * smooth(0.76, 0.86, value_noise(px, py, 30, 13))
        keep = (rng.random(px.shape) < closed) & (bilinear(seen, row, col) > 0)
        chosen.append(np.column_stack([px, py, bilinear(z, row, col), wooded, np.full(px.shape, larger),
                                       np.full(px.shape, far <= 900)])[keep])
    px, py, pz, wooded, larger, close = np.vstack(chosen).T

    # Stands of similar age, a few giants, and stunted trees on the edges and near the treeline.
    age = 0.65 * value_noise(px, py, 130, 14) + 0.35 * value_noise(px, py, 40, 15)
    tall = (13 + 17 * age) * rng.uniform(0.72, 1.18, px.shape) * (0.55 + 0.45 * smooth(0.15, 0.8, wooded))
    tall *= (1 - 0.5 * smooth(1450, 1850, pz)) * larger
    stand = 0.6 * value_noise(px, py, 210, 16) + 0.4 * value_noise(px, py, 50, 17)
    luck = rng.random(px.shape)
    leaves = smooth(1350, 850, pz) * (0.06 + 0.75 * smooth(0.48, 0.66, stand))
    larches = smooth(1150, 1600, pz) * (0.08 + 0.6 * smooth(0.5, 0.68, stand))
    kind = np.select([luck < leaves, luck < leaves + larches, rng.random(px.shape) < 0.25], [3 + close, 2, 1], 0)
    for number, (name, meshes) in enumerate(kinds.items()):
        variant = rng.integers(len(meshes), size=px.shape)
        for i, mesh in enumerate(meshes):
            own = (kind == number) & (variant == i)
            if not own.any():
                continue
            height = tall[own] * (0.8 if "broadleaf" in name else 1.0)
            # Low trees are broader for their height, and those in the open too.
            wide = height ** 0.75 * (2.1 + 0.5 * close[own]) * rng.uniform(0.85, 1.15, own.sum())
            scatter(f"{name}{i}", mesh, np.column_stack([px, py, pz - 0.6])[own], height, wide,
                    rng.random(own.sum()) * 0.6 + age[own] * 0.4)
        print(f"{name}: {(kind == number).sum()}")


class Material:
    """An emission material: its colour is the data to be written into the picture."""

    def __init__(self, name):
        self.material = bpy.data.materials.new(name)
        self.material.use_nodes = True
        self.tree = self.material.node_tree
        self.tree.nodes.clear()
        self.output = self.node("ShaderNodeOutputMaterial")
        self.emission = self.node("ShaderNodeEmission")
        self.tree.links.new(self.emission.outputs[0], self.output.inputs["Surface"])
        self.geometry = self.node("ShaderNodeNewGeometry")

    def node(self, kind, **settings):
        node = self.tree.nodes.new(kind)
        for key, value in settings.items():
            setattr(node, key, value)
        return node

    def feed(self, socket, value):
        if isinstance(value, bpy.types.NodeSocket):
            self.tree.links.new(value, socket)
        else:
            socket.default_value = value

    def math(self, operation, a, b=0.0):
        node = self.node("ShaderNodeMath", operation=operation)
        self.feed(node.inputs[0], a)
        self.feed(node.inputs[1], b)
        return node.outputs[0]

    def vector(self, operation, a, b=(0, 0, 0)):
        node = self.node("ShaderNodeVectorMath", operation=operation)
        self.feed(node.inputs[0], a)
        self.feed(node.inputs[1], b)
        return node.outputs[0]

    def attribute(self, name, kind):
        node = self.node("ShaderNodeAttribute", attribute_name=name, attribute_type=kind)
        return node.outputs["Fac"]

    def ground(self, image):
        """Samples a ground plane image at the shaded point."""
        shifted = self.vector("SUBTRACT", self.geometry.outputs["Position"], (X_RANGE[0] - STEP / 2, Y_RANGE[0] - STEP / 2, 0))
        uv = self.vector("MULTIPLY", shifted, (1 / (image.size[0] * STEP), 1 / (image.size[1] * STEP), 0))
        node = self.node("ShaderNodeTexImage", image=image, extension="EXTEND")
        self.tree.links.new(uv, node.inputs["Vector"])
        separate = self.node("ShaderNodeSeparateColor")
        self.tree.links.new(node.outputs["Color"], separate.inputs[0])
        return separate.outputs

    def emit(self, r, g=None, b=None):
        if g is None:
            self.feed(self.emission.inputs["Color"], r)
            return
        combine = self.node("ShaderNodeCombineColor")
        for socket, value in zip(combine.inputs, (r, g, b)):
            self.feed(socket, value)
        self.tree.links.new(combine.outputs[0], self.emission.inputs["Color"])


def materials(kind, rock_image, shadow_image):
    """The materials of one of the three passes: of the terrain, the conifers and the trees that lose their leaves."""
    ground, conifers, leafy = (Material(f"{name}-{kind}") for name in ("ground", "conifers", "leafy"))
    for m, is_tree in ((ground, False), (conifers, True), (leafy, True)):
        if kind == "normal":
            normal = m.geometry.outputs["Normal"]
            if not is_tree:
                # Detail finer than the elevation data: gullies and ledges, strongest on rock.
                position = m.vector("MULTIPLY", m.geometry.outputs["Position"], (1, 1, 0.45))
                noise = m.node("ShaderNodeTexNoise", noise_dimensions="3D")
                noise.inputs["Scale"].default_value = 1 / 110
                noise.inputs["Detail"].default_value = 7
                noise.inputs["Roughness"].default_value = 0.62
                m.tree.links.new(position, noise.inputs["Vector"])
                bump = m.node("ShaderNodeBump")
                bump.inputs["Distance"].default_value = 55
                m.feed(bump.inputs["Strength"], m.math("ADD", 0.15, m.math("MULTIPLY", m.ground(rock_image)[0], 0.75)))
                m.tree.links.new(noise.outputs["Fac"], bump.inputs["Height"])
                normal = bump.outputs["Normal"]
            else:
                # The normal of a tree is shorter the darker it is there: low between its neighbours, and by its own tone.
                # It is never as long as that of the ground, so that a shore, half meadow and half water, is no tree.
                tone = m.math("ADD", m.math("MULTIPLY", m.attribute("up", "GEOMETRY"), 0.65),
                              m.math("MULTIPLY", m.attribute("tone", "INSTANCER"), 0.35))
                length = m.math("ADD", 0.3, m.math("MULTIPLY", tone, 0.5))
                same = m.node("ShaderNodeCombineXYZ")
                for socket in same.inputs:
                    m.feed(socket, length)
                normal = m.vector("MULTIPLY", normal, same.outputs[0])
            m.emit(m.vector("ADD", m.vector("MULTIPLY", normal, (0.5, 0.5, 0.5)), (0.5, 0.5, 0.5)))
        elif kind == "data":
            camera = m.node("ShaderNodeCameraData")
            depth = m.math("DIVIDE", m.math("LOGARITHM", m.math("MAXIMUM", m.math("DIVIDE", camera.outputs["View Distance"], 10), 1), math.e),
                           math.log(FAR / 10))
            # Material: 0 rock, 0.2 meadow, 0.4 forest floor, 0.58 conifer, 0.64 tree that loses its leaves, 1 water.
            if is_tree:
                material = 0.58 if m is conifers else 0.64
            else:
                channels = m.ground(rock_image)
                rock, wood, water = channels[0], channels[1], channels[2]
                open_ground = m.math("MULTIPLY", m.math("SUBTRACT", 1, m.math("ADD", rock, water)), 0.2)
                material = m.math("ADD", m.math("ADD", open_ground, m.math("MULTIPLY", wood, 0.2)), water)
            m.emit(depth, material, 1.0)
        else:
            channels = m.ground(shadow_image)
            m.emit(channels[0], channels[1], channels[2])
    return ground.material, conifers.material, leafy.material


def camera_object(z):
    ground = float(bilinear(z, (0 - Y_RANGE[0]) / STEP, (0 - X_RANGE[0]) / STEP))
    data = bpy.data.cameras.new("camera")
    data.sensor_fit = "HORIZONTAL"
    data.angle = math.radians(FOV)
    data.shift_y = (0.5 - HORIZON) * HEIGHT / WIDTH
    data.clip_end = 60_000
    camera = bpy.data.objects.new("camera", data)
    camera.location = (0, 0, ground + CAMERA_ABOVE_GROUND)
    camera.rotation_euler = (math.radians(90), 0, math.radians(-HEADING))
    bpy.context.collection.objects.link(camera)
    bpy.context.scene.camera = camera
    print(f"camera height: {ground + CAMERA_ABOVE_GROUND:.0f} m")
    return camera


def render_settings():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 8 if PREVIEW else 24
    scene.cycles.use_denoising = False
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.max_bounces = 0
    scene.cycles.filter_width = 1.2
    scene.render.resolution_x, scene.render.resolution_y = WIDTH, HEIGHT
    scene.render.film_transparent = False
    scene.render.dither_intensity = 0
    scene.view_settings.view_transform = "Raw"
    scene.world = bpy.data.worlds.new("black")
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (0, 0, 0, 1)
    settings = scene.render.image_settings
    settings.file_format = "PNG" if PREVIEW else "WEBP"
    settings.color_mode = "RGB"


def read_render(path):
    image = bpy.data.images.load(str(path))
    image.colorspace_settings.name = "Non-Color"
    pixels = np.empty(image.size[0] * image.size[1] * image.channels, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    return pixels.reshape(image.size[1], image.size[0], image.channels)[:, :, :3]


def preview(name, paths):
    """Lights the passes roughly like the wallpaper does, to judge the composition."""
    normal, data, shadow = (read_render(paths[k]) for k in ("normal", "data", "shadow"))
    coverage = data[:, :, 2]
    safe = np.maximum(coverage, 1e-3)[:, :, None]
    normal, data, shadow = normal / safe * 2 - 1, data / safe, shadow / safe
    depth, material = data[:, :, 0], data[:, :, 1]
    colours = np.array([[0.42, 0.42, 0.45], [0.24, 0.38, 0.12], [0.07, 0.14, 0.07], [0.05, 0.12, 0.07], [0.05, 0.3, 0.35]])
    albedo = np.stack([np.interp(material, [0, 0.2, 0.4, 0.6, 1], colours[:, i]) for i in range(3)], axis=-1)
    azimuth, altitude = map(math.radians, (135, 30))
    sun = np.array([math.sin(azimuth) * math.cos(altitude), math.cos(azimuth) * math.cos(altitude), math.sin(altitude)])
    direct = np.clip(normal @ sun, 0, 1) * (shadow[:, :, 0] + shadow[:, :, 1]) / 2
    lit = albedo * (0.45 + 1.1 * direct)[:, :, None]
    distance = 10 * np.exp(depth * math.log(FAR / 10))
    haze = (1 - np.exp(-distance / 22000))[:, :, None]
    lit = lit * (1 - haze) + np.array([0.62, 0.75, 0.90]) * haze
    sky = np.array([0.45, 0.63, 0.88])
    rgb = lit * coverage[:, :, None] + sky * (1 - coverage[:, :, None])
    image = make_image("preview", np.clip(rgb, 0, 1))
    image.filepath_raw = str(OUT / f"{name}-preview.png")
    image.file_format = "PNG"
    image.save()


def build(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    place(name)
    random.seed(7)
    OUT.mkdir(parents=True, exist_ok=True)
    xs, ys, x, y, z = height_grid()
    forest_share, rock, water = classify(x, y, z)
    shadows = np.stack([sun_visibility(x, y, z, *sun) for sun in SUNS], axis=-1)
    rock_image = make_image("classes", np.stack([rock, forest_share, water], axis=-1))
    shadow_image = make_image("shadows", shadows)

    passes = {kind: materials(kind, rock_image, shadow_image) for kind in ("normal", "data", "shadow")}
    camera = camera_object(z)
    ground = terrain(x, y, z)
    ground.data.materials.append(passes["data"][0])
    conifers, leafy = passes["data"][1:]
    forest(x, y, z, forest_share, camera, conifers, leafy)
    tree_meshes = {number: [mesh for mesh in bpy.data.meshes if material in list(mesh.materials)]
                   for number, material in ((1, conifers), (2, leafy))}

    render_settings()
    paths = {}
    for kind, dressing in passes.items():
        ground.data.materials[0] = dressing[0]
        for number, meshes in tree_meshes.items():
            for mesh in meshes:
                mesh.materials[0] = dressing[number]
        paths[kind] = OUT / f"{name}-{kind}.{'png' if PREVIEW else 'webp'}"
        bpy.context.scene.render.filepath = str(paths[kind])
        # Distance and material must stay exact (100 is lossless); the others may be a little off.
        bpy.context.scene.render.image_settings.quality = 100 if kind == "data" else 92
        bpy.ops.render.render(write_still=True)
    if PREVIEW:
        preview(name, paths)
    else:
        (OUT / f"{name}.json").write_text(json.dumps({
            "name": SCENES[name][0], "heading": HEADING, "fov": FOV,
            "horizon": HORIZON, "height": round(camera.location.z),
            **({"water": WATER[name]} if name in WATER else {}),
        }, indent=2) + "\n", encoding="utf-8", newline="\n")


def main():
    for name in [a for a in ARGS if not a.startswith("--")] or SCENES:
        build(name)


if __name__ == "__main__":
    main()
