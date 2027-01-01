import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gustAt, pace, swing } from '../src/AlmScape/web/sway.js';

const STAND = [{ sprite: 'spruce', height: 0.9, from: 0.1 }, { sprite: 'sapling', height: 0.2, from: 0.4 },
  { sprite: 'palm', height: 0.9, from: 0.2, right: true }];

// The leans of each tree in a steady report of the wind, frame by frame.
function swung(breeze, { seconds = 300, fps = 24, stand = STAND } = {}) {
  let sways = null;
  const air = [0, 0];
  const leans = stand.map(() => []);
  for (let frame = 0; frame < seconds * fps; frame++) {
    [0, 1].forEach(i => { air[i] += breeze[i] / 3.6 / fps; });
    sways = swing(sways, stand, { breeze, air, time: frame / fps }, 1 / fps);
    sways.trees.forEach(({ lean }, i) => leans[i].push(lean));
  }
  return leans;
}
const mean = all => all.reduce((sum, one) => sum + one, 0) / all.length;
const spread = all => Math.sqrt(mean(all.map(one => (one - mean(all)) ** 2)));

test('trees stand still without wind, lean with it and swing more in a storm', () => {
  for (const leans of swung([0, 0, 0]).slice(0, 2)) assert.ok(leans.every(lean => lean === 0));
  const [calm, storm, against] = [[6, 0, 0], [35, 0, 25], [-35, 0, 25]].map(wind => swung(wind));
  STAND.forEach((_, i) => {
    assert.ok(mean(storm[i]) > 3 * Math.abs(mean(calm[i])) || i === 2);
    assert.ok(mean(storm[i]) > 0 && mean(against[i]) < 0);
    assert.ok(spread(storm[i]) > 2 * spread(calm[i]));
  });
});

test('a swinging tree keeps within bounds, also at few frames a second', () => {
  for (const fps of [10, 24, 60]) for (const leans of swung([60, 20, 40], { fps })) assert.ok(leans.every(lean => Math.abs(lean) < 8));
});

test('tall trees swing more slowly than young ones', () => {
  assert.ok(pace(0.9) < 0.5 * pace(0.2));
});

test('a gust reaches the trees downwind later', () => {
  const [near, far] = [{ from: 0.2 }, { from: 1.2 }];
  for (const way of [0, 13, 57]) assert.ok(Math.abs(gustAt(near, [way, 0]) - gustAt(far, [way + 11, 0])) < 1e-9);
});

test('another stand starts at rest', () => {
  const wind = { breeze: [35, 0, 25], air: [0, 0], time: 0 };
  const sways = swing(swing(null, STAND, wind, 0.04), [...STAND], wind, 0.04);
  assert.ok(sways.trees.every(({ speed }) => speed === 0));
});
