import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { boatsAt, MOST_BOATS, onLake, out } from '../src/AlmScape/web/boats.js';

const bled = JSON.parse(readFileSync(new URL('../src/AlmScape/web/bled.json', import.meta.url)));
const fine = { sunAltitude: 30, rain: 0, snow: 0, storm: 0, wind: 6, frozen: 0 };

test('the boats row by day in fair weather only', () => {
  assert.equal(out(fine), 1);
  for (const change of [{ sunAltitude: -6 }, { rain: 0.8 }, { snow: 0.6 }, { storm: 1 }, { wind: 40 }, { frozen: 0.5 }]) {
    assert.equal(out({ ...fine, ...change }), 0, JSON.stringify(change));
  }
});

test('a point of the picture is a point of the lake', () => {
  const [x, y] = onLake([0.5, 0.3], bled);
  assert.equal(x, 0);
  assert.ok(y > 300 && y < 900, `${y}`);
});

test('they cross slowly, without a jump, and lie still at the ends', () => {
  assert.ok(bled.boats.length >= 2 && bled.boats.length <= MOST_BOATS);
  let last = boatsAt(0, bled);
  let still = 0;
  for (let time = 0.5; time < 1200; time += 0.5) {
    const now = boatsAt(time, bled);
    now.forEach((boat, i) => {
      assert.ok(Math.hypot(boat.x - last[i].x, boat.y - last[i].y) < 2, `boat ${i} at ${time}`);
      assert.ok(Math.hypot(boat.fx - last[i].fx, boat.fy - last[i].fy) < 0.2, `turn of boat ${i} at ${time}`);
      if (boat.way === 0) still++;
    });
    last = now;
  }
  assert.ok(still > 0);
});

test('a view without boats has none', () => assert.deepEqual(boatsAt(5, {}), []));
