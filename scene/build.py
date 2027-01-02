"""Renders the mountain layers of the wallpaper from Copernicus elevation data.

    blender --background --factory-startup --python scene/build.py -- [--preview] [scene ...]

Needs the Copernicus DEM GLO-30 tiles of the scenes as scene/data/N47_E010.tif and so on.
The output is not a picture but what the wallpaper needs to light one itself:

    <scene>-normal.webp  world normal (x east, y north, z up), shorter on trees
    <scene>.json         its name and the camera
    <scene>-data.webp    R distance (logarithmic), G material, B land: the rest is sky, but lake under the horizon of a view in WATER
    <scene>-shadow.webp  sunlight reaching the point in the morning (R), at noon (G), in the evening (B)
    <scene>-paint.webp   the colour of the buildings as its square root, for a view that has some
    <scene>-flow.webp    where the water of a stream comes from, see oirase.flow_picture()
    <scene>-wash.webp    where that water meets its rocks, see oirase.washed(): R height above it or distance from them,
                         G how far it swings, B the slope of the standing waves
    <scene>-relief.webp  R how much of the sky it sees, G tone of rock, grass or tree and depth of water, B how well
                         snow stays

With --chimneys only the places of the chimneys are found again and written to the <scene>.json that is there.
With --preview the same images go to scene/out/ at quarter size, together with a lit preview.
"""
import json
import math
import random
import re
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
import beaches  # noqa: E402
import oirase  # noqa: E402
import plitvice  # noqa: E402
import buildings  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PREVIEW = "--preview" in ARGS
OUT = ROOT / "out" if PREVIEW else ROOT.parent / "src" / "AlmScape" / "web"
WIDTH, HEIGHT = (640, 400) if PREVIEW else (2560, 1600)

# Where the camera stands, where it looks (degrees from north, clockwise) and how high above the ground.
SCENES = {
    "eibsee": ("Zugspitze from the Eibsee", 47.4650, 10.9800, 182.0, 45.0),
    "matterhorn": ("Matterhorn from the Riffelsee", 45.9835, 7.7620, 262.0, 45.0),
    "montblanc": ("Mont Blanc from Lac Blanc", 45.9820, 6.8920, 190.0, 280.0),
    "jungfrau": ("Eiger, Mönch and Jungfrau from the Männlichen", 46.6130, 7.9410, 148.0, 350.0),
    "watzmann": ("Watzmann from Ramsau", 47.6220, 12.9000, 165.0, 150.0),
    "oeschinensee": ("Blüemlisalp above the Oeschinensee", 46.4985, 7.6990, 101.0, 320.0),
    "hallstatt": ("Dachstein above the Hallstätter See", 47.6000, 13.6700, 197.0, 350.0),
    "strbskepleso": ("High Tatras above Štrbské pleso", 49.1202, 20.0589, 338.0, 14.0),
    "milesovka": ("České středohoří from Milešovka", 50.5549, 13.9311, 163.0, 30.0),
    "spis": ("Spiš Castle", 48.99708, 20.77475, 310.0, 76.0),
    "bled": ("Lake Bled from Mala Osojnica", 46.3592, 14.0822, 57.0, 85.0),
    "fuji": ("Mount Fuji from the Chureito Pagoda", 35.50190, 138.80138, 196.0, 10.0),
    "kinderdijk": ("Kinderdijk windmills", 51.8790, 4.6480, 318.0, 4.0),
    "portlandhead": ("Portland Head Light", 43.6220, -70.2085, 25.0, 13.0),
    "westerheversand": ("Westerheversand Lighthouse", 54.3733, 8.6398, 285.0, 3.6),
    "consuegra": ("Consuegra windmills", 39.4520, -3.6075, 150.0, 5.5),
    "ansesource": ("Anse Source d'Argent", -4.3712, 55.8272, 200.0, 3.4),
    "kelingking": ("Kelingking Beach", -8.7521, 115.4747, 262.0, 6.0),
    "plitvice": ("Plitvice Lakes", 44.8955, 15.6140, 0.0, 4.0),
    "oirase": ("Oirase Stream", 40.5520, 140.9730, 0.0, 3.6),
    "vratno": ("Vrátno windmill", *buildings.VRATNO, 8.0, 1.8),
}
# Horizontal field of view in degrees and the height of the horizon in the picture, 0..1. The camera looks level
# and moves the horizon instead, so that verticals stay vertical. Over a lake deep below it has to be higher.
LENS = (62.0, 0.364)
LENSES = {"oeschinensee": (72.0, 0.35), "hallstatt": (48.0, 0.42), "milesovka": (26.0, 0.68), "spis": (27.0, 0.50), "bled": (56.0, 0.66), "fuji": (46.0, 0.42), "kinderdijk": (50.0, 0.36), "portlandhead": (50.0, 0.42), "westerheversand": (46.0, 0.36), "consuegra": (52.0, 0.42), "plitvice": (48.0, 0.70), "oirase": (56.0, 0.60), "vratno": (52.0, 0.32),
          "ansesource": (56.0, 0.44), "kelingking": (62.0, 0.79)}
# Slopes from so many degrees are bare rock. The woods above the Hallstätter See climb steeper ones.
ROCKY = 36.0
ROCKIER = {"hallstatt": 43.0}
# Where the woods end and where there is nothing but rock, in metres. Both lie lower in the High Tatras.
LINES = (1880.0, 2050.0)
LOWER = {"strbskepleso": (1760.0, 1780.0), "fuji": (2350.0, 2650.0)}
# Farmed country low down: fields and hedges instead of pastures, and hardly a conifer.
LOWLANDS = {"milesovka", "spis", "consuegra", "vratno"}
# Flat land made by rules instead of from elevation data, with canals in polder() and tidal creeks in marsh().
POLDERS = {"kinderdijk", "westerheversand"}
# A dry ridge over a plain, made by rules in ridge().
RIDGES = {"consuegra"}
KARST = {"plitvice", "oirase"}    # water and ground shaped by hand, with falls
# Great walls of the Alps, where snow keeps to ledges and gullies, and how much their rock shows its beds: most in
# limestone laid down in layers.
ALPINE = {"eibsee": 0.6, "watzmann": 0.8, "hallstatt": 0.8, "jungfrau": 0.55, "matterhorn": 0.5, "oeschinensee": 1.0}
# The high ones, seen from afar: there snow lies in fields, couloirs and along ledges, never in flecks.
SNOWFIELDS = {"jungfrau", "matterhorn"}
# Rocky headlands made by rules in headland(), and what the wallpaper needs to draw the open sea before a coast:
# the colour of the shallows, how many metres from the shore the bottom is out of sight, and how much of the swell
# breaks on the shore. The colour of the deep sea is in WATER, like that of a lake.
# The tropical ones have a beach of sand, no winter, and their own rock, whose colour is that of its palest parts.
SEAS = {"portlandhead": {"shallow": (0.045, 0.125, 0.105), "shelf": 60.0, "surf": 1.0},
        "ansesource": {"shallow": (0.36, 0.66, 0.58), "shelf": 170.0, "surf": 0.25, "rock": (0.92, 0.795, 0.735), "sand": (0.80, 0.735, 0.635)},
        "kelingking": {"shallow": (0.22, 0.64, 0.58), "shelf": 210.0, "surf": 1.8, "rock": (0.84, 0.785, 0.67), "sand": (0.82, 0.76, 0.65)}}
# Where the swell bursts against a rock, as [right, ahead, height] in metres from the eye, then the reach and the height
# of the burst in metres; drawn live (splashVertex in web/shader.js).
SURF = {"portlandhead": [[31.5, 122.5, -16.0, 1.8, 3.0], [41.5, 125.7, -16.0, 2.4, 2.5], [58.0, 132.3, -16.0, 1.6, 2.0], [52.4, 121.1, -16.0, 1.4, 2.5], [5.6, 105.6, -16.0, 1.2, 3.5], [-6.3, 100.1, -16.0, 0.9, 3.0]],
        "kelingking": [[298.0, 825.0, -125.0, 3.5, 10.0], [239.0, 636.0, -125.0, 3.0, 8.0], [-121.0, 401.0, -125.0, 3.5, 14.0], [-138.0, 380.0, -125.0, 3.0, 10.0], [-3.0, 434.0, -125.0, 3.0, 9.0], [213.0, 496.0, -125.0, 2.5, 14.0]]}
# How much calmer than the wind says a lake lies among its hills, 0..1: clearer mirror images.
SHELTER = {"bled": 0.65}
# Trees that stir in the wind though too far to be drawn apart, as an ellipse of the picture: x, y from below, half axes.
GROVE = {"bled": [0.595, 0.34, 0.1, 0.055]}
# Rowing boats on a lake, drawn live (web/boats.js): the ends of every crossing as points of the picture from its lower
# left corner, and the speed in metres a second.
BOATS = {"bled": [{"from": [0.83, 0.27], "to": [0.68, 0.305], "speed": 1.3},
                  {"from": [0.2, 0.25], "to": [0.49, 0.315], "speed": 1.4, "start": 0.3},
                  {"from": [0.43, 0.44], "to": [0.68, 0.42], "speed": 1.5, "start": 0.65}]}
# How far the rules of the headlands reach, and their grid.
COASTS = {"portlandhead": (1000.0, 0.5), "ansesource": (620.0, 0.5), "kelingking": (1250.0, 1.0)}
# How much of the red, green and blue light the deep water of the lakes sends back. The Oeschinensee is
# turquoise from glacier meal.
# The state each view is in, offered for choosing by it.
COUNTRIES = {"eibsee": "Germany", "watzmann": "Germany", "hallstatt": "Austria", "jungfrau": "Switzerland",
             "matterhorn": "Switzerland", "oeschinensee": "Switzerland", "montblanc": "France", "strbskepleso": "Slovakia",
             "milesovka": "Czechia", "spis": "Slovakia", "bled": "Slovenia", "fuji": "Japan", "kinderdijk": "Netherlands",
             "portlandhead": "United States", "westerheversand": "Germany", "consuegra": "Spain", "ansesource": "Seychelles", "kelingking": "Indonesia",
             "plitvice": "Croatia", "oirase": "Japan", "vratno": "Czechia"}
# What each view shows, offered for choosing among them.
KINDS = {
    "eibsee": ["Mountains", "Lakes"],
    "matterhorn": ["Mountains", "Lakes"],
    "montblanc": ["Mountains", "Lakes"],
    "jungfrau": ["Mountains"],
    "watzmann": ["Mountains"],
    "oeschinensee": ["Mountains", "Lakes"],
    "hallstatt": ["Mountains", "Lakes"],
    "strbskepleso": ["Mountains", "Lakes"],
    "milesovka": ["Mountains"],
    "spis": ["Castles"],
    "bled": ["Lakes", "Castles", "Mountains"],
    "fuji": ["Mountains"],
    "kinderdijk": ["Windmills"],
    "consuegra": ["Windmills", "Castles"],
    "vratno": ["Windmills"],
    "portlandhead": ["Lighthouses", "Sea and coast"],
    "westerheversand": ["Lighthouses", "Sea and coast"],
    "ansesource": ["Sea and coast"],
    "kelingking": ["Sea and coast"],
    "plitvice": ["Waterfalls and forests", "Lakes"],
    "oirase": ["Waterfalls and forests"],
}
WATER = {"eibsee": (0.012, 0.070, 0.080), "oeschinensee": (0.030, 0.135, 0.165), "hallstatt": (0.013, 0.058, 0.080),
         "strbskepleso": (0.010, 0.045, 0.062), "bled": (0.022, 0.105, 0.092), "kinderdijk": (0.030, 0.052, 0.040), "westerheversand": (0.045, 0.055, 0.050),
         "portlandhead": (0.008, 0.036, 0.052), "ansesource": (0.020, 0.170, 0.235), "kelingking": (0.012, 0.150, 0.225)}
# Views where scrub grows instead of woods: its size and spacing.
SCRUBBY = {"kelingking": 0.42}
CLEARED = []         # the strips of shaped ground of the view being built
ISLE = None          # where the island of the view is
STEP = 8.0           # grid spacing in metres; the elevation data has about 25
REACH = 18_000.0     # how far the terrain goes
# A long lens over a plain looks farther.
FARTHER = {"vratno": 14_000.0, "milesovka": 24_000.0, "fuji": 24_000.0}

M_PER_LAT = 111_200.0
FAR = 25_000.0

# Sun azimuth and altitude of the three baked shadows.
SUNS = [(105.0, 16.0), (180.0, 52.0), (255.0, 16.0)]

rng = np.random.default_rng(7)


def load_tile(path):
    image = bpy.data.images.load(str(path))
    image.colorspace_settings.name = "Non-Color"
    w, h = image.size
    pixels = np.empty(w * h * image.channels, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    data = pixels.reshape(h, w, image.channels)[::-1, :, 0].copy()   # row 0 = north
    bpy.data.images.remove(image)
    return data


def bilinear(grid, row, col):
    row = np.clip(row, 0, grid.shape[0] - 1.001)
    col = np.clip(col, 0, grid.shape[1] - 1.001)
    r, c = row.astype(int), col.astype(int)
    fr, fc = row - r, col - c
    return ((grid[r, c] * (1 - fc) + grid[r, c + 1] * fc) * (1 - fr)
            + (grid[r + 1, c] * (1 - fc) + grid[r + 1, c + 1] * fc) * fr)


def place(name):
    """Makes a scene current: its camera and the rectangle of ground it can see."""
    global CRAGS, SNOWY, BLOCKS, BEECH, RAVINE, POLDER, COAST, TROPIC, STEP, LOWLAND, TREELINE, ROCKLINE, SCRUB, CAMERA_LAT, CAMERA_LON, HEADING, CAMERA_ABOVE_GROUND, M_PER_LON, X_RANGE, Y_RANGE, FOV, HORIZON, ROCK_FROM
    _, CAMERA_LAT, CAMERA_LON, HEADING, CAMERA_ABOVE_GROUND = SCENES[name]
    FOV, HORIZON = LENSES.get(name, LENS)
    ROCK_FROM = ROCKIER.get(name, ROCKY)
    TREELINE, ROCKLINE = LOWER.get(name, LINES)
    CRAGS = ALPINE.get(name, 0)
    SNOWY = name in SNOWFIELDS
    BLOCKS = name == "jungfrau"   # its hump stands near enough to show single blocks of rock
    BEECH = name in KARST      # beech woods with a few firs
    RAVINE = name == "oirase"  # looked at from the water, right under the trees
    LOWLAND, POLDER, COAST = name in LOWLANDS, name in POLDERS, name in SEAS
    SCRUB = SCRUBBY.get(name, 1.0)
    TROPIC = "sand" in SEAS.get(name, {})
    # There the Sun is nearly overhead at noon, now a bit north and now a bit south.
    SUNS[1] = (200.0, 78.0) if TROPIC else (180.0, 52.0)
    # Banks need a finer grid than mountains, and flat land ends at the first line of trees. Ledges need the finest.
    STEP = 2.0 if POLDER or name in RIDGES else COASTS[name][1] if COAST else 0.75 if name in KARST else 8.0
    margin = 100 if COAST or name in KARST else 1500
    M_PER_LON = M_PER_LAT * math.cos(math.radians(CAMERA_LAT))
    edge = (3500.0 if POLDER else 5000.0 if name in RIDGES else COASTS[name][0] if COAST else 560.0 if name in KARST else FARTHER.get(name, REACH)) / math.cos(math.radians(FOV / 2))
    points = [(0.0, 0.0)] + [(edge * math.sin(a), edge * math.cos(a))
                             for a in (math.radians(HEADING + d) for d in (-FOV / 2 - 4, 0, FOV / 2 + 4))]
    xs, ys = zip(*points)
    X_RANGE = (math.floor((min(xs) - margin) / STEP) * STEP, math.ceil((max(xs) + margin) / STEP) * STEP)
    Y_RANGE = (math.floor((min(ys) - margin) / STEP) * STEP, math.ceil((max(ys) + margin) / STEP) * STEP)


def tile_name(lat, lon):
    return f"N{lat:02d}_E{lon:03d}"


def resample(grid, at, axis):
    """Cubic interpolation along one axis; straight lines between the points would show as facets."""
    at = np.clip(at, 1, grid.shape[axis] - 3)
    i = at.astype(int)
    shape = [1, 1]
    shape[axis] = -1
    f = (at - i).reshape(shape)
    a, b, c, d = (np.take(grid, i + k, axis) for k in (-1, 0, 1, 2))
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))


def height_grid():
    xs = np.arange(X_RANGE[0], X_RANGE[1] + STEP, STEP)
    ys = np.arange(Y_RANGE[0], Y_RANGE[1] + STEP, STEP)
    lat, lon = CAMERA_LAT + ys / M_PER_LAT, CAMERA_LON + xs / M_PER_LON
    lats, lons = (range(int(v.min()), int(v.max()) + 1) for v in (lat, lon))
    missing = [tile_name(a, o) for a in lats for o in lons if not (ROOT / "data" / f"{tile_name(a, o)}.tif").exists()]
    if missing:
        raise SystemExit(f"missing elevation tiles in scene/data: {', '.join(missing)}")
    rows = [[load_tile(ROOT / "data" / f"{tile_name(a, o)}.tif") for o in lons] for a in reversed(lats)]
    dem = np.vstack([np.hstack(row) for row in rows]).astype(np.float64)
    # From 50 degrees north on, a tile has fewer columns than rows.
    per_lat, per_lon = rows[0][0].shape
    z = resample(dem, (lats[-1] + 1 - lat) * per_lat - 0.5, 0)
    z = resample(z, (lon - lons[0]) * per_lon - 0.5, 1)
    x, y = np.meshgrid(xs, ys)
    return x, y, z


def polder(x, y):
    """Flat pastures with canals: heights, metres into the water (less than 0 on land), its depth and the share of trees."""
    ahead, aside = buildings.along_canal(x, y)
    ragged = 1.4 * (fractal(x, y, 14, 3, 61) - 0.5) + 2.0 * (fractal(x, y, 60, 2, 62) - 0.5)
    # The canal, and ditches along and between the pastures on both sides.
    wide = np.minimum(aside - buildings.CANAL[0], buildings.CANAL[1] - aside) + ragged
    ditch = np.maximum.reduce([3.0 - np.abs(aside + 38), 2.0 - np.abs(aside - 92),
                               np.where((aside < -38) | (aside > 92), 1.5 - np.abs((ahead + 60) % 170 - 85), -99.0)]) + 0.3 * ragged
    inside = np.maximum(wide, ditch)
    # A low dyke across the pastures on the near side breaks their even run to the horizon. It carries over the ditch.
    cross = np.abs(ahead - 270) + 1.5 * np.maximum(aside + 20, 0)
    inside = np.where(cross < 8, np.minimum(inside, cross - 8), inside)
    z = 1.0 * smooth(0.0, -4.0, inside) + 0.5 * (fractal(x, y, 25, 3, 63) - 0.5) * smooth(-2.0, -8.0, inside)
    # The dike with the road, behind the mills.
    z = z + 2.6 * smooth(9.0, 2.0, np.abs(aside - 116)) + 2.2 * smooth(8.0, 1.5, cross)
    off = np.hypot(x, y)
    z = z + (1.0 - z) * smooth(12.0, 4.0, off)
    trees = smooth(0.56, 0.62, fractal(x, y, 150, 4, 64) + 0.10 * smooth(700, 1700, off)) * smooth(480, 700, off)
    trees = np.maximum(trees * (np.abs(aside - 16) > 75), smooth(2500, 2700, off))
    return z, inside, 0.6 * smooth(0.0, 9.0, wide), trees


def marsh(x, y):
    """A salt marsh cut by winding tidal creeks, with the sea beyond: as polder()."""
    aside, ahead = buildings.before_camera(x, y, HEADING)
    off = np.hypot(x, y)
    bend = 60 * (fractal(x, y, 140, 3, 131) - 0.5) + 14 * (fractal(x, y, 35, 3, 132) - 0.5)
    ragged = 1.6 * (fractal(x, y, 8, 3, 133) - 0.5)
    # One wide creek winds from the camera towards the mound and passes it; smaller ones feed it.
    main = 3.2 - np.abs(aside + bend - np.interp(ahead, (0, 60, 140, 230, 400, 900), (-10, -3, -34, -55, -30, -160)))
    side = 1.2 - np.abs(np.sin((ahead + 1.6 * bend + 0.25 * aside) / 26)) * 9 - 2 * smooth(0.45, 0.6, value_noise(x, y, 45, 134))
    pool = 14 * (fractal(x, y, 28, 3, 135) - 0.68)
    inside = np.maximum.reduce([main, side, pool]) + ragged
    warft = np.hypot(aside - buildings.WARFT[1], (ahead - buildings.WARFT[0]) * 1.3)
    inside = np.where(warft < 52, np.minimum(inside, warft - 52), inside)
    inside = np.where(off < 14, np.minimum(inside, off - 14), inside)
    z = 0.5 * smooth(0.0, -1.5, inside) + 0.35 * (fractal(x, y, 22, 3, 136) - 0.5) * smooth(-1.0, -4.0, inside)
    # Long, uneven flanks: a ring of one slope stood out as a strip with ruled edges.
    z = z + 3.4 * smooth(56, 24, warft + 14 * (fractal(x, y, 18, 3, 137) - 0.5))
    z = z + (0.5 - z) * smooth(12.0, 4.0, off)
    trees = np.zeros(x.shape)
    return z, inside, 0.5 * smooth(0.0, 3.0, inside), trees


