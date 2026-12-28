// The forecast card in a corner of the wallpaper: plain HTML over the picture, redrawn when its data change
// and as the hours pass.

// WMO weather codes: the highest code of each group, its picture and name.
const CONDITIONS = [
  [0, '☀️', 'Clear'], [2, '🌤️', 'Partly cloudy'], [3, '☁️', 'Overcast'], [48, '🌫️', 'Fog'], [57, '🌦️', 'Drizzle'],
  [67, '🌧️', 'Rain'], [77, '🌨️', 'Snow'], [82, '🌧️', 'Showers'], [86, '🌨️', 'Snow showers'], [99, '⛈️', 'Thunderstorm'],
];

export function condition(code, night = false) {
  const [, icon, name] = CONDITIONS.find(([last]) => code <= last) ?? CONDITIONS[2];
  return { icon: night && code <= 2 ? '🌙' : icon, name };
}

const HOUR = 3600000;
const degrees = value => (Number.isFinite(value) ? `${Math.round(value)}°` : '–');
const percent = value => (value >= 10 ? `${Math.round(value)} %` : '');

/**
 * What the card shows of an Open-Meteo forecast with "current", "hourly" and "daily" blocks, their times being
 * those of the place. `now` is in milliseconds.
 */
export function forecastOf({ utc_offset_seconds: offset = 0, current, hourly, daily }, now) {
  // The time of the place, written as if it were UTC.
  const local = new Date(now + offset * 1000).toISOString();
  const later = hourly.time.map((time, i) => ({ time, i })).filter(({ time }) => time > local.slice(0, 16));
  return {
    now: {
      ...condition(current.weather_code, current.is_day === 0),
      temperature: degrees(current.temperature_2m),
      feels: degrees(current.apparent_temperature),
      humidity: Math.round(current.relative_humidity_2m),
      wind: Math.round(current.wind_speed_10m),
    },
    // The next hour and every third one after it.
    hours: later.filter((_, at) => at % 3 === 0).slice(0, 4).map(({ time, i }) => {
      const hour = Number(time.slice(11, 13));
      return {
        label: time.slice(11, 16),
        ...condition(hourly.weather_code[i], hourly.is_day?.[i] === 0),
        temperature: degrees(hourly.temperature_2m[i]),
        rain: percent(hourly.precipitation_probability?.[i]),
        hour,
      };
    }),
    days: daily.time.map((date, i) => ({ date, i })).filter(({ date }) => date > local.slice(0, 10)).slice(0, 3)
      .map(({ date, i }) => ({
        label: new Date(Date.parse(date)).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }),
        ...condition(daily.weather_code[i]),
        high: degrees(daily.temperature_2m_max[i]),
        low: degrees(daily.temperature_2m_min[i]),
        rain: percent(daily.precipitation_probability_max?.[i]),
      })),
  };
}

const element = (tag, className, ...children) => {
  const made = document.createElement(tag);
  if (className) made.className = className;
  // Text only, never markup: the data come from the network.
  made.append(...children);
  return made;
};

function build(place, { now, hours, days }) {
  return [
    element('div', 'place', place),
    element('div', 'now',
      element('span', 'icon', now.icon),
      element('span', 'temperature', now.temperature),
      element('span', 'about', element('b', '', now.name),
        element('span', '', `Feels like ${now.feels}`),
        element('span', '', `Wind ${now.wind} km/h · ${now.humidity} %`))),
    element('div', 'hours', ...hours.map(hour => element('div', '',
      element('span', '', hour.label), element('span', 'icon', hour.icon),
      element('b', '', hour.temperature), element('span', 'rain', hour.rain)))),
    element('div', 'days', ...days.map(day => element('div', '',
      element('span', 'day', day.label), element('span', 'icon', day.icon), element('span', 'rain', day.rain),
      element('span', 'low', day.low), element('b', '', day.high)))),
  ];
}

let shown = null;
let timer = 0;

function draw() {
  const card = document.getElementById('card');
  const { corner, place, inset = {}, forecast } = shown;
  card.hidden = !forecast || corner === 'off';
  if (card.hidden) return;
  const [vertical, horizontal] = corner.split('-');
  card.style.inset = 'auto';
  // Clear of the taskbar, which the host measures in screen pixels.
  for (const side of [vertical, horizontal]) {
    card.style[side] = `calc(2.5vh + ${(inset[side] ?? 0) / devicePixelRatio}px)`;
  }
  card.replaceChildren(...build(place, forecastOf(forecast, Date.now())));
}

/** {corner: "off" or "top-right" and the like, place, inset: {top, right, bottom, left}, forecast}. */
export function showCard(message) {
  shown = message;
  clearInterval(timer);
  timer = setInterval(draw, HOUR / 12);
  draw();
}
