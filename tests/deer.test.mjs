import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deerAt, MOST_PARTS, packDeer, pose } from '../src/AlmScape/web/deer.js';

const fair = { sunAltitude: 3 };

test('no deer up among the glaciers or in a storm', () => {
  for (let t = 0; t < 3600 * 6; t += 7) {
    assert.equal(deerAt(t, 'matterhorn', fair).length, 0);
    assert.equal(deerAt(t, 'eibsee', { ...fair, storm: 1 }).length, 0);
  }
});

test('they visit now and then, more often at dawn than at night', () => {
  const share = sunAltitude => {
    let seen = 0;
    for (let t = 0; t < 3600 * 100; t += 11) seen += deerAt(t, 'eibsee', { sunAltitude }).length ? 1 : 0;
    return seen / (3600 * 100 / 11);
  };
  assert.ok(share(3) > 0.1 && share(3) < 0.6, String(share(3)));
  assert.ok(share(-30) < share(30) && share(30) < share(3));
});

test('a visit walks in from outside the screen and leaves it again', () => {
  let shown = 0;
  let last = null;
  for (let t = 0; t < 200; t += 0.1) {
    const animals = deerAt(0, 'eibsee', fair, 1.6, t);
    if (!animals.length) continue;
    shown++;
    last = animals.at(-1);
    if (shown === 1) assert.ok(last.left < 0 || last.left > 1.6);
    for (const animal of animals) assert.ok(animal.parts.length <= MOST_PARTS);
  }
  assert.ok(shown > 300);
  assert.ok(last.left < 0 || last.left > 1.6, String(last.left));
});

test('hooves stay on the ground or above it and the head goes down to graze', () => {
  for (let phase = 0; phase < 2; phase += 0.05) {
    for (const walk of [0, 0.5, 1]) {
      for (const part of pose({ phase, walk }).parts.filter(part => part.material === 1)) {
        assert.ok(part.from[1] > 0 && part.from[1] < 0.2, String(part.from[1]));
      }
    }
  }
  assert.ok(pose({ graze: 1 }).muzzle[1] < 0.3);
  assert.ok(pose({}).muzzle[1] > 0.9);
  const packed = packDeer(pose({ antlers: 1 }));
  assert.ok(packed.count <= MOST_PARTS && packed.ends.every(Number.isFinite));
});