def ridge(x, y):
    """A bare ridge over a plain of fields: heights, and the shares of trees and of bare rock."""
    aside, ahead = buildings.before_camera(x, y, HEADING)
    at, to_right, level = zip(*buildings.CREST)
    signed = aside - np.interp(ahead, at, to_right) + 22 * (fractal(x, y, 90, 3, 141) - 0.5)
    # One flank falls away more steeply than the other, and gullies have cut into both.
    off = np.abs(signed) * np.where(signed < 0, 1.1, 0.88)
    off = np.maximum(off + 30 * (fractal(x, y, 34, 3, 149) - 0.5) * smooth(9, 35, off), 0)
    crest = np.interp(ahead, at, level)
    plain = 700 + 7 * (fractal(x, y, 700, 3, 142) - 0.5)
    # Rounded on top, then falling steeply and running out into the plain.
    down = np.interp(off, (0, 14, 30, 90, 170, 280, 450), (0, 0.01, 0.07, 0.55, 0.85, 0.97, 1.0))
    z = crest + (plain - crest) * down
    z = z + (1.6 * (fractal(x, y, 14, 4, 143) - 0.5) + 6 * (fractal(x, y, 60, 3, 144) - 0.5)) * smooth(8, 40, off) * (1 - smooth(280, 450, off))
    # Knobs and old terraces, from just beside the path on, so that it is no razor edge.
    z = z + 2.6 * (fractal(x, y, 9, 3, 150) - 0.5) * smooth(5, 14, off) * (1 - smooth(150, 300, off))
    bare = smooth(0.51, 0.63, fractal(x, y, 16, 4, 145)) * smooth(9, 24, off) * smooth(260, 130, off)
    # Olive groves and stone pines in patches on the plain.
    trees = 0.45 * smooth(0.60, 0.66, fractal(x, y, 120, 4, 146)) * smooth(230, 420, off)
    # The crest is narrower than the castle, which stands on a crag of its own, level under all its walls.
    there, right, turn, long, deep = buildings.CASTLE
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    u, w = (aside - right) * c + (ahead - there) * s, (ahead - there) * c - (aside - right) * s
    outside = np.hypot(np.maximum(np.abs(u) - long, 0), np.maximum(np.abs(w) - deep, 0))
    level = z.flat[np.argmin(np.hypot(u, w))]
    crag = level - 1.7 * np.maximum(outside - 1.5, 0) + (9 * (fractal(x, y, 16, 4, 147) - 0.5)
                                                          + 4 * (fractal(x, y, 6, 3, 151) - 0.5)) * smooth(1, 6, outside)
    bare = np.maximum(bare, smooth(-1.0, 1.5, crag - z) * smooth(1.5, 5, outside + 5 * (fractal(x, y, 9, 3, 148) - 0.5)))
    return np.maximum(z, crag), trees, bare


def headland(x, y):
    """Ledges of tilted rock under a grassy top: heights, metres into the sea (less than 0 on land), the share of
    trees and of bare rock."""
    aside, ahead = buildings.before_camera(x, y, HEADING)
    # The beds run aslant into the sea, so the shore has fingers and clefts along them.
    along, across = 0.94 * aside - 0.34 * ahead, 0.34 * aside + 0.94 * ahead
    beds = fractal(along / 7, across, 3.2, 3, 81)
    clefts = smooth(0.62, 0.80, value_noise(along / 6, across, 6.5, 89))
    # Joints cut the beds into blocks, and some of them have fallen out.
    row = np.floor(across / 3.4 + 0.6 * value_noise(along, across, 9, 90))
    blocks = np.random.default_rng(91).random((256, 256))[row.astype(int) % 256, np.floor(along / 5.5 + 0.37 * row + 0.5 * value_noise(x, y, 7, 92)).astype(int) % 256]
    u = aside + 8 * (blocks - 0.5) + 18 * (fractal(x, y, 30, 4, 82) - 0.5) + 12 * (fractal(along / 4, across, 8, 3, 83) - 0.5) + 9 * clefts
    v = ahead + 14 * (fractal(x, y, 26, 4, 84) - 0.5)
    shore = buildings.SHORE
    off = np.full(x.shape, 1e9)
    for (v0, u0), (v1, u1) in zip(shore, shore[1:]):
        t = np.clip(((v - v0) * (v1 - v0) + (u - u0) * (u1 - u0)) / ((v1 - v0) ** 2 + (u1 - u0) ** 2), 0, 1)
        off = np.minimum(off, np.hypot(v - v0 - t * (v1 - v0), u - u0 - t * (u1 - u0)))
    inside = np.where(u > np.interp(v, *zip(*shore)), off, -off)
    for u0, v0, radius in buildings.SKERRIES:
        inside = np.minimum(inside, (np.hypot(u - u0, v - v0) - radius) * 0.8)
    inland = np.maximum(-inside, 0)
    top = 1.0 + 0.35 * (fractal(x, y, 90, 2, 85) - 0.5)
    z = top * np.interp(inland, *zip(*((0, 0), (2, 0.9), (8, 2.2), (10, 4.6), (15, 6.0), (17, 9.8), (20, 11.2), (22, 13.0), (60, 14.0), (300, 17.0))))
    # Each bed ends in a step; the steps climb a little across the picture, as the beds are tilted.
    bare = smooth(26, 17, inland + 9 * (fractal(x, y, 13, 3, 86) - 0.5))
    tilt = 0.30 * across + 0.05 * along + 1.3 * fractal(x, y, 15, 2, 87)
    level = (z + tilt) / 2.1
    stepped = (np.floor(level) + smooth(0.55, 0.8, level % 1)) * 2.1 - tilt
    z = z + bare * smooth(0.0, 2.5, inland) * (0.85 * (stepped - z) + 2.6 * (beds - 0.5) + 3.0 * (blocks - 0.5) - 1.5 * clefts)
    z = np.where(inside < 0, np.maximum(z, 0.06 + 0.12 * np.minimum(inland, 3)), 0.0)
    # A level yard for the lighthouse.
    yard = np.hypot((aside - buildings.LIGHTHOUSE[0] + 9) / 1.7, ahead - buildings.LIGHTHOUSE[1] - 3)
    z = z + (buildings.LIGHTHOUSE[2] - z) * smooth(15, 9, yard)
    bare = bare * smooth(8, 11, yard)
    trees = smooth(30, 45, inland) * smooth(165, 200, ahead) * smooth(0.36, 0.44, fractal(x, y, 60, 3, 88) + 0.25 * smooth(200, 320, ahead))
    return z, inside, trees, bare


def lagoon(x, y):
    """A beach before a wooded hill: as headland(), and the share of sand."""
    aside, ahead = buildings.before_camera(x, y, HEADING)
    u = aside + 2.2 * (fractal(x, y, 22, 3, 101) - 0.5)
    off = beaches.to_line(u, ahead, [(right, forth) for forth, right in beaches.LAGOON])
    inside = np.where(u > np.interp(ahead, *zip(*beaches.LAGOON)), off, -off)
    inland = np.maximum(-inside, 0)
    z = np.interp(inland, *zip(*((0, 0), (3, 0.28), (8, 0.75), (16, 1.35), (26, 2.0), (40, 4), (75, 17), (130, 42), (220, 78), (400, 110))))
    z = z * (1 + 0.7 * (fractal(x, y, 130, 4, 102) - 0.5) * smooth(30, 70, inland))
    # Feet and tides leave it uneven.
    z = z + smooth(1.5, 6, inland) * (0.10 * (fractal(x, y, 5, 3, 103) - 0.5) + 0.35 * (fractal(x, y, 17, 2, 104) - 0.5))
    ragged = inland + 10 * (fractal(x, y, 18, 4, 105) - 0.5)
    # Far off rocks reach down to the water.
    rocky = smooth(400, 440, ahead)
    bare = np.maximum(smooth(0.60, 0.68, fractal(x, y, 45, 4, 106)) * smooth(45, 65, inland), rocky * smooth(22, 14, ragged))
    # The foam lies round the boulders, too.
    for right, forth, half, deep, *_ in beaches.BOULDERS:
        inside = np.minimum(inside, np.where(inside > 0, np.hypot(aside - right, ahead - forth) - 0.8 * max(half, deep), 1e9))
    return np.where(inland > 0, np.maximum(z, 0.02), 0.0), inside, smooth(17, 24, ragged), bare, smooth(25, 17, ragged) * (1 - rocky)


def cliffs(x, y):
    """A ridge and high cliffs round a beach, seen from their edge: as lagoon()."""
    aside, ahead = buildings.before_camera(x, y, HEADING)
    u = aside + 9 * (fractal(x, y, 38, 4, 111) - 0.5) + 3 * (fractal(x, y, 9, 3, 112) - 0.5)
    v = ahead + 9 * (fractal(x, y, 38, 4, 113) - 0.5) + 3 * (fractal(x, y, 9, 3, 114) - 0.5)
    # Buttresses with clefts between them run down the faces.
    ribs = 7 * (fractal(x, y, 17, 3, 115) - 0.5)
    z, inside = np.zeros(x.shape), np.full(x.shape, -1e9)      # inside the land, for now
    foot = ((0, 0.0), (2, 0.05), (5, 0.10), (9, 0.38), (13, 0.62), (16, 0.68), (20, 0.90), (26, 1.0))
    for (u0, v0, h0, w0), (u1, v1, h1, w1) in zip(beaches.RIDGE, beaches.RIDGE[1:]):
        t = np.clip(((u - u0) * (u1 - u0) + (v - v0) * (v1 - v0)) / ((u1 - u0) ** 2 + (v1 - v0) ** 2), 0, 1)
        off, high, wide = np.hypot(u - u0 - t * (u1 - u0), v - v0 - t * (v1 - v0)), h0 + t * (h1 - h0), w0 + t * (w1 - w0)
        # Its back is rounded, below it the walls fall to the sea.
        into = wide + 26 + ribs - off
        own = high * np.interp(into, *zip(*foot)) * (1 - 0.16 * np.minimum(off / (wide + 8), 1) ** 2)
        z, inside = np.maximum(z, own), np.maximum(inside, into)
    into = beaches.within(u, v, list(beaches.CLIFFS)) + ribs
    plateau = np.interp(ahead, (0, 150, 300, 700, 1200), (112, 96, 108, 128, 150)) + 16 * (fractal(x, y, 120, 3, 116) - 0.5)
    z = np.maximum(z, plateau * np.interp(into, *zip(*((d * 1.35, h * 0.86) for d, h in foot), (70, 0.96), (120, 1.0))))
    inside = np.maximum(inside, into)
    for right, forth, radius, high in beaches.STACKS:
        # Only a core within the rock of walls(), for the trees on its top, and its footing in the sea.
        off = np.hypot(aside - right, ahead - forth)
        z = np.maximum(z, (high - 3) * smooth(0, 0.15 * radius, 0.45 * radius - off))
        inside = np.maximum(inside, 0.75 * radius - off)
    # The beach lies in the bay between them.
    line = np.interp(aside, *zip(*beaches.SURF)) + 5 * (fractal(x, y, 40, 3, 117) - 0.5)
    bay = np.where((aside > -40) & (aside < 200), line - ahead, -1e9)
    shore = np.interp(bay, (0, 5, 16, 34, 58, 85, 130), (0, 0.4, 1.8, 3.0, 4.8, 13, 34))
    sand = (z < shore + 1.5 * fractal(x, y, 8, 3, 118)) & (bay > 0) & (bay < 50 + 16 * fractal(x, y, 16, 3, 123))
    z, inside = np.maximum(z, np.where(bay > 0, shore, 0)), np.maximum(inside, bay)
    # Beds of limestone, some harder than others.
    gy, gx = np.gradient(z, STEP)
    steep = np.degrees(np.arctan(np.hypot(gx, gy)))
    level = (z + 7 * (fractal(x, y, 80, 3, 119) - 0.5)) / 9.0
    z = z + smooth(42, 60, steep) * smooth(3, 12, z) * (2.6 * (smooth(0.35, 0.65, level % 1) - level % 1) + 5 * (fractal(x, y, 8, 3, 120) - 0.5))
    bare = smooth(41, 53, blur(steep, 1.5) + 22 * (fractal(x, y, 24, 4, 121) - 0.5)) * (1 - sand)
    bare = np.maximum(bare, smooth(7, 3, z + 4 * (fractal(x, y, 14, 3, 122) - 0.5)) * (1 - sand))
    trees = (1 - bare) * (1 - blur(sand.astype(np.float64), 2.0)) * smooth(4, 9, z)
    return np.where(inside > 0, np.maximum(z, 0.05), 0.0), -inside, trees, bare, blur(sand.astype(np.float64), 1.0)


def on_ground(z):
    """The height of the terrain at metres to the right of the camera and ahead of it."""
    c, s = math.cos(math.radians(HEADING)), math.sin(math.radians(HEADING))
    return lambda aside, ahead: bilinear(z, (ahead * c - aside * s - Y_RANGE[0]) / STEP, (aside * c + ahead * s - X_RANGE[0]) / STEP)


def turned(parts):
    """Parts given to the right of the camera and ahead of it, turned to east and north."""
    c, s = math.cos(math.radians(HEADING)), math.sin(math.radians(HEADING))
    return [(role, [(a * c + v * s, v * c - a * s, h, *place) for a, v, h, *place in points], sides)
            for role, points, sides in parts]


def walls(x, y, z, inside, trees, bare):
    """The rock of Kelingking over its terrain, and the terrain taken out of its way: the notches of the sea would
    else be filled with it. Takes and returns what cliffs() does, with the parts for raise_buildings()."""
    parts = turned(beaches.kelingking_walls(on_ground(z)))
    aside, ahead = buildings.before_camera(x, y, HEADING)
    sea = ~((aside > -40) & (aside < 200) & (ahead < np.interp(aside, *zip(*beaches.SURF))))
    ridge = np.zeros(x.shape, bool)
    for (u0, v0, _, w0), (u1, v1, _, w1) in zip(beaches.RIDGE, beaches.RIDGE[1:]):
        t = np.clip(((aside - u0) * (u1 - u0) + (ahead - v0) * (v1 - v0)) / ((u1 - u0) ** 2 + (v1 - v0) ** 2), 0, 1)
        ridge |= np.hypot(aside - u0 - t * (u1 - u0), ahead - v0 - t * (v1 - v0)) < w0 + t * (w1 - w0) + 42
    coast = beaches.within(aside, ahead, list(beaches.CLIFFS))
    low = sea & (z < 16) & (ridge | (coast > -20) & (coast < 45))
    # Flat rock under the overhang, then water right up to the foot of the wall.
    wet = low & (z < 6)
    z = np.where(wet, 0.0, np.where(low, 0.02, z))
    return z, np.where(wet, np.maximum(inside, 0.5), inside), np.where(low, 0.0, trees), np.where(low, 1.0, bare), parts


def blur(v, metres):
    """Gaussian blur, by three box filters."""
    n = max(round(metres / STEP), 1)
    for axis in (0, 1):
        for _ in range(3):
            pad = [(n + 1, n) if a == axis else (0, 0) for a in (0, 1)]
            total = np.cumsum(np.pad(v, pad, mode="edge"), axis=axis)
            size = v.shape[axis]
            v = (np.take(total, range(2 * n + 1, 2 * n + 1 + size), axis) - np.take(total, range(size), axis)) / (2 * n + 1)
    return v


