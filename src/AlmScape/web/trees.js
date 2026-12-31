// The trees in the foreground: which stand where in a view, from which sheet of sprites and in which colours.
// scene/trees.py makes the sheets. The same stand serves all seasons, so a tree stays where it is.
//
// Lengths are in units: the height of the screen, less on screens narrower than the pictures. A tree has the
// height of its sprite, the distance of its middle from the left or right edge and the height of its foot, so
// that trees frame the view on screens of any width. The ground lies along the whole bottom edge.
// Drawn in this order, the nearest last.
const left = (sprite, height, from, foot, mirrored = false) => ({ sprite, height, from, foot, mirrored });
const right = (...tree) => ({ ...left(...tree), right: true });
// Mirrored in some views, so that not all of them stand on the same stones and tufts.
const ground = (height, mirrored = false) => ({ sprite: 'ground', height, mirrored });

const VALLEY = { spring: 'green', summer: 'green', autumn: 'green', winter: 'winter' };
// In spring the land up here is still under snow.
const ALPINE = { spring: 'alpine-winter', summer: 'alpine-green', autumn: 'alpine-green', winter: 'alpine-winter' };

// The sheet with the bushes. Its snowy one makes white balls of them, over fields that mostly lie bare in winter.
const LOWLAND = { spring: 'alpine-green', summer: 'alpine-green', autumn: 'alpine-green', winter: 'alpine-green' };
// Palms are green all the year round.
const TROPICS = { spring: 'tropic-green', summer: 'tropic-green', autumn: 'tropic-green', winter: 'tropic-green' };

