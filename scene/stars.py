"""Packs the stars visible to the naked eye from the HYG database into the stars.bin the wallpaper loads.

    py scene/stars.py hygdata_v40.csv.gz [stars.bin]

The input is hyg/CURRENT/hygdata_v40.csv.gz of https://github.com/astronexus/HYG-Database (CC BY-SA 4.0).
The output, brightest star first, has 8 bytes a star, little-endian:

    3 x int16   unit vector, equatorial J2000 (x to the equinox, z to the north pole), times 32767
    uint8       (visual magnitude + 2) * 30
    uint8       (B-V colour + 0.4) * 100
"""
import csv
import gzip
import math
import struct
import sys
from pathlib import Path

FAINTEST = 6.5
SUN = "0"
# B-V of stars without a measured one, by the letter of their spectral type.
COLOURS = {"O": -0.3, "B": -0.15, "A": 0.1, "F": 0.4, "G": 0.75, "K": 1.2, "M": 1.6}


def byte(value):
    return min(max(round(value), 0), 255)


def vector(row):
    ra, dec = math.radians(15 * float(row["ra"])), math.radians(float(row["dec"]))
    return math.cos(dec) * math.cos(ra), math.cos(dec) * math.sin(ra), math.sin(dec)


def visible(rows):
    """(magnitude, vector, row) of the stars to draw, brightest first."""
    stars = sorted(((float(row["mag"]), vector(row), row) for row in rows
                    if row["id"] != SUN and float(row["mag"]) <= FAINTEST), key=lambda star: star[0])
    # Hipparcos measured close pairs as one, so companions listed again from elsewhere would count twice.
    measured = [place for _, place, row in stars if row["hip"]]
    close = math.radians(30 / 3600)
    return [star for star in stars if star[2]["hip"] or all(math.dist(star[1], place) > close for place in measured)]


def pack(magnitude, place, row):
    spectrum = next((letter for letter in row["spect"] if letter in COLOURS), "A")
    colour = float(row["ci"]) if row["ci"] else COLOURS[spectrum]
    return struct.pack("<3h2B", *(round(v * 32767) for v in place), byte((magnitude + 2) * 30), byte((colour + 0.4) * 100))


def main():
    source = Path(sys.argv[1])
    target = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).parents[1] / "src" / "AlmScape" / "web" / "stars.bin"
    with gzip.open(source, "rt", encoding="utf-8", newline="") as text:
        stars = visible(csv.DictReader(text))
    target.write_bytes(b"".join(pack(*star) for star in stars))
    print(f"{target}: {len(stars)} stars, magnitude {stars[0][0]} to {stars[-1][0]}")


if __name__ == "__main__":
    main()
