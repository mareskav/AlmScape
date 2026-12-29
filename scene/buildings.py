"""The few buildings that belong to a view; the elevation data knows nothing about them.

A building is a list of parts (role, vertices, faces) in metres around its own foot: x to the right and y away as
the camera sees it, z up. The role says what it is made of: "dark" wood and roofing, "light" concrete and metal, "white" paint,
"gold" the trim of a roof, "red" painted wood, "brick", "thatch", "window" glass that is lit at night. "sails" is no body but the hub of a wheel
and the tip of an arm of it, which the wallpaper draws turning; "lamp" is the light of a lighthouse, a single point.
"""
import math
from random import Random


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


def hotel():
    """The Hotel Patria: a tall gable that leans to one side, its long roof running back from the lake."""
    wide, tall, deep = 96.0, 62.0, 56.0
    left, top, right = -wide / 2, -wide / 2 + 0.22 * wide, wide / 2
    v = [(x, y, z) for y in (0.0, deep) for x, z in ((left, 0.0), (top, tall), (right, 0.0))]
    parts = [("dark", v, [(0, 2, 1), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (0, 3, 5, 2)])]
    # The pale edge of the roof around the gable.
    for start, end in (((left, 0.0), (top, tall)), ((top, tall), (right, 0.0))):
        parts.append(beam("gold", (start[0], -0.6, start[1]), (end[0], -0.6, end[1]), 1.4, 2.0))
    # Rows of windows that get shorter with every floor.
    for floor in range(16):
        z = 3.0 + floor * 3.6
        share = (z + 2.0) / tall
        x0, x1 = left + (top - left) * share + 2.5, right + (top - right) * share - 2.5
        x = x0
        while x + 2.2 <= x1:
            parts.append(box("window", x, x + 2.2, -0.4, 0.0, z, z + 2.0))
            x += 3.4
    return parts


def ski_jump(height, run):
    """A jumping hill: the tower and the ramp that comes down from it towards the right."""
    top, lip = (0.0, 0.0, height), (run, -0.3 * run, 0.28 * height)
    parts = [box("light", -2.6, 2.6, -3.0, 3.0, 0.0, height), box("dark", -4.0, 4.0, -4.0, 4.0, height, height + 5.0)]
    middle = [(a + (b - a) * 0.45) for a, b in zip(top, lip)]
    middle[2] -= 0.10 * height      # the ramp sags
    parts += [beam("light", top, middle, 5.0, 2.6), beam("light", middle, lip, 5.0, 2.6)]
    parts.append(box("light", middle[0] - 1.0, middle[0] + 1.0, middle[1] - 1.0, middle[1] + 1.0, 0.0, middle[2]))
    return parts


def house(long, deep, walls, roof, windows=2):
    """A house with a gabled roof, its long side along x."""
    x, y = long / 2, deep / 2
    v = [(a, b, c) for a in (-x, x) for b, c in ((-y - 0.5, walls), (0.0, walls + roof), (y + 0.5, walls))]
    parts = [box("light", -x, x, -y, y, -2.0, walls),
             ("dark", v, [(0, 1, 2), (3, 5, 4), (0, 3, 4, 1), (1, 4, 5, 2), (0, 2, 5, 3)])]
    for i in range(windows):
        at = -x + (i + 0.5) * long / windows
        parts.append(box("window", at - 0.8, at + 0.8, -y - 0.3, -y, 1.2, 3.0))
    return parts


def village(bearing, away, count, spread, seed):
    """Houses strewn around a point, each on its own ground."""
    random = Random(seed)
    east, north = away * math.sin(math.radians(bearing)), away * math.cos(math.radians(bearing))
    found = []
    for _ in range(count):
        a, b = east + random.gauss(0, spread), north + random.gauss(0, spread * 0.6)
        parts = house(random.uniform(9, 18), random.uniform(7, 10), random.uniform(3.5, 6), random.uniform(3, 5))
        found.append((math.degrees(math.atan2(a, b)), math.hypot(a, b), random.uniform(-70, 70), parts))
    return found


def chateau():
    """Skalka above Vlastislav: a long block of three floors with a tower."""
    parts = house(62.0, 18.0, 15.0, 8.0, 12)
    parts += [box("light", 6.0, 17.0, -12.0, -1.0, 0.0, 34.0), box("dark", 7.0, 16.0, -11.0, -2.0, 34.0, 40.0),
              box("dark", 10.0, 13.0, -8.0, -5.0, 40.0, 47.0)]
    return parts


