"""The few buildings that belong to a view; the elevation data knows nothing about them.

A building is a list of parts (role, vertices, faces) in metres around its own foot: x to the right and y away as
the camera sees it, z up. The role says what it is made of, see PAINTS in build.py; "window" is glass that is lit at night.
Some are no bodies: "sails" the hub of a wheel and the tip of an arm of it, which the wallpaper draws turning, "lamp" the light
of a lighthouse, a single point, and "shrub" the places of bushes, with their height in the place of z.
"""
import math
from random import Random

import oirase
import plitvice


def box(role, x0, x1, y0, y1, z0, z1):
    v = [(x, y, z) for z in (z0, z1) for y in (y0, y1) for x in (x0, x1)]
    f = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    return role, v, f


def beam(role, start, end, width, thick):
    """A bar from one point to another, width across and thick upwards."""
    dx, dy = end[0] - start[0], end[1] - start[1]
    long = math.hypot(dx, dy)
    sx, sy = (-dy / long * width / 2, dx / long * width / 2) if long > 1e-6 else (width / 2, 0)
    v = [(p[0] + s * sx, p[1] + s * sy, p[2] + up) for p in (start, end) for up in (0, thick) for s in (-1, 1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return role, v, f


def arch(role, centre, ahead, half, out, z0, z1):
    """A round-headed opening in a wall that runs along ahead: out is how far it stands proud of the wall's middle."""
    outline = [(-half, z0), (half, z0)] + [(half * math.cos(a), z1 - half + half * math.sin(a)) for a in (math.pi * i / 8 for i in range(9))]
    n = len(outline)
    v = [(centre[0] + ahead[0] * along - ahead[1] * side, centre[1] + ahead[1] * along + ahead[0] * side, z)
         for side in (-out / 2, out / 2) for along, z in outline]
    f = [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    return role, v, f + [tuple(range(n)), tuple(range(n, 2 * n))]


def hotel():
    """The Hotel Patria: a tall gable that leans to one side, its long roof running back from the lake."""
    wide, tall, deep = 96.0, 62.0, 56.0
    left, top, right = -wide / 2, -wide / 2 + 0.22 * wide, wide / 2
    v = [(x, y, z) for y in (0.0, deep) for x, z in ((left, 0.0), (top, tall), (right, 0.0))]
    parts = [("light", v, [(0, 2, 1), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (0, 3, 5, 2)])]
    # The roof comes forward over the balconies.
    for x, out in ((left, -1.0), (right, 1.0)):
        v = [(a + o, y, z + 0.8 * o * out) for y in (-1.9, deep + 1) for a, z in ((x, 0.0), (top, tall)) for o in (0.0, out)]
        parts += [("slate", v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]),
                  beam("trim", (x + out * 0.5, -2.0, 0.0), (top + out * 0.5, -2.0, tall + 0.4), 0.2, 1.1)]
    # Rows of rooms that get shorter with every floor, behind balconies.
    for floor in range(16):
        z = 3.0 + floor * 3.6
        share = (z + 2.0) / tall
        x0, x1 = left + (top - left) * share + 2.5, right + (top - right) * share - 2.5
        x = x0
        while x + 2.2 <= x1:
            parts += [box("window", x, x + 2.2, -0.1, 0.0, z, z + 2.0), box("trim", x + 1.05, x + 1.15, -0.16, -0.1, z, z + 2.0),
                      box("light", x + 2.6, x + 2.9, -1.4, 0.0, z - 1.0, z + 2.4)]
            x += 3.4
        if x > x0 and floor:
            parts += [box("light", x0 - 0.5, x - 0.7, -1.6, 0.0, z - 1.25, z - 1.0), box("wood", x0 - 0.5, x - 0.7, -1.62, -1.5, z - 1.0, z - 0.1)]
    return parts


def ski_jump(height, run):
    """A jumping hill: the tower and the ramp that comes down from it towards the right."""
    top, lip = (0.0, 0.0, height), (run, -0.3 * run, 0.28 * height)
    parts = [box("light", -1.6, 1.6, -2.0, 2.0, 0.0, height), box("light", -3.4, -2.4, -1.0, 1.0, 0.0, height),
             box("light", -4.2, 4.2, -3.6, 3.6, height, height + 0.5), box("wood", -3.6, 3.6, -3.0, 3.0, height + 0.5, height + 1.6),
             box("window", -3.4, 3.4, -2.8, 2.8, height + 1.6, height + 3.4), box("slate", -4.4, 4.4, -3.8, 3.8, height + 3.4, height + 4.0)]
    at = [(top[0] + run * u, top[1] - 0.3 * run * u, height - 0.72 * height * u - 0.40 * height * u * (1 - u)) for u in (i / 8 for i in range(9))]
    for a, b in zip(at, at[1:]):
        # The track, its railing and the truss below.
        low = [(p[0], p[1], p[2] - 2.6) for p in (a, b)]
        parts += [beam("light", a, b, 4.4, 0.4), beam("trim", (a[0], a[1], a[2] + 1.0), (b[0], b[1], b[2] + 1.0), 4.4, 0.18),
                  beam("light", *low, 0.7, 0.4), beam("light", low[0], b, 0.5, 0.35)]
    for i in (3, 6):
        x, y, z = at[i]
        parts.append(box("light", x - 0.8, x + 0.8, y - 1.4, y + 1.4, -4.0, z))
    return parts


def quarter(parts, turns):
    """The parts turned by right angles around the middle."""
    for _ in range(turns % 4):
        parts = [(role, [(-y, x, z) for x, y, z in v], f) for role, v, f in parts]
    return parts


def lift(parts, up):
    return [(role, v if role == "shrub" else [(x, y, z + up) for x, y, z in v], f) for role, v, f in parts]


def opening(at, front, low, wide, high, panes=(2, 2), frame="trim"):
    """A window in the wall at y = front: glass set into a frame with glazing bars, and a sill that sheds the rain."""
    a, b, top = at - wide / 2, at + wide / 2, low + high
    parts = [box(frame, a - 0.13, b + 0.13, front - 0.07, front, low - 0.1, top + 0.16),
             box("window", a, b, front - 0.09, front - 0.07, low, top),
             box(frame, a - 0.2, b + 0.2, front - 0.2, front, low - 0.17, low - 0.07)]
    for i in range(1, panes[0]):
        x = a + wide * i / panes[0]
        parts.append(box(frame, x - 0.03, x + 0.03, front - 0.12, front - 0.09, low, top))
    for i in range(1, panes[1]):
        z = low + high * i / panes[1]
        parts.append(box(frame, a, b, front - 0.12, front - 0.09, z - 0.03, z + 0.03))
    return parts


def doorway(at, front, low=0.15, wide=1.0, high=2.1, leaf="wood", frame="trim"):
    """A door in its frame, under a small hood and above a step."""
    a, b = at - wide / 2, at + wide / 2
    return [box(frame, a - 0.15, b + 0.15, front - 0.07, front, low, low + high + 0.15), box(leaf, a, b, front - 0.1, front - 0.07, low, low + high),
            box("window", a + 0.2, b - 0.2, front - 0.12, front - 0.1, low + 1.3, low + 1.85),
            box("stone", a - 0.3, b + 0.3, front - 0.9, front, -1.0, low), box(frame, a - 0.35, b + 0.35, front - 0.75, front, low + high + 0.3, low + high + 0.42)]


def stack(at, away, foot, top, role="brick", wide=0.8):
    """A chimney with its cap and pot."""
    h = wide / 2
    return [box(role, at - h, at + h, away - h * 0.8, away + h * 0.8, foot, top), box("stone", at - h - 0.09, at + h + 0.09, away - h * 0.8 - 0.09, away + h * 0.8 + 0.09, top - 0.05, top + 0.12),
            box("dark", at - h * 0.5, at + h * 0.5, away - h * 0.4, away + h * 0.4, top + 0.12, top + 0.4)]


def house(long, deep, walls, roof, windows=2, wall="plaster", cover="tile", storey=2.9, size=(1.0, 1.4), panes=(2, 2), door=None,
          chimneys=1, fine=True, leaf="wood", base="stone"):
    """A house with a gabled roof, its long side along x. A roof of tiles lies on the walls and reaches over them; far
    away, where a window is less than a pixel, the house goes without its trim."""
    x, y, over, gable = long / 2, deep / 2, 0.55, 0.4
    ends = [(-y, -4.0), (y, -4.0), (y, walls), (0.0, walls + roof), (-y, walls)]
    parts = [(wall, [(a, b, c) for a in (-x, x) for b, c in ends],
              [(0, 1, 2, 3, 4), (5, 9, 8, 7, 6)] + [(i, (i + 1) % 5, (i + 1) % 5 + 5, i + 5) for i in range(5)])]
    low, thick = walls - over * roof / y, 0.22
    for side in (-1, 1):
        v = [(a, b, c + up) for a in (-x - gable, x + gable) for b, c in ((side * (y + over), low), (0.0, walls + roof)) for up in (0.0, thick)]
        parts.append((cover, v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]))
        if fine:
            # The board along the gable and the gutter.
            parts += [beam("trim", (a, side * (y + over), low - 0.12), (a, 0.0, walls + roof - 0.12), 0.08, 0.3) for a in (-x - gable - 0.02, x + gable + 0.02)]
            parts.append(box("trim", -x - gable, x + gable, *sorted((side * (y + over), side * (y + over + 0.12))), low - 0.02, low + 0.12))
    rows = max(round((walls - 0.6) / storey), 1)
    if fine:
        parts += [box(cover, -x - gable, x + gable, -0.16, 0.16, walls + roof + 0.05, walls + roof + thick + 0.12),
                  box(base, -x - 0.06, x + 0.06, -y - 0.06, y + 0.06, -4.0, 0.35)]
    for row in range(rows):
        z = 0.95 + row * storey
        for turns, half, front, many in ((0, x, -y, windows), (1, y, -x, max(round(windows * deep / long), 1)), (3, y, -x, max(round(windows * deep / long), 1))):
            face = []
            for i in range(many):
                at = -half + (i + 0.5) * 2 * half / many
                if turns == 0 and row == 0 and i == door:
                    face += doorway(at, front, leaf=leaf)
                elif fine:
                    face += opening(at, front, z, *size, panes)
                else:
                    face.append(box("window", at - 0.6 * size[0], at + 0.6 * size[0], front - 0.08, front, z, z + 1.1 * size[1]))
            parts += quarter(face, turns)
    if fine and roof > 2.4 and rows * storey < walls + 0.3 * roof:
        for turns in (1, 3):
            parts += quarter(opening(0.0, -x, walls + 0.12 * roof, 0.8, 1.0, panes), turns)
    for i in range(chimneys):
        at = 0.22 * long if chimneys == 1 else (i - (chimneys - 1) / 2) * long * 0.55
        parts += stack(at, 0.12 * deep, walls, walls + roof + 0.9)
    return parts


def garden(random, long, deep, many, low, high):
    """Bushes and small trees about a house, not before its front door."""
    points = []
    for _ in range(many):
        around, off = random.uniform(0, 2 * math.pi), random.uniform(2.0, 7.0)
        points.append(((long / 2 + off) * math.cos(around), (deep / 2 + off) * math.sin(around), random.uniform(low, high)))
    return [("shrub", points, [])]


def village(bearing, away, count, spread, seed, covers=("tile",), walls=("plaster",)):
    """Houses strewn around a point, each on its own ground."""
    random = Random(seed)
    east, north = away * math.sin(math.radians(bearing)), away * math.cos(math.radians(bearing))
    # Along a few streets the houses stand in the same direction.
    streets = [random.uniform(-60, 60) for _ in range(3)]
    found = []
    for _ in range(count):
        a, b = east + random.gauss(0, spread), north + random.gauss(0, spread * 0.6)
        long, deep = random.uniform(9, 16), random.uniform(7, 10)
        parts = house(long, deep, random.choice((3.4, 5.6, 6.0)), random.uniform(0.32, 0.45) * deep, random.choice((2, 3)), random.choice(walls), random.choice(covers), fine=away < 1500)
        parts = lift(parts, 0.8) + garden(random, long, deep, 3, 2.0, 7.0)
        found.append((math.degrees(math.atan2(a, b)), math.hypot(a, b), random.choice(streets) + random.choice((0, 0, 90)) + random.gauss(0, 6), parts))
    return found


def chateau():
    """Skalka above Vlastislav: a long block of three floors with a tower."""
    parts = house(62.0, 18.0, 15.0, 8.0, 14, storey=4.6, size=(1.2, 2.2), chimneys=3)
    parts += [box("plaster", 6.0, 17.0, -12.0, -1.0, 0.0, 34.0), box("trim", 5.6, 17.4, -12.4, -0.6, 33.2, 34.0), slope("tile", 34.0, 40.0, 5.8, 1.8, 11.5, -6.5),
              box("wood", 10.2, 12.8, -7.8, -5.2, 40.0, 43.0), slope("slate", 43.0, 47.0, 1.7, 0.1, 11.5, -6.5)]
    for z in (8.0, 16.0, 25.0):
        parts += [box("window", x, x + 1.2, -12.1, -12.0, z, z + 2.4) for x in (8.4, 13.4)]
    return parts


def hazmburk():
    """The two towers of the ruin, a little taller than they are, to be made out from 15 km."""
    return [box("lime", -42.0, -26.0, -7.0, 7.0, -8.0, 62.0), drum("dark", 37.5, 0.0, 6.5, -8.0, 52.0), box("lime", -26.0, 31.0, -3.0, 3.0, -8.0, 14.0)]


def milesovka():
    east, north = (14.0143 - 13.9311) * 111_200 * math.cos(math.radians(50.5549)), (50.4340 - 50.5549) * 111_200
    found = [(math.degrees(math.atan2(east, north)) % 360, math.hypot(east, north), 0.0, hazmburk()),
             (161.6, 6670.0, 12.0, chateau())]
    # Vlastislav below Skalka, and villages farther out in the plain.
    for seed, (bearing, away, count) in enumerate(((162.8, 6500, 30), (166, 4600, 30), (173, 6200, 35), (153, 8300, 30),
                                                  (171, 9300, 40), (158, 9800, 25), (168, 12000, 40))):
        found += village(bearing, away, count, 130.0, 100 + seed)
    return found


def strbskepleso():
    """Bearing from the camera, metres behind the far shore (or from the camera, where there is no water), turn away
    from facing the camera in degrees and parts."""
    return [(356.0, 80.0, -28.0, hotel()), (325.0, 420.0, 0.0, ski_jump(62.0, 55.0)), (321.0, 470.0, 0.0, ski_jump(40.0, 36.0))]


def drum(role, cx, cy, radius, z0, z1, sides=16):
    """A round tower."""
    turns = [2 * math.pi * i / sides for i in range(sides)]
    v = [(cx + radius * math.cos(a), cy + radius * math.sin(a), z) for z in (z0, z1) for a in turns]
    f = [(i, (i + 1) % sides, (i + 1) % sides + sides, i + sides) for i in range(sides)]
    return role, v, f + [tuple(range(sides, 2 * sides))]


# Spiš Castle is traced from a photograph taken from the hills south-east of it: places are given as they appear in that
# picture (639 pixels of it across, 425 down from its top at 72), and how many metres nearer (-) or farther (+) than
# the middle of the castle they stand. Heights are above the sea, as the camera looks level from EYE.
SPIS_AWAY, SPIS_EYE, SPIS_BEARING = 600.0, 625.0, 310.0


def spis_at(across, down, deep):
    wide = (SPIS_AWAY + deep) * 2 * math.tan(math.radians(13.5))
    return ((across - 29) / 639 - 0.5) * wide, deep, SPIS_EYE + (0.5 - (down - 72) / 425) * wide / 1.6


def ruin(points, thick, seed, holes=0.0):
    """A broken wall through points of the photograph: (across, top, foot, deep)."""
    random = Random(seed)
    parts = []
    for first, second in zip(points, points[1:]):
        top0, top1 = spis_at(first[0], first[1], first[3]), spis_at(second[0], second[1], second[3])
        low0, low1 = spis_at(first[0], first[2], first[3])[2], spis_at(second[0], second[2], second[3])[2]
        long = math.hypot(top1[0] - top0[0], top1[1] - top0[1])
        count = max(round(long / 0.8), 1)
        crest = 0.0
        for i in range(count):
            a, b = i / count, (i + 1) / count
            start, end = ([p + (q - p) * t for p, q in zip(top0, top1)] for t in (a, b))
            low = low0 + (low1 - low0) * a - 6.0      # sunk into the ground
            # Stone by stone the weather has eaten the top away, and here and there a whole piece of it fell.
            crest = 0.86 * crest + random.uniform(-0.5, 0.42) - (random.uniform(0.8, 2.2) if random.random() < 0.03 else 0)
            parts.append(beam("lime", (start[0], start[1], low), (end[0], end[1], low), thick, (start[2] + end[2]) / 2 + max(crest, -3.5) - low))
        if first is not points[0]:
            # Two straight walls leave a wedge open where they meet at an angle.
            parts.append(drum("lime", top0[0], top0[1], thick / 2, low0 - 6.0, top0[2] - 0.6, 24))
        ahead = ((top1[0] - top0[0]) / long, (top1[1] - top0[1]) / long)
        for i in range(round(long / 3.2)):
            if random.random() < 1.2 * holes:
                a = (i + random.uniform(0.35, 0.65)) / round(long / 3.2)
                top, low = top0[2] + (top1[2] - top0[2]) * a, low0 + (low1 - low0) * a
                if top - low < 8:
                    continue
                x, y = (p + (q - p) * a + side * thick / 2 for p, q, side in zip(top0, top1, (ahead[1], -ahead[0])))
                wide, high = random.uniform(0.45, 0.75), random.uniform(1.3, 2.4)
                z = top - random.choice((3.5, 3.5, 7.5, 11.5)) - high
                if z < low + 2:
                    continue
                # A frame of dressed stone, the dark inside, and in it what is left of the daylight on the far jamb.
                parts.append(arch("stone", (x, y), ahead, wide + 0.28, 0.16, z - 0.28, z + high + 0.28))
                parts.append(arch("dark", (x, y), ahead, wide, 0.24, z, z + high))
                parts.append(arch("stone", (x + ahead[0] * 0.7 * wide, y + ahead[1] * 0.7 * wide), ahead, 0.2 * wide, 0.28, z, z + 0.8 * high))
    return parts


def spis():
    parts = []
    # The wall of the great courtyard comes toward the camera down the slope to the left.
    parts += ruin([(10, 368, 404, -150), (75, 361, 390, -125), (170, 344, 368, -85), (213, 326, 346, -40),
                   (226, 314, 342, -24)], 2.5, 1)
    # The long wall below the rock, the bastion before it, the gate.
    parts += ruin([(155, 314, 342, -26), (225, 312, 342, -26), (300, 313, 344, -28)], 3.0, 2, 0.15)
    parts += ruin([(300, 321, 347, -40), (336, 322, 349, -46), (384, 318, 343, -28), (388, 326, 343, -12)], 3.0, 3, 0.2)
    parts += ruin([(281, 293, 318, -24), (312, 291, 318, -24)], 8.0, 4, 0.4)
    x, y, z = spis_at(161, 336, -28)
    parts.append(drum("lime", x, y, 3.2, z - 18, z))
    # The west end of the upper castle and its round bastion.
    parts += ruin([(245, 262, 294, -2), (272, 260, 292, -8), (298, 268, 292, -8)], 5.0, 5, 0.4)
    x, y, z = spis_at(258, 259, -2)
    parts.append(drum("lime", x, y, 6.5, z - 26, z))
    # The palaces, front and back.
    parts += ruin([(290, 242, 288, 2), (297, 226, 288, 6), (312, 219, 288, 8), (346, 222, 288, 10)], 9.0, 6, 0.5)
    parts += ruin([(376, 236, 288, 12), (396, 234, 288, 8), (400, 223, 288, 8), (432, 224, 290, 8),
                   (436, 250, 292, 2), (448, 248, 294, 2), (452, 232, 300, 8), (464, 236, 304, 14)], 8.0, 7, 0.5)
    parts += ruin([(298, 258, 292, -12), (330, 250, 292, -14), (350, 262, 292, -10)], 4.0, 8, 0.5)
    parts += ruin([(362, 249, 290, -6), (398, 256, 290, -8), (428, 252, 292, -4), (446, 270, 298, 0)], 4.0, 9, 0.5)
    # The great round tower with its crown.
    x, y, top = spis_at(361.5, 189, 6)
    radius = spis_at(374.0, 189, 6)[0] - x
    parts += [drum("lime", x, y, radius, top - 46, top - 2.2), drum("lime", x, y, radius * 1.08, top - 2.2, top)]
    parts.append(box("dark", x - 0.6, x + 0.6, y - radius * 1.02, y - radius * 0.9, top - 9, top - 7))
    # Thorn and juniper have the slopes, thickest below the walls.
    random = Random(10)
    thickets = [(random.uniform(-150, 125), random.choice((random.gauss(-52, 9), random.uniform(-190, -45))), random.uniform(2, 9)) for _ in range(34)]
    parts.append(("shrub", [(random.gauss(x, wide), random.gauss(y, 0.7 * wide), 0.6 + 2.8 * random.random() ** 2)
                            for x, y, wide in thickets for _ in range(random.randint(2, 16))], []))
    return [(SPIS_BEARING, SPIS_AWAY, 0.0, parts, 0.0)]


# Ground that the elevation data is too coarse for, or has the castle itself in: strips from one place of the
# photograph to another (across, down, deep), the half width of their level top, how far their sides reach, and
# whether they are bare rock.
GROUND = {
    "spis": [
        ((10, 404, -150), (170, 368, -85), 5.0, 70.0, False),
        ((170, 368, -85), (226, 343, -24), 5.0, 50.0, False),
        ((160, 344, -24), (390, 345, -26), 9.0, 55.0, False),
        # The white rock of the upper castle, steep on all sides, and the crags that stand out of it.
        ((256, 290, 6), (450, 290, 8), 15.0, 17.0, True),
        ((318, 303, -10), (356, 303, -10), 6.0, 13.0, True),
        ((236, 318, -4), (262, 294, 0), 4.0, 12.0, True),
        ((420, 292, -4), (462, 298, 6), 5.0, 14.0, True),
    ],
}


def ground(name):
    """The strips as ((east, north, height), (east, north, height), top, side, rocky), from the camera."""
    ahead = math.sin(math.radians(SPIS_BEARING)), math.cos(math.radians(SPIS_BEARING))

    def world(place):
        x, deep, z = spis_at(*place)
        away = SPIS_AWAY + deep
        return ahead[0] * away + ahead[1] * x, ahead[1] * away - ahead[0] * x, z

    return [(world(a), world(b), *rest) for a, b, *rest in GROUND.get(name, [])]


# What the shader needs to light a view at night, measured in the rendered pictures, so it has to be measured again
# when a building moves. "rooms" is the grid of the windows in pixels of the pictures: the first window, the step to
# the next one across and down, the shift of each row to the left and the slope of the rows. "glows" are soft lights:
# place and radius in picture coordinates (from the bottom left) and colour.
LIGHTS = {
    "fuji": {"glows": [[0.205, 0.3, 0.085, 0.24, 0.085, 0.032, 0.012]]},
    # The floodlit church with its shine on the water, and the castle.
    "bled": {"glows": [[0.599, 0.385, 0.022, 0.04, 0.11, 0.062, 0.018], [0.599, 0.33, 0.02, 0.04, 0.035, 0.02, 0.006], [0.385, 0.636, 0.032, 0.028, 0.1, 0.056, 0.016]]},
    "strbskepleso": {
        "rooms": [1867.2, 846.6, 13.5, 15.7, 4.75, 0.055],
        "glows": [[0.757, 0.395, 0.07, 0.075, 0.062, 0.028, 0.004],
                  [0.765, 0.35, 0.085, 0.022, 0.095, 0.043, 0.006],
                  [0.3073, 0.536, 0.0016, 0.0025, 0.9, 0.08, 0.05],
                  [0.245, 0.453, 0.0014, 0.0022, 0.75, 0.07, 0.04]],
    },
}

def steeple(x, y, half, walls, spire, wall="plaster"):
    """A tower with a tall pointed cupola."""
    parts = [box(wall, x - half, x + half, y - half, y + half, -4.0, walls),
             box("trim", x - half * 1.08, x + half * 1.08, y - half * 1.08, y + half * 1.08, walls - 0.7, walls),
             box("trim", x - half * 1.04, x + half * 1.04, y - half * 1.04, y + half * 1.04, walls * 0.66, walls * 0.66 + 0.5)]
    belly, top = walls + 0.3 * spire, walls + spire
    parts += [slope("slate", walls, walls + 0.08 * spire, half * 1.2, half * 0.92, x, y), slope("slate", walls + 0.08 * spire, belly, half * 0.92, half * 0.55, x, y),
              slope("slate", belly, top, half * 0.55, 0.12, x, y), box("gold", x - 0.12, x + 0.12, y - 0.12, y + 0.12, top, top + 1.8)]
    # Sound holes on the two sides that show, and a slit below them.
    for turns in range(4):
        for at, low, high in ((-0.4 * half, 0.76, 0.93), (0.4 * half, 0.76, 0.93), (0.0, 0.4, 0.48)):
            face = [box("dark", at - 0.16 * half, at + 0.16 * half, -half - 0.08, -half, walls * low, walls * high)]
            parts += [(role, [(a + x, b + y, c) for a, b, c in v], f) for role, v, f in quarter(face, turns)]
    return parts


# Lake Bled from Mala Osojnica: the camera and the height of the lake, above the sea.
BLED_EYE, BLED_LAKE = (46.3592, 14.0822), 475.5


def from_bled(lat, lon):
    east = (lon - BLED_EYE[1]) * 111_200 * math.cos(math.radians(BLED_EYE[0]))
    north = (lat - BLED_EYE[0]) * 111_200
    return math.degrees(math.atan2(east, north)) % 360, math.hypot(east, north)


def bled():
    """The church on the island, the castle on its cliff and the town along the far shore."""
    def stand(lat, lon, parts, *level):
        return (*from_bled(lat, lon), 0.0, parts, *level)

    ground = BLED_LAKE + ISLANDS["bled"][4]
    church = house(30.0, 14.0, 13.0, 9.0, 4, storey=12.0, size=(1.5, 5.0), panes=(3, 5), chimneys=0)
    found = [stand(46.36196, 14.09018, church, ground),
             stand(46.36185, 14.08975, steeple(0.0, 0.0, 4.2, 34.0, 18.0), ground),
             stand(46.36212, 14.08962, house(22.0, 11.0, 9.0, 6.0, 6, storey=3.6, chimneys=2), ground - 1.0),
             stand(46.36180, 14.09045, house(14.0, 9.0, 7.0, 5.0, 4, storey=3.0), ground - 2.0),
             # The stairs up from the landing, between their walls.
             stand(46.36172, 14.08925, [box("stone", -2.6, 2.6, i * 0.8, i * 0.8 + 0.8, -8.0, i * 0.33 - 6.0) for i in range(25)] + [
                 box("light", x - 0.4, x + 0.4, i * 2.0, i * 2.0 + 2.0, -8.0, i * 0.82 - 4.4) for x in (-3.0, 3.0) for i in range(10)], ground)]
    # The castle: walls along the edge of the cliff, two wings and a tower.
    walls = [box("stone", -55.0, 48.0, -20.0, -16.0, -30.0, 8.0), box("stone", -55.0, -51.0, -18.0, 16.0, -30.0, 8.0), drum("stone", -53.0, -18.0, 5.0, -30.0, 10.0)]
    # Its walls end in battlements, and a wooden wall walk runs behind the narrow windows.
    walls += [box("stone", -52.0 + 3.0 * i, -50.4 + 3.0 * i, -20.0, -19.0, 8.0, 9.6) for i in range(33)]
    walls += [box("dark", -46.0 + 9.0 * i, -45.0 + 9.0 * i, -20.1, -20.0, 2.0, 4.0) for i in range(11)]
    walls += [loft("tile", [(-53.0, -18.0, 5.8, 5.8, 10.0), (-53.0, -18.0, 0.1, 0.1, 16.5)], 16)]
    found += [stand(46.36955, 14.10015, walls + house(34.0, 15.0, 15.0, 8.0, 9, storey=4.5, size=(1.2, 2.0), chimneys=2), 602.0),
              stand(46.36985, 14.09990, house(26.0, 12.0, 12.0, 7.0, 7, storey=4.0, size=(1.2, 1.8), chimneys=2), 603.0),
              stand(46.36958, 14.10058, steeple(0.0, 0.0, 5.0, 22.0, 10.0, "stone"), 602.0),
              stand(46.36820, 14.10980, house(34.0, 16.0, 14.0, 9.0, 5, storey=13.0, size=(1.6, 6.0), chimneys=0) + steeple(-22.0, 0.0, 4.0, 28.0, 30.0))]
    for seed, (lat, lon, count, spread) in enumerate((
            (46.3690, 14.1125, 45, 140.0), (46.3665, 14.1140, 35, 130.0), (46.3722, 14.1080, 30, 120.0),
            (46.3650, 14.1180, 30, 150.0), (46.3760, 14.1180, 40, 200.0), (46.3690, 14.1350, 30, 220.0),
            (46.3850, 14.1400, 40, 250.0), (46.3950, 14.1500, 35, 250.0))):
        found += village(*from_bled(lat, lon), count, spread, 200 + seed, ("tile", "tile", "slate"))
    return found


def slope(role, low, high, wide, narrow, x=0.0, y=0.0):
    """A square roof or cupola, from half the width at its foot to half the width at its top."""
    v = [(x + i * r, y + j * r, z) for z, r in ((low, wide), (high, narrow)) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    return role, v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)]


