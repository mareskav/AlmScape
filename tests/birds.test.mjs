import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { birdsAt, birdsOf, flying, HOMES, MOST_PIECES, packBird, poseBird, SPECIES } from '../src/AlmScape/web/birds.js';

const web = new URL('../src/AlmScape/web/', import.meta.url);
const views = readdirSync(web).filter(file => file.endsWith('.json') && !file.startsWith('trees-'))
  .map(file => file.slice(0, -5)).filter(name => JSON.parse(readFileSync(new URL(`${name}.json`, web))).horizon);
const seasons = { spring: { spring: 1 }, summer: {}, autumn: { autumn: 1 }, winter: { winter: 1 } };
const fair = { sunAltitude: 30 };

test('every view has birds by day in every season, all of them known', () => {
  assert.ok(views.length >= 21);
  assert.deepEqual(Object.keys(HOMES).sort(), views.sort());
  for (const view of views) {
    for (const [name, season] of Object.entries(seasons)) assert.ok(birdsOf(view, season).length, `${view} in ${name}`);
    for (const name of Object.keys(HOMES[view])) assert.ok(SPECIES[name], name);
  }
  for (const name of Object.keys(SPECIES)) assert.ok(views.some(view => HOMES[view][name]), `${name} lives nowhere`);
});

test('migrants are gone in winter, and geese come then', () => {
  assert.ok(birdsOf('spis', seasons.summer).includes('stork'));
  assert.ok(birdsOf('spis', { spring: 0.6, winter: 0.4 }).includes('stork'));
  for (const view of views) {
    for (const name of ['swallow', 'swift', 'arcticTern', 'osprey', 'harrier']) assert.ok(!birdsOf(view, seasons.winter).includes(name), `${name} at ${view}`);
  }
  assert.ok(!birdsOf('spis', seasons.winter).includes('stork'));
  assert.ok(birdsOf('kinderdijk', seasons.winter).includes('goose') && !birdsOf('kinderdijk', seasons.summer).includes('goose'));
});

test('only owls fly at night, and not by day', () => {
  for (let t = 0; t < 3600 * 3; t += 17) {
    for (const { name } of birdsAt(t, 'bled', { sunAltitude: -20 })) assert.equal(name, 'tawnyOwl');
    for (const { name } of birdsAt(t, 'bled', fair)) assert.notEqual(name, 'tawnyOwl');
    assert.equal(birdsAt(t, 'jungfrau', { sunAltitude: -20 }).length, 0);
  }
});

test('rain grounds most birds, a storm all of them', () => {
  const { gull, stork } = SPECIES;
  assert.equal(flying(stork, fair), 1);
  assert.equal(flying(stork, { ...fair, rain: 0.3 }), 0);
  assert.equal(flying(gull, { ...fair, rain: 0.3 }), 1);
  assert.equal(flying(gull, { ...fair, rain: 0.9 }), 0);
  for (const bird of Object.values(SPECIES)) assert.equal(flying(bird, { ...fair, storm: 1 }), 0);
});

test('each takes the weather in its own way', () => {
  const { stork, buzzard, swallow, gull, raven } = SPECIES;
  // Nothing rises in the early morning or under a grey sky, unless a wind blows up the slopes.
  assert.ok(flying(buzzard, { sunAltitude: 2 }) < 0.2 && flying(stork, { ...fair, cloud: 1 }) < 0.4);
  assert.ok(flying(buzzard, { ...fair, cloud: 1, wind: 28 }) > 0.6);
  assert.equal(flying(swallow, { ...fair, wind: 60 }), 0);
  assert.ok(flying(gull, { ...fair, wind: 60 }) > 0.9);
  assert.ok(flying(raven, { ...fair, fog: 1 }) < 0.1);
  const height = conditions => {
    const heights = [];
    for (let t = 0; t < 36000; t += 20) for (const { y } of birdsAt(t, 'portlandhead', { winter: 1, ...fair, ...conditions }, 1.6, 0.4)) heights.push(y);
    return heights.reduce((sum, y) => sum + y, 0) / heights.length;
  };
  assert.ok(height({ rain: 0.3 }) < height({}) - 0.05);
});

test('one or two at a time, unless it is a flock', () => {
  let several = 0, seen = 0;
  for (let t = 0; t < 360000; t += 60) {
    const birds = birdsAt(t, 'vratno', { winter: 1, ...fair }).filter(({ name }) => name !== 'goose');
    if (birds.length) seen++;
    if (birds.length > 2) several++;
  }
  assert.ok(several < 0.05 * seen, `${several} of ${seen}`);
});

