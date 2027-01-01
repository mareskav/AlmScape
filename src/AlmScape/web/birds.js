// The birds of each view: which ones live there, when they are about and how they fly. As with the deer everything
// follows from the clock. A bird is posed in space and handed to birdFragment in shader.js as flat pieces and capsules.
//
// Lengths of a body are in half wingspans: x forward, y to its left, z up.

const SLOT = 120;    // s, one visit in each
const CHANNELS = 2;  // visits at a time, half a slot apart
const OFTEN = [0.6, 0.2];  // share of the slots with a visit, in either channel; the rest are pauses, or the sky is never still
export const MOST_PIECES = 32;
// They keep their distance: smaller than their size says, and so also slower across the screen and paler in the haze.
const SIZE_FAR = 0.6, SPEED_FAR = 0.7;
// Every other visit is farther off still, unless that would leave a small bird a speck.
const FARTHER = 0.65, SMALLEST = 0.022;

const WHITE = [0.74, 0.74, 0.72], BLACK = [0.022, 0.021, 0.022], DARK = [0.060, 0.045, 0.034], BROWN = [0.130, 0.090, 0.058];
const RUSTY = [0.250, 0.110, 0.045], BUFF = [0.420, 0.310, 0.190], GREY = [0.300, 0.320, 0.340], SLATE = [0.130, 0.145, 0.160];
const YELLOW = [0.700, 0.420, 0.050], RED = [0.550, 0.070, 0.030], HORN = [0.180, 0.160, 0.140];

const SUMMER = { spring: 1, summer: 1 }, WINTER = { autumn: 1, winter: 1 };

/**
 * span: metres. size: wingspan on the screen, in its heights. style: soar in circles, wander about, or cross in a
 * straight line. beat: strokes a second, glide: share of the time without any, vee: how high the wings are held then.
 * wing: chord at the body, wrist and tip, how far the wrist lies forward and the tip back; fingers: spread feathers.
 * body: length and thickness, neck, bill, tail: length, width at its end and depth of the fork (negative: a wedge).
 * band: heights in which it flies, 0 at the horizon and 1 at the top of the screen; low: over the water or the ground.
 * away: metres, for birds that keep off the shore.
 * upper and under are the wings; tip, flight (the rear half of the wing) and belly only where they differ.
 */