def swept(half, top, z, rise, sweep, body):
    """A Japanese roof: hollow, its corners swept up, with the rafters showing under the eaves of the storey's body."""
    across, up = [i / 6 - 1 for i in range(13)], (0.0, 0.12, 0.3, 0.55, 0.8, 1.0)

    def at(t, s, drop=0.0):
        r = half + (top - half) * s + 0.25 * abs(t) ** 4 * (1 - s) ** 2
        return t * r, -r, z - drop + rise * (0.5 * s + 0.5 * s * s) + sweep * abs(t) ** 3 * (1 - s) ** 2

    n = len(across)
    grid = [(i + j * n, i + 1 + j * n, i + 1 + (j + 1) * n, i + (j + 1) * n) for j in range(len(up) - 1) for i in range(n - 1)]
    edge = [(i, i + 1, i + 1 + n, i + n) for i in range(n - 1)]
    side = [("slate", [at(t, s) for s in up for t in across], grid), ("dark", [at(t, 0.0, d) for d in (0.0, 0.3) for t in across], edge),
            ("lacquer", [at(t, 0.0, 0.3) for t in across] + [(t * body, -body, z - 0.1) for t in across], edge)]
    for i in range(int(2 * half / 0.55)):
        t = -0.96 + i * 1.92 / (int(2 * half / 0.55) - 1)
        x, y, low = at(t, 0.03, 0.42)
        side.append(beam("lacquer", (x, y, low), (max(-body, min(body, x)), -body, z - 0.25), 0.14, 0.14))
        side.append(box("trim", x - 0.08, x + 0.08, y - 0.02, y, low, low + 0.14))
    # The ridge of a corner, ending in a tile that stands up.
    ridge = [at(1.0, s, -0.02) for s in up]
    side += [beam("slate", a, b, 0.34, 0.22) for a, b in zip(ridge, ridge[1:])] + [box("slate", ridge[0][0] - 0.2, ridge[0][0] + 0.12, ridge[0][1] - 0.12, ridge[0][1] + 0.2, ridge[0][2], ridge[0][2] + 0.5)]
    return [part for turns in range(4) for part in quarter(side, turns)]


