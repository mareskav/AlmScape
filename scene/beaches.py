"""The two tropical beaches, made by rules like the headland in build.py: where their shores, boulders and cliffs are,
and the shapes that no other view has, coconut palms and weathered granite. Also the ledges of the headland itself.

Everything is measured in metres to the right of the camera and ahead of it.
"""
import math
import random

import numpy as np

import spis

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


def kelingking_walls(ground):
    """The limestone of Kelingking, as (role, places, quads) in metres to the right, ahead and above the sea.

    The ground's own slopes are too coarse for it and only smear the paint, so walls of ledges and clefts stand a little
    outside them, undercut where the sea beats. ground(right, ahead) is the height of the land."""
    # Round the ridge: out along its right flank, about its end and back along the left one.
    axis = spis.lay(np.array(RIDGE, float), 8.0, 0.7)
    on = np.gradient(axis[:, :2], axis=0)
    on /= np.hypot(*on.T)[:, None]
    right = np.column_stack([on[:, 1], -on[:, 0]])
    turn = np.linspace(0.0, math.pi, 90)[1:-1, None]
    round_end = right[-1] * np.cos(turn) + on[-1] * np.sin(turn)
    at = np.concatenate([axis[:, :2], np.repeat(axis[-1:, :2], len(turn), 0), axis[::-1, :2]])
    way = np.concatenate([right, round_end, -right[::-1]])
    wide = np.concatenate([axis[:, 3], np.repeat(axis[-1, 3], len(turn)), axis[::-1, 3]])
    parts = face(ground, at, way, 0.8 * wide, wide + 36.0, 41)
    # The cliffs of the island, from the far coast to the bay, so that their faces look out to sea.
    coast = spis.lay(np.array(CLIFFS[3:16][::-1], float), 35.0, 0.9)
    on = np.gradient(coast, axis=0)
    on /= np.hypot(*on.T)[:, None]
    way = np.column_stack([on[:, 1], -on[:, 0]])
    parts += face(ground, coast - 42.0 * way, way, np.full(len(coast), 1.0), np.full(len(coast), 66.0), 53)
    return parts + [part for seed, one in enumerate(STACKS, 61) for part in stack(*one, seed)]


def ledges(ground, shore, seed):
    """The rock of a cold coast: blocks of tilted beds standing just outside the ground's slope, as
    (role, places, quads). shore is a line of (ahead, right) with the land on its left."""
    line = np.array([(right, ahead) for ahead, right in shore if 0 <= ahead <= 200], float)
    axis = spis.lay(line, 5.0, 0.35)
    # Its columns look the way of a much rounder line, or they would cross one another inland of every corner.
    on = np.gradient(spis.lay(line, 22.0, 0.35), axis=0)
    on /= np.hypot(*on.T)[:, None]
    way = np.column_stack([on[:, 1], -on[:, 0]])
    u = np.append(0.0, np.cumsum(np.hypot(*np.diff(axis, axis=0).T)))[:, None]
    origins = axis - 24.0 * way
    out = np.arange(0.0, 46.0, 0.35)
    places = origins[:, None] + way[:, None] * out[None, :, None]
    height = ground(places[..., 0], places[..., 1])
    # The walls stop at the first water beyond the top, or they would reach across it to every skerry.
    summit = out[np.argmax(np.where(out < 24.0, height, -np.inf), axis=1)]
    height = np.where(np.logical_or.accumulate((height < 0.2) & (out > summit[:, None]), axis=1), -1.0, height)
    # The highest ground from each distance outward: how far out the slope reaches at any height.
    height = np.maximum.accumulate(height[:, ::-1], axis=1)[:, ::-1]
    top = np.clip(12.0 + 0.9 * spis.rough(u[:, 0] / 7, 0.5, seed, 2), 0.5, np.maximum(height[:, 0], 0.5))
    z = -1.5 + np.linspace(0.0, 1.0, 46)[None] * (top[:, None] + 1.5)
    # The beds climb along the shore. Each reaches as far out as the ground does at its bottom, so it ends in a ledge.
    tilted = z + 0.22 * u + 0.8 * spis.rough(u / 11, z / 9, seed + 1, 2)
    chance = np.random.default_rng(seed)
    edges = np.cumsum(chance.uniform(0.8, 3.0, 256)) - 20.0
    bed = np.searchsorted(edges, tilted) - 1
    level = np.clip(z - (tilted - edges[bed]), 0.3, top[:, None])
    far = np.array([out[np.maximum(np.searchsorted(-height[c], -level[c], side="right") - 1, 0)] for c in range(len(axis))])
    far = np.mean([np.pad(far, ((2, 2), (0, 0)), mode="edge")[k:len(axis) + k] for k in range(5)], axis=0)
    # Joints cut every bed into blocks of its own width; some stand out and some have fallen.
    wide, luck = chance.uniform(1.8, 4.6, 64), chance.uniform(0.0, 1.0, (64, 64))
    block = np.floor((u + 13.7 * bed + 1.2 * spis.rough(z / 2.0, bed * 0.37, seed + 2)) / wide[bed % 64]).astype(int)
    share = luck[bed % 64, block % 64]
    cleft = np.maximum(1 - np.abs(spis.rough((u - 0.35 * z) / 3.6, z / 24, seed + 4, 2)) / 0.10, 0)
    stand = (1.8 + np.where(share < 0.14, -1.5, 2.4 * share - 1.3) + 0.3 * spis.rough(np.floor(tilted / 0.55) * 0.71, u / 2.5, seed + 3)
             + 0.25 * spis.rough(u / 1.2, z, seed + 5, 3) + 0.8 * spis.rough(u / 15, z / 14, seed + 6, 2) - 1.0 * cleft)
    front = np.dstack([origins[:, None] + way[:, None] * (far + np.maximum(stand, 0.25))[:, :, None], z])
    back = origins + way * np.maximum(far[:, -1] - 2.0, 0.0)[:, None]
    return [walled(front, np.column_stack([back, ground(back[:, 0], back[:, 1]) - 0.15]), u, z, "schist")]


