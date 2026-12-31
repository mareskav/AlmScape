"""The Oirase stream: rapids over small steps, mossy boulders and leaning trunks in a wooded ravine.

The camera looks up the stream, so x is metres to its right and y ahead of it; heights are above the water nearest to it.
"""
import math
import random

import numpy as np
from mathutils import kdtree

from beaches import granite, noise3

BASE = 250.0      # metres above sea level of the water in front
STEPS = ((13.5, 0.34), (17, 0.26), (28, 0.55), (33, 0.22), (47, 0.48), (55, 0.25), (77, 0.55), (96, 0.35))   # (ahead, height)
CALM = 0.8        # metres a second where the bed is even


def middle(y):
    """Where the middle of the stream runs."""
    y = np.asarray(y, dtype=float)
    return -1.5 + 4.5 * np.sin(y / 21) + 1.6 * np.sin(y / 8.5 + 1.0) - 1.3 + 7.0 * np.clip((y - 55) / 60, 0, 1)


def half_width(y):
    return 6.0 + 1.6 * np.sin(np.asarray(y, dtype=float) / 13 + 2.0)


def waves(x, y, seed):
    """A smooth wander between -1 and 1, the same every time."""
    return (np.sin(x * 1.3 + y * 0.31 + seed) + np.sin(x * 0.47 - y * 0.83 + 2.1 * seed) + np.sin(x * 2.9 + y * 0.17 + 5.3 * seed)) / 3


def lips(u):
    """The drops of the steps as (ahead, height, length). They run crooked across the stream, and each breaks into two,
    of which now the one and now the other is the higher. The length is how far the water flies while it falls."""
    for number, (away, high) in enumerate(STEPS):
        lip = away + 1.5 * waves(u, 0.0, number) + 0.7 * waves(u * 2.1, 3.0, number + 40)
        share = np.clip(0.7 + 0.9 * waves(u * 0.8, 1.0, number + 20), 0.2, 1)
        long = 0.32 + 0.14 * waves(u * 1.4, 2.0, number + 30)
        yield lip, high * share, long
        yield lip - 1.5 - 0.9 * waves(u * 1.1, 4.0, number + 50), high * (1 - share), 1.3 * long


def level(y, aside=0.0):
    """The height of the water."""
    y = np.asarray(y, dtype=float)
    found = 0.006 * y
    for lip, high, long in lips(aside):
        over = np.clip((y - lip) / long + 0.5, 0, 1)
        # Round over the lip and ever steeper from there, down to a foot that it hits hard.
        found = found + high * (1 - (1 - over) ** 2)
    return found


def terrain(x, y, fractal):
    """Heights above sea level, the share of woods and of bare rock."""
    rough = fractal(x, y, 13, 4, 211) - 0.5
    fine = fractal(x, y, 2.6, 4, 212) - 0.5
    out = np.abs(x - middle(y)) - half_width(y) + 2.6 * rough      # beyond the water's edge
    water = level(y, x - middle(y))
    bank = 0.2 + 0.9 * np.clip(out / 2.5, 0, 1) + 0.28 * np.maximum(out - 3, 0) + 0.45 * np.maximum(out - 17, 0)
    z = np.where(out > 0, water + np.minimum(bank, 34) + 1.6 * rough * np.clip(out / 4, 0, 1) + 0.5 * fine,
                 water - 0.6 - 0.8 * np.clip(y / 3, 0, 1))       # under the bed; the eye stands on it, and stays where it is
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
placed = []       # all the rocks of the last view(): (right of the middle, ahead, half width)


ACROSS = np.linspace(-11, 11, 221)
ALONG = np.arange(1.0, 151.0, 0.05)