export const SPECIES = {
  goldenEagle: { span: 2.1, size: 0.085, style: 'soar', beat: 2.2, glide: 0.85, vee: 0.16, wing: [0.36, 0.38, 0.26, 0.10, 0.02], fingers: 5, body: [0.50, 0.085], neck: 0.10, bill: 0.05, tail: [0.34, 0.15, 0], upper: DARK, under: DARK, body_: DARK, head: [0.24, 0.15, 0.07], beak: YELLOW },
  beardedVulture: { span: 2.7, size: 0.095, style: 'soar', beat: 1.8, glide: 0.92, vee: 0, wing: [0.25, 0.27, 0.10, 0.12, 0.14], fingers: 3, body: [0.46, 0.070], neck: 0.10, bill: 0.05, tail: [0.42, 0.10, -0.16], upper: SLATE, under: SLATE, body_: [0.50, 0.30, 0.13], head: [0.60, 0.45, 0.27], beak: BLACK },
  griffon: { span: 2.6, size: 0.090, style: 'soar', flock: [1, 3], beat: 1.7, glide: 0.95, vee: 0.14, wing: [0.34, 0.37, 0.28, 0.08, 0.00], fingers: 6, body: [0.44, 0.085], neck: 0.05, bill: 0.04, tail: [0.17, 0.10, 0], upper: BUFF, under: BUFF, flight: DARK, tip: DARK, body_: BUFF, head: WHITE, beak: HORN },
  seaEagle: { span: 2.0, size: 0.085, style: 'soar', beat: 2.2, glide: 0.8, vee: 0.26, wing: [0.38, 0.36, 0.20, 0.10, 0.06], fingers: 4, body: [0.48, 0.080], neck: 0.10, bill: 0.05, tail: [0.22, 0.13, -0.10], upper: SLATE, under: WHITE, flight: SLATE, tip: SLATE, body_: WHITE, head: WHITE, beak: HORN },
  buzzard: { span: 1.25, size: 0.060, style: 'soar', flock: [1, 2], beat: 3.0, glide: 0.8, vee: 0.15, wing: [0.40, 0.39, 0.26, 0.08, 0.02], fingers: 4, body: [0.46, 0.095], neck: 0.05, bill: 0.03, tail: [0.33, 0.20, 0], upper: BROWN, under: [0.36, 0.28, 0.20], flight: BROWN, tip: DARK, body_: BROWN, head: BROWN, beak: YELLOW },
  redKite: { span: 1.7, size: 0.075, style: 'soar', beat: 2.4, glide: 0.8, vee: 0.06, wing: [0.28, 0.32, 0.17, 0.14, 0.12], fingers: 4, body: [0.44, 0.065], neck: 0.06, bill: 0.04, tail: [0.48, 0.17, 0.20], upper: [0.20, 0.10, 0.05], under: [0.24, 0.12, 0.06], tip: BLACK, body_: RUSTY, head: [0.45, 0.42, 0.38], beak: YELLOW, tail_: [0.38, 0.17, 0.07] },
  blackKite: { span: 1.5, size: 0.068, style: 'soar', flock: [1, 2], beat: 2.6, glide: 0.75, vee: 0.0, wing: [0.31, 0.34, 0.20, 0.13, 0.10], fingers: 5, body: [0.46, 0.070], neck: 0.06, bill: 0.04, tail: [0.38, 0.17, 0.08], upper: DARK, under: BROWN, tip: BLACK, body_: BROWN, head: [0.20, 0.17, 0.14], beak: HORN },
  osprey: { span: 1.6, size: 0.070, style: 'soar', beat: 2.8, glide: 0.6, vee: 0.02, bow: 0.25, wing: [0.24, 0.29, 0.17, 0.16, 0.12], fingers: 4, body: [0.44, 0.065], neck: 0.08, bill: 0.03, tail: [0.27, 0.12, 0], upper: DARK, under: WHITE, flight: BROWN, tip: DARK, body_: DARK, belly: WHITE, head: WHITE, beak: BLACK, low: 0.25 },
  harrier: { span: 1.25, size: 0.056, style: 'wander', beat: 2.6, glide: 0.65, vee: 0.30, wing: [0.30, 0.31, 0.18, 0.08, 0.05], fingers: 4, body: [0.44, 0.065], neck: 0.05, bill: 0.03, tail: [0.44, 0.11, 0], upper: BROWN, under: [0.27, 0.20, 0.14], tip: DARK, body_: BROWN, head: BUFF, beak: HORN, low: 0.12 },
  kestrel: { span: 0.75, size: 0.040, style: 'wander', beat: 5.0, glide: 0.35, vee: 0.0, wing: [0.28, 0.27, 0.06, 0.12, 0.14], body: [0.48, 0.080], neck: 0.04, bill: 0.03, tail: [0.48, 0.11, 0], upper: RUSTY, under: BUFF, tip: DARK, body_: RUSTY, belly: BUFF, head: GREY, beak: HORN, tail_: GREY },
  frigatebird: { span: 2.2, size: 0.095, style: 'soar', flock: [1, 2], beat: 1.6, glide: 0.93, vee: -0.04, bow: 0.22, wing: [0.20, 0.20, 0.03, 0.20, 0.30], body: [0.40, 0.050], neck: 0.08, bill: 0.11, tail: [0.48, 0.09, 0.30], upper: BLACK, under: BLACK, body_: BLACK, belly: [0.40, 0.03, 0.02], head: BLACK, beak: HORN },
  tropicbird: { span: 0.92, size: 0.050, style: 'wander', flock: [1, 2], beat: 4.0, glide: 0.25, vee: 0.05, wing: [0.25, 0.22, 0.04, 0.10, 0.16], body: [0.50, 0.080], neck: 0.06, bill: 0.10, tail: [0.18, 0.05, -0.05], streamers: 0.95, upper: WHITE, under: WHITE, tip: BLACK, body_: WHITE, head: WHITE, beak: YELLOW },
  whiteTern: { span: 0.75, size: 0.040, style: 'wander', flock: [1, 2], beat: 3.6, glide: 0.1, vee: 0.05, wing: [0.28, 0.23, 0.04, 0.10, 0.16], body: [0.46, 0.075], neck: 0.05, bill: 0.10, tail: [0.24, 0.11, 0.09], upper: WHITE, under: WHITE, body_: WHITE, head: WHITE, beak: BLACK },
  arcticTern: { span: 0.80, size: 0.040, style: 'wander', flock: [2, 4], beat: 3.4, glide: 0.1, vee: 0.05, wing: [0.23, 0.20, 0.03, 0.12, 0.20], body: [0.46, 0.065], neck: 0.05, bill: 0.09, tail: [0.42, 0.11, 0.30], upper: [0.50, 0.53, 0.56], under: WHITE, body_: WHITE, head: WHITE, cap: BLACK, beak: RED, low: 0.3 },
  gull: { span: 1.4, size: 0.062, style: 'wander', flock: [1, 3], beat: 2.6, glide: 0.55, vee: 0.05, bow: 0.18, wing: [0.25, 0.24, 0.06, 0.13, 0.13], body: [0.48, 0.080], neck: 0.07, bill: 0.07, tail: [0.22, 0.12, 0], upper: [0.36, 0.39, 0.42], under: WHITE, tip: BLACK, body_: WHITE, head: WHITE, beak: YELLOW, hardy: true },
  blackHeadedGull: { span: 1.05, size: 0.050, style: 'wander', flock: [3, 6], beat: 3.0, glide: 0.4, vee: 0.05, bow: 0.15, wing: [0.24, 0.22, 0.05, 0.12, 0.15], body: [0.44, 0.070], neck: 0.06, bill: 0.07, tail: [0.22, 0.12, 0], upper: [0.44, 0.47, 0.50], under: [0.55, 0.56, 0.57], tip: WHITE, body_: WHITE, head: [0.075, 0.045, 0.030], beak: RED, hardy: true },
  oystercatcher: { span: 0.83, size: 0.042, style: 'cross', flock: [2, 5], beat: 4.5, glide: 0, wing: [0.28, 0.24, 0.06, 0.10, 0.12], body: [0.50, 0.095], neck: 0.07, bill: 0.21, tail: [0.18, 0.10, 0], upper: BLACK, under: WHITE, flight: WHITE, tip: BLACK, body_: BLACK, belly: WHITE, head: BLACK, beak: [0.75, 0.16, 0.02], speed: 0.13, low: 0.10, hardy: true },
  cormorant: { span: 1.3, size: 0.062, style: 'cross', flock: [2, 6], line: true, beat: 3.6, glide: 0.08, wing: [0.30, 0.28, 0.14, 0.08, 0.06], body: [0.62, 0.090], neck: 0.36, bill: 0.09, tail: [0.28, 0.08, -0.05], upper: BLACK, under: DARK, body_: BLACK, head: BLACK, beak: YELLOW, speed: 0.10, low: 0.05, away: 300, hardy: true },
  eider: { span: 1.0, size: 0.050, style: 'cross', flock: [4, 8], line: true, beat: 4.8, glide: 0, wing: [0.27, 0.22, 0.06, 0.08, 0.10], body: [0.68, 0.150], neck: 0.18, bill: 0.10, tail: [0.13, 0.08, 0], upper: WHITE, under: WHITE, flight: BLACK, tip: BLACK, body_: WHITE, belly: BLACK, head: WHITE, cap: BLACK, beak: HORN, speed: 0.12, low: 0.03, away: 300, hardy: true },
  mallard: { span: 0.90, size: 0.046, style: 'cross', flock: [2, 3], beat: 5.0, glide: 0, wing: [0.28, 0.23, 0.05, 0.08, 0.12], body: [0.66, 0.130], neck: 0.24, bill: 0.11, tail: [0.18, 0.08, 0], upper: [0.20, 0.17, 0.14], under: [0.50, 0.49, 0.46], body_: [0.32, 0.30, 0.27], belly: [0.42, 0.40, 0.36], head: [0.020, 0.090, 0.050], beak: YELLOW, speed: 0.12, low: 0.22, hardy: true },
  mandarin: { span: 0.72, size: 0.050, style: 'cross', flock: [2, 4], beat: 5.0, glide: 0, wing: [0.30, 0.24, 0.05, 0.08, 0.12], body: [0.66, 0.140], neck: 0.16, bill: 0.08, tail: [0.22, 0.09, 0], upper: DARK, under: BROWN, body_: [0.34, 0.15, 0.05], belly: WHITE, head: [0.50, 0.26, 0.09], cap: [0.10, 0.14, 0.08], beak: RED, speed: 0.16, low: 0.10, hardy: true },
  muteSwan: { span: 2.2, size: 0.095, style: 'cross', flock: [2, 3], line: true, beat: 2.4, glide: 0, wing: [0.29, 0.28, 0.13, 0.08, 0.06], fingers: 3, body: [0.62, 0.120], neck: 0.62, bill: 0.10, tail: [0.18, 0.09, -0.05], upper: WHITE, under: WHITE, body_: WHITE, head: WHITE, beak: [0.60, 0.20, 0.04], speed: 0.09, low: 0.10, hardy: true },
  goose: { span: 1.4, size: 0.056, style: 'cross', flock: [7, 11], vee_: true, beat: 3.4, glide: 0, wing: [0.28, 0.25, 0.09, 0.08, 0.08], body: [0.56, 0.115], neck: 0.32, bill: 0.07, tail: [0.18, 0.09, 0], upper: SLATE, under: GREY, tip: BLACK, body_: GREY, belly: WHITE, head: WHITE, neck_: BLACK, beak: BLACK, speed: 0.08, hardy: true },
  heron: { span: 1.85, size: 0.082, style: 'cross', beat: 1.9, glide: 0.1, bow: 0.35, wing: [0.32, 0.36, 0.22, 0.06, 0.02], fingers: 4, body: [0.44, 0.075], neck: 0.16, bill: 0.17, tail: [0.13, 0.08, 0], legs: 0.42, upper: GREY, under: GREY, flight: SLATE, tip: SLATE, body_: GREY, head: WHITE, beak: YELLOW, feet: [0.25, 0.18, 0.08], speed: 0.06, low: 0.35, hardy: true },
  stork: { span: 2.1, size: 0.090, style: 'soar', flock: [1, 2], beat: 2.0, glide: 0.85, vee: 0.04, wing: [0.30, 0.31, 0.22, 0.06, 0.02], fingers: 6, body: [0.44, 0.080], neck: 0.34, bill: 0.19, tail: [0.16, 0.09, 0], legs: 0.40, upper: WHITE, under: WHITE, flight: BLACK, tip: BLACK, body_: WHITE, head: WHITE, beak: RED, feet: RED },
  swift: { span: 0.45, size: 0.034, style: 'wander', flock: [5, 9], fast: 2.0, beat: 6.0, glide: 0.4, vee: -0.05, wing: [0.17, 0.17, 0.02, 0.04, 0.34], body: [0.42, 0.070], neck: 0.02, bill: 0.01, tail: [0.22, 0.05, 0.09], upper: DARK, under: DARK, body_: DARK, head: DARK, beak: BLACK },
  swallow: { span: 0.33, size: 0.034, style: 'wander', flock: [3, 7], fast: 1.7, beat: 5.5, glide: 0.35, vee: 0.0, wing: [0.28, 0.22, 0.03, 0.08, 0.24], body: [0.52, 0.090], neck: 0.03, bill: 0.02, tail: [0.60, 0.13, 0.42], upper: [0.025, 0.035, 0.080], under: [0.50, 0.44, 0.36], flight: SLATE, tip: SLATE, body_: [0.025, 0.035, 0.080], belly: [0.68, 0.60, 0.50], neck_: [0.30, 0.07, 0.03], head: [0.025, 0.035, 0.080], beak: BLACK, low: 0.35 },
  raven: { span: 1.25, size: 0.060, style: 'wander', flock: [1, 2], beat: 2.8, glide: 0.5, vee: 0.04, wing: [0.33, 0.33, 0.18, 0.12, 0.08], fingers: 5, body: [0.50, 0.085], neck: 0.13, bill: 0.10, tail: [0.38, 0.15, -0.13], upper: BLACK, under: BLACK, body_: BLACK, head: BLACK, beak: BLACK, hardy: true },
  crow: { span: 1.05, size: 0.052, style: 'cross', flock: [1, 3], beat: 3.2, glide: 0.1, wing: [0.36, 0.34, 0.20, 0.09, 0.04], fingers: 5, body: [0.52, 0.090], neck: 0.10, bill: 0.12, tail: [0.32, 0.14, 0], upper: BLACK, under: BLACK, body_: BLACK, head: BLACK, beak: BLACK, speed: 0.07, hardy: true },
  jackdaw: { span: 0.70, size: 0.036, style: 'wander', flock: [6, 10], beat: 4.6, glide: 0.2, vee: 0.05, wing: [0.34, 0.31, 0.15, 0.09, 0.08], fingers: 4, body: [0.52, 0.100], neck: 0.07, bill: 0.05, tail: [0.33, 0.13, 0], upper: BLACK, under: SLATE, body_: BLACK, head: GREY, cap: BLACK, beak: BLACK, hardy: true },
  chough: { span: 0.80, size: 0.040, style: 'wander', flock: [4, 9], beat: 3.4, glide: 0.65, vee: 0.05, wing: [0.33, 0.33, 0.19, 0.09, 0.05], fingers: 5, body: [0.50, 0.085], neck: 0.07, bill: 0.08, tail: [0.42, 0.13, 0], upper: BLACK, under: BLACK, body_: BLACK, head: BLACK, beak: YELLOW, hardy: true },
  dipper: { span: 0.28, size: 0.040, style: 'cross', beat: 7.0, glide: 0, wing: [0.40, 0.33, 0.12, 0.05, 0.06], body: [0.80, 0.190], neck: 0.04, bill: 0.10, tail: [0.26, 0.12, 0], upper: DARK, under: DARK, body_: DARK, belly: [0.10, 0.05, 0.03], head: DARK, beak: BLACK, speed: 0.22, every: 24, low: 0.05, hardy: true },
  wagtail: { span: 0.26, size: 0.040, style: 'cross', bounds: 0.022, beat: 6.0, glide: 0.4, wing: [0.33, 0.28, 0.08, 0.06, 0.08], body: [0.62, 0.120], neck: 0.05, bill: 0.07, tail: [0.80, 0.07, 0], upper: SLATE, under: GREY, tip: DARK, body_: SLATE, belly: [0.62, 0.52, 0.05], head: SLATE, beak: BLACK, speed: 0.16, every: 30, low: 0.10 },
  kingfisher: { span: 0.25, size: 0.040, style: 'cross', beat: 7.0, glide: 0, wing: [0.40, 0.32, 0.10, 0.05, 0.08], body: [0.74, 0.170], neck: 0.05, bill: 0.32, tail: [0.18, 0.10, 0], upper: [0.025, 0.150, 0.230], under: [0.45, 0.17, 0.04], body_: [0.04, 0.24, 0.36], belly: [0.52, 0.19, 0.04], head: [0.02, 0.22, 0.36], beak: BLACK, speed: 0.30, every: 30, low: 0.04 },
  barnOwl: { span: 0.90, size: 0.062, style: 'wander', beat: 2.4, glide: 0.35, vee: 0.14, wing: [0.36, 0.37, 0.24, 0.07, 0.03], body: [0.44, 0.110], neck: 0.02, headed: 1.25, bill: 0, tail: [0.20, 0.13, 0], upper: [0.50, 0.35, 0.17], under: WHITE, body_: [0.50, 0.35, 0.17], belly: WHITE, head: WHITE, beak: HORN, night: true, low: 0.15 },
  tawnyOwl: { span: 1.0, size: 0.066, style: 'cross', beat: 2.2, glide: 0.45, vee: 0.05, wing: [0.40, 0.42, 0.30, 0.06, 0.00], fingers: 4, body: [0.46, 0.130], neck: 0.02, headed: 1.25, bill: 0, tail: [0.24, 0.16, 0], upper: BROWN, under: [0.32, 0.25, 0.18], body_: BROWN, belly: BUFF, head: [0.26, 0.19, 0.13], beak: HORN, night: true, speed: 0.06, low: 0.25 },
  uralOwl: { span: 1.2, size: 0.072, style: 'cross', beat: 2.0, glide: 0.45, vee: 0.05, wing: [0.38, 0.40, 0.28, 0.06, 0.00], fingers: 5, body: [0.48, 0.120], neck: 0.02, headed: 1.25, bill: 0, tail: [0.40, 0.16, 0], upper: [0.26, 0.23, 0.20], under: [0.44, 0.41, 0.36], body_: [0.26, 0.23, 0.20], belly: [0.44, 0.41, 0.36], head: [0.40, 0.37, 0.33], beak: YELLOW, night: true, speed: 0.06, low: 0.25 },
};

