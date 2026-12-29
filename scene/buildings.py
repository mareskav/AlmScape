"""The few buildings that belong to a view; the elevation data knows nothing about them.

A building is a list of parts (role, vertices, faces) in metres around its own foot: x to the right and y away as
the camera sees it, z up. The role says what it is made of: "dark" wood and roofing, "light" concrete and metal,
"gold" the trim of a roof, "window" glass that is lit at night.
"""
import math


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


def strbskepleso():
    """Bearing from the camera, metres behind the far shore (or from the camera, where there is no water), turn away
    from facing the camera in degrees and parts."""
    return [(356.0, 80.0, -28.0, hotel()), (325.0, 420.0, 0.0, ski_jump(62.0, 55.0)), (321.0, 470.0, 0.0, ski_jump(40.0, 36.0))]


VIEWS = {"strbskepleso": strbskepleso}
