import assert from 'node:assert/strict';
import { test } from 'node:test';
import { forecastOf } from '../src/AlmScape/web/card.js';
import { fromMetNorway, fromOpenWeather, toOpenMeteo } from '../src/AlmScape/web/providers.js';
import { fromMessage } from '../src/AlmScape/web/weather.js';

const HOUR = 3600000;
const start = Date.parse('2026-12-29T00:00:00Z');

const met = {
  properties: {
    timeseries: Array.from({ length: 96 }, (_, i) => ({
      time: new Date(start + i * HOUR).toISOString(),
      data: {
        instant: { details: { air_temperature: i % 24, cloud_area_fraction: 80, wind_speed: 5, wind_from_direction: 270, relative_humidity: 90 } },
        next_1_hours: { summary: { symbol_code: i % 24 < 6 ? 'partlycloudy_night' : 'snow' }, details: { precipitation_amount: 1 } },
      },
    })),
  },
};

test('MET Norway reads as Open-Meteo', () => {
  const now = start + 7.5 * HOUR;
  const body = fromMetNorway(met, now, 3600);
  assert.equal(body.current.weather_code, 73);
  assert.equal(body.current.wind_speed_10m, 18);
  assert.equal(body.current.rain, 0);
  assert.equal(body.current.snowfall, 0.7);
  const card = forecastOf(body, now);
  assert.deepEqual(card.hours.map(hour => hour.label), ['9:00', '10:00', '11:00', '12:00', '13:00']);
  assert.deepEqual(forecastOf(body, now, 'en', 'days-5').days.map(day => [day.label, day.low, day.high]), [['Today', '0 °C', '22 °C'], ['Wed', '0 °C', '23 °C'], ['Thu', '0 °C', '23 °C'], ['Fri', '0 °C', '23 °C'], ['Sat', '23 °C', '23 °C']]);
});

test('OpenWeather reads as Open-Meteo, its three-hour steps labelled as they are', () => {
  const weather = id => [{ id, icon: '10d' }];
  const body = fromOpenWeather({
    current: { weather: weather(501), main: { temp: 3, feels_like: 1, humidity: 80 }, wind: { speed: 2, deg: 90 }, clouds: { all: 75 }, rain: { '1h': 2 }, timezone: 0 },
    forecast: { list: Array.from({ length: 24 }, (_, i) => ({ dt: (start + i * 3 * HOUR) / 1000, main: { temp: 2 }, weather: weather(800), pop: 0.5 })) },
  });
  assert.equal(body.current.weather_code, 63);
  assert.equal(body.current.rain, 2);
  const card = forecastOf(body, start + HOUR);
  assert.deepEqual(card.hours.map(hour => hour.label), ['3:00', '6:00', '9:00', '12:00', '15:00']);
  assert.equal(card.hours[0].rain, '50 %');
});

test('an answer that cannot be read gives fair weather and no forecast', () => {
  assert.equal(toOpenMeteo('met-norway', { nothing: true }, start), null);
  assert.equal(fromMessage({ mode: 'live', provider: 'openweathermap', body: {} }).rain, 0);
  assert.ok(fromMessage({ mode: 'live', provider: 'met-norway', body: met }, start + 7 * HOUR).snow > 0);
});