const STANDS = {
  eibsee: {
    sheets: VALLEY,
    stand: [
      right('broadleaf', 0.57, 0.27, 0.035),
      left('spruce-slim', 0.66, 0.235, 0.05),
      right('spruce-slim', 0.56, 0.045, 0.06, true),
      left('spruce', 0.92, 0.075, 0.03),
      left('sapling', 0.21, 0.375, 0.035),
      right('young', 0.27, 0.165, 0.04, true),
      ground(0.17),
    ],
  },
  watzmann: {
    sheets: VALLEY,
    stand: [
      left('broadleaf', 0.60, 0.285, 0.04, true),
      right('spruce-slim', 0.62, 0.27, 0.05, true),
      left('spruce', 0.70, 0.03, 0.05, true),
      right('spruce', 0.84, 0.10, 0.03),
      right('sapling', 0.20, 0.42, 0.035),
      left('young', 0.24, 0.14, 0.04),
      ground(0.17, true),
    ],
  },
  // Around the last trees: stone pines and larches, dwarf pines and alpine roses between the rocks.
  matterhorn: {
    sheets: ALPINE,
    stand: [
      left('larch', 0.42, 0.235, 0.06),
      left('stone-pine', 0.52, 0.09, 0.05),
      right('stone-pine', 0.34, 0.10, 0.06, true),
      right('boulders', 0.12, 0.30, 0.03),
      left('dwarf-pine', 0.13, 0.36, 0.03),
      right('dwarf-pine', 0.15, 0.05, 0.04, true),
      left('boulder', 0.11, 0.02, 0.05),
      ground(0.16),
    ],
  },
  montblanc: {
    sheets: ALPINE,
    stand: [
      left('stone-pine', 0.40, 0.25, 0.05, true),
      left('larch', 0.62, 0.09, 0.05),
      right('larch', 0.38, 0.23, 0.05, true),
      right('stone-pine', 0.54, 0.09, 0.05),
      left('boulders', 0.11, 0.06, 0.05, true),
      right('dwarf-pine', 0.13, 0.36, 0.03),
      left('shrub', 0.10, 0.40, 0.03),
      ground(0.16, true),
    ],
  },
  // Low on the left, where the Eiger stands.
  jungfrau: {
    sheets: ALPINE,
    stand: [
      left('larch', 0.30, 0.05, 0.06, true),
      right('stone-pine', 0.36, 0.215, 0.05),
      right('larch', 0.50, 0.07, 0.05),
      left('boulders', 0.13, 0.22, 0.04),
      right('boulder', 0.10, 0.36, 0.03, true),
      left('dwarf-pine', 0.12, 0.42, 0.02, true),
      right('shrub', 0.10, 0.13, 0.04),
      ground(0.16),
    ],
  },
  // Little ground and low plants in front of the lakes, which lie at the left and in the middle.
  oeschinensee: {
    sheets: ALPINE,
    stand: [
      left('larch', 0.56, 0.06, 0.03),
      right('larch', 0.44, 0.24, 0.03, true),
      right('stone-pine', 0.60, 0.08, 0.03, true),
      left('dwarf-pine', 0.12, 0.17, 0.01),
      right('boulders', 0.11, 0.38, 0.01, true),
      right('shrub', 0.09, 0.16, 0.02),
      ground(0.10),
    ],
  },
  // Dwarf pines on the near shore; low, so that the hotel and the jumping hills stay in sight.
  strbskepleso: {
    sheets: { ...ALPINE, spring: 'alpine-green' }, // lies low: green in spring, or the shore is a yellow strip
    stand: [
      left('stone-pine', 0.46, 0.02, 0.03),
      right('stone-pine', 0.38, 0.01, 0.03, true),
      left('dwarf-pine', 0.17, 0.14, 0.01),
      left('dwarf-pine', 0.12, 0.30, 0.02, true),
      right('boulders', 0.10, 0.20, 0.01, true),
      right('dwarf-pine', 0.11, 0.08, 0.02),
      ground(0.10, true),
    ],
  },
  // The top of the hill: the crowns of the trees just below it, low enough to look over.
  milesovka: {
    sheets: VALLEY,
    stand: [
      left('broadleaf', 0.34, 0.03, 0.01),
      right('spruce', 0.40, 0.02, 0.02, true),
      left('young', 0.18, 0.13, 0.01),
      left('sapling', 0.13, 0.24, 0.02),
      right('young', 0.15, 0.14, 0.01, true),
      right('sapling', 0.11, 0.26, 0.02),
      ground(0.10),
    ],
  },
  // On the hill across from the castle: young trees and bushes, most of them at the right, all below its walls.
  spis: {
    sheets: VALLEY,
    stand: [
      right('spruce', 0.36, 0.03, 0.01, true),
      right('young', 0.24, 0.17, 0.01),
      right('sapling', 0.15, 0.31, 0.02, true),
      right('sapling', 0.11, 0.44, 0.02),
      left('young', 0.16, 0.06, 0.01),
      left('sapling', 0.11, 0.17, 0.02, true),
      ground(0.10, true),
    ],
  },
  // From a summit high above the lake: the tops of the wood below, out of the way of the island.
  fuji: {
    sheets: VALLEY,
    stand: [
      right('broadleaf', 0.46, 0.02, -0.08),
      right('young', 0.26, 0.13, -0.04, true),
      left('sapling', 0.14, 0.01, -0.02),
      left('young', 0.16, 0.30, -0.06, true),
      right('sapling', 0.13, 0.27, -0.03),
    ],
  },
  // Low ground: nothing that would hide a mill, a tree only at the left edge.
  kinderdijk: {
    sheets: VALLEY,
    stand: [
      left('broadleaf', 0.50, 0.015, -0.05),
    ],
  },
  // Spruces frame the lighthouse on the left; on the right the sea lies open.
  portlandhead: {
    sheets: VALLEY,
    stand: [
      left('spruce', 0.62, -0.02, -0.10),
      left('young', 0.24, 0.10, -0.08, true),
    ],
  },
  // Open marsh and a bare ridge: only low bushes in the corners.
  westerheversand: {
    sheets: LOWLAND,
    stand: [left('shrub', 0.09, 0.03, -0.03), right('shrub', 0.07, 0.01, -0.03, true)],
  },
  consuegra: {
    sheets: LOWLAND,
    stand: [left('shrub', 0.15, 0.02, -0.04), right('shrub', 0.11, 0.00, -0.04, true)],
  },
  // One palm leans over the beach, of another beyond the edge only the crown reaches in.
  ansesource: {
    sheets: TROPICS,
    stand: [
      right('palm', 0.74, -0.03, 0.18, true),
      left('palm', 0.93, 0.14, 0.02),
      left('scrub', 0.15, 0.02, -0.03),
    ],
  },
  kelingking: {
    sheets: TROPICS,
    stand: [
      right('palm', 0.62, 0.04, -0.06, true),
      left('palm', 0.84, 0.13, -0.05),
      left('palm-young', 0.34, 0.155, -0.12),
      right('scrub', 0.15, 0.10, -0.04, true),
      left('scrub', 0.15, 0.10, -0.03),
      right('scrub', 0.13, 0.40, -0.06),
    ],
  },
  // From the rim of the canyon: the beeches beside the viewpoint, at the edges of the picture.
  plitvice: {
    sheets: VALLEY,
    stand: [
      left('broadleaf', 0.40, 0.00, -0.08),
      right('broadleaf', 0.30, 0.00, -0.07, true),
      left('young', 0.17, 0.09, -0.03, true),
      right('sapling', 0.12, 0.09, -0.02),
      ground(0.07),
    ],
  },
  // Under the maples: their crowns hang in from both sides over the stream.
  oirase: {
    sheets: VALLEY,
    stand: [
      left('broadleaf', 0.78, 0.00, -0.12),
      right('broadleaf', 0.70, 0.00, -0.11, true),
      left('young', 0.30, 0.02, -0.05, true),
      right('sapling', 0.22, 0.03, -0.03),
    ],
  },
  // A few bushes at the edge of the field, clear of the mill and its fence.
  vratno: {
    sheets: LOWLAND,
    stand: [left('shrub', 0.13, 0.01, -0.04), right('shrub', 0.09, 0.00, -0.04, true)],
  },
  bled: {
    sheets: VALLEY,
    stand: [
      left('spruce', 0.44, 0.02, -0.10),
      right('broadleaf', 0.34, 0.03, -0.06, true),
      left('young', 0.22, 0.11, -0.03, true),
      right('spruce-slim', 0.38, 0.11, -0.12),
      left('sapling', 0.14, 0.21, -0.03),
      right('young', 0.17, 0.21, -0.05),
      ground(0.07, true),
    ],
  },
  hallstatt: {
    sheets: VALLEY,
    stand: [
      left('spruce-slim', 0.60, 0.16, 0.02, true),
      right('broadleaf', 0.58, 0.24, 0.01, true),
      left('spruce', 0.82, 0.04, 0.01),
      right('spruce', 0.72, 0.03, 0.02, true),
      left('young', 0.18, 0.25, 0.01),
      right('sapling', 0.15, 0.43, 0.01, true),
      ground(0.10),
    ],
  },
};