const ALPINE = { chough: true, goldenEagle: true, beardedVulture: true, raven: true };

/** Who lives where and in which seasons; true is all year. A new view needs a line here, tests/birds.test.mjs asks for it. */
export const HOMES = {
  ansesource: { tropicbird: true, whiteTern: true, frigatebird: true },
  bled: { muteSwan: true, mallard: true, heron: true, swallow: SUMMER, buzzard: true, tawnyOwl: true },
  consuegra: { griffon: true, blackKite: SUMMER, redKite: WINTER, stork: { winter: 1, ...SUMMER }, swift: SUMMER, kestrel: true, barnOwl: true },
  eibsee: { goldenEagle: true, chough: true, mallard: true, buzzard: true, raven: true, tawnyOwl: true },
  fuji: { blackKite: true, crow: true, swallow: SUMMER, uralOwl: true },
  hallstatt: { muteSwan: true, mallard: true, buzzard: true, goldenEagle: true, raven: true, tawnyOwl: true },
  jungfrau: ALPINE,
  kelingking: { tropicbird: true, frigatebird: true, seaEagle: true },
  kinderdijk: { heron: true, mallard: true, goose: WINTER, stork: SUMMER, harrier: { autumn: 1, ...SUMMER }, swallow: SUMMER, barnOwl: true },
  matterhorn: ALPINE,
  milesovka: { raven: true, buzzard: true, redKite: { autumn: 1, ...SUMMER }, swift: { summer: 1 }, kestrel: true, tawnyOwl: true },
  montblanc: ALPINE,
  oeschinensee: { chough: true, goldenEagle: true, beardedVulture: true },
  oirase: { dipper: true, wagtail: { autumn: 1, ...SUMMER }, kingfisher: { autumn: 1, ...SUMMER }, mandarin: { autumn: 1, ...SUMMER }, uralOwl: true },
  plitvice: { dipper: true, mallard: true, wagtail: true, kingfisher: { autumn: 1, ...SUMMER }, heron: true, uralOwl: true },
  portlandhead: { gull: true, cormorant: { autumn: 1, ...SUMMER }, osprey: SUMMER, eider: WINTER },
  spis: { stork: SUMMER, buzzard: true, jackdaw: true, kestrel: true, swift: { summer: 1 }, barnOwl: true },
  strbskepleso: { goldenEagle: true, mallard: { autumn: 1, ...SUMMER }, raven: true, tawnyOwl: true },
  vratno: { stork: SUMMER, buzzard: true, swallow: SUMMER, kestrel: true, goose: WINTER, barnOwl: true },
  watzmann: { goldenEagle: true, buzzard: true, chough: true, raven: true, swallow: { summer: 1 }, tawnyOwl: true },
  westerheversand: { gull: true, blackHeadedGull: true, oystercatcher: true, arcticTern: SUMMER, goose: { spring: 1, ...WINTER } },
};
// Under trees and between waterfalls there is no sky to fly in: heights on the screen, from and to, how far off, m,
// and how much larger than elsewhere, or a small bird is lost against the dark banks.
const BANDS = { oirase: [0.27, 0.45, 6, 1.6], plitvice: [0.30, 0.66, 30, 1.4] };

