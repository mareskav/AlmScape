"""Spiš Castle, a ruin on a rock of travertine, as seen from the hills south-east of it.

Places are given as they appear in that picture (639 units of it across, 425 down from its top at 72), and how many
metres nearer (-) or farther (+) than the middle of the castle they stand. Heights are above the sea, as the camera
looks level from EYE. Every wall is a net of small squares, so that it can bend, lean, crumble and have openings of any
shape; its points bring their own place on the wall, for the courses of its stones to run on round every bend.
"""
import math
from random import Random

import numpy as np

AWAY, EYE, BEARING = 600.0, 625.0, 310.0
UNIT = 2 * math.tan(math.radians(13.5)) / 639       # of the picture, in metres per metre of distance
CELL = 0.2


def spis_at(across, down, deep):
    wide = (AWAY + deep) * UNIT * 639
    return ((across - 29) / 639 - 0.5) * wide, deep, EYE + (0.5 - (down - 72) / 425) * wide / 1.6


def rough(u, v, seed, octaves=1):
    """Smooth noise, -1..1, finer and weaker with every octave."""
    table, total = np.random.default_rng(seed).uniform(-1, 1, (64, 64)), 0.0
    for k in range(octaves):
        a, b = np.asarray(u) * 2.03 ** k + 7.3 * k, np.asarray(v) * 2.03 ** k + 3.1 * k
        i, j = np.floor(a).astype(int), np.floor(b).astype(int)
        s, t = ((f * f * (3 - 2 * f)) for f in (a - i, b - j))
        total = total + 0.5 ** k * ((table[i % 64, j % 64] * (1 - s) + table[(i + 1) % 64, j % 64] * s) * (1 - t)
                                    + (table[i % 64, (j + 1) % 64] * (1 - s) + table[(i + 1) % 64, (j + 1) % 64] * s) * t)
    return total


def trace(points, bend=0.0):
    """The line of a wall through points (across, top, foot, deep), as columns of (x, y, top, foot) a cell apart. Its
    corners are rounded off over that many metres."""
    found = [(*spis_at(across, top, deep), spis_at(across, foot, deep)[2]) for across, top, foot, deep in points]
    return lay(np.array([(x, y, top, foot) for x, y, top, foot in found]), bend)


def lay(line, bend=0.0, cell=CELL):
    """A line through rows of metres (x, y and whatever goes along) as columns a cell apart."""
    along = np.append(0.0, np.cumsum(np.hypot(*np.diff(line[:, :2], axis=0).T)))
    at = np.linspace(0.0, along[-1], max(int(along[-1] / cell), 2) + 1)
    dense = np.column_stack([np.interp(at, along, v) for v in line.T])
    if bend:
        reach = int(bend / cell)
        wide = np.pad(dense, ((reach, reach), (0, 0)), mode="reflect", reflect_type="odd")
        kernel = np.hanning(2 * reach + 3)[1:-1]
        dense = np.column_stack([np.convolve(v, kernel / kernel.sum(), "valid") for v in wide.T])
    return dense


def ring(across, half, top, foot, deep):
    """The same for a round tower, half as wide as that; its seam is at the back."""
    x, y, high = spis_at(across, top, deep)
    radius = half * (AWAY + deep) * UNIT
    turns = np.linspace(0.5 * math.pi, 2.5 * math.pi, max(int(math.tau * radius / CELL), 24) + 1)
    return np.column_stack([x + radius * np.cos(turns), y + radius * np.sin(turns), np.full(turns.shape, high),
                            np.full(turns.shape, spis_at(across, foot, deep)[2])])


def net(at, solid, facade):
    """The squares of a net of points that are there, each corner with its place on the wall."""
    i, j = np.nonzero(solid)
    place = np.concatenate([at, facade], axis=-1).reshape(-1, 6)
    number = np.arange(len(place)).reshape(at.shape[:2])
    return place, np.column_stack([number[i, j], number[i + 1, j], number[i + 1, j + 1], number[i, j + 1]])


def packed(role, *nets):
    """A part out of several nets."""
    first, places, sides = 0, [], []
    for place, side in nets:
        places.append(place)
        sides.append(side + first)
        first += len(place)
    used, sides = np.unique(np.concatenate(sides), return_inverse=True)
    return role, np.concatenate(places)[used].tolist(), sides.reshape(-1, 4).tolist()


