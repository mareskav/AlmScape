import { galacticMatrix, moonIllumination, moonPosition, starMatrix, sunPosition } from './astro.js';
import { boatsAt, MOST_BOATS, out } from './boats.js';
import { birdsAt, packBird, SPECIES } from './birds.js';
import { showCard } from './card.js';
import { arcAt, momentAt } from './daytime.js';
import { deerAt, packDeer } from './deer.js';
import { due } from './pace.js';
import { EVERGREEN, seasonAt } from './seasons.js';
import {
  ACROSS, birdFragment, birdVertex, boatFragment, boatVertex, DEER_BOX, deerFragment, deerVertex, fragment, HIGH, lakeFragment, lakeVertex, lampFragment, DROPS, sailFragment, sailVertex, SMOKE_VERTICES, smokeFragment, smokeVertex, splashFragment, splashVertex, starFragment, starVertex, TREE_VERTICES, treeFragment, treeVertex, vertex,
} from './shader.js';
import { heightAbove, skylineOf } from './skyline.js';
import { swing } from './sway.js';
import { dressTrees, placeTrees, snowOnTrees, treesOf } from './trees.js';
import { crosswind, deck, FAIR, fromMessage, fromOpenMeteo, frozen, heating, PRESETS, rags, sailSpeed, swell } from './weather.js';

const query = new URLSearchParams(location.search);
const number = (name, fallback) => {
  const value = Number.parseFloat(query.get(name));
  return Number.isFinite(value) ? value : fallback;
};
// Sent by the host; in a browser ?fps=, ?scale= and ?off=reflections,precipitation,mist,lightning,birds,deer,sway.
let frameInterval;
let renderScale;
let effects;
let everyView;   // the Sun by day and the Moon by night on every view, wherever they really are
function setOptions(options) {
  frameInterval = 1000 / Math.min(Math.max(options.fps, 1), 60);
  renderScale = Math.min(Math.max(options.scale, 0.25), 1);
  effects = Object.fromEntries(['reflections', 'precipitation', 'mist', 'lightning', 'birds', 'deer', 'sway']
    .map(name => [name, options[name] === false ? 0 : 1]));
  everyView = options.everyView === true;
}
setOptions({
  fps: number('fps', 24),
  scale: number('scale', 0.75),
  ...Object.fromEntries((query.get('off') ?? '').split(',').map(name => [name, false])),
  everyView: query.has('everyview'),
});
// For trying out other moments in a browser: ?time=2026-06-21T20:00:00Z
const fixedTime = query.has('time') ? new Date(query.get('time')) : null;
// ?deer=20 shows the deer that many seconds into a visit, &herd=3 always the same ones.
const visit = number('deer', null);
const herdSeen = number('herd', null);
// ?birds=stork,60 shows one species that many seconds into a visit, stork,60,3 another such visit.
const [flockName, flockAt, flockSlot] = (query.get('birds') ?? '').split(',');
const flock = Object.hasOwn(SPECIES, flockName) ? { name: flockName, t: Number(flockAt) || 0, slot: Number(flockSlot) || 0 } : null;
// Which view, place, season and time of day: {view, latitude, longitude, season, daytime}. Sent by the host.
// The pictures and camera data of the views are made by scene/build.py, the season is "auto" or a name from
// seasons.js, the time "auto", a name from daytime.js or HH:MM.
let scene = null;
let sceneAsked = 0;

// The host sends the weather; in a browser try ?weather=rain and the other names in weather.js.
// ?weather=rain, or in the words of Open-Meteo: ?sky={"weather_code":3,"cloud_cover_low":90,...}
let weather = query.has('sky') ? fromOpenMeteo(JSON.parse(query.get('sky'))) : PRESETS[query.get('weather')] ?? FAIR;
let drift = 0;
let fallen = 0;
const gusts = [0, 0];
const air = [0, 0];       // metres it has moved, to the right and away from the camera
// How far what hurries with the wind has come: the waves of a lake, and the sway and the flutter of palms.
// Added up: the time times a speed would race while the wind changes.
const run = [0, 0, 0];
let waveway = null;       // which way the waves run, degrees from north
let sways = null;         // how the trees in front swing, see sway.js
let puffed = 0;           // and the smoke
let blowing = null;       // [right, away, gusts above that], in km/h

