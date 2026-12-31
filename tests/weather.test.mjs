import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crosswind, deck, FAIR, fromMessage, fromOpenMeteo, frozen, heating, PRESETS, rags, sailSpeed, swell } from '../src/AlmScape/web/weather.js';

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

test('the amounts say how hard it comes down, the code alone only without them', () => {
  const rain = amount => fromOpenMeteo({ weather_code: 61, interval: 900, rain: amount }).rain;
  assert.equal(rain(0), 0.35);
  assert.ok(rain(0.1) < rain(0.5) && rain(0.5) < rain(1.5));
  assert.equal(rain(10), 1);
  assert.equal(fromOpenMeteo({ weather_code: 80, showers: 2 }).rain, 1);
  const snow = fromOpenMeteo({ weather_code: 75, snowfall: 0.1 });
  assert.ok(snow.snow > 0.3 && snow.snow < 0.5 && snow.rain === 0);
  assert.equal(fromOpenMeteo({ weather_code: 3, rain: 1 }).rain, 0);
});

test('gusts are never weaker than the mean wind', () => {
  assert.equal(fromOpenMeteo({ weather_code: 0, wind_speed_10m: 20, wind_gusts_10m: 55 }).gust, 55);
  assert.equal(fromOpenMeteo({ weather_code: 0, wind_speed_10m: 20 }).gust, 20);
  assert.equal(PRESETS.clear.gust, PRESETS.clear.wind);
});

test('lakes freeze by the temperature, and by the season when there is none', () => {
  const cold = fromOpenMeteo({ weather_code: 0, temperature_2m: -8 });
  assert.equal(frozen(cold, 0, 100), 1);
  assert.equal(frozen(fromOpenMeteo({ weather_code: 0, temperature_2m: 4 }), 1, 1800), 0);
  assert.equal(frozen(PRESETS.clear, 1, 1800), 1);
  assert.equal(frozen(PRESETS.clear, 1, 500), 0);
});

test('torn clouds come with cloud, rain and mornings, and vanish in thick fog', () => {
  const noon = { altitude: 60, azimuth: 180 }, morning = { altitude: 8, azimuth: 90 };
  assert.ok(rags(PRESETS.clear, noon) < rags(PRESETS.clear, morning));
  assert.ok(rags(PRESETS.clear, noon) < rags(PRESETS.cloudy, noon));
  assert.ok(rags(PRESETS.cloudy, noon) < rags(PRESETS.rain, noon));
  assert.ok(rags(PRESETS.fog, noon) < rags(PRESETS.overcast, noon));
  assert.ok(rags(PRESETS.overcast, noon) < 0.3);   // a dry grey day has next to none
  assert.ok(rags(PRESETS.overcast, { altitude: 17, azimuth: 178 }) < 0.3);   // nor at a low winter noon
  assert.ok(rags({ ...PRESETS.overcast, lift: 800 }, noon) < rags({ ...PRESETS.overcast, lift: 150 }, noon));
});

test('the sails of windmills stand in a calm, turn faster in more wind and never race', () => {
  assert.equal(sailSpeed({ wind: 0 }), 0);
  assert.equal(sailSpeed({ wind: 4 }), 0);
  assert.ok(sailSpeed({ wind: 12 }) > 0);
  assert.ok(sailSpeed({ wind: 40 }) > 1.5 * sailSpeed({ wind: 15 }));
  assert.equal(sailSpeed({ wind: 130 }), sailSpeed({ wind: 60 }));
});

test('the sea rises with the wind and is never quite still', () => {
  assert.ok(swell({ wind: 0, gust: 0 }) > 0 && swell({ wind: 0, gust: 0 }) < 0.1);
  assert.ok(swell({ wind: 30, gust: 45 }) > 3 * swell({ wind: 5, gust: 5 }));
  assert.equal(swell({ wind: 120, gust: 160 }), 1);
});

test('high cloud only veils the sky, low cloud closes it', () => {
  const layers = (low, mid, high) => fromOpenMeteo({ weather_code: 0, cloud_cover: 100,
    cloud_cover_low: low, cloud_cover_mid: mid, cloud_cover_high: high });
  assert.equal(layers(0, 0, 100).cloud, 0.35);
  assert.equal(layers(0, 0, 100).high, 1);
  assert.equal(layers(100, 0, 0).cloud, 1);
  assert.equal(layers(50, 50, 0).cloud, 0.75);
});

test('the base of the low cloud comes from how far the air is from its dew point', () => {
  const report = fromOpenMeteo({ weather_code: 3, temperature_2m: 10, dew_point_2m: 4,
    cloud_cover_low: 100, cloud_cover_mid: 0, cloud_cover_high: 0 });
  assert.deepEqual(deck(report, 1000), [1750, 1]);
  assert.deepEqual(deck(fromOpenMeteo({ weather_code: 3, cloud_cover: 100 }), 1000), [0, 0]);
  assert.equal(deck({ ...report, low: 0.1 }, 1000)[1], 0);
});

test('people heat when it is cold, and in a chosen winter', () => {
  assert.equal(heating({ temperature: 13 }, 1), 0);
  assert.equal(heating({ temperature: -5 }, 0), 1);
  assert.ok(heating({ temperature: 9 }, 0) > 0 && heating({ temperature: 9 }, 0) < heating({ temperature: 2 }, 0));
  assert.ok(heating({}, 1) > 0.5);
  assert.equal(heating({}, 0), 0);
});