const clamp = (value, from = 0, to = 1) => Math.min(Math.max(value, from), to);
const smooth = (from, to, value) => { const t = clamp((value - from) / (to - from)); return t * t * (3 - 2 * t); };

// Strokes a second as drawn: at 24 frames a second a small bird's real five to seven would jerk, not flap.
const seenBeat = beat => Math.min(beat, 3 + 0.3 * (beat - 3));

/** 0..1, always the same for the same numbers. */
function chance(slot, salt) {
  let n = Math.imul((slot ^ Math.imul(salt + 1, 0x9e3779b1)) | 0, 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** The names of the birds of a view in a season, by day or by night. */
export function birdsOf(view, { spring = 0, autumn = 0, winter = 0 }, night = false) {
  const shares = { spring, autumn, winter, summer: 1 - spring - autumn - winter };
  return Object.entries(HOMES[view] ?? {}).filter(([name, when]) => Boolean(SPECIES[name].night) === night
    && (when === true || Object.keys(when).reduce((sum, season) => sum + shares[season], 0) > 0.5)).map(([name]) => name);
}

/** How many of them the light and the weather let fly, 0..1. wind: km/h. */
export function flying({ night, hardy, style, span }, { sunAltitude, rain = 0, snow = 0, storm = 0, fog = 0, wind = 0, cloud = 0 }) {
  const light = night ? 1 - smooth(-9, -4, sunAltitude) : smooth(-5, 0, sunAltitude);
  const wet = Math.max(rain, snow);
  const dry = hardy ? (1 - smooth(0.45, 0.7, wet)) * (1 - smooth(0.2, 0.4, storm)) : 1 - smooth(0.02, 0.2, Math.max(wet, storm));
  // The smaller, the sooner a wind keeps them down: a swallow at some 40 km/h, a gull only in a gale.
  const most = 30 + 20 * Math.min(span, 1.5) + (hardy ? 15 : 0);
  // What soars waits for the sun to warm the ground, or for a wind that slopes turn upwards.
  const lift = style === 'soar' ? Math.max(smooth(2, 16, sunAltitude) * (1 - 0.8 * smooth(0.6, 0.95, cloud)), 0.7 * smooth(12, 28, wind)) : 1;
  return light * dry * (1 - smooth(most, most + 22, wind)) * (0.1 + 0.9 * lift) * (1 - 0.95 * smooth(0.1, 0.7, fog));
}

// The crosswind each pass or visit set out in. It multiplies the whole way flown and picks the side a bird comes
// from: read live, a change of the wind would throw birds back or across the picture.
const setOut = new Map();
function heldWind(key, across) {
  if (!setOut.has(key)) {
    setOut.set(key, across);
    if (setOut.size > 64) setOut.delete(setOut.keys().next().value);
  }
  return setOut.get(key);
}

/**
 * Where the i-th bird of a visit is after t seconds, in screen heights: x from the left, y from the bottom and z away.
 * Null between two passes of birds that cross. across: the wind to the right, km/h.
 */
function placeAt(bird, slot, i, t, aspect, [bottom, top], across) {
  const pick = salt => chance(slot, salt);
  const own = salt => chance(slot * 31 + i, salt);
  const base = bottom + (top - bottom) * (0.2 + 0.6 * pick(1));
  if (bird.style === 'cross') {
    // To and fro, a while apart.
    const every = bird.every, pass = Math.floor(t / every);
    // One more pass that the visit would cut off halfway does not set out at all.
    if (pass && (pass + 0.95) * every > SLOT) return null;
    const way = ((pass + (pick(2) < 0.5 ? 0 : 1)) % 2) * 2 - 1;
    const gap = bird.size * (bird.flock ? 1.05 : 0);
    // Side by side they would hide one another: on the screen the lines slope.
    const wing = i % 2 ? 1 : -1, row = Math.ceil(i / 2);
    const [back, up] = bird.vee_ ? [row * gap * 0.85, row * wing * gap * 0.38]
      : bird.line ? [i * gap * 1.25, 0.12 * gap * Math.sin(i * 2.1 + 0.6 * t)]
        // Loose company: strung out behind the first, each gaining, falling back, rising and sinking in its own time.
        : i ? [gap * (1.9 * i + 0.7 * own(3) + 0.35 * Math.sin((0.25 + 0.2 * own(22)) * t + 6 * own(23))),
          gap * (wing * row * (0.2 + 0.7 * own(4)) + 0.4 * Math.sin((0.4 + 0.3 * own(5)) * t + 6 * own(21)))] : [0, 0];
    // Nobody flies along a ruler: each pass has its own slow curves, and even in formation each bird gives a little.
    const tall = top - bottom, bend = salt => 6.3 * chance(slot * 17 + pass, salt);
    const stray = 0.22 * bird.size * Math.sin((0.5 + 0.4 * own(27)) * t + 6.3 * own(28));
    // With the wind they get on, against it they labour.
    const along = bird.speed * clamp(1 + way * across / 90, 0.75, 1.4) * (t - pass * every) - back - 1.2 * bird.size + 0.02 * Math.sin(0.3 * t + bend(29));
    if (along > aspect + 1.2 * bird.size) return null;
    const rise = tall * (0.12 * Math.sin(0.23 * t + bend(30)) + 0.05 * Math.sin(0.71 * t + bend(31))) + stray;
    // No two passes at one height, and most of them climbing or sinking a little.
    const level = bottom + tall * (chance(slot, 100 + pass) + 0.4 * (chance(slot, 140 + pass) - 0.5) * (along / aspect - 0.5));
    return [way > 0 ? along : aspect - along, level + up + rise + (bird.bounds ?? 0) * Math.sin(3.2 * t), 0.25 * (pick(6) - 0.5) + 0.06 * way * Math.sin(0.2 * t + bend(32))];
  }
  // A thermal goes where the wind goes, and the circles with it.
  const p = t / SLOT, way = pick(2) < 0.5 + (bird.style === 'soar' ? across / 30 : 0) ? 1 : -1;
  const edge = 0.40;
  const drift = -edge + (aspect + 2 * edge) * p;
  const tall = Math.min(top - bottom, 0.4);
  if (bird.style === 'soar') {
    // All in one thermal, each on its own circle.
    const turn = (i % 2 && bird.flock[1] < 4 ? -1 : 1) * (0.42 - 0.06 * own(7)) * t + 6.3 * own(8);
    const round = bird.size * (1.6 + 0.9 * own(9));
    const x = drift + 0.24 * (own(10) - 0.5) + round * Math.cos(turn);
    return [way > 0 ? x : aspect - x, base + tall * (0.45 * (own(11) - 0.5) + 0.12 * Math.sin(0.09 * t + 6 * own(12))) + 0.12 * round * Math.sin(turn), 0.15 + 2.2 * round * Math.sin(turn)];
  }
  // They wheel about a place that moves on, swiftly or lazily. Each follower keeps its own time and its own place in
  // the loop: on the leader's path a moment later, two of them move as one.
  const fast = bird.fast ?? 1, late = i ? 1.1 * i + 2 * own(13) : 0;
  const at = (t - 0.6 * late) * fast * (i ? 0.82 + 0.36 * own(24) : 1);
  const [aside, updown] = i ? [2.8 * (own(25) - 0.5), 2.8 * (own(26) - 0.5)] : [0, 0];
  // The loop stays wider than the drift and its second wave small: a bird that all but stands still in the air
  // would face the other way from one frame to the next.
  const reach = 0.55 + 0.45 * Math.sin(Math.PI * clamp(p));
  const x = drift + reach * (0.26 * Math.sin(0.31 * at + 6 * pick(14) + aside) + 0.035 * Math.sin(0.73 * at + late)) + 0.18 * (own(15) - 0.5);
  return [
    way > 0 ? x : aspect - x,
    base + tall * (0.16 * Math.sin(0.37 * at + 6 * pick(16) + updown) + 0.07 * Math.sin(0.83 * at + late) + 0.32 * (own(17) - 0.5)),
    0.10 + 0.30 * Math.cos(0.31 * at + 6 * pick(14) + aside) + 0.04 * Math.cos(0.73 * at + late),
  ];
}

const lerp = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);

/**
 * The pieces of a bird, the farthest first, in half wingspans on the screen. heading turns it from the right (0) away
 * from the viewer (a quarter), bank leans it to its left, lift is how far from below it is seen, all in radians.
 * stroke is the phase of the wings, effort 0 for gliding. A piece is flat with four corners, or a capsule.
 */
export function poseBird(bird, { heading = 0, bank = 0, climb = 0, lift = 0.3, stroke = 0, effort = 0 }) {
  const cos = Math.cos, sin = Math.sin;
  const f = [cos(heading) * cos(climb), sin(heading) * cos(climb), sin(climb)];
  const flat = [-sin(heading), cos(heading), 0];
  const over = [f[1] * flat[2] - f[2] * flat[1], f[2] * flat[0] - f[0] * flat[2], f[0] * flat[1] - f[1] * flat[0]];
  const l = flat.map((value, i) => value * cos(bank) - over[i] * sin(bank));
  const u = flat.map((value, i) => value * sin(bank) + over[i] * cos(bank));
  // To the screen: right, up, and towards the viewer.
  const turned = ([x, y, z]) => {
    const v = [0, 1, 2].map(i => x * f[i] + y * l[i] + z * u[i]);
    return [v[0], v[2] * cos(lift) - v[1] * sin(lift), -v[1] * cos(lift) - v[2] * sin(lift)];
  };
  const [long, thick] = bird.body;
  const flatPiece = (corners, above, below) => {
    const [a, b, c, d] = corners.map(turned);
    const e = lerp(c, a, -1).map((_, i) => c[i] - a[i]), g = d.map((_, i) => d[i] - b[i]);
    let n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]];
    // It is the upper side that shows if its normal points at the viewer.
    const up = turned([0, 0, 1]);
    const topside = (n[0] * up[0] + n[1] * up[1] + n[2] * up[2] > 0) === (n[2] > 0);
    if (n[2] < 0) n = n.map(value => -value);
    const size = Math.hypot(...n) || 1;
    return { points: [a, b, c, d], normal: n.map(value => value / size), colour: topside ? above : below, flat: 1 };
  };
  const round = (from, to, thickFrom, thickTo, colour, normal = turned([0, 0, 1])) => ({ points: [turned(from), turned(to)], radius: [thickFrom, thickTo], normal, colour, flat: 0 });

  const beat = sin(stroke * 2 * Math.PI) * effort, lag = sin(stroke * 2 * Math.PI - 1.0) * effort;
  const [root, mid, end, forward, sweep] = bird.wing;
  const armUp = (bird.vee ?? 0.05) + (bird.bow ?? 0) * 0.8 + 0.62 * beat + 0.10 * effort;
  const handUp = (bird.vee ?? 0.05) - (bird.bow ?? 0) + 0.90 * lag;
  // On the way up the hand is drawn in.
  const fold = 0.16 * effort * Math.max(cos(stroke * 2 * Math.PI), 0);
  const wing = side => {
    const at = 0.12 * long + 0.45 * root;
    const arm = 0.46, hand = 0.54 * (1 - fold);
    const place = (x, out) => {
      const y = Math.min(out, arm), z = Math.max(out - arm, 0) / 0.54 * hand;
      return [x - fold * 0.5 * z, side * (0.5 * thick + (y - 0.5 * thick) * cos(armUp) + z * cos(handUp)), 0.55 * thick + y * sin(armUp) + z * sin(handUp)];
    };
    const wrist = at + forward - 0.35 * root + 0.3 * mid, tip = wrist - sweep - 0.06;
    const edge = out => out < arm ? [at + (wrist - at) * (out / arm), at - root + (wrist - mid - at + root) * (out / arm)]
      : lerp([wrist, wrist - mid], [tip, tip - end], ((out - arm) / 0.54) ** 1.25);
    const panel = (from, to, a, b, above, below) => {
      const [f0, r0] = edge(from), [f1, r1] = edge(to);
      return flatPiece([place(f0 + (r0 - f0) * a, from), place(f1 + (r1 - f1) * a, to), place(f1 + (r1 - f1) * b, to), place(f0 + (r0 - f0) * b, from)], above, below);
    };
    const { upper, under, flight = null, tip: dark = null } = bird;
    const last = bird.fingers ? 0.80 : 1;
    const parts = flight ? [
      panel(0, arm, 0, 0.55, upper, under), panel(0, arm, 0.52, 1, flight, flight),
    ] : [panel(0, arm, 0, 1, upper, under)];
    parts.push(panel(arm, 0.72, 0, 1, dark && flight ? dark : upper, dark && flight ? dark : under));
    parts.push(panel(0.72, last === 1 ? 0.90 : last, 0, 1, dark ?? upper, dark ?? under));
    if (last === 1) parts.push(panel(0.90, 1, 0, 0.9, dark ?? upper, dark ?? under));
    const armed = parts[0], handed = parts[flight ? 2 : 1], tipped = parts[flight ? 3 : 2];
    // Feathers spread like fingers, the first one the longest.
    const [ahead, behind] = edge(last);
    for (let k = 0; k < (bird.fingers ?? 0); k++) {
      const share = (k + 0.5) / bird.fingers, x = ahead + (behind - ahead) * share;
      const far = 1.02 - 0.13 * share * share;
      parts.push(round(place(x, last - 0.03), place(x - 0.02 - 0.16 * share, far), 0.55 * (ahead - behind) / bird.fingers, 0.012, tipped.colour, tipped.normal));
    }
    // The bones in front, which also keep a wing seen from its edge in sight.
    parts.push(round(place(at - 0.02, 0.3 * thick), place(wrist - 0.02, arm), 0.026, 0.020, armed.colour, armed.normal));
    parts.push(round(place(wrist - 0.02, arm), place(edge(last)[0] - 0.012, last), 0.020, 0.008, handed.colour, handed.normal));
    return { parts, depth: turned(place(at, 0.5))[2] };
  };

  const back = -0.5 * long, front = 0.5 * long;
  const [tail, wide, fork] = bird.tail;
  const colour = bird.body_, stern = bird.tail_ ?? colour;
  const trunk = [];
  if (bird.legs) trunk.push(round([back + 0.1, 0, -0.4 * thick], [back - bird.legs, 0, -0.03], 0.017, 0.013, bird.feet));
  for (const side of [1, -1]) {
    // Half a tail: its outer feathers reach farther back than the inner ones, or less far in a wedge.
    trunk.push(flatPiece([[back + 0.12, 0, 0], [back + 0.12, side * 0.55 * thick, 0], [back - tail + (fork < 0 ? -fork : 0), side * wide, 0], [back - tail + Math.max(fork, 0), 0, 0]], stern, stern));
    if (bird.streamers) trunk.push(round([back, side * 0.01, 0], [back - bird.streamers, side * 0.03, -0.03], 0.016, 0.006, colour));
  }
  trunk.push(round([back, 0, 0], [0, 0, 0], 0.35 * thick, thick, colour), round([0, 0, 0], [front, 0, 0], thick, 0.62 * thick, colour));
  if (bird.belly) trunk.push(round([back + 0.05, 0, -0.28 * thick], [front - 0.12, 0, -0.34 * thick], 0.35 * thick, 0.74 * thick, bird.belly));
  const head = 0.52 * thick * (bird.headed ?? 1) + 0.016, nose = front + bird.neck + 0.4 * head;
  trunk.push(round([front - 0.06, 0, 0], [nose, 0, 0.02], 0.62 * thick, Math.min(0.75 * head, 0.055), bird.neck_ ?? (bird.neck > 0.12 ? colour : bird.head)));
  if (bird.bill) trunk.push(round([nose + 0.6 * head, 0, 0.015], [nose + head + bird.bill, 0, 0.005], 0.42 * head, 0.008, bird.beak));
  trunk.push(round([nose - 0.3 * head, 0, 0.02], [nose + 0.35 * head, 0, 0.02], head, 0.85 * head, bird.head));
  if (bird.cap) trunk.push(round([nose - 0.5 * head, 0, 0.02 + 0.45 * head], [nose + 0.3 * head, 0, 0.02 + 0.45 * head], 0.62 * head, 0.6 * head, bird.cap));
  const [near, far] = [wing(1), wing(-1)].sort((a, b) => b.depth - a.depth);
  return [...far.parts, ...trunk, ...near.parts];
}