const host = window.chrome?.webview;
const report = message => host?.postMessage(message);
const canvas = document.getElementById('scene');
const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'low-power' });
// For the reports, if the user has agreed to them: the card's name, and how long it takes to draw a frame.
const cardName = gl?.getExtension('WEBGL_debug_renderer_info');
if (cardName) report(`gpu=${gl.getParameter(cardName.UNMASKED_RENDERER_WEBGL)}`);
let timer = gl?.getExtension('EXT_disjoint_timer_query_webgl2');
let timing = null;        // the query waiting for its answer
let timedAt = 0;

/** Draws a frame, once a minute with the graphics card's clock running. */
function drawTimed(now) {
  if (timing && gl.getQueryParameter(timing, gl.QUERY_RESULT_AVAILABLE)) {
    if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) report(`gpuMs=${(gl.getQueryParameter(timing, gl.QUERY_RESULT) / 1e6).toFixed(2)}`);
    gl.deleteQuery(timing);
    timing = null;
  }
  if (!host || !timer || timing || now - timedAt < 60000) return draw(now);
  timedAt = now;
  timing = gl.createQuery();
  gl.beginQuery(timer.TIME_ELAPSED_EXT, timing);
  draw(now);
  gl.endQuery(timer.TIME_ELAPSED_EXT);
}

let scenery;              // the program that draws all but the lakes and the trees
let lakes;
let starlight;
let catalogue = null;    // of real stars, see scene/stars.py
let starArray;
const STAR_BYTES = 8;
let camera;
let pictures;
let textures = [];
let woods;                // the program that draws the trees
let herd;                 // and the deer
let flight;               // and the birds
let wheels;               // and the sails of windmills
let fires;                // and the smoke from its chimneys
let spray;                // and the drops over its stream
let rowing;               // and the boats
let beacon;               // and the lamp of a lighthouse
let swelling = null;      // the swell of the sea, see swell
const sheets = new Map(); // their sprites by sheet: {layout, textures}, null until they are there
let standing = null;      // the trees on the screen, see treesOf
let leaving = null;       // those they take the place of, since a moment
const CHANGE = 8000;      // ms that takes
const SHEET_UNIT = 4;     // after the pictures of the view
const SNOW_UNIT = 6;      // and after those of the trees
const PAINT_UNIT = 7;     // the colours of the buildings, for a view that has some, and after them the way of its stream and its shores
let paused = false;
let handle = 0;
let last = 0;
let sky = null;
let skyAt = 0;
let drawnAt = 0;
let spin = null;          // of the sails of windmills, in radians a second,
let turned = 0;           // and how far they have come

function compile(type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
  return shader;
}

/** A program with the uniforms it uses, by name. */
function build(vertexSource, fragmentSource) {
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const uniforms = {};
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(program, i);
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  ['uNormal', 'uData', 'uShadow', 'uRelief', 'uColor', 'uShape', 'uSnowGrain', 'uPaint', 'uFlow', 'uWash'].forEach((name, unit) => { if (uniforms[name]) gl.uniform1i(uniforms[name], unit); });
  return { program, uniforms };
}

/** Makes a program current and hands it those of the values, numbers by name, that it uses. */
function use({ program, uniforms }, values) {
  gl.useProgram(program);
  for (const [name, value] of Object.entries(values)) {
    if (!uniforms[name]) continue;
    if (value.length === 9) gl.uniformMatrix3fv(uniforms[name], false, value);
    else gl[`uniform${value.length ?? 1}fv`](uniforms[name], [value].flat());
  }
}

function setUp() {
  scenery = build(vertex, fragment);
  lakes = build(lakeVertex, lakeFragment);
  starlight = woods = herd = flight = wheels = fires = spray = beacon = rowing = null;
  textures = [];
  sheets.clear();
  standing = leaving = null;
  if (catalogue) setUpStars();
  // Even snow until its picture is there, and without it.
  upload([new ImageData(new Uint8ClampedArray([128, 128, 128, 255]), 1)], ['RGB'], SNOW_UNIT, gl.REPEAT);
  picture('snow.webp').then(grain => {
    upload([grain], ['RGB'], SNOW_UNIT, gl.REPEAT);
    grain.close();
    if (paused && scene) draw(performance.now());
  }).catch(error => report(`plain snow: ${error.message}`));
}

function setUpStars() {
  starlight = build(starVertex, starFragment);
  starArray = gl.createVertexArray();
  gl.bindVertexArray(starArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, catalogue, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.SHORT, true, STAR_BYTES, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.UNSIGNED_BYTE, false, STAR_BYTES, 6);
  gl.bindVertexArray(null);
}

