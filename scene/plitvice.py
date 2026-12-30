"""The Plitvice lakes from the rim of their canyon: pools one above another and the falls between them.

The camera looks north, so x is metres to its right and y ahead of it; heights are above the lowest pool.
"""
import random

import numpy as np

from beaches import noise3

BASE = 500.0          # metres above sea level of the lowest pool
RIM = 38.0            # of the camera above it


def wave(x, seed, size):
    """A wandering line, the same for the ground and the water on it."""
    x = np.asarray(x, dtype=float)
    return (np.sin(x / size + seed) + 0.55 * np.sin(x / size * 2.7 + 2.3 * seed) + 0.3 * np.sin(x / size * 6.1 + 5.1 * seed)) / 1.85


def barriers(x):
    """The steps of tufa as (distance ahead, height of the water behind), the nearest first.
    Left of the middle the first one falls in three ledges, on the right in one drop."""
    x = np.asarray(x, dtype=float)
    right = np.clip((x + 5) / 8, 0, 1)
    first = 168 + 9 * wave(x, 1.0, 17) + 0.10 * np.abs(x) - 8 * right
    return [(first, 4 + 14 * right), (first + 9 + 3 * wave(x, 2.0, 9), 8 + 10 * right),
            (first + 18 + 4 * wave(x, 3.0, 11), 12 + 6 * right),
            (248 + 11 * wave(x, 4.0, 21) + 0.12 * x, np.full(x.shape, 21.0)),
            (312 + 13 * wave(x, 5.0, 26) - 0.10 * x, np.full(x.shape, 24.0))]


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def level(x, y):
    """The height of the water at a place."""
    found = np.zeros(np.broadcast(x, y).shape)
    for away, high in barriers(x):
        found = np.where(y > away, high, found)
    return found


def terrain(x, y, fractal):
    """Heights above sea level, the share of woods and of bare rock."""
    rough = fractal(x, y, 46, 5, 201) - 0.5
    fine = fractal(x, y, 9, 4, 202) - 0.5
    water = level(x, y)
    # How far into the walls of the canyon, which widens towards the back and closes behind the last pool.
    right = x - (50 + 0.10 * y + 16 * wave(y, 0.7, 33) + 22 * rough)
    left = -x - (58 + 0.12 * y + 18 * wave(y, 2.9, 29) + 22 * rough)
    back = y - (372 + 18 * wave(x, 6.0, 38) + 30 * rough)
    into = np.maximum.reduce([right, left, back])
    wall = 46 * np.clip(into / 34, 0, 1) + 14 * np.clip((into - 34) / 90, 0, 1)
    ledge = wall / 11 + 0.35 * rough + 0.9 * (fractal(x, y, 70, 3, 206) - 0.5)
    # Limestone breaks off in shelves.
    shelves = 11 * (np.floor(ledge) + smooth((ledge - np.floor(ledge) - 0.45) / 0.55) - 0.35 * rough)
    # Not everywhere: scree and soil have smoothed them over between the crags.
    crag = smooth(4 * fractal(x, y, 38, 3, 205) - 1.5)
    shelves = wall + (shelves - wall) * (0.15 + 0.75 * crag)
    bed = water - 2.0
    z = np.where(into > 0, water + np.maximum(shelves, 0) + 4 * fine + 0.4, bed)
    # The slope the camera stands on.
    slope = RIM - 4 - 0.62 * y - 0.25 * np.abs(x) * np.clip(1 - y / 60, 0, 1) + 5 * rough + 1.5 * fine
    z = np.maximum(z, np.where(y < 110, slope, -10))
    steep = np.clip(1 - np.abs(into - 17) / 24, 0, 1)
    dry = (into > 0) | (slope > water - 0.5) & (y < 110)
    bare = np.where(dry, np.clip(0.25 + 1.2 * steep * (0.55 + 1.6 * fine) - 0.2, 0, 1), 0.75)
    woods = np.where(dry, np.clip(1.25 - 0.8 * steep + 2.2 * (fractal(x, y, 30, 4, 203) - 0.5), 0, 1), 0.0)
    # Bushes on the barriers between the falls, none in front of the view.
    for step, (away, _) in enumerate(barriers(x)):
        brink = (y - away > 0.5) & (y - away < 3 + 6 * fractal(x, y, 9, 3, 207)) & (into <= 0) & ~flowing(step, x)
        # Where the lake goes on at the same height behind it, only islets are left of it.
        drop, islet = level(x, away + 0.1) - level(x, away - 0.1) > 0.5, fractal(x, y, 12, 3, 208) - 0.56
        brink &= drop | (islet > 0)
        tuft = brink & (fractal(x, y, 11, 3, 204) > 0.62)
        woods, z = np.where(tuft, 0.35, woods), np.where(brink, water + np.where(drop, 0.3, np.minimum(12 * islet, 1.6) - 0.3) + 1.2 * np.maximum(fine, 0), z)
        bare = np.where(brink, 0.45, bare)
    woods = woods * np.clip((np.hypot(x * 1.6, y) - 70) / 60 + np.clip((np.abs(x) - 0.34 * y) / 12, 0, 1), 0, 1)
    return BASE + z, woods, bare


