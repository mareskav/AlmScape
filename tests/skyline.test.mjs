import assert from 'node:assert/strict';
import test from 'node:test';
import { heightAbove } from '../src/AlmScape/web/skyline.js';

const skyline = [0.85, 0.85, 0.5, 0.5];
const at = (altitude, x = 0.1, visible = 1) => heightAbove(skyline, x, altitude, visible, 118);

test('a body rises from behind the skyline and stands free of it a few degrees up', () => {
  assert.ok(at(0) + 0.019 < 0.85);
  assert.ok(at(5) - 0.019 > 0.85);
  assert.ok(at(5, 0.9) - 0.019 > 0.5 && at(5, 0.9) < 0.6);
});

test('it climbs with its altitude, without a jump at the horizon, and stays on the screen', () => {
  for (const visible of [1, 0.9, 0.7]) {
    for (let altitude = -20; altitude < 90; altitude++) {
      assert.ok(at(altitude + 1, 0.1, visible) >= at(altitude, 0.1, visible));
    }
  }
  assert.ok(Math.abs(at(0.01) - at(-0.01)) < 0.001);
  assert.ok(at(90) <= 0.97);
});

test('a place beside the screen takes the skyline at its edge', () => {
  assert.equal(at(10, -0.3), at(10, 0));
  assert.equal(at(10, 1.3), at(10, 1));
});
