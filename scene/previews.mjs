// Draws the pictures of the views for the settings window: node scene/previews.mjs (Node 22, Microsoft Edge).
// The wallpaper page draws them itself, told what the program would tell it. Run after a change of the scenery.
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../src/AlmScape/web/', import.meta.url));
const EDGE = process.env.EDGE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
// UTC, chosen so that the Sun shows the view well.
const HOURS = { ansesource: 9, bled: 9, consuegra: 17, eibsee: 8, fuji: 8, hallstatt: 14, jungfrau: 8, kelingking: 10, kinderdijk: 11, matterhorn: 14, milesovka: 8, montblanc: 9, oeschinensee: 8, oirase: 11, plitvice: 13, portlandhead: 14, spis: 11, strbskepleso: 9, vratno: 10, watzmann: 8, westerheversand: 15 };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp' };
const sleep = ms => new Promise(done => setTimeout(done, ms));

const server = http.createServer(async (request, response) => {
  const name = path.basename(new URL(request.url, 'http://local').pathname);
  try {
    const body = await readFile(path.join(web, name));
    response.writeHead(200, { 'content-type': TYPES[path.extname(name)] ?? 'application/octet-stream' }).end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));

const profile = await mkdtemp(path.join(tmpdir(), 'almscape-previews-'));
const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=0', '--no-first-run', `--user-data-dir=${profile}`,
  'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const address = await new Promise((done, fail) => {
  let said = '';
  edge.on('error', fail);
  edge.stderr.on('data', chunk => {
    said += chunk;
    const found = /ws:\/\/\S+/.exec(said);
    if (found) done(found[0]);
  });
});
const socket = new WebSocket(address);
await new Promise(done => { socket.onopen = done; });
const waiting = new Map();
let asked = 0;
socket.onmessage = ({ data }) => {
  const { id, result, error } = JSON.parse(data);
  if (!waiting.has(id)) return;
  const [done, fail] = waiting.get(id);
  waiting.delete(id);
  if (error) fail(new Error(error.message));
  else done(result);
};
const send = (method, params = {}, sessionId) => new Promise((done, fail) => {
  waiting.set(++asked, [done, fail]);
  socket.send(JSON.stringify({ id: asked, method, params, sessionId }));
});

// Stands in for the program: keeps what the page says and lets it be told things.
const HOST = `window.said = [];
  window.chrome ??= {};
  window.chrome.webview = {
    postMessage: message => said.push(message),
    addEventListener: (_, heard) => { window.tell = (kind, value) => heard({ data: kind + ':' + JSON.stringify(value) }); },
  };`;

async function draw(view) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const run = async expression =>
    (await send('Runtime.evaluate', { expression, returnByValue: true }, sessionId)).result.value;
  const until = async expression => {
    for (let i = 0; i < 200; i++) {
      if (await run(expression)) return;
      await sleep(100);
    }
    throw new Error(`${view}: still not ${expression}; the page said: ${await run('window.said?.join(" | ")')}`);
  };
  await send('Emulation.setDeviceMetricsOverride', { width: 960, height: 600, deviceScaleFactor: 1, mobile: false }, sessionId);
  await send('Page.enable', {}, sessionId);
  await send('Page.addScriptToEvaluateOnNewDocument', { source: HOST }, sessionId);
  const time = `2026-05-10T${String(HOURS[view]).padStart(2, '0')}:30:00Z`;
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/index.html?time=${time}` }, sessionId);
  await until('typeof tell === "function"');
  // Paused, so that it is one still frame.
  await run(`tell('paused', true);
    tell('options', { fps: 10, scale: 1, birds: false, deer: false, lightning: false });
    tell('scene', { view: '${view}', latitude: 47.5, longitude: 11, daytime: 'auto', season: 'spring' })`);
  await until('said.some(message => message.startsWith("scene "))');
  await sleep(700);
  const { data } = await send('Page.captureScreenshot',
    { format: 'webp', quality: 80, clip: { x: 0, y: 0, width: 960, height: 600, scale: 0.5 } }, sessionId);
  await send('Target.closeTarget', { targetId });
  return Buffer.from(data, 'base64');
}

try {
  for (const file of await readdir(web)) {
    if (!file.endsWith('.json') || !JSON.parse(await readFile(path.join(web, file), 'utf8')).name) continue;
    const view = file.slice(0, -'.json'.length);
    if (!(view in HOURS)) throw new Error(`${view}: give it an hour in HOURS`);
    const picture = await draw(view);
    await writeFile(path.join(web, `${view}-preview.webp`), picture);
    console.log(view, picture.length, 'bytes');
  }
} finally {
  await send('Browser.close').catch(() => {});
  socket.close();
  server.close();
  // Edge lets go of its profile a moment after it closes.
  await rm(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }).catch(() => {});
}
