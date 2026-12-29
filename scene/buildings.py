"""The few buildings that belong to a view; the elevation data knows nothing about them.

A building is a list of parts (role, vertices, faces) in metres around its own foot: x to the right and y away as
the camera sees it, z up. The role says what it is made of: "dark" wood and roofing, "light" concrete and metal,
"gold" the trim of a roof, "window" glass that is lit at night.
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
    """The chateau of Milešov: a long block of three floors with a tower."""
    parts = house(62.0, 18.0, 15.0, 8.0, 12)
    parts += [box("light", 6.0, 17.0, -12.0, -1.0, 0.0, 34.0), box("dark", 7.0, 16.0, -11.0, -2.0, 34.0, 40.0),
              box("dark", 10.0, 13.0, -8.0, -5.0, 40.0, 47.0)]
    return parts


def hazmburk():
    """The two towers of the ruin, taller than they are, or nobody would see them from 15 km."""
    return [box("light", -26.0, -15.0, -5.0, 5.0, -8.0, 44.0), box("light", 18.0, 27.0, -4.0, 4.0, -8.0, 36.0),
            box("dark", -15.0, 18.0, -3.0, 3.0, -8.0, 9.0)]


def milesovka():
    east, north = (14.0208 - 13.9311) * 111_200 * math.cos(math.radians(50.5549)), (50.4342 - 50.5549) * 111_200
    found = [(math.degrees(math.atan2(east, north)) % 360, math.hypot(east, north), 0.0, hazmburk()),
             (193.0, 3350.0, 12.0, chateau())]
    # Milešov around its chateau, and villages farther out in the plain.
    for seed, (bearing, away, count) in enumerate(((193.5, 3300, 45), (166, 4600, 30), (186, 6200, 35), (203, 7800, 30),
                                                  (171, 9300, 40), (158, 7000, 25), (196, 12000, 40))):
        found += village(bearing, away, count, 130.0, 100 + seed)
    return found


def strbskepleso():
    """Bearing from the camera, metres behind the far shore (or from the camera, where there is no water), turn away
    from facing the camera in degrees and parts."""
    return [(356.0, 80.0, -28.0, hotel()), (325.0, 420.0, 0.0, ski_jump(62.0, 55.0)), (321.0, 470.0, 0.0, ski_jump(40.0, 36.0))]


# What the shader needs to light a view at night, measured in the rendered pictures, so it has to be measured again
# when a building moves. "rooms" is the grid of the windows in pixels of the pictures: the first window, the step to
# the next one across and down, the shift of each row to the left and the slope of the rows. "glows" are soft lights:
# place and radius in picture coordinates (from the bottom left) and colour.
LIGHTS = {
    "strbskepleso": {
        "rooms": [1867.2, 846.6, 13.5, 15.7, 4.75, 0.055],
        "glows": [[0.757, 0.395, 0.07, 0.075, 0.055, 0.034, 0.012],
                  [0.765, 0.35, 0.085, 0.022, 0.085, 0.052, 0.018],
                  [0.3073, 0.536, 0.0016, 0.0025, 0.9, 0.08, 0.05],
                  [0.245, 0.453, 0.0014, 0.0022, 0.75, 0.07, 0.04]],
    },
}

VIEWS = {"strbskepleso": strbskepleso, "milesovka": milesovka}
