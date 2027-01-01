// How the trees in front swing. A trunk does not follow the wind: it is pushed over, swings back past where it stood and
// comes to rest again, tall trees slowly and young ones quickly. So each remembers how far it leans and how fast it moves.

const DAMPING = 0.12;     // of what would stop it at once: the boughs brake one another
const METRES = 11;        // a height of the screen, where these trees stand

// As hash() and noise() in the shader.
const hash = (x, y) => {
  let n = Math.imul(Math.imul(x, 1597334673) ^ Math.imul(y, 3812015801), 2654435761);
  n ^= n >>> 16;
  n = Math.imul(n, 2246822519);
  return (n >>> 8) / 16777216;
};
const noise = (x, y) => {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j].map(f => f * f * (3 - 2 * f));
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
};
const push = wind => (wind * Math.abs(wind)) / (wind * wind + 500);

/** How fast a tree of this height swings, in radians a second: a grown spruce in six seconds, a sapling in two. */
export const pace = height => Math.min(1.1 / (0.15 + height), 3.2);

/** How strong a gust is at a tree, 0..1. The air carries gusts from one tree to the next. */
export function gustAt({ from, right }, air) {
  const x = METRES * (right ? 1.78 - from : from ?? 0);
  return 0.65 * noise((x - air[0]) / 24, -air[1] / 24) + 0.35 * noise((x - air[0]) / 8, 40 - air[1] / 8);
}

/** Where the wind holds it, and how hard it tears at the leaves, which give way at once. */
function pressed(tree, i, { breeze: [wind, away, squall], air, time }, palm) {
  const gust = gustAt(tree, air);
  const breeze = Math.hypot(wind, away);
  // Eddies too small to see coming push at every tree in its own time, now and then in step with it.
  const eddies = 2 * noise((time * pace(tree.height)) / 3, 50 + 7 * i) - 1;
  const bend = push(wind) * (0.35 + gust) + (0.13 + 0.32 * gust) * eddies;
  // Palms are slender and give way to any breeze. In a calm the trees stand still.
  const torn = palm ? Math.min(breeze + squall * gust, 75) / 24
    : 2.4 * push(breeze + squall * gust) + 0.35 * Math.min(Math.max((breeze - 1) / 5, 0), 1);
  return { held: torn * (palm ? (0.9 * wind) / (breeze + 8) + 0.45 * bend : bend), torn };
}

/**
 * The trees of a stand, `since` seconds after `before`. Without that, or for another stand, they stand as the wind holds
 * them. lean: how far each leans, to the right; torn: how hard the wind tears at it.
 */
export function swing(before, stand, wind, since) {
  const trees = stand.map((tree, i) => {
    const { held, torn } = pressed(tree, i, wind, tree.sprite.startsWith('palm'));
    if (before?.stand !== stand) return { lean: held, speed: 0, torn };
    const own = pace(tree.height);
    const { lean, speed } = before.trees[i];
    const faster = speed + since * (own * own * (held - lean) - 2 * DAMPING * own * speed);
    return { lean: lean + since * faster, speed: faster, torn };
  });
  return { stand, trees };
}
