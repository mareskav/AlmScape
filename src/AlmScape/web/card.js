// The forecast card in a corner of the wallpaper: plain HTML over the picture, redrawn when its data change
// and as the hours pass.

import { SOURCES, toOpenMeteo } from './providers.js';

// WMO weather codes: the highest code of each group, its picture and name.
const CONDITIONS = [
  [0, '☀️', 'Clear'], [2, '🌤️', 'Partly cloudy'], [3, '☁️', 'Overcast'], [48, '🌫️', 'Fog'], [57, '🌦️', 'Drizzle'],
  [67, '🌧️', 'Rain'], [77, '🌨️', 'Snow'], [82, '🌧️', 'Showers'], [86, '🌨️', 'Snow showers'], [99, '⛈️', 'Thunderstorm'],
];

// Czech for what the card says; the English text is the key.
const CZECH = {
  Clear: 'Jasno', 'Partly cloudy': 'Polojasno', Overcast: 'Zataženo', Fog: 'Mlha', Drizzle: 'Mrholení', Rain: 'Déšť',
  Snow: 'Sněžení', Showers: 'Přeháňky', 'Snow showers': 'Sněhové přeháňky', Thunderstorm: 'Bouřka',
  'Feels like': 'Pocitově', Wind: 'Vítr', Sensor: 'Čidlo', 'silent since': 'neozývá se od',
};
const translate = (english, language) => (language === 'cs' && CZECH[english]) || english;

export function condition(code, night = false) {
  const [, icon, name] = CONDITIONS.find(([last]) => code <= last) ?? CONDITIONS[2];
  return { icon: night && code <= 2 ? '🌙' : icon, name };
}

const HOUR = 3600000;
const degrees = value => (Number.isFinite(value) ? `${Math.round(value)}°` : '–');
const percent = value => (value >= 10 ? `${Math.round(value)} %` : '');

/**
 * What the card shows of an Open-Meteo forecast with "current", "hourly" and "daily" blocks, their times being
 * those of the place. `now` is in milliseconds, `language` is "cs" or anything else for English. `layout` is "hours" for the
 * coming day hour by hour, "days" for the next days, and anything else for a few hours and the days.
 */
export function forecastOf({ utc_offset_seconds: offset = 0, current, hourly, daily }, now, language, layout) {
  const weather = (code, night) => {
    const { icon, name } = condition(code, night);
    return { icon, name: translate(name, language) };
  };
  // The time of the place, written as if it were UTC.
  const local = new Date(now + offset * 1000).toISOString();
  const later = hourly.time.map((time, i) => ({ time, i })).filter(({ time }) => time > local.slice(0, 16));
  // Sources differ in how far apart their hours are; the card shows them about three hours apart,
  // or each of those in the coming day.
  const wholeDay = layout === 'hours';
  const end = new Date(now + offset * 1000 + 24 * HOUR).toISOString().slice(0, 16);
  const spacing = later.length > 1 ? Date.parse(later[1].time) - Date.parse(later[0].time) : HOUR;
  const step = Math.max(1, Math.round(((wholeDay ? 1 : 3) * HOUR) / spacing));
  return {
    now: {
      ...weather(current.weather_code, current.is_day === 0),
      temperature: degrees(current.temperature_2m),
      feels: degrees(current.apparent_temperature),
      humidity: Math.round(current.relative_humidity_2m),
      wind: Math.round(current.wind_speed_10m),
    },
    hours: (layout === 'days' ? [] : later.filter(({ time }, at) => at % step === 0 && time <= end)
      .slice(0, wholeDay ? 24 : 4)).map(({ time, i }) => {
      const hour = Number(time.slice(11, 13));
      return {
        label: time.slice(11, 16),
        ...weather(hourly.weather_code[i], hourly.is_day?.[i] === 0),
        temperature: degrees(hourly.temperature_2m[i]),
        rain: percent(hourly.precipitation_probability?.[i]),
        hour,
      };
    }),
    days: (wholeDay ? [] : daily.time.map((date, i) => ({ date, i })).filter(({ date }) => date > local.slice(0, 10)).slice(0, 5))
      .map(({ date, i }) => ({
        label: new Date(Date.parse(date)).toLocaleDateString(language === 'cs' ? 'cs-CZ' : 'en-GB', { weekday: 'short', timeZone: 'UTC' }),
        ...weather(daily.weather_code[i]),
        high: degrees(daily.temperature_2m_max[i]),
        low: degrees(daily.temperature_2m_min[i]),
        rain: percent(daily.precipitation_probability_max?.[i]),
      })),
  };
}