def value_noise(x, y, scale, seed):
    table = np.random.default_rng(seed).random((256, 256))
    u, v = x / scale, y / scale
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    fu, fv = u - i, v - j
    fu, fv = fu * fu * (3 - 2 * fu), fv * fv * (3 - 2 * fv)
    a, b = table[i % 256, j % 256], table[(i + 1) % 256, j % 256]
    c, d = table[i % 256, (j + 1) % 256], table[(i + 1) % 256, (j + 1) % 256]
    return (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv


def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def fractal(x, y, scale, octaves, seed):
    """Noise in several sizes down from scale, 0..1."""
    total = sum(0.55 ** i * value_noise(x + 37 * i, y - 53 * i, scale / 2.1 ** i, seed + i) for i in range(octaves))
    return total / sum(0.55 ** i for i in range(octaves))


def gullies(x, y, gx, gy, size, seed):
    """Furrows of the given width that run down the slope, -1..1: waves across it around scattered points."""
    steep = np.hypot(gx, gy) + 1e-6
    ax, ay = -gy / steep, gx / steep
    u, v = x / size, y / size
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    tables = np.random.default_rng(seed).random((2, 256, 256))
    total, weight = 0.0, 1e-6
    for di in (-1, 0, 1):
        for dj in (-1, 0, 1):
            ox, oy = tables[:, (i + di) % 256, (j + dj) % 256]
            dx, dy = u - i - di - ox, v - j - dj - oy
            w = np.exp(-2.2 * (dx * dx + dy * dy))
            total = total + w * np.cos(2 * math.pi * (dx * ax + dy * ay))
            weight = weight + w
    return total / weight


def erode(x, y, z, water):
    """The relief that the elevation data is too coarse for: sharp crests, gullies and ledges."""
    dry = 1 - smooth(0.0, 0.25, blur(water, 60))
    broad = blur(z, 40)
    gy, gx = np.gradient(broad, STEP)
    slope = np.hypot(gx, gy)
    crag = blur(np.maximum(smooth(0.5, 1.0, slope), 0.75 * smooth(2000, 2500, z) * smooth(0.35, 0.75, slope)), 50)
    # Right before the camera the big shapes would stand there like tents.
    crag = crag * (0.15 + 0.85 * smooth(400, 2600, np.hypot(x, y)))
    # The radar rounds the crests off.
    z = z + (z - broad) * (0.25 + 1.0 * crag) * dry
    ridged = 0.0
    for i, scale in enumerate((310, 140, 66, 31)):
        ridged = ridged + 0.56 ** i * (1 - np.abs(2 * value_noise(x + 0.6 * y, y - 0.6 * x, scale, 60 + i) - 1)) ** 2
    z = z + 46 * (ridged - 0.7) * crag * dry
    for i, size in enumerate((230, 115, 58, 30)):
        gy, gx = np.gradient(z if i else broad, STEP)
        steep = np.hypot(gx, gy)
        # Wandering, or those of the Alps run side by side like organ pipes.
        aside = 1.4 * size * (fractal(x, y, 3 * size, 3, 120 + i) - 0.5) if CRAGS else 0.0
        furrow = gullies(x + aside, y - aside, gx, gy, size, 70 + i)
        # Between them stand ribs with a sharp edge.
        furrow = 0.5 * furrow - np.abs(furrow) + 0.4
        # Uneven along their way, or the face would look like a curtain.
        depth = size * (0.02 + 0.10 * crag) * (0.25 + 1.3 * value_noise(x, y, 1.7 * size, 90 + i))
        z = z + depth * smooth(0.3, 1.0, steep) * furrow * dry * ((1.0, 0.9, 0.65, 0.45)[i] if CRAGS else 1.0)
    if CRAGS:
        # Not so near the camera as to lift or sink it.
        return ledges(x, y, z, smooth(0.55, 1.0, slope) * smooth(150, 1200, np.hypot(x, y)) * dry)
    # Beds of harder rock make ledges, tilted a bit.
    for thick, seed in ((52, 80), (21, 81)):
        bed = (z + 0.10 * x - 0.06 * y + 150 * fractal(x, y, 420, 6, seed)) / thick
        # They come and go along the face, or it would look ruled.
        there = smooth(0.42, 0.62, fractal(x, y, 260, 4, seed + 4))
        z = z + 0.09 * thick * np.sin(2 * math.pi * bed) * there * crag * smooth(0.5, 1.1, slope) * dry
    return z


def beds(x, y, z):
    """The height across the strata of a great wall, tilted and gently folded."""
    return z + 0.12 * x - 0.07 * y + 190 * fractal(x, y, 900, 3, 130) + 60 * (fractal(x, y, 140, 3, 131) - 0.5)


def snowfields(x, y, z, broad):
    """How well snow stays on a high mountain, where only shapes big enough to be seen from the valley have a say."""
    gy, gx = np.gradient(blur(z, 24), STEP)
    slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    hollow = np.clip((blur(z, 130) - blur(z, 30)) / 22, -1, 1)
    # Couloirs, in the very furrows that erode() cuts first.
    gy, gx = np.gradient(blur(broad, 30), STEP)
    aside = 1.4 * 230 * (fractal(x, y, 3 * 230, 3, 120) - 0.5)
    couloir = smooth(-0.25, -0.75, gullies(x + aside, y - aside, gx, gy, 230, 70)) * smooth(0.5, 0.9, np.hypot(gx, gy))
    # Lines on the ledges of ledges(), broken here and there.
    part = beds(x, y, z) / 96 % 1
    ledge = smooth(0.24, 0.10, np.minimum(part, 1 - part)) * smooth(0.42, 0.60, fractal(x, y, 260, 3, 140))
    drifts = fractal(x, y, 520, 3, 141) - 0.5
    return np.clip(0.42 + (47 - slope) / 30 + 0.35 * hollow + 0.34 * couloir + 0.30 * ledge + 0.5 * drifts, 0, 1)


def ledges(x, y, z, there):
    """The strata of a great wall, tilted and gently folded: every bed weathers back into a ledge at its foot and top
    and stands as a wall between them."""
    folded = beds(x, y, z)
    for thick, share, seed in ((96, 0.5, 132), (38, 0.4, 133)):
        bed = folded / thick - np.floor(folded / thick)
        # Here and there they are broken, or the face would look ruled.
        whole = smooth(0.40, 0.62, fractal(x, y, 230, 4, seed))
        z = z + CRAGS * share * thick * (smooth(0.22, 0.78, bed) - bed) * whole * there
    return z


def lakes(x, y, z):
    """Lakes are perfectly level in the elevation data. A point is water when its whole neighbourhood is, after
    which the shore is grown back, with the small bays and points that the data is too coarse for."""
    gy, gx = np.gradient(z, STEP)
    flat = np.hypot(gx, gy) < 0.004
    core = blur(flat.astype(np.float64), 24) > 0.985
    level = blur(((blur(core.astype(np.float64), 30) > 0.02) & flat).astype(np.float64), 10)
    return smooth(0.35, 0.65, level + 0.7 * (fractal(x, y, 90, 4, 31) - 0.5) * smooth(0.0, 0.2, level) * smooth(1.0, 0.8, level))


def raise_island(x, y, z, water, lat, lon, long, wide, height):
    """An island too small for the elevation data, which has plain water there: long and wide are half axes."""
    east, north = (lon - CAMERA_LON) * M_PER_LON, (lat - CAMERA_LAT) * M_PER_LAT
    r = np.hypot((x - east) / long, (y - north) / wide) + 0.25 * (fractal(x, y, 30, 3, 57) - 0.5)
    level = float(bilinear(z, (north - Y_RANGE[0]) / STEP, (east - X_RANGE[0]) / STEP))
    z = np.where(r < 1.15, level + height * smooth(1.1, 0.4, r) + 0.8 * smooth(1.15, 0.9, r), z)
    return z, water * smooth(0.92, 1.08, r), r


def depth_of(x, y, water):
    """How deep the lakes are, 0 along the shore to 1: guessed from the distance to it, with shoals."""
    far = 2 * blur(water, 35) - 1 + 0.35 * (fractal(x, y, 160, 4, 33) - 0.5)
    return np.clip(far, 0, 1) * water


def fields(x, y):
    """The patchwork of a farmed lowland: a tone for every field, and how far each point is from its edge."""
    c, s = math.cos(0.5), math.sin(0.5)
    u, v = (x * c + y * s) / 330, (y * c - x * s) / 200
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    tables = np.random.default_rng(41).random((3, 256, 256))
    first, second, tone = np.full(x.shape, 9.0), np.full(x.shape, 9.0), np.zeros(x.shape)
    for di in (-1, 0, 1):
        for dj in (-1, 0, 1):
            a, b = (i + di) % 256, (j + dj) % 256
            # Square distances make fields with straight sides rather than cells.
            away = np.maximum(np.abs(u - i - di - tables[0, a, b]), np.abs(v - j - dj - tables[1, a, b]))
            closer = away < first
            second = np.where(closer, first, np.minimum(second, away))
            tone = np.where(closer, tables[2, a, b], tone)
            first = np.minimum(first, away)
    return tone, second - first


def shape(x, y, z, strips):
    """Lays the ground along the strips of a view. Also tells how near to them every point is (metres past their
    top), and where the rock strips are."""
    near, crag, roof = np.full(x.shape, 1e9), np.zeros(x.shape), np.full(x.shape, -1e9)
    for a, b, top, side, rocky in strips:
        dx, dy = b[0] - a[0], b[1] - a[1]
        t = np.clip(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy), 0, 1)
        away = np.hypot(x - a[0] - t * dx, y - a[1] - t * dy)
        # A ragged edge and broken ledges, not a mound.
        away = away + 9 * (fractal(x, y, 45, 4, 55) - 0.5)
        level = a[2] + t * (b[2] - a[2]) - 1.0
        w = smooth(top + side, top, away)
        z = z * (1 - w) + (level + 5 * (fractal(x, y, 22, 3, 56) - 0.5) * smooth(0, 10, away - 4)) * w
        near = np.minimum(near, away - top)
        roof = np.maximum(roof, level + 1.5 - np.maximum(away - top, 0) * (1.0 if side < 30 else 0.35))
        if rocky:
            # Grass keeps to some of its ledges.
            crag = np.maximum(crag, w * smooth(0.36, 0.52, fractal(x, y, 16, 3, 58)) * smooth(-7, 1, away - top))
    if strips:
        # The elevation data has the walls and the trees on them in it: nothing near stands above the strips.
        z = z - np.maximum(z - roof, 0) * smooth(190, 110, near)
    return z, near, crag


def classify(x, y, z, broad, water):
    """Rock and forest shares of every grid point, the rest is meadow; how well snow stays, and how open the sky is."""
    gy, gx = np.gradient(z, STEP)
    fine = np.degrees(np.arctan(np.hypot(gx, gy)))
    gy, gx = np.gradient(broad, STEP)
    slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    wobble = fractal(x, y, 220, 5, 1)
    # Grass grows on every ledge that is level enough, and higher up only there.
    steep = 0.55 * fine + 0.45 * slope + (wobble - 0.5) * 26
    rock = np.maximum(smooth(ROCK_FROM - 1, ROCK_FROM + 9, steep), smooth(ROCKLINE, ROCKLINE + 450, z + (steep - 24) * 22))
    treeline = smooth(TREELINE, TREELINE - 260, z + (fractal(x, y, 330, 5, 21) - 0.5) * 900)
    # Woods keep to the steeper ground and leave the gentle one to the pastures.
    clearing = fractal(x, y, 520, 6, 3) + 0.012 * np.clip(slope - 17, -10, 12)
    clearing = clearing + 0.25 * smooth(1300, 500, np.hypot(x, y))      # the camera looks over a wood
    clearing = clearing + 0.13 * smooth(0.0, 0.06, blur(water, 50))     # and they come down to the lakes
    valley = smooth(1150, 900, z) * smooth(16, 7, slope)        # flat valley floor: fields
    forest = treeline * (1 - rock) * smooth(0.37, 0.47, clearing) * (1 - valley * smooth(0.60, 0.48, clearing))
    if LOWLAND:
        # Woods on the hills, copses here and there, and hedges or alleys along some edges of the fields.
        woods = smooth(8, 14, slope + (clearing - 0.5) * 18)
        copse = smooth(0.66, 0.72, fractal(x, y, 380, 5, 41))
        hedge = (fields(x, y)[1] < 0.07) * (fractal(x, y, 700, 3, 43) > 0.55)
        forest = np.maximum.reduce([woods, copse, 0.8 * hedge]) * (1 - rock)
    # Waves keep a strip of gravel bare along the shore, here wide, there none.
    beach = smooth(0.02, 0.2, blur(water, 10)) * smooth(0.35, 0.65, fractal(x, y, 110, 4, 32))
    rock = np.maximum(rock, 0.6 * beach)
    # Snow slides off steep faces and gathers in hollows, most of all in the gullies that run down them. Single
    # ledges count for less than the face they are in, or the snow would lie in stripes.
    hollow = np.clip((blur(z, 24) - z) / 5, -1, 1) + 0.6 * np.clip((blur(z, 70) - z) / 18, -1, 1)
    # In the Alps gullies and ledges say where it lies, and chance has less of a say.
    gathers, chance = (0.45, 0.25) if CRAGS else (0.32, 0.5)
    hold = np.clip(0.5 + (47 - 0.55 * fine - 0.45 * slope) / 42 + gathers * hollow + chance * (fractal(x, y, 70, 3, 9) - 0.5), 0, 1)
    if SNOWY:
        hold = snowfields(x, y, z, broad)
    return forest * (1 - smooth(0.05, 0.4, water)) * (1 - 0.8 * beach), rock, hold, sky_view(x, y, z)


def sky_view(x, y, z):
    """How much of the sky a point sees past the mountains around it, 0..1; hills nearby are left to the renderer."""
    every = 4
    x, y, z = (v[::every, ::every] for v in (x, y, z))
    hidden = 0.0
    for k in range(12):
        dx, dy = math.sin(k * math.pi / 6), math.cos(k * math.pi / 6)
        rise = np.zeros_like(z)
        for distance in np.geomspace(90, 5000, 14):
            other = bilinear(z, (y + dy * distance - Y_RANGE[0]) / STEP / every, (x + dx * distance - X_RANGE[0]) / STEP / every)
            rise = np.maximum(rise, (other - z) / distance)
        hidden = hidden + rise * rise / (1 + rise * rise)
    return 1 - hidden / 12


def on_grid(v, like):
    """Brings what was worked out on a coarser grid back to the full one."""
    every = 4
    row, col = np.indices(like.shape) / every
    return bilinear(v, row, col)


def make_image(name, rgb):
    """A float image over the ground plane, sampled by the materials."""
    h, w = rgb.shape[:2]
    image = bpy.data.images.new(name, w, h, alpha=True, float_buffer=True)
    image.colorspace_settings.name = "Non-Color"
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = rgb
    image.pixels.foreach_set(rgba.ravel())
    image.pack()
    return image


def save_exactly(rgb, path):
    """Bytes that hold numbers, without loss."""
    h, w = rgb.shape[:2]
    image = bpy.data.images.new("exact", w, h)
    image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(np.dstack([rgb, np.ones((h, w))]).astype(np.float32).ravel())
    image.filepath_raw, image.file_format = str(path), "WEBP"
    image.save(quality=100)


def new_mesh(name, vertices, faces, smooth_faces=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    if smooth_faces:
        mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), dtype=bool))
    return mesh


def terrain(x, y, z):
    """The ground as a mesh; it has millions of points, too many for lists."""
    ny, nx = z.shape
    index = np.arange(nx * ny, dtype=np.int32).reshape(ny, nx)
    corners = np.stack([index[:-1, :-1], index[:-1, 1:], index[1:, 1:], index[1:, :-1]], axis=-1).reshape(-1, 4)
    mesh = bpy.data.meshes.new("terrain")
    mesh.vertices.add(nx * ny)
    mesh.vertices.foreach_set("co", np.stack([x, y, z], axis=-1).astype(np.float32).ravel())
    mesh.loops.add(corners.size)
    mesh.loops.foreach_set("vertex_index", corners.ravel())
    mesh.polygons.add(len(corners))
    mesh.polygons.foreach_set("loop_start", np.arange(0, corners.size, 4, dtype=np.int32))
    mesh.polygons.foreach_set("use_smooth", np.ones(len(corners), dtype=bool))
    mesh.update(calc_edges=True)
    obj = bpy.data.objects.new("terrain", mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def conifer(name, whorls, wide, loose, bare):
    """A spruce, fir or larch one unit tall: whorls of boughs, each a drooping spine with twigs to both sides.
    The lowest part of the trunk is bare; loose: how irregular it is."""
    vertices = [(0.011 * math.cos(a), 0.011 * math.sin(a), 0) for a in (0, 2.1, 4.2)] + [(0, 0, 1.0)]
    faces = [(0, 1, 3), (1, 2, 3), (2, 0, 3)]
    for whorl in range(whorls):
        t = (whorl + random.uniform(0, 0.6)) / whorls
        foot = bare + (0.985 - bare) * t
        tier = wide * ((1 - t) ** 0.85 + 0.03) * random.uniform(1 - 0.6 * loose, 1.08)
        count = 7 if t < 0.8 else 5
        turn = random.uniform(0, 2 * math.pi)
        for k in range(count):
            angle = turn + 2 * math.pi * (k + random.uniform(-0.3, 0.3)) / count
            length = tier * random.uniform(1 - loose, 1.1)
            out, side = (math.cos(angle), math.sin(angle)), (-math.sin(angle), math.cos(angle))
            # Young boughs at the top rise, old ones hang.
            rise = (1.1 * t - 0.45 + random.uniform(-0.15, 0.15)) * length
            spine = [(length * u, foot + rise * u - 0.18 * length * u * (1 - u)) for u in (0.12, 0.3, 0.48, 0.66, 0.84, 1.0)]
            for i in range(5):
                (r0, z0), (r1, z1) = spine[i], spine[i + 1]
                reach = length * (0.40, 0.46, 0.40, 0.28, 0.15)[i]
                for way in (-1, 1):
                    far = reach * way * random.uniform(0.6, 1.15)
                    ahead = r1 + abs(far) * random.uniform(0.25, 0.6)
                    start = len(vertices)
                    vertices += [(r0 * out[0], r0 * out[1], z0), (r1 * out[0], r1 * out[1], z1),
                                 (ahead * out[0] + far * side[0], ahead * out[1] + far * side[1],
                                  z1 - abs(far) * random.uniform(0.2, 0.6))]
                    faces.append((start, start + 1, start + 2))
    return new_mesh(name, vertices, faces, smooth_faces=False)


def broadleaf(name, puffs, leaves=170, size_of=1.0):
    """A beech or maple one unit tall: a trunk and a dome of overlapping clumps, each of so many sprays of leaves."""
    vertices = [(0.02 * math.cos(a), 0.02 * math.sin(a), h) for h in (0, 0.4) for a in (0, 2.1, 4.2)]
    faces = [(s, (s + 1) % 3, (s + 1) % 3 + 3, s + 3) for s in range(3)]
    for i in range(puffs):
        # The clumps sit on an egg, spread evenly by the golden angle.
        up = (i + 0.5) / puffs
        around, out = i * 2.39996 + random.uniform(-0.3, 0.3), 0.27 * math.sin(math.pi * up ** 0.8) ** 0.6 * random.uniform(0.75, 1.1)
        size = random.uniform(0.08, 0.15)
        centre = Vector((out * math.cos(around), out * math.sin(around), 0.24 + 0.64 * up))
        for _ in range(leaves):
            way = Vector([random.gauss(0, 1) for _ in range(3)]).normalized()
            middle = centre + way * size * random.uniform(0.55, 1.1)
            a = way.cross(Vector([random.gauss(0, 1) for _ in range(3)])).normalized()
            b = (a.cross(way) + way * random.uniform(-0.6, 0.6)) * 0.7
            spread = random.uniform(0.012, 0.024) * size_of
            start = len(vertices)
            vertices += [middle - a * spread, middle + b * spread, middle + a * spread, middle - b * spread]
            faces.append((start, start + 1, start + 2, start + 3))
    return new_mesh(name, vertices, faces, smooth_faces=False)


def in_sight(x, y, z, camera):
    """1 at the grid points whose trees could be seen past the terrain before them, with some margin."""
    every = 4
    x, y, z = (v[::every, ::every] for v in (x, y, z))
    eye = camera.location
    best = np.full(z.shape, -1e9)
    away = np.hypot(x, y) + 1e-6
    for part in 1 - np.geomspace(0.01, 0.985, 90):
        ground = bilinear(z, (y * part - Y_RANGE[0]) / STEP / every, (x * part - X_RANGE[0]) / STEP / every)
        best = np.maximum(best, (ground - eye.z) / (away * part))
    return ((z + 60 - eye.z) / away > best).astype(np.float64)


def scatter(name, mesh, points, tall, wide, tone, turned=None):
    """Puts a copy of the mesh on every point; done by geometry nodes, as there are hundreds of thousands."""
    model = bpy.data.objects.new(name, mesh)
    cloud = bpy.data.meshes.new(f"{name}-points")
    cloud.vertices.add(len(points))
    cloud.vertices.foreach_set("co", points.astype(np.float32).ravel())
    scale = np.column_stack([wide, wide, tall]).astype(np.float32)
    cloud.attributes.new("size", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", scale.ravel())
    turn = np.zeros_like(scale)
    turn[:, 2] = rng.uniform(0, 2 * math.pi, len(points)) if turned is None else turned
    cloud.attributes.new("turn", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", turn.ravel())
    cloud.attributes.new("tone", "FLOAT", "POINT").data.foreach_set("value", tone.astype(np.float32))

    group = bpy.data.node_groups.new(name, "GeometryNodeTree")
    group.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    group.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    start, end = group.nodes.new("NodeGroupInput"), group.nodes.new("NodeGroupOutput")
    place_ = group.nodes.new("GeometryNodeInstanceOnPoints")
    info = group.nodes.new("GeometryNodeObjectInfo")
    info.inputs["Object"].default_value = model
    info.inputs["As Instance"].default_value = True
    group.links.new(start.outputs[0], place_.inputs["Points"])
    group.links.new(info.outputs["Geometry"], place_.inputs["Instance"])
    for attribute, socket in (("size", "Scale"), ("turn", "Rotation")):
        read = group.nodes.new("GeometryNodeInputNamedAttribute")
        read.data_type = "FLOAT_VECTOR"
        read.inputs["Name"].default_value = attribute
        group.links.new(read.outputs["Attribute"], place_.inputs[socket])
    group.links.new(place_.outputs[0], end.inputs[0])
    obj = bpy.data.objects.new(f"{name}-all", cloud)
    obj.modifiers.new("trees", "NODES").node_group = group
    bpy.context.collection.objects.link(obj)


def forest(x, y, z, share, water, camera, conifers, leafy):
    """Grows a closed forest where the ground is wooded and the camera can see it."""
    # The mixture: spruces and slimmer firs, larches higher up, beeches and maples lower down.
    leaves_of = (1100, 0.40) if RAVINE else (170, 1.0)      # where they hang close by, the sprays must not look like cards
    kinds = {
        "spruce": [conifer(f"spruce{i}", n, w, 0.3, 0.04) for i, (n, w) in enumerate(((30, 0.17), (34, 0.15), (27, 0.19), (32, 0.16)))],
        "fir": [conifer(f"fir{i}", n, w, 0.25, 0.07) for i, (n, w) in enumerate(((34, 0.115), (30, 0.13)))],
        "larch": [conifer(f"larch{i}", n, w, 0.5, 0.12) for i, (n, w) in enumerate(((22, 0.18), (20, 0.16)))],
        "broadleaf": [broadleaf(f"broadleaf{i}", n, *leaves_of) for i, n in enumerate((26, 32, 22))],
    }
    for kind, meshes in kinds.items():
        for mesh in meshes:
            mesh.materials.append(conifers if kind in ("spruce", "fir") else leafy)

    heading = math.radians(HEADING)
    forward = np.array([math.sin(heading), math.cos(heading)])
    right = np.array([forward[1], -forward[0]])
    half = math.tan(math.radians(FOV / 2)) * 1.08
    seen = on_grid(in_sight(x, y, z, camera), z)
    chosen = []
    # As close together as crowns are; farther away, where one tree is a few pixels, somewhat fewer and larger.
    # From a summit a crown close below the camera shows its single leaves, as big flat patches.
    clear = 330 if CLEARED else 150 if LOWLAND else 80 if SCRUB < 1 else 12    # a castle is looked at across open grass
    for near, far, spacing, larger in ((0, 900, 6.5, 1.0), (900, 2500, 5.2, 1.0), (2500, 5000, 6.5, 1.1),
                                       (5000, 9500, 9.0, 1.3), (9500, 18000, 14.0, 1.6)):
        spacing *= SCRUB
        px, py = np.meshgrid(np.arange(X_RANGE[0], X_RANGE[1], spacing), np.arange(Y_RANGE[0], Y_RANGE[1], spacing))
        ahead = px * forward[0] + py * forward[1]
        aside = px * right[0] + py * right[1]
        keep = (ahead > clear) & (ahead >= near) & (ahead < far) & (np.abs(aside) < ahead * half + 40)
        px, py = px[keep], py[keep]
        px = px + rng.uniform(-0.6, 0.6, px.shape) * spacing
        py = py + rng.uniform(-0.6, 0.6, py.shape) * spacing
        row, col = (py - Y_RANGE[0]) / STEP, (px - X_RANGE[0]) / STEP
        wooded = bilinear(share, row, col)
        # Closed inside; where the forest thins out it breaks up into clumps rather than into single trees.
        clump = 0.6 * value_noise(px, py, 38, 11) + 0.4 * value_noise(px, py, 14, 12)
        closed = smooth(0.30, 0.75, wooded + 0.9 * (clump - 0.5))
        # Single trees stand out on the meadow.
        closed = np.maximum(closed, 0.05 * smooth(0.02, 0.3, wooded))
        # Small gaps where trees fell.
        closed *= 0.96 - 0.8 * smooth(0.76, 0.86, value_noise(px, py, 30, 13))
        keep = (rng.random(px.shape) < closed) & (bilinear(seen, row, col) > 0) & (bilinear(water, row, col) < 0.1)
        chosen.append(np.column_stack([px, py, bilinear(z, row, col), wooded, np.full(px.shape, larger)])[keep])
    px, py, pz, wooded, larger = np.vstack(chosen).T

    # Stands of similar age, a few giants, and stunted trees on the edges and near the treeline.
    age = 0.65 * value_noise(px, py, 130, 14) + 0.35 * value_noise(px, py, 40, 15)
    tall = (13 + 17 * age) * rng.uniform(0.72, 1.18, px.shape) * (0.55 + 0.45 * smooth(0.15, 0.8, wooded))
    tall *= (1 - 0.5 * smooth(1450, 1850, pz)) * larger
    for a, b, *_ in CLEARED:
        # Only bushes and low trees climb a castle hill.
        tall *= 0.25 + 0.75 * smooth(150, 320, np.hypot(px - (a[0] + b[0]) / 2, py - (a[1] + b[1]) / 2))
    if ISLE is not None:
        # The trees of an island are old park trees kept low enough to show the church.
        on = bilinear(ISLE.astype(np.float64), (py - Y_RANGE[0]) / STEP, (px - X_RANGE[0]) / STEP) > 0.5
        tall = np.where(on, np.minimum(tall * 0.6, 14.0), tall)
    stand = 0.6 * value_noise(px, py, 210, 16) + 0.4 * value_noise(px, py, 50, 17)
    luck = rng.random(px.shape)
    leaves = smooth(1350, 850, pz) * (0.06 + 0.75 * smooth(0.48, 0.66, stand))
    larches = smooth(1150, 1600, pz) * (0.08 + 0.6 * smooth(0.5, 0.68, stand))
    if POLDER:
        leaves, tall = 1.0, 0.7 * tall
    if TROPIC:
        leaves, larches, tall = 1.0, 0.0, 0.6 * SCRUB * tall
    elif COAST:
        # Wind and salt keep them low, and let little but spruces grow.
        leaves, larches, tall = 0.0, 0.0, 0.5 * tall
    if LOWLAND:
        leaves = 0.75 + 0.25 * smooth(0.4, 0.6, stand)
    if BEECH:
        leaves, larches, tall = 0.6 + 0.35 * smooth(0.4, 0.6, stand), 0.0, 0.7 * tall
    kind = np.select([luck < leaves, luck < leaves + larches, rng.random(px.shape) < 0.25], [3, 2, 1], 0)
    for number, (name, meshes) in enumerate(kinds.items()):
        variant = rng.integers(len(meshes), size=px.shape)
        for i, mesh in enumerate(meshes):
            own = (kind == number) & (variant == i)
            if not own.any():
                continue
            height = tall[own] * (0.8 if name == "broadleaf" else 1.0)
            # Low trees are broader for their height, and those in the open too.
            wide = height ** 0.75 * 2.2 * rng.uniform(0.85, 1.15, own.sum())
            scatter(f"{name}{i}", mesh, np.column_stack([px, py, pz - 0.6])[own], height, wide,
                    rng.random(own.sum()) * 0.6 + age[own] * 0.4)
        print(f"{name}: {(kind == number).sum()}")


def palms(name, x, y, z, share, crowns, trunks):
    """Coconut palms along a beach, which lean over the water, and in the woods behind it."""
    u, v, tall = np.array(beaches.PALMS[name], dtype=float).T
    if name == "ansesource":
        far = rng.uniform(45, 420, 1500)
        side = rng.uniform(-0.6, 0.3, far.shape) * far
        u, v, tall = np.append(u, side), np.append(v, far), np.append(tall, rng.uniform(11, 19, far.shape))
    else:
        side = rng.uniform(-30, 135, 90)
        back = np.interp(side, *zip(*beaches.SURF)) - rng.uniform(54, 100, side.shape)
        u, v, tall = np.append(u, side), np.append(v, back), np.append(tall, rng.uniform(9, 15, side.shape))
    c, s = math.cos(math.radians(HEADING)), math.sin(math.radians(HEADING))
    px, py = u * c + v * s, v * c - u * s
    row, col = (py - Y_RANGE[0]) / STEP, (px - X_RANGE[0]) / STEP
    listed = np.arange(len(u)) < len(beaches.PALMS[name])
    keep = listed | (bilinear(share, row, col) > 0.6)
    turned = np.where(listed, rng.normal(0, 0.6, u.shape), rng.uniform(0, 6.28, u.shape)) - math.radians(HEADING)
    variant = np.where(listed, np.arange(len(u)) % 4, rng.integers(2, 6, u.shape))
    for i, lean in enumerate((0.42, 0.30, 0.20, 0.52, 0.08, 0.14)):
        own = keep & (variant == i)
        trunk, trunk_faces, crown, faces = beaches.coconut(lean, 26, i)
        points = np.column_stack([px, py, bilinear(z, row, col) - 0.1])[own]
        for part, vertices, sides, material in (("trunk", trunk, trunk_faces, trunks), ("crown", crown, faces, crowns)):
            mesh = new_mesh(f"palm-{part}{i}", vertices, sides, smooth_faces=part == "trunk")
            mesh.materials.append(material)
            scatter(f"palm-{part}{i}", mesh, points, tall[own], tall[own], 0.2 + 0.6 * ((px[own] * 7.13) % 1), turned[own])


def boulders(x, y, z, stones):
    """The granite of a beach: the boulders that have their place, and any number of them far off."""
    c, s = math.cos(math.radians(HEADING)), math.sin(math.radians(HEADING))
    dice = random.Random(3)
    all_ = [(*boulder, 1) for boulder in beaches.BOULDERS]
    for _ in range(70):
        ahead = dice.uniform(330, 520)
        half = dice.uniform(3, 9)
        all_.append((np.interp(ahead, *zip(*beaches.LAGOON)) + dice.uniform(-16, 6), ahead, half, half * 0.85, half * dice.uniform(0.9, 1.7), dice.uniform(0, 3), 0))
    for _ in range(34):
        # Bare domes above the trees of the hill.
        ahead, half = dice.uniform(110, 420), dice.uniform(7, 15)
        all_.append((np.interp(ahead, *zip(*beaches.LAGOON)) - dice.uniform(38, 210), ahead, half, half * 0.8, half * dice.uniform(1.8, 2.6), dice.uniform(0, 3), 0))
    balls = {}
    for detail in (5, 6, 7):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=detail)
        ball = bpy.context.object.data
        points = np.empty(len(ball.vertices) * 3, dtype=np.float32)
        ball.vertices.foreach_get("co", points)
        balls[detail] = ball, points.reshape(-1, 3)
        bpy.data.objects.remove(bpy.context.object)
    for number, (aside, ahead, half, deep, high, turn, near) in enumerate(all_):
        ball, points = balls[(7 if half > 2 else 6) if near else 5]
        mesh = ball.copy()
        # Only the near ones show their runnels and splits.
        shape, cut = (beaches.weathered(points, (half, deep, high), 200 + number) if near
                      else (beaches.granite(points, (half, deep, high), 200 + number), None))
        mesh.vertices.foreach_set("co", shape.astype(np.float32).ravel())
        if near:
            mesh.attributes.new("groove", "FLOAT", "POINT").data.foreach_set("value", cut.astype(np.float32))
        mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), dtype=bool))
        mesh.materials.clear()
        mesh.materials.append(stones)
        mesh.update()
        boulder = bpy.data.objects.new(f"boulder{number}", mesh)
        east, north = aside * c + ahead * s, ahead * c - aside * s
        boulder.location = (east, north, float(bilinear(z, (north - Y_RANGE[0]) / STEP, (east - X_RANGE[0]) / STEP)) - 0.1)
        boulder.rotation_euler = (0, 0, turn)
        bpy.context.collection.objects.link(boulder)


