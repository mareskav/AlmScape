import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agesAt, deerAt, MOST_PARTS, packDeer, pose } from '../src/AlmScape/web/deer.js';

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

test('herds come in many sizes, and are gone or outside the screen when the next one is due', () => {
  for (const [season, aspect] of [[{}, 1.6], [{ autumn: 1 }, 1.6], [{ winter: 1 }, 2.4], [{}, 0.6]]) {
    const sizes = new Set();
    let calves = 0;
    for (let slot = 0; slot < 300; slot++) {
      let most = 0;
      for (let t = 20; t < 240; t += 20) {
        const animals = deerAt(slot * 240 + t, 'eibsee', { ...fair, ...season }, aspect);
        most = Math.max(most, animals.length);
        calves += animals.some(animal => animal.youth > 0) ? 1 : 0;
      }
      if (most) sizes.add(most);
      for (const { left, size } of deerAt(slot * 240 + 239.9, 'eibsee', { ...fair, ...season }, aspect)) assert.ok(left < -size || left > aspect + size, `${left} at the end of ${slot}, aspect ${aspect}`);
    }
    assert.ok(calves > 0);
    assert.ok(sizes.has(2) && sizes.has(5) && Math.max(...sizes) === 5, [...sizes].join());
  }
});

test('calves are small and spotted in summer, plain and bigger in winter; stags grow new antlers in spring', () => {
  const summer = agesAt({}), autumn = agesAt({ autumn: 1 }), winter = agesAt({ winter: 1 }), spring = agesAt({ spring: 1 });
  assert.ok(summer.youth > autumn.youth && autumn.youth > winter.youth && winter.youth > spring.youth);
  assert.ok(summer.spots === 1 && autumn.spots < 0.1 && winter.spots === 0);
  assert.ok(agesAt({ spring: 0.3 }).spots === 1, 'born in May');
  assert.ok(spring.antlers < 0.5 && spring.velvet === 1 && autumn.antlers === 1 && autumn.velvet === 0);
  const height = youth => Math.max(...pose({ youth }).parts.filter(part => part.material === 0).map(part => part.from[1]));
  assert.ok(height(1) > 0.5 && height(0) < 1.6);
});