# Where water comes over a step: (step, from, to) in metres right of the camera.
FALLS = [(0, -52, -47), (0, -41, -30), (0, -23, -20), (0, -14, -9),
         (1, -55, -43), (1, -36, -33), (1, -27, -16), (1, -10, -6),
         (2, -48, -40), (2, -31, -22), (2, -17, -13),
         (0, 6.5, 8), (0, 11, 20), (0, 22.5, 25.5), (0, 29, 38), (0, 40, 41.2), (0, 44, 50.5),
         (3, -58, -44), (3, -30, -26), (3, -12, 4), (3, 18, 24), (3, 36, 52),
         (4, -40, -22), (4, -4, 2), (4, 14, 34)]


def flowing(step, x):
    """Where the lake runs over the lip of a step, and nothing grows in its way."""
    return np.any([(x > left - 0.4) & (x < right + 0.4) for number, left, right in FALLS if number == step], axis=0)


def trickles():
    """All that comes down: the falls, and between them the many thin ones, as (step, from, to, strength)."""
    dice = random.Random(5)
    found = [(*fall, dice.uniform(0.6, 1.0)) for fall in FALLS]
    for _ in range(90):
        step, left, wide = dice.choice((0, 0, 0, 1, 1, 2, 3, 3, 4)), dice.uniform(-60, 56), dice.uniform(0.4, 1.8)
        if (step not in (1, 2) or left < -9) and not -9 < left < 6:
            found.append((step, left, left + wide, dice.uniform(0.2, 0.6)))
    return found


POURING = trickles()


def inflow(step, x):
    """How much water comes over the lip, 0..1. Knobs of moss stand in it and part it from the start."""
    much = np.zeros(np.shape(x))
    for number, left, right, strength in POURING:
        if number == step:
            much = np.maximum(much, strength * np.clip(np.minimum(x - left, right - x) / 0.35 + 0.5, 0, 1))
    return much * np.clip((lumps(x, 0.0, 1.5, 1.0, 236 + step) - 0.20) / 0.12, 0, 1)


def lumps(x, z, wide, tall, seed):
    x, z = np.broadcast_arrays(np.asarray(x, dtype=float), np.asarray(z, dtype=float))
    return noise3(np.stack([x / wide + 90, z / tall + 40, np.full(x.shape, 0.5)], axis=-1).reshape(-1, 3), seed).reshape(x.shape)


def knobs(u, v, seed):
    """Bulges 0..1 on a wall, about one to a unit: round on top, longer and undercut below, as moss turns to stone while
    it hangs over the drop."""
    table = np.random.default_rng(seed).random((64, 64, 4))
    found = np.zeros(np.broadcast(u, v).shape)
    left, low = np.floor(u).astype(int), np.floor(v).astype(int)
    for i in (-1, 0, 1):
        for j in (-1, 0, 1, 2):
            aside, high, size, push = np.moveaxis(table[(left + i) % 64, (low + j) % 64], -1, 0)
            size = 0.50 + 0.45 * size
            du, dv = (u - left - i - aside) / size, v - low - j - high
            found = np.maximum(found, (0.3 + 0.7 * push) * np.sqrt(np.maximum(1 - du * du - (dv / np.where(dv > 0, 0.55, 1.3) / size) ** 2, 0)))
    return found


def crown(step, x, high):
    """How high the moss has grown above the water where none runs over it, and where there is a drop at all."""
    around = sum(inflow(step, x + aside) for aside in (-1.2, -0.8, -0.4, 0.0, 0.4, 0.8, 1.2)) / 7
    free = smooth(1 - 3 * around)
    dry = free * (0.25 + 2.0 * np.clip(lumps(x, 0.0, 3.1, 1.0, 234) - 0.2, 0, 1)) - 0.12
    dry = dry + free * 0.25 * np.minimum(high, 9) * np.clip(lumps(x, 0.0, 7.0, 1.0, 231) - 0.35, 0, 1)
    return np.where(high > 0.5, dry, -0.5)


