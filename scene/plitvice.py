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
    ledge = wall / 11 + 0.35 * rough
    # Limestone breaks off in shelves.
    shelves = 11 * (np.floor(ledge) + np.clip((ledge - np.floor(ledge) - 0.55) / 0.4, 0, 1) - 0.35 * rough)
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
        brink = (y - away > 0.5) & (y - away < 6) & (into <= 0) & ~flowing(step, x)
        tuft = brink & (fractal(x, y, 11, 3, 204) > 0.62)
        woods, z = np.where(tuft, 0.35, woods), np.where(brink, water + 0.3 + 1.2 * np.maximum(fine, 0), z)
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


def tufa(step, x, down):
    """Points on the face of a step, down from its brim (0) to under the water (1). The moss on it turns to stone and
    hangs over the drop in lobes and curtains. Also how high the water behind and below it stand."""
    away, top = barriers(x)[step]
    below = level(x, away - 1.0)
    high = np.maximum(top - below, 0.0)
    z = top + 0.1 - (high + 0.7) * down

    def lumps(wide, tall, seed):
        return noise3(np.stack([x / wide + 90, z / tall + 40, np.full(x.shape, 0.5)], axis=-1).reshape(-1, 3), seed).reshape(x.shape)

    # Where nothing runs over it the moss has grown above the water. Lower down the tufa swells into buttresses.
    z = z + 1.1 * lumps(2.6, 1e9, 234) * (1 - down) ** 6 * ~flowing(step, x)
    swell = 0.24 * high * np.clip(lumps(6.5, 9.0, 235) - 0.25, 0, 1) * np.clip(2.5 * down, 0, 1) + 0.10 * high * down ** 2

    out = 0.9 + swell + 0.07 * high + np.sqrt(np.clip(down * 5, 0, 1)) * (1.8 * lumps(3.4, 5.0, 231) + 0.9 * lumps(1.1, 2.6, 232) + 0.35 * lumps(0.4, 0.9, 233)) - 0.05 * high * down
    return away - out, z, top, below


def net(role, rows):
    """A surface from an array of points (down, across, 6), whose last three tell the material where it is."""
    index = np.arange(rows.shape[0] * rows.shape[1]).reshape(rows.shape[:2])
    faces = np.stack([index[1:, :-1], index[1:, 1:], index[:-1, 1:], index[:-1, :-1]], axis=-1).reshape(-1, 4)
    return role, rows.reshape(-1, 6).tolist(), faces.tolist()


def pour(step, left, right, seed, strength):
    """A fall, how white it is before build.strands() parts it, the foam it beats out of the pool, and its spray.
    It fans out on its way down."""
    parts = []
    across = np.linspace(left, right, max(int((right - left) / 0.25), 6))
    down = np.linspace(0, 1, 26)[:, None]
    x, t = np.broadcast_to(across, (26, len(across))), np.broadcast_to(down, (26, len(across)))
    wander = noise3(np.stack([x * 0.9 + 7, t * 3, np.full(x.shape, seed + 0.5)], axis=-1).reshape(-1, 3), 241).reshape(x.shape) - 0.5
    # It hugs the lobes of the rock, but a strong one shoots clear of them.
    drop = float(np.mean(barriers(across)[step][1] - level(across, barriers(across)[step][0] - 1.0)))
    fan = (0.03 + 0.08 * strength) * drop / (right - left) * 2
    fanned = x + (x - (left + right) / 2) * fan * t ** 0.8
    rock, z, top, below = tufa(step, fanned, 0.96 * t)
    high = top - below
    y = np.minimum(rock, np.minimum.accumulate(rock, axis=0) + 0.5) - 0.12 - 0.25 * strength * np.sqrt(t)
    y = np.where(t < 0.02, y + 1.2, y)
    z = np.maximum(z, below + 0.02) + 0.06
    side = np.minimum(x - left, right - x) + 0.9 * wander
    white = np.clip(side / min(1.0, 0.35 * (right - left)), 0, 1) * (0.58 + 0.40 * strength + 0.5 * wander)
    # Smooth and clear where it bends over the brim, broken up lower down.
    white = white * np.clip(0.55 + 4 * t, 0, 1)
    parts.append(net("fall", np.stack([fanned + 0.5 * wander * t, y, z, x, high * t, white], axis=-1)))
    reach = (3.0 + 1.1 * high[0]) * (0.5 + 0.7 * strength)
    far = np.linspace(0, 1, 9)[:, None]
    x, f = np.broadcast_to(across, (9, len(across))), np.broadcast_to(far, (9, len(across)))
    foam = np.clip(side[-1] + 0.5, 0, 1) * (1.10 * (1 - f) ** 1.6 - 0.02) * (0.6 + 0.4 * strength)
    spread = x + (x - (left + right) / 2) * (fan + 0.35 * f)
    parts.append(net("foam", np.stack([spread, y[-1] + 0.6 - reach * f, below[0] + 0.05 + 0.10 * (1 - f), 1.3 * x, 60 + 3.5 * reach * f, foam], axis=-1)))
    if high.mean() > 3 and right - left > 2:
        up = np.linspace(1, 0, 7)[:, None]
        left, right = (left + right) / 2 + (np.array([left, right]) - (left + right) / 2) * (1 + fan)
        wide = np.linspace(left - 1.5, right + 1.5, 14)
        x, u = np.broadcast_to(wide, (7, 14)), np.broadcast_to(up, (7, 14))
        ends = np.clip(np.minimum(x - left + 1.5, right + 1.5 - x) / 2.5, 0, 1)
        parts.append(net("spray", np.stack([x, np.full(x.shape, y[-1].min() - 0.5), below.mean() + u * (1.5 + 0.65 * high.mean()), x, 8 * u, 0.95 * strength * ends * (1 - u) ** 1.4], axis=-1)))
    return parts