def reeds(name, blades, spread, wide):
    """A clump of reed or tall grass, one unit high: narrow blades that bend outwards."""
    vertices, faces = [], []
    for _ in range(blades):
        around, lean, tall = random.uniform(0, 2 * math.pi), random.uniform(0.02, 0.35), random.uniform(0.55, 1.0)
        foot = [random.gauss(0, spread) for _ in range(2)]
        turn = random.uniform(0, 2 * math.pi)
        start = len(vertices)
        for h in (0.0, 0.4, 0.75, 1.0):
            across = wide * (1 - h) ** 0.6
            for side in (-1, 1):
                vertices.append((foot[0] + lean * h * h * math.cos(around) + side * across * math.cos(turn),
                                 foot[1] + lean * h * h * math.sin(around) + side * across * math.sin(turn), h * tall))
        faces += [(start + 2 * i, start + 2 * i + 1, start + 2 * i + 3, start + 2 * i + 2) for i in range(3)]
    return new_mesh(name, vertices, faces, smooth_faces=False)


def banks(x, y, z, inside, leafy, reedy=1.0):
    """Reed along the water and tall grass on the ground close by."""
    heading = math.radians(HEADING)
    half = math.tan(math.radians(FOV / 2)) * 1.1
    for name, blades, spread, wide in (("reed", 34, 0.16, 0.010), ("grass", 46, 0.30, 0.012)):
        for near, far, spacing in ((8, 60, 0.42), (60, 160, 0.7), (160, 450, 1.3), (450, 1300, 2.6)):
            if name == "grass" and near > 100 or name == "reed" and COAST:
                break
            u, v = np.meshgrid(np.arange(-far * half - 10, far * half + 10, spacing), np.arange(near, far, spacing))
            u, v = (w[np.abs(u) < v * half + 5] for w in (u, v))
            u, v = u + rng.uniform(-0.5, 0.5, u.shape) * spacing, v + rng.uniform(-0.5, 0.5, u.shape) * spacing
            px, py = u * math.cos(heading) + v * math.sin(heading), v * math.cos(heading) - u * math.sin(heading)
            row, col = (py - Y_RANGE[0]) / STEP, (px - X_RANGE[0]) / STEP
            wet, patch = bilinear(inside, row, col), value_noise(px, py, 11, 71)
            if name == "reed":
                share = smooth(-3.0, -1.0, wet) * smooth(1.3, 0.3, wet) * smooth(0.25, 0.6, patch)
                tall = (1.0 + 1.1 * patch) * (1 + spacing / 8) * reedy
            else:
                share, tall = smooth(-0.2, -1.5, wet) * (0.35 + 0.65 * patch), 0.22 + 0.40 * patch * value_noise(px, py, 3, 72)
                share = share * smooth(160, 70, v)      # thins out, or the tufts end in a line across the flat field
            keep = rng.random(u.shape) < share
            if not keep.any():
                continue
            mesh = reeds(f"{name}{near}", blades, spread, wide * (1 + near / 90))
            mesh.materials.append(leafy)
            tall = tall[keep] * rng.uniform(0.7, 1.2, keep.sum())
            scatter(f"{name}{near}", mesh, np.column_stack([px, py, bilinear(z, row, col) - 0.05])[keep], tall,
                    np.maximum(tall, spacing), rng.random(keep.sum()) * 0.7 + 0.3 * patch[keep])


def mound(x, y, z, leafy):
    """Rough grass over the mound, which lies beyond the grass of banks(): bare it is one slab, green or white."""
    heading = math.radians(HEADING)
    u, v = np.meshgrid(np.arange(-55.0, 55.0), np.arange(-43.0, 43.0))
    u, v = (w + rng.uniform(-0.5, 0.5, w.shape) for w in (u, v))
    aside, ahead = buildings.WARFT[1] + u, buildings.WARFT[0] + v
    px, py = aside * math.cos(heading) + ahead * math.sin(heading), ahead * math.cos(heading) - aside * math.sin(heading)
    patch = value_noise(px, py, 9, 138)
    keep = rng.random(u.shape) < smooth(58, 44, np.hypot(u, v * 1.3)) * smooth(0.2, 0.7, patch)
    mesh = reeds("mound", 46, 0.30, 0.034)
    mesh.materials.append(leafy)
    tall = (0.2 + 0.45 * patch[keep]) * rng.uniform(0.7, 1.2, keep.sum())
    row, col = (py[keep] - Y_RANGE[0]) / STEP, (px[keep] - X_RANGE[0]) / STEP
    scatter("mound", mesh, np.column_stack([px[keep], py[keep], bilinear(z, row, col) - 0.05]), tall,
            np.maximum(tall, 1.0), rng.random(keep.sum()) * 0.7 + 0.3 * patch[keep])


def crest(x, y, z, leafy):
    """Long grass along the top of the low dyke of polder(), or its line is lost in the flat fields around it."""
    heading = math.radians(buildings.KINDERDIJK)
    aside = np.arange(-260.0, -20.0, 0.6)
    aside, ahead = aside + rng.uniform(-0.3, 0.3, aside.shape), 270 + rng.uniform(-1.8, 1.8, aside.shape)
    px, py = aside * math.cos(heading) + ahead * math.sin(heading), ahead * math.cos(heading) - aside * math.sin(heading)
    patch = value_noise(px, py, 9, 139)
    mesh = reeds("crest", 40, 0.35, 0.040)
    mesh.materials.append(leafy)
    tall = (0.3 + 0.7 * patch) * rng.uniform(0.7, 1.2, patch.shape)
    row, col = (py - Y_RANGE[0]) / STEP, (px - X_RANGE[0]) / STEP
    scatter("crest", mesh, np.column_stack([px, py, bilinear(z, row, col) - 0.05]), tall, np.maximum(tall, 1.0),
            rng.random(patch.shape) * 0.7 + 0.3 * patch)


class Material:
    """An emission material: its colour is the data to be written into the picture."""

    def __init__(self, name):
        self.material = bpy.data.materials.new(name)
        self.material.use_nodes = True
        self.tree = self.material.node_tree
        self.tree.nodes.clear()
        self.output = self.node("ShaderNodeOutputMaterial")
        self.emission = self.node("ShaderNodeEmission")
        self.tree.links.new(self.emission.outputs[0], self.output.inputs["Surface"])
        self.geometry = self.node("ShaderNodeNewGeometry")

    def node(self, kind, **settings):
        node = self.tree.nodes.new(kind)
        for key, value in settings.items():
            setattr(node, key, value)
        return node

    def feed(self, socket, value):
        if isinstance(value, bpy.types.NodeSocket):
            self.tree.links.new(value, socket)
        else:
            socket.default_value = value

    def math(self, operation, a, b=0.0):
        node = self.node("ShaderNodeMath", operation=operation)
        self.feed(node.inputs[0], a)
        self.feed(node.inputs[1], b)
        return node.outputs[0]

    def vector(self, operation, a, b=(0, 0, 0)):
        node = self.node("ShaderNodeVectorMath", operation=operation)
        self.feed(node.inputs[0], a)
        self.feed(node.inputs[1], b)
        return node.outputs[0]

    def grey(self, value):
        node = self.node("ShaderNodeCombineXYZ")
        for socket in node.inputs:
            self.feed(socket, value)
        return node.outputs[0]

    def attribute(self, name, kind):
        node = self.node("ShaderNodeAttribute", attribute_name=name, attribute_type=kind)
        return node.outputs["Fac"]

    def noise(self, vector, scale, detail, roughness):
        node = self.node("ShaderNodeTexNoise", noise_dimensions="3D")
        for name, value in (("Vector", vector), ("Scale", scale), ("Detail", detail), ("Roughness", roughness)):
            self.feed(node.inputs[name], value)
        return node.outputs["Fac"]

    def ground(self, image):
        """Samples a ground plane image at the shaded point."""
        shifted = self.vector("SUBTRACT", self.geometry.outputs["Position"], (X_RANGE[0] - STEP / 2, Y_RANGE[0] - STEP / 2, 0))
        uv = self.vector("MULTIPLY", shifted, (1 / (image.size[0] * STEP), 1 / (image.size[1] * STEP), 0))
        node = self.node("ShaderNodeTexImage", image=image, extension="EXTEND")
        self.tree.links.new(uv, node.inputs["Vector"])
        separate = self.node("ShaderNodeSeparateColor")
        self.tree.links.new(node.outputs["Color"], separate.inputs[0])
        return separate.outputs

    def emit(self, r, g=None, b=None):
        if g is None:
            self.feed(self.emission.inputs["Color"], r)
            return
        combine = self.node("ShaderNodeCombineColor")
        for socket, value in zip(combine.inputs, (r, g, b)):
            self.feed(socket, value)
        self.tree.links.new(combine.outputs[0], self.emission.inputs["Color"])


def cracks(m, position):
    """0 along the joints of the rock, up to 1 between them; they are stretched along the fall of the face."""
    ridge = m.noise(m.vector("MULTIPLY", position, (1, 1, 0.45)), 1 / 38, 6, 0.6)
    return m.math("MINIMUM", m.math("MULTIPLY", m.math("ABSOLUTE", m.math("SUBTRACT", ridge, 0.5)), 7), 1)


def bedding(m, position):
    """The thin tilted beds of the rock of a headland, as headland() has them."""
    s, c = math.sin(math.radians(HEADING)), math.cos(math.radians(HEADING))
    aside, ahead = Vector((c, -s, 0)), Vector((s, c, 0))
    along, across = 0.94 * aside - 0.34 * ahead, 0.34 * aside + 0.94 * ahead
    turned = m.node("ShaderNodeCombineXYZ")
    for socket, way in zip(turned.inputs, (0.16 * along, 0.22 * across - Vector((0, 0, 0.08)), 0.30 * across + 0.05 * along + Vector((0, 0, 1)))):
        node = m.node("ShaderNodeVectorMath", operation="DOT_PRODUCT")
        m.feed(node.inputs[0], position)
        m.feed(node.inputs[1], way)
        m.tree.links.new(node.outputs["Value"], socket)
    return m.noise(turned.outputs[0], 1 / 1.6, 5, 0.62)


def bed_height(m, position):
    """The height across the beds of rock, tilted like the ledges of ledges() and gently folded."""
    height = m.node("ShaderNodeVectorMath", operation="DOT_PRODUCT")
    m.feed(height.inputs[0], position)
    height.inputs[1].default_value = (0.12, -0.07, 1.0)
    return m.math("ADD", height.outputs["Value"], m.math("MULTIPLY", m.noise(position, 1 / 320, 2, 0.5), 110))


def strata(m, position, thick, long, detail=1.0):
    """A value for every bed of rock of about the given thickness, which changes but slowly along it over the given
    length."""
    folded = bed_height(m, position)
    flat = m.node("ShaderNodeSeparateXYZ")
    m.tree.links.new(position, flat.inputs[0])
    at = m.node("ShaderNodeCombineXYZ")
    for socket, value in zip(at.inputs, (m.math("DIVIDE", flat.outputs[0], long), m.math("DIVIDE", flat.outputs[1], long),
                                         m.math("DIVIDE", folded, thick))):
        m.feed(socket, value)
    return m.noise(at.outputs[0], 1.0, detail, 0.6)


def off_half(m, value, by):
    """by times how far a noise is from its middle."""
    return m.math("MULTIPLY", m.math("SUBTRACT", value, 0.5), by)


def closeness(m, position, reach=3200, over=1800):
    """1 for rock close to the camera, 0 beyond reach metres. The camera stands high above zero, so the distance is the
    level one."""
    away = m.node("ShaderNodeVectorMath", operation="LENGTH")
    m.feed(away.inputs[0], m.vector("MULTIPLY", position, (1, 1, 0)))
    return m.math("MINIMUM", m.math("MAXIMUM", m.math("DIVIDE", m.math("SUBTRACT", reach, away.outputs["Value"]), over), 0), 1)