def face(step, x, z, top, below, brim):
    """How far ahead the rock of a step is at a height. No tufa is flat: the step swings out in lobes, bends over at the
    brim, swells into knobs with hollows under them and stands on cones that the falls have built up."""
    high, over = np.maximum(top - below, 0.0), np.maximum(top + brim - z, 0.0)
    tall = np.clip((high - 3) / 9, 0, 1)
    down = np.clip(over / (high + 0.5), 0, 1)
    bend = (0.5 + 1.9 * lumps(x, 0.0, 4.0, 1.0, 237)) * (0.55 + 0.45 * tall)
    out = bend * (np.sqrt(1 - (1 - np.clip(over / bend, 0, 1)) ** 2) - 1)
    out = out + (1.5 + 3.0 * tall) * lumps(x, 0.0, 8.0, 1.0, 238) + (0.9 + 0.9 * tall) * lumps(x, 0.0, 2.7, 1.0, 239)
    swell = 2.3 * tall * knobs(x / 7.5 + 20, z / 5.6 + 20 + 7 * step, 240) + (0.7 + 0.8 * tall) * knobs(x / 2.7 + 40, z / 2.1 + 9 * step + 20, 241)
    swell = swell + 0.6 * lumps(x, z, 0.9, 1.3, 232) + 0.25 * lumps(x, z, 0.4, 0.6, 233)
    out = out + swell * np.clip(over / 1.4, 0.25, 1) + 0.34 * high * down ** 2.2 * lumps(x, 0.0, 5.0, 1.0, 235)
    return barriers(x)[step][0] + 0.8 - out


def heights(step, x):
    away, top = barriers(x)[step]
    return top, level(x, away - 1.0)


def tufa(step, x, down):
    """Points on the face of a step, down from its brim (0) to under the water (1). Also how high the water behind and below it stand."""
    top, below = heights(step, x)
    brim = crown(step, x, top - below)
    z = top + brim - (np.maximum(top - below, 0.0) + 0.8 + brim) * down
    return face(step, x, z, top, below, brim), z, top, below


def net(role, rows):
    """A surface from an array of points (down, across, 6), whose last three tell the material where it is."""
    index = np.arange(rows.shape[0] * rows.shape[1]).reshape(rows.shape[:2])
    faces = np.stack([index[1:, :-1], index[1:, 1:], index[:-1, 1:], index[:-1, :-1]], axis=-1).reshape(-1, 4)
    return role, rows.reshape(-1, 6).tolist(), faces.tolist()


def smoothed(v, width):
    """Rows blurred along themselves, by a width in points."""
    reach = int(3 * width) + 1
    weights = np.exp(-0.5 * (np.arange(-reach, reach + 1) / width) ** 2)
    padded = np.pad(v, ((0, 0), (reach, reach)), "edge")
    return np.stack([np.convolve(row, weights / weights.sum(), "valid") for row in padded])


FINE = 0.1                                   # metres between the points of falling water
WIDTH = np.arange(-62.0, 62.0, FINE)


def descent(step):
    """The water on the face of a step as rows from its brim down: ahead, height, how dense it is, and the metre of the
    brim it came over. Every thread of it finds its own way: off the knobs, into the hollows, and free where the rock recedes."""
    top, below = heights(step, WIDTH)
    rows = max(int(np.max(top - below) / 0.17), 24)
    drop = (top - below) / (rows - 1)
    z = top - drop * np.arange(rows)[:, None]
    rock = np.stack([face(step, WIDTH, row, top, below, np.full(WIDTH.shape, -0.12)) for row in z])
    sheet = rock - 0.12
    for row in range(1, rows):
        sheet[row] = np.minimum(sheet[row], sheet[row - 1] + 0.30 * drop)
    sheet = np.minimum(smoothed(sheet, 2.5), rock - 0.10)
    aside = np.gradient(smoothed(-rock, 4.0), FINE, axis=1) * np.clip(1.4 - (rock - sheet) / 0.5, 0, 1)
    start = np.arange(WIDTH[0], WIDTH[-1], FINE / 8)
    much = inflow(step, start)
    start, much = start[much > 0.02], much[much > 0.02]
    at, dense, origin = start.copy(), np.zeros(z.shape), np.zeros(z.shape)
    edges = np.append(WIDTH - FINE / 2, WIDTH[-1] + FINE / 2)
    for row in range(rows):
        dense[row], origin[row] = (np.histogram(at, edges, weights=w)[0] / 8 for w in (much, much * (at - start)))
        fall = np.interp(at, WIDTH, drop)
        slope = np.interp(at, WIDTH, aside[row])
        crowd = np.interp(at, WIDTH, np.gradient(smoothed(dense[row:row + 1], 4.0)[0], FINE))
        sway = lumps(start, np.full(start.shape, row * 0.17), 0.7, 2.6, 242 + step) - 0.5
        # It gives way to a knob, but spreads again from where much of it has run together.
        at = at + fall * (0.6 * sway - np.clip(0.28 * slope, -0.40, 0.40) - np.clip(0.30 * crowd, -0.35, 0.35))
    dense = smoothed(dense, 1.8)
    origin = WIDTH - smoothed(origin, 5.0) / np.maximum(smoothed(dense, 5.0), 0.02)
    return sheet, z, dense, origin, top - below


