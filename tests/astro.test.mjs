import assert from 'node:assert/strict';
import test from 'node:test';
import { moonIllumination, sunPosition } from '../src/AlmScape/web/astro.js';

const near = (actual, expected, tolerance) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

test('sun at solar noon on the March equinox', () => {
  const sun = sunPosition(new Date('2026-03-20T12:07:00Z'), 50, 0);
  near(sun.altitude, 40, 0.7);
  near(sun.azimuth, 180, 2);
});

test('sun at solar noon on the June solstice', () => {
  near(sunPosition(new Date('2026-06-21T12:02:00Z'), 50, 0).altitude, 63.4, 0.7);
});

test('sun is below the horizon at midnight', () => {
  assert.ok(sunPosition(new Date('2026-12-21T00:00:00Z'), 50, 0).altitude < -50);
});

test('moon is dark at the August 2026 solar eclipse and full at the March 2026 lunar eclipse', () => {
  near(moonIllumination(new Date('2026-08-12T17:46:00Z')), 0, 0.01);
  near(moonIllumination(new Date('2026-03-03T11:34:00Z')), 1, 0.01);
});
