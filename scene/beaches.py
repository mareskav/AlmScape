"""The two tropical beaches, made by rules like the headland in build.py: where their shores, boulders and cliffs are,
and the shapes that no other view has, coconut palms and weathered granite.

Everything is measured in metres to the right of the camera and ahead of it.
"""
import math
import random

import numpy as np

# Anse Source d'Argent. The land lies left of the line, which has points of (ahead, right).
LAGOON = ((-80, 16), (0, 9.5), (14, 5.5), (30, 1.5), (50, -3), (80, -5), (105, 0), (128, 11), (150, 26), (166, 30), (180, 22), (205, 4),
          (260, -6), (330, 40), (390, 108), (440, 158), (475, 172), (505, 150), (560, 60), (1000, -200))
# Boulders of granite: right, ahead, half their width and depth, height above the sand or the bottom, turn.
BOULDERS = [
    # The great pile on the left, behind the first palms.
    (-20.5, 40, 6.6, 5.2, 9.2, 0.3), (-31, 47, 8.5, 7.5, 14.5, 1.1), (-14.0, 47, 4.4, 3.8, 6.0, 2.0), (-34, 33, 6.5, 6.5, 9.5, 0.7),
    (-12.2, 39.5, 2.3, 1.9, 2.3, 0.2), (-24, 30, 2.6, 2.2, 2.4, 1.4), (-15.4, 33.5, 1.3, 1.1, 1.0, 0.4), (-9.6, 45.5, 1.4, 1.2, 1.1, 1.9),
    # Behind it along the beach.
    (-20, 76, 7.0, 6.0, 9.5, 2.2), (-30, 88, 10, 8.5, 16.5, 0.5), (-12.5, 82, 4.0, 3.5, 4.4, 1.0), (-8.8, 77, 1.7, 1.4, 1.3, 0.0),
    # The point, whose boulders go on into the water.
    (-9, 122, 8.0, 7.0, 13.5, 1.7), (1, 130, 6.5, 6.0, 9.5, 0.4), (9, 138, 7.5, 6.0, 12.5, 2.6), (17, 141, 5.0, 4.4, 6.6, 0.9),
    (22, 148, 7.5, 6.0, 9.8, 1.3), (30, 153, 5.0, 4.0, 5.6, 0.1), (36, 155, 3.6, 3.0, 3.3, 2.1), (41, 152, 2.2, 1.7, 1.6, 0.6),
    (14, 129, 3.0, 2.4, 2.6, 0.3), (24, 139, 2.6, 2.2, 2.0, 1.1), (48, 158, 2.6, 2.0, 1.5, 2.9),
    # Low ones that the lagoon washes round.
    (13.5, 58, 1.9, 1.4, 0.95, 0.5), (16.6, 60.5, 1.1, 0.9, 0.6, 1.5), (11.2, 72, 1.3, 1.0, 0.7, 2.4), (31, 92, 2.7, 1.9, 1.35, 0.2),
    (35.5, 95, 1.5, 1.1, 0.8, 1.8), (52, 128, 2.4, 1.8, 1.2, 0.8),
]
# Palms on the beach: right, ahead, height. They lean out over the water, whatever stands farther back does not.
PALMS = {
    "ansesource": [(-9.0, 56, 13.5), (-7.5, 63, 11), (-11, 66, 15), (-8.5, 92, 13), (-10, 99, 16), (-6, 104, 12), (-3, 112, 14.5), (-16, 58, 17), (-19, 64, 14)],
    "kelingking": [(22, 236, 11), (30, 243, 13), (27, 231, 9), (88, 236, 12), (97, 243, 14), (104, 238, 10), (112, 250, 12)],
}

# Kelingking. The ridge that has the shape of a tyrannosaurus: right, ahead, height, half the width of its green back.
# It runs away from the camera, sags into a neck and rises to the head; the jaw is the last, low branch to the right.
RIDGE = ((2, -30, 122, 26), (0, 0, 119, 10), (-8, 40, 90, 5), (-20, 110, 62, 4), (-34, 190, 46, 4), (-48, 265, 62, 9),
         (-56, 330, 80, 16), (-57, 372, 97, 9), (-50, 398, 74, 14), (-38, 420, 34, 8), (-30, 436, 8, 3))
# The foot of the cliffs of the island, a closed line of (right, ahead).
CLIFFS = ((-90, -200), (-70, 6), (0, 14), (40, 45), (104, 130), (154, 215), (170, 290), (186, 352), (226, 420), (214, 505), (262, 590), (340, 670), (322, 790),
          (420, 900), (452, 1060), (600, 1210), (980, 1330), (1400, 1330), (1400, -200))
# The islet off its back, to the left, and two more along the far coast: right, ahead, radius, height.
STACKS = ((-150, 400, 34, 50), (300, 835, 13, 38), (240, 640, 9, 22))
# The line of the water along its beach: right, ahead.
SURF = ((-60, 318), (0, 306), (30, 290), (72, 281), (112, 287), (146, 306), (172, 340), (260, 460))


def to_line(u, v, points):
    """How far each point is from an open line."""
    off = np.full(u.shape, 1e9)
    for (u0, v0), (u1, v1) in zip(points, points[1:]):
        t = np.clip(((u - u0) * (u1 - u0) + (v - v0) * (v1 - v0)) / ((u1 - u0) ** 2 + (v1 - v0) ** 2), 0, 1)
        off = np.minimum(off, np.hypot(u - u0 - t * (u1 - u0), v - v0 - t * (v1 - v0)))
    return off