def falls(step):
    """What comes down a step, how white it is before build.strands() parts it, the foam it beats out of the pool, and its spray."""
    y, z, dense, origin, high = descent(step)
    fallen = z[0] - z
    # Smooth and clear where it bends over the brim, broken up lower down.
    white = np.clip(1.35 * dense, 0, 1.05) * np.clip(0.45 + 0.5 * fallen, 0, 1)
    role, points, faces = net("fall", np.stack([np.broadcast_to(WIDTH, z.shape), y, z + 0.05, origin, fallen, white], axis=-1))
    some = white.ravel() > 0.01
    parts = [(role, points, [face for face in faces if some[list(face)].any()])]
    # Nearer to the wall it is a line of single feet, farther out it runs together.
    far = np.linspace(0, 1, 13)[:, None]
    strong = smoothed(dense[-1:], 12.0)[0]
    reach = (2.0 + 0.75 * high) * (0.35 + 0.9 * np.clip(strong, 0, 1)) * (0.6 + 0.8 * lumps(WIDTH, 0.0, 2.3, 1.0, 249))
    foot = smoothed(y[-1:], 4.0)[0] + 0.8
    foam = np.concatenate([smoothed(dense[-1:], 2.0 + 14 * f) for f in far[:, 0]]) * (1.25 * (1 - far) ** 1.5 - 0.03)
    x = np.broadcast_to(WIDTH, foam.shape)
    parts.append(net("foam", np.stack([x, foot - reach * far, np.broadcast_to(z[-1], x.shape) + 0.05 + 0.10 * (1 - far), 1.3 * x, 60 + 3.5 * reach * far, np.clip(foam, 0, 1)], axis=-1)))
    for number, left, right, strength in POURING[:len(FALLS)]:
        within = (WIDTH > left) & (WIDTH < right)
        if number != step or high[within].mean() < 3 or right - left < 2:
            continue
        up = np.linspace(1, 0, 7)[:, None]
        x, u = np.broadcast_to(np.linspace(left - 2, right + 2, 14), (7, 14)), np.broadcast_to(up, (7, 14))
        ends = np.clip(np.minimum(x - left + 2, right + 2 - x) / 3, 0, 1)
        parts.append(net("spray", np.stack([x, np.full(x.shape, y[-1][within].min() - 0.5), z[-1][within].mean() + u * (1.5 + 0.65 * high[within].mean()), x, 8 * u,
                                            0.95 * strength * ends * (1 - u) ** 1.4], axis=-1)))
    return parts, dense


