import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seasonAt } from '../src/AlmScape/web/seasons.js';

const at = (date, latitude = 47.5, name) => seasonAt(new Date(date), latitude, name);

test('the date gives the season', () => {
  assert.ok(at('2026-01-16T00:00:00Z').winter > 0.99);
  assert.ok(at('2026-10-16T00:00:00Z').autumn > 0.99);
  assert.ok(at('2026-07-20T00:00:00Z').snowLine > 2650);
});

test('seasons change gradually, also over the new year', () => {
  const before = at('2026-12-31T12:00:00Z'), after = at('2027-01-01T12:00:00Z');
  assert.ok(before.winter > 0.5 && after.winter > before.winter);
  assert.ok(Math.abs(before.snowLine - after.snowLine) < 30);
});

test('the south has winter in July', () => {
  assert.ok(at('2026-07-17T00:00:00Z', -45).winter > 0.97);
});

test('a chosen season ignores the date', () => {
  assert.equal(at('2026-07-01T00:00:00Z', 47.5, 'winter').snowLine, 900);
  assert.equal(at('2026-07-01T00:00:00Z', 47.5, 'auto').winter, 0);
});
