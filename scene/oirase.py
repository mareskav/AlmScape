"""The Oirase stream: rapids over small steps, mossy boulders and leaning trunks in a wooded ravine.

The camera looks up the stream, so x is metres to its right and y ahead of it; heights are above the water nearest to it.
"""
import math
import random

import numpy as np

from beaches import granite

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
        found = found + high * np.clip((y - lip) / 0.8 + 0.5, 0, 1)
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


def view():
    """The parts that the ground cannot hold: the water, boulders, trunks and bushes."""
    parts, dice = [], random.Random(7)

    def quad(role, corners):
        parts.append((role, [(float(a), float(b), float(c)) for a, b, c in corners], [(0, 1, 2, 3)]))

    # The water as a fine net of triangles, cut along the edge of the foam so that the edge is smooth: white below
    # the lips of the steps and in streaks that run downstream, dark between them.
    def white(u, y):
        below = 0.0
        for n, (away, _) in enumerate(STEPS):
            lip = away + 2.2 * float(waves(u, 0.0, n))
            if y < lip + 0.5:
                below = max(below, math.exp(-max(lip - y, 0) / 3.0))
        streak = 0.6 * float(waves(u * 2.6, y * 0.35, 3)) + 0.4 * float(waves(u * 6.1, y * 1.1, 8))
        threads = max(float(waves(u * 7.5, y * 0.9, 6)), float(waves(u * 4.3, y * 0.5, 1)))
        return max(below * 0.75 + streak + 0.12 * float(waves(u * 9, y * 3.1, 4)) - 0.16, threads - 0.46)

    def cut(corners):
        """A triangle of (u, y, whiteness) as the piece of it that is foam and the piece that is not."""
        foamy, dark = [], []
        for here, after in zip(corners, corners[1:] + corners[:1]):
            (foamy if here[2] > 0 else dark).append(here)
            if (here[2] > 0) != (after[2] > 0):
                t = here[2] / (here[2] - after[2])
                between = tuple(p + (q - p) * t for p, q in zip(here, after))
                foamy.append(between)
                dark.append(between)
        return ("fall", foamy), ("brook", dark)

    ys = np.concatenate([np.arange(2.0, 45.0, 0.2), np.arange(45.0, 150.5, 0.5)])
    for start, stop, across in ((2.0, 45.0, 80), (45.0, 150.0, 40)):
        rows = [[(u, float(y), white(u, float(y))) for u in (float(half_width(y) + 2.5) * (2 * i / across - 1) for i in range(across + 1))]
                for y in ys[(ys >= start) & (ys <= stop)]]
        for near, far in zip(rows, rows[1:]):
            for i in range(across):
                for triangle in ([near[i], near[i + 1], far[i + 1]], [near[i], far[i + 1], far[i]]):
                    for role, piece in cut(triangle):
                        if len(piece) > 2:
                            parts.append((role, [(float(middle(y)) + u, float(y), float(level(y, u))) for u, y, _ in piece],
                                          [tuple(range(len(piece)))]))

    points, faces = ball(4)

    def boulder(role, x, y, z, half, high, seed):
        rock = granite(points, (half, half * dice.uniform(0.7, 1.1), high / 0.62), seed)
        turn = dice.uniform(0, math.pi)
        c, s = math.cos(turn), math.sin(turn)
        parts.append((role, [(float(x + p[0] * c - p[1] * s), float(y + p[0] * s + p[1] * c), float(z + p[2])) for p in rock], faces))

    def foam(x, y, half):
        """The wake of a boulder, towards the camera."""
        for _ in range(26):
            back = dice.random() ** 1.5 * half * 3.0
            px = x + dice.uniform(-1, 1) * half * (1.3 - back / (half * 4))
            py = y - back + half * 0.5
            z = float(level(py, px - float(middle(py)))) + 0.09
            long, thin = dice.uniform(0.3, 1.0), dice.uniform(0.06, 0.18)
            quad("fall", [(px - thin, py, z), (px, py - long, z), (px + thin, py, z), (px, py + long, z)])

    for number, (y, aside, half, high) in enumerate(ROCKS):
        x = float(middle(y)) + aside
        boulder("moss", x, y, float(level(y, aside)), half, high, 300 + number)
        foam(x, y, half)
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

    def limb(start, end, thick, thin, bend):
        """A trunk or bough that tapers and is bowed."""
        start, end = np.array(start, dtype=float), np.array(end, dtype=float)
        ring, rings = 9, 7
        vertices = []
        for k in range(rings):
            t = k / (rings - 1)
            centre = start + (end - start) * t + np.array(bend) * math.sin(math.pi * t)
            r = thick + (thin - thick) * t ** 0.7
            vertices += [(float(centre[0] + r * math.cos(a)), float(centre[1] + r * math.sin(a)), float(centre[2]))
                         for a in (j * math.tau / ring for j in range(ring))]
        sides = [(k * ring + j, k * ring + (j + 1) % ring, (k + 1) * ring + (j + 1) % ring, (k + 1) * ring + j)
                 for k in range(rings - 1) for j in range(ring)]
        parts.append(("bark", vertices, sides))

    def tree(x, y, foot, thick, tall, lean):
        top = (x + lean, y + dice.uniform(-1, 1), foot + tall)
        limb((x, y, foot - 0.5), top, thick, thick * 0.35, (dice.uniform(-0.8, 0.8), 0, 0))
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
    parts.append(("shrub", bushes, []))
    return [(0.0, 0.0, 0.0, parts, BASE)]