def view(box):
    """The parts that the ground cannot hold: water, falls, the tufa behind them and the boardwalk."""
    parts, dice = [], random.Random(5)

    def quad(role, corners):
        parts.append((role, [(float(a), float(b), float(c)) for a, b, c in corners], [(0, 1, 2, 3)]))

    across = np.arange(-150.0, 150.1, 0.5)
    steps = barriers(across)
    # A pool reaches to where its water bends over the brim.
    edges = [(np.full(across.shape, 55.0), np.zeros(across.shape))]
    for step, (_, high) in enumerate(steps):
        edges.append((face(step, across, high, high, heights(step, across)[1], np.full(across.shape, -0.12)), high))
    edges.append((np.full(across.shape, 420.0), None))
    ends = [away for away, _ in steps] + [edges[-1][0]]
    share = np.linspace(0, 1, 25)[:, None]
    for number, ((near, high), far) in enumerate(zip(edges, ends)):
        x, s = np.broadcast_to(across, (25, len(across))), 1 - share
        y = near + (far + 0.5 - near) * s
        # Pale lime lies near the brims, under the falls and along the shores; in between it is deep.
        shore = 50 + 0.11 * y - np.abs(x)
        shallow = np.exp(-(far - y) / 9) + (0.8 * np.exp(-(y - near) / 5) if number else 0) + np.exp(-np.maximum(shore, 0) / 8)
        rows = np.stack([x, y, np.broadcast_to(high, x.shape), x, y, np.clip(shallow, 0, 1)], axis=-1)
        role, points, faces = net("pool", rows)
        # The rock climbs from the ledges to the high drop, and no water stands on it.
        stands = np.tile(np.abs(np.diff(high)) <= 0.1, 24)
        parts.append((role, points, [face for face, kept in zip(faces, stands) if kept]))
    bushes = []
    for step in range(5):
        line = np.arange(-90.0, 90.0, 0.2)
        down = np.linspace(0, 1, 110 if step == 0 else 45)[:, None] ** 1.2
        x = np.broadcast_to(line, (len(down), len(line)))
        y, z, top, below = tufa(step, x, np.broadcast_to(down, x.shape))
        parts.append(net("tufa", np.stack([x, y, z, x, z - top, z - below], axis=-1)))
        # The moss on its brim is a cushion that goes down to the lake behind.
        back = np.linspace(1, 0, 7)[:, None]
        mound = z[0] + 0.25 * np.sin(np.pi * back) - 0.7 * back ** 3
        parts.append(net("tufa", np.stack([x[:7], y[0] + (barriers(line)[step][0] + 1.5 - y[0]) * back, mound, x[:7], mound - top[0], mound - below[0]], axis=-1)))
        poured, dense = falls(step)
        parts += poured

        def grow(count, spread, size, held):
            """Bushes where no water comes down: on the brim, or with held on what sticks out of the face."""
            x = np.array([dice.uniform(-75, 75) for _ in range(count)])
            if held:
                down = np.array([dice.random() ** 1.5 * 0.9 for _ in range(count)])
                y, z, top, below = tufa(step, x, down)
                shelf = tufa(step, x, np.maximum(down - 0.5 / (top - below + 0.8), 0))[0] - y
                keep = (top - below > 2) & (z > below + 0.7) & (shelf > 0.22)
            else:
                y, z, (top, below) = barriers(x)[step][0] + np.array([dice.uniform(*spread) for _ in range(count)]), x * np.nan, heights(step, x)
                keep = top - below > 0.5
            row = np.clip((np.where(held, top - z, 0.0) + size[0]) / np.maximum(top - below, 0.1) * (len(dense) - 1), 0, len(dense) - 1).astype(int)
            beside = np.clip((x - WIDTH[0]) / FINE, 0, len(WIDTH) - 1).astype(int)
            keep &= dense[row, beside] < 0.08
            for x, y, z in np.column_stack([x, y, z])[keep]:
                high = size[0] + (size[1] - size[0]) * dice.random() ** 2.5
                bushes.append((float(x), float(y) + 0.1 * high, high, float(z) - 0.25 * high) if held else (float(x), float(y), high))

        grow(260, (-1.0, 5.0), (0.5, 3.2), False)
        grow(1500 if step == 0 else 350, None, (0.35, 1.5), True)
    # A thicket hides where the ledges climb to the high drop.
    for _ in range(330):
        x, y = dice.uniform(-8, 5), dice.uniform(158, 250)
        if y > float(barriers(x)[0][0]) + 0.5:
            bushes.append((x, y, dice.uniform(0.8, 3.4)))
    parts.append(("shrub", bushes, []))
    # The wooden walk along the right shore, and people on it.
    walk = [(44.0, 100.0), (38.0, 118.0), (43.0, 136.0), (52.0, 150.0), (56.0, 162.0)]
    for (x0, y0), (x1, y1) in zip(walk, walk[1:]):
        quad("thatch", [(x0, y0, 0.7), (x0 + 2.6, y0, 0.7), (x1 + 2.6, y1, 0.7), (x1, y1, 0.7)])
        quad("thatch", [(x0, y0, 0.2), (x1, y1, 0.2), (x1, y1, 0.7), (x0, y0, 0.7)])
    for x, y, coat in ((40.3, 114.0, "red"), (39.9, 116.0, "slate"), (45.0, 140.0, "green"), (50.5, 148.0, "wood")):
        for foot in (0.0, 0.18):
            parts.append(box("dark", x + foot, x + foot + 0.14, y, y + 0.18, 0.7, 1.52))
        parts.append(box(coat, x - 0.05, x + 0.37, y - 0.03, y + 0.23, 1.5, 2.12))
        parts.append(box("wood", x + 0.07, x + 0.25, y, y + 0.2, 2.16, 2.42))
    return [(0.0, 0.0, 0.0, parts, BASE)]