/** The app also works without the catalogue; then the shader makes the stars up. */
async function loadStars() {
  try {
    const stars = await (await fetched('stars.bin')).arrayBuffer();
    if (!stars.byteLength || stars.byteLength % STAR_BYTES) throw new Error('stars.bin: damaged');
    catalogue = stars;
    if (!scenery) return;
    setUpStars();
    if (paused && scene) draw(performance.now());
  } catch (error) {
    catalogue = null;
    report(`made-up stars: ${error.message}`);
  }
}

/** Makes textures of pictures in the formats RGB or RGBA and leaves them bound from firstUnit on. */
function upload(images, formats, firstUnit, wrap = gl.CLAMP_TO_EDGE) {
  return images.map((picture, i) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + firstUnit + i);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl[`${formats[i]}8`], gl[formats[i]], gl.UNSIGNED_BYTE, picture);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return texture;
  });
}

function showView() {
  textures.forEach(texture => gl.deleteTexture(texture));
  textures = [...upload(pictures.slice(0, 4), ['RGB', 'RGB', 'RGB', 'RGB'], 0), ...upload(pictures.slice(4), ['RGB', 'RGB', 'RGB'], PAINT_UNIT)];
  // The water looks up the land down a column of the data picture: filtered along it only, tree tips keep their shape.
  // Four samples give the picture that sixteen do, and on a lake the sixteen cost more than all the rest of the frame.
  const anisotropy = gl.getExtension('EXT_texture_filter_anisotropic');
  if (anisotropy) {
    gl.activeTexture(gl.TEXTURE1);
    gl.texParameterf(gl.TEXTURE_2D, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  }
}

/** Fetches a sheet of sprites, once. Without it the view shows no trees. */
async function loadSheet(name) {
  if (sheets.has(name)) return;
  sheets.set(name, null);
  try {
    const [layout, ...found] = await Promise.all([
      fetched(`trees-${name}.json`).then(response => response.json()),
      picture(`trees-${name}-color.webp`, 'premultiply'),
      picture(`trees-${name}-shape.webp`),
    ]);
    woods ??= build(treeVertex, treeFragment);
    sheets.set(name, { layout, textures: upload(found, ['RGBA', 'RGB'], SHEET_UNIT) });
    found.forEach(image => image.close());
    if (paused && scene) draw(performance.now());
  } catch (error) {
    report(`no trees: ${error.message}`);
  }
}

/** Frees all sheets but one. One that is still loading stays, somebody waits for it. */
function keepSheet(kept) {
  for (const [name, sheet] of sheets) {
    if (!sheet || name === kept) continue;
    sheet.textures.forEach(texture => gl.deleteTexture(texture));
    sheets.delete(name);
  }
}

async function fetched(file) {
  const response = await fetch(file);
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  return response;
}

/** The pictures hold data, not colours: the browser must not convert them. */
const picture = async (file, premultiplyAlpha = 'none') => createImageBitmap(
  await (await fetched(file)).blob(), { imageOrientation: 'flipY', premultiplyAlpha, colorSpaceConversion: 'none' });

async function load(view) {
  const name = view.replace(/[^a-z0-9-]/g, '');
  const viewCamera = await (await fetched(`${name}.json`)).json();
  const viewPictures = await Promise.all(['normal', 'data', 'shadow', 'relief', ...viewCamera.paint ? ['paint'] : [], ...viewCamera.flow ? ['flow', 'wash'] : []].map(kind => picture(`${name}-${kind}.webp`)));
  viewCamera.skyline = skylineOf(viewPictures[1]);
  return [viewCamera, viewPictures];
}

const dateOf = ({ daytime, latitude, longitude }) => momentAt(daytime, fixedTime ?? new Date(), latitude, longitude);

/** Ours, with the fog and the clouds of the view's place if the host sends them. */
function skyWeather() {
  if (!scene.viewWeather) return weather;
  const { cloud, low, high, lift, fog } = fromOpenMeteo(scene.viewWeather);
  // What falls here still needs a cloud above it.
  return { ...weather, low, high, lift, fog, cloud: weather.rain || weather.snow ? Math.max(cloud, weather.cloud) : cloud };
}

/** Whose temperature freezes the lake: the view's if the host sends it, otherwise ours; none in a chosen season. */
function iceWeather() {
  if (scene.season !== 'auto') return {};
  return Number.isFinite(scene.lakeTemperature) ? { temperature: scene.lakeTemperature } : weather;
}

/** Shows another scene. The one before stays until the pictures of a new view are there. */
async function setScene(next) {
  const turn = ++sceneAsked;
  try {
    if (!scenery) setUp();
    // The trees come with the first picture and not after it.
    const trees = treesOf(next.view, seasonAt(dateOf(next), next.latitude, next.season));
    const [loaded] = await Promise.all([next.view !== scene?.view && load(next.view), trees && loadSheet(trees.sheet)]);
    // Something else was chosen in the meantime.
    if (turn !== sceneAsked) return loaded && loaded[1].forEach(picture => picture.close());
    if (loaded) {
      pictures?.forEach(picture => picture.close());
      [camera, pictures] = loaded;
      showView();
    }
    const first = !scene;
    scene = next;
    sky = null;
    // The land changes at once here, and so do the trees.
    standing = leaving = null;
    keepSheet(trees?.sheet);
    // Not the coordinates: the log is something people pass on.
    report(`scene ${scene.view}, time ${scene.daytime}, season ${scene.season}`);
    draw(performance.now());
    if (first) setPaused(paused);
  } catch (error) {
    if (turn === sceneAsked) report(`renderer error: ${error.message}`);
  }
}

/** The place of the Sun or the Moon. The stars keep their true altitudes, so among them it does not stand quite right. */
function onScreen({ altitude, azimuth, x = (((azimuth - camera.heading + 540) % 360) - 180) / ACROSS + 0.5 }) {
  // As pictureScale() in the shader.
  const ratio = canvas.width / canvas.height / 1.6;
  return [x, heightAbove(camera.skyline, 0.5 + (x - 0.5) * Math.min(ratio, 1), altitude, Math.min(1 / ratio, 1), HIGH)];
}

/**
 * The Sun and the Moon as they are shown on every view: from left to right across the screen, the Sun by day at its
 * true height, the Moon by night on an arc of its own. The Sun keeps its azimuth, which lights the land.
 */
function staged(sun, moon, arc) {
  const x = 0.12 + 0.76 * arc.progress;
  const hidden = { ...moon, altitude: -20 };
  if (arc.day) return { sun: { ...sun, x }, moon: hidden };
  const azimuth = camera.heading + (x - 0.5) * ACROSS;
  return { sun, moon: { x, altitude: 40 * Math.sin(Math.PI * arc.progress), azimuth: (azimuth + 360) % 360 } };
}

const columns = matrix => matrix[0].flatMap((_, i) => matrix.map(row => row[i]));

/**
 * Which of the shadows in the pictures fit the Sun, see SUNS in scene/build.py. In the tropics it goes through the
 * zenith or passes in the north: what counts there is how far it is to the east or the west.
 */
function shadeOf({ altitude, azimuth }) {
  const east = Math.cos((altitude * Math.PI) / 180) * Math.sin((azimuth * Math.PI) / 180);
  return 180 - 75 * Math.min(Math.max(east / 0.9, -1), 1);
}

function draw(now) {
  const width = Math.round(canvas.clientWidth * devicePixelRatio * renderScale);
  const height = Math.round(canvas.clientHeight * devicePixelRatio * renderScale);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
  }
  // The sky moves slowly: about a fifth of a pixel in this time, too little to see the stars jump.
  if (!sky || now - skyAt > 5000) {
    const { latitude, longitude, season } = scene;
    const date = dateOf(scene);
    const stars = starMatrix(date, latitude, longitude);
    const sun = sunPosition(date, latitude, longitude);
    const moon = moonPosition(date, latitude, longitude);
    const arc = everyView ? arcAt(date, latitude, longitude) : null;
    sky = {
      // Column by column, as WebGL wants them.
      stars: columns(stars),
      galactic: columns(galacticMatrix(stars)),
      ...(arc ? staged(sun, moon, arc) : { sun, moon }),
      lit: moonIllumination(date),
      season: camera.sea?.sand ? EVERGREEN : seasonAt(date, latitude, season),
    };
    skyAt = now;
  }
  // Clouds and gusts add up their way, so that a change of the wind does not move them at once.
  const since = Math.min(Math.max(now - drawnAt, 0), 100) / 1000;
  // A new report changes the wind by and by, or every tree and drop of rain would jump.
  const reported = [crosswind(weather, camera.heading), crosswind(weather, camera.heading - 90), weather.gust - weather.wind,
    // What the birds feel: by and by too, or they would drop or vanish all at once.
    weather.rain, weather.snow, weather.storm ?? 0, weather.cloud, weather.wind];
  blowing = paused || blowing === null ? reported : blowing.map((speed, i) => speed + (reported[i] - speed) * (1 - Math.exp(-since / 8)));
  const breeze = blowing.slice(0, 2);
  const [wind] = breeze;
  breeze.forEach((speed, i) => {
    gusts[i] += (since * speed) / (Math.hypot(...breeze) + 0.01);
    air[i] = (air[i] + (since * speed) / 3.6) % 36000;
  });
  puffed = (puffed + since * (Math.hypot(...breeze) / 3.6 + 0.9)) % 36000; // the speed of the smoke in smokeVertex
  const force = Math.min(Math.abs(wind) + 0.5 * Math.abs(breeze[1]) + 0.6 * blowing[2], 70) / 70; // as bent() in the shader
  [Math.hypot(...breeze), (0.25 + 0.9 * force) * (wind < 0 ? -1 : 1), (0.8 + 2.4 * force) * (wind < 0 ? -1 : 1)].forEach((speed, i) => { run[i] = (run[i] + since * speed) % 36000; });
  // Waves go on the way they run long after the wind has turned. Turned with it, those far off would sweep over the water.
  const downwind = weather.from + 180;
  if (paused || waveway === null) waveway = downwind;
  else if (weather.wind > 2) waveway += ((((downwind - waveway + 540) % 360) + 360) % 360 - 180) * (1 - Math.exp(-since / 600));
  // Up there a wind along the view still moves the clouds, only less across the picture.
  const carried = (wind < 0 ? -1 : 1) * Math.max(Math.abs(wind), 0.5 * Math.hypot(...breeze));
  drift += since * ((0.006 * carried) / (Math.abs(carried) + 2) + carried * 0.001);
  fallen = (fallen + since * Math.hypot(0.08 * wind, 0.85)) % 3600; // the speed of the flakes in snowfall()
  // Sails weigh tons and take a while to follow the wind.
  spin = spin === null ? sailSpeed(weather) : spin + (sailSpeed(weather) - spin) * (1 - Math.exp(-since / 15));
  turned += since * spin;
  // The sea takes minutes to rise and longer to calm down.
  swelling = paused || swelling === null ? swell(weather) : swelling + (swell(weather) - swelling) * (1 - Math.exp(-since / 90));
  drawnAt = now;
  const above = skyWeather();
  const tropic = Boolean(camera.sea?.sand);
  const across = ((waveway - camera.heading) * Math.PI) / 180;
  const values = {
    uSize: [width, height],
    uTime: (now / 1000) % 3600,
    uTanHalf: Math.tan((camera.fov * Math.PI) / 360),
    uHorizon: camera.horizon,
    uCloudBase: camera.cloudBase ?? camera.horizon,
    uRooms: camera.rooms?.slice(0, 4) ?? [0, 0, 0, 0],
    uVigil: camera.vigil ?? [0, 0, 0, 0],
    uGrove: camera.grove ?? [0, 0, 0, 0],
    uLean: camera.rooms?.slice(4) ?? [0, 0],
    // The open sea does not freeze.
    uFrozen: camera.water && !camera.sea ? frozen(iceWeather(), sky.season.winter, camera.lake) : 0,
    uShore: camera.water ? camera.horizon : 0,
    uWater: camera.water ?? [0.015, 0.07, 0.085],
    uSea: camera.sea ? [swelling, camera.sea.shelf, camera.sea.surf] : [0, 1, 0],
    uShallow: camera.sea?.shallow ?? [0, 0, 0],
    uTropic: tropic ? 1 : 0,
    uRock: camera.sea?.rock ?? [0, 0, 0],
    uSand: camera.sea?.sand ?? [0, 0, 0],
    uShade: tropic ? shadeOf(sky.sun) : sky.sun.azimuth,
    uLake: camera.lake ?? camera.height - 100,
    uShelter: camera.shelter ?? 0,
    uHeading: camera.heading,
    uCameraZ: camera.height,
    uSun: onScreen(sky.sun),
    uMoon: onScreen(sky.moon),
    uSunAlt: sky.sun.altitude,
    uSunAz: sky.sun.azimuth,
    uMoonAlt: sky.moon.altitude,
    uMoonAz: sky.moon.azimuth,
    uMoonLit: sky.lit,
    uStars: starlight ? 1 : 0,
    uStarMatrix: sky.stars,
    uGalactic: sky.galactic,
    uSeason: [sky.season.spring, sky.season.autumn, sky.season.winter],
    uSnowLine: sky.season.snowLine + (camera.snowRise ?? 0),
    uGround: tropic ? 0 : weather.ground,
    uCloud: above.cloud,
    uHigh: above.high,
    uDeck: deck(above, camera.lake ?? camera.height),   // the heights the view's weather is asked for, see Views.cs
    uFog: above.fog,
    // Where palms grow, what falls as snow at home is rain.
    uRain: tropic ? Math.max(weather.rain, weather.snow) : weather.rain,
    uSnow: tropic ? 0 : weather.snow,
    uStorm: weather.storm,
    uFields: camera.fields ? 1 : 0,
    uFalls: camera.falls ? 1 : 0,
    uCrags: camera.crags ? 1 : 0,
    uStream: camera.flow ? 1 : 0,
    uReeds: camera.reeds ?? 0,
    uWind: wind,
    uSquall: blowing[2],
    uBreeze: breeze,
    uGusts: gusts,
    uAir: air,
    uFetch: [Math.sin(across), Math.cos(across)],
    uRun: run,
    uDrift: drift,
    uFallen: fallen,
    uReflections: effects.reflections,
    uPrecipitation: effects.precipitation,
    uMist: effects.mist,
    uRags: effects.mist ? rags(above, sky.sun) : 0,
    uLightning: effects.lightning,
    uSway: effects.sway,
  };
  const glowAt = new Float32Array(16), glowColours = new Float32Array(12);
  camera.glows?.forEach(([x, y, w, h, ...colour], i) => {
    glowAt.set([x, y, w, h], 4 * i);
    glowColours.set(colour, 3 * i);
  });
  for (const part of [scenery, lakes]) {
    use(part, values);
    gl.uniform4fv(part.uniforms['uGlowAt[0]'], glowAt);
    gl.uniform3fv(part.uniforms['uGlowColor[0]'], glowColours);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  gl.enable(gl.BLEND);
  // Above this the Sun outshines even Sirius.
  if (starlight && sky.sun.altitude <= -1) {
    use(starlight, values);
    gl.bindVertexArray(starArray);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArraysInstanced(gl.POINTS, 0, catalogue.byteLength / STAR_BYTES, effects.reflections && !camera.sea ? 2 : 1);   // no star is mirrored in waves
    gl.bindVertexArray(null);
  }
  drawLamp(values);
  drawSplashes(values);
  drawBoats(values, now);
  // A bird beyond a mill goes under its sails, as it goes behind its tower.
  const birds = birdsNow(values, now);
  const nearestMill = Math.min(...(camera.sails ?? []).map(([, away]) => away));
  const beyond = bird => bird.metres / values.uTanHalf > nearestMill;
  drawBirds(values, birds.filter(beyond));
  drawSmoke(values, now);     // the houses, too, stand behind the nearest mill
  drawSails(values);
  drawBirds(values, birds.filter(bird => !beyond(bird)));
  drawTrees(values, now, since);
  drawDeer(values, now);
  gl.disable(gl.BLEND);
}

/** The boats on the view's lake, on the fine days they row on. */
function drawBoats(values, now) {
  if (!camera.boats) return;
  const shown = out({
    sunAltitude: sky.sun.altitude, rain: blowing[3], snow: blowing[4], storm: blowing[5], wind: blowing[7], frozen: values.uFrozen,
  });
  if (shown <= 0) return;
  rowing ??= build(boatVertex, boatFragment);
  // By the clock, so that they do not start over with the program.
  const boats = boatsAt((performance.timeOrigin + now) / 1000, camera);
  use(rowing, values);
  const places = new Float32Array(4 * MOST_BOATS), crews = new Float32Array(4 * MOST_BOATS);
  boats.forEach(({ x, y, fx, fy, stroke, way }, i) => {
    places.set([x, y, fx, fy], 4 * i);
    crews.set([stroke, way, shown, i], 4 * i);
  });
  gl.uniform4fv(rowing.uniforms['uBoats[0]'], places);
  gl.uniform4fv(rowing.uniforms['uCrews[0]'], crews);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, boats.length);
}