/**
 * The birds in the picture at a moment: their place on the screen in its heights, half the wingspan there, how far
 * off they are in metres (over tanHalf, which the camera knows), how clearly they show, and their pieces.
 * horizon is its height on the screen, aspect width / height. forced: { name, t, slot } shows one species t seconds into a visit;
 * the slot stands for all that is left to chance.
 */
export function birdsAt(seconds, view, conditions, aspect = 1.6, horizon = 0.4, forced = null) {
  const found = [];
  const lists = [false, true].map(night => birdsOf(view, conditions, night));
  for (let channel = 0; channel < CHANNELS; channel++) {
    const clock = seconds + channel * SLOT / CHANNELS;
    const slot = forced ? forced.slot : Math.floor(clock / SLOT) * CHANNELS + channel;
    for (const names of forced ? channel ? [] : [[forced.name]] : lists) {
      if (!names.length || (!forced && chance(slot, 40) > OFTEN[channel])) continue;
      const name = names[Math.floor(chance(slot, 41) * names.length)];
      const near = SPECIES[name];
      const far = (Math.floor(slot / CHANNELS) + channel) % 2 ? Math.max(FARTHER, Math.min(SMALLEST / (near.size * SIZE_FAR), 1)) : 1;
      // Farther off, all of it looks smaller and slower.
      const bird = {
        ...near, size: near.size * SIZE_FAR * far, speed: (near.speed ?? 0) * SPEED_FAR * far,
        bounds: (near.bounds ?? 0) * SIZE_FAR * far,
      };
      const t = forced ? forced.t : clock - Math.floor(clock / SLOT) * SLOT;
      // In poor weather fewer visits, not paler birds: each has its own patience.
      const patience = 0.9 * chance(slot, 43);
      const shown = forced ? 1 : smooth(patience, patience + 0.1, flying(bird, conditions));
      if (shown < 0.02) continue;
      const band = BANDS[view] ?? (bird.low ? [horizon - 0.03, horizon - 0.02 + bird.low * Math.max(0.97 - horizon, 0.3)]
        : [horizon + 0.30 * (0.94 - horizon), 0.94]);
      // Rain and a strong wind press them down to the ground, where it blows less.
      const { rain = 0, snow = 0, wind = 0, across = 0 } = conditions;
      const pressed = BANDS[view] || bird.style === 'soar' ? 0 : 0.6 * Math.max(smooth(0.05, 0.4, Math.max(rain, snow)), smooth(25, 55, wind));
      const heights = band.slice(0, 2).map(height => height + (Math.min(height, horizon + 0.05) - height) * pressed);
      // Those that can glide let the wind carry them, and flap the less for it.
      const glide = bird.glide >= 0.35 ? Math.min(bird.glide + 0.2 * smooth(10, 45, wind), 0.97) : bird.glide;
      const [least, most] = bird.flock ?? [1, 1];
      const count = least + Math.floor(chance(slot, 42) * (most - least + 1));
      const fit = Math.min(aspect / 1.6, 1);
      // Even against the wind, and on a wide screen, the last of them is out of the picture before the next pass.
      let held = across;
      if (bird.style === 'cross') {
        bird.every = Math.max(bird.every ?? 60, Math.ceil((aspect + bird.size * (2.4 + 2.2 * most)) / (0.75 * bird.speed)));
        held = heldWind(`${name}:${slot}:${Math.floor(t / bird.every)}`, across);
      } else held = heldWind(`${name}:${slot}`, across);
      for (let i = 0; i < count; i++) {
        const place = when => placeAt(bird, slot, i, when, aspect, heights, held);
        const here = place(t);
        if (!here) continue;
        const [x, y, z] = here;
        const size = 0.5 * bird.size * (band[3] ?? 1) * fit / (1 + z) * (0.95 + 0.1 * chance(slot * 31 + i, 18));
        if (x < -2 * size || x > aspect + 2 * size) continue;
        // Its flight tells how it holds itself.
        const [before, after] = [place(t - 0.3) ?? here, place(t + 0.3) ?? here];
        const headed = (from, to) => Math.atan2((to[2] - from[2]) * 0.6, to[0] - from[0]);
        const heading = headed(before, after);
        let veer = headed(here, after) - headed(before, here);
        veer -= 2 * Math.PI * Math.round(veer / (2 * Math.PI));
        const flat = Math.hypot(after[0] - before[0], (after[2] - before[2]) * 0.6) + 1e-6;
        const phase = 6.3 * chance(slot * 31 + i, 19);
        // Strokes come in rows, with gliding between them.
        const effort = glide ? smooth(glide - 0.12, glide + 0.12, 0.5 + 0.5 * Math.sin(0.55 * (bird.fast ?? 1) * t + 2 * phase)) : 1;
        found.push({
          name, i, x, y, size, shown,
          metres: band[2] ? band[2] / far : Math.max(bird.away ?? 0, bird.span * 1.6 / (4 * size / fit)),
          pieces: poseBird(bird, {
            heading,
            bank: clamp(-veer * 2, -0.75, 0.75),
            climb: clamp(Math.atan((after[1] - before[1]) / flat), -0.5, 0.5) * 0.7,
            lift: 0.42 * smooth(-0.10, 0.12, y - horizon) - 0.22 * (1 - smooth(-0.10, 0.12, y - horizon)),
            stroke: seenBeat(bird.beat) * t * (1 + 0.14 * (chance(slot * 31 + i, 20) - 0.5)) + phase,
            effort,
          }),
        });
      }
    }
  }
  return found.sort((a, b) => a.size - b.size);
}

/** The numbers for the shader, four per piece in each: corners (or ends and radii), and colour with the kind, normal. */
export function packBird({ pieces }) {
  const first = new Float32Array(4 * MOST_PIECES), second = new Float32Array(4 * MOST_PIECES);
  const colours = new Float32Array(4 * MOST_PIECES), normals = new Float32Array(3 * MOST_PIECES);
  pieces.forEach(({ points: [a, b, c, d], radius, normal, colour, flat }, i) => {
    first.set([a[0], a[1], b[0], b[1]], 4 * i);
    second.set(flat ? [c[0], c[1], d[0], d[1]] : [...radius, 0, 0], 4 * i);
    colours.set([...colour, flat], 4 * i);
    normals.set(normal, 3 * i);
  });
  return { first, second, colours, normals, count: pieces.length };
}
