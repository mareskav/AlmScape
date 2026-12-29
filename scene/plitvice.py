"""The Plitvice lakes from the rim of their canyon: pools one above another and the falls between them.

The camera looks north, so x is metres to its right and y ahead of it; heights are above the lowest pool.
"""
import math

import numpy as np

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
    bare = np.where(dry, np.clip(0.25 + 1.4 * steep * (0.55 + 1.6 * fine) - 0.2, 0, 1), 0.75)
    woods = np.where(dry, np.clip(1.25 - 1.3 * steep + 2.2 * (fractal(x, y, 30, 4, 203) - 0.5), 0, 1), 0.0)
    # Bushes on the barriers between the falls, none in front of the view.
    for away, _ in barriers(x):
        brink = (y - away > 0.5) & (y - away < 6) & (into <= 0)
        tuft = brink & (fractal(x, y, 11, 3, 204) > 0.62)
        woods, z = np.where(tuft, 0.35, woods), np.where(brink, water + 0.3 + 1.2 * np.maximum(fine, 0), z)
        bare = np.where(brink, 0.45, bare)
    woods = woods * np.clip((np.hypot(x * 1.6, y) - 70) / 60 + np.clip((np.abs(x) - 0.34 * y) / 12, 0, 1), 0, 1)
    return BASE + z, woods, bare


# Where water comes over a step: (step, from, to) in metres right of the camera.
FALLS = [(0, -52, -47), (0, -41, -30), (0, -23, -20), (0, -14, -9),
         (1, -55, -43), (1, -36, -33), (1, -27, -16), (1, -10, -6),
         (2, -48, -40), (2, -31, -22), (2, -17, -13),
         (0, 8, 11), (0, 15, 27), (0, 31, 36), (0, 39, 41), (0, 45, 50),
         (3, -58, -44), (3, -30, -26), (3, -12, 4), (3, 18, 24), (3, 36, 52),
         (4, -40, -22), (4, -4, 2), (4, 14, 34)]


def view(box):
    """The parts that the ground cannot hold: water, falls and the boardwalk."""
    parts = []

    def quad(role, corners):
        parts.append((role, [(float(a), float(b), float(c)) for a, b, c in corners], [(0, 1, 2, 3)]))

    across = np.arange(-150.0, 150.1, 2.0)
    steps = barriers(across)
    edges = [(np.full(across.shape, 55.0), np.zeros(across.shape))] + steps + [(np.full(across.shape, 420.0), None)]
    for (near, high), (far, _) in zip(edges, edges[1:]):
        for i in range(len(across) - 1):
            a, b = across[i], across[i + 1]
            if abs(high[i + 1] - high[i]) > 0.5:
                continue        # the rock climbs from the ledges to the high drop, and no water stands on it
            h = 0.5 * (high[i] + high[i + 1])
            quad("pool", [(a, near[i], h), (b, near[i + 1], h), (b, far[i + 1] + 0.5, h), (a, far[i] + 0.5, h)])
    for number, (step, left, right) in enumerate(FALLS):
        pieces = max(int((right - left) / 1.2), 2)
        xs = np.linspace(left, right, pieces + 1)
        away, top = barriers(xs)[step]
        below = level(xs, away - 1.0)
        out = 1.6 + 0.12 * (top - below) + 0.7 * np.sin(xs * 1.9 + number)      # thrown clear of the rock
        middle = 0.5 * (left + right)
        lip = [1.0 - 0.6 * (i in (0, pieces)) for i in range(pieces + 1)]       # thinner at its sides
        for i in range(pieces):
            def at(j, t):
                # It spreads as it falls, and its sides are never quite straight.
                sway = 0.16 * t * (xs[j] - middle) + 0.45 * math.sin(7 * t + 2.3 * number + 0.8 * j) * t ** 0.5
                return xs[j] + sway, away[j] - 0.3 - out[j] * lip[j] * math.sqrt(t), top[j] + 0.25 - (top[j] + 0.25 - below[j]) * t ** 1.4
            for k in range(5):
                quad("fall", [at(i, (k + 1) / 5), at(i + 1, (k + 1) / 5), at(i + 1, k / 5), at(i, k / 5)])
            # The foam it beats out of the pool below.
            foot = [at(i, 1.0), at(i + 1, 1.0)]
            quad("fall", [(foot[0][0], foot[0][1] - 1.8 - (i % 3), foot[0][2] + 0.12), (foot[1][0], foot[1][1] - 1.8 - ((i + 1) % 3), foot[1][2] + 0.12),
                          (foot[1][0], foot[1][1] + 0.5, foot[1][2] + 0.12), (foot[0][0], foot[0][1] + 0.5, foot[0][2] + 0.12)])
    # The wooden walk along the right shore, and people on it.
    walk = [(44.0, 100.0), (38.0, 118.0), (43.0, 136.0), (52.0, 150.0), (56.0, 162.0)]
    for (x0, y0), (x1, y1) in zip(walk, walk[1:]):
        quad("thatch", [(x0, y0, 0.7), (x0 + 2.6, y0, 0.7), (x1 + 2.6, y1, 0.7), (x1, y1, 0.7)])
        quad("thatch", [(x0, y0, 0.2), (x1, y1, 0.2), (x1, y1, 0.7), (x0, y0, 0.7)])
    for x, y, coat in ((40.3, 114.0, "brick"), (39.9, 116.0, "white"), (45.0, 140.0, "window"), (50.5, 148.0, "brick")):
        parts.append(box("window", x, x + 0.5, y, y + 0.35, 0.7, 1.5))
        parts.append(box(coat, x - 0.05, x + 0.55, y - 0.03, y + 0.38, 1.5, 2.2))
        parts.append(box("plaster", x + 0.1, x + 0.4, y + 0.02, y + 0.32, 2.2, 2.55))
    return [(0.0, 0.0, 0.0, parts, BASE)]
