import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { manifest } from '../scene/manifest.mjs';

const web = new URL('../src/AlmScape/web/', import.meta.url);

test('every view has its picture for the settings window', () => {
  const views = readdirSync(web)
    .filter(file => file.endsWith('.json') && JSON.parse(readFileSync(new URL(file, web), 'utf8')).name)
    .map(file => file.slice(0, -'.json'.length));
  assert.ok(views.length >= 7, `only ${views.length} views found`);
  for (const view of views) {
    const picture = readFileSync(new URL(`${view}-preview.webp`, web));
    // Edge writes the extended form of WebP: width and height, less one, in three bytes each.
    assert.equal(picture.toString('latin1', 8, 16), 'WEBPVP8X', view);
    assert.deepEqual([picture.readUIntLE(24, 3) + 1, picture.readUIntLE(27, 3) + 1], [480, 300], view);
  }
});

test('the list of downloads matches the pictures (node scene/manifest.mjs)', () => {
  const listed = JSON.parse(readFileSync(new URL('../downloads.json', web), 'utf8'));
  assert.deepEqual(listed, manifest());
});

test('every view has a country, and every language its words', () => {
  const json = url => JSON.parse(readFileSync(url, 'utf8'));
  const views = readdirSync(web).filter(file => file.endsWith('.json')).map(file => json(new URL(file, web))).filter(view => view.name);
  const lang = new URL('../lang/', web);
  for (const file of readdirSync(lang)) {
    const words = json(new URL(file, lang));
    for (const { name, country, kinds } of views) {
      assert.ok(words[name] && words[country], `${file}: ${name}, ${country}`);
      assert.ok(kinds?.length && kinds.every(kind => words[kind]), `${file}: ${name}, ${kinds}`);
    }
  }
});