def materials(kind, classes, lie):
    """The materials of one of the four passes: of the terrain, the conifers, the trees that lose their leaves, the
    crowns of palms, and boulders."""
    ground, conifers, leafy, palmy, stones = (Material(f"{name}-{kind}") for name in ("ground", "conifers", "leafy", "palmy", "stones"))
    for m, is_tree in ((ground, False), (conifers, True), (leafy, True), (palmy, True), (stones, False)):
        position = m.geometry.outputs["Position"]
        if not is_tree:
            rock, wood, water = (1.0, 0.0, 0.0) if m is stones else list(m.ground(classes))[:3]
            if m is not stones and (POLDER or COAST):
                # Holds the metres to the bank, so that it stays sharp between the points of the grid.
                water = m.math("MINIMUM", m.math("MAXIMUM", m.math("MULTIPLY", water, 8), 0), 1)
        if kind == "normal":
            normal = m.geometry.outputs["Normal"]
            if not is_tree:
                # What is finer than the grid.
                bump = m.node("ShaderNodeBump")
                bump.inputs["Distance"].default_value = 30
                m.feed(bump.inputs["Strength"], m.math("MULTIPLY", m.math("SUBTRACT", 1, water), m.math("ADD", 0.05, m.math("MULTIPLY", rock, 0.95))))
                m.feed(bump.inputs["Height"], m.math("ADD", m.noise(position, 1 / 30, 7, 0.72), m.math("MULTIPLY", cracks(m, position), 0.55)))
                if CRAGS and m is not stones:
                    # Shelves of the thin beds, and near the camera edges finer than the coarse grain of the rock.
                    coarse = m.math("ADD", m.noise(m.vector("MULTIPLY", position, (1, 1, 1.7)), 1 / 38, 7, 0.6), m.math("MULTIPLY", cracks(m, position), 0.55))
                    shelves = m.math("ADD", coarse, m.math("MULTIPLY", strata(m, position, 15, 260), 0.5 * CRAGS))
                    near = closeness(m, position)
                    edges = m.math("ABSOLUTE", m.math("SUBTRACT", m.noise(m.vector("MULTIPLY", position, (1, 1, 2.2)), 1 / 11, 5, 0.6), 0.5))
                    m.feed(bump.inputs["Height"], m.math("SUBTRACT", shelves, m.math("MULTIPLY", m.math("MULTIPLY", edges, near), 0.7)))
                    # Close by, the steep sides of the coarse bumps would show as black specks.
                    gentle = m.math("SUBTRACT", 1, m.math("MULTIPLY", near, 0.3))
                    m.feed(bump.inputs["Strength"], m.math("MULTIPLY", m.math("MULTIPLY", m.math("SUBTRACT", 1, water), m.math("ADD", 0.05, m.math("MULTIPLY", rock, 0.95))), gentle))
                if COAST:
                    bump.inputs["Distance"].default_value = 2.4
                    m.feed(bump.inputs["Strength"], m.math("MULTIPLY", m.math("SUBTRACT", 1, water), m.math("ADD", 0.15, m.math("MULTIPLY", rock, 0.85))))
                    m.feed(bump.inputs["Height"], m.math("ADD", bedding(m, position), m.math("MULTIPLY", m.noise(position, 1 / 4, 7, 0.68), 0.7)))
                if TROPIC:
                    # The rain has worn the rock downwards; sand is all but smooth.
                    size = 1.6 if m is stones or CAMERA_ABOVE_GROUND < 5 else 5.0
                    worn = m.noise(m.vector("MULTIPLY", position, (1, 1, 0.22)), 1 / size, 7, 0.62)
                    bump.inputs["Distance"].default_value = 0.55 * size
                    m.feed(bump.inputs["Strength"], m.math("MULTIPLY", m.math("SUBTRACT", 1, water), m.math("ADD", 0.16, m.math("MULTIPLY", rock, 0.56))))
                    m.feed(bump.inputs["Height"], m.math("ADD", m.math("MULTIPLY", worn, 1.0), m.math("MULTIPLY", m.noise(position, 1 / size, 8, 0.7), 0.6)))
                normal = bump.outputs["Normal"]
            else:
                # Mostly the one of the whole crown, as light spreads among the leaves. It is shorter than that of
                # the ground, which tells them apart.
                around = m.vector("MULTIPLY", m.node("ShaderNodeTexCoord").outputs["Object"], (4, 4, 0.5))
                turned = m.node("ShaderNodeVectorTransform", vector_type="NORMAL", convert_from="OBJECT", convert_to="WORLD")
                m.feed(turned.inputs[0], around)
                if m is palmy:
                    # A thin crown has no such dome, and it may lean far from the foot of its trunk.
                    normal = m.vector("ADD", normal, (0, 0, 0.9))
                else:
                    normal = m.vector("ADD", m.vector("MULTIPLY", normal, (0.45, 0.45, 0.45)), m.vector("NORMALIZE", turned.outputs[0]))
                normal = m.vector("MULTIPLY", m.vector("NORMALIZE", m.vector("ADD", normal, (0, 0, 0.15))), (0.6, 0.6, 0.6))
            m.emit(m.vector("ADD", m.vector("MULTIPLY", normal, (0.5, 0.5, 0.5)), (0.5, 0.5, 0.5)))
        elif kind == "data":
            camera = m.node("ShaderNodeCameraData")
            depth = m.math("DIVIDE", m.math("LOGARITHM", m.math("MAXIMUM", m.math("DIVIDE", camera.outputs["View Distance"], 10), 1), math.e),
                           math.log(FAR / 10))
            # Material: 0 rock, 0.2 meadow, 0.4 forest floor, 0.58 conifer, 0.64 tree that loses its leaves.
            if is_tree:
                m.emit(depth, 0.58 if m is conifers else 0.64, 1.0)
            else:
                land = m.math("SUBTRACT", 1, water)
                material = m.math("ADD", m.math("MULTIPLY", m.math("SUBTRACT", 1, rock), 0.2), m.math("MULTIPLY", wood, 0.2))
                m.emit(depth, m.math("MULTIPLY", material, land), land)
        elif kind == "relief":
            near = m.node("ShaderNodeAmbientOcclusion", samples=6)
            near.inputs["Distance"].default_value = 18 if is_tree else 12 if COAST else 60
            if is_tree:
                tone = m.math("ADD", m.math("MULTIPLY", m.attribute("tone", "INSTANCER"), 0.7), 0.15)
                m.emit(near.outputs["AO"], tone, 1.0)
            else:
                hold, sky, deep = (0.0, 1.0, 0.0) if m is stones else list(m.ground(lie))[:3]
                # Rock lies in beds, which weather to different greys; grass is only patchy.
                beds = m.noise(m.vector("MULTIPLY", position, (0.12, 0.12, 1.6)), 1 / 45, 5, 0.6)
                grain = m.noise(position, 1 / 70, 9, 0.68)
                share = m.math("MULTIPLY", rock, 0.35)
                tone = m.math("ADD", m.math("MULTIPLY", beds, share), m.math("MULTIPLY", grain, m.math("SUBTRACT", 1, share)))
                # Noise stays close to a half, so spread it out.
                tone = m.math("ADD", m.math("MULTIPLY", m.math("SUBTRACT", tone, 0.5), 2.6), 0.5)
                split = m.math("SUBTRACT", 1, cracks(m, position))
                tone = m.math("SUBTRACT", tone, m.math("MULTIPLY", m.math("MULTIPLY", split, split), m.math("MULTIPLY", rock, 0.35)))
                if CRAGS and m is not stones:
                    # Rock shows its beds, each of its own grey, the shaded joints between them and the dark streaks
                    # of water down the walls; grass keeps its patches.
                    joint = m.math("MINIMUM", m.math("MULTIPLY", m.math("ABSOLUTE", m.math("SUBTRACT", strata(m, position, 22, 300, 0), 0.5)), 16), 1)
                    streaks = m.noise(m.vector("MULTIPLY", position, (1, 1, 0.07)), 1 / 28, 4, 0.6)
                    # Broad patches, paler where rock has broken off, keep a wall from being one even grey.
                    patched = m.noise(position, 1 / 260, 4, 0.6)
                    stone = m.math("ADD", 0.52, off_half(m, strata(m, position, 44, 420), 1.8 * CRAGS))
                    for part, by in ((strata(m, position, 11, 160, 2), 0.9 * CRAGS), (streaks, 1.4), (patched, 1.2), (grain, 0.55)):
                        stone = m.math("ADD", stone, off_half(m, part, by))
                    stone = m.math("SUBTRACT", stone, m.math("MULTIPLY", m.math("SUBTRACT", 1, joint), 0.22 * CRAGS))
                    gap = m.math("SUBTRACT", 1, cracks(m, position))
                    stone = m.math("SUBTRACT", stone, m.math("MULTIPLY", m.math("MULTIPLY", gap, gap), 0.3))
                    # Close by, where these are too broad to look sharp, thin layers and fissures.
                    close_by = closeness(m, position)
                    layers = m.noise(m.vector("MULTIPLY", position, (1, 1, 2.2)), 1 / 14, 5, 0.6)
                    thin = m.math("ADD", off_half(m, layers, 0.9), off_half(m, strata(m, position, 16, 90, 2), 1.6 * CRAGS))
                    stone = m.math("ADD", stone, m.math("MULTIPLY", thin, close_by))
                    fissure = m.noise(m.vector("MULTIPLY", position, (1, 1, 0.5)), 1 / 24, 4, 0.55)
                    fissure = m.math("MAXIMUM", m.math("SUBTRACT", 1, m.math("MULTIPLY", m.math("ABSOLUTE", m.math("SUBTRACT", fissure, 0.5)), 22)), 0)
                    stone = m.math("SUBTRACT", stone, m.math("MULTIPLY", m.math("MULTIPLY", fissure, close_by), 0.35))
                    stone = m.math("ADD", stone, m.math("MULTIPLY", off_half(m, tone, 0.4), close_by))
                    ledge = 0.0
                    if BLOCKS:
                        # Beds with hard edges, broken into blocks by upright joints, each its own grey, with a dark
                        # gap under it and a pale lip on top; the soft blotches give way to them.
                        # Warped hard, so that beds swell, pinch out and merge; even ones would look like a stack of boards.
                        level = m.math("DIVIDE", m.math("ADD", bed_height(m, position), m.math("MULTIPLY", m.noise(position, 1 / 45, 4, 0.6), 28)), 13)
                        broken = m.math("MINIMUM", m.math("MAXIMUM", m.math("MULTIPLY", m.math("SUBTRACT", m.noise(position, 1 / 35, 3, 0.6), 0.33), 6), 0), 1)
                        warp = off_half(m, m.noise(position, 1 / 45, 3, 0.6), 2.5)
                        flat = m.node("ShaderNodeSeparateXYZ")
                        m.tree.links.new(position, flat.inputs[0])
                        block = m.node("ShaderNodeCombineXYZ")
                        for socket, value in zip(block.inputs, (m.math("ADD", m.math("DIVIDE", flat.outputs[0], 24), warp),
                                                                m.math("ADD", m.math("DIVIDE", flat.outputs[1], 24), warp), level)):
                            m.feed(socket, value)
                        whole = m.node("ShaderNodeTexWhiteNoise", noise_dimensions="3D")
                        m.feed(whole.inputs["Vector"], m.vector("FLOOR", block.outputs[0]))
                        part = m.math("FRACT", level)
                        ledge = m.math("MULTIPLY", m.math("MULTIPLY", m.math("GREATER_THAN", part, 0.76), broken), close_by)
                        crisp = m.math("ADD", m.math("MULTIPLY", m.math("SUBTRACT", 0.55, stone), 0.45), off_half(m, whole.outputs["Value"], 0.5))
                        crisp = m.math("SUBTRACT", crisp, m.math("MULTIPLY", m.math("MULTIPLY", m.math("LESS_THAN", part, 0.2), broken), 0.3))
                        stone = m.math("ADD", m.math("ADD", stone, m.math("MULTIPLY", crisp, close_by)), m.math("MULTIPLY", ledge, 0.18))
                    tone = m.math("ADD", m.math("MULTIPLY", tone, m.math("SUBTRACT", 1, rock)), m.math("MULTIPLY", stone, rock))
                    # Snow in streaks along the beds and down the narrow couloirs, not strewn over the face.
                    couloir = m.noise(m.vector("MULTIPLY", position, (1, 1, 0.16)), 1 / 55, 3, 0.55)
                    couloir = m.math("MAXIMUM", m.math("SUBTRACT", 1, m.math("MULTIPLY", m.math("ABSOLUTE", m.math("SUBTRACT", couloir, 0.5)), 14)), 0)
                    # The high mountains take their couloirs from snowfields(); these lines and the other fine terms
                    # are a few pixels wide far off and would only strew flecks. 0.18 keeps the amount of snow.
                    couloir = 0.18 if SNOWY else couloir
                    fine_ = close_by if SNOWY else 1.0
                    hold = m.math("ADD", hold, m.math("MULTIPLY", off_half(m, strata(m, position, 26, 150), 0.35 * CRAGS), fine_))
                    hold = m.math("ADD", hold, m.math("MULTIPLY", m.math("SUBTRACT", couloir, 0.3), m.math("MULTIPLY", rock, m.math("MULTIPLY", m.math("SUBTRACT", 1, close_by), 0.6))))
                    hold = m.math("ADD", hold, m.math("MULTIPLY", off_half(m, m.noise(position, 1 / 16, 5, 0.65), 0.3), fine_))
                    hold = m.math("ADD", hold, m.math("MULTIPLY", ledge, 0.08))
                    # The slopes at one's feet keep their cover, or dark smears of rock show through it.
                    hold = m.math("ADD", hold, m.math("MULTIPLY", closeness(m, position, 900, 400), 0.2))
                else:
                    hold = m.math("ADD", hold, off_half(m, m.noise(position, 1 / 16, 5, 0.65), 0.7))
                if COAST:
                    # No great walls to be shaded, but every bed has its own grey; the grass is short and even.
                    fine = m.math("ADD", m.math("MULTIPLY", bedding(m, position), 0.6), m.math("MULTIPLY", m.noise(position, 1 / 3, 6, 0.7), 0.4))
                    even = m.math("ADD", 0.5, m.math("MULTIPLY", m.math("SUBTRACT", grain, 0.5), 1.4))
                    tone = m.math("ADD", m.math("MULTIPLY", even, m.math("SUBTRACT", 1, rock)),
                                  m.math("MULTIPLY", rock, m.math("ADD", 0.5, m.math("MULTIPLY", m.math("SUBTRACT", fine, 0.5), 3.0))))
                if TROPIC:
                    # Dark streaks where the rain runs down, over patches of lichen; in the place of the snow is the sand.
                    size = 1.3 if m is stones or CAMERA_ABOVE_GROUND < 5 else 4.5
                    streaks = m.noise(m.vector("MULTIPLY", position, (1, 1, 0.10)), 1 / size, 5, 0.6)
                    blotches = m.noise(position, 1 / (3.0 * size), 8, 0.66)
                    worn = m.math("ADD", m.math("MULTIPLY", streaks, 0.55), m.math("MULTIPLY", blotches, 0.45))
                    tone = m.math("ADD", m.math("MULTIPLY", even, m.math("SUBTRACT", 1, rock)),
                                  m.math("MULTIPLY", rock, m.math("ADD", 0.62, m.math("MULTIPLY", m.math("SUBTRACT", worn, 0.5), 3.4))))
                    if m is stones:
                        tone = m.math("SUBTRACT", tone, m.math("MULTIPLY", m.attribute("groove", "GEOMETRY"), 0.16))
                    else:
                        hold = m.ground(lie)[0]
                        # Sand has no tone. The picture says instead how high above the water it lies, exactly enough for the waves to run up.
                        xyz = m.node("ShaderNodeSeparateXYZ")
                        m.tree.links.new(position, xyz.inputs[0])
                        dry = m.math("POWER", m.math("DIVIDE", m.math("MAXIMUM", xyz.outputs[2], 0.0), 3.0), 0.5)
                        tone = m.math("ADD", m.math("MULTIPLY", tone, m.math("SUBTRACT", 1, hold)), m.math("MULTIPLY", hold, m.math("SUBTRACT", 1, dry)))
                if LOWLAND:
                    tone = m.math("MULTIPLY", m.math("SUBTRACT", tone, 0.5), 0.1)
                tone = m.math("ADD", m.math("MULTIPLY", tone, m.math("SUBTRACT", 1, water)), m.math("MULTIPLY", deep, water) if TROPIC else deep)
                m.emit(m.math("MULTIPLY", near.outputs["AO"], sky), tone, hold)
        else:
            # Each of the three Suns has its own colour and a surface that faces it, so that only shadows are left.
            surface = None
            for channel, sun in enumerate(SUNS):
                facing = m.node("ShaderNodeBsdfDiffuse")
                facing.inputs["Color"].default_value = [float(c == channel) for c in range(3)] + [1]
                facing.inputs["Normal"].default_value = toward(sun)
                if surface:
                    both = m.node("ShaderNodeAddShader")
                    m.tree.links.new(surface, both.inputs[0])
                    m.tree.links.new(facing.outputs[0], both.inputs[1])
                    facing = both
                surface = facing.outputs[0]
            m.tree.links.new(surface, m.output.inputs["Surface"])
    return tuple(m.material for m in (ground, conifers, leafy, palmy, stones))


