// What the season does to the land: the height of the snow line in metres, and how much of spring,
// autumn and winter is in the colours. What is left over is summer.
const SEASONS = {
  winter: { day: 15, snowLine: 900, spring: 0, autumn: 0, winter: 1 },
  spring: { day: 110, snowLine: 1800, spring: 1, autumn: 0, winter: 0 },
  summer: { day: 200, snowLine: 2700, spring: 0, autumn: 0, winter: 0 },
  autumn: { day: 288, snowLine: 2400, spring: 0, autumn: 1, winter: 0 },
};

/** Of a coast near the equator: always green, whatever the calendar or the user says. */
export const EVERGREEN = { snowLine: 9000, spring: 0, autumn: 0, winter: 0 };

const look = (from, to, share) => Object.fromEntries(['snowLine', 'spring', 'autumn', 'winter']
  .map(key => [key, from[key] + (to[key] - from[key]) * share]));

/** A season chosen by name, otherwise the one of the date, changing gradually; reversed in the south. */
export function seasonAt(date, latitude, name) {
  if (Object.hasOwn(SEASONS, name)) return look(SEASONS[name], SEASONS[name], 0);
  const year = 365.25;
  let day = (date - Date.UTC(date.getUTCFullYear(), 0, 1)) / 86400000;
  if (latitude < 0) day = (day + year / 2) % year;
  const list = Object.values(SEASONS);
  const next = list.findIndex(season => season.day > day);
  const to = list[next < 0 ? 0 : next];
  const from = list[(next < 0 ? list.length : next || list.length) - 1];
  const length = (to.day - from.day + year) % year;
  return look(from, to, ((day - from.day + year) % year) / length);
}
