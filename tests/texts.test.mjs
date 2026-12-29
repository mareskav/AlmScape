import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const app = new URL('../src/AlmScape/', import.meta.url);
const read = name => readFileSync(new URL(name, app), 'utf8');
const unescape = text => JSON.parse(`"${text}"`);

// Names that are the same in every language.
const SAME = new Set(['AlmScape', 'OK', 'English', 'Čeština', 'Deutsch', 'Español', 'Français', 'Polski', 'Open-Meteo', 'MET Norway']);

const languages = Object.fromEntries(readdirSync(new URL('lang/', app))
  .map(file => [file.replace('.json', ''), JSON.parse(read(`lang/${file}`))]));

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
  // The settings page: data-t attributes, and the texts its script translates.
  for (const m of read('web/settings.html').matchAll(/data-t(?:-label)?="([^"]+)"/g)) found.add(m[1]);
  for (const m of read('web/settings.js').matchAll(/\b(?:t|filled)\((?:[^'()]*\? )?'([^']+)'(?: : '([^']+)')?/g)) {
    for (const text of m.slice(1)) if (text) found.add(text);
  }
  for (const file of readdirSync(new URL('web/', app)).filter(name => name.endsWith('.json'))) {
    const { name } = JSON.parse(read(`web/${file}`));
    if (name) found.add(name);
  }
  return [...found].filter(text => !SAME.has(text));
}

test('every language of the menu has its file', () => {
  const offered = [...read('Texts.cs').matchAll(/\("([a-z]{2})", /g)].map(m => m[1]).filter(id => id !== 'en');
  assert.deepEqual(Object.keys(languages).sort(), offered.sort());
});

test('every text of the program is translated into every language', () => {
  const texts = shown();
  assert.ok(texts.length > 80, `only ${texts.length} texts found`);
  for (const [language, words] of Object.entries(languages)) {
    assert.deepEqual(texts.filter(text => !words[text]), [], language);
  }
});

test('a translation keeps the placeholders', () => {
  const holes = text => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const [language, words] of Object.entries(languages)) {
    for (const [english, said] of Object.entries(words)) assert.deepEqual(holes(said), holes(english), `${language}: ${english}`);
  }
});