/** The lamp of the view's lighthouse, from dusk to dawn and in thick weather. */
function drawLamp(values) {
  if (!camera.lamp || (sky.sun.altitude > 4 && Math.max(values.uFog, values.uStorm) < 0.3)) return;
  beacon ??= build(vertex, lampFragment);
  use(beacon, { ...values, uLamp: camera.lamp });
  gl.blendFunc(gl.ONE, gl.ONE);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

/** The sails of the view's windmills, and then their mirror images in the water. */
function drawSails(values) {
  const mills = camera.sails?.length;
  if (!mills) return;
  wheels ??= build(sailVertex, sailFragment);
  use(wheels, { ...values, uMills: mills });
  // No two turn quite alike.
  gl.uniform4fv(wheels.uniforms['uHubs[0]'], camera.sails.flatMap(([x, y, z], i) =>
    [x, y, z, (turned * (0.9 + 0.2 * ((i * 0.618) % 1)) + i * 2.4) % (2 * Math.PI)]));
  gl.uniform2fv(wheels.uniforms['uArms[0]'], camera.sails.flatMap(sail => sail.slice(3)));
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, camera.water && effects.reflections ? 2 * mills : mills);
}

/** The drops that leap over the steps and at the rocks of a stream. */
function drawSplashes(values) {
  const places = camera.splashes;
  if (!places) return;
  spray ??= build(splashVertex, splashFragment);
  use(spray, values);
  gl.uniform3fv(spray.uniforms['uPlaces[0]'], places.flatMap(at => at.slice(0, 3)));
  gl.uniform2fv(spray.uniforms['uLeaps[0]'], places.flatMap(at => at.slice(3)));
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, DROPS * places.length);
}