def pagoda():
    """The five storeys of the Chureito pagoda, red, under dark roofs with their corners turned up."""
    def square(role, half, low, high):
        return box(role, -half, half, -half, half, low, high)

    parts = [square("stone", 5.6, -8.0, 0.8), square("light", 5.8, 0.8, 1.0)]
    z = 1.0
    for floor in range(5):
        body, eave, tall = 3.5 - 0.27 * floor, 6.6 - 0.42 * floor, 4.4 if floor == 0 else 2.7
        # Posts and beams, white panels between them, doors in the middle and lattice windows beside them.
        parts += [square("trim", body - 0.08, z, z + tall), square("lacquer", body + 0.04, z + tall - 0.95, z + tall - 0.7), square("lacquer", body + 0.04, z, z + 0.45),
                  square("lacquer", body + 0.35, z + tall - 0.4, z + tall)]
        third = 2 * body / 3
        face = [box("lacquer", x - 0.15, x + 0.15, -body - 0.06, -body + 0.1, z, z + tall) for x in (-body + 0.1, -third / 2, third / 2, body - 0.1)]
        face += [box("wood", -third / 2 + 0.15, third / 2 - 0.15, -body, -body + 0.05, z + 0.45, z + tall - 0.95), box("lacquer", -0.04, 0.04, -body - 0.02, -body, z + 0.45, z + tall - 0.95)]
        for x in (-third, third):
            face += [box("dark", x - 0.32 * third, x + 0.32 * third, -body + 0.02, -body + 0.06, z + 0.75, z + tall - 1.1)]
            face += [box("lacquer", x + i * 0.13 * third - 0.03, x + i * 0.13 * third + 0.03, -body, -body + 0.03, z + 0.75, z + tall - 1.1) for i in (-2, -1, 0, 1, 2)]
        # The balcony and its railing.
        out = body + 0.95
        face += [box("lacquer", -out, out, -out, -out + 0.12, z + up, z + up + thick) for up, thick in ((0.0, 0.3), (0.55, 0.08), (0.85, 0.1))]
        face += [box("lacquer", x - 0.05, x + 0.05, -out, -out + 0.1, z + 0.3, z + 1.0) for x in (-out + 0.05 + i * (2 * out - 0.1) / 6 for i in range(7))]
        parts += [square("wood", out - 0.05, z - 0.05, z + 0.12)] + [part for turns in range(4) for part in quarter(face, turns)]
        parts += swept(eave, body * 0.72, z + tall + 0.3, 1.5, 0.75, body)
        z += tall + 1.4
    parts += [square("slate", 0.7, z - 0.2, z + 0.5), square("gold", 0.12, z, z + 7.5)] + [loft("gold", [(0, 0, r, r, z + 1.6 + 0.62 * i), (0, 0, r, r, z + 1.76 + 0.62 * i)], 12)
                                                              for i, r in enumerate(0.66 - 0.045 * i for i in range(8))]
    return parts


