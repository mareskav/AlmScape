"""Draws the application icon: python scene/icon.py (standard library only)."""
import struct
import zlib
from pathlib import Path

ICO = Path(__file__).resolve().parents[1] / "src" / "AlmScape" / "app.ico"
SIZES = (16, 20, 24, 32, 40, 48, 64, 256)
SAMPLES = 4  # per pixel and axis, for smooth edges

# Shapes on a unit square, y downwards.
BACK = [(0.34, 1.0), (0.70, 0.36), (1.06, 1.0)]
BACK_SNOW = [(0.70, 0.36), (0.815, 0.565), (0.75, 0.53), (0.69, 0.59), (0.63, 0.53), (0.585, 0.565)]
FRONT = [(-0.08, 1.0), (0.38, 0.20), (0.84, 1.0)]
FRONT_SNOW = [(0.38, 0.20), (0.53, 0.46), (0.45, 0.43), (0.38, 0.52), (0.31, 0.43), (0.23, 0.46)]
MEADOW = [(0.0, 0.84), (0.30, 0.79), (0.62, 0.86), (1.0, 0.80), (1.0, 1.0), (0.0, 1.0)]


def inside(x, y, polygon):
    hit = False
    for (ax, ay), (bx, by) in zip(polygon, polygon[1:] + polygon[:1]):
        if (ay > y) != (by > y) and x < ax + (y - ay) / (by - ay) * (bx - ax):
            hit = not hit
    return hit


def colour(x, y):
    """The colour at a point, or None outside the rounded square."""
    radius = 0.2
    dx, dy = max(radius - x, x - (1 - radius), 0), max(radius - y, y - (1 - radius), 0)
    if dx * dx + dy * dy > radius * radius:
        return None
    if inside(x, y, MEADOW):
        return 47, 110, 62
    if inside(x, y, FRONT):
        return (255, 255, 255) if inside(x, y, FRONT_SNOW) else (70, 82, 108)
    if inside(x, y, BACK):
        return (226, 234, 246) if inside(x, y, BACK_SNOW) else (112, 130, 166)
    if (x - 0.76) ** 2 + (y - 0.21) ** 2 < 0.115 ** 2:
        return 255, 200, 64
    return tuple(round(a + (b - a) * y) for a, b in zip((26, 66, 150), (122, 176, 236)))


def png(size):
    rows = bytearray()
    for py in range(size):
        rows.append(0)  # no filter
        for px in range(size):
            samples = [colour((px + (i + 0.5) / SAMPLES) / size, (py + (j + 0.5) / SAMPLES) / size)
                       for j in range(SAMPLES) for i in range(SAMPLES)]
            solid = [s for s in samples if s]
            rgb = [round(sum(c) / len(solid)) for c in zip(*solid)] if solid else [0, 0, 0]
            rows += bytes([*rgb, round(255 * len(solid) / len(samples))])

    def chunk(kind, body):
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))

    header = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(bytes(rows), 9)) + chunk(b"IEND", b"")


def main():
    images = [png(size) for size in SIZES]
    offset = 6 + 16 * len(images)
    directory = struct.pack("<HHH", 0, 1, len(images))
    for size, image in zip(SIZES, images):
        directory += struct.pack("<BBBBHHII", size % 256, size % 256, 0, 0, 1, 32, len(image), offset)
        offset += len(image)
    ICO.write_bytes(directory + b"".join(images))
    (ICO.parents[2] / "scene" / "out").mkdir(exist_ok=True)
    (ICO.parents[2] / "scene" / "out" / "icon.png").write_bytes(images[-1])
    print(ICO, ICO.stat().st_size, "bytes")


main()
