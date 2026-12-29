import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { seasonAt } from '../src/AlmScape/web/seasons.js';
import { MOST_TREES } from '../src/AlmScape/web/shader.js';
import { dressTrees, placeTrees, snowOnTrees, treesOf } from '../src/AlmScape/web/trees.js';

const web = file => new URL(`../src/AlmScape/web/${file}`, import.meta.url);
const VIEWS = ['ansesource', 'bled', 'consuegra', 'eibsee', 'fuji', 'hallstatt', 'jungfrau', 'kelingking', 'kinderdijk', 'matterhorn', 'milesovka', 'montblanc', 'oeschinensee', 'oirase', 'plitvice', 'portlandhead', 'spis', 'strbskepleso', 'vratno', 'watzmann', 'westerheversand'];
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const season = (name, date = '2026-01-16T00:00:00Z') => seasonAt(new Date(date), 47.5, name);
const layoutOf = sheet => JSON.parse(readFileSync(web(`trees-${sheet}.json`)));
const layout = layoutOf('winter');
const everyStand = () => VIEWS.flatMap(view => SEASONS.map(name => treesOf(view, season(name))));

test('every view has trees in every season, green in the valley and snowy where snow lies', () => {
  assert.equal(treesOf('nowhere', season('summer')), null);
  assert.deepEqual(SEASONS.map(name => treesOf('eibsee', season(name)).sheet), ['green', 'green', 'green', 'winter']);
  assert.deepEqual(SEASONS.map(name => treesOf('matterhorn', season(name)).sheet),
    ['alpine-winter', 'alpine-green', 'alpine-green', 'alpine-winter']);
  assert.equal(treesOf('eibsee', season('auto')).sheet, 'winter');
  assert.equal(treesOf('eibsee', season('auto', '2026-07-20T00:00:00Z')).sheet, 'green');
  // The leaves come in April, not with the first days of spring.
  assert.equal(treesOf('eibsee', season('auto', '2026-03-10T00:00:00Z')).sheet, 'winter');
  assert.equal(treesOf('eibsee', season('auto', '2026-04-15T00:00:00Z')).sheet, 'green');
});

test('every stand has its sheet and fits the shader', () => {
  for (const { sheet, stand } of everyStand()) {
    assert.ok(stand.length <= MOST_TREES);
    const { sprites } = layoutOf(sheet);
    for (const { sprite } of stand) assert.ok(sprites[sprite], `${sheet} ${sprite}`);
    for (const kind of ['color', 'shape']) assert.ok(existsSync(web(`trees-${sheet}-${kind}.webp`)));
  }
});

test('trees keep their shape and leave the middle free on every screen', () => {
  for (const { sheet, stand } of everyStand()) {
    const found = layoutOf(sheet);
    for (const [width, height] of [[1920, 1200], [1920, 1080], [2560, 1080], [5120, 1440]]) {
      const { places } = placeTrees(stand, found, width, height);
      stand.forEach(({ sprite, height: tallness }, i) => {
        const [left, bottom, wide, tall] = places.slice(i * 4, i * 4 + 4);
        if (sprite === 'ground') return assert.deepEqual([left, bottom, wide], [0, 0, 1]);
        const [, , w, h] = found.sprites[sprite];
        assert.ok(Math.abs((wide * width) / (tall * height) - w / h) < 1e-9);
        assert.ok(bottom + tall <= 1, `${sprite} is cut off`);
        // What stays low hides nothing.
        if (tallness < 0.16) return;
        assert.ok(left + wide < 0.34 || left > 0.62, `${sprite} hides the middle at ${width}x${height}`);
      });
    }
  }
});

test('the leaves change their colour with the season, without a jump', () => {
  const broadleaf = when => dressTrees(treesOf('eibsee', when), when).colours.slice(0, 3);
  const [red, green] = broadleaf(season('autumn'));
  assert.ok(red > green);
  const [summerRed, summerGreen] = broadleaf(season('summer'));
  assert.ok(summerGreen > summerRed);
  for (let day = 0; day < 365; day++) {
    const [today, tomorrow] = [0, 1].map(more => season('auto', new Date(Date.UTC(2026, 0, 1 + day + more)).toISOString()));
    if (!treesOf('eibsee', today).green) continue;   // no leaves
    const [one, next] = [today, tomorrow].map(broadleaf);
    one.forEach((value, i) => assert.ok(Math.abs(value - next[i]) < 0.06, `day ${day}: ${one} ${next}`));
  }
});

test('the bushes of the low fields are bare in winter, and white only when snow lies', () => {
  const winter = season('winter');
  const bushes = treesOf('vratno', winter);
  const [red, green] = dressTrees(bushes, winter).colours;
  assert.ok(bushes.green && red < 0.2 && red > green);
  assert.equal(snowOnTrees(winter, 0, 200, bushes.green), 0);
  assert.equal(snowOnTrees(winter, 1, 400, bushes.green), 1);
});

test('ground and rocks stay in the wind', () => {
  for (const { stand, ...trees } of everyStand()) {
    const { bends, colours } = dressTrees({ stand, ...trees }, season('summer'));
    assert.equal(colours.length, 9 * stand.length);
    stand.forEach(({ sprite }, i) => assert.equal(bends[i] === 0, /ground|boulder/.test(sprite)));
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