def surge(z, share):
    """What the sea has done to a face at these heights: a notch eaten in at the waterline, with a lip over it."""
    return share * (np.exp(-((z - 6.0) / 2.0) ** 2) - 4.5 * np.exp(-((z - 1.6) / 2.0) ** 2))


def face(ground, origins, ways, crest, reach, seed):
    """A wall over the ground's slope along columns that look the ways from their origins; crest is how far from the
    origin its top edge is, reach how far out its foot may be."""
    n, step = len(origins), 0.4
    out = np.arange(0.0, reach.max(), step)
    places = origins[:, None] + ways[:, None] * out[None, :, None]
    # The highest ground from each distance outward: how far out the slope reaches at any height.
    height = np.where(out[None] <= reach[:, None], ground(places[..., 0], places[..., 1]), 0.0)
    height = np.maximum.accumulate(height[:, ::-1], axis=1)[:, ::-1]
    top = np.maximum(height[np.arange(n), (crest / step).astype(int)], 1.0)
    rows = np.linspace(0.0, 1.0, int((top.max() + 3.0) / 0.6) + 1)
    z = -3.0 + rows[None] * (top[:, None] + 3.0)
    # Below six metres the wall goes straight down, whatever the ground does.
    level = np.minimum(np.maximum(z, 6.0), top[:, None])
    far = np.array([out[np.maximum(np.searchsorted(-height[c], -level[c], side="right") - 1, 0)] for c in range(n)])
    # Widened before it is smoothed, so no rib of the ground sticks through.
    far = np.max([np.pad(far, ((3, 3), (0, 0)), mode="edge")[k:n + k] for k in range(7)], axis=0)
    far = np.mean([np.pad(far, ((3, 3), (0, 0)), mode="edge")[k:n + k] for k in range(7)], axis=0)
    middle = origins + ways * far[:, [far.shape[1] // 2]]
    u = np.append(0.0, np.cumsum(np.hypot(*np.diff(middle, axis=0).T)))[:, None]
    # In the bay it stands on the sand, out of the reach of the waves.
    foot = origins + ways * far[:, :1]
    shore = np.interp(foot[:, 0], *zip(*SURF))
    sea = ~((foot[:, 0] > -40) & (foot[:, 0] < 200) & (foot[:, 1] < shore))
    sea = np.convolve(np.pad(sea.astype(float), 12, mode="edge"), np.full(25, 0.04), "valid")[:, None]
    stand = (2.8 + 0.8 * spis.broken(u, z, seed) + 2.2 * spis.rough(u / 23, z / 75, seed + 7, 2)
             # Bands of harder rock stick out all along.
             + 0.9 * spis.rough(np.floor((z + 0.12 * u) / 6.5) * 0.83, u / 26, seed + 8))
    stand = np.maximum(stand, 1.5) + surge(z, sea)
    front = origins[:, None] + ways[:, None] * (far + stand)[:, :, None]
    front = np.dstack([front, z])
    back = origins + ways * np.maximum(far[:, -1] - 6.0, 0.0)[:, None]
    behind = np.minimum(ground(back[:, 0], back[:, 1]), top) + 0.3
    # Scrub hangs over the top edge and holds on to the ledges, in patches with bare rock between.
    chance = np.random.default_rng(seed)
    green = spis.rough(u / 13, z / 11, seed + 9, 2) > 0.35
    column, row = np.nonzero((stand[:, :-1] - stand[:, 1:] > 0.25) & (z[:, 1:] > 9.0) & green[:, 1:])
    some = chance.choice(len(column), min(len(column), n), replace=False)
    column, row = column[some], row[some]
    rim = chance.integers(n, size=n // 3)
    places = np.concatenate([front[column, row, :2], front[rim, -1, :2] - ways[rim] * 1.5])
    heights = np.concatenate([z[column, row], top[rim]])
    sizes = np.concatenate([chance.uniform(1.0, 2.8, len(column)), chance.uniform(1.6, 3.6, len(rim))])
    bushes = ("shrub", np.column_stack([places, sizes, heights - 1.4]).tolist(), [])
    return [walled(front, np.column_stack([back, behind]), u, z), bushes]


def walled(front, back, u, z, role="limestone"):
    """A face of columns and rows with a lid from its top edge to the points behind."""
    lid = np.stack([front[:, -1], back], axis=1)
    facade = np.dstack([np.broadcast_to(u, z.shape), z, z])
    over = np.stack([facade[:, -1], facade[:, -1] + np.array([0.0, 4.0, 0.0])], axis=1)
    return spis.packed(role, spis.net(front, np.ones((len(z) - 1, z.shape[1] - 1), bool), facade),
                       spis.net(lid, np.ones((len(z) - 1, 1), bool), over))


def stack(right, ahead, radius, high, seed):
    """A rock alone in the sea, narrow at the waterline and uneven above it."""
    turns = np.linspace(0.5 * math.pi, 2.5 * math.pi, int(math.tau * radius / 0.5) + 1)
    around = (turns - turns[0]) * radius
    z = np.broadcast_to(np.linspace(-3.0, high, int((high + 3.0) / 0.5) + 1), (len(turns), int((high + 3.0) / 0.5) + 1))
    u = around[:, None]
    wide = radius * np.interp(z / high, (0.0, 0.12, 0.4, 0.62, 0.85, 1.0), (0.98, 0.94, 0.80, 0.84, 0.66, 0.52))
    size = 0.35 + radius / 28
    wide = (wide + size * spis.broken(u, z, seed) + 0.20 * radius * spis.rough(u / (0.9 * radius), z / (1.1 * high), seed + 7, 2)
            + surge(z, min(radius / 20, 1.0)))
    way = np.column_stack([np.cos(turns), np.sin(turns)])
    front = np.dstack([np.array([right, ahead]) + way[:, None] * wide[:, :, None], z])
    back = np.column_stack([np.array([right, ahead]) + 0.2 * radius * way, np.full(len(turns), high - 1.5)])
    # A tuft of forest on its head.
    chance = np.random.default_rng(seed)
    n = int(radius * radius / 9) + 6
    away, turn = 0.5 * radius * np.sqrt(chance.random(n)), chance.uniform(0, math.tau, n)
    places = np.array([right, ahead]) + away[:, None] * np.column_stack([np.cos(turn), np.sin(turn)])
    bushes = np.column_stack([places, chance.uniform(1.5, 2.5 + radius / 12, n), np.full(n, high - 2.4)])
    return [walled(front, back, u, z), ("shrub", bushes.tolist(), [])]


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


def weathered(vertices, half, seed):
    """A boulder as granite() makes it, each with a shape of its own, cut by sharp runnels from the crown, a split or
    two and a hollow at its foot. Also how deep in a cut every point lies, 0..1."""
    dice = np.random.default_rng(seed + 1000)
    p = granite(vertices, half, seed)
    n = vertices / np.linalg.norm(vertices, axis=1)[:, None]
    radius = math.sqrt(half[0] * half[1])
    # Some widen to the top and some narrow, and none is a clean ball.
    rise = np.clip(p[:, 2] / (0.62 * half[2]) - 0.6, -1.0, 1.0)
    p[:, :2] *= ((1 + dice.uniform(-0.18, 0.08) * rise) * (1 + 0.24 * (noise3(n * 1.4 + 31, seed + 5) - 0.5)))[:, None]
    p[:, 2] *= 1 + 0.20 * (noise3(n * 1.9 + 47, seed + 6) - 0.5)
    around = np.arctan2(p[:, 1], p[:, 0])
    ring = np.column_stack([np.cos(around), np.sin(around), 0.07 * p[:, 2] / half[2]])
    # Runnels: narrow, with sharp ridges between them, on some sides only.
    wave = noise3(ring * 2.4 * radius ** 0.6 + 60, seed + 7) + 0.08 * (noise3(n * 7.0 + 3, seed + 8) - 0.5)
    run = np.maximum(1 - np.abs(wave - 0.5) / 0.10, 0) * np.clip(1.5 - 1.5 * np.abs(n[:, 2] - 0.25), 0, 1)
    run *= np.clip(3.0 * noise3(n * 1.3 + 71, seed + 9) - 1.2, 0, 1)
    crack = 0.0
    for upright in (0.25, 1.6)[:1 + (dice.random() < 0.6)]:
        way = dice.normal(size=3) * (1, 1, upright)
        way /= np.linalg.norm(way)
        off = n @ way - dice.uniform(-0.35, 0.45) + 0.16 * (noise3(n * 2.8 + 13, seed + 10) - 0.5)
        crack = np.maximum(crack, np.maximum(1 - np.abs(off) / 0.032, 0))
    foot = np.exp(-((p[:, 2] - 0.15 - 0.10 * half[2]) / (0.10 * half[2])) ** 2) * (0.4 + noise3(n * 2.5 + 19, seed + 11))
    inward = radius * (0.060 * run + 0.040 * crack + 0.07 * foot)
    p[:, :2] *= (1 - inward / np.maximum(np.hypot(p[:, 0], p[:, 1]), 0.35 * radius))[:, None]
    return p, np.clip(np.maximum.reduce([0.7 * run, crack, 0.6 * foot]), 0, 1)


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