/** Smoke from the chimneys of the view while people heat: the colder it is, the more of them smoke, and the more each. */
function drawSmoke(values, now) {
  if (!camera.chimneys) return;
  const heat = heating(iceWeather(), sky.season.winter);
  const stacks = camera.chimneys.map(([x, y, z], i, all) => {
    // Every stove is lit at its own cold, that of the only house at the first; and none burns evenly.
    const lit = Math.min(Math.max(heat * 1.6 - (all.length > 1 ? (i * 0.618) % 1 : 0), 0) * 4, 1);
    return [x, y, z, lit * (0.45 + 0.55 * heat) * (0.85 + 0.15 * Math.sin(now / 41000 + i * 2.4))];
  }).filter(([, , , much]) => much > 0.02);
  if (!stacks.length) return;
  fires ??= build(smokeVertex, smokeFragment);
  use(fires, { ...values, uPuffed: puffed });
  gl.uniform4fv(fires.uniforms['uStacks[0]'], stacks.flat());
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, SMOKE_VERTICES, stacks.length);
}

/** The birds of the view at this moment. */
function birdsNow(values, now) {
  if (!effects.birds) return [];
  const [width, height] = values.uSize;
  const ratio = width / height;
  const horizon = camera.horizon * Math.max(ratio / 1.6, 1);
  const [rain, snow, storm, cloud, wind] = blowing.slice(3);
  return birdsAt((performance.timeOrigin + now) / 1000, scene.view, {
    ...sky.season, sunAltitude: sky.sun.altitude, rain, snow, storm, cloud, wind, across: blowing[0], fog: values.uFog,
  }, ratio, horizon, flock);
}

