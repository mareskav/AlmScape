import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const app = new URL('../src/AlmScape/', import.meta.url);
const read = name => readFileSync(new URL(name, app), 'utf8');
const unescape = text => JSON.parse(`"${text}"`);

// Names that are the same in both languages.
const SAME = new Set(['AlmScape', 'OK', 'English', 'Čeština', 'Open-Meteo', 'MET Norway']);

const translated = new Set([...read('Texts.cs').matchAll(/\["((?:[^"\\]|\\.)*)"\] = "/g)].map(m => unescape(m[1])));

/** Every text the program shows: those given to the helpers that translate, the choices and the view names. */
function shown() {
  const found = new Set();
  for (const file of readdirSync(app).filter(name => name.endsWith('.cs') && name !== 'Texts.cs')) {
    const code = read(file);
    for (const m of code.matchAll(/\b(?:T|Command|Toggle|Choice|Line|Note)\(\s*"((?:[^"\\]|\\.)*)"/g)) found.add(unescape(m[1]));
  }
  for (const file of ['Settings.cs', 'Quality.cs', 'WeatherService.cs', 'Texts.cs']) {
    for (const m of read(file).matchAll(/\("[a-z-]+", "((?:[^"\\]|\\.)*)"\)/g)) found.add(unescape(m[1]));
  }
  for (const file of readdirSync(new URL('web/', app)).filter(name => name.endsWith('.json'))) {
    const { name } = JSON.parse(read(`web/${file}`));
    if (name) found.add(name);
  }
  return [...found].filter(text => !SAME.has(text));
}

test('every text of the program has a Czech translation', () => {
  const texts = shown();
  assert.ok(texts.length > 80, `only ${texts.length} texts found`);
  assert.deepEqual(texts.filter(text => !translated.has(text)), []);
});

test('a translation keeps the placeholders', () => {
  for (const m of read('Texts.cs').matchAll(/\["((?:[^"\\]|\\.)*)"\] = "((?:[^"\\]|\\.)*)"/g)) {
    const holes = text => (unescape(text).match(/\{\w+\}/g) ?? []).sort();
    assert.deepEqual(holes(m[2]), holes(m[1]), m[1]);
  }
});
