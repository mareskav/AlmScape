// Red deer that now and then walk into the foreground, graze and leave again. Everything about them follows from
// the clock, so it needs no memory. They are drawn from capsules, see deerFragment in shader.js.
//
// Lengths of a body are in heights of its shoulder: x forward, y up from the ground.

/** Views with meadows and woods around. Deer do not live up among the glaciers. */
export const DEER_VIEWS = ['eibsee', 'hallstatt', 'oeschinensee', 'watzmann'];
export const MOST_PARTS = 72;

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

// The near antler of a stag standing with its head up, from where it grows out of the skull: the beam, then brow, bay
// and tray tine and the crown. Points, each with the radius there.
const ANTLER = [
  [[0, 0, 0.026], [-0.06, 0.07, 0.023], [-0.14, 0.17, 0.021], [-0.21, 0.30, 0.019], [-0.24, 0.44, 0.017], [-0.21, 0.58, 0.013], [-0.215, 0.74, 0.004]],
  [[-0.02, 0.025, 0.015], [0.10, 0.04, 0.011], [0.17, 0.12, 0.004]],
  [[-0.07, 0.09, 0.012], [0.03, 0.13, 0.009], [0.09, 0.21, 0.004]],
  [[-0.22, 0.33, 0.013], [-0.11, 0.37, 0.010], [-0.05, 0.46, 0.004]],
  [[-0.23, 0.51, 0.012], [-0.33, 0.66, 0.004]],
  [[-0.21, 0.58, 0.011], [-0.12, 0.69, 0.004]],
];

/**
 * The parts of one red deer: capsules [from, to, radius at each end, material, nearness]. Materials: 0 coat, 1 hoof,
 * 2 antler, 3 mane, 4 the dark lower leg. Nearness is how far towards the viewer it is, negative on the far side.
 * walk and graze are 0..1, phase counts step cycles, antlers is their size: 0 for a hind.
 */
