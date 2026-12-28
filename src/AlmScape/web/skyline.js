// Where the Sun and the Moon stand above the mountains of a view.

const COLUMNS = 64;
const ROWS = 400;
const RISE = 0.03;     // of the height of the screen: under the skyline by this a disc is just out of sight
const CLEAR = 0.07;    // from there to where it stands free
const TOP = 0.97;
const HIGHEST = 70;    // degrees, about as high as the Moon gets in the Alps

/** The height of the land, 0..1, in columns across a view. The picture stands on its head, as WebGL wants it. */
export function skylineOf(data) {
  const context = new OffscreenCanvas(COLUMNS, ROWS).getContext('2d');
  context.drawImage(data, 0, 0, COLUMNS, ROWS);
  const { data: pixels } = context.getImageData(0, 0, COLUMNS, ROWS);
  const heights = Array.from({ length: COLUMNS }, (_, x) => {
    let y = ROWS;
    while (y > 0 && pixels[((y - 1) * COLUMNS + x) * 4 + 2] < 128) y--;
    return y / ROWS;
  });
  // Without single peaks and notches, so that nothing jumps on its way across.
  return heights.map((_, x) => {
    const near = heights.slice(Math.max(x - 2, 0), x + 3);
    return near.reduce((sum, height) => sum + height) / near.length;
  });
}

const heightAt = (skyline, x) => {
  const at = Math.min(Math.max(x * skyline.length - 0.5, 0), skyline.length - 1);
  const left = Math.floor(at);
  return skyline[left] + (skyline[Math.min(left + 1, skyline.length - 1)] - skyline[left]) * (at - left);
};

/**
 * The height on the screen, 0..1, of a body at an altitude in degrees. With its true height it would be behind the
 * mountains most of the time, so it rises from the skyline at x, soon stands free and then climbs with its altitude.
 * x and the skyline are places in the pictures, of which the screen shows the lower part, visible.
 */
export function heightAbove(skyline, x, altitude, visible, degreesHigh) {
  const low = heightAt(skyline, x) / visible - RISE;
  if (altitude <= 0) return low + altitude / degreesHigh;
  const free = low + CLEAR * (1 - Math.exp(-altitude / 2));
  return Math.min(free + Math.max(TOP - low - CLEAR, 0) * Math.min(altitude / HIGHEST, 1), Math.max(TOP, low));
}
