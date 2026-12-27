import { moonIllumination, moonPosition, sunPosition } from './astro.js';
import { fragment, vertex } from './shader.js';

const query = new URLSearchParams(location.search);
const number = (name, fallback) => {
  const value = Number.parseFloat(query.get(name));
  return Number.isFinite(value) ? value : fallback;
};
const latitude = number('lat', 47.5);
const longitude = number('lon', 11.0);
const frameInterval = 1000 / Math.min(Math.max(number('fps', 24), 1), 60);
const renderScale = Math.min(Math.max(number('scale', 0.75), 0.25), 1);
// For trying out other moments in a browser: ?time=2026-06-21T20:00:00Z
const fixedTime = query.has('time') ? new Date(query.get('time')) : null;

const report = message => window.chrome?.webview?.postMessage(message);
const canvas = document.getElementById('scene');
const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'low-power' });

let uniforms;
let paused = false;
let handle = 0;
let last = 0;
let sky = null;
let skyAt = 0;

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
  uniforms = Object.fromEntries(['uSize', 'uTime', 'uSun', 'uMoon', 'uSunAlt', 'uMoonAlt', 'uMoonLit']
    .map(name => [name, gl.getUniformLocation(program, name)]));
}

// The camera looks south: east is on the left, west on the right.
const onScreen = ({ altitude, azimuth }) => [(azimuth - 180) / 220 + 0.5, 0.36 + (altitude / 65) * 0.55];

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
    const date = fixedTime ?? new Date();
    sky = {
      sun: sunPosition(date, latitude, longitude),
      moon: moonPosition(date, latitude, longitude),
      lit: moonIllumination(date),
    };
    skyAt = now;
  }
  gl.uniform2f(uniforms.uSize, width, height);
  gl.uniform1f(uniforms.uTime, (now / 1000) % 3600);
  gl.uniform2f(uniforms.uSun, ...onScreen(sky.sun));
  gl.uniform2f(uniforms.uMoon, ...onScreen(sky.moon));
  gl.uniform1f(uniforms.uSunAlt, sky.sun.altitude);
  gl.uniform1f(uniforms.uMoonAlt, sky.moon.altitude);
  gl.uniform1f(uniforms.uMoonLit, sky.lit);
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
  if (!paused) {
    frames = 0;
    countedSince = performance.now();
    skyAt = -Infinity;
    handle = requestAnimationFrame(loop);
  }
}

window.chrome?.webview?.addEventListener('message', event => setPaused(event.data === 'pause'));
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  cancelAnimationFrame(handle);
  report('webgl context lost');
});
canvas.addEventListener('webglcontextrestored', () => {
  setUp();
  setPaused(paused);
  report('webgl context restored');
});
addEventListener('resize', () => { if (paused) draw(performance.now()); });

try {
  setUp();
  draw(performance.now());
  setPaused(false);
} catch (error) {
  report(`renderer error: ${error.message}`);
}