# What buildings are made of: two colours, between which every building has its own, the pattern (height and width
# of a course in metres, how much one piece differs from the next, how dark the joint is) and how dirty it gets.
PAINTS = {
    "dark": ((0.075, 0.062, 0.052), (0.110, 0.092, 0.076), ("board", 0.25, 3.0, 0.3, 0.008), 0.4),
    "wood": ((0.205, 0.150, 0.102), (0.140, 0.108, 0.080), ("board", 0.18, 3.2, 0.4, 0.010), 0.7),
    "oak": ((0.160, 0.112, 0.074), (0.110, 0.082, 0.060), ("plank", 0.15, 4.0, 0.35, 0.010), 0.8),     # doors
    "log": ((0.120, 0.082, 0.054), (0.092, 0.066, 0.047), ("log", 0.27, 5.0, 0.3, 0.050), 0.7),
    "slate": ((0.090, 0.095, 0.105), (0.150, 0.142, 0.132), ("lap", 0.22, 0.26, 0.5, 0.020), 0.7),
    "tile": ((0.265, 0.125, 0.082), (0.180, 0.100, 0.076), ("pan", 0.33, 0.25, 0.5, 0.045), 1.0),
    "red": ((0.185, 0.080, 0.056), (0.130, 0.068, 0.054), ("lap", 0.17, 0.22, 0.5, 0.018), 0.8),
    "lacquer": ((0.340, 0.062, 0.036), (0.300, 0.056, 0.034), None, 0.7),
    "green": ((0.040, 0.082, 0.055), (0.040, 0.082, 0.055), ("plank", 0.16, 3.0, 0.15, 0.008), 0.5),
    "iron": ((0.034, 0.035, 0.037), (0.050, 0.050, 0.050), None, 0.8),
    "gold": ((0.480, 0.340, 0.110), (0.480, 0.340, 0.110), None, 0.4),
    "brick": ((0.250, 0.122, 0.086), (0.185, 0.098, 0.074), ("bond", 0.075, 0.23, 0.6, 0.010), 0.9),
    "thatch": ((0.180, 0.155, 0.118), (0.135, 0.122, 0.100), ("straw", 0.9, 0.12, 0.25, 0.050), 1.1),
    "white": ((0.710, 0.705, 0.680), (0.660, 0.665, 0.655), ("lap", 0.13, 4.0, 0.08, 0.020), 0.6),
    "chalk": ((0.680, 0.665, 0.625), (0.680, 0.665, 0.625), ("coat", 0.32, 0.48, 0.10, 0.028), 1.0),     # whitewash over rubble
    "render": ((0.560, 0.535, 0.475), (0.560, 0.535, 0.475), ("flaking", 0.30, 0.46, 0.45, 0.035), 1.3),  # plaster that lets the stone show
    "cast": ((0.270, 0.058, 0.046), (0.270, 0.058, 0.046), ("plate", 1.5, 1.15, 0.10, 0.030), 0.8),       # painted iron
    "enamel": ((0.690, 0.685, 0.665), (0.690, 0.685, 0.665), ("plate", 1.5, 1.15, 0.06, 0.030), 0.8),
    "fence": ((0.560, 0.550, 0.520), (0.560, 0.550, 0.520), None, 0.8),   # its heights are above the ground under it
    "trim": ((0.690, 0.680, 0.650), (0.640, 0.635, 0.610), None, 0.5),
    "plaster": ((0.620, 0.560, 0.455), (0.550, 0.540, 0.510), ("coat", 0.32, 0.48, 0.04, 0.012), 1.0),
    "light": ((0.500, 0.495, 0.480), (0.400, 0.400, 0.395), None, 0.8),
    "stone": ((0.385, 0.360, 0.310), (0.270, 0.258, 0.232), ("rubble", 0.24, 0.40, 0.6, 0.035), 1.0),
    "lime": ((0.600, 0.565, 0.490), (0.450, 0.420, 0.360), ("ruin", 0.44, 0.78, 0.60, 0.070), 1.15),
    "travertine": ((0.860, 0.820, 0.720), (0.680, 0.640, 0.550), ("masonry", 0.27, 0.42, 0.40, 0.045), 0.4),
    "cliff": ((0.690, 0.665, 0.600), (0.400, 0.385, 0.345), ("crag", 1.3, 3.0, 0.3, 0.5), 0.0),       # the rock it is quarried from
    "limestone": ((0.850, 0.815, 0.715), (0.665, 0.635, 0.540), ("crag", 1.3, 3.0, 0.3, 0.35), 0.0),  # the sea cliffs of Bali
    "limed": ((0.800, 0.785, 0.745), (0.760, 0.745, 0.705), ("coat", 0.32, 0.48, 0.10, 0.034), 0.6),       # and limed again every spring
    "ochre": ((0.575, 0.520, 0.420), (0.430, 0.390, 0.320), ("ruin", 0.38, 0.62, 0.34, 0.060), 0.9),      # the weathered stone of La Mancha
    "schist": ((0.400, 0.345, 0.275), (0.185, 0.165, 0.140), ("crag", 1.3, 3.0, 0.3, 0.4), 0.0),          # the ledges of the coast of Maine
    "quartzite": ((0.520, 0.475, 0.405), (0.345, 0.315, 0.270), ("crag", 1.3, 3.0, 0.3, 0.5), 0.0),      # the rock of the ridge it stands on
    "clay": ((0.390, 0.240, 0.150), (0.290, 0.195, 0.135), ("pan", 0.33, 0.25, 0.5, 0.045), 1.0),        # and its sunburnt tiles
    "gravel": ((0.330, 0.300, 0.250), (0.280, 0.260, 0.225), None, 0.6),
    "pool": ((0.012, 0.125, 0.128), (0.150, 0.400, 0.330), None, 0.0),      # deep and shallow
    "moss": ((0.040, 0.070, 0.018), (0.150, 0.158, 0.048), None, 0.9),
    "wet": ((0.070, 0.072, 0.070), (0.125, 0.120, 0.110), None, 0.8),
    "tufa": ((0.200, 0.166, 0.112), (0.460, 0.405, 0.290), None, 0.9),      # wet and dry
    "bark": ((0.062, 0.055, 0.045), (0.185, 0.168, 0.140), None, 0.8),
    "stream": ((0.018, 0.036, 0.022), (0.018, 0.036, 0.022), None, 0.0),    # where it is deep; the shader lets foam drift on it
    "bed": ((0.050, 0.046, 0.030), (0.300, 0.255, 0.165), None, 0.0),       # its stones
    "fall": ((0.360, 0.440, 0.420), (0.860, 0.890, 0.890), None, 0.0),      # a thin veil and foam, see strands()
    "foam": ((0.360, 0.560, 0.520), (0.860, 0.890, 0.890), None, 0.0),      # what of it floats on the pool
    "spray": ((0.600, 0.640, 0.640), (0.600, 0.640, 0.640), None, 0.0),
    "kawara": ((0.048, 0.062, 0.085), (0.165, 0.180, 0.200), ("pan", 0.33, 0.25, 0.4, 0.040), 0.6),   # glazed tiles
    "tin_blue": ((0.035, 0.095, 0.200), (0.110, 0.220, 0.320), None, 0.5),
    "tin_green": ((0.040, 0.110, 0.085), (0.140, 0.240, 0.190), None, 0.5),
    "tin_brown": ((0.130, 0.048, 0.032), (0.240, 0.105, 0.065), None, 0.6),
    "cream": ((0.640, 0.510, 0.330), (0.500, 0.390, 0.270), None, 1.0),
    "window": ((0.040, 0.050, 0.060), (0.055, 0.060, 0.065), None, 0.0),
}


ROUND = ("stream", "bed", "moss", "wet", "tufa", "bark", "fall")     # what has no flat faces
SHAPED = ROUND + ("spray", "pool", "foam")      # and what brings its own shape
STONY = ("moss", "wet", "tufa")
SHEER = ("fall", "foam", "spray")        # what lets through what is behind it
AROUND = (0.42, 0.42, 0.37)


def strands(m, role):
    """How dense falling water is, 0 where the rock shows: it comes down in strands that split on every lobe."""
    at, _, down, white = facade(m)
    if role == "spray":
        return m.math("MULTIPLY", white, ramp(m, m.noise(m.vector("MULTIPLY", at, (0.45, 0.45, 0.0)), 1.0, 4, 0.55), 0.25, 0.75))
    sway = m.vector("MULTIPLY", m.grey(m.math("SUBTRACT", m.noise(m.vector("MULTIPLY", at, (0.7, 0.35, 0.0)), 1.0, 3, 0.55), 0.5)), (0.8, 0.0, 0.0))
    at = m.vector("ADD", m.vector("MULTIPLY", at, (1.0, 1.0, 0.0)), sway)
    broad = m.noise(m.vector("MULTIPLY", at, (0.9, 0.08, 0.0)), 1.0, 4, 0.6)
    fine = m.noise(m.vector("MULTIPLY", at, (5.0, 0.18, 0.0)), 1.0, 4, 0.65)
    dense = m.math("ADD", white, m.math("ADD", m.math("MULTIPLY", m.math("SUBTRACT", broad, 0.5), 1.2), m.math("MULTIPLY", m.math("SUBTRACT", fine, 0.5), 0.8)))
    # Never any where the net itself says there is none.
    return m.math("MULTIPLY", ramp(m, dense, 0.05, 0.95), ramp(m, white, 0.0, 0.40))


def icicles(m):
    """How much ice hangs on a face of tufa in the frost: rows of icicles below the brim, longer here and shorter there."""
    at, _, down, _ = facade(m)
    many = m.noise(m.vector("MULTIPLY", at, (0.45, 0.0, 0.0)), 1.0, 3, 0.6)
    each = m.noise(m.vector("MULTIPLY", at, (4.0, 0.03, 0.0)), 1.0, 2, 0.6)
    long = m.math("MULTIPLY", m.math("MULTIPLY", ramp(m, many, 0.38, 0.75), 11.0), ramp(m, each, 0.30, 0.75))
    ice = ramp(m, m.math("ADD", long, down), 0.0, 0.8)
    return m.math("MULTIPLY", ice, m.math("ADD", 0.4, m.math("MULTIPLY", m.noise(m.vector("MULTIPLY", at, (9.0, 0.2, 0.0)), 1.0, 2, 0.6), 0.9)))


def within(m, value, low=0.0, high=1.0):
    return m.math("MINIMUM", m.math("MAXIMUM", value, low), high)


def ramp(m, value, start, end):
    """From 0 at start to 1 at end."""
    return within(m, m.math("MULTIPLY", m.math("SUBTRACT", value, start), 1 / (end - start)))


def blend(m, one, two, share):
    return m.vector("ADD", one, m.vector("MULTIPLY", m.vector("SUBTRACT", two, one), m.grey(share)))


def facade(m):
    """The place on a face: the vector itself, metres along it, up it and above the foot. From raise_buildings()."""
    vector = m.node("ShaderNodeAttribute", attribute_name="facade").outputs["Vector"]
    split = m.node("ShaderNodeSeparateXYZ")
    m.feed(split.inputs[0], vector)
    return vector, *split.outputs


def pieces(m, along, up, tall, wide, rubble=False, mortar=0.02):
    """The stones, bricks or tiles of a wall: a random number for each, and how near its joint a point is, 0 to 1."""
    luck = m.math("MULTIPLY", m.attribute("luck", "GEOMETRY"), 100)
    at = m.node("ShaderNodeCombineXYZ")
    if rubble:
        m.feed(at.inputs[0], m.math("ADD", m.math("DIVIDE", along, wide), luck))
        m.feed(at.inputs[1], m.math("DIVIDE", up, tall))
        cell, edge = (m.node("ShaderNodeTexVoronoi", voronoi_dimensions="2D", feature=feature) for feature in ("F1", "DISTANCE_TO_EDGE"))
        for node in (cell, edge):
            m.feed(node.inputs["Vector"], at.outputs[0])
            node.inputs["Scale"].default_value = 1.0
            node.inputs["Randomness"].default_value = 0.8
        split = m.node("ShaderNodeSeparateXYZ")
        m.feed(split.inputs[0], cell.outputs["Color"])
        return split.outputs[0], ramp(m, edge.outputs["Distance"], 2.2 * mortar / tall, 0.4 * mortar / tall)
    row = m.math("DIVIDE", up, tall)
    number = m.math("FLOOR", row)
    # Every other course starts half a piece further on.
    column = m.math("ADD", m.math("DIVIDE", along, wide), m.math("MULTIPLY", number, 0.5))
    m.feed(at.inputs[0], m.math("FLOOR", column))
    m.feed(at.inputs[1], number)
    m.feed(at.inputs[2], luck)
    each = m.node("ShaderNodeTexWhiteNoise", noise_dimensions="3D")
    m.feed(each.inputs["Vector"], at.outputs[0])
    edges = [m.math("MULTIPLY", m.math("SUBTRACT", 0.5, m.math("ABSOLUTE", m.math("SUBTRACT", m.math("FRACT", value), 0.5))), size)
             for value, size in ((row, tall), (column, wide))]
    return each.outputs["Value"], ramp(m, m.math("MINIMUM", *edges), 0.9 * mortar, 0.3 * mortar)


def bare(m):
    """Where the plaster has come off a wall: at its foot first, and in patches higher up."""
    vector, _, _, high = facade(m)
    patch = m.noise(m.vector("ADD", vector, (31, 7, 0)), 0.55, 6, 0.6)
    return ramp(m, m.math("ADD", patch, m.math("MULTIPLY", ramp(m, high, 2.2, 0.2), 0.20)), 0.63, 0.67)


def finish(m, role):
    """What a wall or roof is made of, for its colour and its relief alike: the brightness of its pieces, how much of a
    joint there is, and the height of the surface in metres."""
    kind, tall, wide, differ, depth = PAINTS[role][2]
    vector, along, up, high = facade(m)
    here = m.geometry.outputs["Position"]
    if kind == "crag":
        # Beds that dip to one side, and cracks across them.
        bent = m.vector("ADD", vector, m.vector("MULTIPLY", m.grey(m.noise(here, 0.35, 4, 0.6)), (2.5, 2.5, 0.0)))
        beds = m.noise(m.vector("ADD", m.vector("MULTIPLY", bent, (0.45, 1.0, 0.0)), m.vector("MULTIPLY", m.grey(along), (0.0, 0.45, 0.0))), 1.5, 5, 0.66)
        knobs = m.noise(here, 0.9, 7, 0.68)
        cracks = ramp(m, m.math("ABSOLUTE", m.math("SUBTRACT", m.noise(m.vector("MULTIPLY", here, (1.0, 1.0, 0.35)), 0.55, 5, 0.6), 0.5)), 0.022, 0.0)
        height = m.math("SUBTRACT", m.math("ADD", m.math("MULTIPLY", beds, 0.8), m.math("MULTIPLY", knobs, 1.5)), m.math("MULTIPLY", cracks, 0.5))
        shade = m.math("MULTIPLY", m.math("ADD", 0.62, m.math("MULTIPLY", m.math("ADD", beds, knobs), 0.42)), m.math("SUBTRACT", 1.0, m.math("MULTIPLY", cracks, 0.5)))
        return shade, cracks, m.math("MULTIPLY", height, depth)
    if kind in ("rubble", "ruin", "masonry", "coat", "flaking"):
        # Laid by eye: no course is quite level.
        for axis, seed in enumerate((1.7, 9.3)):
            bent = m.math("MULTIPLY", m.math("SUBTRACT", m.noise(m.vector("ADD", vector, (seed, seed, seed)), 0.8, 3, 0.55), 0.5), 0.6)
            along, up = (m.math("ADD", along, bent), up) if axis == 0 else (along, m.math("ADD", up, bent))
        each, joint = pieces(m, along, up, tall, wide, True)
        # Here and there the mortar is flush with the stones or smeared over them.
        joint = m.math("MULTIPLY", joint, m.math("ADD", 0.15, m.math("MULTIPLY", ramp(m, m.noise(m.vector("ADD", vector, (3, 8, 0)), 0.9, 5, 0.65), 0.36, 0.62), 0.85)))
        rough = m.noise(here, 3.0, 5, 0.65)
        height = m.math("ADD", m.math("MULTIPLY", m.math("SUBTRACT", m.math("MULTIPLY", each, 0.7), joint), 0.5), m.math("MULTIPLY", rough, 1.3))
        if kind == "ruin":
            # Centuries without a roof have eaten hollows into it.
            hollow = m.noise(m.vector("ADD", here, (7, 7, 7)), 0.33, 6, 0.62)
            shade = m.math("MULTIPLY", shaded(m, each, joint, differ, 0.42), m.math("ADD", 0.52, m.math("MULTIPLY", hollow, 0.96)))
            return shade, joint, m.math("ADD", m.math("MULTIPLY", height, depth), m.math("MULTIPLY", hollow, 0.8))
        if kind in ("rubble", "masonry"):
            return shaded(m, each, joint, differ, 0.42), joint, m.math("MULTIPLY", height, depth)
        # A coat of lime over the stones: they only just show through it, and it waves by itself.
        wave = m.math("ADD", m.math("MULTIPLY", m.noise(here, 0.9, 4, 0.55), 1.8), m.math("MULTIPLY", height, 0.18))
        if kind == "coat":
            return shaded(m, each, joint, differ, 0.05), joint, m.math("MULTIPLY", wave, depth)
        off = bare(m)
        shade = m.math("ADD", m.math("MULTIPLY", shaded(m, each, joint, differ, 0.35), off), m.math("SUBTRACT", 1.0, off))
        height = m.math("ADD", m.math("MULTIPLY", height, off), m.math("MULTIPLY", m.math("ADD", wave, 1.2), m.math("SUBTRACT", 1.0, off)))
        return shade, joint, m.math("MULTIPLY", height, depth)
    if kind == "straw":
        # Reed laid down the slope, combed even but never quite.
        lines = m.noise(m.vector("MULTIPLY", vector, (9.0, 0.7, 0.0)), 1.0, 5, 0.75)
        broad = m.noise(m.vector("MULTIPLY", vector, (1.2, 0.8, 0.0)), 1.0, 4, 0.6)
        shade = m.math("ADD", 0.45, m.math("MULTIPLY", lines, 1.1))
        return shade, 0.0, m.math("MULTIPLY", m.math("ADD", lines, m.math("MULTIPLY", broad, 2.0)), depth)
    if kind == "plank":
        along, up = up, along
    each, joint = pieces(m, along, up, tall, wide, mortar={"bond": 0.013, "plate": 0.035, "log": 0.05}.get(kind, 0.016))
    part = m.math("FRACT", m.math("DIVIDE", up, tall))
    fine = m.noise(here, 9.0, 4, 0.7)
    if kind == "bond":
        shade, height = shaded(m, each, joint, differ, 0.0), m.math("ADD", m.math("MULTIPLY", m.math("SUBTRACT", each, 0.5), 0.5), m.math("SUBTRACT", m.math("MULTIPLY", fine, 0.8), joint))
    elif kind == "lap":
        # Each lies on the one below, thickest at its lower edge, and shades the top of that.
        shade = shaded(m, each, m.math("MULTIPLY", ramp(m, part, 0.80, 1.0), 1.0), differ, 0.38)
        height = m.math("ADD", m.math("SUBTRACT", 1.0, part), m.math("ADD", m.math("MULTIPLY", each, 0.35), m.math("MULTIPLY", fine, 0.25)))
    elif kind == "pan":
        # The hollows between the rolls of the tiles run straight down the roof, so its columns do not alternate.
        roll = m.math("SINE", m.math("MULTIPLY", m.math("DIVIDE", along, wide), math.tau))
        each = pieces(m, m.math("SUBTRACT", along, m.math("MULTIPLY", m.math("FLOOR", m.math("DIVIDE", up, tall)), 0.5 * wide)), up, tall, wide)[0]
        shade = m.math("MULTIPLY", shaded(m, each, ramp(m, part, 0.84, 1.0), differ, 0.4), m.math("ADD", 0.93, m.math("MULTIPLY", roll, 0.14)))
        height = m.math("ADD", m.math("MULTIPLY", roll, 0.42), m.math("ADD", m.math("SUBTRACT", 1.0, part), m.math("MULTIPLY", each, 0.3)))
    elif kind == "log":
        bow = m.math("SQRT", m.math("MAXIMUM", m.math("SUBTRACT", 1.0, m.math("POWER", m.math("ABSOLUTE", m.math("SUBTRACT", m.math("MULTIPLY", part, 2.0), 1.0)), 2.0)), 0.0))
        shade, height = m.math("ADD", 0.8, m.math("MULTIPLY", each, differ)), bow
        joint = ramp(m, bow, 0.62, 0.45)
    elif kind == "plate":
        shade, height = shaded(m, each, joint, differ, 0.25), m.math("ADD", joint, m.math("MULTIPLY", m.noise(here, 1.4, 3, 0.5), 0.5))
    else:
        # The grain of a board runs along it.
        grain = m.noise(m.vector("MULTIPLY", vector, (0.8, 14.0, 0.0) if kind == "board" else (14.0, 0.8, 0.0)), 1.0, 4, 0.7)
        shade = m.math("MULTIPLY", shaded(m, each, joint, differ, 0.5), m.math("ADD", 0.6, m.math("MULTIPLY", grain, 0.8)))
        height = m.math("ADD", m.math("SUBTRACT", m.math("MULTIPLY", each, 0.5), joint), m.math("MULTIPLY", grain, 0.4))
    return shade, joint, m.math("MULTIPLY", height, depth)


def shaded(m, each, joint, differ, dark):
    """The brightness of pieces that differ this much, with joints darker by a share."""
    return m.math("MULTIPLY", m.math("ADD", m.math("MULTIPLY", each, differ), 1 - differ / 2), m.math("SUBTRACT", 1.0, m.math("MULTIPLY", joint, dark)))