// Three colours for what is grey on the green sheets: most leaves are between the first two, the rest and the
// flowers have the third. In winter those of autumn or spring stay until the snowy sheet takes over;
// only the shrubs stand without one and have bare twigs.
const COLOURS = {
  broadleaf: {
    spring: [[0.28, 0.35, 0.16], [0.44, 0.51, 0.26], [0.89, 0.79, 0.79]],
    summer: [[0.16, 0.25, 0.11], [0.28, 0.39, 0.17], [0.36, 0.47, 0.22]],
    autumn: [[0.52, 0.42, 0.19], [0.57, 0.34, 0.15], [0.42, 0.19, 0.10]],
  },
  larch: {
    spring: [[0.24, 0.30, 0.15], [0.34, 0.42, 0.22], [0.40, 0.48, 0.26]],
    summer: [[0.17, 0.21, 0.115], [0.25, 0.30, 0.165], [0.30, 0.35, 0.20]],
    autumn: [[0.53, 0.35, 0.17], [0.74, 0.50, 0.25], [0.78, 0.57, 0.29]],
  },
  shrub: {
    spring: [[0.17, 0.24, 0.12], [0.27, 0.34, 0.18], [0.35, 0.43, 0.23]],
    summer: [[0.12, 0.19, 0.10], [0.22, 0.30, 0.15], [0.50, 0.16, 0.22]],
    autumn: [[0.33, 0.15, 0.10], [0.51, 0.19, 0.13], [0.59, 0.35, 0.19]],
    winter: [[0.17, 0.13, 0.09], [0.26, 0.20, 0.14], [0.33, 0.27, 0.19]],
  },
  meadow: {
    spring: [[0.21, 0.27, 0.12], [0.35, 0.42, 0.20], [0.84, 0.71, 0.35]],
    summer: [[0.17, 0.24, 0.11], [0.30, 0.38, 0.18], [0.84, 0.78, 0.73]],
    autumn: [[0.25, 0.23, 0.12], [0.40, 0.32, 0.19], [0.47, 0.28, 0.16]],
  },
  alp: {
    spring: [[0.27, 0.25, 0.15], [0.39, 0.35, 0.21], [0.74, 0.68, 0.70]],
    summer: [[0.22, 0.28, 0.14], [0.36, 0.40, 0.21], [0.52, 0.21, 0.27]],
    autumn: [[0.33, 0.24, 0.14], [0.49, 0.34, 0.20], [0.51, 0.19, 0.13]],
  },
};
// Nor do they turn yellow.
const evergreen = (...colours) => ({ spring: colours, summer: colours, autumn: colours });
COLOURS.palm = evergreen([0.14, 0.21, 0.07], [0.30, 0.38, 0.13], [0.44, 0.45, 0.17]);
COLOURS['palm-young'] = evergreen([0.13, 0.22, 0.07], [0.29, 0.41, 0.13], [0.40, 0.47, 0.17]);
COLOURS.scrub = evergreen([0.12, 0.20, 0.07], [0.25, 0.36, 0.12], [0.38, 0.45, 0.17]);
const PLAIN = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];   // nothing on it is grey

