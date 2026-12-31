import { toOpenMeteo } from './providers.js';

// What the renderer needs to know about the weather. Amounts are 0..1, ground is lying snow, wind and its gusts are km/h, from is the direction it blows from.
const make = values => {
  const weather = { cloud: 0.3, low: 0, high: 0, fog: 0, rain: 0, snow: 0, storm: 0, ground: 0, wind: 6, from: 270, ...values };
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
  // By layers, where the source gives them: low and middle cloud close the sky, the high one only veils it.
  const [low, mid, high] = ['low', 'mid', 'high'].map(layer => current[`cloud_cover_${layer}`]);
  const layered = [low, mid, high].every(Number.isFinite);
  const cloud = clamp(layered
    ? Math.max(1 - (1 - low / 100) * (1 - mid / 100), 0.35 * high / 100)
    : number(current.cloud_cover, FAIR.cloud * 100) / 100);
  // Rising air cools by about 8 °C a kilometre closer to its dew point: the cloud begins where they meet.
  const spread = current.temperature_2m - current.dew_point_2m;
  return make({
    // °C where you are; left out when the report has none, and then the season alone says about the ice.
    ...(Number.isFinite(current.temperature_2m) && { temperature: current.temperature_2m }),
    cloud: rain || snow ? Math.max(cloud, 0.8) : cloud,
    ...(layered && { low: clamp(low / 100), high: clamp(high / 100) }),
    // Metres above the ground.
    ...(layered && Number.isFinite(spread) && { lift: Math.max(125 * spread, 100) }),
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

/** [metres above sea level of the low cloud's base, how much of the land above it is lost in it] over ground that high. */
export const deck = ({ low, lift }, ground) => (lift === undefined ? [0, 0] : [ground + lift, smoothstep(0.25, 0.9, low)]);

/** A message of the host: {mode: "live", provider, body} with the answer of the source, or {mode: "rain"}. */
export const fromMessage = ({ mode, provider, body }, now = Date.now()) => (mode === 'live'
  ? fromOpenMeteo(toOpenMeteo(provider, body, now)?.current)
  : PRESETS[mode] ?? FAIR);

/** How much of a lake is frozen, 0..1: by the temperature, and without one in winter only, on low lakes hardly ever. */
export const frozen = ({ temperature }, winter, level) => (Number.isFinite(temperature)
  ? clamp((1 - temperature) / 9)
  : winter * smoothstep(600, 1350, level));

/** How much people heat, 0..1: a little from 13 °C down, all of them in a hard frost; without a temperature in winter only. */
export const heating = ({ temperature }, winter) => (Number.isFinite(temperature) ? clamp((13 - temperature) / 16) : 0.75 * winter);

/** How fast the sails of a windmill turn, in radians a second: they stand in a calm and turn 20 times a minute in a strong wind. */
export const sailSpeed = ({ wind }) => 2.1 * clamp((wind - 5) / 45) ** 0.75;

/** The swell of the sea, 0..1: never quite 0, long and low in a calm and as high as it gets in a storm. */
export const swell = ({ wind, gust }) => clamp(0.05 + (wind + 0.3 * Math.max(gust - wind, 0)) / 62);

/** Torn cloud around the mountains, 0..1: it needs damp air (a cloud base near the ground, rain, snow or a fine
 *  morning), and a grey sky alone brings hardly any; dense fog hides it. */
export const rags = ({ cloud, fog, rain, snow, lift }, sun) => {
  // The Sun still in the east tells a morning from a winter noon, when it stands just as low.
  const morning = Math.exp(-(((sun.altitude - 8) / 14) ** 2)) * smoothstep(180, 150, sun.azimuth) * (1 - 0.8 * cloud);
  const falling = Math.max(rain, snow);
  const damp = Math.max(falling, morning, lift === undefined ? 0 : smoothstep(600, 150, lift));
  return clamp(0.05 + 0.15 * cloud + damp * (0.35 + 0.65 * cloud) + 0.3 * falling) * (1 - 0.7 * fog);
};

/** Wind across the picture in km/h, positive to the right, for a camera looking towards `heading`. */
export const crosswind = ({ wind, from }, heading) => -wind * Math.sin(((from - heading) * Math.PI) / 180);
