import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sunPosition } from '../src/AlmScape/web/astro.js';
import { arcAt, momentAt } from '../src/AlmScape/web/daytime.js';

const now = new Date('2026-12-27T21:00:00Z');
const sun = (name, latitude = 50, longitude = 13) =>
  sunPosition(momentAt(name, now, latitude, longitude), latitude, longitude);

test('the named times put the Sun where they say', () => {
  assert.ok(Math.abs(sun('dawn').altitude + 2) < 1 && sun('dawn').azimuth < 180);
  assert.ok(Math.abs(sun('sunset').altitude - 1) < 1 && sun('sunset').azimuth > 180);
  assert.ok(Math.abs(sun('noon').azimuth - 180) < 3);
  assert.ok(sun('night').altitude < -40);
});

test('a clock time is today, automatic is now', () => {
  const at = momentAt('08:30', now, 50, 13);
  assert.deepEqual([at.getHours(), at.getMinutes(), at.getDate()], [8, 30, now.getDate()]);
  assert.equal(momentAt('auto', now, 50, 13), now);
  assert.equal(momentAt('25:00', now, 50, 13), now);
});

test('a winter morning that never gets high shows noon', () => {
  assert.equal(momentAt('morning', now, 60, 13).getTime(), momentAt('noon', now, 60, 13).getTime());
});

test('the day runs from sunrise to sunset and the night back', () => {
  const at = time => arcAt(new Date(`2026-12-29T${time}Z`), 47.5, 11);
  // The Sun is up there from about 07:05 to 15:30 UTC.
  assert.equal(at('08:00:00').day, true);
  assert.ok(at('08:00:00').progress < 0.2);
  assert.ok(Math.abs(at('11:15:00').progress - 0.5) < 0.03);
  assert.equal(at('23:15:00').day, false);
  assert.ok(Math.abs(at('23:15:00').progress - 0.5) < 0.03);
  assert.equal(arcAt(new Date('2026-12-29T12:00:00Z'), 80, 11), null);
});