def hazmburk():
    """The two towers of the ruin, a little taller than they are, to be made out from 15 km."""
    return [box("light", -42.0, -26.0, -7.0, 7.0, -8.0, 62.0), box("light", 31.0, 44.0, -6.0, 6.0, -8.0, 52.0),
            box("dark", -26.0, 31.0, -3.0, 3.0, -8.0, 14.0)]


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
        count = max(round(math.hypot(top1[0] - top0[0], top1[1] - top0[1]) / 3.0), 1)
        for i in range(count):
            a, b = i / count, (i + 1) / count
            start, end = ([p + (q - p) * t for p, q in zip(top0, top1)] for t in (a, b))
            low = low0 + (low1 - low0) * a - 6.0      # sunk into the ground
            top = (start[2] + end[2]) / 2 + random.uniform(-1.6, 0.9)
            parts.append(beam("light", (start[0], start[1], low), (end[0], end[1], low), thick, top - low))
            if random.random() < holes and top - low > 14:
                x, y = (start[0] + end[0]) / 2, min(start[1], end[1]) - thick / 2
                z = top - random.uniform(3.0, 7.0)
                parts.append(box("dark", x - 0.5, x + 0.5, y - 0.3, y, z - 1.8, z))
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
    parts.append(drum("light", x, y, 3.2, z - 18, z))
    # The west end of the upper castle and its round bastion.
    parts += ruin([(245, 262, 294, -2), (272, 260, 292, -8), (298, 268, 292, -8)], 5.0, 5, 0.4)
    x, y, z = spis_at(258, 259, -2)
    parts.append(drum("light", x, y, 6.5, z - 26, z))
    # The palaces, front and back.
    parts += ruin([(290, 242, 288, 2), (297, 226, 288, 6), (312, 219, 288, 8), (346, 222, 288, 10)], 9.0, 6, 0.5)
    parts += ruin([(376, 236, 288, 12), (396, 234, 288, 8), (400, 223, 288, 8), (432, 224, 290, 8),
                   (436, 250, 292, 2), (448, 248, 294, 2), (452, 232, 300, 8), (464, 236, 304, 14)], 8.0, 7, 0.5)
    parts += ruin([(298, 258, 292, -12), (330, 250, 292, -14), (350, 262, 292, -10)], 4.0, 8, 0.5)
    parts += ruin([(362, 249, 290, -6), (398, 256, 290, -8), (428, 252, 292, -4), (446, 270, 298, 0)], 4.0, 9, 0.5)
    # The great round tower with its crown.
    x, y, top = spis_at(361.5, 189, 6)
    radius = spis_at(374.0, 189, 6)[0] - x
    parts += [drum("light", x, y, radius, top - 46, top - 2.2), drum("light", x, y, radius * 1.08, top - 2.2, top)]
    parts.append(box("dark", x - 0.6, x + 0.6, y - radius * 1.02, y - radius * 0.9, top - 9, top - 7))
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