def currents(rocks):
    """For every place of ACROSS and ALONG: the streamline it is on, in metres right of the middle, how many seconds the
    water takes from there down to the eye, how white it is and how fast, in metres a second. The rocks are (right of the middle, ahead, half width)."""
    u, y = np.meshgrid(ACROSS, ALONG)
    height, step = level(y, u), ALONG[1] - ALONG[0]
    line, white, pace = u.copy(), np.zeros_like(u), np.empty_like(u)
    energy, foam = np.full(len(ACROSS), CALM ** 2), np.zeros(len(ACROSS))
    tail, air = 1.1 + 0.6 * waves(ACROSS * 1.7, 0.0, 9), np.zeros(len(ACROSS))
    for row in range(len(ALONG) - 1, -1, -1):
        # What falls gains speed and takes in air, and loses both again on the way to the next step.
        fallen = height[min(row + 1, len(ALONG) - 1)] - height[row]
        energy = energy + 11 * fallen - (energy - CALM ** 2) * step / 1.6
        # Over the lip it is still like glass; what it falls it pays for at the foot, where it boils up white.
        air = air + 7.0 * fallen
        beaten = air * np.where(fallen > 0.35 * step, 0.03, 0.4)
        air = air - beaten
        foam = foam + beaten * (1 - foam) - foam * step / tail
        # Neighbours drag each other along.
        energy, foam = (0.8 * now + 0.1 * (np.roll(now, 1) + np.roll(now, -1)) for now in (energy, foam))
        pace[row], white[row] = np.sqrt(energy), foam
    for aside, away, half in rocks:
        du, dy = u - aside, y - away
        # The water parts around it, and runs straight again soon: bent far out, its foam would look like combed hair.
        far = np.maximum(np.hypot(du, dy) / half, 1)
        line -= du / far ** 2 * np.exp(1.1 * (1 - far))
        behind = -dy - 0.6 * half
        wide = half * 0.95 + 0.12 * np.maximum(behind, 0)
        wake = np.where(behind > 0, 0.55 * np.exp(-(du / wide) ** 2 - behind / (2.2 * half)), 0)
        white = np.maximum(white, wake)
    seconds = np.cumsum(step / pace, axis=0)
    # The whole stream arrives nearly together, or the foam would be sheared into swirls.
    wide = np.exp(-np.linspace(-2, 2, 41) ** 2)
    around = np.pad(seconds, ((0, 0), (20, 20)), "edge")
    seconds = 0.25 * seconds + 0.75 * sum(part * around[:, i:i + len(ACROSS)] for i, part in enumerate(wide / wide.sum()))
    return line, seconds, white, pace


def looked_up(grid, u, y):
    """The value of a grid over ACROSS and ALONG at any places."""
    column = np.clip((u - ACROSS[0]) / (ACROSS[1] - ACROSS[0]), 0, len(ACROSS) - 1.001)
    row = np.clip((y - ALONG[0]) / (ALONG[1] - ALONG[0]), 0, len(ALONG) - 1.001)
    left, near = column.astype(int), row.astype(int)
    column, row = column - left, row - near
    return ((grid[near, left] * (1 - column) + grid[near, left + 1] * column) * (1 - row)
            + (grid[near + 1, left] * (1 - column) + grid[near + 1, left + 1] * column) * row)


def flow_picture(rocks, eye, fov, horizon, wide=320, high=200):
    """Where the water of each pixel comes from, for the shader to let its foam drift along: the streamline, 200 to a
    metre, and the seconds down to the eye, 40 to a second, in 12 bits each. Of the rocks, which would hide it, there is
    no trace, so that nothing jumps at their edges."""
    line, seconds, *_ = currents(rocks)
    half = math.tan(math.radians(fov) / 2)
    right = ((np.arange(wide) + 0.5) / wide - 0.5) * 2 * half
    y = ALONG[:, None]
    within = np.clip(y * right - middle(y), ACROSS[0], ACROSS[-1])
    water = level(y, within)
    found = np.zeros((2, high, wide))
    for row in range(high):
        over = water - eye - y * ((row + 0.5) / high - horizon) * 2 * half / 1.6      # of the ray, which may pass over it all
        first = np.where((over >= 0).any(axis=0), (over >= 0).argmax(axis=0), len(ALONG) - 1)
        before = np.maximum(first - 1, 0)
        above, below = (-np.take_along_axis(over, at[None], 0)[0] for at in (before, first))
        ahead = ALONG[before] + np.clip(above / np.maximum(above - below, 1e-9), 0, 1) * (ALONG[first] - ALONG[before])
        found[:, row] = [looked_up(grid, ahead * right - middle(ahead), ahead) for grid in (line, seconds)]
    line, seconds = np.clip(np.round([(found[0] + 10.24) * 200, found[1] * 40]), 0, 4095).astype(int)
    return np.stack([line >> 4, (line & 15) << 4 | seconds >> 8, seconds & 255], axis=-1) / 255


def surface(u, y, white):
    """The height of the water with its heave over what lies on the bed, the most where it foams."""
    return level(y, u) + 0.05 * waves(u * 1.9, y * 1.3, 4) + (0.03 + 0.05 * white) * waves(u * 4.7, y * 2.6, 5) + 0.07 * white ** 2