/** Draws these birds, behind the near trees. */
function drawBirds(values, found) {
  if (!found.length) return;
  const ratio = values.uSize[0] / values.uSize[1];
  flight ??= build(birdVertex, birdFragment);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  for (const bird of found) {
    const { first, second, colours, normals, count } = packBird(bird);
    use(flight, { ...values, uPlace: [bird.x / ratio, bird.y], uHalf: bird.size, uShown: bird.shown, uAway: bird.metres / values.uTanHalf, uPieces: count });
    gl.uniform4fv(flight.uniforms['uFirst[0]'], first);
    gl.uniform4fv(flight.uniforms['uSecond[0]'], second);
    gl.uniform4fv(flight.uniforms['uTints[0]'], colours);
    gl.uniform3fv(flight.uniforms['uNormals[0]'], normals);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}

/** The trees stand in front of everything but the nearest snowflakes, which their shader draws itself. */
function drawTrees(values, now, since) {
  const next = treesOf(scene.view, sky.season);
  if (!next) return;
  // When the year moves on, the trees before stay until the next ones have come up in front of them.
  loadSheet(next.sheet);
  if (sheets.get(next.sheet) && standing?.sheet !== next.sheet) {
    leaving = standing && !paused ? { ...standing, since: now } : null;
    standing = next;
  }
  const change = leaving ? (now - leaving.since) / CHANGE : 1;
  if (leaving && (change >= 1 || paused)) {
    leaving = null;
    keepSheet(standing.sheet);
  }
  if (standing) sways = swing(paused ? null : sways, standing.stand, { breeze: blowing, air, time: now / 1000 }, since);
  if (leaving) drawStand(leaving, values, 2 - 2 * change);
  if (standing) drawStand(standing, values, 2 * change);
}

/** In front of the trees: they come nearer than any of them. */
function drawDeer(values, now) {
  if (!effects.deer) return;
  const [width, height] = values.uSize;
  const animals = deerAt(herdSeen === null ? (performance.timeOrigin + now) / 1000 : herdSeen * 240, scene.view, {
    ...sky.season, sunAltitude: sky.sun.altitude, rain: weather.rain, snow: weather.snow, storm: weather.storm,
  }, width / height, visit);
  if (!animals.length) return;
  herd ??= build(deerVertex, deerFragment);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  for (const animal of animals) {
    const { left, foot, size, facing } = animal;
    const { ends, looks, count } = packDeer(animal);
    const [from, below, wide, high] = DEER_BOX;
    const tall = high * (animal.antlers ? 1 : 0.68);
    use(herd, {
      ...values,
      uBox: [(left + facing * from * size) * height / width, foot + below * size, facing * wide * size * height / width, tall * size],
      uParts: count,
      uMuzzle: animal.muzzle,
      uEye: animal.eye,
      uRump: animal.rump,
      uBelly: animal.belly,
      uTall: tall,
      uSpots: animal.spots,
      uVelvet: animal.velvet,
      uPixel: 1 / (size * height),
      uFacing: facing,
    });
    gl.uniform4fv(herd.uniforms['uEnds[0]'], ends);
    gl.uniform4fv(herd.uniforms['uLooks[0]'], looks);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}

function drawStand(trees, values, shown) {
  const sheet = sheets.get(trees.sheet);
  if (!sheet) return;
  sheet.textures.forEach((texture, i) => {
    gl.activeTexture(gl.TEXTURE0 + SHEET_UNIT + i);
    gl.bindTexture(gl.TEXTURE_2D, texture);
  });
  const { places, cells } = placeTrees(trees.stand, sheet.layout, ...values.uSize);
  const { bends, hubs, colours } = dressTrees(trees, sky.season);
  use(woods, {
    ...values,
    uTreeSnow: camera.sea?.sand ? 0 : snowOnTrees(sky.season, weather.ground, camera.height - (camera.snowRise ?? 0), trees.green),
    uGreen: trees.green ? 1 : 0,
    uShown: Math.min(Math.max(shown, 0), 1),
  });
  gl.uniform4fv(woods.uniforms['uPlaces[0]'], places);
  gl.uniform4fv(woods.uniforms['uCells[0]'], cells);
  gl.uniform1fv(woods.uniforms['uBends[0]'], bends);
  gl.uniform1fv(woods.uniforms['uHubs[0]'], hubs);
  gl.uniform2fv(woods.uniforms['uSways[0]'], sways.trees.flatMap(({ lean, torn }) => [lean, torn]));
  gl.uniform3fv(woods.uniforms['uColours[0]'], colours);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, TREE_VERTICES, trees.stand.length);
}

let frames = 0;
let countedSince = performance.now();

function loop(now) {
  if (paused) return;
  handle = requestAnimationFrame(loop);
  const next = due(now, last, frameInterval);
  if (next === null) return;
  last = next;
  drawTimed(now);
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
    sky = null;
    report(`options ${JSON.stringify(options)}`);
  },
  weather(message) {
    weather = fromMessage(message);
    report(`weather cloud=${weather.cloud} fog=${weather.fog} rain=${weather.rain.toFixed(2)} snow=${weather.snow.toFixed(2)} ground=${weather.ground} wind=${weather.wind} gust=${weather.gust}`);
  },
  scene: setScene,
  card: showCard,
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
  timing = null;            // lost with the context
  timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!scene) return;
  setUp();
  showView();
  setPaused(paused);
  report('webgl context restored');
});
addEventListener('resize', () => { if (paused && scene) draw(performance.now()); });

loadStars();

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
