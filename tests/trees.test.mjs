import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { seasonAt } from '../src/AlmScape/web/seasons.js';
import { MOST_TREES } from '../src/AlmScape/web/shader.js';
import { placeTrees, snowOnTrees, treesOf } from '../src/AlmScape/web/trees.js';

const web = file => new URL(`../src/AlmScape/web/${file}`, import.meta.url);
const VIEWS = ['eibsee', 'jungfrau', 'matterhorn', 'montblanc', 'watzmann'];
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const season = (name, date = '2026-01-16T00:00:00Z') => seasonAt(new Date(date), 47.5, name);
const layout = JSON.parse(readFileSync(web('trees-winter.json')));
const { stand } = treesOf('eibsee', season('winter'));

test('only the Eibsee in winter has trees so far', () => {
  const found = VIEWS.flatMap(view => SEASONS.filter(name => treesOf(view, season(name))).map(name => `${view} ${name}`));
  assert.deepEqual(found, ['eibsee winter']);
  assert.equal(treesOf('eibsee', season('auto')).season, 'winter');
  assert.equal(treesOf('eibsee', season('auto', '2026-07-20T00:00:00Z')), null);
});

test('every stand has its sheet and fits the shader', () => {
  for (const view of VIEWS) {
    for (const name of SEASONS) {
      const trees = treesOf(view, season(name));
      if (!trees) continue;
      assert.ok(trees.stand.length <= MOST_TREES);
      const { sprites } = JSON.parse(readFileSync(web(`trees-${name}.json`)));
      for (const { sprite } of trees.stand) assert.ok(sprites[sprite], sprite);
      for (const kind of ['color', 'shape']) assert.ok(existsSync(web(`trees-${name}-${kind}.webp`)));
      // The shader lets everything before the ground sway.
      assert.ok(trees.stand.slice(0, -1).every(({ sprite }) => sprite !== 'ground'));
    }
  }
});

test('trees keep their shape and leave the middle free on every screen', () => {
  for (const [width, height] of [[1920, 1200], [1920, 1080], [2560, 1080], [5120, 1440]]) {
    const { places } = placeTrees(stand, layout, width, height);
    stand.forEach(({ sprite }, i) => {
      const [left, bottom, wide, tall] = places.slice(i * 4, i * 4 + 4);
      if (sprite === 'ground') return assert.deepEqual([left, bottom, wide], [0, 0, 1]);
      const [, , w, h] = layout.sprites[sprite];
      assert.ok(Math.abs((wide * width) / (tall * height) - w / h) < 1e-9);
      assert.ok(bottom + tall <= 1, `${sprite} is cut off`);
      assert.ok(left + wide < 0.34 || left > 0.62, `${sprite} hides the middle at ${width}x${height}`);
    });
  }
});

test('mirrored sprites read their cell from right to left', () => {
  const tree = { sprite: 'young', height: 0.3, from: 0.2, foot: 0 };
  const [x, y, w, h] = placeTrees([tree], layout, 1920, 1200).cells;
  assert.deepEqual(placeTrees([{ ...tree, mirrored: true }], layout, 1920, 1200).cells, [x + w, y, -w, h]);
});

test('snow lies on the trees where it lies on the land', () => {
  assert.ok(snowOnTrees({ snowLine: 900 }, 0, 1082) > 0.5);
  assert.equal(snowOnTrees({ snowLine: 900 }, 1, 1082), 1);
  assert.equal(snowOnTrees({ snowLine: 2700 }, 0, 1082), 0);
});