def outward(line):
    """Which way the face of a wall looks at every column of it: to the right of the way it runs, so toward the camera
    where it runs from left to right."""
    ahead = np.gradient(line[:, :2], axis=0)
    ahead = ahead / np.maximum(np.hypot(*ahead.T), 1e-9)[:, None]
    return np.column_stack([ahead[:, 1], -ahead[:, 0]])


def picture(line, way, across, down):
    """Where the line of sight through a place in the picture meets a wall on its near side: the column and height."""
    seen = np.abs(line[:, 0] / ((AWAY + line[:, 1]) * UNIT) + 348.5 - across) + 1e3 * (way[:, 1] > 0.1)
    column = int(np.argmin(seen))
    return column, spis_at(across, down, line[column, 1])[2]


def masonry(line, thick, seed, openings=(), lean=0.0, slots=0.0, worn=1.0, sight=picture, role="travertine"):
    """A wall of rubble on a line of columns.

    An opening is (across, down, metres wide, metres tall, kind), its place read by sight: "sky" goes right through, "dark" into a room,
    "window" is one that somebody lit; with a round head when "arch" follows, and with broken edges when "torn" does.
    lean is how far its foot stands out per metre, slots the step of the gaps between its battlements."""
    random = Random(seed)
    along = np.append(0.0, np.cumsum(np.hypot(*np.diff(line[:, :2], axis=0).T)))
    # Stone by stone the weather has eaten the top away, and here and there a whole piece of it fell.
    top = line[:, 2] + worn * (0.55 * rough(along / 5.0, 0.5, seed, 3) + 0.24 * rough(np.floor(along / 0.55) * 0.73, 1.5, seed + 1))
    for _ in range(int(worn * along[-1] / 14)):
        at, wide = random.uniform(0, along[-1]), random.uniform(0.5, 2.2)
        top = top - random.uniform(0.5, 1.8) * np.clip(1.6 - np.abs(along - at) / wide, 0, 1)
    if slots:
        top = top - 1.15 * ((along + 0.4 * slots + 0.25 * rough(along / 3, 2.5, seed)) % slots < 0.62)
    low = line[:, 3] - 9.0           # sunk into the ground
    rows = np.arange(low.min(), top.max() + CELL, CELL)
    z = np.minimum(rows[None], top[:, None])
    solid = (rows[None, :-1] < np.maximum(top[1:], top[:-1])[:, None]) & (rows[None, 1:] > np.minimum(low[1:], low[:-1])[:, None])
    # No mason of the Middle Ages laid it quite even, and the years have washed it out.
    u, v = along[:, None], rows[None]
    out = thick / 2 + lean * np.maximum(line[:, 2].mean() - z, 0) + 0.13 * rough(u / 2.6, v / 2.2, seed + 3, 2) + 0.04 * rough(u / 0.6, v / 0.45, seed + 4)
    way = outward(line)
    front = np.dstack([line[:, None, 0] + way[:, None, 0] * out, line[:, None, 1] + way[:, None, 1] * out, z])
    back = np.dstack([np.broadcast_to((line[:, k] - way[:, k] * thick / 2)[:, None], z.shape) for k in (0, 1)] + [z])
    # Stones keep their size round a bend: they are counted along the face, not along the middle of the wall.
    face = front[:, z.shape[1] // 2, :2]
    course = np.append(0.0, np.cumsum(np.hypot(*np.diff(face, axis=0).T)))
    facade = np.dstack([np.broadcast_to(course[:, None], z.shape), z, z - line[:, 3][:, None]])
    parts = []
    there = solid.copy()
    middle, level = (along[1:] + along[:-1])[:, None] / 2, (rows[1:] + rows[:-1])[None] / 2
    for across, down, wide, tall, kind, *shape in openings:
        column, high = sight(line, way, across, down)
        du, dv = middle - along[column], level - high
        if "torn" in shape:
            du, dv = du + 0.45 * rough(middle / 0.8, level / 0.6, seed + 7, 2), dv + 0.5 * rough(middle / 0.7, level / 0.7, seed + 8, 2)
        inside = (np.abs(du) < wide / 2) & (np.abs(dv) < tall / 2)
        if "arch" in shape:
            inside &= (dv < tall / 2 - wide / 2) | (np.hypot(du, dv - tall / 2 + wide / 2) < wide / 2)
        inside &= solid
        there &= ~inside
        if kind != "sky":
            share = min(0.55 / thick, 0.6)
            parts.append(packed(kind, net(front * (1 - share) + back * share, inside, facade)))
    # The face, what shows of the back over the crest, and between them the edges of every opening and of the top.
    nets = [net(front, there, facade), net(back, there & (level > np.minimum(top[1:], top[:-1])[:, None] - 3.0), facade)]
    for axis in (0, 1):
        edge = np.diff(np.pad(there, [(1, 1) if a == axis else (0, 0) for a in (0, 1)]).astype(int), axis=axis) != 0
        if axis == 1:
            edge[:, 0] = False
        i, j = np.nonzero(edge)
        ends = ((i, j), (i, j + 1)) if axis == 0 else ((i, j), (i + 1, j))
        depth = np.array([0.0, 0.0, thick]) if axis else np.array([thick, 0.0, 0.0])
        place = np.concatenate([np.concatenate([side[e], facade[e] + move], axis=-1)
                                for side, move in ((front, 0 * depth), (back, depth)) for e in ends])
        n = len(i)
        nets.append((place, np.arange(n)[:, None] + np.array([0, n, 3 * n, 2 * n])))
    return [packed(role, *nets), *parts]


def rock(points, seed, lean=0.35, thick=5.0, knobs=1.0):
    """A cliff of travertine through points as for trace()."""
    return scarp(trace(points, 3.0), seed, lean, thick, knobs)


def scarp(line, seed, lean=0.35, thick=5.0, knobs=1.0, role="cliff"):
    """A face of rock on a line of columns: beds that dip to one side, each broken back by itself, with clefts down
    through them."""
    along = np.append(0.0, np.cumsum(np.hypot(*np.diff(line[:, :2], axis=0).T)))
    u = along[:, None]
    top = line[:, 2] + 1.3 * rough(along / 4.0, 0.5, seed, 4)
    rows = np.linspace(0.0, 1.0, int((top.max() - line[:, 3].min() + 6.0) / 0.3) + 1)[None]
    z = (line[:, 3] - 6.0)[:, None] * (1 - rows) + top[:, None] * rows
    out = lean * (top[:, None] - z) + knobs * broken(u, z, seed)
    out = out - 2.5 * smooth_end(along)[:, None] - 1.6 * np.maximum(rows - 0.86, 0) / 0.14
    way = outward(line)
    front = np.dstack([line[:, None, 0] + way[:, None, 0] * out, line[:, None, 1] + way[:, None, 1] * out, z])
    lid = np.stack([front[:, -1], np.column_stack([line[:, 0] - way[:, 0] * thick, line[:, 1] - way[:, 1] * thick, top - 1.0])], axis=1)
    facade = np.dstack([np.broadcast_to(u, z.shape), z, z - line[:, 3][:, None]])
    return packed(role, net(front, np.ones((len(along) - 1, rows.shape[1] - 1), bool), facade),
                  net(lid, np.ones((len(along) - 1, 1), bool), np.stack([facade[:, -1], facade[:, -1] + np.array([0.0, thick, 0.0])], axis=1)))


def broken(u, z, seed):
    """How far a face of limestone stands out of its own line, u metres along it and z up."""
    bed = z + 0.45 * u + 1.2 * rough(u / 9, z / 9, seed + 1, 2)
    ledge = rough(np.floor(bed / 1.3) * 0.77, u / 7, seed + 2) + 0.5 * rough(np.floor(bed / 0.5) * 0.61, u / 3, seed + 3)
    cleft = np.maximum(1 - np.abs(rough((u + 0.2 * z) / 3.2, z / 16, seed + 4, 2)) / 0.16, 0)
    return 1.9 * rough(u / 8, z / 7, seed + 5, 4) + 0.50 * ledge - 0.9 * cleft


def smooth_end(along):
    """1 at both ends of a line, 0 more than four metres from them."""
    return np.clip(1 - np.minimum(along, along[-1] - along) / 4.0, 0, 1) ** 2


def castle():
    parts = []
    # The wall of the great courtyard comes toward the camera down the slope to the left.
    parts += masonry(trace([(10, 368, 404, -150), (75, 361, 390, -125), (170, 344, 368, -85), (213, 326, 346, -40), (226, 314, 342, -24)], 2.0), 2.5, 1)
    # The long wall below the rock with its little gate, and the bastion before it.
    parts += masonry(trace([(157, 319, 342, -14), (160, 315.5, 342, -26), (190, 313, 342, -27), (225, 314, 342, -27), (252, 314, 342, -27)], 2.0), 2.6, 2,
                     [(168.5, 334, 1.5, 3.4, "dark", "arch"), (185, 322, 0.5, 0.6, "dark"), (207, 321, 0.5, 0.6, "dark")], slots=3.4)
    parts += masonry(trace([(252, 314, 342, -27), (277, 311.5, 343, -27), (294, 311, 344, -28), (307, 315, 344, -30)], 2.0), 2.8, 3,
                     [(263, 331, 2.6, 0.7, "dark", "torn"), (279, 315, 0.6, 0.7, "dark"), (287, 315, 0.6, 0.7, "dark")], slots=6.1)
    parts += masonry(trace([(300, 320, 347, -38), (307, 321.5, 348, -41), (328, 321.5, 349, -45), (331, 319, 349, -45), (352, 319, 347, -38), (384, 318.5, 343, -28), (387, 321, 343, -16)], 1.5), 3.0, 5,
                     [(318, 335, 0.5, 0.8, "dark"), (339, 324, 0.45, 1.3, "dark"), (350, 324, 0.45, 1.3, "dark"), (361, 323.5, 0.45, 1.3, "dark"), (372, 323.5, 0.45, 1.3, "dark"),
                      (353, 333, 1.3, 1.0, "dark")], slots=5.2)
    # The guardhouse at the second gate; a battlement climbs from it up to the rock.
    parts += masonry(trace([(281.5, 292.5, 320, -14), (282, 292.3, 320, -24), (303, 292.3, 320, -27), (313, 292.6, 320, -14)]), 1.6, 6,
                     [(291.3, 299.2, 0.9, 1.25, "window"), (308, 298.8, 0.8, 1.2, "dark")], worn=0.5)
    parts += masonry(trace([(313, 304.5, 322, -14), (322, 301.5, 322, -19), (330.5, 298.5, 320, -23)]), 1.4, 7, slots=1.9, worn=0.4)
    # The white crag over the courtyard, and what stands on it: a small yard with a turret.
    parts.append(rock([(316, 292, 318, -12), (323, 289.5, 320, -20), (336, 289, 320, -26), (350, 287.5, 320, -26), (356, 288, 318, -18), (359, 290, 316, -8)], 11, 0.22))
    parts += masonry(trace([(313.6, 281.5, 300, -8), (314, 281, 303, -16), (322, 281, 303, -17), (327, 284, 303, -17)], 0.5), 1.4, 8, [(323.6, 286.6, 1.0, 2.0, "dark")])
    parts += masonry(trace([(327, 281.5, 294, -17), (338, 278.5, 293, -20), (343, 281, 293, -21), (347, 277.5, 292, -20), (353, 282, 292, -12)], 2.5), 1.5, 9,
                     [(345.6, 286.6, 0.6, 0.9, "dark"), (334.5, 285.5, 0.4, 0.7, "dark")])
    parts += masonry(trace([(351, 273.8, 294, -6), (353, 272.6, 294, -13), (359, 272.6, 294, -13), (363, 275, 292, -6), (366, 261.5, 285, 0)], 1.5), 1.2, 10, slots=1.7, worn=0.5)
    # The west end of the upper castle: its round bastion on the rock, and the gate beside it.
    parts.append(rock([(226, 320, 336, 4), (232, 306, 332, -4), (243, 296.5, 326, -12), (257, 297, 322, -17), (271, 288, 312, -16), (283, 287, 304, -13), (292, 292, 304, -8)], 12, 0.55))
    parts += masonry(trace([(253, 263, 296, 16), (246.5, 260.8, 297, 9), (246.5, 260.8, 297, 0), (251, 265, 297, -7), (260, 265.5, 297, -10.5), (269, 264.5, 293, -10.5), (274.5, 262, 290, -9)], 4.0), 2.4, 13,
                     [(263.7, 276.2, 0.9, 0.9, "window"), (250, 276, 0.5, 0.7, "dark")], lean=0.07, slots=4.6)
    parts += masonry(trace([(253.6, 260, 282, 12), (262, 259.6, 282, 14), (269, 260, 282, 12)], 2.0), 1.6, 14)
    parts += masonry(trace([(274, 262, 289, -9), (286, 261.5, 287, -9), (299, 261.5, 286, -8)], 1.0), 2.0, 15,
                     [(278, 278.6, 0.9, 0.9, "dark"), (281.8, 276.2, 0.8, 0.8, "dark"), (294.8, 264.9, 0.8, 1.0, "dark"), (298.3, 264.9, 0.6, 1.0, "dark")], lean=0.03)
    parts += masonry(trace([(297.5, 254.5, 286, -8), (298, 255, 286, -11), (303.6, 254.5, 286, -11), (304, 259, 286, -6)]), 1.4, 16, lean=0.03)
    parts += masonry(trace([(287.5, 276.5, 292, -12), (297, 277.5, 292, -14)], 0.5), 1.4, 17)
    parts += masonry(trace([(303, 262.8, 285, -7), (316, 262.5, 285, -7)]), 1.8, 18, [(308.3, 278.8, 3.0, 5.3, "sky", "arch")], worn=0.5)
    # What is left of the houses behind it.
    parts += masonry(trace([(290, 247.5, 264, 4), (290.5, 247.5, 264, -3), (302, 247.5, 264, -4), (315.5, 250, 264, -4)], 1.0), 1.8, 19, [(306, 256, 0.6, 0.8, "dark")])
    parts += masonry(trace([(291, 243.5, 264, 6), (294.5, 232, 264, 6), (297.5, 228.6, 264, 6), (306, 228.3, 264, 6)]), 2.0, 20, [(296, 243.5, 2.2, 0.9, "dark", "torn")], worn=0.7)
    # The great palace, bent round the rock; only its outer wall is as high as it was.
    parts += masonry(trace([(305, 226.8, 264, 12), (305.4, 226.4, 264, 2), (309, 222.5, 262, 0), (316, 220.6, 262, 0), (331, 219, 262, 3), (347.6, 217.8, 262, 8)], 3.0), 2.2, 21,
                     [(316.6, 228.3, 2.1, 2.0, "dark", "arch", "torn"), (329.9, 227.9, 1.5, 3.7, "dark", "arch", "torn"), (343.3, 222.5, 1.1, 3.6, "dark", "torn"),
                      (315.6, 239, 0.9, 1.3, "window"), (315.9, 234.2, 0.6, 1.0, "dark"), (339.5, 233.5, 0.5, 0.7, "dark")], worn=0.8)
    parts += masonry(trace([(347, 220.8, 245, 2), (355, 220, 245, 0), (361, 222.5, 245, -2), (367, 229, 245, 0)], 1.0), 1.5, 22,
                     [(350, 231, 0.9, 2.8, "dark", "torn"), (357.8, 222.4, 1.3, 1.2, "dark", "torn"), (360.5, 231, 0.6, 1.0, "dark")])
    parts += masonry(trace([(331, 238, 250, -5), (341, 234.5, 250, -8), (356, 235, 250, -9), (366, 236.5, 250, -8)], 2.0), 1.6, 23)
    # The wall before it grows out of the rock, which shows from under its stones.
    parts += masonry(trace([(315, 243, 282, -3), (315.8, 242.4, 282, -9), (323, 241.3, 282, -14), (333, 241.2, 282, -13), (341, 237, 280, -13), (352, 236.8, 278, -14), (363, 237.5, 276, -15)], 3.0), 2.6, 24,
                     [(329.7, 248.8, 0.8, 1.2, "window"), (318, 249, 0.5, 0.8, "dark"), (320.3, 254.3, 0.6, 0.8, "dark"), (317.5, 262, 0.4, 0.6, "dark")], lean=0.035)
    parts.append(rock([(322, 281, 291, -14), (329, 270, 291, -16), (336, 259, 291, -17), (345, 255, 291, -18), (355, 257, 291, -18.5), (362, 262, 291, -17), (364, 268, 291, -13)], 25, 0.16, 4.0, 0.7))
    parts += masonry(trace([(362.5, 236.8, 276, -13.5), (363, 236.8, 276, -16), (383, 237, 276, -15), (393, 237.3, 276, -5), (401, 237.6, 276, 4)]), 3.2, 26,
                     [(371.5, 244.5, 0.5, 0.6, "dark"), (389, 246, 0.5, 0.8, "dark"), (366.5, 249, 0.4, 0.6, "dark")], lean=0.11, slots=4.3, worn=0.6)
    parts += masonry(trace([(396, 237.5, 276, 2), (409, 237.3, 276, 3)]), 2.4, 27, [(402.5, 254.5, 2.4, 2.6, "dark", "torn")], lean=0.05, slots=3.1)
    parts += masonry(trace([(409, 243.5, 280, 2), (410, 241.5, 280, -5), (413, 235, 280, -8), (417.5, 234.6, 280, -8), (420, 238, 280, -2)], 0.8), 2.0, 28, lean=0.09)
    # The round palace, with the sky in its windows, and the hall between it and the great tower.
    parts += masonry(trace([(407, 223.4, 268, 6), (412, 223.2, 268, 1), (420, 223.2, 268, -1), (428, 223.6, 268, 0), (434, 224.5, 268, 5), (436, 226, 268, 14)], 4.0), 2.2, 29,
                     [(423.7, 228.3, 1.3, 2.3, "sky", "torn"), (422.7, 242.7, 1.5, 1.6, "window", "torn"), (414.5, 235, 0.7, 0.9, "dark"), (431, 233, 0.6, 1.4, "dark")], worn=0.8)
    parts += masonry(trace([(374, 222.8, 250, 16), (388, 222.8, 250, 17), (409, 222.4, 250, 17)]), 1.8, 30,
                     [(398.3, 229.9, 1.8, 3.5, "sky", "arch"), (380.5, 227.8, 2.6, 3.8, "dark", "arch", "torn"), (404.5, 229, 0.9, 2.4, "dark", "torn")])
    parts += masonry(trace([(387.2, 218.8, 245, 13), (387.5, 218.6, 245, 9), (392, 218.6, 245, 9), (392.3, 219, 245, 13)]), 0.9, 31, [(389.6, 226, 0.5, 2.0, "dark", "torn")])
    parts += masonry(trace([(404, 221.5, 245, 14), (404.5, 221.4, 245, 10), (408, 221.4, 245, 10)]), 0.9, 32)
    parts.append(rock([(412, 268, 288, -3), (420, 263, 290, -6), (429, 259, 292, -5), (437, 259, 294, 2), (442, 264, 294, 12)], 33, 0.13, 7.0))
    # The east end hangs over the cliffs.
    parts += masonry(trace([(431, 231.5, 274, 10), (437, 232.3, 274, 5), (443, 236, 274, 2), (448.3, 240, 274, 1), (449.6, 231.5, 274, 1), (456.8, 231, 274, 2), (458.5, 237, 274, 4), (461.5, 241.5, 274, 9), (463, 244, 274, 18)], 1.2), 2.2, 34,
                     [(449.2, 251, 0.5, 2.0, "dark"), (440, 245, 0.5, 0.8, "dark"), (456.5, 246.5, 0.8, 1.1, "window")], lean=0.05, worn=1.2)
    parts.append(rock([(437, 276, 292, 2), (446, 271, 298, -3), (456, 267.5, 306, -4), (463, 268, 308, 1), (469, 272, 310, 10), (472, 280, 312, 20)], 35, 0.14, 9.0, 1.2))
    # The great round tower.
    parts += masonry(ring(361.5, 12.2, 189.2, 245, 6), 1.8, 36, [(360.6, 217.6, 0.8, 2.0, "window"), (355.5, 204, 0.6, 1.1, "dark"), (367, 197.5, 0.5, 0.9, "dark"), (358, 228, 0.6, 1.0, "dark")],
                     lean=0.022, slots=5.7, worn=0.35)
    return parts + [("shrub", thickets(), [])]


def thickets():
    """Hazel and hawthorn under the walls on the right, thickest at their foot; juniper here and there on the meadow."""
    random = Random(10)
    places = []
    while len(places) < 340:
        across, near = random.uniform(366, 476), random.random() ** 1.3
        deep = -17 - 52 * near + 14 * max((across - 430) / 40, 0)
        if across - 362 > 40 * near * random.random() and random.random() < 1.05 - 0.75 * near:
            places.append((spis_at(across, 0, deep)[0], deep, random.choice((random.uniform(0.8, 2.0), random.uniform(1.6, 3.8))) * (1 - 0.35 * near)))
    # Nettles and elder along the foot of the long wall, where no scythe gets to.
    for _ in range(150):
        across = random.uniform(160, 388)
        deep = float(np.interp(across, (160, 294, 307, 330, 352, 388), (-29, -31, -43, -48, -41, -29))) - random.uniform(0.2, 2.5)
        places.append((spis_at(across, 0, deep)[0], deep, 0.3 + 1.1 * random.random() ** 2))
    spots = [(random.uniform(-150, 125), random.choice((random.gauss(-52, 9), random.uniform(-190, -45))), random.uniform(2, 7)) for _ in range(40)]
    return places + [(random.gauss(x, wide), random.gauss(y, 0.7 * wide), 0.5 + 1.7 * random.random() ** 2)
                     for x, y, wide in spots for _ in range(random.randint(2, 16))]
