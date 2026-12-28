// The moment the picture shows: now, or a time of day chosen by hand, on today's date.
import { sunPosition } from './astro.js';

const HOUR = 3600000;

// The first moment of the morning, or the last of the afternoon, with the Sun at least this high.
const HIGH_ENOUGH = { dawn: [-2, 1], morning: [15, 1], sunset: [1, -1] };
// Hours from the middle of the solar day.
const FROM_NOON = { noon: 0, afternoon: 3, night: 12 };

/**
 * How far the day or the night of this moment has passed, 0..1, from sunrise to sunset or back. Null where the
 * Sun does not cross the horizon within a day.
 */
export function arcAt(date, latitude, longitude) {
  const isDay = time => sunPosition(new Date(time), latitude, longitude).altitude > 0;
  const day = isDay(date.getTime());
  const STEP = 5 * 60000;
  const until = direction => {
    for (let time = date.getTime(); Math.abs(time - date.getTime()) <= 24 * HOUR; time += direction * STEP) {
      if (isDay(time) !== day) return time;
    }
    return null;
  };
  const [from, to] = [until(-1), until(1)];
  return from === null || to === null ? null : { day, progress: (date.getTime() - from) / (to - from) };
}

export function momentAt(name, now, latitude, longitude) {
  const clock = /^(\d{1,2}):(\d{2})$/.exec(name ?? '');
  if (clock && clock[1] < 24 && clock[2] < 60) return new Date(new Date(now).setHours(clock[1], clock[2], 0, 0));

  if (!(name in HIGH_ENOUGH) && !(name in FROM_NOON)) return now;
  const noon = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12) - (longitude / 15) * HOUR;
  if (name in FROM_NOON) return new Date(noon + FROM_NOON[name] * HOUR);

  const [altitude, direction] = HIGH_ENOUGH[name];
  for (let minutes = -720; minutes <= 0; minutes += 5) {
    const date = new Date(noon + direction * minutes * 60000);
    if (sunPosition(date, latitude, longitude).altitude >= altitude) return date;
  }
  return new Date(noon); // Polar night: the Sun never gets there.
}