def ridges(rocks, white, pace):
    """How steeply the waves that stand still in the current rise upstream, over ACROSS and ALONG: a train of them below
    every step, one before every rock, and the two arms that trail from its sides."""
    u, y = np.meshgrid(ACROSS, ALONG)
    step = ALONG[1] - ALONG[0]
    # The faster the water, the longer the wave that can stand against it.
    turns = np.cumsum(9.81 / np.clip(pace, 1.0, 2.2) ** 2, axis=0) * step
    high = 0.035 * np.clip(3 * white, 0.15, 1) * np.cos(turns + 2.2 * waves(u * 0.9, y * 0.5, 11)) * (0.6 + 0.4 * waves(u * 1.6, y * 0.7, 12))
    for aside, away, half in rocks:
        du, down = np.abs(u - aside), away - y
        near = (du < 5 * half + 2) & (np.abs(down) < 8 * half + 2)
        du, down = du[near], down[near]
        size = min(0.05 * half + 0.02, 0.07)
        bow = np.hypot(du, down) - 1.12 * half
        arm = (du - 0.95 * half) * math.cos(0.42) - down * math.sin(0.42)
        high[near] += (size * np.exp(-(bow / 0.30) ** 2) * np.cos(bow * math.tau / 0.55) * np.clip(-down / half + 0.3, 0, 1)
                       + size * np.exp(-(arm / 0.42) ** 2 - np.maximum(down, 0) / (2.6 * half + 0.6)) * np.cos(arm * math.tau / 0.50)
                       * np.clip(down / half + 0.5, 0, 1))
    return np.gradient(high, step, axis=0)


def washed(rocks, stones, streams):
    """Tells every point of the rocks and of the water, for the shader to let the water rise and fall along the rocks:
    how high it is above the water or, below 0, how far from the nearest rock, in metres; how many metres the current
    swings there; and the slope of the standing waves."""
    _, _, white, pace = currents(rocks)
    slope = ridges(rocks, white, pace)

    def swing(u, y, facing):
        # The hardest against the side turned upstream, the least in the lee.
        return ((0.045 + 0.05 * np.clip(looked_up(pace, u, y) - CALM, 0, 1.4) + 0.05 * looked_up(white, u, y))
                * (0.8 + 0.35 * facing))

    shores = []
    for (aside, away, half), (vertices, faces) in zip(rocks, stones):
        p = np.array(vertices)
        u, y = p[:, 0] - middle(p[:, 1]), p[:, 1]
        over = p[:, 2] - surface(u, y, looked_up(white, u, y))
        out = np.column_stack([u - aside, y - away])
        beat = swing(u, y, out[:, 1] / np.maximum(np.hypot(*out.T), 0.01))
        vertices[:] = np.column_stack([p, over, beat, np.zeros(len(p))]).tolist()
        # Where its sides cut the water.
        edges = np.array([(f[i], f[i - 1]) for f in faces for i in range(3)])
        a, b = edges[(over[edges[:, 0]] > 0) & (over[edges[:, 1]] <= 0)].T
        share = (over[a] / (over[a] - over[b]))[:, None]
        shores += [(*q, *way) for q, way in zip(p[a, :2] * (1 - share) + p[b, :2] * share, out[a] * (1 - share) + out[b] * share)]
    shores = np.array(shores)
    tree = kdtree.KDTree(len(shores))
    for number, (x, y, *_) in enumerate(shores):
        tree.insert((x, y, 0), number)
    tree.balance()
    for vertices in streams:
        p = np.array(vertices)
        number, far = np.array([tree.find((x, y, 0))[1:] for x, y in p[:, :2]]).T
        shore = shores[number.astype(int)]
        off = p[:, :2] - shore[:, :2]
        # Within the rock, if nearer to its middle than its edge is. The angle alone would take in water metres away at a lip.
        far = np.where(2 * (off * shore[:, 2:]).sum(axis=1) < -(off ** 2).sum(axis=1), -far, far)
        u, y = p[:, 3], p[:, 4]
        beat = swing(u, y, off[:, 1] / np.maximum(np.abs(far), 0.05))
        vertices[:] = np.column_stack([p, -far, beat, looked_up(slope, u, y)]).tolist()