def paint(m, role):
    """The colour of a part of a building, as its square root, which is fairer to the dark ones: its pieces, stains,
    what the rain and the years have left on it and the shade in every corner."""
    one, two, courses, dirt = PAINTS[role]
    vector, along, up, high = facade(m)
    here, luck = m.geometry.outputs["Position"], m.attribute("luck", "GEOMETRY")
    kind = courses[0] if courses else None
    shade, joint = 1.0, 0.0
    spread = blend(m, one, two, luck)
    if courses:
        shade, joint, _ = finish(m, role)
    if kind in ("rubble", "ruin", "masonry", "bond", "pan", "lap") and role != "white":
        # No two of its pieces came out of the same clay or the same bed.
        spread = blend(m, spread, m.vector("ADD", m.vector("MULTIPLY", one, (0.5, 0.5, 0.5)), m.vector("MULTIPLY", two, (0.5, 0.5, 0.5))), 0.5)
        spread = blend(m, spread, two, m.math("MULTIPLY", m.noise(m.vector("ADD", here, (5, 1, 8)), 0.8, 4, 0.6), 0.8))
    if kind == "bond":
        spread = blend(m, spread, (0.40, 0.37, 0.32), m.math("MULTIPLY", joint, 0.75))
    if kind == "log":
        spread = blend(m, spread, (0.46, 0.43, 0.36), joint)
    if kind == "masonry":
        # Rooms that are gone have left their plaster on it, and mended places their brick; the tops are weathered grey.
        here2 = m.vector("ADD", here, (17, 29, 5))
        rooms, mends = m.noise(here2, 0.16, 6, 0.62), m.noise(m.vector("MULTIPLY", here2, (1.0, 1.0, 2.2)), 0.23, 6, 0.66)
        spread = blend(m, spread, (0.640, 0.520, 0.350), m.math("MULTIPLY", ramp(m, rooms, 0.58, 0.66), 0.55))
        spread = blend(m, spread, (0.380, 0.190, 0.115), m.math("MULTIPLY", ramp(m, mends, 0.67, 0.71), 0.65))
        spread = blend(m, spread, (0.330, 0.325, 0.300), m.math("MULTIPLY", ramp(m, m.noise(m.vector("MULTIPLY", vector, (0.55, 0.16, 0.0)), 1.0, 6, 0.66), 0.54, 0.74), 0.45))
    if kind == "crag":
        # White where a piece fell off it lately, else grey with lichen, with rust below the cracks and grass on its ledges.
        old = m.noise(m.vector("ADD", here, (41, 3, 17)), 0.28, 7, 0.68)
        spread = blend(m, one, two, ramp(m, old, 0.40, 0.62))
        spread = blend(m, spread, (0.480, 0.330, 0.190), m.math("MULTIPLY", ramp(m, m.noise(m.vector("MULTIPLY", here, (1.0, 1.0, 0.4)), 0.30, 5, 0.6), 0.58, 0.72), 0.5))
        upright = m.node("ShaderNodeSeparateXYZ")
        m.feed(upright.inputs[0], m.geometry.outputs["Normal"])
        green = ramp(m, m.math("ADD", upright.outputs["Z"], m.math("MULTIPLY", m.noise(m.vector("ADD", here, (9, 4, 1)), 0.5, 5, 0.65), 0.9)), 0.98, 1.12)
        if role == "schist":    # only the top ledges are out of reach of the salt
            green = m.math("MULTIPLY", green, ramp(m, high, 7.0, 11.0))
        spread = blend(m, spread, (0.120, 0.150, 0.045), m.math("MULTIPLY", green, 0.9))
    if role == "schist":
        # Black with wet and lichen as high as the spray of the tide comes, and brown with weed where the sea stands.
        line = m.math("ADD", high, m.math("MULTIPLY", m.math("SUBTRACT", m.noise(here, 0.45, 5, 0.65), 0.5), 2.6))
        spread = blend(m, spread, (0.045, 0.040, 0.031), ramp(m, line, 2.7, 2.0))
        spread = blend(m, spread, (0.095, 0.066, 0.016), ramp(m, line, 1.3, 0.7))
    if kind == "flaking":
        spread = blend(m, spread, (0.30, 0.265, 0.21), bare(m))
    if dirt:
        spots = m.noise(m.vector("ADD", here, (3, 5, 7)), 0.45, 6, 0.65)
        broad = m.noise(m.vector("ADD", here, (13, 2, 9)), 0.11, 3, 0.55)
        runs = m.noise(m.vector("MULTIPLY", vector, (2.2, 0.12, 0.0)), 1.0, 4, 0.6)
        bright = one[1] > 0.45
        for pattern, much in ((spots, 0.7 if bright else 0.9), (runs, 0.6), (broad, 0.7 if bright else 0.9)):
            shade = m.math("MULTIPLY", shade, m.math("ADD", m.math("MULTIPLY", pattern, much * dirt), 1 - 0.5 * much * dirt))
        if kind in ("rubble", "ruin", "masonry", "pan", "lap", "straw", "coat", "flaking") and role != "white":
            # Grey lichen, and moss where the water stays.
            old = m.noise(m.vector("ADD", here, (41, 3, 17)), 1.3, 6, 0.72)
            spread = blend(m, spread, (0.26, 0.255, 0.215), m.math("MULTIPLY", ramp(m, old, 0.50, 0.74), {"red": 0.22, "tile": 0.3}.get(role, 0.12 if bright else 0.45)))
            spread = blend(m, spread, (0.085, 0.100, 0.045), m.math("MULTIPLY", ramp(m, m.math("MULTIPLY", m.math("ADD", spots, runs), 0.5), 0.54, 0.68), 0.12 if bright else 0.5))
        # Rain splashes the soil up the foot of a wall, and the damp in it grows green.
        foot = within(m, m.math("SUBTRACT", 1.0, m.math("DIVIDE", m.math("MAXIMUM", high, 0.0), m.math("ADD", 0.15, m.math("MULTIPLY", spots, 2.4)))))
        spread = blend(m, spread, (0.150, 0.145, 0.090), m.math("MULTIPLY", foot, min(0.55 * dirt, 0.7)))
    near = m.node("ShaderNodeAmbientOcclusion", samples=4)
    near.inputs["Distance"].default_value = 0.8
    near.only_local = role == "tufa"
    shade = m.math("MULTIPLY", shade, m.math("ADD", 0.45, m.math("MULTIPLY", near.outputs["AO"], 0.55)))
    if role in SHEER:
        spread, shade = blend(m, one, two, strands(m, role)), 1.0
    if role == "pool":
        # Pale lime shows through the shallows, whose edges wander.
        depth = m.math("ADD", high, m.math("MULTIPLY", m.math("SUBTRACT", m.noise(m.vector("MULTIPLY", here, (1.0, 1.0, 0.0)), 0.07, 5, 0.6), 0.5), 1.3))
        spread, shade = blend(m, one, two, ramp(m, depth, 0.05, 1.05)), 1.0
    if role == "tufa":
        # Curtains of moss hang from the brim and the lobes, the stone between them is brown and wet or pale and dry.
        long = m.vector("MULTIPLY", here, (1.0, 1.0, 0.28))
        veins, fine = m.noise(long, 1.1, 6, 0.65), m.noise(here, 6.0, 4, 0.7)
        upright = m.node("ShaderNodeSeparateXYZ")
        m.feed(upright.inputs[0], m.geometry.outputs["Normal"])
        green = ramp(m, m.math("ADD", m.math("MULTIPLY", upright.outputs["Z"], 0.55), m.noise(m.vector("ADD", long, (9, 4, 1)), 0.55, 6, 0.62)), 0.38, 0.60)
        spread = blend(m, one, two, ramp(m, veins, 0.42, 0.68))
        spread = blend(m, spread, blend(m, (0.060, 0.098, 0.022), (0.185, 0.215, 0.060), ramp(m, m.noise(here, 1.6, 4, 0.6), 0.3, 0.7)), m.math("MULTIPLY", green, 0.9))
        shade = m.math("MULTIPLY", m.math("ADD", 0.35, m.math("MULTIPLY", near.outputs["AO"], 0.65)), m.math("ADD", 0.45, m.math("MULTIPLY", fine, 1.1)))
    if role == "bark":
        # Furrows and plates that run up the trunk, grey lichen in patches, and moss at the foot.
        furrow = m.noise(m.vector("MULTIPLY", vector, (1.0, 0.16, 0.0)), 14.0, 4, 0.7)
        patch = ramp(m, m.noise(here, 1.6, 5, 0.65), 0.50, 0.62)
        spread = blend(m, blend(m, one, two, ramp(m, furrow, 0.35, 0.65)), (0.255, 0.260, 0.225), m.math("MULTIPLY", patch, 0.55))
        green = ramp(m, m.math("SUBTRACT", m.math("MULTIPLY", m.noise(m.vector("ADD", here, (6, 2, 3)), 1.4, 5, 0.65), 4.0), high), 0.9, 1.7)
        spread = blend(m, spread, (0.085, 0.105, 0.030), m.math("MULTIPLY", green, 0.85))
        shade = m.math("MULTIPLY", shade, m.math("ADD", 0.55, m.math("MULTIPLY", furrow, 0.9)))
    if role == "moss":
        # Cushions of moss, thickest on top, with the grey stone showing through down the sides.
        here = m.geometry.outputs["Position"]
        fine = m.noise(here, 7.0, 4, 0.7)
        spread = m.vector("ADD", one, m.vector("MULTIPLY", m.vector("SUBTRACT", two, one), m.grey(m.noise(here, 1.7, 3, 0.6))))
        upright = m.node("ShaderNodeSeparateXYZ")
        m.feed(upright.inputs[0], m.geometry.outputs["Normal"])
        green = m.math("ADD", m.math("MULTIPLY", upright.outputs["Z"], 1.6), m.math("MULTIPLY", m.math("SUBTRACT", m.noise(here, 1.1, 5, 0.65), 0.5), 9.0))
        green = m.math("MINIMUM", m.math("MAXIMUM", m.math("ADD", green, 0.2), 0.0), 1.0)
        rock = m.vector("MULTIPLY", (0.115, 0.108, 0.095), m.grey(m.math("ADD", fine, 0.45)))
        spread = m.vector("ADD", rock, m.vector("MULTIPLY", m.vector("SUBTRACT", spread, rock), m.grey(green)))
        shade = m.math("MULTIPLY", shade, m.math("ADD", m.math("MULTIPLY", fine, 1.4), 0.3))
    if role in ("moss", "wet"):
        # The stream keeps the foot of a rock bare. How dark and wet it is goes with the water, so the shader does that.
        worn = m.math("MULTIPLY", ramp(m, m.math("ADD", high, m.math("MULTIPLY", m.noise(here, 2.2, 4, 0.6), 0.25)), 0.38, 0.18), 0.75)
        spread = blend(m, spread, m.vector("MULTIPLY", (0.115, 0.106, 0.088), m.grey(m.math("ADD", 0.35, m.noise(here, 7.0, 4, 0.7)))), worn)
    if role == "bed":
        # Cobbles with pebbles between them, brown and grey, some with a coat of algae, each dark at its edge.
        spread, shade = m.vector("MULTIPLY", one, (0.7, 0.7, 0.7)), 1.0
        flat = m.vector("ADD", m.vector("MULTIPLY", here, (1.0, 0.8, 0.0)), m.vector("MULTIPLY", m.grey(m.noise(here, 2.0, 2, 0.5)), (0.25, 0.25, 0.0)))
        for scale, least in ((13.0, 0.0), (6.0, 0.25), (2.9, 0.40), (1.5, 0.72)):
            stone = m.node("ShaderNodeTexVoronoi")
            m.feed(stone.inputs["Vector"], flat)
            stone.inputs["Scale"].default_value, stone.inputs["Randomness"].default_value = scale, 0.75
            out = stone.outputs["Distance"]
            split = m.node("ShaderNodeSeparateColor")
            m.feed(split.inputs[0], stone.outputs["Color"])
            pale, green, there = split.outputs
            round_ = ramp(m, out, 0.56, 0.20)
            colour = blend(m, blend(m, one, two, m.math("MULTIPLY", pale, pale)), (0.085, 0.105, 0.035), m.math("MULTIPLY", ramp(m, green, 0.6, 0.9), 0.7))
            colour = m.vector("MULTIPLY", colour, m.grey(m.math("MULTIPLY", m.math("ADD", 0.35, m.math("MULTIPLY", round_, 0.75)), m.math("ADD", 0.7, m.math("MULTIPLY", m.noise(here, 14.0, 4, 0.7), 0.6)))))
            spread = blend(m, spread, colour, m.math("MULTIPLY", ramp(m, out, 0.60, 0.50), ramp(m, there, least, least + 0.02)))
        # The deeper it lies, the less of its light comes back.
        spread = blend(m, spread, PAINTS["stream"][0], ramp(m, high, 0.15, 1.15))
    root = m.node("ShaderNodeGamma")
    m.feed(root.inputs["Color"], m.vector("MULTIPLY", spread, m.grey(shade)))
    root.inputs["Gamma"].default_value = 0.5
    return root.outputs[0]


def built_material(kind, role):
    """What the pass writes for a part of a building. Its material is 1, and only a window has a tone of 1."""
    m = Material(f"{role}-{kind}")
    if kind == "normal":
        facing = m.geometry.outputs["Normal"]
        if role in STONY or role in ("bark", "fall"):
            here = m.geometry.outputs["Position"]
            bump = m.node("ShaderNodeBump")
            if role == "bark":
                height, deep = m.noise(m.vector("MULTIPLY", facade(m)[0], (1.0, 0.16, 0.0)), 14.0, 4, 0.7), 0.05
            elif role == "fall":
                height, deep = strands(m, role), 0.20
            elif role == "tufa":
                height, deep = m.noise(m.vector("MULTIPLY", here, (1.0, 1.0, 0.35)), 1.8, 7, 0.68), 0.9
            else:
                height, deep = m.math("ADD", m.noise(here, 2.4, 6, 0.62), m.math("MULTIPLY", m.noise(here, 16.0, 3, 0.7), 0.25 if role == "moss" else 0.08)), 0.36
            m.feed(bump.inputs["Height"], height)
            bump.inputs["Distance"].default_value = deep
            facing = bump.outputs["Normal"]
        if PAINTS[role][2]:
            # The Sun of the hour lights every course and tile, which a painted wall does not get.
            bump = m.node("ShaderNodeBump")
            m.feed(bump.inputs["Height"], finish(m, role)[2])
            bump.inputs["Distance"].default_value = 1.0
            facing = bump.outputs["Normal"]
        m.emit(m.vector("ADD", m.vector("MULTIPLY", facing, (0.5, 0.5, 0.5)), (0.5, 0.5, 0.5)))
    elif kind == "data":
        camera = m.node("ShaderNodeCameraData")
        depth = m.math("DIVIDE", m.math("LOGARITHM", m.math("MAXIMUM", m.math("DIVIDE", camera.outputs["View Distance"], 10), 1), math.e),
                       math.log(FAR / 10))
        m.emit(depth, 1.0, 1.0)
    elif kind == "wash":
        if role in ("stream", "moss", "wet"):
            split = m.node("ShaderNodeSeparateXYZ")
            m.feed(split.inputs[0], m.node("ShaderNodeAttribute", attribute_name="wash").outputs["Vector"])
            edge, beat, slope = split.outputs
            # Up a rock twice as exact as out over the water.
            m.emit(within(m, m.math("ADD", 0.5, m.math("MULTIPLY", edge, 0.5 if role == "stream" else 1.0))),
                   m.math("DIVIDE", beat, 0.2), within(m, m.math("ADD", 0.5, m.math("MULTIPLY", slope, 0.5))))
        else:
            m.emit((1, 0, 0.5, 1))      # out of its reach
    elif kind == "relief":
        near = m.node("ShaderNodeAmbientOcclusion", samples=6)
        # Knob upon knob of tufa would shade each other black, though the bright pool below lights them up.
        near.inputs["Distance"].default_value = 4 if role == "tufa" else 8
        near.only_local = role == "tufa"        # the thinnest veil of water before it would count as a wall
        # The foam that floats on a lake hardly shades it, thin as it is.
        open_ = 1.0 if role == "pool" else near.outputs["AO"]
        tone = m.math("MULTIPLY", facade(m)[3], 0.5) if role == "stream" else 1.0 if role == "window" else 0.3
        if role == "tufa":
            tone = m.math("ADD", 0.3, m.math("MULTIPLY", within(m, icicles(m)), 0.2))
        m.emit(open_, tone, {"pool": 1.0, "foam": 1.0, "stream": 1.0, "fall": 0.6}.get(role, 0.0))   # water, for the shader
    elif kind == "paint":
        m.emit(paint(m, role))
        if role == "stream":
            # Clear: its bed and the feet of the rocks show through, bent by every wave.
            clear, mixed = m.node("ShaderNodeBsdfRefraction"), m.node("ShaderNodeMixShader")
            clear.inputs["Roughness"].default_value, clear.inputs["IOR"].default_value = 0.0, 1.33
            mixed.inputs[0].default_value = 0.85
            m.tree.links.new(m.emission.outputs[0], mixed.inputs[1])
            m.tree.links.new(clear.outputs[0], mixed.inputs[2])
            m.tree.links.new(mixed.outputs[0], m.output.inputs["Surface"])
    else:
        surface = None
        for channel, sun in enumerate(SUNS):
            facing = m.node("ShaderNodeBsdfDiffuse")
            facing.inputs["Color"].default_value = [float(c == channel) for c in range(3)] + [1]
            facing.inputs["Normal"].default_value = toward(sun)
            if surface:
                both = m.node("ShaderNodeAddShader")
                m.tree.links.new(surface, both.inputs[0])
                m.tree.links.new(facing.outputs[0], both.inputs[1])
                facing = both
            surface = facing.outputs[0]
        m.tree.links.new(surface, m.output.inputs["Surface"])
    if role in SHEER:
        mixed = m.node("ShaderNodeMixShader")
        m.feed(mixed.inputs[0], strands(m, role))
        m.tree.links.new(m.node("ShaderNodeBsdfTransparent").outputs[0], mixed.inputs[1])
        m.tree.links.new(m.output.inputs["Surface"].links[0].from_socket, mixed.inputs[2])
        m.tree.links.new(mixed.outputs[0], m.output.inputs["Surface"])
    return m.material


def plain_material():
    """What the paint of the buildings has around them: grey as ground, so that their edges take on no odd colour."""
    m = Material("no-paint")
    # The banks of a stream show through its water.
    m.emit((0.26, 0.25, 0.19, 1) if RAVINE else (*AROUND, 1))
    return m.material


def sites(name, x, y, z, water):
    """Where the buildings of a view stand: their foot, the turn towards the camera and their parts."""
    found = []
    # A level of its own, if given, is what the heights of the parts count from, rather than the ground there.
    for bearing, away, yaw, parts, *level in buildings.VIEWS.get(name, list)():
        ahead = np.array([math.sin(math.radians(bearing)), math.cos(math.radians(bearing))])
        along = np.arange(20.0, 1500.0, 4.0)
        wet = bilinear(water, (ahead[1] * along - Y_RANGE[0]) / STEP, (ahead[0] * along - X_RANGE[0]) / STEP) > 0.5
        # Behind the far shore, if the line crosses a lake.
        start = float(along[wet][-1]) if wet.any() and away < 200 and not (POLDER or COAST) else 0.0
        east, north = ahead * (start + away)
        foot = float(bilinear(z, (north - Y_RANGE[0]) / STEP, (east - X_RANGE[0]) / STEP))
        found.append(((float(east), float(north), level[0] + 1.0 if level else foot), math.radians(yaw - bearing), parts))
    return found


def clear_ground(share, x, y, found):
    """No trees grow where a building stands."""
    for (east, north, _), turn, parts in found:
        points = np.array([v for role, vertices, _ in parts for v in vertices if role != "shrub"] or [(0, 0, 0)])
        right, deep = points[:, 0], points[:, 1]
        # Only the ground around it: a town has hundreds of houses and the grid millions of points.
        reach = np.hypot(np.abs(right).max(), np.abs(deep).max()) + 12
        rows, columns = (slice(max(int((at - reach - start) / STEP), 0), max(int((at + reach - start) / STEP) + 2, 0))
                         for at, start in ((north, Y_RANGE[0]), (east, X_RANGE[0])))
        across, along = x[rows, columns] - east, y[rows, columns] - north
        u, w = across * math.cos(turn) + along * math.sin(turn), along * math.cos(turn) - across * math.sin(turn)
        share[rows, columns][(u > right.min() - 8) & (u < right.max() + 8) & (w > deep.min() - 3) & (w < deep.max() + 8)] = 0
    return share


def raise_buildings(found, materials_of, z):
    """The meshes of the buildings by role, to be dressed for every pass."""
    meshes = {}
    for role in PAINTS:
        vertices, faces, facade, lucks, wash = [], [], [], [], []
        for number, ((east, north, foot), turn, parts) in enumerate(found):
            c, s = math.cos(turn), math.sin(turn)
            luck = random.Random(number).random()
            for kind, points, sides in parts:
                if kind != role:
                    continue
                first = len(vertices)
                vertices += [(east + px * c - py * s, north + px * s + py * c, foot + pz - 1.0) for px, py, pz, *_ in points]
                if kind == "fence":
                    vertices[first:] = [(px, py, float(bilinear(z, np.array([(py - Y_RANGE[0]) / STEP]), np.array([(px - X_RANGE[0]) / STEP]))[0]) + p[2])
                                        for (px, py, _), p in zip(vertices[first:], points)]
                # Round a tower or a cone the courses run on from face to face.
                mid = round_ = None
                if len(sides) >= 80 and role not in SHAPED and len(points[0]) == 3:
                    mid = sum((Vector(p) for p in points), Vector()) / len(points)
                    round_ = sum(math.hypot(p[0] - mid.x, p[1] - mid.y) for p in points) / len(points)
                for side in sides:
                    faces.append(tuple(first + i for i in side))
                    lucks += [luck] * len(side)
                    if len(points[side[0]]) > 3:      # it brings its own
                        facade += [value for i in side for value in points[i][3:6]]
                        wash += [value for i in side for value in points[i][6:9]]
                        continue
                    # Metres along the face and up it, and above the foot.
                    corners = [Vector(points[i]) for i in side]
                    normal = (corners[1] - corners[0]).cross(corners[2] - corners[0])
                    level = Vector((-normal.y, normal.x, 0))
                    level = level.normalized() if level.length > 1e-3 * normal.length else Vector((1, 0, 0))
                    up = normal.normalized().cross(level)
                    up = -up if up.z < 0 else up
                    if mid and abs(normal.normalized().z) < 0.98:
                        start = math.atan2(corners[0].y - mid.y, corners[0].x - mid.x)
                        turns = [start + math.remainder(math.atan2(p.y - mid.y, p.x - mid.x) - start, math.tau) for p in corners]
                        facade += [value for p, a in zip(corners, turns) for value in (a * round_, (p - Vector((mid.x, mid.y, 0))).dot(up), p.z)]
                        continue
                    facade += [value for p in corners for value in (p.dot(level), p.dot(up), p.z)]
        if not faces:
            continue
        mesh = new_mesh(f"built-{role}", vertices, faces, smooth_faces=role in ROUND)
        if role not in SHAPED:
            # Towers and caps are round, all other edges stay sharp.
            mesh.polygons.foreach_set("use_smooth", [True] * len(faces))
            mesh.set_sharp_from_angle(angle=math.radians(24))
        mesh.attributes.new("facade", "FLOAT_VECTOR", "CORNER").data.foreach_set("vector", facade)
        if len(wash) == len(facade):
            mesh.attributes.new("wash", "FLOAT_VECTOR", "CORNER").data.foreach_set("vector", wash)
        mesh.attributes.new("luck", "FLOAT", "CORNER").data.foreach_set("value", lucks)
        mesh.materials.append(materials_of["data"][role])
        bpy.context.collection.objects.link(bpy.data.objects.new(f"built-{role}", mesh))
        meshes[role] = mesh
    return meshes