export function pose({ phase = 0, walk = 0, graze = 0, antlers = 0, time = 0 }) {
  const parts = [];
  const add = (from, to, start, end, material = 0, near = 0) => parts.push({ from, to, radius: [start, end], material, near });
  const between = ([ax, ay], [bx, by], t) => [ax + (bx - ax) * t, ay + (by - ay) * t];
  const bob = 0.010 * Math.sin(phase * 4 * Math.PI) * walk;
  // Now and then an ear turns after a sound and the tail swishes.
  const flick = period => Math.max(Math.sin(time * 2 * Math.PI / period), 0) ** 40;

  // Left hind, left fore, right hind, right fore; the right ones are on the far side.
  [[-0.47, 0, false, 0.10], [0.35, 0.25, true, 0.10], [-0.41, 0.5, false, -0.12], [0.41, 0.75, true, -0.12]].forEach(([x, offset, fore, near]) => {
    const [ahead, lifted] = hoof(phase + offset, walk);
    if (fore) {
      const elbow = [x, 0.655 + bob];
      const fetlock = [x + ahead + 0.01, 0.095 + lifted];
      const knee = joint(elbow, fetlock, 0.345, 0.225, 1);
      add([x - 0.07, 0.84 + bob], [x + 0.03, 0.62 + bob], 0.10, 0.095, 0, near);   // shoulder
      add(elbow, knee, 0.076, 0.031, 0, near);
      add(knee, fetlock, 0.029, 0.020, 4, near);
      foot(fetlock, near);
    } else {
      // At rest the hind hooves stand a little behind the hip.
      const hip = [x, 0.77 + bob];
      const fetlock = [x + ahead - 0.07, 0.095 + lifted];
      const lean = -0.05 - 0.25 * ahead - 0.5 * lifted;
      const hock = [fetlock[0] + lean, fetlock[1] + Math.sqrt(0.27 ** 2 - lean ** 2)];
      const stifle = joint(hip, hock, 0.215, 0.235, 1);
      add(hip, stifle, 0.150, 0.080, 0, near);
      add([x - 0.08, 0.74 + bob], between(stifle, hock, 0.55), 0.110, 0.042, 0, near);
      add(stifle, hock, 0.074, 0.032, 0, near);
      add(hock, fetlock, 0.029, 0.021, 4, near);
      foot(fetlock, near);
    }
  });
  function foot([x, y], near) {
    add([x, y], [x + 0.035, y - 0.045], 0.025, 0.021, 4, near);
    add([x + 0.035, y - 0.055], [x + 0.055, y - 0.070], 0.026, 0.022, 1, near);
  }

  // A deep chest, a belly drawn up behind it, and a rounded rump.
  add([0.25, 0.725 + bob], [-0.06, 0.765 + bob], 0.262, 0.205);
  add([-0.06, 0.765 + bob], [-0.38, 0.790 + bob], 0.205, 0.180);
  add([-0.38, 0.790 + bob], [-0.53, 0.775 + bob], 0.180, 0.155);
  add([0.08, 0.905 + bob], [0.34, 0.900 + bob], 0.070, 0.095);
  add([0.36, 0.70 + bob], [0.43, 0.76 + bob], 0.200, 0.165);
  const wag = flick(7.3);
  add([-0.66, 0.86 + bob], [-0.71 - 0.09 * wag, 0.74 + 0.06 * wag + bob], 0.034, 0.022);

  // The neck swings down to graze and stretches a little on the way. A stag's is heavy and maned.
  const nod = 0.025 * Math.sin(phase * 4 * Math.PI + 1) * walk + 0.015 * Math.sin(phase * 17) * graze;
  const neck = (56 - 8 * walk - 102 * graze) * (Math.PI / 180);
  const long = 0.53 + 0.15 * graze;
  const base = [0.38, 0.82 + bob];
  const head = [base[0] + long * Math.cos(neck), base[1] + long * Math.sin(neck) + nod];
  const look = (-24 - 44 * graze) * (Math.PI / 180);
  const at = (length, turn = 0) => [head[0] + length * Math.cos(look + turn), head[1] + length * Math.sin(look + turn)];
  // It is bent: hollow above the withers, and below while grazing.
  const sag = 0.045 * (1 - 2 * graze);
  const middle = between(base, head, 0.5);
  middle[0] += sag * Math.sin(neck);
  middle[1] -= sag * Math.cos(neck);
  const thick = antlers ? 1.10 : 0.80;
  add(base, middle, 0.185 * thick, 0.125 * thick, antlers ? 3 : 0);
  add(middle, head, 0.125 * thick, 0.082 * thick, antlers ? 3 : 0);
  if (antlers) add([0.47, 0.70 + bob], between(middle, head, 0.55), 0.150, 0.088, 3);
  // Skull, cheek and muzzle.
  add(at(0.0), at(0.10), 0.080, 0.070);
  add(at(0.035, -1.1), at(0.17, -0.18), 0.062, 0.040);
  add(at(0.10), at(0.290), 0.064, 0.037);
  // Ears stand up and back from the head, the far one behind the near one.
  const ear = (turn, near) => {
    add(at(0.055, 1.9), at(0.14, turn), 0.020, 0.032, 0, near);
    add(at(0.14, turn), at(0.235, turn + 0.08), 0.032, 0.007, 0, near);
  };
  ear(2.50 + 0.4 * flick(5.1), 0.09);
  ear(1.95 - 0.4 * flick(8.7), -0.09);
  if (antlers) {
    // They tip over with the head.
    const tip = -44 * graze * (Math.PI / 180);
    const [x0, y0] = at(0.075, 1.35);
    for (const far of [1, 0]) {
      const size = antlers * (1 - 0.05 * far);
      // Seen a little from the front, the far one leans the other way.
      const place = ([x, y]) => [
        x0 + far * (0.035 + 0.12 * y) + size * (x * Math.cos(tip) - y * Math.sin(tip)),
        y0 + size * (x * Math.sin(tip) + y * Math.cos(tip)),
      ];
      for (const line of ANTLER) {
        line.slice(1).forEach((to, i) => add(place(line[i]), place(to), line[i][2], to[2], 2, far ? -0.1 : 0.1));
      }
    }
  }
  return { parts, muzzle: at(0.30), eye: at(0.095, 0.42), rump: [-0.66, 0.79 + bob] };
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

/** The numbers for the shader: ends of the capsules and their radii, material and nearness. */
export function packDeer({ parts }) {
  const ends = new Float32Array(4 * MOST_PARTS);
  const looks = new Float32Array(4 * MOST_PARTS);
  parts.forEach((part, i) => {
    ends.set([...part.from, ...part.to], 4 * i);
    looks.set([...part.radius, part.material, part.near], 4 * i);
  });
  return { ends, looks, count: parts.length };
}