// How much the wind moves them.
const STIFF = { boulder: 0, boulders: 0, ground: 0, shrub: 0.3, 'dwarf-pine': 0.4, scrub: 0.4 };
// How high in their sprites the hearts of the crowns of palms are, from which the leaves stream with the wind.
// Less than none says grass, which waves blade by blade instead of leaning as one.
const HUBS = { palm: 0.61, 'palm-young': 0.36, ground: -1 };

const PICTURE = 1.6;   // as in shader.js

const sharesOf = ({ spring, autumn, winter }) => ({ spring, autumn, winter, summer: 1 - spring - autumn - winter });

/**
 * What stands in a view and on which sheet, for the season with the largest share; only the leaves come late,
 * when the winter is almost over. Null in a view without trees.
 */
export function treesOf(view, season) {
  if (!Object.hasOwn(STANDS, view)) return null;
  const shares = sharesOf(season);
  const strongest = shares.spring > 0 && shares.winter > 0.2
    ? 'winter' : Object.keys(shares).reduce((a, b) => (shares[b] > shares[a] ? b : a));
  const { sheets, stand } = STANDS[view];
  const sheet = sheets[strongest];
  return { sheet, stand, green: sheet.endsWith('green') };
}

/**
 * How high the grass in the foreground of a view reaches at x, 0..1 across the screen, in screen heights of a picture
 * that is not cut off: low a little to the right of the middle and rising to both sides, as scene/trees.py draws it.
 */
export function crestAt(view, x) {
  const height = STANDS[view]?.stand.find(({ sprite }) => sprite === 'ground')?.height ?? 0;
  return height * (0.17 + 1.5 * (Math.min(Math.max(x, 0), 1) - 0.54) ** 2);
}

/** Per tree how much the wind moves it, and its three colours as nine numbers, mixed as the seasons are. */
export function dressTrees({ sheet, stand }, season) {
  const { winter, ...others } = sharesOf(season);
  const colours = stand.flatMap(({ sprite }) => {
    const by = COLOURS[sprite === 'ground' ? (sheet.startsWith('alpine') ? 'alp' : 'meadow') : sprite];
    if (!by) return PLAIN.flat();
    const shares = by.winter ? { ...others, winter } : others;
    const all = by.winter ? 1 : 1 - winter;
    if (all <= 0) return by.autumn.flat();
    return by.summer.flat().map((_, i) => Object.entries(shares)
      .reduce((sum, [name, share]) => sum + (by[name].flat()[i] * share) / all, 0));
  });
  return { bends: stand.map(({ sprite }) => STIFF[sprite] ?? 1), hubs: stand.map(({ sprite }) => HUBS[sprite] ?? 0), colours };
}

/**
 * How much snow lies on them, 0..1: the rule of the shader for the land, at the height of the camera. On the snowy
 * sheet in winter never little, or the trees stand dark in a white land.
 */
export function snowOnTrees({ snowLine, winter = 0 }, lying, height, green = false) {
  const line = snowLine * (1 - lying);
  const t = Math.min(Math.max((height - line + 350) / 700, 0), 1);
  return Math.max(t * t * (3 - 2 * t), green ? 0 : 0.65 * winter);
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