def steeple(x, y, half, walls, spire):
    """A tower with a tall pointed cupola."""
    parts = [box("light", x - half, x + half, y - half, y + half, -2.0, walls),
             box("dark", x - half * 1.15, x + half * 1.15, y - half * 1.15, y + half * 1.15, walls, walls + 1.0)]
    belly, top = walls + 0.3 * spire, walls + spire
    for low, high, wide, narrow in ((walls + 1.0, belly, half * 0.95, half * 0.55), (belly, top, half * 0.55, 0.15)):
        v = [(x + i * r, y + j * r, z) for z, r in ((low, wide), (high, narrow)) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        parts.append(("dark", v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)]))
    parts.append(box("window", x - 0.8, x + 0.8, y - half - 0.3, y - half, walls - 7.0, walls - 4.0))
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
    church = house(30.0, 14.0, 13.0, 9.0, 4)
    found = [stand(46.36196, 14.09018, church, ground),
             stand(46.36185, 14.08975, steeple(0.0, 0.0, 4.2, 34.0, 18.0), ground),
             stand(46.36212, 14.08962, house(22.0, 11.0, 9.0, 6.0, 5), ground - 1.0),
             stand(46.36180, 14.09045, house(14.0, 9.0, 7.0, 5.0, 3), ground - 2.0),
             # The stairs up from the landing.
             stand(46.36172, 14.08925, [box("light", -4.0, 4.0, i * 2.2, i * 2.2 + 2.2, -8.0, i * 0.9 - 6.0) for i in range(9)], ground)]
    # The castle: walls along the edge of the cliff, two wings and a tower.
    walls = [box("light", -55.0, 48.0, -20.0, -16.0, -30.0, 8.0), box("light", -55.0, -51.0, -18.0, 16.0, -30.0, 8.0)]
    found += [stand(46.36955, 14.10015, walls + house(34.0, 15.0, 15.0, 8.0, 6), 602.0),
              stand(46.36985, 14.09990, house(26.0, 12.0, 12.0, 7.0, 5), 603.0),
              stand(46.36958, 14.10058, steeple(0.0, 0.0, 5.0, 22.0, 10.0), 602.0),
              stand(46.36820, 14.10980, house(34.0, 16.0, 14.0, 9.0, 5) + steeple(-22.0, 0.0, 4.0, 28.0, 30.0))]
    for seed, (lat, lon, count, spread) in enumerate((
            (46.3690, 14.1125, 45, 140.0), (46.3665, 14.1140, 35, 130.0), (46.3722, 14.1080, 30, 120.0),
            (46.3650, 14.1180, 30, 150.0), (46.3760, 14.1180, 40, 200.0), (46.3690, 14.1350, 30, 220.0),
            (46.3850, 14.1400, 40, 250.0), (46.3950, 14.1500, 35, 250.0))):
        found += village(*from_bled(lat, lon), count, spread, 200 + seed)
    return found


def slope(role, low, high, wide, narrow):
    """A square roof or cupola, from half the width at its foot to half the width at its top."""
    v = [(i * r, j * r, z) for z, r in ((low, wide), (high, narrow)) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    return role, v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)]


def pagoda():
    """The five storeys of the Chureito pagoda, red, under dark roofs with their corners turned up."""
    def square(role, half, low, high):
        return box(role, -half, half, -half, half, low, high)

    parts = [square("light", 5.6, -8.0, 1.0)]
    z = 1.0
    for floor in range(5):
        body, eave, tall = 3.5 - 0.27 * floor, 6.6 - 0.42 * floor, 4.4 if floor == 0 else 2.7
        parts += [square("red", body + 0.9, z, z + 0.35), square("red", body, z, z + tall),
                  square("light", body + 0.05, z + tall - 0.75, z + tall - 0.35),
                  box("dark", -0.6, 0.6, -body - 0.15, -body, z + 0.5, z + min(tall - 1.0, 2.6)),
                  square("red", eave - 1.0, z + tall - 0.3, z + tall), square("dark", eave, z + tall, z + tall + 0.35),
                  slope("dark", z + tall + 0.35, z + tall + 1.7, eave * 0.92, body * 0.75)]
        for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            parts.append(beam("dark", (i * eave * 0.82, j * eave * 0.82, z + tall + 0.2),
                              (i * eave * 1.07, j * eave * 1.07, z + tall + 0.95), 0.6, 0.45))
        z += tall + 1.4
    parts += [square("gold", 0.18, z, z + 7.5)] + [square("gold", 0.75 - 0.07 * i, z + 2.0 + i, z + 2.35 + i) for i in range(5)]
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
        found += village(bearing, away, 2 * count, spread, 300 + seed)
        # Flat white blocks among the gabled roofs.
        random = Random(400 + seed)
        for _ in range(count // 4):
            long, tall = random.uniform(16, 40), random.uniform(7, 15)
            found.append((bearing + math.degrees(random.gauss(0, spread) / away), away + random.gauss(0, spread * 0.6),
                          random.uniform(-70, 70), [box("light", -long / 2, long / 2, -6, 6, -2.0, tall),
                                                    box("window", -long / 2 + 1, long / 2 - 1, -6.2, -6.0, tall - 3, tall - 1.5)]))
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
             loft("light", [(0, 0, 5.45, 5.45, 3.0), (0, 0, 5.4, 5.4, 3.25)], 8),
             loft("thatch", [(0, 0, r, r, z) for r, z in ((5.4, 3.25), (4.75, 5.5), (4.2, 8.0), (3.7, 11.0), (3.35, 14.5))], 8),
             loft("dark", [(0, 0, 3.55, 3.55, 14.3), (0, 0, 3.55, 3.55, 14.9)], 16),
             # The cap, a boat turned upside down.
             loft("thatch", [(0, 0.1, 3.3, 4.2, 14.9), (0, 0.1, 3.0, 4.0, 16.0), (0, 0.2, 2.3, 3.6, 17.2), (0, 0.4, 1.3, 2.9, 18.1), (0, 0.5, 0.3, 2.3, 18.5)], 16),
             box("light", -1.5, 1.5, -4.35, -4.1, 15.0, 15.5), box("dark", -0.5, 0.5, -5.0, -3.0, 16.0, 17.0)]
    # The tail, by which the miller turns the cap into the wind.
    parts += [beam("dark", (0, 3.5, 15.5), (0, 10.5, 1.5), 0.35, 0.35)]
    for side in (-1, 1):
        parts += [beam("dark", (side * 3.6, 0.6, 15.2), (side * 0.4, 9.8, 2.6), 0.22, 0.22), beam("dark", (side * 3.4, 2.0, 15.0), (side * 1.2, 7.4, 7.4), 0.18, 0.18)]
    parts += [beam("dark", (-4.6, 1.2, 15.4), (4.6, 1.2, 15.4), 0.3, 0.3)]
    # Windows in white frames and the door; the faces lean back, so each stands on its own small box.
    for x, z, half, high in ((-1.1, 1.0, 0.45, 1.3), (1.2, 1.0, 0.45, 1.3), (0.0, 6.6, 0.4, 1.0), (0.0, 10.6, 0.35, 0.8)):
        front = -(5.35 if z < 3 else 4.75 - 0.19 * (z - 5.5)) * math.cos(math.pi / 8) - 0.12
        parts += [box("light", x - half - 0.15, x + half + 0.15, front, front + 1.2, z - 0.15, z + high + 0.15),
                  box("window", x - half, x + half, front - 0.05, front, z, z + high)]
    parts = [(role, [(x * tall, y * tall, z * tall) for x, y, z in v], f) for role, v, f in parts]
    return parts + [("sails", [(0.0, -5.0 * tall, 16.5 * tall), (14.0 * tall, -5.0 * tall, 16.5 * tall)], [])]


