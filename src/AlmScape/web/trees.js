// The trees in the foreground: which stand where in a view and season. scene/trees.py makes the sprites, one
// sheet per season for all views. Without a stand for the season a view shows no trees.
//
// Lengths are in units: the height of the screen, less on screens narrower than the pictures. A tree has the
// height of its sprite, the distance of its middle from the left or right edge and the height of its foot, so
// that trees frame the view on screens of any width. The ground lies along the whole bottom edge.
// Drawn in this order, the nearest last.
const left = (sprite, height, from, foot, mirrored = false) => ({ sprite, height, from, foot, mirrored });
const right = (...tree) => ({ ...left(...tree), right: true });
const ground = height => ({ sprite: 'ground', height });

const STANDS = {
  eibsee: {
    winter: [
      right('broadleaf', 0.72, 0.31, 0.035),
      left('spruce-slim', 0.66, 0.235, 0.05),
      right('spruce-slim', 0.56, 0.045, 0.06, true),
      left('spruce', 0.92, 0.075, 0.03),
      left('sapling', 0.21, 0.375, 0.035),
      right('young', 0.27, 0.165, 0.04, true),
      ground(0.17),
    ],
  },
};

const PICTURE = 1.6;   // as in shader.js

/** The season that counts for the trees, the strongest one, if the view has trees for it. */
export function treesOf(view, { spring, autumn, winter }) {
  const shares = { spring, autumn, winter, summer: 1 - spring - autumn - winter };
  const season = Object.keys(shares).reduce((a, b) => (shares[b] > shares[a] ? b : a));
  const stand = STANDS[view]?.[season];
  return stand ? { season, stand } : null;
}

/** How much snow lies on them, 0..1: the rule of the shader for the land, at the height of the camera. */
export function snowOnTrees({ snowLine }, lying, height) {
  const line = snowLine * (1 - lying);
  const t = Math.min(Math.max((height - line + 350) / 700, 0), 1);
  return t * t * (3 - 2 * t);
}

/**
 * Four numbers per tree each for the shader. places: left, bottom, width, height on the screen, 0..1 from the
 * bottom left. cells: the same on the sheet; mirrored ones start at the right with a negative width.
 */
export function placeTrees(stand, { size: [sheetWidth, sheetHeight], sprites, roots }, width, height) {
  const unit = Math.min(height, width / PICTURE);
  const places = [];
  const cells = [];
  for (const tree of stand) {
    const [x, y, w, h] = sprites[tree.sprite];
    const tall = tree.height * unit;
    const wide = tall * w / h;
    if (tree.sprite === 'ground') {
      places.push(0, 0, 1, tall / height);
    } else {
      const middle = tree.right ? width - tree.from * unit : tree.from * unit;
      places.push((middle - wide / 2) / width, (tree.foot * unit - roots * tall) / height, wide / width, tall / height);
    }
    const cell = [x / sheetWidth, 1 - (y + h) / sheetHeight, w / sheetWidth, h / sheetHeight];
    if (tree.mirrored) cell.splice(0, 3, cell[0] + cell[2], cell[1], -cell[2]);
    cells.push(...cell);
  }
  return { places, cells };
}