def block(long, tall, deep, role, fine):
    """A plain concrete block of flats or offices: a band of windows and a strip of balconies on every floor, clutter on its roof."""
    x, y = long / 2, deep / 2
    parts = [box(role, -x, x, -y, y, -4.0, tall), box("light", -x - 0.1, x + 0.1, -y - 0.1, y + 0.1, tall - 0.2, tall + 0.6), box("gravel", -x + 0.3, x - 0.3, -y + 0.3, y - 0.3, tall, tall + 0.65),
             box("light", -0.6 * x, -0.6 * x + 4.0, -2.0, 2.0, tall, tall + 3.0), box("dark", 0.3 * x, 0.3 * x + 2.0, -1.0, 1.0, tall, tall + 1.8)]
    for floor in range(int(tall / 3.2)):
        z = 1.7 + 3.2 * floor
        many = int(long / (3.4 if fine else 6.8))
        for i in range(many):
            at = -x + (i + 0.5) * long / many
            parts.append(box("window", at - 0.36 * long / many, at + 0.36 * long / many, -y - 0.05, -y, z, z + 1.6))
        if floor:
            parts.append(box("light", -x, x, -y - 1.0, -y - 0.9, z - 0.9, z + 0.1))
        for turns in (1, 3):
            parts += quarter([box("window", -0.6, 0.6, -x - 0.05, -x, z, z + 1.4)], turns)
    return parts


