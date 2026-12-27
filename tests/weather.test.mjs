import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crosswind, FAIR, fromMessage, fromOpenMeteo, PRESETS } from '../src/AlmScape/web/weather.js';

test('a thunderstorm brings rain, lightning and a closed sky', () => {
  const storm = fromOpenMeteo({ weather_code: 95, cloud_cover: 40, wind_speed_10m: 30, wind_direction_10m: 180 });
  assert.equal(storm.storm, 1);
  assert.ok(storm.rain > 0.5 && storm.snow === 0);
  assert.equal(storm.cloud, 0.8);
});

test('snowfall is snow, not rain', () => {
  const snow = fromOpenMeteo({ weather_code: 73, cloud_cover: 100 });
  assert.ok(snow.snow > 0 && snow.rain === 0);
});

test('10 cm of lying snow cover the land', () => {
  assert.equal(fromOpenMeteo({ weather_code: 0, snow_depth: 0.05 }).ground, 0.5);
  assert.equal(fromOpenMeteo({ weather_code: 0, snow_depth: 0.6 }).ground, 1);
  assert.equal(fromOpenMeteo({ weather_code: 0 }).ground, 0);
});

test('fog comes from the code or from poor visibility', () => {
  assert.ok(fromOpenMeteo({ weather_code: 45 }).fog > 0.8);
  assert.ok(fromOpenMeteo({ weather_code: 3, visibility: 1000 }).fog > 0.7);
  assert.equal(fromOpenMeteo({ weather_code: 3, visibility: 20000 }).fog, 0);
});

test('without a report the weather is fair', () => {
  assert.deepEqual(fromMessage({ mode: 'live' }), FAIR);
  assert.deepEqual(fromMessage({ mode: 'nonsense' }), FAIR);
  assert.equal(fromMessage({ mode: 'rain' }), PRESETS.rain);
});

test('a west wind blows to the right of a camera looking north', () => {
  assert.ok(crosswind({ wind: 10, from: 270 }, 0) > 9.9);
  assert.ok(crosswind({ wind: 10, from: 270 }, 180) < -9.9);
});
