import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const app = new URL('../src/AlmScape/', import.meta.url);
const read = name => readFileSync(new URL(name, app), 'utf8');
const [html, script] = ['web/settings.html', 'web/settings.js'].map(read);
const form = ['SettingsForm.cs', 'SettingsForm.Typed.cs'].map(read).join('\n');
const all = (text, pattern) => [...text.matchAll(pattern)].map(m => m[1]);

test('the settings page loads nothing from elsewhere and takes text only as text', () => {
  assert.match(html, /Content-Security-Policy" content="default-src 'none'; script-src 'self';/);
  // Texts may name a scheme. They are put on the page as text.
  assert.doesNotMatch(html.replace(/ data-t="[^"]*"/g, ''), /https?:|<script>|<style|\son\w+=/);
  assert.doesNotMatch(script, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/);
});

test('the program takes every change and request the page can send', () => {
  const sent = [...all(html, /data-(?:set|group|save)="(\w+)"/g), ...all(script, /\bset\('(\w+)'/g)];
  const opened = all(html, /data-open="(\w+)"/g);
  assert.ok(sent.length >= 5 && opened.length >= 4);
  const taken = all(form, /case "(\w+)"/g);
  assert.deepEqual([...sent, ...opened].filter(name => !taken.includes(name)), []);
});

test('the settings window keeps messages of the page out of the log', () => {
  const writes = all(form, /Log\.Write\(([\s\S]*?)\);/g);
  assert.ok(writes.length > 0);
  const filled = writes.flatMap(write => all(write, /\{([^}]*)\}/g));
  assert.deepEqual(filled.filter(part => !['error.GetType().Name', 'failure.ProcessFailedKind'].includes(part)), []);
  // Nothing joined on outside the text either.
  for (const write of writes) assert.match(write, /^\$?"[^"]*"$/);
});

test('every language of the program has the README its link leads to', () => {
  const languages = all(read('Texts.cs'), /\("(\w\w)", "/g);
  assert.ok(languages.length >= 6);
  for (const language of languages) read(language === 'en' ? '../../README.md' : `../../README.${language}.md`);
});