def splashes(eye, most=48):
    """Where the water leaps, for the shader to throw drops from: metres to the right of the eye, ahead of it and up,
    how high in metres, and how wide the place is. At the feet of the steps and on the sides of the rocks that face the stream."""
    white, pace = currents(placed)[2:]
    u = np.arange(-7.2, 7.3, 0.9)
    found = []
    for lip, high, long in lips(u):
        for aside, foot, drop in zip(u, lip - 0.5 * long - 0.1, high):
            if drop > 0.1:
                found.append((aside, foot, 0.5 * drop, 0.9))
    for aside, away, half in placed:
        fast = float(looked_up(pace, np.array(aside), np.array(min(away + half, 149.0)))) - 0.5
        found += [(aside + side * half, away + back * half, 0.13 * fast ** 2 + 0.06, 0.5 * half)
                  for side, back in ((-0.95, 0.35), (0.95, 0.35), (0.0, 1.05))]
    out = []
    for aside, away, leap, wide in found:
        x = float(middle(away) + aside)
        hidden = any(math.hypot(aside - a, away - b) < 0.8 * h for a, b, h in placed)
        if 6 < away < 60 and abs(aside) < half_width(away) - 0.2 and abs(x) < 0.54 * away and not hidden:
            z = float(surface(np.array(aside), np.array(away), looked_up(white, np.array(aside), np.array(away))))
            out.append([round(float(v), 2) for v in (x, away, z - eye, min(leap, 0.3), wide)])
    # The ones that look the largest, from the farthest to the nearest.
    out.sort(key=lambda at: -at[3] * at[4] ** 0.5 / at[1])
    return sorted(out[:most], key=lambda at: -at[1])


def water(rocks):
    """The surface, as a net whose points also say how far they are from the middle and how white the water is there,
    and the bed that shows through it, whose points say how deep they lie."""
    ahead = np.concatenate([np.arange(2.0, 60.0, 0.06), np.arange(60.0, 150.5, 0.2)])[:, None]
    u = (half_width(ahead) + 2.5) * np.linspace(-1, 1, 161)
    # The rows follow the lips, or the steps would show the squares of the net.
    aside = np.stack([lip - away for (lip, _, _), (away, _) in zip(list(lips(u))[::2], STEPS)])
    at = np.clip(np.interp(ahead, [away for away, _ in STEPS], range(len(STEPS))), 0, len(STEPS) - 1.001)
    low = at.astype(int)
    y = ahead + (np.take_along_axis(aside, np.broadcast_to(low, u.shape)[None], 0)[0] * (1 - at + low)
                 + np.take_along_axis(aside, np.broadcast_to(low + 1, u.shape)[None], 0)[0] * (at - low))
    white = looked_up(currents(rocks)[2], u, y)
    z = surface(u, y, white)
    # Scoured out below the steps, and shallow at the banks and over the lips.
    ahead_ = level(y + 1.6, u) - level(y, u)
    depth = 0.24 + 0.55 * np.clip(ahead_ / 0.4, 0, 1) + 0.13 * waves(u * 0.7, y * 0.5, 6) + 0.10 * waves(u * 1.7, y * 1.3, 7)
    depth = np.maximum(depth * np.clip((half_width(y) + 1.5 - np.abs(u)) / 2.0, 0.3, 1), 0.10)
    index = np.arange(u.size).reshape(u.shape)
    faces = np.stack([index[:-1, :-1], index[:-1, 1:], index[1:, 1:], index[1:, :-1]], axis=-1).reshape(-1, 4).tolist()
    return [(role, np.stack([middle(y) + u, y, high, u, y, tells], axis=-1).reshape(-1, 6).tolist(), faces)
            for role, high, tells in (("stream", z, white), ("bed", level(y, u) - depth, depth))]


def view():
    """The parts that the ground cannot hold: the water, boulders, trunks and bushes."""
    parts, dice = [], random.Random(7)
    placed.clear()

    points, faces = ball(4)

    def boulder(role, x, y, z, half, high, seed):
        rock = granite(points, (half, half * dice.uniform(0.7, 1.1), high / 0.62), seed)
        # Broken and pitted, where the granite of a beach is polished.
        rock = rock * (1 + 0.34 * (noise3(rock * 1.1 / half + 5, seed) - 0.5) + 0.18 * (noise3(rock * 3.1 / half + 11, seed) - 0.5)
                       + 0.07 * (noise3(rock * 8.3 / half + 17, seed) - 0.5))[:, None]
        placed.append((float(x - middle(y)), float(y), half))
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

    # Stones that the steps catch on. Last, as the dice would move everything else.
    for away, _ in STEPS:
        for _ in range(3):
            y, half = away + dice.uniform(-2.5, 1.5), dice.uniform(0.25, 0.6)
            aside = dice.uniform(-0.8, 0.8) * float(half_width(y))
            boulder("wet" if dice.random() < 0.6 else "moss", float(middle(y)) + aside, y, float(level(y, aside)) - 0.05, half,
                    half * dice.uniform(0.5, 0.8), seed)
            seed += 1
    flood = water(placed)
    washed(placed, [part[1:] for part in parts if part[0] in ("moss", "wet")], [vertices for role, vertices, _ in flood if role == "stream"])
    parts += flood
    return [(0.0, 0.0, 0.0, parts, BASE)]
