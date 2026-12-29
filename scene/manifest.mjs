// Writes src/AlmScape/downloads.json: the size and hash of every picture the program downloads when a view is
// chosen. Run after rendering a view; tests/previews.test.mjs checks that it is up to date.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const app = new URL('../src/AlmScape/', import.meta.url);
const BUILT_IN = 'eibsee'; // inside the program, as in AlmScape.csproj

export function manifest() {
  const web = new URL('web/', app);
  const views = readdirSync(web)
    .filter(file => file.endsWith('.json') && JSON.parse(readFileSync(new URL(file, web), 'utf8')).name)
    .map(file => file.slice(0, -'.json'.length))
    .filter(view => view !== BUILT_IN)
    .sort();
  const paints = view => JSON.parse(readFileSync(new URL(`${view}.json`, web), 'utf8')).paint ? ['paint'] : [];
  return Object.fromEntries(views.map(view => [view, ['data', 'normal', ...paints(view), 'relief', 'shadow'].map(kind => {
    const bytes = readFileSync(new URL(`${view}-${kind}.webp`, web));
    return { file: `${view}-${kind}.webp`, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  })]));
}

if (process.argv[1]?.endsWith('manifest.mjs')) {
  writeFileSync(new URL('downloads.json', app), `${JSON.stringify(manifest(), null, 2)}\n`.replaceAll('\n', '\r\n'));
}
