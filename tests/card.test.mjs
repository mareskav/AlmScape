import assert from 'node:assert/strict';
import { test } from 'node:test';
import { condition, forecastOf, sensorsOf, WORDS } from '../src/AlmScape/web/card.js';

const hours = Array.from({ length: 13 }, (_, i) => `2026-12-29T${String(i + 10).padStart(2, '0')}:00`);
const forecast = {
  utc_offset_seconds: 3600,
  current: { weather_code: 1, is_day: 0, temperature_2m: -3.4, apparent_temperature: -7.6, relative_humidity_2m: 91, wind_speed_10m: 12.4 },
  hourly: {
    time: hours,
    temperature_2m: hours.map((_, i) => i),
    weather_code: hours.map(() => 73),
    precipitation_probability: hours.map((_, i) => i * 5),
  },
  daily: {
    time: ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04'],
    weather_code: [3, 0, 61, 95, 3, 71, 0],
    temperature_2m_max: [1, 2.6, 3, 4, 5, 6, 7],
    temperature_2m_min: [-5, -4, -3, -2, -1, 0, 1],
    precipitation_probability_max: [0, 5, 80, 100, 0, 20, 0],
  },
};

test('the card starts at the next hour of the place and its day', () => {
  // 10:30 UTC is 11:30 there.
  const card = forecastOf(forecast, Date.parse('2026-12-29T10:30:00Z'));
  assert.deepEqual(card.hours.map(hour => hour.label), ['12:00', '13:00', '14:00', '15:00', '16:00']);
  assert.deepEqual(card.hours.map(hour => hour.rain), ['10 %', '15 %', '20 %', '25 %', '30 %']);
  const { days } = forecastOf(forecast, Date.parse('2026-12-29T10:30:00Z'), 'en', 'days-5');
  assert.deepEqual(days.map(day => [day.label, day.high, day.rain]), [['Today', '1 °C', '0 %'], ['Wed', '3 °C', '5 %'], ['Thu', '3 °C', '80 %'], ['Fri', '4 °C', '100 %'], ['Sat', '5 °C', '0 %']]);
  assert.equal(card.now.temperature, '−3 °C');
  assert.equal(card.now.icon, 'night-partly');
});

test('every weather code has a picture and a name', () => {
  for (const code of [0, 1, 2, 3, 45, 48, 51, 57, 61, 67, 71, 77, 80, 82, 85, 86, 95, 99]) assert.ok(condition(code).name);
  assert.equal(condition(73).name, 'Snow');
});

test('a pressure in ppm is CO2, and a silent sensor says since when', () => {
  const now = new Date('2026-12-29T12:00:00').getTime();
  const [inside, outside] = sensorsOf([
    { nadpis: 'Room', teplota: 21.46, vlhkost: 40, tlak: 812, tlak_jednotka: 'ppm', cas: '2026-12-29 11:58:00' },
    { umisteni: 'Garden', teplota: '-2.5', tlak: '1013.4', tlak_jednotka: 'hPa', cas: '2026-12-29 08:05:00' },
  ], now);
  assert.deepEqual(inside, { name: 'Room', temperature: '21.5 °C', values: [['Humidity', '40 %'], ['CO₂', '812 ppm']], silentSince: '' });
  assert.deepEqual(outside, { name: 'Garden', temperature: '−2.5 °C', values: [['Pressure', '1013 hPa']], silentSince: '08:05' });
  // Each value can be switched off; pressure and CO2 come in one field and have a switch each.
  const shown = shows => sensorsOf([{ teplota: 1, vlhkost: 40, tlak: 812, tlak_jednotka: 'ppm' }], now, 'en', shows)[0];
  assert.deepEqual([shown({ temperature: false, co2: false }).temperature, shown({ co2: false }).values], ['', [['Humidity', '40 %']]]);
  assert.deepEqual(shown({ humidity: false, pressure: false }).values, [['CO₂', '812 ppm']]);
});

test('the card speaks Czech when the program does', () => {
  const card = forecastOf(forecast, Date.parse('2026-12-29T10:30:00Z'), 'cs', 'days-5');
  assert.equal(card.now.name, 'Polojasno');
  assert.deepEqual(card.days.map(day => day.label), ['Dnes', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota']);
  const [sensor] = sensorsOf([{ teplota: 1, vlhkost: 43 }], 0, 'cs');
  assert.deepEqual([sensor.name, sensor.temperature, sensor.values], ['Čidlo', '1,0 °C', [['Vlhkost', '43 %']]]);
});

test('the card looks three to five hours or days ahead', () => {
  const now = Date.parse('2026-12-29T10:30:00Z');
  for (const count of [3, 4, 5]) {
    const hours = forecastOf(forecast, now, 'en', `hours-${count}`);
    assert.deepEqual([hours.hours.length, hours.days.length], [count, 0]);
    const days = forecastOf(forecast, now, 'en', `days-${count}`);
    assert.deepEqual([days.hours.length, days.days.length], [0, count]);
  }
  // What an earlier version kept in the settings.
  assert.equal(forecastOf(forecast, now, 'en', 'both').hours.length, 5);
});

test('the first hour of another day says which day it is', () => {
  const at = (from, step, now) => {
    const time = Array.from({ length: 30 }, (_, i) => new Date(Date.parse(from) + i * step * 3600000).toISOString().slice(0, 16));
    const hourly = { time, temperature_2m: time.map(() => 1), weather_code: time.map(() => 0) };
    return forecastOf({ ...forecast, utc_offset_seconds: 0, hourly }, Date.parse(now), 'en', 'hours-5').hours.map(hour => hour.label);
  };
  assert.deepEqual(at('2026-12-29T20:00Z', 1, '2026-12-29T20:30Z'), ['21:00', '22:00', '23:00', 'Wed', '1:00']);
  // Steps of three hours can miss midnight.
  assert.deepEqual(at('2026-12-29T19:00Z', 3, '2026-12-29T20:30Z'), ['22:00', 'Wed 1:00', '4:00', '7:00', '10:00']);
});

test('the days take short names where the long ones do not fit', () => {
  const labels = language => forecastOf(forecast, Date.parse('2026-12-29T10:30:00Z'), language, 'days-3').days.map(day => day.label);
  assert.deepEqual(labels('de'), ['Heute', 'Mi', 'Do']);
  const daily = { ...forecast.daily, temperature_2m_max: [1, null, 3], time: forecast.daily.time.slice(0, 3) };
  assert.equal(forecastOf({ ...forecast, daily }, Date.parse('2026-12-29T10:30:00Z'), 'en', 'days-3').days[1].high, '–');
});

test('a sensor silent for days gives the date', () => {
  const now = new Date('2026-12-29T12:00:00').getTime();
  const since = language => sensorsOf([{ teplota: 1, cas: '2026-12-26 08:05:00' }], now, language)[0].silentSince;
  assert.deepEqual([since('en'), since('cs')], ['26/12', '26. 12.']);
});

test('the card has all its words in every language of the program', () => {
  for (const [language, words] of Object.entries(WORDS)) assert.equal(words.filter(Boolean).length, 16, language);
  for (const language of ['de', 'es', 'fr', 'pl']) assert.notEqual(forecastOf(forecast, 0, language).now.name, 'Partly cloudy');
});
