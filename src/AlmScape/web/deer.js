// Red deer that now and then walk into the foreground, graze and leave again. Everything about them follows from
// the clock, so it needs no memory. They are drawn from capsules, see deerFragment in shader.js.
//
// Lengths of a body are in heights of its shoulder: x forward, y up from the ground.

/** Views with meadows and woods around. Deer do not live up among the glaciers. */
export const DEER_VIEWS = ['eibsee', 'hallstatt', 'oeschinensee', 'watzmann'];
export const MOST_PARTS = 40;

const SLOT = 240;       // s, at most one visit in each
const HEIGHT = 0.080;   // shoulder of a stag, in screen heights
const SPEED = 0.5;      // shoulder heights a second
const STRIDE = 0.80;    // way of one step cycle
const STANCE = 0.65;    // share of the cycle a hoof stands

const clamp = value => Math.min(Math.max(value, 0), 1);
const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };

/** 0..1, always the same for the same numbers. */
function chance(slot, salt) {
  let n = Math.imul((slot ^ Math.imul(salt + 1, 0x9e3779b1)) | 0, 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** The joint between two bones from hip to hoof; bend says to which side it sticks out. */
function joint([ax, ay], [bx, by], upper, lower, bend) {
  const dx = bx - ax, dy = by - ay;
  const d = Math.min(Math.hypot(dx, dy), upper + lower - 1e-4);
  const along = (upper * upper - lower * lower + d * d) / (2 * d);
  const out = Math.sqrt(Math.max(upper * upper - along * along, 0)) * bend;
  const ux = dx / Math.hypot(dx, dy), uy = dy / Math.hypot(dx, dy);
  return [ax + ux * along - uy * out, ay + uy * along + ux * out];
}

/** Where a hoof is, from the hip: swung forward through the air, then standing while the body passes over it. */
function hoof(phase, walk) {
  const p = ((phase % 1) + 1) % 1;
  const reach = STRIDE * STANCE;
  if (p < STANCE) return [reach * (0.5 - p / STANCE) * walk, 0];
  const swing = (p - STANCE) / (1 - STANCE);
  return [reach * (smooth(swing) - 0.5) * walk, 0.13 * Math.sin(Math.PI * swing) * walk];
}

// The near antler of a stag standing with its head up, from where it grows out of the skull: beam, then tines.
const ANTLER = [
  [[0, 0], [-0.11, 0.12], 0.028, 0.024],
  [[-0.11, 0.12], [-0.21, 0.31], 0.024, 0.021],
  [[-0.21, 0.31], [-0.29, 0.55], 0.021, 0.017],
  [[-0.29, 0.55], [-0.24, 0.82], 0.017, 0.007],
  [[-0.02, 0.04], [0.23, 0.17], 0.017, 0.006],
  [[-0.21, 0.31], [0.04, 0.46], 0.015, 0.006],
  [[-0.29, 0.55], [-0.47, 0.73], 0.014, 0.005],
];

/**
 * The parts of one red deer: capsules [from, to, radius at each end, material, on the far side]. Materials: 0 coat,
 * 1 hoof, 2 antler. walk and graze are 0..1, phase counts step cycles, antlers is their size: 0 for a hind.
 */
export function pose({ phase = 0, walk = 0, graze = 0, antlers = 0, time = 0 }) {
  const parts = [];
  const add = (from, to, start, end, material = 0, far = 0) => parts.push({ from, to, radius: [start, end], material, far });
  const bob = 0.012 * Math.sin(phase * 4 * Math.PI) * walk;
  // Now and then an ear turns after a sound and the tail swishes.
  const flick = period => Math.max(Math.sin(time * 2 * Math.PI / period), 0) ** 40;

  // Left hind, left fore, right hind, right fore; the right ones are on the far side.
  [[-0.46, 0, false, 0], [0.34, 0.25, true, 0], [-0.39, 0.5, false, 1], [0.41, 0.75, true, 1]].forEach(([x, offset, fore, far]) => {
    const hip = [x, (fore ? 0.70 : 0.72) + bob];
    const [ahead, lifted] = hoof(phase + offset, walk);
    // At rest the hind hooves stand a little behind the hip.
    const foot = [x + ahead + (fore ? 0.02 : -0.04) * (1 - walk), 0.045 + lifted];
    const knee = joint(hip, foot, fore ? 0.34 : 0.37, fore ? 0.33 : 0.36, fore ? 1 : -1);
    add(hip, knee, fore ? 0.105 : 0.165, fore ? 0.040 : 0.046, 0, far);
    add(knee, foot, fore ? 0.036 : 0.040, 0.023, 0, far);
    add([foot[0], foot[1] - 0.013], [foot[0] + 0.03, foot[1] - 0.017], 0.036, 0.028, 1, far);
  });

  add([-0.40, 0.80 + bob], [0.24, 0.76 + bob], 0.165, 0.215);
  add([-0.52, 0.79 + bob], [-0.38, 0.76 + bob], 0.185, 0.205);
  add([0.24, 0.73 + bob], [0.38, 0.75 + bob], 0.24, 0.20);
  add([0.18, 0.90 + bob], [0.36, 0.89 + bob], 0.09, 0.10);
  const wag = flick(7.3);
  add([-0.70, 0.87 + bob], [-0.77 - 0.09 * wag, 0.74 + 0.06 * wag + bob], 0.05, 0.03);

  // The neck swings down to graze and stretches a little on the way. A stag's is heavy and maned.
  const nod = 0.025 * Math.sin(phase * 4 * Math.PI + 1) * walk + 0.015 * Math.sin(phase * 17) * graze;
  const neck = (55 - 100 * graze) * (Math.PI / 180);
  const long = 0.52 + 0.14 * graze;
  const base = [0.40, 0.84 + bob];
  const head = [base[0] + long * Math.cos(neck), base[1] + long * Math.sin(neck) + nod];
  const look = (-22 - 50 * graze) * (Math.PI / 180);
  const at = (length, turn = 0) => [head[0] + length * Math.cos(look + turn), head[1] + length * Math.sin(look + turn)];
  add(base, head, antlers ? 0.175 : 0.140, antlers ? 0.092 : 0.075);
  add(head, at(0.10), 0.104, 0.087);
  add(at(0.10), at(0.285), 0.068, 0.034);
  // Ears stand up and back from the head, the far one behind the near one.
  const ear = (turn, far) => add(at(0.0, 1.9), at(0.24, turn), 0.043, 0.014, 0, far);
  ear(2.45 + 0.5 * flick(5.1), 0);
  ear(1.85 - 0.4 * flick(8.7), 1);
  if (antlers) {
    // They tip over with the head.
    const tip = -50 * graze * (Math.PI / 180);
    const [x0, y0] = at(0.07, 1.4);
    for (const far of [0, 1]) {
      const place = ([x, y]) => [
        x0 + far * 0.10 + antlers * (x * Math.cos(tip) - y * Math.sin(tip)),
        y0 + far * 0.01 + antlers * (x * Math.sin(tip) + y * Math.cos(tip)),
      ];
      for (const [from, to, start, end] of ANTLER) add(place(from), place(to), start, end, 2, far);
    }
  }
  return { parts, muzzle: at(0.285), eye: at(0.095, 0.45), rump: [-0.66, 0.80 + bob] };
}

// The visit in seconds: walk in, graze, look about, walk on, graze, look, turn and walk out.
function path(way, on, out) {
  const legs = [];
  let t = 0, x = 0;
  const walk = (to) => { const time = Math.abs(to - x) / SPEED; legs.push({ from: t, to: t + time, x, end: to }); t += time; x = to; };
  const stand = (time, graze) => { legs.push({ from: t, to: t + time, x, end: x, graze }); t += time; };
  walk(way);
  stand(out[0], 1);
  stand(3, 0);
  stand(out[1], 1);
  stand(4, 0);
  walk(way + on);
  stand(out[2], 1);
  stand(3, 0);
  walk(-1);   // turns round on the spot and goes back the way it came
  return { legs, length: t };
}

/** Way walked, x, where it looks (1 onward, -1 back) and how much it walks and grazes, t seconds into the visit. */
function moment(legs, t) {
  let way = 0;
  for (const leg of legs) {
    const walking = leg.end !== leg.x;
    if (t >= leg.to) { way += Math.abs(leg.end - leg.x); continue; }
    const into = t - leg.from, left = leg.to - t;
    const x = leg.x + (leg.end - leg.x) * (into / (leg.to - leg.from));
    return {
      x,
      way: way + Math.abs(x - leg.x),
      facing: leg.end < leg.x ? -1 : 1,
      walk: walking ? smooth(Math.min(into, left) / 0.8) : 0,
      graze: leg.graze ? smooth(Math.min(into, left) / 1.8) : 0,
    };
  }
  return null;
}

/**
 * The deer in the picture at a moment, the farther one first: left and foot of the body's own origin and the height
 * of its shoulder, both in screen heights, which way it looks and its parts. aspect is width / height of the screen.
 * Empty at most times. forced: seconds into a visit that happens in any case, for trying out in a browser.
 */
export function deerAt(seconds, view, { sunAltitude, rain = 0, snow = 0, storm = 0, spring = 0 }, aspect = 1.6, forced = null) {
  if (!DEER_VIEWS.includes(view)) return [];
  if (forced === null && Math.max(rain, snow, storm) > 0.6) return [];
  const slot = Math.floor(seconds / SLOT);
  // Most often around sunrise and sunset, seldom in the night.
  const often = Math.abs(sunAltitude) < 9 ? 0.75 : sunAltitude > 0 ? 0.35 : 0.15;
  if (forced === null && chance(slot, 0) >= often) return [];
  const fromRight = chance(slot, 1) < 0.5;
  const wide = Math.min(aspect, 1.6);
  const pair = chance(slot, 2) < 0.55;   // a hind walks with the stag
  const animals = [];
  for (let i = pair ? 1 : 0; i >= 0; i--) {
    const size = HEIGHT * Math.min(aspect / 1.6, 1) * (i ? 0.83 : 1);
    // Ways in shoulder heights; it starts just outside the screen.
    const way = (wide * (0.20 + 0.14 * chance(slot, 3)) - i * 0.09) / size + 1.9;
    const on = (wide * (0.05 + 0.10 * chance(slot, 4))) / size;
    const out = [0, 1, 2].map(n => 6 + 9 * chance(slot, 5 + n + 3 * i));
    const { legs, length } = path(way, on, out);
    const start = chance(slot, 20) * Math.max(SLOT - length - 15, 0) + i * 5;
    const now = moment(legs, forced ?? seconds - slot * SLOT - start);
    if (!now || (forced === null && seconds - slot * SLOT < start)) continue;
    const facing = fromRight ? -now.facing : now.facing;
    const fromEdge = (now.x - 1.9) * size;
    animals.push({
      left: fromRight ? aspect - fromEdge : fromEdge,
      foot: 0.022 + 0.022 * i,
      size,
      facing,
      // Stags shed theirs late in the winter: in spring they are still growing back.
      ...pose({ phase: now.way / STRIDE, walk: now.walk, graze: now.graze, antlers: i ? 0 : 1 - 0.6 * spring, time: (forced ?? seconds) + i * 3.7 }),
    });
  }
  return animals;
}

/** The numbers for the shader: ends of the capsules and their radii, material and side. */
export function packDeer({ parts }) {
  const ends = new Float32Array(4 * MOST_PARTS);
  const looks = new Float32Array(4 * MOST_PARTS);
  parts.forEach((part, i) => {
    ends.set([...part.from, ...part.to], 4 * i);
    looks.set([...part.radius, part.material, part.far], 4 * i);
  });
  return { ends, looks, count: parts.length };
}