test('birds are about most of the time, a few at once, and none pops up inside the picture', () => {
  for (const view of views) {
    let seen = 0, count = 0;
    let before = null;
    for (let t = 0; t < 3600; t += 0.5) {
      const birds = birdsAt(t, view, fair, 1.6, 0.5);
      count++;
      seen += birds.length ? 1 : 0;
      assert.ok(birds.length <= 22, `${birds.length} at ${view}`);
      // Whoever was not there half a second ago is still at the edge.
      if (before) for (const { name, x } of birds) assert.ok(x < 0.12 || x > 1.48 || before.some(other => other.name === name && Math.abs(other.x - x) < 0.25), `${name} at ${view}, ${t} s, ${x}`);
      before = birds;
    }
    assert.ok(seen / count > 0.25, `${view}: ${seen / count}`);
  }
});

test('two birds together do not move as one', () => {
  const alike = [];
  for (let slot = 0; slot < 80; slot++) {
    const [first, second] = [[], []];
    for (let t = 2; t < 60; t++) {
      const [now, next] = [t, t + 0.5].map(when => birdsAt(0, 'hallstatt', fair, 1.6, 0.4, { name: 'raven', t: when, slot }).sort((p, q) => p.i - q.i));
      if (now.length < 2 || next.length < 2) continue;
      first.push(next[0].y - now[0].y);
      second.push(next[1].y - now[1].y);
    }
    if (first.length < 6) continue;
    // How closely the one climbs when the other does, -1..1.
    const sum = (a, b) => a.reduce((n, x, i) => n + (x - mean(a)) * (b[i] - mean(b)), 0);
    const mean = a => a.reduce((n, x) => n + x, 0) / a.length;
    alike.push(sum(first, second) / Math.sqrt(sum(first, first) * sum(second, second)));
  }
  assert.ok(alike.length > 10, `${alike.length}`);
  const together = alike.reduce((n, x) => n + x, 0) / alike.length;
  assert.ok(together < 0.4, `${together}`);
});

test('a bird that crosses the sky does not keep to a straight line', () => {
  let bent = 0;
  for (let slot = 0; slot < 20; slot++) {
    const path = [];
    for (let t = 8; t <= 24; t += 2) {
      const [bird] = birdsAt(0, 'kinderdijk', fair, 1.6, 0.4, { name: 'heron', t, slot });
      if (bird) path.push(bird.y);
    }
    // How far the middle of the path is from the line between its ends.
    const off = path.map((y, i) => Math.abs(y - path[0] - (path.at(-1) - path[0]) * i / (path.length - 1)));
    if (Math.max(...off) > 0.008) bent++;
  }
  assert.ok(bent > 12, `${bent}`);
});

test('every bird holds together in any pose and fits into the shader', () => {
  for (const [name, bird] of Object.entries(SPECIES)) {
    for (let k = 0; k < 40; k++) {
      const pieces = poseBird(bird, { heading: k, bank: 0.9 * Math.sin(k), climb: 0.4 * Math.cos(k), lift: 0.4 * Math.sin(3 * k), stroke: k / 7, effort: k % 3 / 2 });
      const { count, first, second, colours, normals } = packBird({ pieces });
      assert.ok(count <= MOST_PIECES, `${name}: ${count}`);
      assert.ok([first, second, colours, normals].every(numbers => numbers.every(Number.isFinite)), name);
      assert.ok(pieces.every(({ points }) => points.every(([x, y]) => Math.hypot(x, y) < 1.7)), name);
    }
  }
});

test('a change of the wind does not throw a bird across the picture', () => {
  for (let slot = 0; slot < 60; slot++) {
    for (const name of ['buzzard', 'goose']) {
      const at = (t, across) => birdsAt(0, 'kinderdijk', { ...fair, across }, 1.6, 0.4, { name, t, slot: 100000 + slot });
      for (const bird of at(20, 2)) {
        const later = at(20.1, -20).find(({ i }) => i === bird.i);
        if (later) assert.ok(Math.abs(later.x - bird.x) < 0.05, `${name} ${slot}: ${bird.x} to ${later.x}`);
      }
    }
  }
});

test('slow birds leave a wide screen before the next pass', () => {
  const seen = [];
  for (let t = 0; t < 600; t += 0.5) seen.push(birdsAt(0, 'kinderdijk', fair, 3.6, 0.4, { name: 'heron', t, slot: 200000 })[0]);
  for (let k = 1; k < seen.length; k++) {
    if (seen[k - 1] && !seen[k]) assert.ok(seen[k - 1].x < 0.1 || seen[k - 1].x > 3.5, `gone at ${seen[k - 1].x}`);
  }
});