// A sensor sends every few minutes; one silent for longer than this has its time shown.
const SILENT = HOUR;

/** What the card shows of the readings of TMEP sensors, as their JSON export gives them. */
export function sensorsOf(readings, now, language) {
  return readings.map(reading => {
    // TMEP writes the time of the sensor's place, taken to be the computer's.
    const time = String(reading.cas ?? '').replace(' ', 'T');
    const number = (value, digits) => (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))
      ? null : Number(value).toFixed(digits));
    const temperature = number(reading.teplota, 1);
    const humidity = number(reading.vlhkost, 0);
    const pressure = number(reading.tlak, 0);
    const unit = reading.tlak_jednotka || 'hPa';
    return {
      name: String(reading.nadpis || reading.umisteni || translate('Sensor', language)),
      temperature: temperature === null ? '–' : `${temperature} ${reading.teplota_jednotka || '°C'}`,
      values: [
        humidity > 0 && `${humidity} ${reading.vlhkost_jednotka || '%'}`,
        // TMEP has no field of its own for CO2; it comes as a pressure in ppm.
        pressure > 0 && (unit === 'ppm' ? `CO₂ ${pressure} ppm` : `${pressure} ${unit}`),
      ].filter(Boolean).join(' · '),
      silentSince: now - Date.parse(time) > SILENT ? time.slice(11, 16) : '',
    };
  });
}

const element = (tag, className, ...children) => {
  const made = document.createElement(tag);
  if (className) made.className = className;
  // Text only, never markup: the data come from the network.
  made.append(...children);
  return made;
};

function buildSensors(sensors, language) {
  if (!sensors.length) return [];
  return [element('div', 'sensors', ...sensors.map(sensor => element('div', sensor.silentSince ? 'silent' : '',
    element('span', 'name', sensor.name), element('span', 'values', sensor.values), element('b', '', sensor.temperature),
    ...(sensor.silentSince ? [element('span', 'since', `${translate('silent since', language)} ${sensor.silentSince}`)] : []))))];
}

function buildForecast({ now, hours, days }, language) {
  return [
    element('div', 'now',
      element('span', 'icon', now.icon),
      element('span', 'temperature', now.temperature),
      element('span', 'about', element('b', '', now.name),
        element('span', '', `${translate('Feels like', language)} ${now.feels}`),
        element('span', '', `${translate('Wind', language)} ${now.wind} km/h · ${now.humidity} %`))),
    ...(hours.length ? [element('div', 'hours', ...hours.map(hour => element('div', '',
      element('span', '', hour.label), element('span', 'icon', hour.icon),
      element('b', '', hour.temperature), element('span', 'rain', hour.rain))))] : []),
    ...(days.length ? [element('div', 'days', ...days.map(day => element('div', '',
      element('span', 'day', day.label), element('span', 'icon', day.icon), element('span', 'rain', day.rain),
      element('span', 'low', day.low), element('b', '', day.high))))] : []),
  ];
}

let shown = null;
let timer = 0;

// The forecast as it stands now; one a source sent in an unexpected shape is left out.
function read(forecast, now, language, layout) {
  const body = forecast && toOpenMeteo(forecast.provider, forecast.body, now);
  try {
    return body ? forecastOf(body, now, language, layout) : null;
  } catch {
    return null;
  }
}

function draw() {
  const card = document.getElementById('card');
  const { corner, place, inset = {}, forecast, sensors = [], language, layout } = shown;
  const coming = read(forecast, Date.now(), language, layout);
  card.hidden = (!coming && !sensors.length) || corner === 'off';
  if (card.hidden) return;
  const [vertical, horizontal] = corner.split('-');
  card.style.inset = 'auto';
  // Clear of the taskbar, which the host measures in screen pixels.
  for (const side of [vertical, horizontal]) {
    card.style[side] = `calc(2.5vh + ${(inset[side] ?? 0) / devicePixelRatio}px)`;
  }
  card.replaceChildren(element('div', 'place', place),
    ...(coming ? buildForecast(coming, language) : []),
    ...buildSensors(sensorsOf(sensors, Date.now(), language), language),
    element('div', 'source', (coming && SOURCES[forecast.provider]) || ''));
}

/** {corner: "off" or "top-right" and the like, place, inset: {top, right, bottom, left},
 * forecast: {provider, body}, sensors, language, layout}. */
export function showCard(message) {
  shown = message;
  clearInterval(timer);
  timer = setInterval(draw, HOUR / 12);
  draw();
}
