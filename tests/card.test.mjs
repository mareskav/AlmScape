import assert from 'node:assert/strict';
import { test } from 'node:test';
import { condition, forecastOf, sensorsOf } from '../src/AlmScape/web/card.js';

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

test('the card starts at the next hour of the place and the next day', () => {
  // 10:30 UTC is 11:30 there.
  const card = forecastOf(forecast, Date.parse('2026-12-29T10:30:00Z'));
  assert.deepEqual(card.hours.map(hour => hour.label), ['12:00', '15:00', '18:00', '21:00']);
  assert.deepEqual(card.hours.map(hour => hour.rain), ['10 %', '25 %', '40 %', '55 %']);
  assert.deepEqual(card.days.map(day => [day.label, day.high, day.rain]), [['Wed', '3°', ''], ['Thu', '3°', '80 %'], ['Fri', '4°', '100 %'], ['Sat', '5°', ''], ['Sun', '6°', '20 %']]);
  assert.equal(card.now.temperature, '-3°');
  assert.equal(card.now.icon, '🌙');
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
  assert.deepEqual(inside, { name: 'Room', temperature: '21.5 °C', values: '40 % · CO₂ 812 ppm', silentSince: '' });
  assert.deepEqual(outside, { name: 'Garden', temperature: '-2.5 °C', values: '1013 hPa', silentSince: '08:05' });
});

test('the card speaks Czech when the program does', () => {
  const card = forecastOf(forecast, Date.parse('2026-12-29T10:30:00Z'), 'cs');
  assert.equal(card.now.name, 'Polojasno');
  assert.deepEqual(card.days.map(day => day.label), ['st', 'čt', 'pá', 'so', 'ne']);
  assert.equal(sensorsOf([{ teplota: 1 }], 0, 'cs')[0].name, 'Čidlo');
});

test('the card shows a day hour by hour, or the days alone', () => {
  const now = Date.parse('2026-12-29T10:30:00Z');
  const day = forecastOf(forecast, now, 'en', 'hours');
  assert.deepEqual([day.hours.length, day.hours[0].label, day.hours[1].label, day.days.length], [11, '12:00', '13:00', 0]);
  const days = forecastOf(forecast, now, 'en', 'days');
  assert.deepEqual([days.hours.length, days.days.length], [0, 5]);
});