def view(box):
    """The parts that the ground cannot hold: water, falls, the tufa behind them and the boardwalk."""
    parts, dice = [], random.Random(5)

    def quad(role, corners):
        parts.append((role, [(float(a), float(b), float(c)) for a, b, c in corners], [(0, 1, 2, 3)]))

    across = np.arange(-150.0, 150.1, 2.0)
    steps = barriers(across)
    edges = [(np.full(across.shape, 55.0), np.zeros(across.shape))] + steps + [(np.full(across.shape, 420.0), None)]
    share = np.linspace(0, 1, 25)[:, None]
    for number, ((near, high), (far, _)) in enumerate(zip(edges, edges[1:])):
        x, s = np.broadcast_to(across, (25, len(across))), 1 - share
        y = near + (far + 0.5 - near) * s
        # Pale lime lies near the brims, under the falls and along the shores; in between it is deep.
        shore = 50 + 0.11 * y - np.abs(x)
        shallow = np.exp(-(far - y) / 9) + (0.8 * np.exp(-(y - near) / 5) if number else 0) + np.exp(-np.maximum(shore, 0) / 8)
        rows = np.stack([x, y, np.broadcast_to(high, x.shape), x, y, np.clip(shallow, 0, 1)], axis=-1)
        role, points, faces = net("pool", rows)
        # The rock climbs from the ledges to the high drop, and no water stands on it.
        stands = np.tile(np.abs(np.diff(high)) <= 0.5, 24)
        parts.append((role, points, [face for face, kept in zip(faces, stands) if kept]))
    for step in range(5):
        x = np.broadcast_to(np.arange(-90.0, 90.0, 0.3), (30, 600))
        down = np.broadcast_to(np.linspace(0, 1, 30)[:, None], x.shape)
        y, z, top, below = tufa(step, x, down)
        parts.append(net("tufa", np.stack([x, y, z, x, z - top, z - below], axis=-1)))
        # Its brim runs back to the bushes.
        back = np.stack([x[0], y[0] + 2.5, z[0] - 0.15, x[0], z[0] - top[0], z[0] - below[0]], axis=-1)
        parts.append(net("tufa", np.stack([back, np.stack([x[0], y[0], z[0], x[0], z[0] - top[0], z[0] - below[0]], axis=-1)])))
    for number, (step, left, right) in enumerate(FALLS):
        parts += pour(step, left, right, number, dice.uniform(0.6, 1.0))
    # Between them it trickles everywhere.
    for number in range(75):
        step = dice.choice((0, 0, 0, 1, 1, 2, 3, 3, 4))
        left, wide = dice.uniform(-60, 56), dice.uniform(0.5, 1.9)
        if step in (1, 2) and left > -9 or -9 < left < 6:
            continue
        parts += pour(step, left, left + wide, 40 + number, dice.uniform(0.1, 0.55))
    bushes = []
    for step in range(5):
        for x in np.arange(-75, 75, 0.55):
            if step in (1, 2) and x > 4 or flowing(step, x):
                continue
            away = float(barriers(x)[step][0])
            bushes.append((float(x), away + dice.uniform(0.3, 5.0), dice.choice((0.5, 0.7, 0.9, 1.3, 1.8, 2.8))))
    # A thicket hides where the ledges climb to the high drop.
    for _ in range(330):
        x, y = dice.uniform(-8, 5), dice.uniform(158, 250)
        if y > float(barriers(x)[0][0]) + 0.5:
            bushes.append((x, y, dice.uniform(0.8, 3.4)))
    # Others hold on to the face of the tufa, the most under the brim, and hang over it.
    for _ in range(620):
        step, x = dice.choice((0, 0, 0, 0, 1, 2, 3, 3, 4)), dice.uniform(-62, 60)
        if step in (1, 2) and x > -8 or flowing(step, x):
            continue
        y, z, _, below = (float(v[0]) for v in tufa(step, np.array([x]), np.array([dice.random() ** 1.7 * 0.85])))
        if z > below + 0.8:
            bushes.append((x, y + 0.15, dice.uniform(0.35, 1.25), z - 0.3))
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
