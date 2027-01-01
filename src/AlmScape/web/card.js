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
  'Feels like', 'Wind', 'Humidity', 'Pressure', 'Sensor', 'silent since'];
export const WORDS = {
  cs: ['Jasno', 'Polojasno', 'Zataženo', 'Mlha', 'Mrholení', 'Déšť', 'Sněžení', 'Přeháňky', 'Sněhové přeháňky', 'Bouřka',
    'Pocitově', 'Vítr', 'Vlhkost', 'Tlak', 'Čidlo', 'neozývá se od'],
  de: ['Klar', 'Wolkig', 'Bedeckt', 'Nebel', 'Nieselregen', 'Regen', 'Schneefall', 'Schauer', 'Schneeschauer', 'Gewitter',
    'Gefühlt', 'Wind', 'Luftfeuchte', 'Luftdruck', 'Sensor', 'still seit'],
  es: ['Despejado', 'Parcialmente nublado', 'Cubierto', 'Niebla', 'Llovizna', 'Lluvia', 'Nieve', 'Chubascos', 'Chubascos de nieve', 'Tormenta',
    'Sensación', 'Viento', 'Humedad', 'Presión', 'Sensor', 'sin datos desde'],
  fr: ['Dégagé', 'Partiellement nuageux', 'Couvert', 'Brouillard', 'Bruine', 'Pluie', 'Neige', 'Averses', 'Averses de neige', 'Orage',
    'Ressenti', 'Vent', 'Humidité', 'Pression', 'Capteur', 'muet depuis'],
  pl: ['Bezchmurnie', 'Częściowe zachmurzenie', 'Pochmurno', 'Mgła', 'Mżawka', 'Deszcz', 'Śnieg', 'Przelotne opady', 'Przelotny śnieg', 'Burza',
    'Odczuwalna', 'Wiatr', 'Wilgotność', 'Ciśnienie', 'Czujnik', 'milczy od'],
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
const degrees = value => (Number.isFinite(value) ? `${decimal(value, 0)} °C` : '–');
const percent = value => (Number.isFinite(value) ? `${Math.round(value)} %` : '');
const capital = (word, language) => word.charAt(0).toLocaleUpperCase(locale(language)) + word.slice(1);
const weekday = (date, language, length = 'short') => capital(new Date(Date.parse(date.slice(0, 10)))
  .toLocaleDateString(locale(language), { weekday: length, timeZone: 'UTC' }), language);
/**
 * "Today" and the names of the weekdays after it; the short names where the long ones or that word would not fit
 * a column.
 */
function dayNames(dates, today, language) {
  const long = dates.filter(date => date !== today).every(date => weekday(date, language, 'long').length <= 8);
  const word = new Intl.RelativeTimeFormat(locale(language), { numeric: 'auto' }).format(0, 'day');
  return dates.map(date => (date !== today ? weekday(date, language, long ? 'long' : 'short')
    : word.length <= 8 ? capital(word, language) : weekday(date, language)));
}

/**
 * What the card shows of an Open-Meteo forecast with "current", "hourly" and "daily" blocks, their times being
 * those of the place. `now` is in milliseconds, `language` is two letters, such as "cs". `layout` says how far ahead
 * the card looks: "hours-3" to "hours-5" or "days-3" to "days-5".
 */
export function forecastOf({ utc_offset_seconds: offset = 0, current, hourly, daily }, now, language, layout) {
  const weather = (code, night) => {
    const { icon, name } = condition(code, night);
    return { icon, name: translate(name, language) };
  };
  // The time of the place, written as if it were UTC.
  const local = new Date(now + offset * 1000).toISOString();
  const later = hourly.time.map((time, i) => ({ time, i })).filter(({ time }) => time > local.slice(0, 16));
  const [, unit = 'hours', count = 5] = /^(hours|days)-([345])$/.exec(layout) ?? [];
  // A source with hours further apart than one gives what it has; the labels say which.
  const hours = unit === 'hours' ? later.slice(0, Number(count)) : [];
  const days = unit === 'days'
    ? daily.time.map((date, i) => ({ date, i })).filter(({ date }) => date >= local.slice(0, 10)).slice(0, Number(count)) : [];
  const names = dayNames(days.map(({ date }) => date), local.slice(0, 10), language);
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
      const clock = time.slice(11, 16).replace(/^0/, '');
      return {
        label: newDay ? `${weekday(time, language)}${clock === '0:00' ? '' : ` ${clock}`}` : clock,
        newDay,
        ...weather(hourly.weather_code[i], hourly.is_day?.[i] === 0),
        temperature: degrees(hourly.temperature_2m[i]),
        rain: percent(hourly.precipitation_probability?.[i]),
      };
    }),
    days: days.map(({ date, i }, at) => ({
      label: names[at],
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
export function sensorsOf(readings, now, language, shows = {}) {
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
      temperature: shows.temperature === false ? '' : temperature === null ? '–' : `${temperature} ${reading.teplota_jednotka || '°C'}`,
      values: [
        shows.humidity !== false && humidity > 0 && [translate('Humidity', language), `${humidity} ${reading.vlhkost_jednotka || '%'}`],
        // TMEP has no field of its own for CO2; it comes as a pressure in ppm.
        shows[unit === 'ppm' ? 'co2' : 'pressure'] !== false && pressure > 0 && [unit === 'ppm' ? 'CO₂' : translate('Pressure', language), `${pressure} ${unit}`],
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
    ...(sensor.temperature ? [element('b', '', sensor.temperature)] : []),
    // What a silent sensor measured besides the temperature gives way to since when it is silent.
    element('span', 'values', ...(sensor.silentSince
      ? [element('span', 'since', `${translate('silent since', language)} ${sensor.silentSince}`)]
      // Names in one column and numbers in the next, so both line up.
      : sensor.values.flat().map(text => element('span', '', text)))))));

/** A column to each hour or day: its name, temperatures, picture and chance of rain. */
function buildColumns(entries) {
  const temperatures = entry => (entry.temperature
    ? [element('b', '', entry.temperature)]
    : [element('span', 'low', `${entry.low.replace(' °C', '')} / `), element('b', '', entry.high)]);
  return element('div', 'forecast', ...entries.map(entry => element('div', '',
    element('span', entry.newDay ? 'new-day' : 'label', entry.label), element('span', 'temps', ...temperatures(entry)),
    icon(entry.icon), element('span', 'rain', entry.rain))));
}

// More of them than this would push the forecast off the screen.
const MOST_WARNINGS = 3;

/** The weather warnings in force, the gravest first, each edged in the colour of its level, and whose they are. */
function buildWarnings({ list, source }) {
  const more = list.length - MOST_WARNINGS;
  return element('div', 'warnings',
    ...list.slice(0, MOST_WARNINGS).map(({ event, severity, when }) =>
      element('div', `warning ${String(severity).toLowerCase()}`, element('b', '', event), element('span', '', when))),
    ...(more > 0 ? [element('span', 'more', `+${more}`)] : []),
    ...(source ? [element('span', 'by', source)] : []));
}

function buildForecast({ now, hours, days }, place, language, warnings) {
  const fact = (name, value) => element('span', '', `${translate(name, language)} `, element('b', '', value));
  return [
    element('div', 'now',
      element('span', 'about', element('b', '', place), element('span', 'temperature', now.temperature), element('span', '', now.name)),
      icon(now.icon),
      element('span', 'facts', fact('Feels like', now.feels), fact('Wind', `${now.wind} km/h`), fact('Humidity', `${now.humidity} %`))),
    ...warnings,
    buildColumns(hours.length ? hours : days),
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
  const { corner, at, place, inset = {}, forecast, warnings, sensors = [], shows, language, layout, transparency = 15, size = 85 } = shown;
  const coming = read(forecast, Date.now(), language, layout);
  card.hidden = (!coming && !sensors.length && !warnings) || corner === 'off';
  if (card.hidden) return;
  const [vertical, horizontal] = corner.split('-');
  card.style.inset = 'auto';
  // How much of its background stays; the text is never see-through.
  card.style.setProperty('--solid', 1 - transparency / 100);
  card.style.setProperty('--size', size / 100);
  // Clear of the taskbar, which the host measures in screen pixels.
  for (const side of [vertical, horizontal]) {
    card.style[side] = `calc(2.5vh + ${(inset[side] ?? 0) / devicePixelRatio}px)`;
  }
  // Dragged: that far from the edges of the corner, as shares of the screen.
  if (at) {
    card.style[horizontal] = `${at[0] * 100}vw`;
    card.style[vertical] = `${at[1] * 100}vh`;
  }
  const warned = warnings ? [buildWarnings(warnings)] : [];
  card.replaceChildren(
    ...(coming ? buildForecast(coming, place, language, warned)
      : [...(place ? [element('div', 'place', place)] : []), ...warned]),
    ...(sensors.length ? [buildSensors(sensorsOf(sensors, Date.now(), language, shows), language)] : []),
    // Whose forecast it is: the sources ask to be named.
    ...(coming && SOURCES[forecast.provider] ? [element('div', 'source', SOURCES[forecast.provider])] : []));
}

/** {corner: "off" or "top-right" and the like, at: null or [x, y], place, inset: {top, right, bottom, left},
 * forecast: {provider, body}, warnings: null or {source, list: [{event, severity, when}]}, sensors, shows: {temperature, humidity, pressure, co2}, language, layout, transparency, size}. */
export function showCard(message) {
  shown = message;
  clearInterval(timer);
  timer = setInterval(draw, HOUR / 12);
  draw();
}
