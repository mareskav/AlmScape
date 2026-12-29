import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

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
