"""The Oirase stream: rapids over small steps, mossy boulders and leaning trunks in a wooded ravine.

The camera looks up the stream, so x is metres to its right and y ahead of it; heights are above the water nearest to it.
"""
import math
import random

import numpy as np

from beaches import granite, noise3

BASE = 250.0      # metres above sea level of the water in front
STEPS = ((15, 0.45), (25, 0.35), (34, 0.50), (47, 0.30), (59, 0.45), (76, 0.40), (96, 0.55))   # (ahead, height)


def middle(y):
    """Where the middle of the stream runs."""
    y = np.asarray(y, dtype=float)
    return -1.5 + 4.5 * np.sin(y / 21) + 1.6 * np.sin(y / 8.5 + 1.0) - 1.3 + 7.0 * np.clip((y - 55) / 60, 0, 1)


def half_width(y):
    return 6.0 + 1.6 * np.sin(np.asarray(y, dtype=float) / 13 + 2.0)


def waves(x, y, seed):
    """A smooth wander between -1 and 1, the same every time."""
    return (np.sin(x * 1.3 + y * 0.31 + seed) + np.sin(x * 0.47 - y * 0.83 + 2.1 * seed) + np.sin(x * 2.9 + y * 0.17 + 5.3 * seed)) / 3


def level(y, aside=0.0):
    """The height of the water; the lips of the steps run crooked across the stream."""
    y = np.asarray(y, dtype=float)
    found = 0.006 * y
    for number, (away, high) in enumerate(STEPS):
        lip = away + 2.2 * waves(aside, 0.0, number)
        over = np.clip((y - lip) / 0.9 + 0.5, 0, 1)
        found = found + high * over * over * (3 - 2 * over)
    return found


def terrain(x, y, fractal):
    """Heights above sea level, the share of woods and of bare rock."""
    rough = fractal(x, y, 13, 4, 211) - 0.5
    fine = fractal(x, y, 2.6, 4, 212) - 0.5
    out = np.abs(x - middle(y)) - half_width(y) + 2.6 * rough      # beyond the water's edge
    water = level(y, x - middle(y))
    bank = 0.2 + 0.9 * np.clip(out / 2.5, 0, 1) + 0.28 * np.maximum(out - 3, 0) + 0.45 * np.maximum(out - 17, 0)
    z = np.where(out > 0, water + np.minimum(bank, 34) + 1.6 * rough * np.clip(out / 4, 0, 1) + 0.5 * fine, water - 0.6)
    z = np.maximum(z, water + np.minimum(0.55 * (y - 118 - 30 * rough), 60))     # the ravine turns away behind
    bare = np.where(out > 0, np.clip(0.75 - out / 4 + 1.5 * fine, 0, 1), 0.7)
    bare = bare * np.clip((85 - y) / 15, 0, 1)
    woods = np.clip((out - 3) / 4 + 1.5 * (fractal(x, y, 18, 4, 213) - 0.5), 0, 1)
    woods = np.maximum(woods, np.clip((y - 98) / 8, 0, 1))
    woods = woods * np.clip((np.hypot(x, y) - 20) / 10, 0, 1)        # closer by, the trunks and the trees of the screen
    return BASE + z, woods, bare


