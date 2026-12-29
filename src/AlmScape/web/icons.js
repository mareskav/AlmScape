// The weather pictures of the card, drawn for AlmScape: emoji look like stickers on the picture.

const SUN = '<g stroke="#ffc94d" stroke-width="2.2" stroke-linecap="round">'
  + '<path d="M16 3v3M16 26v3M3 16h3M26 16h3M6.8 6.8l2.1 2.1M23.1 23.1l2.1 2.1M6.8 25.2l2.1-2.1M23.1 8.9l2.1-2.1"/></g>'
  + '<circle cx="16" cy="16" r="6.5" fill="#ffc94d"/>';
const MOON = '<path d="M20 5a11.5 11.5 0 1 0 7.5 17.5A10 10 0 0 1 20 5Z" fill="#dbe4ff"/>';
const cloud = (fill, transform = '') => `<path transform="${transform}" fill="${fill}" `
  + 'd="M9.5 25a6 6 0 0 1-.9-11.9 8 8 0 0 1 15.2 1.1A5.5 5.5 0 0 1 23 25Z"/>';
// Behind a cloud the sun or the moon looks out at the top right.
const behind = sky => `<g transform="translate(11 -1) scale(.66)">${sky}</g>${cloud('#eef2f8', 'translate(-2 2)')}`;
// A cloud raised to leave room for what falls from it.
const over = falling => cloud('#cdd6e6', 'translate(0 -5)') + falling;
const drops = (path, width) => `<path d="${path}" stroke="#74b8ff" stroke-width="${width}" stroke-linecap="round" fill="none"/>`;
const flakes = [[10, 24], [16, 28], [22, 24]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.8" fill="#fff"/>`).join('');

const ICONS = {
  clear: SUN,
  night: MOON,
  partly: behind(SUN),
  'night-partly': behind(MOON),
  cloudy: cloud('#9aa7bd', 'translate(8 -4) scale(.82)') + cloud('#e3e8f1', 'translate(-2 2)'),
  fog: cloud('#cdd6e6', 'translate(0 -6)')
    + '<path d="M6 23h20M9 28h16" stroke="#cdd6e6" stroke-width="2.2" stroke-linecap="round"/>',
  drizzle: over(drops('M11 24v.5M16 27v.5M21 24v.5', 2.4)),
  rain: over(drops('M11.5 23l-2 5M17.5 23l-2 5M23.5 23l-2 5', 2.2)),
  snow: over(flakes),
  thunder: over('<path d="M17 18l-6 8h4l-2 6 8-9h-4.5l2.5-5Z" fill="#ffd64d"/>'),
};

/** A picture of `name` as an element, its size that of the text around it. */
export function icon(name) {
  const holder = document.createElement('span');
  holder.className = 'icon';
  // Markup of this file only, nothing from the network.
  holder.innerHTML = `<svg viewBox="0 0 32 32" aria-hidden="true">${ICONS[name] ?? ICONS.cloudy}</svg>`;
  return holder;
}