def shrubs(found, x, y, z, leafy):
    """The bushes about the houses."""
    at = [(east + px * math.cos(turn) - py * math.sin(turn), north + px * math.sin(turn) + py * math.cos(turn), high,
           base + foot[0] if foot else math.nan)
          for (east, north, base), turn, parts in found for role, points, _ in parts if role == "shrub" for px, py, high, *foot in points]
    if not at:
        return
    px, py, high, held = np.array(at).T
    # A bush is a few stems of different heights close together, or each looks like a ball.
    lobes = np.array([(0.0, 0.0, 1.0), (0.55, 0.15, 0.7), (-0.45, -0.3, 0.55)])
    px, py = ((p[None] + lobes[:, i, None] * high).ravel() for i, p in enumerate((px, py)))
    high = (lobes[:, 2, None] * high).ravel()
    foot = bilinear(z, (py - Y_RANGE[0]) / STEP, (px - X_RANGE[0]) / STEP) - 0.15 * high
    held = np.tile(held, len(lobes))
    foot = np.where(np.isnan(held), foot, held)
    kind = rng.integers(3, size=px.shape)
    for i in range(3):
        own = kind == i
        if own.any():
            mesh = broadleaf(f"shrub{i}", 26)
            mesh.materials.append(leafy)
            scatter(f"shrub{i}", mesh, np.column_stack([px, py, foot])[own], 1.15 * high[own], 1.5 * high[own] ** 0.9, rng.random(own.sum()))


def wheels(found, eye):
    """What turns on the buildings and is drawn live: the hub in metres to the right, ahead and up from the camera,
    and from it to the tip of an arm that lies level, to the right and ahead."""
    c, s = math.cos(math.radians(HEADING)), math.sin(math.radians(HEADING))
    out = []
    for (east, north, foot), turn, parts in found:
        for role, points, _ in parts:
            if role == "sails":
                hub, tip = ((east + px * math.cos(turn) - py * math.sin(turn), north + px * math.sin(turn) + py * math.cos(turn), foot + pz - 1.0)
                            for px, py, pz in points)
                dx, dy = tip[0] - hub[0], tip[1] - hub[1]
                out.append([round(v, 2) for v in (hub[0] * c - hub[1] * s, hub[0] * s + hub[1] * c, hub[2] - eye.z, dx * c - dy * s, dx * s + dy * c)])
    return sorted(out, key=lambda hub: -hub[1])      # the nearest is drawn last


def lamp(found, eye):
    """The lamp of a lighthouse, whose beams are drawn live: metres to the right, ahead and up from the camera."""
    c, s = math.cos(math.radians(HEADING)), math.sin(math.radians(HEADING))
    for (east, north, foot), turn, parts in found:
        for role, points, _ in parts:
            if role == "lamp":
                x, y = east - points[0][1] * math.sin(turn), north + points[0][1] * math.cos(turn)
                return [round(v, 2) for v in (x * c - y * s, x * s + y * c, foot + points[0][2] - 1.0 - eye.z)]


SMOKING, SMOKE_REACH = 24, 3500.0      # so many chimneys at most, and no farther away than this


def chimneys(name, found, eye):
    """The tops of the chimneys in sight, whose smoke is drawn live: metres to the right, ahead and up from the camera.
    Of a town only some, from its near end to its far one, as each costs a little."""
    c, s = math.cos(math.radians(HEADING)), math.sin(math.radians(HEADING))
    out = []
    for (east, north, foot), turn, parts in found:
        for role, points, _ in parts:
            if role == "chimney" and name != "fuji":      # a Japanese house has none
                px, py, pz = points[0]
                x, y = east + px * math.cos(turn) - py * math.sin(turn), north + px * math.sin(turn) + py * math.cos(turn)
                right, ahead = x * c - y * s, x * s + y * c
                if 0 < ahead < SMOKE_REACH and abs(right) < 1.02 * ahead * math.tan(math.radians(FOV / 2)):
                    out.append([round(v, 1) for v in (right, ahead, foot + pz - 1.0 - eye.z)])
    out.sort(key=lambda top: -top[1])        # the nearest is drawn last
    return out if len(out) <= SMOKING else [out[round(i * (len(out) - 1) / (SMOKING - 1))] for i in range(SMOKING)]


def save_facts(name, facts):
    """The <scene>.json, with its kinds on one line, and every chimney and splash on a line of its own."""
    text = json.dumps(facts, indent=2)
    text = re.sub(r'("kinds": )(\[.*?\])', lambda found: found[1] + json.dumps(json.loads(found[2])), text, flags=re.S)
    text = re.sub(r'("(?:chimneys|splashes)": )(.*?\n  \])',
                  lambda found: found[1] + re.sub(r"\[\s+([^\[\]]+?)\s+\]", lambda row: f"[{' '.join(row[1].split())}]", found[2]), text, flags=re.S)
    (OUT / f"{name}.json").write_text(text + "\n", encoding="utf-8", newline="\n")


def toward(sun):
    azimuth, altitude = map(math.radians, sun)
    return Vector((math.sin(azimuth) * math.cos(altitude), math.cos(azimuth) * math.cos(altitude), math.sin(altitude)))


def suns():
    for channel, sun in enumerate(SUNS):
        light = bpy.data.lights.new(f"sun{channel}", "SUN")
        light.energy = math.pi
        light.angle = math.radians(1.2)
        light.color = [float(c == channel) for c in range(3)]
        obj = bpy.data.objects.new(light.name, light)
        obj.rotation_euler = toward(sun).to_track_quat("Z", "Y").to_euler()
        bpy.context.collection.objects.link(obj)


def camera_object(z):
    ground = float(bilinear(z, (0 - Y_RANGE[0]) / STEP, (0 - X_RANGE[0]) / STEP))
    data = bpy.data.cameras.new("camera")
    data.sensor_fit = "HORIZONTAL"
    data.angle = math.radians(FOV)
    data.shift_y = (0.5 - HORIZON) * HEIGHT / WIDTH
    data.clip_end = 60_000
    camera = bpy.data.objects.new("camera", data)
    camera.location = (0, 0, ground + CAMERA_ABOVE_GROUND)
    camera.rotation_euler = (math.radians(90), 0, math.radians(-HEADING))
    bpy.context.collection.objects.link(camera)
    bpy.context.scene.camera = camera
    print(f"camera height: {ground + CAMERA_ABOVE_GROUND:.0f} m")
    return camera


def render_settings():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.use_denoising = False
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.max_bounces = 0
    scene.cycles.filter_width = 1.2
    scene.render.resolution_x, scene.render.resolution_y = WIDTH, HEIGHT
    scene.render.film_transparent = False
    scene.render.dither_intensity = 0
    scene.view_settings.view_transform = "Raw"
    scene.world = bpy.data.worlds.new("black")
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (0, 0, 0, 1)
    settings = scene.render.image_settings
    settings.file_format = "PNG" if PREVIEW else "WEBP"
    settings.color_mode = "RGB"


def read_render(path):
    image = bpy.data.images.load(str(path))
    image.colorspace_settings.name = "Non-Color"
    pixels = np.empty(image.size[0] * image.size[1] * image.channels, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    return pixels.reshape(image.size[1], image.size[0], image.channels)[:, :, :3]


def preview(name, paths):
    """Lights the passes roughly like the wallpaper does, to judge the composition."""
    normal, data, shadow, relief = (read_render(paths[k]) for k in ("normal", "data", "shadow", "relief"))
    below = np.arange(data.shape[0])[:, None] < (HORIZON * data.shape[0] if name in WATER else 0)
    coverage = np.where(below, 1.0, data[:, :, 2])
    water = np.where(below, 1 - data[:, :, 2], 0.0)
    safe = np.maximum(coverage, 1e-3)[:, :, None]
    normal, data, shadow, relief = normal / safe * 2 - 1, data / safe, shadow / safe, relief / safe
    data[:, :, 1] = data[:, :, 1] * (1 - water) + water
    depth, material = data[:, :, 0], data[:, :, 1]
    colours = np.array([[0.42, 0.42, 0.45], [0.24, 0.38, 0.12], [0.07, 0.14, 0.07], [0.05, 0.12, 0.07], [0.14, 0.09, 0.06], [0.05, 0.3, 0.35]])
    albedo = np.stack([np.interp(material, [0, 0.2, 0.4, 0.6, 0.8, 1], colours[:, i]) for i in range(3)], axis=-1)
    if "paint" in paths:
        albedo = np.where(material[:, :, None] > 0.72, read_render(paths["paint"]) ** 2, albedo)
    azimuth, altitude = map(math.radians, (135, 30))
    sun = np.array([math.sin(azimuth) * math.cos(altitude), math.cos(azimuth) * math.cos(altitude), math.sin(altitude)])
    direct = np.clip(normal @ sun, 0, 1) * (shadow[:, :, 0] + shadow[:, :, 1]) / 2
    lit = albedo * ((0.45 * relief[:, :, 0] + 1.1 * direct) * (0.6 + 0.8 * relief[:, :, 1]))[:, :, None]
    distance = 10 * np.exp(depth * math.log(FAR / 10))
    haze = (1 - np.exp(-distance / 22000))[:, :, None]
    lit = lit * (1 - haze) + np.array([0.62, 0.75, 0.90]) * haze
    sky = np.array([0.45, 0.63, 0.88])
    rgb = lit * coverage[:, :, None] + sky * (1 - coverage[:, :, None])
    image = make_image("preview", np.clip(rgb, 0, 1))
    image.filepath_raw = str(OUT / f"{name}-preview.png")
    image.file_format = "PNG"
    image.save()


def build(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    place(name)
    random.seed(7)
    OUT.mkdir(parents=True, exist_ok=True)
    if POLDER or COAST:
        x, y = np.meshgrid(*(np.arange(low, high + STEP, STEP) for low, high in (X_RANGE, Y_RANGE)))
        if POLDER:
            z, inside, shelf, trees = (marsh if name == "westerheversand" else polder)(x, y)
        else:
            z, inside, trees, bare, *sand = {"ansesource": lagoon, "kelingking": cliffs}.get(name, headland)(x, y)
            rocks = turned(beaches.ledges(on_ground(z), buildings.SHORE, 71)) if name == "portlandhead" else []
            if name == "kelingking":
                z, inside, trees, bare, rocks = walls(x, y, z, inside, trees, bare)
            # The root leaves more of the eight bits to the waves near the shore. It is 0 where the sea is deep,
            # as it is in the picture beyond the end of the terrain.
            shelf = ((inside > 0) | TROPIC) * (1 - np.sqrt(np.clip(inside / SEAS[name]["shelf"], 0, 1)))
        broad, water = z, smooth(-0.1, 0.1, inside)
    elif name in RIDGES:
        x, y = np.meshgrid(*(np.arange(low, high + STEP, STEP) for low, high in (X_RANGE, Y_RANGE)))
        z, trees, bare = ridge(x, y)
        broad, water = blur(z, 25), np.zeros(z.shape)
    elif name in KARST:
        x, y = np.meshgrid(*(np.arange(low, high + STEP, STEP) for low, high in (X_RANGE, Y_RANGE)))
        z, trees, bare = {"plitvice": plitvice, "oirase": oirase}[name].terrain(x, y, fractal)
        broad, water = blur(z, 25), np.zeros(z.shape)
    else:
        x, y, z = height_grid()
        water = lakes(x, y, z)
        broad = blur(z, 25)
        z = erode(x, y, z, water)
    global CLEARED, ISLE
    ISLE = None
    if name in buildings.ISLANDS:
        z, water, off = raise_island(x, y, z, water, *buildings.ISLANDS[name])
        ISLE = off < 1.0
    for bearing, away, level, radius in buildings.MOUNDS.get(name, []):
        off = np.hypot(x - away * math.sin(math.radians(bearing)), y - away * math.cos(math.radians(bearing)))
        z = z + smooth(radius + 30, radius, off) * np.maximum(level - z, 0)
    CLEARED = buildings.ground(name)
    z, near, crag = shape(x, y, z, CLEARED)
    forest_share, rock, hold, sky = classify(x, y, z, broad, water)
    if CLEARED:
        # Grazed meadow around a castle, no woods; its rock stays bare.
        round_about = smooth(260, 160, near)
        forest_share = forest_share * (1 - round_about)
        rock = np.maximum(rock * (1 - 0.8 * smooth(30, 80, near) * round_about), crag)
    for bearing, away, radius, paved in buildings.CLEARINGS.get(name, []):
        off = np.hypot(x - away * math.sin(math.radians(bearing)), y - away * math.cos(math.radians(bearing)))
        outside = smooth(0.6, 1.0, off / radius + 0.5 * (fractal(x, y, 90, 4, 57) - 0.5))
        # Streets, yards and roofs too small to model: much of a town is grey.
        forest_share, rock = forest_share * outside, np.maximum(rock, paved * (1 - outside) * smooth(0.3, 0.6, fractal(x, y, 60, 4, 58)))
    if ISLE is not None:
        forest_share, rock = np.where(ISLE, 1.0, forest_share), np.where(ISLE, 0.0, rock)
    if POLDER:
        forest_share, rock = trees, np.zeros_like(rock)
    if name in RIDGES:
        forest_share, rock = trees, np.maximum(bare, rock)
    if name in KARST:
        forest_share, rock = trees, bare
    if COAST:
        forest_share, rock = trees, np.maximum(bare, 0.0 if TROPIC else rock * smooth(40, 25, -inside))
    if TROPIC:
        hold = sand[0]       # in the place of the snow, which never falls there
    classes = make_image("classes", np.stack([rock, forest_share, inside if POLDER or COAST else water], axis=-1))
    # A lowland has no lake, so the place of its depth takes the tone of the fields.
    deep = fields(x, y)[0] if LOWLAND else shelf if POLDER or COAST else depth_of(x, y, water)
    if CLEARED:
        # Grazed grass lies round a castle hill, not crops.
        round_about = smooth(420, 300, near)
        deep = deep * (1 - round_about) + 0.4 * round_about
    lie = make_image("lie", np.stack([hold, on_grid(sky, z), deep], axis=-1))

    passes = {kind: materials(kind, classes, lie) for kind in ("normal", "data", "shadow", "relief")}
    suns()
    camera = camera_object(z)
    ground = terrain(x, y, z)
    ground.data.materials.append(passes["data"][0])
    conifers, leafy, palmy, stones = passes["data"][1:]
    found = sites(name, x, y, z, water)
    if "--chimneys" in ARGS:
        facts = json.loads((OUT / f"{name}.json").read_text(encoding="utf-8"))
        facts.pop("chimneys", None)
        return save_facts(name, facts | ({"chimneys": tops} if (tops := chimneys(name, found, camera.location)) else {}))
    if name not in KARST:       # the water would clear the whole canyon of trees
        forest_share = clear_ground(forest_share, x, y, found)
    if COAST and rocks:
        # Walls of rock stand where the ground is, so they count from the sea and clear no trees.
        found.append(((0.0, 0.0, 1.0), 0.0, rocks))
    if found:
        passes["paint"] = [plain_material()] * 5
    if RAVINE:
        dry = Material("no-wash")
        dry.emit((1, 0, 0.5, 1))
        passes["wash"] = [dry.material] * 5
    built_materials = {kind: {role: built_material(kind, role) for role in PAINTS} for kind in passes}
    built = raise_buildings(found, built_materials, z)
    forest(x, y, z, forest_share, water, camera, conifers, leafy)
    shrubs(found, x, y, z, leafy)
    if POLDER:
        banks(x, y, z, inside, leafy, 0.35 if name == "westerheversand" else 1.0)   # a salt marsh stays low
    if name == "westerheversand":
        mound(x, y, z, leafy)
    if name == "kinderdijk":
        crest(x, y, z, leafy)
    if name in RIDGES or name == "vratno":      # the field before the mill is rough grass
        banks(x, y, z, np.full(x.shape, -10.0), leafy)      # dry tufts, no water anywhere
    if COAST:
        # Tufts wherever the rock leaves them some soil.
        banks(x, y, z, 5 * np.maximum(rock, hold) - 1.7 if TROPIC else 5 * rock - 1.7, leafy)
    if TROPIC:
        palms(name, x, y, z, forest_share, palmy, stones)
        if name == "ansesource":
            boulders(x, y, z, stones)
    tree_meshes = {number: [mesh for mesh in bpy.data.meshes if material in list(mesh.materials)]
                   for number, material in enumerate((conifers, leafy, palmy, stones), 1)}

    render_settings()
    paths = {}
    for kind, dressing in passes.items():
        ground.data.materials[0] = dressing[0]
        for number, meshes in tree_meshes.items():
            for mesh in meshes:
                mesh.materials[0] = dressing[number]
        for role, mesh in built.items():
            mesh.materials[0] = built_materials[kind][role]
        paths[kind] = OUT / f"{name}-{kind}.{'png' if PREVIEW else 'webp'}"
        bpy.context.scene.render.filepath = str(paths[kind])
        # Distance and material must stay exact (100 is lossless); the others may be a little off.
        bpy.context.scene.render.image_settings.quality = {"data": 100, "wash": 100, "normal": 80, "paint": 85}.get(kind, 72)
        # Every sample tries only one of the three Suns.
        # Fewer different values along the edges make the lossless picture much smaller.
        # Only through the clear water of a stream does light go on.
        bpy.context.scene.cycles.max_bounces = 3 if RAVINE and kind == "paint" else 0
        bpy.context.scene.cycles.samples = 8 if PREVIEW else {"shadow": 72, "data": 12, "wash": 12}.get(kind, 32)
        bpy.ops.render.render(write_still=True)
    if PREVIEW:
        preview(name, paths)
    if RAVINE:
        save_exactly(oirase.flow_picture(oirase.placed, camera.location.z - oirase.BASE, FOV, HORIZON), OUT / f"{name}-flow.webp")
    save_facts(name, {
        "name": SCENES[name][0], "country": COUNTRIES[name], "kinds": KINDS[name],
        "latitude": CAMERA_LAT, "longitude": CAMERA_LON, "heading": HEADING, "fov": FOV,
        "horizon": HORIZON, "height": round(camera.location.z),
        # Where the terrain of a long view ends, over a plain some 200 m up, in pictures 1.6 times as wide as high.
        **({"cloudBase": round(HORIZON - 1.6 * (camera.location.z - 200) / FARTHER[name] / (2 * math.tan(math.radians(FOV / 2))), 3)}
           if name in FARTHER else {}),
        # Its buildings bring a picture of their colours.
        **({"paint": True} if found else {}),
        **({"fields": True} if name in LOWLANDS else {}),
        **({"crags": True} if name in ALPINE else {}),
        **({"falls": True} if name in KARST else {}),
        # Its water drifts along the lines of a picture of their own.
        **({"flow": True, "splashes": oirase.splashes(camera.location.z - oirase.BASE)} if RAVINE else {}),
        # Up to this many metres above the water the leaves are reed and tall grass.
        **({"reeds": 3.5} if POLDER else {"reeds": 99} if COAST else {}),
        **({"water": WATER[name], "lake": round(float(np.median(z[(water > 0.99) & (np.hypot(x, y) < 3500)])))} if name in WATER else {}),
        **({"sea": SEAS[name]} if name in SEAS else {}),
        **({"splashes": SURF[name]} if name in SURF else {}),
        **buildings.LIGHTS.get(name, {}),
        **({"shelter": SHELTER[name]} if name in SHELTER else {}),
        **({"grove": GROVE[name]} if name in GROVE else {}),
        **({"boats": BOATS[name]} if name in BOATS else {}),
        **({"sails": turning} if (turning := wheels(found, camera.location)) else {}),
        **({"lamp": light} if (light := lamp(found, camera.location)) else {}),
        **({"snowRise": buildings.SNOW_RISE[name]} if name in buildings.SNOW_RISE else {}),
        **({"chimneys": tops} if (tops := chimneys(name, found, camera.location)) else {}),
    })


def main():
    for name in [a for a in ARGS if not a.startswith("--")] or SCENES:
        build(name)


if __name__ == "__main__":
    main()