def cottage(long, deep, walls, roof):
    """A low brick house with a chimney."""
    return [("brick" if role == "light" else role, v, f) for role, v, f in house(long, deep, walls, roof, 3)] + [
        box("light", i * long / 3 - 0.95, i * long / 3 + 0.95, -deep / 2 - 0.25, -deep / 2, 1.05, 3.15) for i in (-1, 0, 1)] + [
        box("brick", long * 0.3, long * 0.3 + 0.8, -0.4, 0.4, walls, walls + roof + 0.9)]


def kinderdijk():
    """Two rows of mills along the canal, all turned to the same wind, with the millers' houses."""
    def stand(ahead, aside, parts, facing=None, yaw=0.0):
        bearing = KINDERDIJK + math.degrees(math.atan2(aside, ahead))
        return bearing, math.hypot(ahead, aside), yaw if facing is None else bearing + 180 - facing, parts

    found = [stand(ahead, aside, windmill(tall), 176.0) for ahead, aside, tall in (
        (107, 51, 1.0), (205, 54, 1.02), (312, 52, 0.98), (430, 55, 1.0), (560, 53, 1.03), (700, 54, 1.0), (860, 54, 1.0),
        (520, -78, 1.0), (640, -80, 1.02), (770, -79, 1.0), (910, -80, 0.98))]
    found += [stand(150, 66, cottage(11, 6.5, 2.9, 3.6), yaw=-38), stand(262, 68, cottage(10, 6.0, 2.8, 3.4), yaw=30),
              stand(366, 66, cottage(12, 6.5, 3.0, 3.6), yaw=-30), stand(575, -92, cottage(12, 7.0, 3.0, 3.6), yaw=20)]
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

    parts = [loft("white", [(0, 0, r, r, z) for r, z in ((4.2, -2.0), (4.05, 1.0), (3.75, 6.0), (3.4, 12.0), (3.1, 17.0), (3.05, 17.6), (3.5, 18.3), (3.5, 18.6))], 40),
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


def white_house(long, deep, walls, roof, storeys=2, chimneys=0):
    """A clapboard house under a red roof: windows with dark panes in two rows and in the gable."""
    parts = [({"light": "white", "dark": "red"}[role], v, f) for role, v, f in house(long, deep, walls, roof, 0)]
    x, y = long / 2, deep / 2
    parts += [box("white", -x - 0.35, -x - 0.05, -y - 0.55, y + 0.55, walls - 0.35, walls), box("white", x + 0.05, x + 0.35, -y - 0.55, y + 0.55, walls - 0.35, walls),
              box("white", -x, x, -y - 0.6, -y - 0.45, walls - 0.3, walls)]
    many = max(round(long / 2.6), 1)
    for floor in range(storeys):
        z = 0.9 + floor * 2.9
        for i in range(many):
            at = -x + (i + 0.5) * long / many
            parts += [box("window", at - 0.5, at + 0.5, -y - 0.06, -y, z, z + 1.6), box("white", at - 0.04, at + 0.04, -y - 0.1, -y, z, z + 1.6),
                      box("white", at - 0.5, at + 0.5, -y - 0.1, -y, z + 0.76, z + 0.84)]
        for side in (-1, 1):
            for at in (-y / 2, y / 2):
                parts.append(box("window", *sorted((side * x, side * (x + 0.06))), at - 0.5, at + 0.5, z, z + 1.6))
    for i in range(chimneys):
        at = (i - (chimneys - 1) / 2) * long * 0.55
        parts += [box("brick", at - 0.5, at + 0.5, -0.45, 0.45, walls, walls + roof + 1.4), box("dark", at - 0.6, at + 0.6, -0.55, 0.55, walls + roof + 1.4, walls + roof + 1.6)]
    return parts


def portlandhead():
    """The lighthouse, the keepers' house with the passage to the tower, and the fences along the edge."""
    side, ahead, level = LIGHTHOUSE

    def stand(aside, deeper, parts, yaw=0.0):
        u, v = side + aside, ahead + deeper
        bearing = 25.0 + math.degrees(math.atan2(u, v))
        return bearing, math.hypot(u, v), yaw + math.degrees(math.atan2(u, v)), parts, level

    found = [stand(0, 0, lighthouse()),
             stand(-20.5, 5.0, white_house(14.0, 9.5, 6.0, 4.6, 2, 2), -14),
             stand(-20.0, -2.6, white_house(5.0, 6.5, 5.6, 2.6, 2), 76),
             stand(-8.3, 2.6, white_house(11.5, 4.2, 2.9, 1.9, 1), -6),
             stand(-37.0, 14.0, white_house(8.5, 6.0, 3.2, 2.6, 1), 22),
             stand(9.0, 6.0, [("red" if role == "dark" else "brick" if role == "light" else role, v, f) for role, v, f in house(4.6, 3.8, 2.6, 1.7, 1)], 18)]
    fence = []
    for (x0, y0), (x1, y1) in (((-44, -8), (-30, -11)), ((-30, -11), (-14, -11)), ((-14, -11), (-3, -9)), ((-3, -9), (6, -7.5)), ((6, -7.5), (10.5, -3)), ((10.5, -3), (12, 5))):
        count = round(math.hypot(x1 - x0, y1 - y0) / 2.4)
        for i in range(count):
            x, y = x0 + (x1 - x0) * i / count, y0 + (y1 - y0) * i / count
            fence.append(box("white", x - 0.06, x + 0.06, y - 0.06, y + 0.06, -1.5, 1.1))
        fence += [beam("white", (x0, y0, up), (x1, y1, up), 0.05, 0.12) for up in (0.45, 0.9)]
    return found + [stand(0, 0, fence)]


# Where a town or a viewpoint keeps the woods away: bearing from the camera, metres, radius and how much of it is paved.
CLEARINGS = {"fuji": [(196, 90, 150.0, 0.0), (196, 900, 420.0, 0.75), (196, 1900, 750.0, 0.75), (196, 3300, 1000.0, 0.75)]}
# Terraces the DEM is too coarse for: bearing, metres, level above sea and radius of the flat top.
MOUNDS = {"fuji": [(180, 80, 875.0, 14.0)]}

# Metres the snow line lies higher than in the Alps: Fuji is bare in high summer.
SNOW_RISE = {"fuji": 1400, "kinderdijk": -700, "portlandhead": -1200, "ansesource": 9000, "kelingking": 9000}

# Islands of the views: where, half the length east to west and north to south, and the height, in metres.
ISLANDS = {"bled": (46.36194, 14.09000, 82.0, 60.0, 10.0)}

VIEWS = {"strbskepleso": strbskepleso, "milesovka": milesovka, "spis": spis, "bled": bled, "fuji": fuji, "kinderdijk": kinderdijk, "portlandhead": portlandhead}
