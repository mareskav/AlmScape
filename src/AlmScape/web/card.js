// The forecast card in a corner of the wallpaper: plain HTML over the picture, redrawn when its data change
// and as the hours pass.

import { icon } from './icons.js';
import { SOURCES, toOpenMeteo } from './providers.js';

// WMO weather codes: the highest code of each group, its picture and name.
const CONDITIONS = [
  [0, 'clear', 'Clear'], [2, 'partly', 'Partly cloudy'], [3, 'cloudy', 'Overcast'], [48, 'fog', 'Fog'], [57, 'drizzle', 'Drizzle'],
  [67, 'rain', 'Rain'], [77, 'snow', 'Snow'], [82, 'rain', 'Showers'], [86, 'snow', 'Snow showers'], [99, 'thunder', 'Thunderstorm'],
];
const NIGHT = { clear: 'night', partly: 'night-partly' };

// What the card says in other languages than English, whose text is the key: in the order of SAYS.
const SAYS = ['Clear', 'Partly cloudy', 'Overcast', 'Fog', 'Drizzle', 'Rain', 'Snow', 'Showers', 'Snow showers', 'Thunderstorm',
  'Feels like', 'Wind', 'Humidity', 'humidity', 'Sensor', 'silent since'];
export const WORDS = {
  cs: ['Jasno', 'Polojasno', 'Zataženo', 'Mlha', 'Mrholení', 'Déšť', 'Sněžení', 'Přeháňky', 'Sněhové přeháňky', 'Bouřka',
    'Pocitově', 'Vítr', 'Vlhkost', 'vlhkost', 'Čidlo', 'neozývá se od'],
  de: ['Klar', 'Wolkig', 'Bedeckt', 'Nebel', 'Nieselregen', 'Regen', 'Schneefall', 'Schauer', 'Schneeschauer', 'Gewitter',
    'Gefühlt', 'Wind', 'Luftfeuchte', 'Luftfeuchte', 'Sensor', 'still seit'],
  es: ['Despejado', 'Parcialmente nublado', 'Cubierto', 'Niebla', 'Llovizna', 'Lluvia', 'Nieve', 'Chubascos', 'Chubascos de nieve', 'Tormenta',
    'Sensación', 'Viento', 'Humedad', 'humedad', 'Sensor', 'sin datos desde'],
  fr: ['Dégagé', 'Partiellement nuageux', 'Couvert', 'Brouillard', 'Bruine', 'Pluie', 'Neige', 'Averses', 'Averses de neige', 'Orage',
    'Ressenti', 'Vent', 'Humidité', 'humidité', 'Capteur', 'muet depuis'],
  pl: ['Bezchmurnie', 'Częściowe zachmurzenie', 'Pochmurno', 'Mgła', 'Mżawka', 'Deszcz', 'Śnieg', 'Przelotne opady', 'Przelotny śnieg', 'Burza',
    'Odczuwalna', 'Wiatr', 'Wilgotność', 'wilgotność', 'Czujnik', 'milczy od'],
};
const translate = (english, language) => WORDS[language]?.[SAYS.indexOf(english)] ?? english;

export function condition(code, night = false) {
  const [, picture, name] = CONDITIONS.find(([last]) => code <= last) ?? CONDITIONS[2];
  return { icon: (night && NIGHT[picture]) || picture, name };
}

const HOUR = 3600000;
const DAY = 24 * HOUR;
const LOCALES = { cs: 'cs-CZ', de: 'de-DE', es: 'es-ES', fr: 'fr-FR', pl: 'pl-PL' };
const locale = language => LOCALES[language] ?? 'en-GB';
// With a real minus sign, which a hyphen is too short for at a glance.
const decimal = (value, digits, language) => value.toLocaleString(locale(language),
  { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false, signDisplay: 'negative' }).replace('-', '−');
const degrees = value => (Number.isFinite(value) ? `${decimal(value, 0)}°` : '–');
const percent = value => (value >= 10 ? `${Math.round(value)} %` : '');
const weekday = (date, language) => new Date(Date.parse(date.slice(0, 10)))
  .toLocaleDateString(locale(language), { weekday: 'short', timeZone: 'UTC' });
