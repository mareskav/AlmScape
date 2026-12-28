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
// Sent by the host; in a browser ?fps=, ?scale= and ?off=reflections,precipitation,mist,lightning,birds,sway.
let frameInterval;
let renderScale;
let effects;
function setOptions(options) {
  frameInterval = 1000 / Math.min(Math.max(options.fps, 1), 60);
  renderScale = Math.min(Math.max(options.scale, 0.25), 1);
  effects = Object.fromEntries(['reflections', 'precipitation', 'mist', 'lightning', 'birds', 'sway']
    .map(name => [name, options[name] === false ? 0 : 1]));
}
setOptions({
  fps: number('fps', 24),
  scale: number('scale', 0.75),
  ...Object.fromEntries((query.get('off') ?? '').split(',').map(name => [name, false])),
});
// For trying out other moments in a browser: ?time=2026-06-21T20:00:00Z
const fixedTime = query.has('time') ? new Date(query.get('time')) : null;
// Which view, place, season and time of day: {view, latitude, longitude, season, daytime}. Sent by the host.
// The pictures and camera data of the views are made by scene/build.py, the season is "auto" or a name from
// seasons.js, the time "auto", a name from daytime.js or HH:MM.
let scene = null;
let sceneAsked = 0;

// The host sends the weather; in a browser try ?weather=rain and the other names in weather.js.
let weather = PRESETS[query.get('weather')] ?? FAIR;
let drift = 0;

const host = window.chrome?.webview;
const report = message => host?.postMessage(message);
const canvas = document.getElementById('scene');
const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'low-power' });

let uniforms;
let camera;
let pictures;
let textures = [];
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
  uniforms = Object.fromEntries(['uSize', 'uHeading', 'uTime', 'uSun', 'uMoon', 'uSunAlt', 'uSunAz', 'uMoonAlt', 'uMoonAz',
    'uMoonLit', 'uCloud', 'uFog', 'uRain', 'uSnow', 'uStorm', 'uWind', 'uDrift',
    'uSeason', 'uSnowLine', 'uGround',
    'uReflections', 'uPrecipitation', 'uMist', 'uLightning', 'uBirds', 'uSway', 'uNormal', 'uData', 'uShadow', 'uTanHalf', 'uHorizon', 'uCameraZ']
    .map(name => [name, gl.getUniformLocation(program, name)]));
  textures = [];
  [uniforms.uNormal, uniforms.uData, uniforms.uShadow].forEach((uniform, unit) => gl.uniform1i(uniform, unit));
}

/** Hands the camera and pictures of the view to the shader, in place of the ones before. */
function showView() {
  gl.uniform1f(uniforms.uTanHalf, Math.tan((camera.fov * Math.PI) / 360));
  gl.uniform1f(uniforms.uHorizon, camera.horizon);
  gl.uniform1f(uniforms.uHeading, camera.heading);
  gl.uniform1f(uniforms.uCameraZ, camera.height);
  textures.forEach(texture => gl.deleteTexture(texture));
  textures = pictures.map((picture, unit) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, picture);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  });
}

async function fetched(file) {
  const response = await fetch(file);
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  return response;
}

async function load(view) {
  const name = view.replace(/[^a-z0-9-]/g, '');
  const viewCamera = await (await fetched(`${name}.json`)).json();
  // The pictures hold data, not colours: the browser must not convert them.
  const viewPictures = await Promise.all(['normal', 'data', 'shadow'].map(async kind => createImageBitmap(
    await (await fetched(`${name}-${kind}.webp`)).blob(),
    { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })));
  return [viewCamera, viewPictures];
}

/** Shows another scene. The one before stays until the pictures of a new view are there. */
async function setScene(next) {
  const turn = ++sceneAsked;
  try {
    if (next.view !== scene?.view) {
      const [viewCamera, viewPictures] = await load(next.view);
      // Something else was chosen in the meantime.
      if (turn !== sceneAsked) return viewPictures.forEach(picture => picture.close());
      pictures?.forEach(picture => picture.close());
      [camera, pictures] = [viewCamera, viewPictures];
      if (!uniforms) setUp();
      showView();
    }
    const first = !scene;
    scene = next;
    sky = null;
    // Not the coordinates: the log is something people pass on.
    report(`scene ${scene.view}, time ${scene.daytime}, season ${scene.season}`);
    draw(performance.now());
    if (first) setPaused(paused);
  } catch (error) {
    if (turn === sceneAsked) report(`renderer error: ${error.message}`);
  }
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
    const { latitude, longitude, season, daytime } = scene;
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
  gl.uniform1f(uniforms.uBirds, effects.birds);
  gl.uniform1f(uniforms.uSway, effects.sway);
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
  if (!paused && scene) {
    frames = 0;
    countedSince = performance.now();
    skyAt = -Infinity;
    handle = requestAnimationFrame(loop);
  }
}

// Messages of the host are a kind, a colon and JSON.
const receive = {
  options(options) {
    setOptions(options);
    report(`options ${JSON.stringify(options)}`);
  },
  weather(message) {
    weather = fromMessage(message);
    report(`weather cloud=${weather.cloud} fog=${weather.fog} rain=${weather.rain} snow=${weather.snow} ground=${weather.ground}`);
  },
  scene: setScene,
  paused: setPaused,
};
host?.addEventListener('message', ({ data }) => {
  const colon = data.indexOf(':');
  receive[data.slice(0, colon)]?.(JSON.parse(data.slice(colon + 1)));
  if (paused && scene) draw(performance.now());
});
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  cancelAnimationFrame(handle);
  report('webgl context lost');
});
canvas.addEventListener('webglcontextrestored', () => {
  if (!scene) return;
  setUp();
  showView();
  setPaused(paused);
  report('webgl context restored');
});
addEventListener('resize', () => { if (paused && scene) draw(performance.now()); });

// Without the host, in a browser: ?view=, ?lat=, ?lon=, ?season=winter, ?daytime=sunset.
if (!host) {
  setScene({
    view: query.get('view') ?? 'eibsee',
    latitude: number('lat', 47.5),
    longitude: number('lon', 11.0),
    season: query.get('season'),
    daytime: query.get('daytime'),
  });
}