def within(u, v, points):
    """Metres into a closed line, less than 0 outside it."""
    odd = np.zeros(u.shape, dtype=bool)
    for (u0, v0), (u1, v1) in zip(points, points[1:] + points[:1]):
        if v0 != v1:
            odd ^= ((v0 > v) != (v1 > v)) & (u < (u1 - u0) * (v - v0) / (v1 - v0) + u0)
    return np.where(odd, 1, -1) * to_line(u, v, points + points[:1])


def noise3(p, seed):
    """Smooth noise in space, 0..1, for points of (n, 3)."""
    table = np.random.default_rng(seed).random((64, 64, 64))
    cell = np.floor(p).astype(int)
    f = p - cell
    f = f * f * (3 - 2 * f)
    total = 0.0
    for corner in range(8):
        step = np.array([corner & 1, corner >> 1 & 1, corner >> 2 & 1])
        i, j, k = ((cell + step) % 64).T
        total = total + table[i, j, k] * np.prod(np.where(step, f, 1 - f), axis=1)
    return total


def granite(vertices, half, seed):
    """Weathers the points of a unit ball to a boulder of the given half width, half depth and height, in metres: worn
    faces and edges, a split or two, and the deep flutes that the rain has worn down its sides."""
    dice = np.random.default_rng(seed)
    n = vertices / np.linalg.norm(vertices, axis=1)[:, None]
    # Flattened by planes, whose edges the weather has rounded off.
    away = np.full(len(n), 1.0)
    for _ in range(11):
        way = dice.normal(size=3) * (1, 1, 0.55)
        way /= np.linalg.norm(way)
        cut = dice.uniform(0.70, 0.95) / np.maximum(n @ way, 0.05)
        blend = np.clip(0.5 + 0.5 * (away - cut) / 0.13, 0, 1)
        away = away * (1 - blend) + cut * blend - 0.13 * blend * (1 - blend)
    away = away * (0.90 + 0.22 * noise3(n * 1.7 + 9, seed) + 0.05 * noise3(n * 5.1 + 3, seed + 1))
    p = n * away[:, None]
    p[:, 2] = np.sign(p[:, 2]) * np.abs(p[:, 2]) ** 0.85
    size = np.array([half[0], half[1], 0.62 * half[2]])
    p = p * size
    # Flutes: a wander round the boulder, so they are uneven, deepest on the steep sides below the shoulder.
    around = np.arctan2(p[:, 1], p[:, 0])
    ring = np.column_stack([np.cos(around), np.sin(around), 0.10 * p[:, 2] / size[2]])
    count = np.sqrt(half[0] * half[1])
    wave = noise3(ring * 1.35 * count + 20, seed + 2) * 0.65 + noise3(ring * 3.1 * count + 40, seed + 3) * 0.35
    groove = np.clip((0.50 - wave) / 0.22, 0, 1)
    groove = groove * groove * (3 - 2 * groove)
    side = np.clip(1.35 - np.abs(n[:, 2]) * 1.5, 0, 1) * (0.3 + 0.7 * noise3(n * 2.2 + 5, seed + 4))
    inward = 0.075 * count * groove * side
    p[:, :2] *= (1 - inward / np.maximum(np.hypot(p[:, 0], p[:, 1]), 0.3 * count))[:, None]
    # Its foot is in the ground.
    p[:, 2] += 0.38 * half[2]
    return p


def coconut(lean, fronds, seed, parts=20):
    """A coconut palm one unit high that leans along x: the points and faces of its trunk, and those of its crown."""
    dice = random.Random(seed)
    trunk, sides = [], 7
    rings = 14
    def axis(t):
        # It starts out aslant and then turns up to the light.
        return np.array([lean * (1 - (1 - t) ** 1.8), 0.02 * math.sin(3 * t + seed), 0.86 * t])
    for i in range(rings + 1):
        t = i / rings
        radius = 0.0095 + 0.014 * (1 - t) ** 6 + 0.003 * (1 - t)
        trunk += [tuple(axis(t) + (radius * math.cos(a), radius * math.sin(a), -0.03 * (i == 0))) for a in (2 * math.pi * k / sides for k in range(sides))]
    trunk_faces = [(i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k) for i in range(rings) for k in range(sides)]
    top, crown, faces = axis(1.0), [], []
    for f in range(fronds):
        # The young ones stand up, the old ones hang down along the trunk.
        age = (f + 0.5) / fronds
        around = f * 2.39996 + dice.uniform(-0.25, 0.25)
        rise = math.radians(74 - 112 * age + dice.uniform(-9, 9))
        long, droop = 0.36 * (0.72 + 0.36 * math.sin(math.pi * min(age + 0.2, 1))) * dice.uniform(0.9, 1.1), dice.uniform(1.1, 1.7)
        out, across = np.array([math.cos(around), math.sin(around), 0]), np.array([-math.sin(around), math.cos(around), 0])
        at, spine = np.array(top), []
        for i in range(parts + 1):
            tilt = rise - droop * (i / parts) ** 1.5
            way = out * math.cos(tilt) + np.array([0, 0, math.sin(tilt)])
            spine.append((at, way))
            at = at + way * long / parts
        for i in range(1, parts):
            (here, way), (there, _) = spine[i], spine[i + 1]
            t = i / parts
            reach = 0.105 * math.sin(math.pi * min(0.16 + 0.80 * t, 1)) ** 0.7
            for hand in (-1, 1):
                for half in (0, 0.5):
                    a = here + (there - here) * half
                    b = a + (there - here) * 0.36
                    tip = a + (across * hand * 0.72 + way * 0.62) * reach * dice.uniform(0.85, 1.1) - np.array([0, 0, reach * (0.55 + 0.35 * t)])
                    start = len(crown)
                    crown += [tuple(a), tuple(b), tuple(tip + (b - a) * 0.25), tuple(tip)]
                    faces.append((start, start + 1, start + 2, start + 3))
    return trunk, trunk_faces, crown, faces
