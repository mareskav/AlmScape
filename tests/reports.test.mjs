import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker, { check, retire, sender, MAX_BYTES } from '../server/reports/worker.js';

// The part of D1 the Worker uses, over a real SQLite with the real schema.
function d1() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('../server/reports/schema.sql', import.meta.url), 'utf8'));
  const prepare = (query) => ({
    bind: (...values) => {
      // node:sqlite takes ?1 by name.
      const args = /\?\d/.test(query) ? [Object.fromEntries(values.map((v, i) => [`?${i + 1}`, v]))] : values;
      return {
        run: () => sql.prepare(query).run(...args),
        first: async () => sql.prepare(query).get(...args) ?? null,
      };
    },
  });
  return {
    sql,
    prepare,
    batch: async (statements) => {
      sql.exec('BEGIN');
      try {
        statements.forEach((s) => s.run());
        sql.exec('COMMIT');
      } catch (e) {
        sql.exec('ROLLBACK');
        throw e;
      }
    },
    all: (table) => {
      const query = sql.prepare(`SELECT * FROM ${table}`);
      query.setReadBigInts(true);
      return query.all().map((row) => Object.fromEntries(Object.entries(row)
        .filter(([key]) => key !== 'id').map(([key, v]) => [key, typeof v === 'bigint' ? Number(v) : v])));
    },
  };
}

const common = { v: 1, app: '3.4.2', arch: 'arm64', os: 26300 };
const daily = {
  ...common, kind: 'daily', lang: 'cs', firstDay: true, firstWeek: false, firstMonth: false, firstEver: false,
  gpu: 'ANGLE (Qualcomm, Adreno (TM) X1-45 GPU Direct3D11 vs_5_0 ps_5_0, D3D11)', view: 'eibsee', quality: 'high',
  battery: false, fpsTarget: 30, fps: 29.5, cpu: 3.2, memoryMb: 410, gpuMs: null, monitors: 1, screen: 'fhd',
};
const crash = {
  ...common, kind: 'crash', source: 'host', type: 'System.InvalidOperationException', code: -2146233079,
  detail: '', frames: ['AlmScape.WallpaperForm.Start'],
};

const env = (over = {}) => ({ ACCEPT: 'on', DAILY_CAP: '10', DB: d1(), LIMITER: { limit: async () => ({ success: true }) }, ...over });
const post = async (e, body, headers = {}, path = '/v1/report') => {
  const request = new Request(`https://reports.test${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.7', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  return (await worker.fetch(request, e)).status;
};

test('a daily report and a crash are stored apart, with the day and no address', async () => {
  const e = env();
  assert.equal(await post(e, daily), 204);
  assert.equal(await post(e, crash), 204);
  assert.equal(e.DB.all('usage').length, 1);
  assert.equal(e.DB.all('perf')[0].view, 'eibsee');
  assert.equal(e.DB.all('crash')[0].frames, 'AlmScape.WallpaperForm.Start');
  assert.match(e.DB.all('usage')[0].day, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(!JSON.stringify(['usage', 'perf', 'crash', 'taken'].map(e.DB.all)).includes('203.0.113.7'));
});

test('only exactly the known fields get through', () => {
  assert.ok(check(daily) && check(crash));
  const { gpu, ...missing } = daily;
  for (const bad of [null, [], 'x', missing, { ...daily, user: 'me' }, { ...missing, user: 'me' },
    { ...daily, kind: 'toString' }, { ...daily, kind: ['daily'] }, { ...crash, kind: ['crash'] }, { ...daily, v: 2 }, { ...daily, fps: '30' }, { ...daily, fps: 1e9 },
    { ...daily, view: "x'; DROP TABLE usage" }, { ...crash, frames: Array(11).fill('a') },
    { ...crash, frames: ['a b'] }, { ...crash, type: 'x'.repeat(121) }])
    assert.equal(check(bad), null, JSON.stringify(bad));
});

test('free text holding a path, an address or an e-mail is refused', () => {
  for (const detail of ['C:\\Users\\someone\\a.log', '/home/someone/a', 'at https://host.test/?key=1',
    'someone@host.test', 'no route to 192.168.1.10', 'at [fe80::1]:443', '~/x/a.log', 'line\nbreak', 'x'.repeat(201)])
    assert.equal(check({ ...crash, detail }), null, detail);
});

test('requests are turned away before they reach the database', async () => {
  const e = env();
  assert.equal(await post(e, daily, {}, '/'), 404);
  assert.equal(await post(e, daily, { Origin: 'https://evil.test' }), 415);
  assert.equal(await post(e, daily, { 'Content-Type': 'text/plain' }), 415);
  assert.equal(await post(e, '{'), 400);
  assert.equal(await post(e, ' '.repeat(MAX_BYTES + 1)), 413);
  assert.equal(await post(env({ ACCEPT: 'off', DB: e.DB }), daily), 503);
  assert.equal(await post(env({ LIMITER: { limit: async () => ({ success: false }) }, DB: e.DB }), daily), 429);
  assert.equal((await worker.fetch(new Request('https://reports.test/v1/report'), e)).status, 405);
  assert.deepEqual(e.DB.all('taken'), []);
});

test('the daily cap stops writes', async () => {
  const e = env({ DAILY_CAP: '2' });
  assert.deepEqual([await post(e, daily), await post(e, daily), await post(e, daily)], [204, 204, 429]);
  assert.equal(e.DB.all('usage').length, 2);
  assert.equal(e.DB.all('taken')[0].n, 2);
});

test('a cap of nothing lets nothing in', async () => {
  for (const DAILY_CAP of ['0', '', 'off']) assert.equal(await post(env({ DAILY_CAP }), daily), 429, DAILY_CAP);
});

test('usage and load rows of one report cannot be paired by their ids', async () => {
  const e = env();
  await post(e, daily);
  const ids = (table) => e.DB.sql.prepare(`SELECT CAST(id AS TEXT) AS id FROM ${table}`).get().id;
  assert.notEqual(ids('usage'), ids('perf'));
});

test('an IPv6 sender is counted by its /64', () => {
  assert.equal(sender('203.0.113.7'), '203.0.113.7');
  assert.equal(sender('2001:db8:1:2:aaaa::1'), sender('2001:db8:1:2::2'));
  assert.equal(sender('2001:db8::1'), '2001:db8:0:0');
});

test('rows older than 90 days become monthly sums, added to what is there', async () => {
  const e = env();
  await post(e, daily);
  await post(e, { ...daily, gpuMs: 8 });
  await post(e, crash);
  const later = Date.now() + 91 * 86400000;
  await retire(e.DB, later);
  assert.deepEqual(['usage', 'perf', 'crash', 'taken'].flatMap(e.DB.all), []);
  await post(e, daily);
  await retire(e.DB, later);
  const [use] = e.DB.all('usage_month');
  assert.deepEqual([use.reports, use.days, use.installs], [3, 3, 0]);
  const [perf] = e.DB.all('perf_month');
  assert.deepEqual([perf.reports, perf.gpu_ms_sum, perf.gpu_ms_reports], [3, 8, 1]);
  assert.equal(e.DB.all('crash_month')[0].reports, 1);
});

test('recent rows are kept', async () => {
  const e = env();
  await post(e, daily);
  await retire(e.DB, Date.now());
  assert.equal(e.DB.all('usage').length, 1);
});