# Fuji from above the Chureito pagoda: the camera and the pagoda.
FUJI_EYE, PAGODA = (35.50190, 138.80138), (35.50118, 138.80135)


def fuji():
    """The pagoda, and Fujiyoshida in the valley below."""
    def toward(lat, lon):
        east = (lon - FUJI_EYE[1]) * 111_200 * math.cos(math.radians(FUJI_EYE[0]))
        north = (lat - FUJI_EYE[0]) * 111_200
        return math.degrees(math.atan2(east, north)) % 360, math.hypot(east, north)

    found = [(*toward(*PAGODA), 28.0, pagoda(), MOUNDS["fuji"][0][2])]
    for seed, (bearing, away, count, spread) in enumerate((
            (200, 650, 60, 110.0), (183, 800, 50, 120.0), (215, 900, 60, 140.0), (196, 1150, 80, 180.0),
            (180, 1400, 60, 200.0), (212, 1600, 80, 230.0), (195, 2100, 90, 300.0), (188, 2900, 80, 350.0),
            (208, 3000, 80, 350.0), (200, 4200, 70, 450.0))):
        found += village(bearing, away, 2 * count, spread, 300 + seed, ("slate", "slate", "slate", "dark", "tile"), ("plaster", "light"))
        # Flat blocks among the gabled roofs.
        random = Random(400 + seed)
        for _ in range(count // 4):
            found.append((bearing + math.degrees(random.gauss(0, spread) / away), away + random.gauss(0, spread * 0.6), random.uniform(-60, 60),
                          block(random.uniform(14, 34), random.choice((6.8, 6.8, 10.0, 13.2)), random.uniform(9, 13), random.choice(("light", "plaster")), away < 1200)))
    return found


# The canal of Kinderdijk: its bearing, and its two banks in metres to the right of the camera, across it.
KINDERDIJK, CANAL = 308.0, (3.0, 36.0)


def along_canal(x, y):
    """Metres along the canal and to the right of the camera across it."""
    c, s = math.cos(math.radians(KINDERDIJK)), math.sin(math.radians(KINDERDIJK))
    return x * s + y * c, x * c - y * s


def loft(role, rings, sides):
    """A body through level ellipses (x, y, half the width, half the depth, z)."""
    turns = [2 * math.pi * (i + 0.5) / sides for i in range(sides)]
    v = [(x + a * math.cos(t), y + b * math.sin(t), z) for x, y, a, b, z in rings for t in turns]
    f = [(k * sides + i, k * sides + (i + 1) % sides, (k + 1) * sides + (i + 1) % sides, (k + 1) * sides + i)
         for k in range(len(rings) - 1) for i in range(sides)]
    return role, v, f + [tuple(range(len(v) - sides, len(v)))]


def windmill(tall=1.0):
    """A thatched ground sailer: an eight-sided body on a brick foot, the cap, its tail and the sails."""
    parts = [loft("brick", [(0, 0, 5.7, 5.7, -1.0), (0, 0, 5.3, 5.3, 3.0)], 8),
             loft("trim", [(0, 0, 5.45, 5.45, 3.0), (0, 0, 5.4, 5.4, 3.12)], 8),
             loft("thatch", [(0, 0, r, r, z) for r, z in ((5.4, 3.25), (4.75, 5.5), (4.2, 8.0), (3.7, 11.0), (3.35, 14.5))], 8),
             loft("dark", [(0, 0, 3.55, 3.55, 14.3), (0, 0, 3.55, 3.55, 14.9)], 16),
             # The cap, a boat turned upside down.
             loft("thatch", [(0, 0.1, 3.3, 4.2, 14.9), (0, 0.1, 3.0, 4.0, 16.0), (0, 0.2, 2.3, 3.6, 17.2), (0, 0.4, 1.3, 2.9, 18.1), (0, 0.5, 0.3, 2.3, 18.5)], 16),
             box("trim", -1.5, 1.5, -4.35, -4.1, 15.0, 15.4), box("dark", -0.5, 0.5, -5.0, -3.0, 16.0, 17.0)]
    # The tail, by which the miller turns the cap into the wind.
    parts += [beam("dark", (0, 3.5, 15.5), (0, 10.5, 1.5), 0.35, 0.35)]
    for side in (-1, 1):
        parts += [beam("dark", (side * 3.6, 0.6, 15.2), (side * 0.4, 9.8, 2.6), 0.22, 0.22), beam("dark", (side * 3.4, 2.0, 15.0), (side * 1.2, 7.4, 7.4), 0.18, 0.18)]
    parts += [beam("dark", (-4.6, 1.2, 15.4), (4.6, 1.2, 15.4), 0.3, 0.3)]
    # Windows in white frames and the door; the faces lean back, so each stands on its own small box.
    for x, z, half, high in ((-1.55, 1.0, 0.4, 1.2), (1.55, 1.0, 0.4, 1.2), (0.0, 6.6, 0.4, 1.0), (0.0, 10.6, 0.35, 0.8)):
        front = -(5.35 if z < 3 else 4.75 - 0.19 * (z - 5.5)) * math.cos(math.pi / 8) - 0.12
        parts += [box("trim", x - half - 0.12, x + half + 0.12, front, front + 1.2, z - 0.12, z + high + 0.12),
                  box("window", x - half, x + half, front - 0.05, front, z, z + high),
                  box("trim", x - 0.03, x + 0.03, front - 0.09, front - 0.05, z, z + high), box("trim", x - half, x + half, front - 0.09, front - 0.05, z + 0.55 * high, z + 0.55 * high + 0.06)]
    parts += doorway(0.0, -5.0, 0.0, 1.0, 2.1, "green")
    parts = [(role, [(x * tall, y * tall, z * tall) for x, y, z in v], f) for role, v, f in parts]
    return parts + [("sails", [(0.0, -5.0 * tall, 16.5 * tall), (14.0 * tall, -5.0 * tall, 16.5 * tall)], [])]


def cottage(long, deep, walls, roof, seed=1):
    """A low brick house with a chimney, on level ground."""
    parts = house(long, deep, walls, roof, 4, "brick", "tile", size=(1.0, 1.35), door=2, chimneys=2, leaf="green")
    return lift(parts, 1.0) + garden(Random(seed), long, deep, 9, 0.9, 2.6)


def kinderdijk():
    """Two rows of mills along the canal, all turned to the same wind, with the millers' houses."""
    def stand(ahead, aside, parts, facing=None, yaw=0.0):
        bearing = KINDERDIJK + math.degrees(math.atan2(aside, ahead))
        return bearing, math.hypot(ahead, aside), yaw if facing is None else bearing + 180 - facing, parts

    found = [stand(ahead, aside, lift(windmill(tall), 0.8), 176.0) for ahead, aside, tall in (
        (107, 51, 1.0), (205, 54, 1.02), (312, 52, 0.98), (430, 55, 1.0), (560, 53, 1.03), (700, 54, 1.0), (860, 54, 1.0),
        (520, -78, 1.0), (640, -80, 1.02), (770, -79, 1.0), (910, -80, 0.98))]
    found += [stand(150, 66, cottage(11, 6.5, 2.9, 3.6, 1), yaw=-38), stand(262, 68, cottage(10, 6.0, 2.8, 3.4, 2), yaw=30),
              stand(366, 66, cottage(12, 6.5, 3.0, 3.6, 3), yaw=-30), stand(575, -92, cottage(12, 7.0, 3.0, 3.6, 4), yaw=20)]
    return found


def before_camera(x, y, heading):
    """Metres to the right of the camera and ahead of it."""
    c, s = math.cos(math.radians(heading)), math.sin(math.radians(heading))
    return x * c - y * s, x * s + y * c


# The coast at Portland Head as the camera sees it: metres ahead and to the right, the land lies left of the line;
# the rocks before it, to the right, ahead and their radius; and the lighthouse, to the right, ahead and its ground.
SHORE = ((-200, 30), (0, 14), (22, 5), (40, -7), (58, -13), (76, -24), (90, -18), (100, 4), (108, 24), (122, 38), (140, 40), (160, 30),
         (190, 8), (240, -14), (330, -34), (480, -90), (700, -130), (1300, -330))
SKERRIES = ((50, 121, 4.5), (62, 134, 3.0), (47, 104, 2.5), (-4, 66, 2.2), (5, 84, 2.0))
LIGHTHOUSE = (6.0, 128.0, 13.5)


def lighthouse():
    """The white tower of Portland Head with its black lantern."""
    def ring(role, low, high, r0, r1, sides=32):
        return loft(role, [(0, 0, r0, r0, low), (0, 0, r1, r1, high)], sides)

    parts = [loft("chalk", [(0, 0, r, r, z) for r, z in ((4.2, -2.0), (4.05, 1.0), (3.75, 6.0), (3.4, 12.0), (3.1, 17.0), (3.05, 17.6), (3.5, 18.3), (3.5, 18.6))], 40),
             ring("dark", 18.6, 18.85, 3.85, 3.85), ring("white", 18.85, 21.0, 2.15, 2.1), ring("dark", 21.0, 21.25, 2.75, 2.75),
             ring("dark", 21.25, 21.8, 1.65, 1.65, 12), ring("window", 21.8, 23.7, 1.45, 1.45, 12),
             loft("dark", [(0, 0, r, r, z) for r, z in ((2.0, 23.7), (1.95, 24.0), (1.45, 24.6), (0.75, 25.1), (0.3, 25.4), (0.3, 25.9), (0.05, 26.0), (0.04, 27.8))], 16)]
    for i in range(12):
        a = 2 * math.pi * (i + 0.5) / 12
        x, y = 1.5 * math.cos(a), 1.5 * math.sin(a)
        parts.append(box("dark", x - 0.05, x + 0.05, y - 0.05, y + 0.05, 21.8, 23.7))
    # Railings around the galleries.
    for radius, floor, posts in ((3.75, 18.85, 24), (2.65, 21.25, 18)):
        at = [(radius * math.cos(2 * math.pi * i / posts), radius * math.sin(2 * math.pi * i / posts)) for i in range(posts + 1)]
        for a, b in zip(at, at[1:]):
            parts.append(box("dark", a[0] - 0.04, a[0] + 0.04, a[1] - 0.04, a[1] + 0.04, floor, floor + 1.1))
            parts += [beam("dark", (*a, floor + up), (*b, floor + up), 0.06, 0.06) for up in (0.55, 1.05)]
    for z, r in ((5.0, 3.81), (11.0, 3.46), (15.5, 3.2)):
        parts += [box("dark", -0.45, 0.45, -r - 0.05, -r + 0.5, z, z + 1.3)]
    return parts + [("lamp", [(0.0, 0.0, 22.75)], [])]


def white_house(long, deep, walls, roof, chimneys=0, door=None):
    """A clapboard house under a red shingle roof."""
    parts = house(long, deep, walls, roof, max(round(long / 2.6), 1), "white", "red", size=(0.95, 1.55), door=door, chimneys=chimneys, leaf="green")
    # The boards end in a post at every corner.
    x, y = long / 2, deep / 2
    return parts + [box("trim", *sorted((i * (x - 0.16), i * (x + 0.05))), *sorted((j * (y - 0.16), j * (y + 0.05))), 0.3, walls - 0.2) for i in (-1, 1) for j in (-1, 1)]


def porch(x0, x1, y0, y1, high):
    """A roof on posts before a wall at y1."""
    many = max(round((x1 - x0) / 2.2), 1)
    parts = [box("wood", x0, x1, y0, y1, -1.0, 0.25), box("trim", x0, x1, y0, y0 + 0.18, high - 0.3, high), beam("red", ((x0 + x1) / 2, y0 - 0.35, high), ((x0 + x1) / 2, y1, high + 0.75), x1 - x0 + 0.6, 0.15)]
    for i in range(many + 1):
        x = x0 + 0.1 + (x1 - x0 - 0.2) * i / many
        parts.append(box("trim", x - 0.08, x + 0.08, y0, y0 + 0.16, 0.25, high))
    return parts + [box("trim", x0, x1, y0 + 0.05, y0 + 0.11, z, z + 0.07) for z in (0.7, 1.1)]


def portlandhead():
    """The lighthouse, the keepers' house with the passage to the tower, and the fences along the edge."""
    side, ahead, level = LIGHTHOUSE

    def stand(aside, deeper, parts, yaw=0.0):
        u, v = side + aside, ahead + deeper
        bearing = 25.0 + math.degrees(math.atan2(u, v))
        return bearing, math.hypot(u, v), yaw + math.degrees(math.atan2(u, v)), parts, level

    found = [stand(0, 0, lighthouse()),
             stand(-20.5, 5.0, white_house(14.0, 9.5, 6.0, 4.6, 2, 2) + porch(-1.4, 6.8, -7.0, -4.75, 2.75), -14),
             stand(-20.0, -2.6, white_house(5.0, 6.5, 5.6, 2.6), 76),
             stand(-8.3, 2.6, white_house(11.5, 4.2, 2.9, 1.9), -6),
             stand(-37.0, 14.0, white_house(8.5, 6.0, 3.2, 2.6, 0, 1), 22),
             stand(9.0, 6.0, house(4.6, 3.8, 2.6, 1.7, 2, "brick", "red", door=0, chimneys=0), 18)]
    # Gravel between the doors and the tower, roses and juniper along the walls.
    ways = [((-37, 9), (-27, -4)), ((-27, -4), (-12, -4.5)), ((-12, -4.5), (0, -5.4)), ((0, -5.4), (8, 1.5)), ((-17, -4.2), (-17, 1.0))]
    found.append(stand(0, 0, [beam("gravel", (*a, -0.35), (*b, -0.35), 1.7, 0.42) for a, b in ways]))
    random = Random(5)
    for x0, y0, x1, y1, count, high in ((-27, -1.5, -23.5, -2.5, 5, 1.1), (-13.5, 0.0, -4.0, -0.6, 9, 0.8), (-33.5, 8.0, -29.0, 6.0, 6, 1.5), (-44, 9, -40, 12, 6, 2.2),
                                       (-31, 14, -28, 11, 6, 2.6), (11.5, 3.5, 13.0, 8.0, 5, 0.9)):
        at = [(i + random.uniform(0, 1)) / count for i in range(count)]
        found.append(stand(0, 0, [("shrub", [(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u + random.gauss(0, 0.3), high * random.uniform(0.6, 1.2)) for u in at], [])]))
    fence = []
    # It follows the ground, so it stays well back from the edge or it would run down the rock.
    for (x0, y0), (x1, y1) in (((-44, -6), (-30, -7)), ((-30, -7), (-18, -7)), ((-18, -7), (-10, -6.5))):
        count = round(math.hypot(x1 - x0, y1 - y0) / 2.4)
        posts = [(x0 + (x1 - x0) * i / count, y0 + (y1 - y0) * i / count) for i in range(count + 1)]
        for (x, y), after in zip(posts, posts[1:]):
            fence.append(box("fence", x - 0.06, x + 0.06, y - 0.06, y + 0.06, -0.4, 1.1))
            fence += [beam("fence", (x, y, up), (*after, up), 0.05, 0.12) for up in (0.45, 0.9)]
    return found + [stand(0, 0, fence)]


# Westerheversand: metres ahead of the camera and to the right of it of the tower on its mound.
WARFT = (215.0, 22.0)


def on_bearing(heading, ahead, aside, parts, yaw=0.0, *level):
    """A building placed by metres ahead of the camera and to the right of it, turned by yaw from facing it."""
    bearing = math.degrees(math.atan2(aside, ahead))
    return heading + bearing, math.hypot(ahead, aside), yaw + bearing, parts, *level


def striped_tower():
    """The cast iron tower of Westerheversand, red with white bands."""
    bands = ((-1.0, "red"), (7.0, "white"), (13.0, "red"), (19.0, "white"), (25.0, "red"), (31.0, "red"))

    def wide(z):
        return 4.3 - 1.4 * max(z, 0) / 31.0

    parts = [loft(role, [(0, 0, wide(low), wide(low), low), (0, 0, wide(high), wide(high), high)], 24) for (low, role), (high, _) in zip(bands, bands[1:])]
    for role, low, high, r0, r1, sides in (("dark", 31.0, 31.35, 4.1, 4.1, 24), ("red", 31.35, 34.2, 2.7, 2.7, 24), ("white", 34.2, 34.5, 3.2, 3.2, 24),
                                          ("window", 34.5, 36.9, 1.9, 1.9, 12), ("dark", 36.9, 37.4, 2.3, 2.1, 12), ("dark", 37.4, 39.2, 2.1, 0.2, 12),
                                          ("dark", 39.2, 40.6, 0.1, 0.05, 8)):
        parts.append(loft(role, [(0, 0, r0, r0, low), (0, 0, r1, r1, high)], sides))
    at = [(3.95 * math.cos(2 * math.pi * i / 20), 3.95 * math.sin(2 * math.pi * i / 20)) for i in range(21)]
    for a, b in zip(at, at[1:]):
        parts += [box("dark", a[0] - 0.05, a[0] + 0.05, a[1] - 0.05, a[1] + 0.05, 31.3, 32.5), beam("dark", (*a, 32.5), (*b, 32.5), 0.08, 0.08)]
    for z in (4.0, 10.0, 16.0, 22.0, 28.0):
        parts.append(box("window", -0.35, 0.35, -wide(z) - 0.06, -wide(z) + 0.6, z, z + 1.1))
    return parts + [("lamp", [(0.0, 0.0, 35.7)], [])]


def westerheversand():
    """The lighthouse between its two keepers' houses, which are alike, on a mound in the salt marsh."""
    ahead, aside = WARFT

    def stand(deeper, right, parts, yaw=0.0):
        return on_bearing(285.0, ahead + deeper, aside + right, parts, yaw)

    found = [stand(0, 0, striped_tower())]
    for side in (-1, 1):
        found.append(stand(1.0, side * 17.0, house(15.0, 9.0, 3.6, 4.6, 5, "brick", "tile", door=2, chimneys=2), 6.0))
    return found


def round_mill():
    """A mill of La Mancha: a whitewashed drum under a black cone, with the long pole that turns the cap."""
    parts = [loft("chalk", [(0, 0, 3.75, 3.75, -1.0), (0, 0, 3.45, 3.45, 8.6)], 24),
             loft("dark", [(0, 0, 3.75, 3.75, 8.5), (0, 0, 3.7, 3.7, 8.85)], 24),
             loft("slate", [(0, 0, r, r, z) for r, z in ((3.65, 8.85), (2.3, 10.6), (0.9, 12.2), (0.1, 13.0))], 24)]
    parts += [beam("wood", (0, 2.6, 10.4), (0, 9.5, 0.2), 0.3, 0.3)]
    # Small windows under the cap, all round, and the door.
    for turns in range(4):
        parts += quarter([box("window", -0.3, 0.3, -3.55, -3.0, 6.9, 7.6)], turns)
    parts += doorway(0.0, -3.72, 0.0, 1.0, 2.0, "wood")
    return parts + [("sails", [(0.0, -4.3, 9.3), (8.6, -4.3, 9.3)], [])]


def tower_mill():
    """The mill of Vrátno: a whitewashed round tower under a red cone, with four lattice sails."""
    parts = [loft("stone", [(0, 0, 3.45, 3.45, -1.0), (0, 0, 3.4, 3.4, 0.5)], 24),
             loft("chalk", [(0, 0, 3.3, 3.3, 0.5), (0, 0, 2.85, 2.85, 6.4)], 24),
             loft("wood", [(0, 0, 3.1, 3.1, 6.3), (0, 0, 3.1, 3.1, 6.65)], 24),
             loft("tile", [(0, 0, r, r, z) for r, z in ((3.35, 6.6), (2.2, 8.3), (1.0, 10.0), (0.08, 11.3))], 24),
             beam("wood", (0, -2.0, 7.3), (0, -3.6, 7.3), 0.45, 0.45)]
    for x, z in ((-1.3, 3.6), (1.5, 2.0)):
        front = -math.sqrt(3.2 ** 2 - x * x)
        parts += [box("wood", x - 0.4, x + 0.4, front - 0.08, front + 0.6, z - 0.1, z + 0.9), box("window", x - 0.3, x + 0.3, front - 0.12, front - 0.08, z, z + 0.8)]
    parts += doorway(0.4, -3.34, 0.0, 1.0, 2.0, "wood")
    return parts + [("sails", [(0.0, -3.7, 7.3), (6.3, -3.7, 7.3)], [])]


def pickets(start, end, seed):
    """A weathered fence of pales, none quite like its neighbour."""
    rng, (x0, y0), (x1, y1) = Random(seed), start, end
    count = int(math.hypot(x1 - x0, y1 - y0) / 0.28)
    parts = [beam("wood", (x0, y0, high), (x1, y1, high), 0.06, 0.1) for high in (0.35, 0.85)]
    for i in range(count + 1):
        x, y = x0 + (x1 - x0) * i / count, y0 + (y1 - y0) * i / count
        parts.append(box("wood", x - 0.07, x + 0.07, y - 0.09, y - 0.05, -0.1, rng.uniform(1.05, 1.22)))
    return parts


# Where Bezděz stands, seen from the field below the mill of Vrátno.
VRATNO = (50.443670, 14.703822)
BEZDEZ = (50.54050, 14.71850)


def vratno():
    """The mill in its field, a timbered cottage beside it and the castle of Bezděz far behind."""
    fence = pickets((-7.5, -5.5), (7.0, -5.8), 5) + pickets((7.0, -5.8), (13.0, 2.0), 6) + pickets((-7.5, -5.5), (-10.0, 3.0), 7)
    north, east = (BEZDEZ[0] - VRATNO[0]) * 111_200, (BEZDEZ[1] - VRATNO[1]) * 111_200 * math.cos(math.radians(VRATNO[0]))
    castle = [box("stone", -40, 40, -10, 10, -12.0, 9.0), drum("stone", 30, 0, 9.0, -12.0, 34.0), drum("stone", -38, 0, 8.0, -12.0, 17.0),
              box("stone", -20, -6, -9, 9, 9.0, 18.0), box("stone", 0, 12, -9, 9, 9.0, 15.0)]
    # What has no level of its own stands a metre deep in the ground.
    return [(357.0, 33.0, 14.0, lift(tower_mill(), 1.0)), (357.0, 33.0, 0.0, lift(fence, 1.0)),
            (16.0, 52.0, -28.0, lift(house(6.5, 4.6, 2.5, 3.0, 3, "wood", "slate"), 1.0)),
            (math.degrees(math.atan2(east, north)), math.hypot(east, north), 0.0, castle)]


# The crest of the ridge of Consuegra: metres ahead, to the right, and above the sea.
CREST = ((-150, -4, 826), (0, 0, 830), (70, 8, 828), (150, -6, 833), (260, -30, 829), (380, -18, 838), (470, 6, 854), (560, 30, 846), (800, 90, 712), (1200, 140, 700))


def consuegra():
    """White mills in a file along the ridge, the castle at its end and the town below."""
    def stand(ahead, aside, parts, yaw=0.0):
        return on_bearing(150.0, ahead, aside, parts, yaw)

    found = [stand(ahead, aside, round_mill(), yaw) for ahead, aside, yaw in (
        (62, 13, 34), (112, -9, 26), (160, 3, 40), (214, -30, 30), (268, -26, 36), (322, -27, 28))]
    # The castle: a long wall with round towers and the keep.
    castle = [box("stone", -24, 24, -8, 8, -5.0, 11.0), box("stone", -9, 9, -7, 7, 11.0, 19.0), box("stone", -26, -18, -10, -1, -5.0, 15.0)]
    for x, y, high in ((-24, -8, 13.0), (24, -8, 14.0), (24, 8, 13.0), (-2, -9, 15.0), (10, 5, 23.0)):
        castle += [drum("stone", x, y, 5.0, -5.0, high), drum("stone", x, y, 5.4, high, high + 1.0)]
    castle += [box("window", x, x + 0.8, -8.1, -8.0, 6.0, 7.6) for x in (-14.0, -7.0, 8.0, 15.0)]
    found.append(stand(472, 8, castle, 20))
    for bearing, away, count, spread, seed in ((128.0, 560.0, 90, 110.0, 21), (112.0, 820.0, 140, 170.0, 22), (176.0, 900.0, 80, 130.0, 23)):
        found += village(bearing, away, count, spread, seed, ("tile",), ("white", "white", "plaster"))
    return found


# Where a town or a viewpoint keeps the woods away: bearing from the camera, metres, radius and how much of it is paved.
CLEARINGS = {"vratno": [(6, 250, 190.0, 0.0), (6, 700, 320.0, 0.0), (6, 1400, 450.0, 0.0)], "fuji": [(196, 90, 150.0, 0.0), (196, 900, 420.0, 0.75), (196, 1900, 750.0, 0.75), (196, 3300, 1000.0, 0.75)]}
# Terraces the DEM is too coarse for: bearing, metres, level above sea and radius of the flat top.
MOUNDS = {"fuji": [(180, 80, 875.0, 14.0)]}

# Metres the snow line lies higher than in the Alps: Fuji is bare in high summer, and so are the
# meadows round the Riffelsee in the dry valley of Zermatt.
SNOW_RISE = {"fuji": 1400, "matterhorn": 500, "kinderdijk": -700, "portlandhead": -1200, "westerheversand": -1100, "consuegra": 900, "oirase": -1000, "ansesource": 9000, "kelingking": 9000}

# Islands of the views: where, half the length east to west and north to south, and the height, in metres.
ISLANDS = {"bled": (46.36194, 14.09000, 82.0, 60.0, 10.0)}

VIEWS = {"strbskepleso": strbskepleso, "milesovka": milesovka, "spis": spis, "bled": bled, "fuji": fuji, "kinderdijk": kinderdijk, "portlandhead": portlandhead,
         "westerheversand": westerheversand, "consuegra": consuegra, "plitvice": lambda: plitvice.view(box), "vratno": vratno,
         "oirase": oirase.view}
