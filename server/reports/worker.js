// Takes AlmScape's opt-in reports. The endpoint is public and takes no key, so everything in a request is untrusted:
// only the fields below get through, and the sender's address is used for the rate limit and never stored.

export const MAX_BYTES = 8192;
export const KEEP_DAYS = 90;

const matches = (pattern) => (v) => typeof v === 'string' && pattern.test(v);
const oneOf = (...list) => (v) => list.includes(v);
const whole = (min, max) => (v) => Number.isInteger(v) && v >= min && v <= max;
const number = (min, max) => (v) => typeof v === 'number' && v >= min && v <= max;
const flag = (v) => typeof v === 'boolean';
const orNull = (check) => (v) => v === null || check(v);
// Free text is printable ASCII. What looks like a path, a URL, an IP address or an e-mail in it means the app failed to
// scrub it. A bare host name cannot be told from a type name; keeping those out is the app's part.
const text = (max) => (v) =>
  typeof v === 'string' && v.length <= max && /^[\x20-\x7e]*$/.test(v) && !/:\/\/|\\|@|~\/|\/(home|Users)\/|\d{1,3}(\.\d{1,3}){3}|[0-9a-f]*(:[0-9a-f]*){2,}/i.test(v);
const name = matches(/^[A-Za-z0-9_.<>+`]{1,120}$/);

const COMMON = {
  v: oneOf(1),
  app: matches(/^\d{1,3}\.\d{1,3}\.\d{1,3}$/),
  arch: oneOf('x64', 'arm64'),
  os: whole(10000, 99999),
};

const KINDS = {
  daily: {
    lang: oneOf('en', 'cs', 'de', 'fr', 'pl', 'es'),
    firstDay: flag, firstWeek: flag, firstMonth: flag, firstEver: flag,
    gpu: text(200),
    view: matches(/^[a-z0-9-]{1,40}$/),
    quality: matches(/^[a-z]{1,16}$/),
    battery: flag,
    fpsTarget: whole(1, 500),
    fps: number(0, 500),
    cpu: number(0, 100),
    memoryMb: whole(0, 65536),
    gpuMs: orNull(number(0, 10000)),
    monitors: whole(1, 16),
    screen: oneOf('fhd', 'qhd', '4k', 'other'),
  },
  crash: {
    source: oneOf('host', 'renderer', 'webgl', 'unclean'),
    type: name,
    code: orNull(whole(-2147483648, 4294967295)),
    detail: text(200),
    frames: (v) => Array.isArray(v) && v.length <= 10 && v.every(name),
  },
};

/** The report if it is exactly what the app sends, otherwise null. */
export function check(body) {
  if (!body || typeof body !== 'object' || typeof body.kind !== 'string' || !Object.hasOwn(KINDS, body.kind)) return null;
  const fields = { ...COMMON, ...KINDS[body.kind] };
  const keys = Object.keys(body);
  if (keys.length !== Object.keys(fields).length + 1) return null;
  return Object.entries(fields).every(([key, ok]) => Object.hasOwn(body, key) && ok(body[key])) ? body : null;
}

/** Reads no more than the limit, whatever Content-Length claims. */
async function read(request) {
  if (!request.body) return '';
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) return null;
    chunks.push(chunk);
  }
  return new Blob(chunks).text();
}

const today = (now) => new Date(now).toISOString().slice(0, 10);

function insert(db, day, r) {
  const into = (table, values) =>
    db.prepare(`INSERT INTO ${table} VALUES (random(),${values.map(() => '?').join(',')})`).bind(...values);
  if (r.kind === 'crash')
    return [into('crash', [day, r.app, r.arch, r.os, r.source, r.type, r.code, r.detail, r.frames.join('\n')])];
  return [
    into('usage', [day, r.app, r.arch, r.os, r.lang, +r.firstDay, +r.firstWeek, +r.firstMonth, +r.firstEver]),
    into('perf', [day, r.app, r.arch, r.os, r.gpu, r.view, r.quality, +r.battery, r.fpsTarget, r.fps, r.cpu,
      r.memoryMb, r.gpuMs, r.monitors, r.screen]),
  ];
}

/** What the rate limit counts by: one home has a whole IPv6 /64. */
export function sender(ip) {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.split('::').map((part) => (part ? part.split(':') : []));
  const groups = tail ? [...head, ...Array(8 - head.length - tail.length).fill('0'), ...tail] : head;
  return groups.slice(0, 4).join(':');
}

async function handle(request, env) {
  if (new URL(request.url).pathname !== '/v1/report') return 404;
  if (request.method !== 'POST') return 405;
  if (env.ACCEPT !== 'on') return 503;
  // A web page cannot send this content type across origins without a preflight, which gets no leave here.
  if (request.headers.has('Origin') || request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return 415;
  const { success } = await env.LIMITER.limit({ key: sender(request.headers.get('CF-Connecting-IP') ?? '') });
  if (!success) return 429;

  const raw = await read(request);
  if (raw === null) return 413;
  let report;
  try {
    report = check(JSON.parse(raw));
  } catch {
    report = null;
  }
  if (!report) return 400;

  // Anything that is not a number of at least one closes reception.
  const cap = Number(env.DAILY_CAP ?? 1000);
  if (!(cap >= 1)) return 429;
  const day = today(Date.now());
  const room = await env.DB.prepare(
    'INSERT INTO taken VALUES (?1, 1) ON CONFLICT (day) DO UPDATE SET n = n + 1 WHERE n < ?2 RETURNING n',
  ).bind(day, cap).first();
  if (!room) return 429;
  await env.DB.batch(insert(env.DB, day, report));
  return 204;
}

/** Sums rows past their time into months, then drops them. One batch, so a failure loses and doubles nothing. */
export async function retire(db, now) {
  const limit = today(now - KEEP_DAYS * 86400000);
  const run = (sql) => db.prepare(sql).bind(limit);
  await db.batch([
    run(`INSERT INTO usage_month
      SELECT substr(day, 1, 7), app, arch, count(*), sum(first_day), sum(first_week), sum(first_month), sum(first_ever)
      FROM usage WHERE day < ?1 GROUP BY 1, 2, 3
      ON CONFLICT DO UPDATE SET reports = reports + excluded.reports, days = days + excluded.days,
        weeks = weeks + excluded.weeks, months = months + excluded.months, installs = installs + excluded.installs`),
    run(`INSERT INTO perf_month
      SELECT substr(day, 1, 7), gpu, view, quality, count(*), sum(fps), sum(cpu), coalesce(sum(gpu_ms), 0), count(gpu_ms)
      FROM perf WHERE day < ?1 GROUP BY 1, 2, 3, 4
      ON CONFLICT DO UPDATE SET reports = reports + excluded.reports, fps_sum = fps_sum + excluded.fps_sum,
        cpu_sum = cpu_sum + excluded.cpu_sum, gpu_ms_sum = gpu_ms_sum + excluded.gpu_ms_sum,
        gpu_ms_reports = gpu_ms_reports + excluded.gpu_ms_reports`),
    run(`INSERT INTO crash_month SELECT substr(day, 1, 7), app, source, type, count(*)
      FROM crash WHERE day < ?1 GROUP BY 1, 2, 3, 4
      ON CONFLICT DO UPDATE SET reports = reports + excluded.reports`),
    run('DELETE FROM usage WHERE day < ?1'),
    run('DELETE FROM perf WHERE day < ?1'),
    run('DELETE FROM crash WHERE day < ?1'),
    run('DELETE FROM taken WHERE day < ?1'),
  ]);
}

export default {
  async fetch(request, env) {
    return new Response(null, { status: await handle(request, env) });
  },
  async scheduled(event, env) {
    await retire(env.DB, event.scheduledTime);
  },
};
