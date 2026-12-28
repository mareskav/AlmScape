import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { galacticMatrix, horizon, precession, starMatrix, sunPosition } from '../src/AlmScape/web/astro.js';

const RAD = Math.PI / 180;
const days = date => new Date(date) / 86400000 - 10957.5;
const vector = (ra, dec) => [Math.cos(dec * RAD) * Math.cos(ra * RAD), Math.cos(dec * RAD) * Math.sin(ra * RAD), Math.sin(dec * RAD)];
const apply = (matrix, v) => matrix.map(row => row.reduce((sum, value, i) => sum + value * v[i], 0));
const angles = ([x, y, z]) => [(Math.atan2(y, x) / RAD + 360) % 360, Math.asin(z) / RAD];
const near = (actual, expected, tolerance) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

test('altitude and azimuth of Venus in example 13.b of Meeus, Astronomical Algorithms', () => {
  const place = horizon(days('1987-04-10T19:21:00Z'), 38.921389, -77.065556);
  const [east, north, up] = apply(place, vector(347.3193375, -6.719892));
  near(Math.asin(up) / RAD, 15.1249, 0.01);
  near((Math.atan2(east, north) / RAD + 360) % 360, 248.0337, 0.01);
});

test('precession of theta Persei in example 21.b of Meeus', () => {
  const [ra, dec] = angles(apply(precession(days('2028-11-13T04:33:36Z')), vector(41.054063, 49.227750)));
  near(ra, 41.547214, 0.002);
  near(dec, 49.348483, 0.002);
});

test('the pole star stands in the north, as high as the latitude', () => {
  for (const hour of ['00', '06', '12', '18']) {
    const [east, north, up] = apply(starMatrix(new Date(`2026-06-21T${hour}:00:00Z`), 47.5, 11), vector(37.95, 89.264));
    near(Math.asin(up) / RAD, 47.5, 0.8);
    near(Math.atan2(east, north) / RAD, 0, 1.2);
  }
});

test('the stars turn with the Sun: at an equinox it stands at the zero point of right ascension', () => {
  const date = new Date('2026-03-20T14:46:00Z');
  const [east, north, up] = apply(horizon(date / 86400000 - 10957.5, 47.5, 11), [1, 0, 0]);
  const sun = sunPosition(date, 47.5, 11);
  near(Math.asin(up) / RAD, sun.altitude, 0.05);
  near((Math.atan2(east, north) / RAD + 360) % 360, sun.azimuth, 0.05);
});

test('the centre and the pole of the Milky Way', () => {
  const stars = starMatrix(new Date('2026-08-12T21:30:00Z'), 47.5, 11);
  const galactic = v => apply(galacticMatrix(stars), apply(stars, v));
  near(galactic(vector(266.405, -28.936))[0], 1, 1e-5);
  near(galactic(vector(192.8595, 27.1283))[2], 1, 1e-5);
});

test('the catalogue has the stars of the naked eye, brightest first, Sirius ahead', () => {
  const file = readFileSync(new URL('../src/AlmScape/web/stars.bin', import.meta.url));
  assert.equal(file.length % 8, 0);
  const stars = Array.from({ length: file.length / 8 }, (_, i) => ({
    place: [0, 2, 4].map(at => file.readInt16LE(i * 8 + at) / 32767),
    magnitude: file[i * 8 + 6] / 30 - 2,
    colour: file[i * 8 + 7] / 100 - 0.4,
  }));
  assert.ok(stars.length > 8000 && stars.length < 9500);
  assert.ok(stars.every((star, i) => i === 0 || star.magnitude >= stars[i - 1].magnitude));
  near(stars[0].magnitude, -1.44, 0.02);
  const at = (ra, dec) => stars.find(({ place }) => vector(ra, dec).reduce((sum, v, i) => sum + v * place[i], 0) > 0.9999);
  assert.equal(at(101.287, -16.716), stars[0]);
  near(at(88.793, 7.407).colour, 1.5, 0.1);     // Betelgeuse, red
  near(at(78.634, -8.202).colour, -0.03, 0.05); // Rigel, blue
});
