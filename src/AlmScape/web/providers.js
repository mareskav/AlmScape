// Brings the answers of the other weather sources to the shape of an Open-Meteo forecast, which the renderer and
// the card read. An own source answers in that shape already.

export const SOURCES = { 'open-meteo': 'Open-Meteo', 'met-norway': 'MET Norway', openweathermap: 'OpenWeather' };

const HOUR = 3600000;

// MET Norway's symbols without their "_day" or "_night", as WMO codes.
const SYMBOLS = {
  clearsky: 0, fair: 1, partlycloudy: 2, cloudy: 3, fog: 45,
  lightrain: 61, rain: 63, heavyrain: 65, lightrainshowers: 80, rainshowers: 81, heavyrainshowers: 82,
  lightsleet: 66, sleet: 66, heavysleet: 67, lightsleetshowers: 66, sleetshowers: 66, heavysleetshowers: 67,
  lightsnow: 71, snow: 73, heavysnow: 75, lightsnowshowers: 85, snowshowers: 85, heavysnowshowers: 86,
};
const fromSymbol = symbol => (symbol.includes('thunder') ? 95 : SYMBOLS[symbol.split('_')[0]] ?? 3);

// OpenWeather's condition numbers as WMO codes.
const CONDITION = { 300: 51, 301: 53, 500: 61, 501: 63, 511: 66, 520: 80, 521: 81, 600: 71, 601: 73, 602: 75, 620: 85,
  741: 45, 800: 0, 801: 1, 802: 2, 803: 3, 804: 3 };
const GROUPS = { 2: 95, 3: 55, 5: 65, 6: 66, 7: 3, 8: 3 };
const fromCondition = id => CONDITION[id] ?? (id >= 621 && id < 700 ? 86 : id >= 522 && id < 600 ? 82 : GROUPS[String(id)[0]] ?? 3);

const isSnow = code => (code >= 71 && code <= 77) || code === 85 || code === 86;
const local = (time, offset) => new Date(time + offset * 1000).toISOString().slice(0, 16);

// Millimetres of water as the fields of Open-Meteo, which counts snow in centimetres: 7 of them for 10 mm.
const fallen = (code, water) => (isSnow(code) ? { rain: 0, snowfall: water * 0.7 } : { rain: water, snowfall: 0 });

/** The hourly and daily blocks from steps of {time, temperature, low, high, code, day, chance}. */
function blocks(steps, offset) {
  const days = new Map();
  for (const step of steps) {
    const date = local(step.time, offset).slice(0, 10);
    days.set(date, [...(days.get(date) ?? []), step]);
  }
  // A day looks like its step closest to noon.
  const fromNoon = step => Math.abs(Number(local(step.time, offset).slice(11, 13)) - 12);
  const all = [...days.values()];
  return {
    utc_offset_seconds: offset,
    hourly: {
      time: steps.map(step => local(step.time, offset)),
      temperature_2m: steps.map(step => step.temperature),
      weather_code: steps.map(step => step.code),
      precipitation_probability: steps.map(step => step.chance),
      is_day: steps.map(step => step.day),
    },
    daily: {
      time: [...days.keys()],
      weather_code: all.map(day => day.reduce((best, step) => (fromNoon(step) < fromNoon(best) ? step : best)).code),
      temperature_2m_max: all.map(day => Math.max(...day.map(step => step.high ?? step.temperature))),
      temperature_2m_min: all.map(day => Math.min(...day.map(step => step.low ?? step.temperature))),
      // Unknown where the source gives no chance at all, which is not the same as none.
      precipitation_probability_max: all.map(day => day.map(step => step.chance).filter(Number.isFinite))
        .map(chances => (chances.length ? Math.max(...chances) : null)),
    },
  };
}

/** A locationforecast of api.met.no, which gives UTC; the computer's clock is taken for the place's. */
export function fromMetNorway({ properties }, now, offset = -new Date(now).getTimezoneOffset() * 60) {
  const steps = properties.timeseries.map(({ time, data }) => {
    const next = data.next_1_hours ?? data.next_6_hours ?? data.next_12_hours;
    const symbol = next?.summary.symbol_code ?? 'cloudy';
    return {
      time: Date.parse(time),
      instant: data.instant.details,
      next: data.next_1_hours?.details,
      temperature: data.instant.details.air_temperature,
      high: data.next_6_hours?.details.air_temperature_max,
      low: data.next_6_hours?.details.air_temperature_min,
      code: fromSymbol(symbol),
      day: symbol.endsWith('_night') ? 0 : 1,
      chance: next?.details?.probability_of_precipitation,
    };
  });
  const step = steps.findLast(({ time }) => time <= now) ?? steps[0];
  const { instant } = step;
  return {
    ...blocks(steps, offset),
    current: {
      weather_code: step.code,
      interval: 3600,
      ...fallen(step.code, step.next?.precipitation_amount ?? 0),
      cloud_cover: instant.cloud_area_fraction,
      cloud_cover_low: instant.cloud_area_fraction_low,
      cloud_cover_mid: instant.cloud_area_fraction_medium,
      cloud_cover_high: instant.cloud_area_fraction_high,
      dew_point_2m: instant.dew_point_temperature,
      wind_speed_10m: instant.wind_speed * 3.6,
      wind_direction_10m: instant.wind_from_direction,
      wind_gusts_10m: (instant.wind_speed_of_gust ?? 0) * 3.6,
      temperature_2m: instant.air_temperature,
      apparent_temperature: instant.apparent_air_temperature ?? instant.air_temperature,
      relative_humidity_2m: instant.relative_humidity,
      is_day: step.day,
    },
  };
}

/** {current, forecast}: the answers of OpenWeather's "weather" and "forecast" calls in metric units. */
export function fromOpenWeather({ current, forecast }) {
  const code = fromCondition(current.weather[0].id);
  const steps = forecast.list.map(step => ({
    time: step.dt * 1000,
    temperature: step.main.temp,
    high: step.main.temp_max,
    low: step.main.temp_min,
    code: fromCondition(step.weather[0].id),
    day: step.weather[0].icon.endsWith('n') ? 0 : 1,
    chance: (step.pop ?? 0) * 100,
  }));
  return {
    ...blocks(steps, current.timezone ?? forecast.city.timezone),
    current: {
      weather_code: code,
      interval: 3600,
      rain: current.rain?.['1h'] ?? 0,
      snowfall: (current.snow?.['1h'] ?? 0) * 0.7,
      visibility: current.visibility,
      cloud_cover: current.clouds?.all,
      wind_speed_10m: current.wind.speed * 3.6,
      wind_direction_10m: current.wind.deg,
      wind_gusts_10m: (current.wind.gust ?? 0) * 3.6,
      temperature_2m: current.main.temp,
      apparent_temperature: current.main.feels_like,
      relative_humidity_2m: current.main.humidity,
      is_day: current.weather[0].icon.endsWith('n') ? 0 : 1,
    },
  };
}

/** The answer of a source in Open-Meteo's shape, or null when there is none or it cannot be read. */
export function toOpenMeteo(provider, body, now) {
  if (!body) return null;
  try {
    if (provider === 'met-norway') return fromMetNorway(body, now);
    return provider === 'openweathermap' ? fromOpenWeather(body) : body;
  } catch {
    return null;
  }
}
