import { moonIllumination, moonPosition, sunPosition } from './astro.js';
import { momentAt } from './daytime.js';
import { seasonAt } from './seasons.js';
import { fragment, vertex } from './shader.js';
import { crosswind, FAIR, fromMessage, PRESETS } from './weather.js';

const query = new URLSearchParams(location.search);
const number = (name, fallback) => {
  const value = Number.parseFloat(query.get(name));
  return Number.isFinite(value) ? value : fallback;
};
const latitude = number('lat', 47.5);
const longitude = number('lon', 11.0);
// Sent by the host; in a browser ?fps=, ?scale= and ?off=reflections,precipitation,mist,lightning.
let frameInterval;
let renderScale;
let effects;
function setOptions(options) {
  frameInterval = 1000 / Math.min(Math.max(options.fps, 1), 60);
  renderScale = Math.min(Math.max(options.scale, 0.25), 1);
  effects = Object.fromEntries(['reflections', 'precipitation', 'mist', 'lightning']
    .map(name => [name, options[name] === false ? 0 : 1]));
}
setOptions({
  fps: number('fps', 24),
  scale: number('scale', 0.75),
  ...Object.fromEntries((query.get('off') ?? '').split(',').map(name => [name, false])),
});
// For trying out other moments in a browser: ?time=2026-06-21T20:00:00Z
const fixedTime = query.has('time') ? new Date(query.get('time')) : null;
// Which view; its pictures and camera data are made by scene/build.py.
const view = (query.get('view') ?? '').replace(/[^a-z0-9-]/g, '') || 'eibsee';

// "auto" or a name from seasons.js; in a browser try ?season=winter.
const season = query.get('season');
// "auto", a name from daytime.js or HH:MM; in a browser try ?daytime=sunset.
const daytime = query.get('daytime');

// The host sends the weather; in a browser try ?weather=rain and the other names in weather.js.
let weather = PRESETS[query.get('weather')] ?? FAIR;
let drift = 0;

const report = message => window.chrome?.webview?.postMessage(message);
const canvas = document.getElementById('scene');
const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'low-power' });

let uniforms;
let camera;
let pictures;
let paused = false;
let handle = 0;
let last = 0;
let sky = null;
let skyAt = 0;
let drawnAt = 0;

function compile(type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
  return shader;
}

function setUp() {
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  uniforms = Object.fromEntries(['uSize', 'uTime', 'uSun', 'uMoon', 'uSunAlt', 'uSunAz', 'uMoonAlt', 'uMoonAz',
    'uMoonLit', 'uCloud', 'uFog', 'uRain', 'uSnow', 'uStorm', 'uWind', 'uDrift',
    'uSeason', 'uSnowLine', 'uGround',
    'uReflections', 'uPrecipitation', 'uMist', 'uLightning', 'uNormal', 'uData', 'uShadow', 'uTanHalf', 'uHorizon', 'uCameraZ']
    .map(name => [name, gl.getUniformLocation(program, name)]));
  gl.uniform1f(uniforms.uTanHalf, Math.tan((camera.fov * Math.PI) / 360));
  gl.uniform1f(uniforms.uHorizon, camera.horizon);
  gl.uniform1f(uniforms.uCameraZ, camera.height);
  [uniforms.uNormal, uniforms.uData, uniforms.uShadow].forEach((uniform, unit) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, pictures[unit]);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(uniform, unit);
  });
}

async function fetched(file) {
  const response = await fetch(file);
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  return response;
}

async function load() {
  camera = await (await fetched(`${view}.json`)).json();
  // The pictures hold data, not colours: the browser must not convert them.
  pictures = await Promise.all(['normal', 'data', 'shadow'].map(async kind => createImageBitmap(
    await (await fetched(`${view}-${kind}.webp`)).blob(),
    { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })));
}

// The sky is squeezed to show more of it than the lens would: 220 degrees across, centred on the view.
const onScreen = ({ altitude, azimuth }) =>
  [(((azimuth - camera.heading + 540) % 360) - 180) / 220 + 0.5, camera.horizon + (altitude / 65) * 0.55];