// Blue at -10 °C, teal at freezing, green at 10 °C, yellow at 20 °C and orange from 30 °C.
const colour = value => `hsl(${Math.round(220 - 4.6 * Math.min(40, Math.max(0, value + 10)))} 75% 66%)`;

/** The bars of the days' temperatures on a scale all the days share, in percent of its width. */
function barsOf(lows, highs) {
  const known = [...lows, ...highs].filter(Number.isFinite);
  const [least, most] = [Math.min(...known), Math.max(...known)];
  const at = value => Math.round((100 * (value - least)) / Math.max(1, most - least));
  return lows.map((low, i) => (Number.isFinite(low) && Number.isFinite(highs[i])
    ? { start: at(low), end: 100 - at(highs[i]), colours: [colour(low), colour(highs[i])] } : null));
}

/**
 * What the card shows of an Open-Meteo forecast with "current", "hourly" and "daily" blocks, their times being
 * those of the place. `now` is in milliseconds, `language` is two letters, such as "cs". `layout` is "hours" for the
 * coming day hour by hour, "days" for the next days, and anything else for the coming day by three hours and the days.
 */
export function forecastOf({ utc_offset_seconds: offset = 0, current, hourly, daily }, now, language, layout) {
  const weather = (code, night) => {
    const { icon, name } = condition(code, night);
    return { icon, name: translate(name, language) };
  };
  // The time of the place, written as if it were UTC.
  const local = new Date(now + offset * 1000).toISOString();
  const later = hourly.time.map((time, i) => ({ time, i })).filter(({ time }) => time > local.slice(0, 16));
  // Sources differ in how far apart their hours are; the card shows them about three hours apart, or each.
  const everyHour = layout === 'hours';
  const end = new Date(now + offset * 1000 + DAY).toISOString().slice(0, 16);
  const spacing = later.length > 1 ? Date.parse(later[1].time) - Date.parse(later[0].time) : HOUR;
  const step = Math.max(1, Math.round(((everyHour ? 1 : 3) * HOUR) / spacing));
  const hours = layout === 'days' ? [] : later.filter(({ time }, at) => at % step === 0 && time <= end);
  const days = everyHour ? []
    : daily.time.map((date, i) => ({ date, i })).filter(({ date }) => date > local.slice(0, 10)).slice(0, 5);
  const bars = barsOf(days.map(({ i }) => daily.temperature_2m_min[i]), days.map(({ i }) => daily.temperature_2m_max[i]));
  return {
    now: {
      ...weather(current.weather_code, current.is_day === 0),
      temperature: degrees(current.temperature_2m),
      feels: degrees(current.apparent_temperature),
      humidity: Math.round(current.relative_humidity_2m),
      wind: Math.round(current.wind_speed_10m),
    },
    hours: hours.map(({ time, i }, at) => {
      // The first hour of another day says which day it is; midnight needs no more than that.
      const newDay = time.slice(0, 10) !== (hours[at - 1]?.time ?? local).slice(0, 10);
      const clock = time.slice(11, 16).replace(':00', '');
      return {
        label: newDay ? `${weekday(time, language)}${clock === '00' ? '' : ` ${clock}`}` : clock,
        newDay,
        ...weather(hourly.weather_code[i], hourly.is_day?.[i] === 0),
        temperature: degrees(hourly.temperature_2m[i]),
        value: hourly.temperature_2m[i],
        rain: percent(hourly.precipitation_probability?.[i]),
      };
    }),
    days: days.map(({ date, i }, at) => ({
      label: weekday(date, language),
      ...weather(daily.weather_code[i]),
      high: degrees(daily.temperature_2m_max[i]),
      low: degrees(daily.temperature_2m_min[i]),
      bar: bars[at],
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
      ? null : decimal(Number(value), digits, language));
    const temperature = number(reading.teplota, 1);
    const humidity = number(reading.vlhkost, 0);
    const pressure = number(reading.tlak, 0);
    const unit = reading.tlak_jednotka || 'hPa';
    const age = now - Date.parse(time);
    return {
      name: String(reading.nadpis || reading.umisteni || translate('Sensor', language)),
      temperature: temperature === null ? '–' : `${temperature} ${reading.teplota_jednotka || '°C'}`,
      values: [
        humidity > 0 && `${translate('humidity', language)} ${humidity} ${reading.vlhkost_jednotka || '%'}`,
        // TMEP has no field of its own for CO2; it comes as a pressure in ppm.
        pressure > 0 && (unit === 'ppm' ? `CO₂ ${pressure} ppm` : `${pressure} ${unit}`),
      ].filter(Boolean),
      // An hour of some earlier day would look like one of today.
      silentSince: !(age > SILENT) ? '' : age < DAY ? time.slice(11, 16)
        : new Date(time).toLocaleDateString(locale(language), { day: 'numeric', month: 'numeric' }),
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

const buildSensors = (sensors, language) => element('div', 'sensors', ...sensors.map(sensor =>
  element('div', sensor.silentSince ? 'silent' : '', element('span', 'name', sensor.name),
    element('b', '', sensor.temperature),
    // What a silent sensor measured besides the temperature gives way to since when it is silent.
    element('span', 'values', ...(sensor.silentSince
      ? [`${translate('silent since', language)} ${sensor.silentSince}`]
      : sensor.values.map(value => element('span', '', value)))))));

/** The line of the temperatures of a row of hours, each point above the middle of its column. */
function buildCurve(hours) {
  const known = hours.map(({ value }) => value).filter(Number.isFinite);
  if (hours.length < 2 || known.length < hours.length) return [];
  const [least, most] = [Math.min(...known), Math.max(...known)];
  // At least five degrees from the top to the bottom, so a still night does not look like a mountain range.
  const span = Math.max(5, most - least);
  const points = known.map((value, i) => `${(100 * (i + 0.5)) / known.length},${(3 + (24 * ((least + most + span) / 2 - value)) / span).toFixed(1)}`);
  const holder = element('div', 'curve');
  holder.style.padding = '0';
  // Numbers only, computed here.
  holder.innerHTML = '<svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">'
    + `<polyline points="${points.join(' ')}" vector-effect="non-scaling-stroke"/></svg>`;
  return [holder];
}

function buildBar(bar) {
  const track = element('span', 'track');
  if (bar) {
    const fill = element('span');
    fill.style.inset = `0 ${bar.end}% 0 ${bar.start}%`;
    fill.style.background = `linear-gradient(90deg, ${bar.colours})`;
    track.append(fill);
  }
  return track;
}

function buildHours(hours) {
  const column = hour => element('div', '',
    element('span', hour.newDay ? 'new-day' : 'hour', hour.label), icon(hour.icon),
    element('b', '', hour.temperature), element('span', 'rain', hour.rain));
  // One row of hours has room for the line of their temperatures; a day hour by hour is three rows without it.
  return element('div', 'panel', element('div', 'hours', ...hours.map(column)), ...(hours.length <= 8 ? buildCurve(hours) : []));
}

function buildForecast({ now, hours, days }, place, language) {
  const fact = (name, value) => element('span', '', `${translate(name, language)} `, element('b', '', value));
  return [
    element('div', 'now',
      element('span', 'about', element('b', '', place), element('span', 'temperature', now.temperature), element('span', '', now.name)),
      icon(now.icon),
      element('span', 'facts', fact('Feels like', now.feels), fact('Wind', `${now.wind} km/h`), fact('Humidity', `${now.humidity} %`))),
    ...(hours.length ? [buildHours(hours)] : []),
    ...(days.length ? [element('div', 'panel days', ...days.map(day => element('div', '',
      element('span', '', day.label), icon(day.icon), element('span', 'rain', day.rain),
      element('span', 'low', day.low), buildBar(day.bar), element('b', '', day.high))))] : []),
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
  card.replaceChildren(
    ...(coming ? buildForecast(coming, place, language) : place ? [element('div', 'place', place)] : []),
    ...(sensors.length ? [buildSensors(sensorsOf(sensors, Date.now(), language), language)] : []),
    // Whose forecast it is: the sources ask to be named.
    ...(coming && SOURCES[forecast.provider] ? [element('div', 'source', SOURCES[forecast.provider])] : []));
}

/** {corner: "off" or "top-right" and the like, place, inset: {top, right, bottom, left},
 * forecast: {provider, body}, sensors, language, layout}. */
export function showCard(message) {
  shown = message;
  clearInterval(timer);
  timer = setInterval(draw, HOUR / 12);
  draw();
}
