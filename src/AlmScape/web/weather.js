import { toOpenMeteo } from './providers.js';

// What the renderer needs to know about the weather. Amounts are 0..1, ground is lying snow, wind and its gusts are km/h, from is the direction it blows from.
const make = values => {
  const weather = { cloud: 0.3, fog: 0, rain: 0, snow: 0, storm: 0, ground: 0, wind: 6, from: 270, ...values };
  weather.gust = Math.max(values.gust ?? 0, weather.wind);
  return weather;
};

// Used when there is no current report.
export const FAIR = make({});

// The choices of the tray menu besides live weather.
export const PRESETS = {
  clear: make({ cloud: 0.05 }),
  cloudy: make({ cloud: 0.6 }),
  overcast: make({ cloud: 1 }),
  fog: make({ cloud: 0.7, fog: 0.85 }),
  rain: make({ cloud: 0.95, fog: 0.1, rain: 0.6 }),
  snow: make({ cloud: 0.9, fog: 0.2, snow: 0.6, ground: 0.7 }),
  storm: make({ cloud: 1, fog: 0.1, rain: 1, storm: 1, wind: 35, gust: 60 }),
};

// WMO weather codes of precipitation, with how hard it comes down when the report has no amount.
const RAIN = { 51: 0.15, 53: 0.25, 55: 0.35, 56: 0.2, 57: 0.35, 61: 0.35, 63: 0.6, 65: 1, 66: 0.35, 67: 0.8,
  80: 0.4, 81: 0.65, 82: 1, 95: 0.75, 96: 0.85, 99: 1 };
const SNOW = { 71: 0.3, 73: 0.6, 75: 1, 77: 0.2, 85: 0.5, 86: 1 };

const clamp = value => Math.min(Math.max(value, 0), 1);
const smoothstep = (from, to, value) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const number = (value, fallback) => (Number.isFinite(value) ? value : fallback);

// How hard it comes down, 0..1, from what fell in the report's interval of so many seconds. The square root keeps a
// drizzle visible; full is the amount per hour that looks as heavy as the picture gets.
const intensity = (amount, seconds, full, fromCode) => (amount > 0
  ? Math.max(Math.sqrt(clamp((amount * 3600) / (seconds * full))), 0.15)
  : fromCode);

/** The "current" block of an Open-Meteo forecast. */
export function fromOpenMeteo(current) {
  if (!current) return FAIR;
  const code = current.weather_code;
  const seconds = number(current.interval, 900);
  // The code says what falls, the amounts how much: millimetres of water and centimetres of snow.
  const water = number(current.rain, 0) + number(current.showers, 0);
  const rain = RAIN[code] ? intensity(water, seconds, 8, RAIN[code]) : 0;
  const snow = SNOW[code] ? intensity(number(current.snowfall, 0), seconds, 3, SNOW[code]) : 0;
  const fogCode = code === 45 || code === 48 ? 0.85 : 0;
  const murk = clamp(1 - number(current.visibility, 100000) / 5000);
  const cloud = clamp(number(current.cloud_cover, FAIR.cloud * 100) / 100);
  return make({
    // °C where you are; left out when the report has none, and then the season alone says about the ice.
    ...(Number.isFinite(current.temperature_2m) && { temperature: current.temperature_2m }),
    cloud: rain || snow ? Math.max(cloud, 0.8) : cloud,
    fog: Math.max(fogCode, murk),
    rain,
    snow,
    storm: code >= 95 ? 1 : 0,
    // Metres of lying snow; 10 cm cover the land.
    ground: clamp(number(current.snow_depth, 0) / 0.1),
    wind: number(current.wind_speed_10m, FAIR.wind),
    from: number(current.wind_direction_10m, FAIR.from),
    gust: number(current.wind_gusts_10m, 0),
  });
}

/** A message of the host: {mode: "live", provider, body} with the answer of the source, or {mode: "rain"}. */
export const fromMessage = ({ mode, provider, body }, now = Date.now()) => (mode === 'live'
  ? fromOpenMeteo(toOpenMeteo(provider, body, now)?.current)
  : PRESETS[mode] ?? FAIR);

/** How much of a lake is frozen, 0..1: by the temperature, and without one in winter only, on low lakes hardly ever. */
export const frozen = ({ temperature }, winter, level) => (Number.isFinite(temperature)
  ? clamp((1 - temperature) / 9)
  : winter * smoothstep(600, 1350, level));

/** How fast the sails of a windmill turn, in radians a second: they stand in a calm and turn 20 times a minute in a strong wind. */
export const sailSpeed = ({ wind }) => 2.1 * clamp((wind - 5) / 45) ** 0.75;

/** The swell of the sea, 0..1: never quite 0, long and low in a calm and as high as it gets in a storm. */
export const swell = ({ wind, gust }) => clamp(0.05 + (wind + 0.3 * Math.max(gust - wind, 0)) / 62);

/** Torn cloud around the mountains, 0..1: it comes with clouds and rain, and rises on fine mornings; dense fog hides it. */
export const rags = ({ cloud, fog, rain, snow }, sun) => {
  const morning = sun.azimuth < 180 ? Math.exp(-(((sun.altitude - 8) / 14) ** 2)) : 0;
  return clamp(0.15 + 0.75 * smoothstep(0.15, 0.9, cloud) + 0.3 * Math.max(rain, snow) + 0.35 * morning) * (1 - 0.7 * fog);
};

/** Wind across the picture in km/h, positive to the right, for a camera looking towards `heading`. */
export const crosswind = ({ wind, from }, heading) => -wind * Math.sin(((from - heading) * Math.PI) / 180);