function draw(now) {
  const width = Math.round(canvas.clientWidth * devicePixelRatio * renderScale);
  const height = Math.round(canvas.clientHeight * devicePixelRatio * renderScale);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
  }
  // The sky moves slowly; recompute it once a minute.
  if (!sky || now - skyAt > 60000) {
    const date = momentAt(daytime, fixedTime ?? new Date(), latitude, longitude);
    sky = {
      sun: sunPosition(date, latitude, longitude),
      moon: moonPosition(date, latitude, longitude),
      lit: moonIllumination(date),
      season: seasonAt(date, latitude, season),
    };
    skyAt = now;
  }
  gl.uniform2f(uniforms.uSize, width, height);
  gl.uniform1f(uniforms.uTime, (now / 1000) % 3600);
  gl.uniform2f(uniforms.uSun, ...onScreen(sky.sun));
  gl.uniform2f(uniforms.uMoon, ...onScreen(sky.moon));
  gl.uniform1f(uniforms.uSunAlt, sky.sun.altitude);
  gl.uniform1f(uniforms.uSunAz, sky.sun.azimuth);
  gl.uniform1f(uniforms.uMoonAlt, sky.moon.altitude);
  gl.uniform1f(uniforms.uMoonAz, sky.moon.azimuth);
  gl.uniform1f(uniforms.uMoonLit, sky.lit);
  gl.uniform3f(uniforms.uSeason, sky.season.spring, sky.season.autumn, sky.season.winter);
  gl.uniform1f(uniforms.uSnowLine, sky.season.snowLine);
  gl.uniform1f(uniforms.uGround, weather.ground);
  const wind = crosswind(weather, camera.heading);
  // Clouds add up their way, so that a change of the wind does not move them at once.
  drift += (Math.min(Math.max(now - drawnAt, 0), 100) / 1000) * (wind < 0 ? -1 : 1) * (0.006 + Math.abs(wind) * 0.001);
  drawnAt = now;
  gl.uniform1f(uniforms.uCloud, weather.cloud);
  gl.uniform1f(uniforms.uFog, weather.fog);
  gl.uniform1f(uniforms.uRain, weather.rain);
  gl.uniform1f(uniforms.uSnow, weather.snow);
  gl.uniform1f(uniforms.uStorm, weather.storm);
  gl.uniform1f(uniforms.uWind, wind);
  gl.uniform1f(uniforms.uDrift, drift);
  gl.uniform1f(uniforms.uReflections, effects.reflections);
  gl.uniform1f(uniforms.uPrecipitation, effects.precipitation);
  gl.uniform1f(uniforms.uMist, effects.mist);
  gl.uniform1f(uniforms.uLightning, effects.lightning);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

let frames = 0;
let countedSince = performance.now();

function loop(now) {
  if (paused) return;
  handle = requestAnimationFrame(loop);
  if (now - last < frameInterval - 2) return;
  last = now;
  draw(now);
  frames++;
  if (now - countedSince >= 60000) {
    report(`fps=${(frames * 1000 / (now - countedSince)).toFixed(1)}`);
    frames = 0;
    countedSince = now;
  }
}

function setPaused(value) {
  paused = value;
  cancelAnimationFrame(handle);
  if (!paused && uniforms) {
    frames = 0;
    countedSince = performance.now();
    skyAt = -Infinity;
    handle = requestAnimationFrame(loop);
  }
}

window.chrome?.webview?.addEventListener('message', ({ data }) => {
  if (data.startsWith('options:')) {
    setOptions(JSON.parse(data.slice('options:'.length)));
    report(data);
  } else if (data.startsWith('weather:')) {
    weather = fromMessage(JSON.parse(data.slice('weather:'.length)));
    report(`weather cloud=${weather.cloud} fog=${weather.fog} rain=${weather.rain} snow=${weather.snow} ground=${weather.ground}`);
  } else {
    return setPaused(data === 'pause');
  }
  if (paused && uniforms) draw(performance.now());
});
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  cancelAnimationFrame(handle);
  report('webgl context lost');
});
canvas.addEventListener('webglcontextrestored', () => {
  if (!pictures) return;
  setUp();
  setPaused(paused);
  report('webgl context restored');
});
addEventListener('resize', () => { if (paused && uniforms) draw(performance.now()); });

try {
  await load();
  setUp();
  draw(performance.now());
  setPaused(paused);
} catch (error) {
  report(`renderer error: ${error.message}`);
}