def ball(times):
    """The points and triangles of a unit ball."""
    t = (1 + 5 ** 0.5) / 2
    points = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t),
              (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    faces = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6),
             (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    for _ in range(times):
        halves, finer = {}, []

        def half(a, b):
            key = (min(a, b), max(a, b))
            if key not in halves:
                halves[key] = len(points)
                points.append(tuple((p + q) / 2 for p, q in zip(points[a], points[b])))
            return halves[key]

        for a, b, c in faces:
            ab, bc, ca = half(a, b), half(b, c), half(c, a)
            finer += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        faces = finer
    points = np.array(points, dtype=float)
    return points / np.linalg.norm(points, axis=1)[:, None], faces


# Boulders that have their place: (ahead, right of the middle, half width, height above the water).
ROCKS = ((21, 1.6, 1.0, 1.0), (11, -4.6, 1.5, 1.0), (14, 4.9, 1.2, 0.8), (31, -2.6, 1.2, 1.0), (37, 2.8, 1.7, 1.3),
         (46, -0.5, 0.9, 0.7), (58, 2.0, 1.3, 1.0), (8, 5.6, 1.6, 1.1), (27, -5.0, 1.8, 1.4))


def whiteness(u, y, rocks):
    """How much of the water is foam, before the fine pattern of build.flow(): white below the lips of the steps and in
    the wakes of the boulders, at (right of the middle, ahead, half width), darker where it runs smoothly."""
    white = 0.17 + 0.22 * waves(u * 1.1, y * 0.22, 3)
    for number, (away, high) in enumerate(STEPS):
        after = away + 2.2 * waves(u, 0.0, number) + 0.5 - y
        white = np.maximum(white, np.where(after > 0, (0.62 + 0.6 * high) * np.exp(-after / (3.4 + 1.6 * waves(u * 1.7, 0.0, number + 9))), 0))
    for aside, away, half in rocks:
        after = away + 0.7 * half - y
        wide = 1.15 * half + 0.10 * np.maximum(after, 0)
        white = np.maximum(white, np.where(after > 0, 0.75 * np.exp(-((u - aside) / wide) ** 2 - after / (3.2 * half)), 0))
    return white


def water(rocks):
    """The surface, as a net whose points also say how far they are from the middle and how white the water is there."""
    ahead = np.concatenate([np.arange(2.0, 45.0, 0.15), np.arange(45.0, 150.5, 0.5)])[:, None]
    u = (half_width(ahead) + 2.5) * np.linspace(-1, 1, 141)
    # The rows follow the lips, or the steps would show the squares of the net.
    aside = np.stack([2.2 * waves(u, 0.0, number) for number in range(len(STEPS))])
    at = np.clip(np.interp(ahead, [away for away, _ in STEPS], range(len(STEPS))), 0, len(STEPS) - 1.001)
    low = at.astype(int)
    y = ahead + (np.take_along_axis(aside, np.broadcast_to(low, u.shape)[None], 0)[0] * (1 - at + low)
                 + np.take_along_axis(aside, np.broadcast_to(low + 1, u.shape)[None], 0)[0] * (at - low))
    white = whiteness(u, y, rocks)
    # It heaves over what lies on the bed.
    z = level(y, u) + 0.07 * waves(u * 1.9, y * 1.3, 4) + 0.04 * waves(u * 4.7, y * 2.6, 5)
    points = np.stack([middle(y) + u, y, z, u, y, white], axis=-1).reshape(-1, 6).tolist()
    index = np.arange(u.size).reshape(u.shape)
    faces = np.stack([index[:-1, :-1], index[:-1, 1:], index[1:, 1:], index[1:, :-1]], axis=-1).reshape(-1, 4).tolist()
    return "stream", points, faces


def view():
    """The parts that the ground cannot hold: the water, boulders, trunks and bushes."""
    parts, dice, rocks = [], random.Random(7), []

    points, faces = ball(4)

    def boulder(role, x, y, z, half, high, seed):
        rock = granite(points, (half, half * dice.uniform(0.7, 1.1), high / 0.62), seed)
        # Broken and pitted, where the granite of a beach is polished.
        rock = rock * (1 + 0.34 * (noise3(rock * 1.1 / half + 5, seed) - 0.5) + 0.18 * (noise3(rock * 3.1 / half + 11, seed) - 0.5)
                       + 0.07 * (noise3(rock * 8.3 / half + 17, seed) - 0.5))[:, None]
        rocks.append((float(x - middle(y)), float(y), half))
        turn = dice.uniform(0, math.pi)
        c, s = math.cos(turn), math.sin(turn)
        # Each point knows how high it is above the stream, which keeps the foot of the rock wet and bare.
        px, py, pz = x + rock[:, 0] * c - rock[:, 1] * s, y + rock[:, 0] * s + rock[:, 1] * c, z + rock[:, 2]
        parts.append((role, np.stack([px, py, pz, px, py, pz - level(y, x - middle(y))], axis=-1).tolist(), faces))

    for number, (y, aside, half, high) in enumerate(ROCKS):
        x = float(middle(y)) + aside
        boulder("moss", x, y, float(level(y, aside)), half, high, 300 + number)
    # Any number of them along both edges, mossy, and a few bare and wet.
    seed = 320
    for side in (-1, 1):
        y = 5.0
        while y < 110:
            for _ in range(2):
                half = dice.uniform(0.35, 1.25)
                x = float(middle(y) + side * (half_width(y) + dice.uniform(-1.2, 1.6)))
                boulder("moss" if dice.random() < 0.75 else "wet", x, y + dice.uniform(-1, 1),
                        float(level(y)) + dice.uniform(-0.1, 0.35), half, half * dice.uniform(0.6, 0.95), seed)
                seed += 1
            y += dice.uniform(1.4, 2.6)
    parts.append(water(rocks))

    def limb(start, end, thick, thin, bend, foot=False):
        """A trunk or bough that tapers and is bowed."""
        start, end = np.array(start, dtype=float), np.array(end, dtype=float)
        ring, rings = 18, 16
        vertices, seed = [], dice.uniform(0, 9)
        for k in range(rings):
            t = k / (rings - 1)
            centre = start + (end - start) * t + np.array(bend) * math.sin(math.pi * t)
            r = thick + (thin - thick) * t ** 0.7
            up = float(centre[2] - start[2])
            # Its roots spread at the foot, and no trunk is quite round.
            flare = 0.9 * math.exp(-up / (3.0 * thick)) if foot else 0.0
            for j in range(ring + 1):
                a = j * math.tau / ring
                out = r * (1 + 0.10 * math.sin(2 * a + seed + 3 * t) + 0.05 * math.sin(5 * a + 7 * t + seed) + flare * (0.6 + 0.4 * math.sin(4 * a + seed)))
                vertices.append((float(centre[0] + out * math.cos(a)), float(centre[1] + out * math.sin(a)), float(centre[2]), a * thick + 10 * seed, up, up if foot else 9.0))
        ring += 1
        sides = [(k * ring + j, k * ring + j + 1, (k + 1) * ring + j + 1, (k + 1) * ring + j)
                 for k in range(rings - 1) for j in range(ring - 1)]
        parts.append(("bark", vertices, sides))

    def tree(x, y, foot, thick, tall, lean):
        top = (x + lean, y + dice.uniform(-1, 1), foot + tall)
        limb((x, y, foot - 0.5), top, thick, thick * 0.35, (dice.uniform(-0.8, 0.8), 0, 0), foot=True)
        for _ in range(3):
            t = dice.uniform(0.35, 0.85)
            here = (x + lean * t, y, foot + tall * t)
            reach = dice.uniform(2.0, 4.5) * (1 if lean >= 0 else -1) * (1 if dice.random() < 0.75 else -1)
            limb(here, (here[0] + reach, here[1] + dice.uniform(-1.5, 1.5), here[2] + dice.uniform(0.8, 2.6)),
                 thick * 0.32, 0.03, (0, 0, dice.uniform(0.2, 0.7)))

    for side in (-1, 1):
        y = 13.0
        while y < 100:
            out = dice.uniform(1.5, 9.0)
            x = float(middle(y) + side * (half_width(y) + out))
            tree(x, y, float(level(y)) + 0.5 + 0.25 * out, dice.uniform(0.11, 0.30), dice.uniform(8, 14), -side * dice.uniform(0.3, 3.5))
            y += dice.uniform(1.8, 4.2)
    tree(11.0, 16.0, 1.2, 0.55, 13.0, -1.6)      # the old one on the right

    bushes = []
    for _ in range(1100):
        y = dice.uniform(6, 110)
        side = dice.choice((-1, 1))
        x = float(middle(y) + side * (half_width(y) + dice.uniform(0.6, 11)))
        bushes.append((x, y, dice.uniform(0.4, 1.7)))
    # Ferns and grass down to the stones at the water, where the soil lay bare.
    for _ in range(1500):
        y = 6 + 70 * dice.random() ** 1.6
        x = float(middle(y) + dice.choice((-1, 1)) * (half_width(y) + dice.uniform(0.2, 7)))
        bushes.append((x, y, dice.uniform(0.18, 0.5)))
    # Undergrowth up the sides of the ravine and where it turns away, which were bare between the trees.
    for _ in range(900):
        y = dice.uniform(25, 115)
        x = float(middle(y) + dice.choice((-1, 1)) * (half_width(y) + dice.uniform(9, 34)))
        bushes.append((x, y, dice.uniform(0.8, 2.6)))
    for _ in range(700):
        bushes.append((dice.uniform(-45, 50), dice.uniform(105, 185), dice.uniform(1.5, 4.0)))
    parts.append(("shrub", bushes, []))
    return [(0.0, 0.0, 0.0, parts, BASE)]
